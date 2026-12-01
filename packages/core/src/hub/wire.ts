import {z} from 'zod';

import {agentMessageSchema} from '../agent/messages.js';

export const HUB_PATHS = {
  health: '/health',
  messages: '/messages',
  stream: '/stream',
} as const;

export const ACTOR_HEADER = 'x-lilcaddie-actor';
export const ACTOR_PATTERN = /^[\w:.@ -]{1,120}$/;

export const MESSAGE_STREAM_EVENT = 'message';

export const MAX_REQUEST_BYTES = 128 * 1024;

export const healthSchema = z.object({
  pid: z.number().int().positive(),
  startedAt: z.string().min(1),
  subscribers: z.number().int().min(0),
});
export type HubHealth = z.infer<typeof healthSchema>;

export const publishedSchema = z.object({
  message: agentMessageSchema,
  delivered: z.number().int().min(0),
});
export type Published = z.infer<typeof publishedSchema>;

export const hubProblemSchema = z.object({error: z.string()});
export type HubProblem = z.infer<typeof hubProblemSchema>;
