import {z} from 'zod';

import {httpsAddressSchema} from '../engine/context.js';
import {COMMIT_NAME} from '../orchestrator/git_copy.js';

/**
 * The shapes of what the `gh` program prints, for the command line to check
 * its answers against. Only the fields that are read are named; GitHub sends
 * many more.
 */

const idSchema = z.number().int().positive();

/** What `gh pr view --json number,url,state,headRefOid` prints for the pull request of a branch. */
export const ghPullRequestSchema = z.object({
  number: idSchema,
  url: httpsAddressSchema,
  state: z.string().min(1),
  headRefOid: z.string().regex(COMMIT_NAME),
});

/** The signed-in account, as `gh api user` gives it. */
export const ghUserSchema = z.object({login: z.string().min(1)});

/** One page of a pull request's comments. The author is null for an account that no longer exists. */
export const ghCommentsPageSchema = z.array(
  z.object({
    id: idSchema,
    user: z.object({login: z.string()}).nullable(),
    body: z.string(),
  })
);

/** The comment GitHub answers with once it has created or changed one. */
export const ghCommentSchema = z.object({
  id: idSchema,
  html_url: httpsAddressSchema,
});

/** The states lilcaddie gives a commit status. */
const COMMIT_STATUS_STATES = ['success', 'failure', 'error'] as const;
export type CommitStatusState = (typeof COMMIT_STATUS_STATES)[number];

/** The commit status GitHub answers with once it has set one. */
export const ghStatusSchema = z.object({
  state: z.enum(COMMIT_STATUS_STATES),
  context: z.string().min(1),
});
export type GhStatus = Readonly<z.infer<typeof ghStatusSchema>>;

/** A commit's statuses, the latest of each name, as `gh api repos/{owner}/{repo}/commits/<commit>/status` gives them. Another tool's status may be `pending`. */
export const ghCombinedStatusSchema = z.object({
  statuses: z.array(
    z.object({
      context: z.string(),
      state: z.string(),
      description: z.string().nullable(),
    })
  ),
});
