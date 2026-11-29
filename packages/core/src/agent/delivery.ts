/**
 * Handing a session the messages sent to its agent, each one once.
 *
 * A harness session is not a process that can listen to the hub: it is
 * reached only when one of its hooks runs. So a hook asks here for what is
 * new, and what it was given is written down as an activity record: which
 * agent, which session, up to which message number. The next hook reads on
 * from there.
 *
 * Nothing about a message changes when it is delivered, and the same message
 * is delivered to each session that listens as its name. The record is what
 * a session has seen, not a mark on the message.
 */
import {z} from 'zod';

import {recordActivity, queryActivity} from '../activity/activity.js';
import type {Conn, Tx} from '../store/store.js';
import {agentNameSchema, messagesAfter, type AgentMessage} from './messages.js';

/** The activity name a delivery is recorded under. */
export const DELIVERY_ACTIVITY = 'agent:delivery';

/** The most messages one delivery hands over (ENGINEERING.md D10). */
export const MAX_DELIVERED = 20;
/** Earlier deliveries looked through to find where a session got to. */
const DELIVERIES_SCANNED = 300;

/** A delivery as it is stored. */
export const deliveryRecordSchema = z.object({
  /** The agent name the session listens as. */
  agent: z.string(),
  /** The harness's own name for the session, if it gave one. */
  session: z.string().nullable(),
  /** The number of the last message handed over. */
  upTo: z.number().int().min(0),
  /** How many messages were handed over. */
  count: z.number().int().min(0),
  /** The hook event that carried them, e.g. `post-tool` or `stop`. */
  via: z.string(),
});
export type DeliveryRecord = z.infer<typeof deliveryRecordSchema>;

/** Who is asking for their messages, and through what. */
export const deliveryInputSchema = z.strictObject({
  agent: agentNameSchema,
  session: z.string().min(1).nullable(),
  via: z.string().min(1),
  /**
   * When set, nothing is delivered if this session's last that-many
   * deliveries were all made the same way as this one. It is how a delivery
   * that makes an agent carry on (a stop hook) is kept from doing so forever.
   */
  consecutiveLimit: z.number().int().positive().optional(),
});
export type DeliveryInput = z.infer<typeof deliveryInputSchema>;

/** This agent's earlier deliveries, newest first. */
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
      // Cut short when it was stored: not a record this can read.
      continue;
    }
    const parsed = deliveryRecordSchema.safeParse(args);
    if (parsed.success && parsed.data.agent === agent) found.push(parsed.data);
  }
  return found;
}

/**
 * The messages for `input.agent` that `input.session` has not been handed,
 * oldest first, at most {@link MAX_DELIVERED}. Reads only; see
 * {@link takeUndelivered} for handing them over.
 *
 * A session with no delivery of its own starts where the last session
 * listening as the same name got to, so that a new session picks up what
 * arrived while nobody was there and is not handed the whole history.
 */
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
  return messagesAfter(conn, {
    after: (own[0] ?? earlier[0])?.upTo ?? 0,
    to: parsed.agent,
    limit: MAX_DELIVERED,
  });
}

/**
 * Hands over what {@link undelivered} finds and records that it did, in the
 * caller's transaction, so that two hooks of one session running at once
 * cannot both be given the same message. Records nothing when there is
 * nothing to hand over.
 */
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
