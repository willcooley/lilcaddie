import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {childEnv, resolveProgram, sha256} from '@lilcaddie/shared';

import {commandRunner, gitOnRunner} from '../loop/remote_exec.js';
import {filterOverrides} from './git_filters.js';

const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BUFFER_BYTES = 256 * 1024 * 1024;
export const SAFE_GIT_OPTIONS: readonly string[] = [
  '-c',
  'core.fsmonitor=false',
  '-c',
  `core.hooksPath=${os.devNull}`,
];

const GIT_QUESTIONS: ReadonlySet<string> = new Set([
  'ls-files',
  'diff',
  'rev-parse',
  'worktree',
]);

const GIT_REFUSED_OPTIONS: readonly string[] = [
  '--output',
  '--ext-diff',
  '--textconv',
  '--exec-path',
  '--upload-pack',
  '--receive-pack',
];

export function isGitQuestion(args: readonly string[]): boolean {
  const [command, ...rest] = args;
  if (command === undefined || !GIT_QUESTIONS.has(command)) return false;
  if (command === 'worktree' && rest[0] !== 'list') return false;
  const end = rest.indexOf('--');
  const options = end === -1 ? rest : rest.slice(0, end);
  return !options.some(option =>
    GIT_REFUSED_OPTIONS.some(
      refused => option === refused || option.startsWith(`${refused}=`)
    )
  );
}

const COMMIT_NAME = /^[0-9a-f]{40,64}$/;
const MAX_PARENT_DIRECTORIES = 64;

export function gitEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(childEnv()).filter(([name]) => !name.startsWith('GIT_'))
  );
}

const EXCLUDE_STATE = ':(exclude).lilcaddie/state';

function git(root: string, args: readonly string[]): string | null {
  const runner = commandRunner();
  return runner === undefined ? gitHere(root, args) : gitOnRunner(runner, args);
}

interface GitRan {
  readonly ok: boolean;
  readonly out: string | null;
  readonly said: string | null;
}

/**
 * Runs git under the rules every call here keeps: a fixed program, safe
 * options, filters overridden, no inherited `GIT_*`, a timeout, no shell.
 * Null when git cannot be run safely in `cwd`.
 */
function runGit(cwd: string, args: readonly string[]): GitRan | null {
  const program = resolveProgram('git', cwd);
  if (program === null) return null;
  const filters = filterOverrides(cwd);
  if (filters === null) return null;
  const result = spawnSync(
    // git by a fixed name, its arguments a list, no shell.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    program,
    [...SAFE_GIT_OPTIONS, ...filters, ...args],
    {
      cwd,
      encoding: 'utf8',
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_BUFFER_BYTES,
      windowsHide: true,
      env: gitEnv(),
    }
  );
  const out: unknown = result.stdout;
  const said: unknown = result.stderr;
  return {
    ok: result.status === 0,
    out: typeof out === 'string' ? out : null,
    said: typeof said === 'string' ? said : null,
  };
}

export function gitHere(root: string, args: readonly string[]): string | null {
  if (!isGitQuestion(args)) return null;
  const ran = runGit(root, args);
  return ran?.ok === true ? ran.out : null;
}

export function worktreeFingerprint(
  root: string,
  exclude: readonly string[] = []
): string | null {
  const scope = ['--', '.', EXCLUDE_STATE, ...exclude.map(excludeLiteral)];
  const staged = git(root, ['ls-files', '--stage', '-z', ...scope]);
  const unstaged = git(root, [
    'diff',
    '--no-ext-diff',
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
        return `${file}:unreadable`;
      }
    });
  return sha256([staged, unstaged, ...untrackedHashes].join('\n')).slice(0, 16);
}

function excludeLiteral(file: string): string {
  return `:(exclude,literal)${file}`;
}

const ABSENT = 'absent';

function contentHash(root: string, file: string): string {
  try {
    return sha256(fs.readFileSync(path.join(root, file)));
  } catch {
    return ABSENT;
  }
}

export interface WorktreeState {
  readonly head: string | null;
  readonly dirty: Readonly<Record<string, string>>;
}

function insideGitTree(root: string): boolean {
  let directory = path.resolve(root);
  for (let depth = 0; depth < MAX_PARENT_DIRECTORIES; depth++) {
    if (fs.existsSync(path.join(directory, '.git'))) return true;
    const parent = path.dirname(directory);
    if (parent === directory) return false;
    directory = parent;
  }
  return false;
}

export function headCommit(root: string): string | null {
  // Asked of git only where there is a repository to ask: a run starts in many places that have none.
  if (commandRunner() === undefined && !insideGitTree(root)) return null;
  const head = git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'])?.trim();
  return head !== undefined && COMMIT_NAME.test(head) ? head : null;
}

export function worktreeState(root: string): WorktreeState | null {
  const changed = changedWorktreeFiles(root);
  if (changed === null) return null;
  const head = git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']);
  const dirty: Record<string, string> = {};
  for (const file of changed) dirty[file] = contentHash(root, file);
  return {head: head === null ? null : head.trim(), dirty};
}

export function changedSince(
  root: string,
  before: WorktreeState
): string[] | null {
  const now = worktreeState(root);
  if (now === null) return null;
  const changed = new Set<string>();
  if (now.head !== before.head) {
    if (now.head === null || before.head === null) return null;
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
      if (file !== '' && !Object.hasOwn(before.dirty, file)) changed.add(file);
    }
  }
  for (const [file, hash] of Object.entries(now.dirty)) {
    if (!Object.hasOwn(before.dirty, file) || before.dirty[file] !== hash) {
      changed.add(file);
    }
  }
  for (const [file, hash] of Object.entries(before.dirty)) {
    if (!Object.hasOwn(now.dirty, file) && contentHash(root, file) !== hash) {
      changed.add(file);
    }
  }
  return [...changed].sort();
}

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

export interface GitWorktree {
  readonly path: string;
  readonly head: string | null;
  readonly branch: string | null;
  readonly main: boolean;
  readonly locked: boolean;
  readonly prunable: boolean;
}

const BRANCH_PREFIX = 'refs/heads/';

export function listGitWorktrees(root: string): GitWorktree[] | null {
  const listed = git(root, ['worktree', 'list', '--porcelain']);
  if (listed === null) return null;
  const worktrees: GitWorktree[] = [];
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

const REF_NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;

export function changedFromRef(
  root: string,
  ref: string,
  paths: readonly string[]
): string[] | null {
  if (!REF_NAME.test(ref) || ref.includes('..') || paths.length === 0) {
    return null;
  }
  const commit = git(root, [
    'rev-parse',
    '--verify',
    `${ref}^{commit}`,
  ])?.trim();
  if (commit === undefined || !COMMIT_NAME.test(commit)) return null;
  const differing = git(root, [
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--name-only',
    '-z',
    commit,
    '--',
    ...paths,
  ]);
  const untracked = git(root, [
    'ls-files',
    '--others',
    '--exclude-standard',
    '-z',
    '--',
    ...paths,
  ]);
  if (differing === null || untracked === null) return null;
  return [
    ...new Set(
      `${differing}\0${untracked}`.split('\0').filter(file => file !== '')
    ),
  ].sort();
}

const MAX_GIT_SAID_CHARS = 300;

interface GitWritten {
  readonly ok: boolean;
  readonly said: string;
}

/** Runs a git command that changes the repository. Null when git cannot be run safely in `cwd`. */
function gitWrite(cwd: string, args: readonly string[]): GitWritten | null {
  const ran = runGit(cwd, args);
  if (ran === null) return null;
  const said = ran.said?.trim() ?? '';
  return {
    ok: ran.ok,
    said: said === '' ? 'it gave no reason' : said.slice(0, MAX_GIT_SAID_CHARS),
  };
}

const WORK_BRANCH = /^work\/w_[a-z0-9]{8,32}$/;
const RUN_BRANCH = /^run\/[a-z][a-z0-9-]{0,62}$/;

export type AddedWorktree =
  | {readonly ok: true; readonly path: string; readonly branch: string}
  | {readonly ok: false; readonly problem: string};

export function addWorktree(
  root: string,
  branch: string,
  folder: string
): AddedWorktree {
  if (commandRunner() !== undefined) {
    return {
      ok: false,
      problem:
        'A worktree is made on the machine the repository is on, not from the sandbox.',
    };
  }
  if (!WORK_BRANCH.test(branch) && !RUN_BRANCH.test(branch)) {
    return {
      ok: false,
      problem: `"${branch}" is not a branch lilcaddie makes a worktree on.`,
    };
  }
  const target = path.resolve(path.dirname(root), folder);
  if (
    path.dirname(target) !== path.dirname(path.resolve(root)) ||
    fs.existsSync(target)
  ) {
    return {
      ok: false,
      problem: `${target} already exists, or is not beside the repository.`,
    };
  }
  const made = gitWrite(root, ['worktree', 'add', '-q', '-b', branch, target]);
  if (made === null) {
    return {ok: false, problem: 'git could not be run safely here.'};
  }
  if (!made.ok) {
    return {
      ok: false,
      problem: `git could not make the worktree: ${made.said}`,
    };
  }
  return {ok: true, path: target, branch};
}

/** The commit a local branch points at, or null when there is no such branch. */
export function branchCommit(root: string, name: string): string | null {
  if (!REF_NAME.test(name) || name.includes('..')) return null;
  const commit = gitHere(root, [
    'rev-parse',
    '--verify',
    '--quiet',
    `refs/heads/${name}^{commit}`,
  ])?.trim();
  return commit !== undefined && COMMIT_NAME.test(commit) ? commit : null;
}

/**
 * The files under `paths` that `commit` changed since it left `base`, or null
 * when git could not say.
 */
export function changedOnBranch(
  root: string,
  base: string,
  commit: string,
  paths: readonly string[]
): string[] | null {
  if (!COMMIT_NAME.test(base) || !COMMIT_NAME.test(commit)) return null;
  const differing = gitHere(root, [
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--name-only',
    '-z',
    `${base}...${commit}`,
    '--',
    ...paths,
  ]);
  return differing === null
    ? null
    : differing.split('\0').filter(file => file !== '');
}

export type ScratchWorktree =
  | {readonly ok: true; readonly path: string}
  | {readonly ok: false; readonly problem: string};

/**
 * Makes a worktree of one commit, on no branch, in a new folder under the
 * system's temporary folder. The caller removes it with
 * `removeScratchWorktree`, on every path.
 */
export function addScratchWorktree(
  root: string,
  commit: string
): ScratchWorktree {
  if (!COMMIT_NAME.test(commit)) {
    return {ok: false, problem: `"${commit}" is not a commit.`};
  }
  const folder = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-landing-'))
  );
  const made = gitWrite(root, [
    'worktree',
    'add',
    '-q',
    '--detach',
    folder,
    commit,
  ]);
  if (made?.ok !== true) {
    removeScratchWorktree(root, folder);
    return {
      ok: false,
      problem:
        made === null
          ? 'git could not be run safely here.'
          : `git could not make a place to work in: ${made.said}`,
    };
  }
  return {ok: true, path: folder};
}

const REMOVE_RETRIES = 5;

/**
 * Removes a scratch worktree and its folder. Answers whether the folder is
 * gone; it does not throw, since it runs where a result is already on its way.
 */
export function removeScratchWorktree(root: string, folder: string): boolean {
  gitWrite(root, ['worktree', 'remove', '--force', folder]);
  try {
    fs.rmSync(folder, {
      recursive: true,
      force: true,
      maxRetries: REMOVE_RETRIES,
    });
  } catch {
    // The folder stays; the answer below says so, and the caller reports it.
  }
  gitWrite(root, ['worktree', 'prune']);
  return !fs.existsSync(folder);
}

export type Merged =
  | {readonly outcome: 'merged' | 'conflicts'}
  | {readonly outcome: 'failed'; readonly problem: string};

/**
 * Merges one commit into a scratch worktree with a merge commit of its own.
 * A merge that conflicts is aborted, leaving the worktree as it was.
 */
export function mergeInto(
  folder: string,
  commit: string,
  message: string
): Merged {
  if (!COMMIT_NAME.test(commit)) {
    return {outcome: 'failed', problem: `"${commit}" is not a commit.`};
  }
  const merged = gitWrite(folder, [
    'merge',
    '-q',
    '--no-ff',
    '--no-edit',
    '--no-gpg-sign',
    '-m',
    message,
    commit,
  ]);
  if (merged === null) {
    return {outcome: 'failed', problem: 'git could not be run safely here.'};
  }
  if (merged.ok) return {outcome: 'merged'};
  const unmerged = gitHere(folder, ['ls-files', '--unmerged']);
  gitWrite(folder, ['merge', '--abort']);
  return unmerged !== null && unmerged.trim() !== ''
    ? {outcome: 'conflicts'}
    : {outcome: 'failed', problem: `git could not merge: ${merged.said}`};
}

/** Puts a scratch worktree back on one commit. Files git does not track stay. */
export function resetScratch(folder: string, commit: string): boolean {
  return (
    COMMIT_NAME.test(commit) &&
    gitWrite(folder, ['reset', '-q', '--hard', commit])?.ok === true
  );
}

/** Makes a new branch at a commit. False when it exists or git refuses. */
export function createBranch(
  root: string,
  name: string,
  commit: string
): boolean {
  return (
    REF_NAME.test(name) &&
    !name.includes('..') &&
    COMMIT_NAME.test(commit) &&
    gitWrite(root, ['branch', '--no-track', name, commit])?.ok === true
  );
}

// Undoes addWorktree: for a checkout that was made and then could not be used.
export function removeWorktree(
  root: string,
  folder: string,
  branch: string
): void {
  const program = resolveProgram('git', root);
  const filters = filterOverrides(root);
  const ask = (args: readonly string[]): void => {
    if (program === null || filters === null) return;
    // git by a fixed name, its arguments a list, no shell.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    spawnSync(program, [...SAFE_GIT_OPTIONS, ...filters, ...args], {
      cwd: root,
      encoding: 'utf8',
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_BUFFER_BYTES,
      windowsHide: true,
      env: gitEnv(),
    });
  };
  ask(['worktree', 'remove', '--force', folder]);
  fs.rmSync(folder, {recursive: true, force: true});
  ask(['worktree', 'prune']);
  if (WORK_BRANCH.test(branch) || RUN_BRANCH.test(branch)) {
    ask(['branch', '-D', branch]);
  }
}
