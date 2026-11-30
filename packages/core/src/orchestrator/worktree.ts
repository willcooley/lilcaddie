import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {childEnv, resolveProgram, sha256} from '@looprig/shared';

import {commandRunner, gitOnRunner} from '../loop/remote_exec.js';
import {filterOverrides} from './git_filters.js';

const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BUFFER_BYTES = 256 * 1024 * 1024;
/**
 * Given to every git this module starts, before its command.
 *
 * A repository's own `.git/config` can name programs for git to run, and
 * git runs them for commands that only read: `core.fsmonitor` on any look
 * at the working tree, and the `post-index-change` hook whenever a status
 * refreshes the index. An agent that can write the repository (the
 * sandbox mounts it) could have looprig start a program of its choosing on
 * the person's machine merely by being asked how the tree stands. looprig
 * needs neither, so both are switched off for its own calls.
 *
 * A filter driver is a third way, and has no switch of its own: the
 * drivers the repository defines are overridden one by one for each call
 * (`git_filters.ts`). A `textconv` driver is a fourth; the one command that
 * could use it is told not to.
 */
export const SAFE_GIT_OPTIONS: readonly string[] = [
  '-c',
  'core.fsmonitor=false',
  '-c',
  `core.hooksPath=${os.devNull}`,
];

/** The git commands looprig runs: each only reads. */
const GIT_QUESTIONS: ReadonlySet<string> = new Set([
  'ls-files',
  'diff',
  'rev-parse',
  'worktree',
]);

/**
 * Options that would make one of those commands do more than answer: write
 * a file, or start a program.
 */
const GIT_REFUSED_OPTIONS: readonly string[] = [
  '--output',
  '--ext-diff',
  '--textconv',
  '--exec-path',
  '--upload-pack',
  '--receive-pack',
];

/**
 * Whether `args` is a question looprig asks git: one of the few commands it
 * uses, named first (so nothing can stand in front of it to reconfigure
 * git: `-c`, `-C`, `--git-dir`), and without an option that writes a file
 * or starts a program. `worktree` only ever lists.
 */
export function isGitQuestion(args: readonly string[]): boolean {
  const [command, ...rest] = args;
  if (command === undefined || !GIT_QUESTIONS.has(command)) return false;
  if (command === 'worktree' && rest[0] !== 'list') return false;
  // Options end at `--`; what follows are paths, whatever they look like.
  const end = rest.indexOf('--');
  const options = end === -1 ? rest : rest.slice(0, end);
  return !options.some(option =>
    GIT_REFUSED_OPTIONS.some(
      refused => option === refused || option.startsWith(`${refused}=`)
    )
  );
}

/** A commit's name as git prints it: nothing that could be read as an option. */
const COMMIT_NAME = /^[0-9a-f]{40,64}$/;

/**
 * The environment git is given: this one's, without the variables that
 * tell git where its repository or configuration is. looprig asks about
 * the repository it is in, with that repository's configuration.
 */
function gitEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(childEnv()).filter(([name]) => !name.startsWith('GIT_'))
  );
}

/** looprig's own state must not count as a change to the working tree. */
const EXCLUDE_STATE = ':(exclude).looprig/state';

/**
 * Runs git in `root`; returns stdout, or null if it failed for any reason.
 * Where a runner is named (looprig in the sandbox), the host's git is asked
 * instead: see `gitOnRunner`.
 */
function git(root: string, args: readonly string[]): string | null {
  const runner = commandRunner();
  return runner === undefined ? gitHere(root, args) : gitOnRunner(runner, args);
}

/**
 * git, always this machine's: what a runner does with the questions it is
 * sent. Returns stdout, or null if it failed for any reason.
 */
export function gitHere(root: string, args: readonly string[]): string | null {
  // Only what looprig itself asks: a caller may be the sandbox's side of
  // the runner, and what it sends is not trusted to be one of these.
  if (!isGitQuestion(args)) return null;
  // Never the repository's own `git.exe`: see `resolveProgram`.
  const program = resolveProgram('git', root);
  if (program === null) return null;
  // Nor a program its own configuration names as a filter.
  const filters = filterOverrides(root);
  if (filters === null) return null;
  const result = spawnSync(
    program,
    [...SAFE_GIT_OPTIONS, ...filters, ...args],
    {
      cwd: root,
      encoding: 'utf8',
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_BUFFER_BYTES,
      windowsHide: true,
      env: gitEnv(),
    }
  );
  // `stdout` is typed as string but is null when git could not be spawned.
  const stdout: unknown = result.stdout;
  return result.status === 0 && typeof stdout === 'string' ? stdout : null;
}

/**
 * Fingerprints the content of a git working tree: what is staged, what is
 * changed but unstaged, and every untracked, unignored file. It does not
 * depend on HEAD, so it works before the first commit, and committing without
 * changing content leaves it unchanged.
 *
 * @param exclude Paths relative to `root` to leave out as well, each taken
 *     literally: files looprig writes itself, which are not the user's work.
 * @returns null when `root` is not a git working tree or git is unavailable.
 *     Callers must treat null as "cannot tell", never as "unchanged".
 */
export function worktreeFingerprint(
  root: string,
  exclude: readonly string[] = []
): string | null {
  const scope = ['--', '.', EXCLUDE_STATE, ...exclude.map(excludeLiteral)];
  const staged = git(root, ['ls-files', '--stage', '-z', ...scope]);
  const unstaged = git(root, [
    'diff',
    '--no-ext-diff',
    // A `textconv` driver is a program too.
    '--no-textconv',
    '--no-color',
    ...scope,
  ]);
  const untracked = git(root, [
    'ls-files',
    '--others',
    '--exclude-standard',
    '-z',
    ...scope,
  ]);
  if (staged === null || unstaged === null || untracked === null) return null;
  const untrackedHashes = untracked
    .split('\0')
    .filter(file => file !== '')
    .sort()
    .map(file => {
      try {
        return `${file}:${sha256(fs.readFileSync(path.join(root, file)))}`;
      } catch {
        // Listed but unreadable (deleted mid-scan, or a directory entry):
        // its name alone still distinguishes this state from one without it.
        return `${file}:unreadable`;
      }
    });
  return sha256([staged, unstaged, ...untrackedHashes].join('\n')).slice(0, 16);
}

/** A pathspec that leaves out exactly `file`, whatever characters it has. */
function excludeLiteral(file: string): string {
  return `:(exclude,literal)${file}`;
}

/** What stands in for the content of a file that is not there. */
const ABSENT = 'absent';

/** The hash of a file's bytes as they are on disk, or {@link ABSENT}. */
function contentHash(root: string, file: string): string {
  try {
    return sha256(fs.readFileSync(path.join(root, file)));
  } catch {
    // Deleted, or not a regular file: either way there is no content.
    return ABSENT;
  }
}

/**
 * How a working tree stood at one moment: the commit it was on, and the
 * content of every file that differed from that commit.
 */
export interface WorktreeState {
  /** The commit checked out, or null before the first commit. */
  readonly head: string | null;
  /** Each file that differed from `head`, with the hash of its content. */
  readonly dirty: Readonly<Record<string, string>>;
}

/**
 * Records how the working tree stands, so that a later call to
 * {@link changedSince} can say what has changed in between.
 *
 * @returns null when `root` is not a git working tree or git is unavailable.
 */
export function worktreeState(root: string): WorktreeState | null {
  const changed = changedWorktreeFiles(root);
  if (changed === null) return null;
  const head = git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']);
  const dirty: Record<string, string> = {};
  for (const file of changed) dirty[file] = contentHash(root, file);
  return {head: head === null ? null : head.trim(), dirty};
}

/**
 * Lists the files whose content differs now from what it was when `before`
 * was taken, whether the change is still uncommitted or was committed since.
 * Paths are posix, relative to `root`, and sorted.
 *
 * @returns null when that cannot be told: `root` is not a git working tree,
 *     or the commit `before` was on can no longer be compared with.
 */
export function changedSince(
  root: string,
  before: WorktreeState
): string[] | null {
  const now = worktreeState(root);
  if (now === null) return null;
  const changed = new Set<string>();
  if (now.head !== before.head) {
    // Without both commits there is nothing to compare; say so rather than
    // guess.
    if (now.head === null || before.head === null) return null;
    // Read back from the record: a commit's name, or it is not compared.
    if (!COMMIT_NAME.test(before.head) || !COMMIT_NAME.test(now.head)) {
      return null;
    }
    const committed = git(root, [
      'diff',
      '--name-only',
      '-z',
      before.head,
      now.head,
      '--',
      '.',
      EXCLUDE_STATE,
    ]);
    if (committed === null) return null;
    for (const file of committed.split('\0')) {
      // A file that was already modified at entry and has since been
      // committed as it stood is judged by its content, below.
      if (file !== '' && !Object.hasOwn(before.dirty, file)) changed.add(file);
    }
  }
  for (const [file, hash] of Object.entries(now.dirty)) {
    // Not modified at entry and modified now: git itself says it changed.
    if (!Object.hasOwn(before.dirty, file) || before.dirty[file] !== hash) {
      changed.add(file);
    }
  }
  for (const [file, hash] of Object.entries(before.dirty)) {
    // Modified at entry and clean now: reverted, or committed. Only its
    // content says which.
    if (!Object.hasOwn(now.dirty, file) && contentHash(root, file) !== hash) {
      changed.add(file);
    }
  }
  return [...changed].sort();
}

/**
 * Lists the files git would consider part of the working tree: tracked, plus
 * untracked and not ignored. Paths are posix and relative to `root`.
 *
 * @returns null when `root` is not a git working tree or git is unavailable.
 */
export function listWorktreeFiles(root: string): string[] | null {
  const listed = git(root, [
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '-z',
    '--',
    '.',
    EXCLUDE_STATE,
  ]);
  if (listed === null) return null;
  return [...new Set(listed.split('\0').filter(file => file !== ''))].sort();
}

/**
 * Lists the files that differ from the last commit: staged, changed but
 * unstaged, and untracked and not ignored. Paths are posix and relative to
 * `root`. Works before the first commit.
 *
 * @returns null when `root` is not a git working tree or git is unavailable.
 */
export function changedWorktreeFiles(root: string): string[] | null {
  const scope = ['--', '.', EXCLUDE_STATE];
  const unstaged = git(root, [
    'ls-files',
    '--modified',
    '--others',
    '--exclude-standard',
    '-z',
    ...scope,
  ]);
  const staged = git(root, ['diff', '--cached', '--name-only', '-z', ...scope]);
  if (unstaged === null || staged === null) return null;
  return [
    ...new Set(
      `${unstaged}\0${staged}`.split('\0').filter(file => file !== '')
    ),
  ].sort();
}

/**
 * One checkout of a repository: its main one, or one added beside it with
 * `git worktree add` (which is what tools such as Worktrunk do).
 */
export interface GitWorktree {
  /** Where it is, as git prints it: absolute, with forward slashes. */
  readonly path: string;
  /** The commit checked out, or null before the first commit. */
  readonly head: string | null;
  /** The branch checked out, without `refs/heads/`; null when detached. */
  readonly branch: string | null;
  /** True for the repository's main checkout, which git lists first. */
  readonly main: boolean;
  /** True when it is locked against being pruned or moved. */
  readonly locked: boolean;
  /** True when its folder is gone, so `git worktree prune` would drop it. */
  readonly prunable: boolean;
}

const BRANCH_PREFIX = 'refs/heads/';

/**
 * Lists every checkout of the repository `root` is in, the main one first.
 * A bare repository's own entry is left out: nothing is checked out there.
 *
 * @returns null when `root` is not in a git repository or git is unavailable.
 */
export function listGitWorktrees(root: string): GitWorktree[] | null {
  const listed = git(root, ['worktree', 'list', '--porcelain']);
  if (listed === null) return null;
  const worktrees: GitWorktree[] = [];
  // One block of `name value` lines per checkout, blocks parted by a blank line.
  for (const [index, block] of listed.split(/\r?\n\r?\n/).entries()) {
    const fields = new Map<string, string>();
    for (const line of block.split(/\r?\n/)) {
      if (line === '') continue;
      const space = line.indexOf(' ');
      fields.set(
        space < 0 ? line : line.slice(0, space),
        space < 0 ? '' : line.slice(space + 1)
      );
    }
    const where = fields.get('worktree');
    if (where === undefined || fields.has('bare')) continue;
    const branch = fields.get('branch');
    worktrees.push({
      path: where,
      head: fields.get('HEAD') ?? null,
      branch:
        branch === undefined
          ? null
          : branch.startsWith(BRANCH_PREFIX)
            ? branch.slice(BRANCH_PREFIX.length)
            : branch,
      main: index === 0,
      locked: fields.has('locked'),
      prunable: fields.has('prunable'),
    });
  }
  return worktrees;
}
