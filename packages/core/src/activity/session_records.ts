import {z} from 'zod';

export const PROMPT_ACTIVITY = 'prompt';
export const TOKENS_ACTIVITY = 'tokens';

export const promptRecordSchema = z.object({
  prompt: z.string(),
  chars: z.number(),
  session: z.string().nullable(),
  /** The name the session went by; missing from records made before it was kept. */
  agent: z.string().optional(),
});
export type PromptRecord = z.infer<typeof promptRecordSchema>;

export const tokenReadingSchema = z.object({
  session: z.string(),
  /** The name the session went by; missing from records made before it was kept. */
  agent: z.string().optional(),
  input: z.number(),
  output: z.number(),
  cacheRead: z.number(),
  cacheWrite: z.number(),
  total: z.number(),
  delta: z.number(),
});
export type TokenReading = z.infer<typeof tokenReadingSchema>;

export const EXPOSURE_ACTIVITY = 'exposure';

export const exposureRecordSchema = z.object({
  loop: z.string(),
  phase: z.string(),
  attempt: z.number(),
  instructions: z.string(),
  skill: z.string().nullable(),
  memories: z.array(z.string()),
});
export type ExposureRecord = z.infer<typeof exposureRecordSchema>;

export const BRIEFING_ACTIVITY = 'briefing';

export const briefingRecordSchema = z.object({
  session: z.string().nullable(),
  phase: z.string().nullable(),
  symbols: z.array(z.string()),
  memories: z.array(z.string()),
});
export type BriefingRecord = z.infer<typeof briefingRecordSchema>;

export function readRecord<T>(schema: z.ZodType<T>, args: string): T | null {
  let value: unknown;
  try {
    value = JSON.parse(args);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
