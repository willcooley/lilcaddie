/**
 * What Worktrunk knows about a repository's checkouts, when it is installed.
 *
 * Worktrunk (https://worktrunk.dev) manages git worktrees, and `wt list
 * --format=json` says things about each that git alone does not: its pull
 * request, how its checks stand, how far it is from the default branch, and
 * a marker a person or an agent put on it. The viewer adds those to a
 * checkout it already knows about from git. It never depends on them: with
 * no Worktrunk, or one that answers in a form this does not know, there is
 * simply nothing to add.
 */
import {spawnSync} from 'node:child_process';

import {resolveProgram} from '@looprig/shared';
import {z} from 'zod';

/** Worktrunk is asked, not waited on: a slow answer is no answer. */
const TIMEOUT_MS = 8_000;
const MAX_BUFFER_BYTES = 8 * 1024 * 1024;

/**
 * The programs to try, in order. On Windows `wt` is Windows Terminal, which
 * would open a window, so only the name Worktrunk installs itself under
 * there is tried.
 */
const PROGRAMS: readonly string[] =
  process.platform === 'win32' ? ['git-wt'] : ['wt', 'git-wt'];

/** The parts of `wt list --format=json` (schema 2) the viewer reads. */
const listSchema = z.object({
  schema: z.literal(2),
  items: z.array(
    z.object({
      branch: z.string().nullish(),
      default_branch: z
        .object({ahead: z.number().nullish(), behind: z.number().nullish()})
        .nullish(),
      pr: z
        .object({number: z.number().nullish(), url: z.string().nullish()})
        .nullish(),
      checks: z.object({status: z.string().nullish()}).nullish(),
      marker: z.string().nullish(),
    })
  ),
});

/** What Worktrunk adds to one branch's checkout. */
export interface Forge {
  /** The branch's pull request, when it has one. */
  readonly pr: {readonly number: number; readonly url: string | null} | null;
  /** How its checks stand (`passed`, `running`, `failed`, …), when known. */
  readonly checks: string | null;
  /** The marker set on the branch, when there is one. */
  readonly marker: string | null;
  /** Commits it has that the default branch has not, and the other way. */
  readonly ahead: number | null;
  readonly behind: number | null;
}

/**
 * Reads what `wt list --format=json` printed.
 *
 * @returns What it says about each branch, by branch name; or null when the
 *     text is not that command's output in the form this knows.
 */
export function parseWorktrunkList(text: string): Map<string, Forge> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = listSchema.safeParse(raw);
  if (!parsed.success) return null;
  const byBranch = new Map<string, Forge>();
  for (const item of parsed.data.items) {
    if (item.branch === null || item.branch === undefined) continue;
    const number = item.pr?.number;
    byBranch.set(item.branch, {
      pr:
        number === null || number === undefined
          ? null
          : {number, url: item.pr?.url ?? null},
      checks: item.checks?.status ?? null,
      marker: item.marker ?? null,
      ahead: item.default_branch?.ahead ?? null,
      behind: item.default_branch?.behind ?? null,
    });
  }
  return byBranch;
}

/**
 * Asks Worktrunk about the repository `root` is in.
 *
 * @returns null when Worktrunk is not installed, does not answer in time, or
 *     answers in a form this does not know.
 */
export function readWorktrunk(root: string): Map<string, Forge> | null {
  for (const name of PROGRAMS) {
    // Never a program of that name placed in the repository itself.
    const program = resolveProgram(name, root);
    if (program === null) continue;
    const result = spawnSync(program, ['list', '--format=json'], {
      cwd: root,
      encoding: 'utf8',
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
      windowsHide: true,
    });
    // `stdout` is typed as string but is null when nothing could be spawned.
    const stdout: unknown = result.stdout;
    if (result.status !== 0 || typeof stdout !== 'string') continue;
    const parsed = parseWorktrunkList(stdout);
    if (parsed !== null) return parsed;
  }
  return null;
}
