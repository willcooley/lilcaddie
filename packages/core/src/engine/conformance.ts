import {and, asc, eq, gt, inArray, sql, type SQL} from 'drizzle-orm';
import type {SQLiteTable} from 'drizzle-orm/sqlite-core';
import {errorChain, namedFew} from '@lilcaddie/shared';
import {parsePayload, verifyChain, type EventKind} from '../store/ledger.js';
import {
  LIVE_STATUSES,
  approvals,
  breakGlass,
  events,
  evidence,
  gateResults,
  memories,
  workItems,
  outputs,
  runs,
} from '../store/schema.js';
import {type Conn} from '../store/store.js';
import {workAddedSchema} from '../work/work.js';
import {isAgentActor, pinDrift, type EngineContext} from './context.js';
import {
  REBUILT_TABLES,
  rowDifferences,
  type RebuiltTable,
  type RowDifference,
} from './rebuild.js';
import {verifyArtifacts} from './run_artifacts.js';
import {runAnchorBefore, signatureProblem} from './signing.js';

export interface ConformanceCheck {
  readonly id: string;
  readonly title: string;
  readonly pass: boolean;
  readonly detail: string;
}

const MAX_NAMED = 5;
/** How many pieces of work the check of their source reads at a time. */
const WORK_PAGE = 10_000;

const HUMAN_ONLY: readonly EventKind[] = [
  'approval.granted',
  'decision.approved',
  'decision.rejected',
  'invariant.break-glass',
  'run.repinned',
  'standards.signed',
  'standards.revoked',
];

interface Projection {
  readonly name: string;
  readonly table: SQLiteTable;
  readonly kind: EventKind;
  readonly everyEventHasARow: boolean;
}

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
    name: 'work_items',
    table: workItems,
    kind: 'work.added',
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

/**
 * Names the first MAX_NAMED of `items` and counts the rest. A check that keeps
 * only some of what it found passes how many it found in all as `total`, so the
 * ones it did not keep are counted too.
 */
function named(items: readonly string[], total = items.length): string {
  return namedFew(items, MAX_NAMED, total);
}

function count(conn: Conn, query: SQL): number {
  return conn.get<{n: number} | undefined>(query)?.n ?? 0;
}

function orphans(conn: Conn, projection: Projection): number {
  return count(
    conn,
    sql`SELECT count(*) AS n FROM ${projection.table} p
        LEFT JOIN ${events} e ON e.seq = p.event_seq
        WHERE e.kind IS NOT ${projection.kind}`
  );
}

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

function humansDidHumanThings(
  ctx: EngineContext
): Omit<ConformanceCheck, 'id'> {
  const title =
    'Approvals, rejections, break-glass, re-pins and rule-pack sign-offs were not made by an agent.';
  const rows = ctx.store.db
    .select({seq: events.seq, actor: events.actor, kind: events.kind})
    .from(events)
    .where(inArray(events.kind, [...HUMAN_ONLY]))
    .orderBy(asc(events.seq))
    .all();
  const byAgent = rows
    .filter(row => isAgentActor(row.actor))
    .map(row => `#${row.seq} ${row.kind} by ${row.actor}`);
  return byAgent.length === 0
    ? {title, pass: true, detail: `${rows.length} human-only actions.`}
    : {
        title,
        pass: false,
        detail: `${byAgent.length} were recorded by an agent or its harness: ${named(byAgent)}.`,
      };
}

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
    return {
      title,
      pass: true,
      detail: `No approver is enrolled, so no signature is required and none is checked: ${rows.length} human-only actions, ${signed} signed. Enroll one with \`lilcaddie key enroll\`.`,
    };
  }
  const required = Math.min(
    ...ctx.approvers.map(approver => Date.parse(approver.since))
  );
  const problems: string[] = [];
  let checked = 0;
  for (const row of rows) {
    const payload = parsePayload(row.payload);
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
      ctx.approvers,
      row.runId === null
        ? null
        : runAnchorBefore(ctx.store.db, row.runId, row.seq)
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

interface SourcedPiece {
  readonly id: string;
  readonly source: string;
  readonly external: string | null;
  readonly seenHash: string | null;
  /** Null where the piece's event is not in the ledger. */
  readonly payload: string | null;
}

/** Only what the check compares, so an event that differs elsewhere is not blamed for its source. */
const sourceOfAddedSchema = workAddedSchema.pick({
  id: true,
  source: true,
  external: true,
  seenHash: true,
});

function sourceMatchesEvent(piece: SourcedPiece): boolean {
  if (piece.payload === null) return false;
  let payload: unknown;
  try {
    payload = parsePayload(piece.payload);
  } catch {
    return false;
  }
  const added = sourceOfAddedSchema.safeParse(payload);
  return (
    added.success &&
    added.data.id === piece.id &&
    added.data.source === piece.source &&
    added.data.external === piece.external &&
    added.data.seenHash === piece.seenHash
  );
}

function workSourcesMatch(ctx: EngineContext): Omit<ConformanceCheck, 'id'> {
  const title = 'Every piece of work has the source its ledger event gave it.';
  const differing: string[] = [];
  let differ = 0;
  let compared = 0;
  let after: (typeof workItems.$inferSelect)['id'] | undefined;
  for (;;) {
    const page = ctx.store.db
      .select({
        id: workItems.id,
        source: workItems.source,
        external: workItems.external,
        seenHash: workItems.seenHash,
        payload: events.payload,
      })
      .from(workItems)
      .leftJoin(events, eq(events.seq, workItems.eventSeq))
      .where(after === undefined ? undefined : gt(workItems.id, after))
      .orderBy(asc(workItems.id))
      .limit(WORK_PAGE)
      .all();
    for (const piece of page) {
      if (sourceMatchesEvent(piece)) continue;
      differ++;
      if (differing.length < MAX_NAMED) differing.push(piece.id);
    }
    compared += page.length;
    const last = page.at(-1);
    if (page.length < WORK_PAGE || last === undefined) break;
    after = last.id;
  }
  if (differ > 0) {
    return {
      title,
      pass: false,
      detail: `${differ} of ${compared} pieces do not match the event that added them: ${named(differing, differ)}.`,
    };
  }
  return {
    title,
    pass: true,
    detail:
      compared === 1
        ? '1 piece agrees with the ledger.'
        : `${compared} pieces agree with the ledger.`,
  };
}

function rowsMatchEvents(ctx: EngineContext): Omit<ConformanceCheck, 'id'> {
  const title = 'Every stored row holds what its ledger events state.';
  const differing: string[] = [];
  const unstated: string[] = [];
  let differ = 0;
  let compared = 0;
  for (const table of REBUILT_TABLES) {
    const comparison = rowDifferences(ctx.store.db, table);
    compared += comparison.compared;
    differ += comparison.differing;
    for (const row of comparison.differences) {
      if (differing.length === MAX_NAMED) break;
      differing.push(rowDifferenceNamed(table, row));
    }
    if (comparison.notComparable.length > 0) {
      unstated.push(`${table} in ${comparison.notComparable.join(', ')}`);
    }
  }
  const left =
    unstated.length === 0
      ? ''
      : ` Fields no event carries are not comparable: ${unstated.join('; ')}.`;
  return differ === 0
    ? {
        title,
        pass: true,
        detail: `${compared} rows of ${REBUILT_TABLES.length} tables hold what their events state.${left}`,
      }
    : {
        title,
        pass: false,
        detail: `${differ} of ${compared} rows differ from their events: ${named(differing, differ)}.${left}`,
      };
}

function rowDifferenceNamed(table: RebuiltTable, row: RowDifference): string {
  if (row.stored) return `${table} row ${row.id} (${row.fields.join(', ')})`;
  const id = row.id === null ? '' : ` ${row.id}`;
  return `${table} row${id} of event ${row.eventSeq} (no stored row)`;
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
  workSourcesMatch,
  rowsMatchEvents,
];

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
