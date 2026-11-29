/**
 * Conformance: numbered checks that the record backs what looprig claims.
 *
 * Each check asks one question of the store and answers pass or fail, with
 * what it found. They read; they never repair. A failure here means the
 * record and the claim disagree — the chain was edited, a run got past a
 * failing gate, an agent did what only a person may — and that is for a
 * person to look into.
 *
 * FAILURE DIRECTION: CLOSED. A check that cannot be carried out fails with
 * the reason; it is never reported as passed.
 */
import {and, asc, eq, inArray, sql, type SQL} from 'drizzle-orm';
import type {SQLiteTable} from 'drizzle-orm/sqlite-core';
import {errorChain} from '@looprig/shared';
import {parsePayload, verifyChain, type EventKind} from '../store/ledger.js';
import {
  LIVE_STATUSES,
  approvals,
  breakGlass,
  events,
  evidence,
  gateResults,
  memories,
  outputs,
  runs,
} from '../store/schema.js';
import {type Conn} from '../store/store.js';
import {pinDrift, type EngineContext} from './context.js';
import {verifyArtifacts} from './run_artifacts.js';
import {signatureProblem} from './signing.js';

/** One check's answer. */
export interface ConformanceCheck {
  /** Stable id, e.g. `C03`. Scripts may branch on it. */
  readonly id: string;
  /** The claim being checked, as a sentence. */
  readonly title: string;
  readonly pass: boolean;
  /** What was found: the count checked, or what disagrees. */
  readonly detail: string;
}

/** Most offending records named in one check's detail. */
const MAX_NAMED = 5;

/** Actors that are an agent or its harness, by the prefix they record under. */
const AGENT_ACTORS = ['mcp:', 'hook:', 'harness:'] as const;

/** What only a person may do, by the event it leaves. */
const HUMAN_ONLY: readonly EventKind[] = [
  'approval.granted',
  'decision.approved',
  'decision.rejected',
  'invariant.break-glass',
  'run.repinned',
];

/** A table whose every row must point at a ledger event of one kind. */
interface Projection {
  readonly name: string;
  readonly table: SQLiteTable;
  readonly kind: EventKind;
  /**
   * Whether every event of the kind must have a row. False where one event
   * may have none: a phase with no gates is evaluated and leaves no rows.
   */
  readonly everyEventHasARow: boolean;
}

/** Every one of these tables links its rows to the ledger by `event_seq`. */
const PROJECTIONS: readonly Projection[] = [
  {
    name: 'evidence',
    table: evidence,
    kind: 'evidence.added',
    everyEventHasARow: true,
  },
  {
    name: 'outputs',
    table: outputs,
    kind: 'output.set',
    everyEventHasARow: true,
  },
  {
    name: 'approvals',
    table: approvals,
    kind: 'approval.granted',
    everyEventHasARow: true,
  },
  {
    name: 'memories',
    table: memories,
    kind: 'memory.written',
    everyEventHasARow: true,
  },
  {
    name: 'gate_results',
    table: gateResults,
    kind: 'gates.evaluated',
    everyEventHasARow: false,
  },
  {
    name: 'break_glass',
    table: breakGlass,
    kind: 'invariant.break-glass',
    everyEventHasARow: true,
  },
];

function named(items: readonly string[]): string {
  const shown = items.slice(0, MAX_NAMED).join(', ');
  return items.length > MAX_NAMED
    ? `${shown} and ${items.length - MAX_NAMED} more`
    : shown;
}

function count(conn: Conn, query: SQL): number {
  return conn.get<{n: number} | undefined>(query)?.n ?? 0;
}

/** Rows of a projection whose event is missing, or is of another kind. */
function orphans(conn: Conn, projection: Projection): number {
  return count(
    conn,
    sql`SELECT count(*) AS n FROM ${projection.table} p
        LEFT JOIN ${events} e ON e.seq = p.event_seq
        WHERE e.kind IS NOT ${projection.kind}`
  );
}

/** Events of a projection's kind that left no row. */
function unprojected(conn: Conn, projection: Projection): number {
  return count(
    conn,
    sql`SELECT count(*) AS n FROM ${events} e
        WHERE e.kind = ${projection.kind}
          AND NOT EXISTS (
            SELECT 1 FROM ${projection.table} p WHERE p.event_seq = e.seq
          )`
  );
}

/** C01: the hash chain. */
function chainIntact(ctx: EngineContext): Omit<ConformanceCheck, 'id'> {
  const title =
    'The ledger is intact: no event was edited, removed or added out of turn.';
  const verdict = verifyChain(ctx.store.db);
  return verdict.ok
    ? {
        title,
        pass: true,
        detail: `${verdict.count} events; head ${verdict.head.slice(0, 16)}.`,
      }
    : {
        title,
        pass: false,
        detail: `Broken at event #${verdict.brokenAt}: ${verdict.problem}.`,
      };
}

/** C02: no phase was left, and no run completed, past a failing gate. */
function nothingPassedAFailingGate(
  ctx: EngineContext
): Omit<ConformanceCheck, 'id'> {
  const title =
    'No run advanced or completed while an enforced gate was failing.';
  const rows = ctx.store.db
    .select({seq: events.seq, payload: events.payload})
    .from(events)
    .where(eq(events.kind, 'decision.made'))
    .orderBy(asc(events.seq))
    .all();
  const offending: string[] = [];
  let moved = 0;
  for (const row of rows) {
    const payload = parsePayload(row.payload);
    const action = payload['action'];
    if (action !== 'advance' && action !== 'complete') continue;
    moved++;
    const failing = payload['failing'];
    if (!Array.isArray(failing) || failing.length > 0) {
      offending.push(`#${row.seq}`);
    }
  }
  return offending.length === 0
    ? {
        title,
        pass: true,
        detail: `${moved} forward moves, each with every enforced gate passing.`,
      }
    : {
        title,
        pass: false,
        detail: `${offending.length} forward moves recorded failing gates: events ${named(offending)}.`,
      };
}

/** C03: a run is completed only by the policy's decision to complete it. */
function completionsWereDecided(
  ctx: EngineContext
): Omit<ConformanceCheck, 'id'> {
  const title = 'Every completed run was completed by a recorded decision.';
  const {db} = ctx.store;
  const completed = db
    .select({id: runs.id})
    .from(runs)
    .where(eq(runs.status, 'completed'))
    .all();
  const decided = new Set(
    db
      .select({runId: events.runId})
      .from(events)
      .where(
        and(
          eq(events.kind, 'decision.made'),
          sql`json_extract(${events.payload}, '$.action') = 'complete'`
        )
      )
      .all()
      .map(row => row.runId)
  );
  const undecided = completed
    .filter(run => !decided.has(run.id))
    .map(run => run.id);
  return undecided.length === 0
    ? {title, pass: true, detail: `${completed.length} completed runs.`}
    : {
        title,
        pass: false,
        detail: `${undecided.length} completed runs have no such decision: ${named(undecided)}.`,
      };
}

/** C04: what only a person may do was not recorded by an agent. */
function humansDidHumanThings(
  ctx: EngineContext
): Omit<ConformanceCheck, 'id'> {
  const title =
    'Approvals, rejections, break-glass and re-pins were not made by an agent.';
  const rows = ctx.store.db
    .select({seq: events.seq, actor: events.actor, kind: events.kind})
    .from(events)
    .where(inArray(events.kind, [...HUMAN_ONLY]))
    .orderBy(asc(events.seq))
    .all();
  const byAgent = rows
    .filter(row => AGENT_ACTORS.some(prefix => row.actor.startsWith(prefix)))
    .map(row => `#${row.seq} ${row.kind} by ${row.actor}`);
  return byAgent.length === 0
    ? {title, pass: true, detail: `${rows.length} human-only actions.`}
    : {
        title,
        pass: false,
        detail: `${byAgent.length} were recorded by an agent or its harness: ${named(byAgent)}.`,
      };
}

/** C05: every table row has its event, and every event its row. */
function projectionsMatch(ctx: EngineContext): Omit<ConformanceCheck, 'id'> {
  const title =
    'Every record in a table has its ledger event, and the reverse.';
  const {db} = ctx.store;
  const problems: string[] = [];
  for (const projection of PROJECTIONS) {
    const rows = orphans(db, projection);
    if (rows > 0) {
      problems.push(
        `${rows} ${projection.name} rows without a ${projection.kind} event`
      );
    }
    const missing = projection.everyEventHasARow
      ? unprojected(db, projection)
      : 0;
    if (missing > 0) {
      problems.push(
        `${missing} ${projection.kind} events without a ${projection.name} row`
      );
    }
  }
  return problems.length === 0
    ? {
        title,
        pass: true,
        detail: `${PROJECTIONS.length} tables agree with the ledger.`,
      }
    : {title, pass: false, detail: `${problems.join('; ')}.`};
}

/** C06: rendered artifacts are unedited and reproducible. */
function artifactsHold(ctx: EngineContext): Omit<ConformanceCheck, 'id'> {
  const title =
    'Every rendered artifact is unedited and reproduces from its recorded data.';
  const checks = verifyArtifacts(ctx);
  const bad = checks
    .filter(check => !check.ok)
    .map(
      check =>
        `${check.path} (${check.onDisk === 'match' ? 'not reproducible' : check.onDisk})`
    );
  return bad.length === 0
    ? {title, pass: true, detail: `${checks.length} artifacts.`}
    : {title, pass: false, detail: `${bad.length} do not hold: ${named(bad)}.`};
}

/** C07: no live run is being judged by rules other than those it started with. */
function liveRunsArePinned(ctx: EngineContext): Omit<ConformanceCheck, 'id'> {
  const title =
    'Every live run is still judged by the loop, policy and gates it started with.';
  const live = ctx.store.db
    .select()
    .from(runs)
    .where(inArray(runs.status, [...LIVE_STATUSES]))
    .all();
  const drifted: string[] = [];
  for (const run of live) {
    const loop = ctx.loops.get(run.loop);
    if (loop === undefined) drifted.push(`${run.id} (loop removed)`);
    else if (loop.hash !== run.loopHash)
      drifted.push(`${run.id} (loop changed)`);
    else if (pinDrift(ctx, run, loop) !== null) {
      drifted.push(`${run.id} (policy or gates changed)`);
    }
  }
  return drifted.length === 0
    ? {title, pass: true, detail: `${live.length} live runs.`}
    : {
        title,
        pass: false,
        detail: `${drifted.length} have drifted: ${named(drifted)}.`,
      };
}

/** C08: an invariant was only ever relaxed under a break-glass in force. */
function acceptancesWereAuthorised(
  ctx: EngineContext
): Omit<ConformanceCheck, 'id'> {
  const title =
    'Every accepted change to an invariant file was made under a break-glass in force for that run.';
  const {db} = ctx.store;
  const records = new Map(
    db
      .select()
      .from(breakGlass)
      .all()
      .map(row => [row.id, row])
  );
  const accepted = db
    .select({
      seq: events.seq,
      runId: events.runId,
      payload: events.payload,
      createdAt: events.createdAt,
    })
    .from(events)
    .where(eq(events.kind, 'invariant.accepted'))
    .orderBy(asc(events.seq))
    .all();
  const unauthorised: string[] = [];
  for (const event of accepted) {
    const id = parsePayload(event.payload)['breakGlass'];
    const record = typeof id === 'number' ? records.get(id) : undefined;
    const at = Date.parse(event.createdAt);
    const inForce =
      record?.runId === event.runId &&
      Date.parse(record.createdAt) <= at &&
      Date.parse(record.expiresAt) > at;
    if (!inForce) unauthorised.push(`#${event.seq}`);
  }
  return unauthorised.length === 0
    ? {
        title,
        pass: true,
        detail: `${accepted.length} acceptances under ${records.size} break-glass records.`,
      }
    : {
        title,
        pass: false,
        detail: `${unauthorised.length} acceptances cite no break-glass that was in force: events ${named(unauthorised)}.`,
      };
}

/** C09: with approvers enrolled, what only a person may do is signed by one. */
function humanActionsAreSigned(
  ctx: EngineContext
): Omit<ConformanceCheck, 'id'> {
  const title =
    'Every human-only action since an approver was enrolled carries a valid signature by one.';
  const rows = ctx.store.db
    .select()
    .from(events)
    .where(inArray(events.kind, [...HUMAN_ONLY]))
    .orderBy(asc(events.seq))
    .all();
  const signed = rows.filter(
    row => parsePayload(row.payload)['signature'] !== undefined
  ).length;
  if (ctx.approvers.length === 0) {
    // Not a pass by proof: there is nothing to hold the record to.
    return {
      title,
      pass: true,
      detail: `No approver is enrolled, so no signature is required and none is checked: ${rows.length} human-only actions, ${signed} signed. Enroll one with \`looprig key enroll\`.`,
    };
  }
  const required = Math.min(
    ...ctx.approvers.map(approver => Date.parse(approver.since))
  );
  const problems: string[] = [];
  let checked = 0;
  for (const row of rows) {
    const payload = parsePayload(row.payload);
    // An action from before anyone was enrolled could not have been signed;
    // one that is signed anyway is still checked.
    if (
      Date.parse(row.createdAt) < required &&
      payload['signature'] === undefined
    ) {
      continue;
    }
    checked++;
    const problem = signatureProblem(
      {
        kind: row.kind,
        runId: row.runId,
        payload,
        prevHash: row.prevHash,
        createdAt: row.createdAt,
      },
      ctx.approvers
    );
    if (problem !== null) problems.push(`#${row.seq} ${row.kind} ${problem}`);
  }
  return problems.length === 0
    ? {
        title,
        pass: true,
        detail: `${checked} actions, each signed by an enrolled approver.`,
      }
    : {
        title,
        pass: false,
        detail: `${problems.length} of ${checked} do not hold: ${named(problems)}.`,
      };
}

const CHECKS: ReadonlyArray<
  (ctx: EngineContext) => Omit<ConformanceCheck, 'id'>
> = [
  chainIntact,
  nothingPassedAFailingGate,
  completionsWereDecided,
  humansDidHumanThings,
  projectionsMatch,
  artifactsHold,
  liveRunsArePinned,
  acceptancesWereAuthorised,
  humanActionsAreSigned,
];

/**
 * Implements `Engine.conformance`: runs every check, in order. Never throws:
 * a check that cannot be carried out is reported as failed, with the reason.
 */
export function runConformance(ctx: EngineContext): ConformanceCheck[] {
  return CHECKS.map((check, index) => {
    const id = `C${String(index + 1).padStart(2, '0')}`;
    try {
      return {id, ...check(ctx)};
    } catch (error) {
      return {
        id,
        title: 'This check could not be carried out.',
        pass: false,
        detail: errorChain(error),
      };
    }
  });
}
