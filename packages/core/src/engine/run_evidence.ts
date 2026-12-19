import {and, asc, count, desc, eq, gt, inArray, sql} from 'drizzle-orm';
import {z} from 'zod';

import {LilCaddieError, type RunId} from '@lilcaddie/shared';

import {chunks} from '../codemap/codemap.js';
import {ledgerTip} from '../store/ledger.js';
import {
  RUN_STATUSES,
  approvals,
  events,
  waivers,
  type RunRow,
} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {
  MAIN_CURSOR,
  findCursor,
  findRun,
  getRun,
  isLive,
  judgedTreeSchema,
  phaseEntry,
  type EngineContext,
  type JudgedTree,
} from './context.js';
import {gateHistory, listRuns, type GateEvaluation} from './history.js';
import {waiverIdsIn} from './residue.js';
import {approverKey, keyIdOf, signatureSchema} from './signing.js';
import {waiverTarget} from './waivers.js';

/**
 * One run's facts as its record holds them, for a reader who decides from
 * them: what was judged and how it came out, what was set aside and by whom,
 * who approved, and what has not been checked. Reading it writes nothing.
 */

/** The most waivers one answer lists. */
const MAX_EVIDENCE_WAIVERS = 200;

/** The most approvals one answer lists. */
const MAX_EVIDENCE_APPROVALS = 200;

const JUDGED_RESULTS = ['passed', 'failed', 'could not be judged'] as const;
type JudgedResult = (typeof JUDGED_RESULTS)[number];

const judgedGateSchema = z.object({
  phase: z.string(),
  gate: z.string(),
  /** How the gate came out the last time it was judged. */
  result: z.enum(JUDGED_RESULTS),
  message: z.string(),
  /** The commit and the state of the tree that last judging was of: a gate of an earlier phase was last judged at an earlier commit. */
  judged: judgedTreeSchema,
});

const waiverUsedSchema = z.object({
  id: z.string(),
  gate: z.string(),
  /** What it covers, in words. */
  covers: z.string(),
  reason: z.string(),
  by: z.string(),
  /** Who settled it; the person who recorded it where a person's own waiver needed no one else. */
  confirmedBy: z.string(),
});

const approvalGivenSchema = z.object({
  phase: z.string(),
  /** The name the record holds: as the person gave it, checked by nothing unless a key signed. */
  by: z.string(),
  at: z.string(),
  /** The name of the key that signed it; null where none did. */
  key: z.string().nullable(),
});

/** A run's evidence. A copy that went through redaction is read back with this, so that it is not taken on trust. */
export const runEvidenceSchema = z.object({
  run: z.object({
    id: z.string(),
    loop: z.string(),
    status: z.enum(RUN_STATUSES),
    phase: z.string(),
  }),
  /** The commit and the state of the tree at the run's last judging. */
  judged: judgedTreeSchema,
  /** Each gate judged in the run, once, with its last result. */
  gates: z.array(judgedGateSchema),
  /** The waivers in force that those last judgings used, at most MAX_EVIDENCE_WAIVERS. */
  waivers: z.array(waiverUsedSchema),
  /** How many waivers in force those judgings used beyond the ones listed; 0 where the list is whole. */
  waiversLeftOut: z.number().int().min(0),
  /** How many waivers those judgings used that are not in force: awaiting a person, refused or revoked. */
  waiversNotInForce: z.number().int().min(0),
  /** The approvals the run has received, oldest first, at most MAX_EVIDENCE_APPROVALS. */
  approvals: z.array(approvalGivenSchema),
  /** How many approvals the run has received beyond the ones listed; 0 where the list is whole. */
  approvalsLeftOut: z.number().int().min(0),
  /** The phase whose approval has not been given; null where none is waited for. */
  approvalAwaited: z.string().nullable(),
  /** The phases the run has not passed; null where the loop is no longer as the run pinned it. */
  phasesNotPassed: z.array(z.string()).nullable(),
  ledger: z.object({seq: z.number().int().positive(), hash: z.string()}),
});
export type RunEvidence = Readonly<z.infer<typeof runEvidenceSchema>>;

const NOT_KNOWN: JudgedTree = {head: null, dirty: null};

const signedSchema = z.object({signature: signatureSchema});

function runToReport(ctx: EngineContext, runId: RunId | undefined): RunRow {
  if (runId !== undefined) return getRun(ctx, runId);
  const {db} = ctx.store;
  // Read without `currentRun`, which creates a cursor that is not there: reading evidence writes nothing.
  const pointed = findCursor(db, MAIN_CURSOR)?.runId ?? null;
  const run =
    (pointed === null ? undefined : findRun(db, pointed)) ?? listRuns(db, 1)[0];
  if (run === undefined) {
    throw new LilCaddieError(
      'There is no run to report: the record holds none.',
      {
        code: 'E_NOT_FOUND',
        hint: 'Start a run first (`lilcaddie start <loop>`), or run this in the checkout whose record holds the run.',
      }
    );
  }
  return run;
}

function outcomeOf(row: GateEvaluation): JudgedResult {
  if (row.pass) return 'passed';
  return row.evaluated ? 'failed' : 'could not be judged';
}

/** The last judging of each gate of each phase, in the order the gates were first judged. */
function lastJudgings(conn: Conn, runId: RunId): GateEvaluation[] {
  const last = new Map<string, GateEvaluation>();
  for (const row of gateHistory(conn, runId)) {
    last.set(`${row.phase}\n${row.gate}`, row);
  }
  return [...last.values()];
}

/** What a `gates.evaluated` payload says of the tree it judged; not known where it says nothing readable. */
function treeIn(payload: string): JudgedTree {
  let stored: unknown;
  try {
    stored = JSON.parse(payload);
  } catch {
    // A payload that is not JSON names no commit: the judged tree is not known.
    return NOT_KNOWN;
  }
  const parsed = judgedTreeSchema.safeParse(stored);
  return parsed.success ? parsed.data : NOT_KNOWN;
}

function lastJudgedTree(conn: Conn, runId: RunId): JudgedTree {
  const row = conn
    .select({payload: events.payload})
    .from(events)
    .where(and(eq(events.runId, runId), eq(events.kind, 'gates.evaluated')))
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  return row === undefined ? NOT_KNOWN : treeIn(row.payload);
}

/** The tree each of these judgings was of, by the sequence number of the event that recorded it. */
function treesOf(
  conn: Conn,
  runId: RunId,
  judgings: readonly GateEvaluation[]
): ReadonlyMap<number, JudgedTree> {
  const seqs = [...new Set(judgings.map(row => row.eventSeq))];
  const trees = new Map<number, JudgedTree>();
  for (const part of chunks(seqs)) {
    for (const row of conn
      .select({seq: events.seq, payload: events.payload})
      .from(events)
      .where(
        and(
          eq(events.runId, runId),
          eq(events.kind, 'gates.evaluated'),
          inArray(events.seq, part)
        )
      )
      .all()) {
      trees.set(row.seq, treeIn(row.payload));
    }
  }
  return trees;
}

function waiversOf(
  conn: Conn,
  judgings: readonly GateEvaluation[]
): Pick<RunEvidence, 'waivers' | 'waiversLeftOut' | 'waiversNotInForce'> {
  const used = [...new Set(judgings.flatMap(row => waiverIdsIn(row.evidence)))];
  const rows = chunks(used).flatMap(ids =>
    conn
      .select()
      .from(waivers)
      .where(inArray(sql<string>`${waivers.id}`, ids))
      .all()
  );
  const inForce = rows
    .filter(row => row.state === 'in-force')
    .sort((a, b) => a.eventSeq - b.eventSeq);
  const listed = inForce.slice(0, MAX_EVIDENCE_WAIVERS);
  return {
    waivers: listed.map(row => ({
      id: row.id,
      gate: row.gate,
      covers: waiverTarget(row),
      reason: row.reason,
      by: row.by,
      confirmedBy: row.settledBy ?? row.by,
    })),
    waiversLeftOut: inForce.length - listed.length,
    waiversNotInForce: used.length - inForce.length,
  };
}

/** The name an enrolled key goes by; the key's own id where it is not enrolled. */
function keyName(ctx: EngineContext, keyId: string): string {
  const enrolled = ctx.approvers.find(approver => {
    const key = approverKey(approver);
    return key !== null && keyIdOf(key) === keyId;
  });
  return enrolled?.name ?? keyId;
}

function approvalsOf(
  ctx: EngineContext,
  runId: RunId
): Pick<RunEvidence, 'approvals' | 'approvalsLeftOut'> {
  const {db} = ctx.store;
  const ofRun = eq(approvals.runId, runId);
  const rows = db
    .select({
      phase: approvals.phase,
      by: approvals.by,
      at: approvals.createdAt,
      eventSeq: approvals.eventSeq,
    })
    .from(approvals)
    .where(ofRun)
    .orderBy(asc(approvals.id))
    .limit(MAX_EVIDENCE_APPROVALS)
    .all();
  if (rows.length === 0) return {approvals: [], approvalsLeftOut: 0};
  const received =
    db.select({n: count()}).from(approvals).where(ofRun).get()?.n ??
    rows.length;
  const signedWith = new Map<number, string>();
  const granted = db
    .select({seq: events.seq, payload: events.payload})
    .from(events)
    .where(
      and(
        eq(events.runId, runId),
        eq(events.kind, 'approval.granted'),
        inArray(
          events.seq,
          rows.map(row => row.eventSeq)
        )
      )
    )
    .all();
  for (const event of granted) {
    let stored: unknown;
    try {
      stored = JSON.parse(event.payload);
    } catch {
      // A payload that is not JSON carries no signature: the approval is shown as not signed.
      continue;
    }
    const parsed = signedSchema.safeParse(stored);
    if (parsed.success) signedWith.set(event.seq, parsed.data.signature.key);
  }
  return {
    approvals: rows.map(({eventSeq, ...row}) => {
      const key = signedWith.get(eventSeq);
      return {...row, key: key === undefined ? null : keyName(ctx, key)};
    }),
    approvalsLeftOut: received - rows.length,
  };
}

function approvalAwaited(ctx: EngineContext, run: RunRow): string | null {
  if (!isLive(run.status)) return null;
  const loop = ctx.loops.get(run.loop);
  const phase =
    loop?.hash === run.loopHash ? loop.phases[run.phaseIndex] : undefined;
  if (phase?.gates.some(gate => gate.type === 'approval') !== true) return null;
  const given = ctx.store.db
    .select({id: approvals.id})
    .from(approvals)
    .where(
      and(
        eq(approvals.runId, run.id),
        eq(approvals.phase, phase.id),
        gt(approvals.eventSeq, phaseEntry(ctx, run.id, phase.id).seq)
      )
    )
    .limit(1)
    .get();
  return given === undefined ? phase.id : null;
}

function phasesNotPassed(ctx: EngineContext, run: RunRow): string[] | null {
  const loop = ctx.loops.get(run.loop);
  if (loop?.hash !== run.loopHash) return null;
  if (run.status === 'completed') return [];
  return loop.phases.slice(run.phaseIndex).map(phase => phase.id);
}

/** The evidence of the run named; else of the run being worked on; else of the newest run the record holds. */
export function runEvidence(ctx: EngineContext, runId?: RunId): RunEvidence {
  const run = runToReport(ctx, runId);
  const {db} = ctx.store;
  const judgings = lastJudgings(db, run.id);
  const trees = treesOf(db, run.id, judgings);
  const ledger = ledgerTip(db);
  if (ledger === null) {
    throw new LilCaddieError(`Run ${run.id} has no event in the ledger.`, {
      code: 'E_INVARIANT',
      hint: 'A run is recorded with its first event, so the record is damaged. Run `lilcaddie ledger verify`, and report this with what it prints.',
    });
  }
  return {
    run: {id: run.id, loop: run.loop, status: run.status, phase: run.phase},
    judged: lastJudgedTree(db, run.id),
    gates: judgings.map(row => ({
      phase: row.phase,
      gate: row.gate,
      result: outcomeOf(row),
      message: row.message,
      judged: trees.get(row.eventSeq) ?? NOT_KNOWN,
    })),
    ...waiversOf(db, judgings),
    ...approvalsOf(ctx, run.id),
    approvalAwaited: approvalAwaited(ctx, run),
    phasesNotPassed: phasesNotPassed(ctx, run),
    ledger,
  };
}
