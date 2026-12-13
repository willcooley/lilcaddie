import {z} from 'zod';

import {oneLine} from '@lilcaddie/shared';

/** The most findings one review may keep. */
export const MAX_KEPT_FINDINGS = 200;
/** How much of a finding's problem is kept. */
export const MAX_PROBLEM_CHARS = 300;
const MAX_KEPT_ANSWERS = 1_000;
const MAX_ID_CHARS = 20;
const MAX_VERDICT_CHARS = 40;

const FINDING_SEVERITIES = ['Critical', 'Important', 'Minor'] as const;

/** How a later review answers an earlier finding. */
const ANSWER_STATUSES = ['closed', 'open'] as const;
export type AnswerStatus = (typeof ANSWER_STATUSES)[number];

const idSchema = z
  .string()
  .max(MAX_ID_CHARS)
  .regex(/^[A-Za-z][A-Za-z0-9]*-\d+$/);

const keptFindingSchema = z.object({
  id: idSchema,
  severity: z.enum(FINDING_SEVERITIES),
  problem: z
    .string()
    .transform(text => oneLine(text).slice(0, MAX_PROBLEM_CHARS)),
});

const keptAnswerSchema = z.object({
  id: idSchema,
  status: z.enum(ANSWER_STATUSES),
});

/**
 * What a gate hands back of the review document it read, for the record: the
 * verdict, whether that verdict approves, the findings, and the answers the
 * document gives to findings of earlier reviews. It is written into the
 * event of the judging, and a later visit to the phase is held to it.
 */
export const keptReviewSchema = z.object({
  verdict: z.string().max(MAX_VERDICT_CHARS),
  approved: z.boolean(),
  findings: z.array(keptFindingSchema).max(MAX_KEPT_FINDINGS),
  answers: z.array(keptAnswerSchema).max(MAX_KEPT_ANSWERS),
});

export type KeptFinding = z.infer<typeof keptFindingSchema>;
export type KeptReview = z.infer<typeof keptReviewSchema>;
