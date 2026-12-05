import {and, desc, eq, lt, sql, type SQL} from 'drizzle-orm';
import {z} from 'zod';

import {
  describeValue,
  errorChain,
  errorCode,
  pageLimit,
  requireWhole,
  truncate,
  valueWithoutSecrets,
  withoutSecrets,
  type RunId,
} from '@lilcaddie/shared';

import {appendEvent, liveRun} from '../store/ledger.js';
import {
  ACTIVITY_SOURCES,
  activity,
  type ActivityRow,
  type ActivitySource,
} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

const MAX_ARGS_CHARS = 2_000;
const MAX_ERROR_CHARS = 500;
const MAX_NAME_CHARS = 120;
const MAX_ACTIVITY_PAGE = 500;

export const activityInputSchema = z.strictObject({
  source: z.enum(ACTIVITY_SOURCES),
  name: z.string().min(1),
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
  readonly errorsOnly?: boolean | undefined;
  readonly runId?: RunId | undefined;
  /** Only rows whose recorded arguments name this harness session. */
  readonly session?: string | undefined;
  readonly before?: number | undefined;
  readonly limit?: number | undefined;
}

export interface ActivityCount {
  readonly source: ActivitySource;
  readonly name: string;
  readonly calls: number;
  readonly errors: number;
  readonly meanMs: number;
}

export function describeFailure(error: unknown): {
  errorCode: string | undefined;
  errorMessage: string;
} {
  return {errorCode: errorCode(error), errorMessage: errorChain(error)};
}

export function recordActivity(
  tx: Tx,
  input: ActivityInput,
  actor: string
): {id: number; seq: number} {
  const parsed = activityInputSchema.parse(input);
  const name = parsed.name.slice(0, MAX_NAME_CHARS);
  const args = truncate(
    describeValue(valueWithoutSecrets(parsed.args ?? null)),
    MAX_ARGS_CHARS
  );
  const failure = parsed.ok
    ? {errorCode: null, errorMessage: null}
    : {
        errorCode: parsed.errorCode ?? null,
        errorMessage: truncate(
          withoutSecrets(parsed.errorMessage ?? 'No error message was given.'),
          MAX_ERROR_CHARS
        ),
      };
  const durationMs = Math.round(parsed.durationMs);

  const runId = liveRun(tx)?.id ?? null;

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
  if (query.session !== undefined) {
    filters.push(
      sql`case when json_valid(${activity.args}) then json_extract(${activity.args}, '$.session') end = ${query.session}`
    );
  }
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

const countsSchema = z.object({
  calls: z.number(),
  errors: z.number(),
  meanMs: z.number(),
});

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
