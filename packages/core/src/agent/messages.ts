/**
 * Messages between agents.
 *
 * A message is one ledger event and nothing else: the ledger is already an
 * ordered, append-only log, so an event's number is the message's id and the
 * place a reader resumes from. There is no table beside it and no "read"
 * flag: a message is not taken off anything by being delivered.
 *
 * Delivery is not done here. The hub (`../hub`) records a message with
 * {@link recordMessage} and then hands it to whoever is listening; a listener
 * that was away reads what it missed with {@link messagesAfter}.
 */
import {and, asc, desc, eq, gt, sql} from 'drizzle-orm';
import {z} from 'zod';

import {pageLimit, requireWhole} from '@looprig/shared';

import {appendEvent, parsePayload, type EventKind} from '../store/ledger.js';
import {events} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

/** The ledger event a message is. */
export const MESSAGE_EVENT = 'agent.message' satisfies EventKind;

/** The most text one message carries (ENGINEERING.md D10). */
export const MAX_MESSAGE_CHARS = 16_000;
const MAX_REFERENCE_CHARS = 120;
const DEFAULT_MESSAGE_PAGE = 100;
/** The most messages one read returns. */
export const MAX_MESSAGE_PAGE = 500;

/**
 * An agent's name, which is also the topic its messages are published on:
 * lower-case letters, digits and `.` `_` `:` `-`, starting with a letter or
 * digit. `claude:reviewer`, `codex`, `orchestrator`.
 */
export const agentNameSchema = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9._:-]{0,63}$/,
    'An agent name is 1 to 64 characters: lower-case letters, digits and . _ : - , starting with a letter or digit.'
  );

/**
 * The agent name everything arriving over A2A is sent as, and the name an
 * agent answers to reach whoever called. What comes from it comes from
 * outside this machine.
 */
export const A2A_AGENT = 'a2a';

/** One message to record. Parsed, because it arrives from outside. */
export const messageInputSchema = z.strictObject({
  /** Who is sending. */
  from: agentNameSchema,
  /** Who it is for: the topic it is published on. */
  to: agentNameSchema,
  body: z.string().min(1).max(MAX_MESSAGE_CHARS),
  /** The piece of work this belongs to, shared by every message about it. */
  contextId: z.string().min(1).max(MAX_REFERENCE_CHARS).optional(),
  /** The delegated task this is about. */
  taskId: z.string().min(1).max(MAX_REFERENCE_CHARS).optional(),
  /** The number of the message this answers. */
  replyTo: z.number().int().positive().optional(),
});
export type MessageInput = z.infer<typeof messageInputSchema>;

/**
 * A recorded message: what was sent, its number in the ledger, when, and
 * which interface recorded it.
 */
export const agentMessageSchema = messageInputSchema.extend({
  seq: z.number().int().positive(),
  createdAt: z.string().min(1),
  /**
   * The ledger event's actor: the interface that recorded the message and
   * the caller it knew, e.g. `mcp:claude-code` or `cli:alice`. `from` is
   * what the message says; this is who looprig saw send it.
   */
  sentBy: z.string(),
});
export type AgentMessage = z.infer<typeof agentMessageSchema>;

export interface MessageQuery {
  /** Return messages numbered above this. Defaults to 0: from the start. */
  readonly after?: number | undefined;
  /** Only messages for this agent. */
  readonly to?: string | undefined;
  readonly limit?: number | undefined;
}

/**
 * Records one message as a ledger event, in the caller's transaction, and
 * returns it with the number it was given.
 *
 * @throws ZodError when `input` is not a message.
 */
export function recordMessage(
  tx: Tx,
  input: MessageInput,
  actor: string
): AgentMessage {
  const parsed = messageInputSchema.parse(input);
  const event = appendEvent(tx, {
    kind: MESSAGE_EVENT,
    actor,
    payload: parsed,
  });
  return {
    ...parsed,
    seq: event.seq,
    createdAt: event.createdAt,
    sentBy: actor,
  };
}

/**
 * Reads recorded messages in the order they were sent, oldest first, from
 * just after `query.after`. Pass the last message's `seq` as `after` to read
 * on; an empty answer means there is nothing newer.
 *
 * @throws LooprigError `E_INVALID_INPUT` for an `after` or `limit` that is
 *     not a whole number.
 */
export function messagesAfter(
  conn: Conn,
  query: MessageQuery = {}
): AgentMessage[] {
  const after = requireWhole(query.after ?? 0, 'after');
  const limit = pageLimit(query.limit, DEFAULT_MESSAGE_PAGE, MAX_MESSAGE_PAGE);
  const filters = [eq(events.kind, MESSAGE_EVENT), gt(events.seq, after)];
  if (query.to !== undefined) {
    filters.push(sql`json_extract(${events.payload}, '$.to') = ${query.to}`);
  }
  return conn
    .select({
      seq: events.seq,
      payload: events.payload,
      createdAt: events.createdAt,
      actor: events.actor,
    })
    .from(events)
    .where(and(...filters))
    .orderBy(asc(events.seq))
    .limit(limit)
    .all()
    .map(toMessage);
}

/** A ledger row as the message it records. */
function toMessage(row: {
  readonly seq: number;
  readonly payload: string;
  readonly createdAt: string;
  readonly actor: string;
}): AgentMessage {
  // Our own database is still outside the process (ENGINEERING.md D1).
  return agentMessageSchema.parse({
    ...parsePayload(row.payload),
    seq: row.seq,
    createdAt: row.createdAt,
    sentBy: row.actor,
  });
}

/**
 * The most recently recorded messages, newest first: what a page showing
 * "what is being said" reads. At most {@link MAX_MESSAGE_PAGE}.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a `limit` that is not a whole
 *     number.
 */
export function latestMessages(conn: Conn, limit?: number): AgentMessage[] {
  return conn
    .select({
      seq: events.seq,
      payload: events.payload,
      createdAt: events.createdAt,
      actor: events.actor,
    })
    .from(events)
    .where(eq(events.kind, MESSAGE_EVENT))
    .orderBy(desc(events.seq))
    .limit(pageLimit(limit, DEFAULT_MESSAGE_PAGE, MAX_MESSAGE_PAGE))
    .all()
    .map(toMessage);
}
