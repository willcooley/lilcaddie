import {z} from 'zod';

import {recordActivity, queryActivity} from '../activity/activity.js';
import type {Conn, Tx} from '../store/store.js';
import {agentNameSchema, messagesAfter, type AgentMessage} from './messages.js';

export const DELIVERY_ACTIVITY = 'agent:delivery';

export const MAX_DELIVERED = 20;
const DELIVERIES_SCANNED = 300;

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

function deliveriesTo(conn: Conn, agent: string): DeliveryRecord[] {
  const found: DeliveryRecord[] = [];
  for (const row of queryActivity(conn, {
    name: DELIVERY_ACTIVITY,
    limit: DELIVERIES_SCANNED,
  })) {
    let args: unknown;
    try {
      args = JSON.parse(row.args);
    } catch {
      continue;
    }
    const parsed = deliveryRecordSchema.safeParse(args);
    if (parsed.success && parsed.data.agent === agent) found.push(parsed.data);
  }
  return found;
}

export function undelivered(conn: Conn, input: DeliveryInput): AgentMessage[] {
  const parsed = deliveryInputSchema.parse(input);
  const earlier = deliveriesTo(conn, parsed.agent);
  const own = earlier.filter(record => record.session === parsed.session);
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
  return messagesAfter(conn, {
    after: earlier[0]?.upTo ?? 0,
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
