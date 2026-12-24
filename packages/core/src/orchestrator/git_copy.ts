import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  LilCaddieError,
  isInside,
  removeTree,
  resolveProgram,
} from '@lilcaddie/shared';

import {
  PLANTED_REPOSITORY,
  SAFE_GIT_OPTIONS,
  gitEnv,
  inPlantedRepository,
} from './git_filters.js';
import {changedWorktreeFiles, gitHere} from './worktree.js';

const COPY_TIMEOUT_MS = 10 * 60 * 1000;
export const GIT_MAX_BUFFER_BYTES = 16 * 1024 * 1024;
const MAX_FILES_NAMED = 500;
const REMOVE_RETRIES = 5;

const FETCH_OPTIONS: readonly string[] = [
  '-c',
  'gc.auto=0',
  '-c',
  'maintenance.auto=false',
  '-c',
  'fetch.fsckObjects=true',
];

/** What reads another repository, which for a copy is always a folder of this machine. */
const READS_ANOTHER: ReadonlySet<string> = new Set([
  'clone',
  'fetch',
  'ls-remote',
]);
const FROM_FOLDERS = {GIT_ALLOW_PROTOCOL: 'file'} as const;

export const COMMIT_NAME = /^[0-9a-f]{40,64}$/;
const BRANCH_NAME =
  /^(?![-./])(?!.*(?:\.\.|\/[-.]|\/\/|@\{|\.lock(?:\/|$)))[A-Za-z0-9._/-]{1,100}(?<![./])$/;

export interface RepositoryCopy {
  readonly directory: string;
  readonly base: string;
  readonly start: string;
  readonly uncommitted: number;
  readonly carried: boolean;
  readonly included: readonly string[];
  readonly identified: boolean;
}

export interface CopyOptions {
  readonly changes?: boolean | undefined;
  readonly include?: readonly string[] | undefined;
  readonly at?: string | undefined;
}

export interface TakenBranch {
  readonly branch: string;
  readonly head: string;
  readonly commits: number;
  readonly files: readonly string[];
  readonly more: boolean;
}

export function gitRefusal(
  message: string,
  hint: string,
  cause?: unknown
): LilCaddieError {
  return new LilCaddieError(message, {code: 'E_INVALID_INPUT', hint, cause});
}

export interface GitInput {
  readonly input?: string | undefined;
  readonly maxBuffer?: number | undefined;
  readonly timeoutMs?: number | undefined;
}

export function runGit(
  cwd: string,
  args: readonly string[],
  extra: readonly string[] = [],
  environment: Readonly<Record<string, string>> = {},
  given: GitInput = {}
): {readonly ok: boolean; readonly out: string; readonly err: string} {
  const program = resolveProgram('git', cwd);
  if (program === null) {
    return {ok: false, out: '', err: 'git was not found on the PATH.'};
  }
  if (inPlantedRepository(cwd)) {
    return {ok: false, out: '', err: PLANTED_REPOSITORY};
  }
  // git by a fixed name, its arguments a list, no shell.
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
  const result = spawnSync(program, [...SAFE_GIT_OPTIONS, ...extra, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: given.timeoutMs ?? COPY_TIMEOUT_MS,
    maxBuffer: given.maxBuffer ?? GIT_MAX_BUFFER_BYTES,
    windowsHide: true,
    env: {
      ...gitEnv(),
      ...(READS_ANOTHER.has(args[0] ?? '') ? FROM_FOLDERS : {}),
      ...environment,
    },
    ...(given.input === undefined ? {} : {input: given.input}),
  });
  const out: unknown = result.stdout;
  const err: unknown = result.stderr;
  return {
    ok: result.status === 0,
    out: typeof out === 'string' ? out : '',
    err: typeof err === 'string' ? err.trim() : '',
  };
}

export function isBranchName(name: string): boolean {
  return BRANCH_NAME.test(name);
}

const CARRY_IDENTITY: readonly string[] = [
  '-c',
  'user.name=lilcaddie',
  '-c',
  'user.email=lilcaddie@localhost',
];
const STATE_PATH = '.lilcaddie/state';
const MAX_INCLUDED = 32;

const MAX_IDENTITY_LENGTH = 200;

function identityOptions(root: string): readonly string[] {
  const values = ['user.name', 'user.email'].map(key => {
    const asked = runGit(root, ['config', '--get', key]);
    return asked.ok ? asked.out.trim() : '';
  });
  const plain = values.every(
    value =>
      value !== '' &&
      value.length <= MAX_IDENTITY_LENGTH &&
      !/\p{Cc}/u.test(value)
  );
  const [name, email] = values;
  if (!plain || name === undefined || email === undefined) return [];
  return ['--config', `user.name=${name}`, '--config', `user.email=${email}`];
}

function commitOfWorkingTree(root: string, base: string): string | null {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-index-'));
  try {
    const index = path.join(scratch, 'index');
    const own = {GIT_INDEX_FILE: index};
    const real = gitHere(root, ['rev-parse', '--git-path', 'index'])?.trim();
    if (real !== undefined && real !== '') {
      try {
        fs.copyFileSync(path.resolve(root, real), index);
      } catch {
        // No index yet, or not readable: git builds one from the files.
      }
    }
    const added = runGit(root, ['add', '--all', '--', '.'], [], own);
    const cleared = added.ok
      ? runGit(
          root,
          [
            'rm',
            '--cached',
            '-r',
            '--quiet',
            '--ignore-unmatch',
            '--',
            STATE_PATH,
          ],
          [],
          own
        )
      : added;
    const tree = cleared.ok ? runGit(root, ['write-tree'], [], own) : cleared;
    const name = tree.out.trim();
    if (!tree.ok || !COMMIT_NAME.test(name)) {
      throw gitRefusal(
        `git could not take the uncommitted work in ${root}: ${tree.err || 'it did not say why.'}`,
        'Commit or stash the work yourself, or leave it behind with --committed-only.'
      );
    }
    const baseTree = runGit(root, ['rev-parse', '--verify', `${base}^{tree}`]);
    if (baseTree.ok && baseTree.out.trim() === name) return null;
    const made = runGit(
      root,
      [
        'commit-tree',
        name,
        '-p',
        base,
        '-m',
        'Work not yet committed when the sandboxed run started',
      ],
      CARRY_IDENTITY
    );
    const commit = made.out.trim();
    if (!made.ok || !COMMIT_NAME.test(commit)) {
      throw gitRefusal(
        `git could not record the uncommitted work in ${root}: ${made.err || 'it did not say why.'}`,
        'Commit or stash the work yourself, or leave it behind with --committed-only.'
      );
    }
    return commit;
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}

function carryInto(root: string, directory: string, commit: string): void {
  const ref = `refs/lilcaddie/carry/${commit}`;
  const named = runGit(root, ['update-ref', ref, commit]);
  try {
    const fetched = named.ok
      ? runGit(
          directory,
          [
            'fetch',
            '--quiet',
            '--no-tags',
            '--no-recurse-submodules',
            '--',
            root,
            ref,
          ],
          FETCH_OPTIONS
        )
      : named;
    const moved = fetched.ok
      ? runGit(directory, ['merge', '--quiet', '--ff-only', 'FETCH_HEAD'])
      : fetched;
    if (!moved.ok) {
      throw gitRefusal(
        `git could not bring the uncommitted work into the copy: ${moved.err || 'it did not say why.'}`,
        'Commit or stash the work yourself, or leave it behind with --committed-only.'
      );
    }
  } finally {
    runGit(root, ['update-ref', '-d', ref]);
  }
}

function includedPaths(root: string, include: readonly string[]): string[] {
  if (include.length > MAX_INCLUDED) {
    throw gitRefusal(
      `${include.length} paths were named to copy in, and at most ${MAX_INCLUDED} are taken.`,
      'Name a folder in place of the files in it.'
    );
  }
  return [...new Set(include)].map(given => {
    const absolute = path.resolve(root, given);
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    if (
      path.isAbsolute(given) ||
      relative === '' ||
      relative.startsWith('..') ||
      relative === '.git' ||
      relative.startsWith('.git/')
    ) {
      throw gitRefusal(
        `"${given}" is not a file or folder of this repository that can be copied in.`,
        'Name a path inside the repository, from its root, such as .env or node_modules. Its .git is never copied.'
      );
    }
    if (!fs.existsSync(absolute) || !isInside(root, absolute)) {
      throw gitRefusal(
        `"${given}" is not there, or is a link that leads out of the repository.`,
        'Name a file or folder that exists in the repository itself.'
      );
    }
    return relative;
  });
}

export function copyRepository(
  root: string,
  directory: string,
  options: CopyOptions = {}
): RepositoryCopy {
  const base = gitHere(root, [
    'rev-parse',
    '--verify',
    'HEAD^{commit}',
  ])?.trim();
  if (base === undefined || !COMMIT_NAME.test(base)) {
    throw gitRefusal(
      `${root} is not a git repository with a commit, so there is nothing to copy.`,
      'Commit the work you want the copy to have, then run this again.'
    );
  }
  if (fs.existsSync(directory)) {
    throw gitRefusal(
      `${directory} is already there.`,
      'Give a directory that does not exist yet.'
    );
  }
  const {at} = options;
  if (at !== undefined && (!COMMIT_NAME.test(at) || options.changes === true)) {
    throw gitRefusal(
      `"${at}" is not the full name of a commit, or the copy was also asked to carry work not yet committed, which belongs to another commit.`,
      'Name the commit by all of its hexadecimal digits, as `git rev-parse HEAD` prints it.'
    );
  }
  const included = includedPaths(root, options.include ?? []);
  const changed = changedWorktreeFiles(root);
  if (changed === null && options.changes === true) {
    throw gitRefusal(
      `git could not say which files in ${root} hold work that is not committed, so the copy cannot be sure to carry it.`,
      'Check that `git status` works in the repository, then run this again. To leave uncommitted work behind on purpose, pass --committed-only.'
    );
  }
  const uncommitted = changed?.length ?? 0;
  const identity = identityOptions(root);
  const parent = path.dirname(directory);
  fs.mkdirSync(parent, {recursive: true});
  const cloned = runGit(parent, [
    'clone',
    '--quiet',
    '--no-hardlinks',
    '--no-recurse-submodules',
    '--config',
    'core.autocrlf=false',
    ...identity,
    '--',
    root,
    directory,
  ]);
  if (!cloned.ok) {
    removeTree(directory);
    throw gitRefusal(
      `git could not copy ${root}: ${cloned.err || 'it did not say why.'}`,
      'Check that git works in the repository, then run this again.'
    );
  }
  try {
    if (at !== undefined) {
      const moved = runGit(directory, ['checkout', '--quiet', '--detach', at]);
      if (!moved.ok) {
        throw gitRefusal(
          `The copy could not be put at commit ${at}: ${moved.err || 'git did not say why.'}`,
          'The commit must be one this repository still has: `git cat-file -t <commit>` says whether it does.'
        );
      }
    }
    const work =
      options.changes === true && uncommitted > 0
        ? commitOfWorkingTree(root, base)
        : null;
    if (work !== null) carryInto(root, directory, work);
    for (const relative of included) {
      fs.cpSync(path.join(root, relative), path.join(directory, relative), {
        recursive: true,
        verbatimSymlinks: true,
      });
    }
    return {
      directory,
      base: at ?? base,
      start: work ?? at ?? base,
      uncommitted,
      carried: work !== null,
      included,
      identified: identity.length > 0,
    };
  } catch (error) {
    // What is left of the copy is removed if it can be; the error that stopped the copying is the one to report.
    removeTree(directory);
    throw error;
  }
}

const NO_SIGNING: readonly string[] = ['-c', 'commit.gpgsign=false'];

// Leaves the copy a repository of one commit: nothing of the history it was cloned with can be read back.
export function restartHistory(directory: string, message: string): void {
  const [name, email] = ['user.name', 'user.email'].map(key => {
    const asked = runGit(directory, ['config', '--get', key]);
    return asked.ok ? asked.out.trim() : '';
  });
  fs.rmSync(path.join(directory, '.git'), {
    recursive: true,
    force: true,
    maxRetries: REMOVE_RETRIES,
  });
  const steps: ReadonlyArray<readonly string[]> = [
    ['init', '--quiet'],
    ['config', 'core.autocrlf', 'false'],
    ['config', 'commit.gpgsign', 'false'],
    ...(name !== undefined && name !== '' && email !== undefined && email !== ''
      ? [
          ['config', 'user.name', name],
          ['config', 'user.email', email],
        ]
      : []),
    ['add', '--all', '--', '.'],
  ];
  let refused: ReturnType<typeof runGit> | null = null;
  for (const step of steps) {
    const ran = runGit(directory, step);
    if (ran.ok) continue;
    refused = ran;
    break;
  }
  const made =
    refused ??
    runGit(
      directory,
      ['commit', '--quiet', '--allow-empty', '-m', message],
      [...CARRY_IDENTITY, ...NO_SIGNING]
    );
  if (!made.ok) {
    throw gitRefusal(
      `git could not make the copy at ${directory} a repository of its own: ${made.err || 'it did not say why.'}`,
      'Check that git works in the repository, then run this again.'
    );
  }
}

function copyHead(root: string, copy: RepositoryCopy): string {
  const listed = runGit(root, ['ls-remote', '--', copy.directory, 'HEAD']);
  const head = /^([0-9a-f]{40,64})\s+HEAD$/m.exec(listed.out)?.[1];
  if (!listed.ok || head === undefined) {
    throw gitRefusal(
      `git could not read the copy at ${copy.directory}: ${listed.err || 'it has no commit to bring back.'}`,
      'The copy is still there. Look at it in an editor; do not run git in it.'
    );
  }
  return head;
}

function fetchBranch(
  root: string,
  copy: RepositoryCopy,
  head: string,
  branch: string
): TakenBranch {
  const fetched = runGit(
    root,
    [
      'fetch',
      '--quiet',
      '--no-tags',
      '--no-recurse-submodules',
      '--no-write-fetch-head',
      '--',
      copy.directory,
      `${head}:refs/heads/${branch}`,
    ],
    FETCH_OPTIONS
  );
  if (!fetched.ok) {
    throw gitRefusal(
      `git could not bring the copy’s commits back: ${fetched.err || 'it did not say why.'}`,
      'The copy is still there. Look at it in an editor; do not run git in it.'
    );
  }
  const counted = runGit(root, [
    'rev-list',
    '--count',
    `${copy.start}..${head}`,
  ]);
  const named = gitHere(root, [
    'diff',
    '--name-only',
    '--no-renames',
    '-z',
    copy.start,
    head,
  ]);
  const files = (named ?? '').split('\0').filter(file => file !== '');
  return {
    branch,
    head,
    commits:
      counted.ok && /^\d+$/.test(counted.out.trim())
        ? Number(counted.out.trim())
        : 0,
    files: files.slice(0, MAX_FILES_NAMED),
    more: named === null || files.length > MAX_FILES_NAMED,
  };
}

function assertBranchName(branch: string): void {
  if (!isBranchName(branch)) {
    throw gitRefusal(
      `"${branch}" is not a name lilcaddie will give a branch.`,
      'Use letters, digits and . _ / - , such as sandbox/review-fix.'
    );
  }
}

export interface TakeOptions {
  /** Makes the branch even where the copy has no commit of its own, at the commit it started from. */
  readonly always?: boolean | undefined;
}

export function takeBranch(
  root: string,
  copy: RepositoryCopy,
  branch: string,
  options: TakeOptions = {}
): TakenBranch | null {
  assertBranchName(branch);
  const ref = `refs/heads/${branch}`;
  if (gitHere(root, ['rev-parse', '--verify', '--quiet', ref]) !== null) {
    throw gitRefusal(
      `There is already a branch called ${branch}.`,
      'Name another with --branch, or delete that one first.'
    );
  }
  const head = copyHead(root, copy);
  if (head === copy.start && options.always !== true) return null;
  return fetchBranch(root, copy, head, branch);
}

/** The commit a branch of this repository is at, or null where there is no such branch. */
export function branchHead(root: string, branch: string): string | null {
  if (!isBranchName(branch)) return null;
  const head = gitHere(root, [
    'rev-parse',
    '--verify',
    '--quiet',
    `refs/heads/${branch}^{commit}`,
  ])?.trim();
  return head !== undefined && COMMIT_NAME.test(head) ? head : null;
}

/** Brings a copy's commits back onto the branch it was copied from, forward only. Null where it made none. */
export function advanceBranch(
  root: string,
  copy: RepositoryCopy,
  branch: string
): TakenBranch | null {
  assertBranchName(branch);
  if (branchHead(root, branch) !== copy.start) {
    throw gitRefusal(
      `The branch ${branch} is no longer at the commit the copy was made from.`,
      'Something moved it while the run went on. The run’s commits are brought back on a branch beside it.'
    );
  }
  const head = copyHead(root, copy);
  if (head === copy.start) return null;
  return fetchBranch(root, copy, head, branch);
}
