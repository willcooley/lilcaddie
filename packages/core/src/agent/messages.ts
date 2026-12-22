import {and, asc, desc, eq, gt, sql} from 'drizzle-orm';
import {z} from 'zod';

import {pageLimit, requireWhole, withoutSecrets} from '@lilcaddie/shared';

import {appendEvent, parsePayload, type EventKind} from '../store/ledger.js';
import {events} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

export const MESSAGE_EVENT = 'agent.message' satisfies EventKind;

export const MAX_MESSAGE_CHARS = 16_000;
const MAX_REFERENCE_CHARS = 120;
const DEFAULT_MESSAGE_PAGE = 100;
export const MAX_MESSAGE_PAGE = 500;

export const agentNameSchema = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9._:-]{0,63}$/,
    'An agent name is 1 to 64 characters: lower-case letters, digits and . _ : - , starting with a letter or digit.'
  );

export const A2A_AGENT = 'a2a';

export const messageInputSchema = z.strictObject({
  from: agentNameSchema,
  to: agentNameSchema,
  body: z.string().min(1).max(MAX_MESSAGE_CHARS),
  contextId: z.string().min(1).max(MAX_REFERENCE_CHARS).optional(),
  taskId: z.string().min(1).max(MAX_REFERENCE_CHARS).optional(),
  replyTo: z.number().int().positive().optional(),
});
export type MessageInput = z.infer<typeof messageInputSchema>;

export const agentMessageSchema = messageInputSchema.extend({
  seq: z.number().int().positive(),
  createdAt: z.string().min(1),
  sentBy: z.string(),
});
export type AgentMessage = z.infer<typeof agentMessageSchema>;

export interface MessageQuery {
  readonly after?: number | undefined;
  readonly to?: string | undefined;
  readonly limit?: number | undefined;
}

export function recordMessage(
  tx: Tx,
  input: MessageInput,
  actor: string
): AgentMessage {
  const given = messageInputSchema.parse(input);
  // A message is kept in the ledger for good, so a secret of this machine's environment is taken out of it first.
  const parsed = {...given, body: withoutSecrets(given.body)};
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

function toMessage(row: {
  readonly seq: number;
  readonly payload: string;
  readonly createdAt: string;
  readonly actor: string;
}): AgentMessage {
  return agentMessageSchema.parse({
    ...parsePayload(row.payload),
    seq: row.seq,
    createdAt: row.createdAt,
    sentBy: row.actor,
  });
}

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
