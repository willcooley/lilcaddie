import {z} from 'zod';

import type {SignoffKind} from '../store/schema.js';
import type {HashedLibrary} from './library.js';
import {STANDARDS_STAGES, controlIdSchema} from './schema.js';

/** What the subject of a sign-off that clears a capability begins with, before the capability's id. */
export const CAPABILITY_SUBJECT = 'capability:';

/** The most controls a record names; a manifest past it is refused before anything is recorded. */
export const MAX_RECORDED_CONTROLS = 1_000;

export const CONTROL_STATUSES = [
  'pass',
  'fail',
  'unjudged',
  'not-applicable',
] as const;
export type ControlStatus = (typeof CONTROL_STATUSES)[number];

/**
 * What a standards gate puts into the ledger with its judging: which library, at which level, the obligations by
 * control id and the manifest's hash, and, once enforced, each control's result. It is small on purpose: what each
 * control asks is read back from the library by its hash.
 */
export const standardsRecordSchema = z.strictObject({
  stage: z.enum(STANDARDS_STAGES),
  manifest: z.string().min(1).max(100),
  library: z.strictObject({
    version: z.string().min(1).max(40),
    hash: z.string().min(1).max(100),
  }),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  controls: z.array(controlIdSchema).max(MAX_RECORDED_CONTROLS),
  results: z
    .array(
      z.strictObject({
        control: controlIdSchema,
        status: z.enum(CONTROL_STATUSES),
      })
    )
    .max(MAX_RECORDED_CONTROLS)
    .optional(),
});
export type StandardsRecord = z.output<typeof standardsRecordSchema>;

/** A person's sign-off as the gate reads it: only those in force are handed over. */
export interface Signoff {
  readonly id: string;
  readonly kind: SignoffKind;
  readonly subject: string;
  readonly hash: string | null;
  readonly runId: string | null;
  readonly reason: string;
  readonly by: string;
  readonly createdAt: string;
}

/** A standards record an earlier judging of this run kept, with where it is in the ledger. */
export interface RecordedStandards {
  readonly seq: number;
  readonly phase: string;
  readonly record: StandardsRecord;
}

/** What the store gives a standards gate: everything it reads that is not a file of the repository. */
export interface StandardsAccess {
  /** The run being judged; null where there is none, as when a gate is tried on its own. */
  readonly runId: string | null;
  /**
   * The library to judge by. Without a hash, the one this build ships, a copy of which is kept by its hash. With
   * one, the copy kept under that hash, or null when none is.
   */
  library(hash?: string): HashedLibrary | null;
  /** The sign-offs in force. */
  signoffs(): readonly Signoff[];
  /** The records that passing judgings of standards gates kept earlier in this run, oldest first. */
  recorded(): readonly RecordedStandards[];
}
