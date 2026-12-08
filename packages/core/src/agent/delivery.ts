import {and, desc, eq, sql, type SQL} from 'drizzle-orm';
import {z} from 'zod';

import {recordActivity} from '../activity/activity.js';
import {activity} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';
import {agentNameSchema, messagesAfter, type AgentMessage} from './messages.js';

export const DELIVERY_ACTIVITY = 'agent:delivery';

export const MAX_DELIVERED = 20;

export const deliveryRecordSchema = z.object({
  agent: z.string(),
  session: z.string().nullable(),
  upTo: z.number().int().min(0),
  count: z.number().int().min(0),
  via: z.string(),
});
export type DeliveryRecord = z.infer<typeof deliveryRecordSchema>;

export const deliveryInputSchema = z.strictObject({
  agent: agentNameSchema,
  session: z.string().min(1).nullable(),
  via: z.string().min(1),
  consecutiveLimit: z.number().int().positive().optional(),
});
export type DeliveryInput = z.infer<typeof deliveryInputSchema>;

/** A field of a delivery record, read in SQL; null where the row's arguments are not JSON. */
function field(key: 'agent' | 'session'): SQL {
  return sql`CASE WHEN json_valid(${activity.args}) THEN json_extract(${activity.args}, ${`$.${key}`}) END`;
}

/**
 * The newest delivery records to this agent, newest first: of one session where
 * `session` is given (null is a delivery to no session), of any otherwise. Read
 * by agent from the whole record, so an agent quiet for a long time still has
 * its last delivery found and is not handed old messages again.
 */
function deliveriesTo(
  conn: Conn,
  agent: string,
  session: string | null | undefined,
  limit: number
): DeliveryRecord[] {
  const rows = conn
    .select({args: activity.args})
    .from(activity)
    .where(
      and(
        eq(activity.name, DELIVERY_ACTIVITY),
        sql`${field('agent')} = ${agent}`,
        session === undefined
          ? undefined
          : session === null
            ? sql`${field('session')} IS NULL`
            : sql`${field('session')} = ${session}`
      )
    )
    .orderBy(desc(activity.id))
    .limit(limit)
    .all();
  const found: DeliveryRecord[] = [];
  for (const row of rows) {
    let args: unknown;
    try {
      args = JSON.parse(row.args);
    } catch {
      // The SQL above read it as JSON, so this does not happen; a row that does not parse is no delivery.
      continue;
    }
    const parsed = deliveryRecordSchema.safeParse(args);
    if (parsed.success && parsed.data.agent === agent) found.push(parsed.data);
  }
  return found;
}

export function undelivered(conn: Conn, input: DeliveryInput): AgentMessage[] {
  const parsed = deliveryInputSchema.parse(input);
  const own = deliveriesTo(
    conn,
    parsed.agent,
    parsed.session,
    Math.max(1, parsed.consecutiveLimit ?? 1)
  );
  if (
    parsed.consecutiveLimit !== undefined &&
    own.length >= parsed.consecutiveLimit &&
    own
      .slice(0, parsed.consecutiveLimit)
      .every(record => record.via === parsed.via)
  ) {
    return [];
  }
  // One position per name, not per session: a message to a name is handed to the first session of that name that asks, once, and none is skipped.
  const [last] = deliveriesTo(conn, parsed.agent, undefined, 1);
  return messagesAfter(conn, {
    after: last?.upTo ?? 0,
    to: parsed.agent,
    limit: MAX_DELIVERED,
  });
}

export function takeUndelivered(
  tx: Tx,
  input: DeliveryInput,
  actor: string
): AgentMessage[] {
  const messages = undelivered(tx, input);
  const last = messages.at(-1);
  if (last === undefined) return [];
  recordActivity(
    tx,
    {
      source: 'harness',
      name: DELIVERY_ACTIVITY,
      args: {
        agent: input.agent,
        session: input.session,
        upTo: last.seq,
        count: messages.length,
        via: input.via,
      } satisfies DeliveryRecord,
      ok: true,
      durationMs: 0,
    },
    actor
  );
  return messages;
}
