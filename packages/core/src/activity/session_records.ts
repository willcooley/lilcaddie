/**
 * Two things a harness's hooks record about a session, kept in the activity
 * record: what the person typed, and how many tokens have been used.
 *
 * The hook that writes them and whatever reads them back (the viewer) both
 * take the names and shapes from here, so they cannot drift apart.
 */
import {z} from 'zod';

/** The activity name a prompt is recorded under. */
export const PROMPT_ACTIVITY = 'prompt';
/** The activity name a token reading is recorded under. */
export const TOKENS_ACTIVITY = 'tokens';

/** A prompt as it is stored. */
export const promptRecordSchema = z.object({
  /** What the person typed, cut to what an activity record holds. */
  prompt: z.string(),
  /** How long it was before any cut. */
  chars: z.number(),
  /** The harness's own name for the session, if it gave one. */
  session: z.string().nullable(),
});
export type PromptRecord = z.infer<typeof promptRecordSchema>;

/** A token reading as it is stored: a session's use so far, at one moment. */
export const tokenReadingSchema = z.object({
  /** The harness's own name for the session the reading is of. */
  session: z.string(),
  /** Prompt tokens sent fresh, so far. */
  input: z.number(),
  /** Tokens the model wrote, so far. */
  output: z.number(),
  /** Prompt tokens served from the cache, so far. */
  cacheRead: z.number(),
  /** Prompt tokens written to the cache, so far. */
  cacheWrite: z.number(),
  /** All four together. */
  total: z.number(),
  /** Used since the session's previous reading; the whole, for its first. */
  delta: z.number(),
});
export type TokenReading = z.infer<typeof tokenReadingSchema>;
