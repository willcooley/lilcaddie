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

/** The activity name an exposure is recorded under. */
export const EXPOSURE_ACTIVITY = 'exposure';

/**
 * An exposure as it is stored: which text a status put in front of an agent
 * in one attempt at one phase. It names the text by hash and the memories by
 * id, so that how the attempt came out can later be set beside exactly what
 * was shown (`../engine/tuning.ts`).
 */
export const exposureRecordSchema = z.object({
  loop: z.string(),
  /** The phase's id. */
  phase: z.string(),
  /** The attempt the status was shown in, counted from 0. */
  attempt: z.number(),
  /** The SHA-256 of the phase's instructions as they were shown. */
  instructions: z.string(),
  /** The skill the status named for the phase, if it named one. */
  skill: z.string().nullable(),
  /** The ids of the memories shown, in the order they were shown. */
  memories: z.array(z.string()),
});
export type ExposureRecord = z.infer<typeof exposureRecordSchema>;

/** The activity name a prompt briefing is recorded under. */
export const BRIEFING_ACTIVITY = 'briefing';

/**
 * A prompt briefing as it is stored: what was looked up for the names in a
 * prompt and sent along with it (`../engine/briefing.ts`). Like an exposure,
 * it names what was shown and does not hold it.
 */
export const briefingRecordSchema = z.object({
  /** The harness's own name for the session, if it gave one. */
  session: z.string().nullable(),
  /** The phase an active run was in, or null outside one. */
  phase: z.string().nullable(),
  /** The definitions shown, each as `<file>#<name>`. */
  symbols: z.array(z.string()),
  /** The ids of the memories shown, in the order they were shown. */
  memories: z.array(z.string()),
});
export type BriefingRecord = z.infer<typeof briefingRecordSchema>;

/**
 * A record's stored arguments read back as `schema` describes, or null where
 * they are not that: not JSON (arguments cut short by the bound on what a
 * record keeps), or JSON of another shape.
 */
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
