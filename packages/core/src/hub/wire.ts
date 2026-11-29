/**
 * What the hub and its clients say to each other, as zod schemas both sides
 * parse with. The message itself is defined in `../agent`; nothing about it is
 * restated here.
 */
import {z} from 'zod';

import {agentMessageSchema} from '../agent/messages.js';

/** The paths the hub answers. */
export const HUB_PATHS = {
  health: '/health',
  messages: '/messages',
  stream: '/stream',
} as const;

/**
 * The header a client names itself in: the actor recorded on the ledger
 * event, so that a message sent through the hub says which interface sent
 * it just as one recorded without a hub does.
 */
export const ACTOR_HEADER = 'x-looprig-actor';
/** What an actor may be: short, and nothing that could break a header. */
export const ACTOR_PATTERN = /^[\w:.@ -]{1,120}$/;

/** The name of the event a streamed message is sent as. */
export const MESSAGE_STREAM_EVENT = 'message';

/** The most bytes a request body may be; a message is far smaller. */
export const MAX_REQUEST_BYTES = 128 * 1024;

export const healthSchema = z.object({
  pid: z.number().int().positive(),
  startedAt: z.string().min(1),
  /** How many streams are open right now. */
  subscribers: z.number().int().min(0),
});
export type HubHealth = z.infer<typeof healthSchema>;

export const publishedSchema = z.object({
  message: agentMessageSchema,
  /** How many subscribers were handed the message as it was recorded. */
  delivered: z.number().int().min(0),
});
export type Published = z.infer<typeof publishedSchema>;

export const hubProblemSchema = z.object({error: z.string()});
export type HubProblem = z.infer<typeof hubProblemSchema>;
