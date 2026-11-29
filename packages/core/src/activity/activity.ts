/**
 * The activity record: every tool call and command, including the ones that
 * failed and the ones that changed nothing.
 *
 * The rest of the ledger records what changed. This records what was
 * attempted — which is the only place a refused, rejected or failed call
 * appears at all. Each call is a ledger event, so the record is append-only
 * and tamper-evident, with a table beside it for querying.
 *
 * Interface layers record through `logActivity` in `../project`, which
 * finds and opens the store itself and never throws.
 */
import {and, desc, eq, lt, sql, type SQL} from 'drizzle-orm';
import {z} from 'zod';

import {
  describeValue,
  errorChain,
  errorCode,
  pageLimit,
  requireWhole,
  truncate,
  type RunId,
} from '@looprig/shared';

import {appendEvent} from '../store/ledger.js';
import {
  ACTIVITY_SOURCES,
  LIVE_STATUSES,
  activity,
  cursors,
  runs,
  type ActivityRow,
  type ActivitySource,
} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

/** Bounds on what one record keeps (ENGINEERING.md D10). */
const MAX_ARGS_CHARS = 2_000;
const MAX_ERROR_CHARS = 500;
const MAX_NAME_CHARS = 120;
const MAX_ACTIVITY_PAGE = 500;

/** One call to record. Parsed, because interface layers assemble it. */
export const activityInputSchema = z.strictObject({
  source: z.enum(ACTIVITY_SOURCES),
  name: z.string().min(1),
  /** The arguments as given. Stored as bounded canonical JSON. */
  args: z.unknown().optional(),
  ok: z.boolean(),
  errorCode: z.string().optional(),
  errorMessage: z.string().optional(),
  durationMs: z.number().min(0),
});
export type ActivityInput = z.input<typeof activityInputSchema>;

export interface ActivityQuery {
  readonly source?: ActivitySource | undefined;
  readonly name?: string | undefined;
  /** Only calls that failed. */
  readonly errorsOnly?: boolean | undefined;
  readonly runId?: RunId | undefined;
  /** Return records older than this id (for paging backwards). */
  readonly before?: number | undefined;
  readonly limit?: number | undefined;
}

export interface ActivityCount {
  readonly source: ActivitySource;
  readonly name: string;
  readonly calls: number;
  readonly errors: number;
  /** Mean duration in milliseconds, rounded. */
  readonly meanMs: number;
}

/**
 * Describes a thrown value as the error fields of an activity record.
 * Use it wherever a call's failure is caught.
 */
export function describeFailure(error: unknown): {
  errorCode: string | undefined;
  errorMessage: string;
} {
  return {errorCode: errorCode(error), errorMessage: errorChain(error)};
}

/**
 * Records one call: a ledger event and its row, in the caller's transaction.
 * The call is attributed to the run that is live on the main cursor, if any.
 */
export function recordActivity(
  tx: Tx,
  input: ActivityInput,
  actor: string
): {id: number; seq: number} {
  const parsed = activityInputSchema.parse(input);
  const name = parsed.name.slice(0, MAX_NAME_CHARS);
  // Arguments are whatever a caller sent. One with no canonical form is
  // described instead, so the call is still recorded.
  const args = truncate(describeValue(parsed.args ?? null), MAX_ARGS_CHARS);
  const failure = parsed.ok
    ? {errorCode: null, errorMessage: null}
    : {
        errorCode: parsed.errorCode ?? null,
        errorMessage: truncate(
          parsed.errorMessage ?? 'No error message was given.',
          MAX_ERROR_CHARS
        ),
      };
  const durationMs = Math.round(parsed.durationMs);

  const live = tx
    .select({id: runs.id, status: runs.status})
    .from(cursors)
    .innerJoin(runs, eq(runs.id, cursors.runId))
    .where(eq(cursors.id, 'main'))
    .get();
  const runId =
    live !== undefined && LIVE_STATUSES.includes(live.status) ? live.id : null;

  const event = appendEvent(tx, {
    runId,
    kind: 'activity.recorded',
    actor,
    payload: {
      source: parsed.source,
      name,
      ok: parsed.ok,
      ...failure,
      durationMs,
      args,
    },
  });
  const inserted = tx
    .insert(activity)
    .values({
      source: parsed.source,
      name,
      runId,
      ok: parsed.ok,
      ...failure,
      durationMs,
      args,
      actor,
      eventSeq: event.seq,
      createdAt: event.createdAt,
    })
    .run();
  return {id: Number(inserted.lastInsertRowid), seq: event.seq};
}

/** Reads the activity record, newest first. */
export function queryActivity(
  conn: Conn,
  query: ActivityQuery = {}
): ActivityRow[] {
  const limit = pageLimit(query.limit, 50, MAX_ACTIVITY_PAGE);
  const filters: SQL[] = [];
  if (query.source !== undefined)
    filters.push(eq(activity.source, query.source));
  if (query.name !== undefined) filters.push(eq(activity.name, query.name));
  if (query.errorsOnly === true) filters.push(eq(activity.ok, false));
  if (query.runId !== undefined) filters.push(eq(activity.runId, query.runId));
  if (query.before !== undefined) {
    filters.push(lt(activity.id, requireWhole(query.before, 'before')));
  }
  return conn
    .select()
    .from(activity)
    .where(and(...filters))
    .orderBy(desc(activity.id))
    .limit(limit)
    .all();
}

/**
 * The aggregate columns of a summary row. A `sql<T>` annotation is only a
 * claim about what the database returns, so the values are typed `unknown`
 * and parsed here.
 */
const countsSchema = z.object({
  calls: z.number(),
  errors: z.number(),
  meanMs: z.number(),
});

/** Calls and errors per tool or command, busiest first. */
export function summarizeActivity(conn: Conn, runId?: RunId): ActivityCount[] {
  const rows = conn
    .select({
      source: activity.source,
      name: activity.name,
      calls: sql<unknown>`count(*)`,
      errors: sql<unknown>`sum(case when ${activity.ok} then 0 else 1 end)`,
      meanMs: sql<unknown>`round(avg(${activity.durationMs}))`,
    })
    .from(activity)
    .where(runId === undefined ? undefined : eq(activity.runId, runId))
    .groupBy(activity.source, activity.name)
    .orderBy(sql`count(*) desc`, activity.name)
    .all();
  return rows.map(row => ({
    source: row.source,
    name: row.name,
    ...countsSchema.parse(row),
  }));
}
