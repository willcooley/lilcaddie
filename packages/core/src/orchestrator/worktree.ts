import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  characterCount,
  childEnv,
  isInside,
  MAX_UTF8_BYTES_PER_CHARACTER,
  resolveProgram,
  sha256,
} from '@lilcaddie/shared';

import {commandRunner, gitOnRunner} from '../loop/remote_exec.js';
import {
  filterOverrides,
  gitDirectories,
  inPlantedRepository,
} from './git_filters.js';

const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BUFFER_BYTES = 256 * 1024 * 1024;
/** Has git take a folder for a repository only by a `.git`, never by the files of the folder itself. */
export const REPOSITORY_BY_DOT_GIT: readonly string[] = [
  '-c',
  'safe.bareRepository=explicit',
];

export const SAFE_GIT_OPTIONS: readonly string[] = [
  '-c',
  'core.fsmonitor=false',
  '-c',
  `core.hooksPath=${os.devNull}`,
  ...REPOSITORY_BY_DOT_GIT,
];

const GIT_QUESTIONS: ReadonlySet<string> = new Set([
  'check-ignore',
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

/**
 * Said of every comparison with the working tree: without it git asks each repository inside this one how it stands,
 * and runs the filters that one's configuration names.
 */
const NOT_INSIDE_SUBMODULES = '--ignore-submodules=dirty';

const COMMIT_NAME = /^[0-9a-f]{40,64}$/;
const MAX_PARENT_DIRECTORIES = 64;

export function gitEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(childEnv()).filter(([name]) => !name.startsWith('GIT_'))
  );
}

const EXCLUDE_STATE = ':(exclude).lilcaddie/state';

/** The names in git's NUL-separated output (`-z`), without the empty last one. */
const splitZ = (listed: string): string[] =>
  listed.split('\0').filter(file => file !== '');

function git(
  root: string,
  args: readonly string[],
  timeoutMs?: number
): string | null {
  const runner = commandRunner();
  return runner === undefined
    ? gitHere(root, args, timeoutMs)
    : gitOnRunner(runner, args);
}

type GitWithin =
  {readonly tooLong: false; readonly out: string} | {readonly tooLong: true};

/** What git said, or that it said more than `maxBytes`; null when it could not answer. */
function gitWithin(
  root: string,
  args: readonly string[],
  maxBytes: number
): GitWithin | null {
  const runner = commandRunner();
  if (runner !== undefined) {
    const out = gitOnRunner(runner, args);
    // A runner gives no answer both when git fails and when what it said is
    // too large to send, and does not say which. Either way there is no text,
    // so the caller lists the files and the reviewer reads each difference,
    // where a git failure shows; the reviewer is told that either may be why.
    if (out === null) return {tooLong: true};
    return Buffer.byteLength(out) > maxBytes
      ? {tooLong: true}
      : {tooLong: false, out};
  }
  if (!isGitQuestion(args)) return null;
  const ran = runGit(root, args, maxBytes);
  if (ran?.tooLong === true) return {tooLong: true};
  return ran?.ok === true && ran.out !== null
    ? {tooLong: false, out: ran.out}
    : null;
}

interface GitRan {
  readonly ok: boolean;
  /** The exit code; null where git was stopped before it exited. */
  readonly code: number | null;
  readonly out: string | null;
  readonly said: string | null;
  /** git was stopped because it said more than it was allowed. */
  readonly tooLong: boolean;
}

interface GitTalk {
  readonly input?: string | undefined;
  /** `latin1` keeps each byte of what git says as one character. */
  readonly encoding?: 'utf8' | 'latin1' | undefined;
}

/**
 * Runs git under the rules every call here keeps: a fixed program, safe
 * options, filters overridden, no inherited `GIT_*`, a timeout, no shell.
 * Null when git cannot be run safely in `cwd`.
 */
function runGit(
  cwd: string,
  args: readonly string[],
  maxBytes: number = GIT_MAX_BUFFER_BYTES,
  timeoutMs: number = GIT_TIMEOUT_MS,
  {input, encoding = 'utf8'}: GitTalk = {}
): GitRan | null {
  const program = resolveProgram('git', cwd);
  if (program === null || inPlantedRepository(cwd)) return null;
  const filters = filterOverrides(cwd);
  if (filters === null) return null;
  const result = spawnSync(
    // git by a fixed name, its arguments a list, no shell.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    program,
    [...SAFE_GIT_OPTIONS, ...filters, ...args],
    {
      cwd,
      encoding,
      // As bytes: a text would be sent in the encoding of the answer.
      ...(input === undefined ? {} : {input: Buffer.from(input, 'utf8')}),
      timeout: timeoutMs,
      maxBuffer: Math.min(maxBytes, GIT_MAX_BUFFER_BYTES),
      windowsHide: true,
      env: gitEnv(),
    }
  );
  const out: unknown = result.stdout;
  const said: unknown = result.stderr;
  const stopped: unknown = result.error;
  return {
    ok: result.status === 0,
    code: result.status,
    out: typeof out === 'string' ? out : null,
    said: typeof said === 'string' ? said : null,
    tooLong:
      stopped instanceof Error &&
      'code' in stopped &&
      stopped.code === 'ENOBUFS',
  };
}

export function gitHere(
  root: string,
  args: readonly string[],
  timeoutMs?: number
): string | null {
  if (!isGitQuestion(args)) return null;
  const ran = runGit(root, args, GIT_MAX_BUFFER_BYTES, timeoutMs);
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
    NOT_INSIDE_SUBMODULES,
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
  const untrackedHashes = splitZ(untracked)
    .sort()
    .map(
      file => `${file}:${hashOfFile(path.join(root, file)) ?? 'unreadable'}`
    );
  return sha256([staged, unstaged, ...untrackedHashes].join('\n')).slice(0, 16);
}

function excludeLiteral(file: string): string {
  return `:(exclude,literal)${file}`;
}

const ABSENT = 'absent';

function contentHash(root: string, file: string): string {
  return hashOfFile(path.join(root, file)) ?? ABSENT;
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

/** The name of the repository `root` is in: its main checkout's folder, also where `root` is a linked worktree. */
export function repositoryName(root: string): string {
  const common = gitDirectories(root)?.common;
  if (common === undefined) return path.basename(path.resolve(root));
  const name = path.basename(common);
  // `.git` in a checkout, or a bare repository kept in a hidden folder.
  return name.startsWith('.')
    ? path.basename(path.dirname(common))
    : name.replace(/\.git$/, '');
}

export function headCommit(root: string): string | null {
  // Asked of git only where there is a repository to ask: a run starts in many places that have none.
  if (commandRunner() === undefined && !insideGitTree(root)) return null;
  const head = git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'])?.trim();
  return head !== undefined && COMMIT_NAME.test(head) ? head : null;
}

export function worktreeState(root: string): WorktreeState | null {
  // Asked on every advance, so not asked of git where there is no repository to ask.
  if (commandRunner() === undefined && !insideGitTree(root)) return null;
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
    for (const file of splitZ(committed)) {
      if (!Object.hasOwn(before.dirty, file)) changed.add(file);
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
  return [...new Set(splitZ(listed))].sort();
}

const MAX_IGNORE_QUESTION_CHARS = 20_000;
const MAX_IGNORE_QUESTION_PATHS = 1_000;

/**
 * Which of these paths the repository's ignore rules leave out, whether or
 * not they exist. Empty where git cannot answer (no git, not a repository):
 * then nothing is known to be ignored. The paths go after `--`, so one that
 * begins with a hyphen is still a path, and in calls small enough for a
 * command line. git prints one path to a line and quotes a path with
 * unusual characters, so a line counts when it is a path that was asked
 * about, as written or as git quotes it (`-z` would print them unquoted,
 * but git takes it only with paths on standard input).
 */
export function ignoredPaths(
  root: string,
  paths: readonly string[]
): Set<string> {
  const ignored = new Set<string>();
  const asked = new Map<string, string>();
  for (const file of paths) {
    asked.set(quotedPath(file), file);
    asked.set(file, file);
  }
  let batch: string[] = [];
  let chars = 0;
  const ask = (): void => {
    if (batch.length === 0) return;
    const args = ['check-ignore', '--', ...batch];
    const runner = commandRunner();
    // git exits 1 when none of the paths is ignored, which is an answer, so
    // what it printed is read whatever its exit code.
    const out =
      runner === undefined
        ? (runGit(root, args)?.out ?? null)
        : gitOnRunner(runner, args);
    for (const line of (out ?? '').split('\n')) {
      const file = asked.get(line.trimEnd());
      if (file !== undefined) ignored.add(file);
    }
    batch = [];
    chars = 0;
  };
  for (const file of paths) {
    if (ENDS_A_QUESTION.test(file)) continue;
    batch.push(file);
    chars += file.length + 1;
    if (
      chars >= MAX_IGNORE_QUESTION_CHARS ||
      batch.length >= MAX_IGNORE_QUESTION_PATHS
    ) {
      ask();
    }
  }
  ask();
  return ignored;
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
  return [...new Set(splitZ(`${unstaged}\0${staged}`))].sort();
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

/** Null where git gives no answer, or none within `timeoutMs`. In the sandbox the runner keeps its own limit. */
export function listGitWorktrees(
  root: string,
  timeoutMs: number = GIT_TIMEOUT_MS
): GitWorktree[] | null {
  const listed = git(root, ['worktree', 'list', '--porcelain'], timeoutMs);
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

/** The commit that a branch, a tag or a commit's own name stands for, or null where it is none. */
function commitOf(root: string, ref: string): string | null {
  if (!REF_NAME.test(ref) || ref.includes('..')) return null;
  const commit = git(root, [
    'rev-parse',
    '--verify',
    `${ref}^{commit}`,
  ])?.trim();
  return commit !== undefined && COMMIT_NAME.test(commit) ? commit : null;
}

/** The files under `paths` that differ from `ref`, those git does not track or ignores among them. */
export function changedFromRef(
  root: string,
  ref: string,
  paths: readonly string[]
): string[] | null {
  if (paths.length === 0) return null;
  const commit = commitOf(root, ref);
  if (commit === null) return null;
  const differing = git(root, [
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--name-only',
    NOT_INSIDE_SUBMODULES,
    '-z',
    commit,
    '--',
    ...paths,
  ]);
  const untracked = git(root, ['ls-files', '--others', '-z', '--', ...paths]);
  if (differing === null || untracked === null) return null;
  return [...new Set(splitZ(`${differing}\0${untracked}`))].sort();
}

/** What `git cat-file --batch` says before the content of an object that is there. */
const OBJECT_FOUND = /^[0-9a-f]{40,64} ([a-z]+) (\d+)$/;
/** What ends a question to git that is one line, so that no name with one can be asked about. */
const ENDS_A_QUESTION = /[\0\r\n]/;

/** A path as a disk compares it that puts letter case aside. */
export function withoutLetterCase(name: string): string {
  // Upper case first: a long s has no lower case of its own, and is an s to such a disk.
  return name.toUpperCase().toLowerCase();
}

/**
 * Those of `files`, which are named from the top of the repository, that are
 * in the folder `root`, by their paths from there. Letter case is put aside in
 * the name of that folder: on a disk that does so, they land in it. One that
 * stands where `root` or a folder above it does is given as `.`. Null where git
 * cannot say where in its repository `root` is.
 */
function filesBelow(root: string, files: readonly string[]): string[] | null {
  const prefix = gitHere(root, ['rev-parse', '--show-prefix']);
  if (prefix === null) return null;
  const folder = withoutLetterCase(prefix.replace(/\r?\n$/, ''))
    .split('/')
    .filter(name => name !== '');
  const below = files.flatMap(file => {
    const names = file.split('/');
    const isOnTheWay = folder
      .slice(0, names.length)
      .every((name, at) => name === withoutLetterCase(names[at] ?? ''));
    return isOnTheWay ? [names.slice(folder.length).join('/') || '.'] : [];
  });
  return [...new Set(below)];
}

/**
 * What `commit` has at `paths` that is no folder: each file, link or
 * submodule, as its path is written in the commit. Paths are from `root`, and
 * letter case is put aside. Null where git could not say, and in the sandbox.
 */
export function notFoldersIn(
  root: string,
  commit: string,
  paths: readonly string[]
): string[] | null {
  if (commandRunner() !== undefined || !COMMIT_NAME.test(commit)) return null;
  const ran = runGit(root, [
    'ls-tree',
    '-r',
    '-z',
    '--name-only',
    '--full-tree',
    commit,
  ]);
  if (ran?.ok !== true || ran.out === null) return null;
  const wanted = new Set(paths.map(withoutLetterCase));
  const held = filesBelow(root, splitZ(ran.out));
  return held?.filter(file => wanted.has(withoutLetterCase(file))) ?? null;
}

/**
 * The files that are not in `ref` as they were loaded, by the digests of what
 * was: a comparison that rests on nothing git believes of the disk. Paths are
 * from `root`, and looked up in exactly these letters. `digestOf` is the rule
 * the digests were made by. Null where git gives no answer, and in the sandbox,
 * whose runner takes no such question.
 */
export function loadedUnlikeRef(
  root: string,
  ref: string,
  digests: ReadonlyMap<string, string>,
  digestOf: (content: Buffer) => string
): string[] | null {
  if (commandRunner() !== undefined) return null;
  const commit = commitOf(root, ref);
  if (commit === null) return null;
  const asked = [...digests.keys()].filter(file => !ENDS_A_QUESTION.test(file));
  const inRef = new Map<string, string>();
  if (asked.length > 0) {
    const ran = runGit(
      root,
      ['cat-file', '--batch'],
      GIT_MAX_BUFFER_BYTES,
      GIT_TIMEOUT_MS,
      {
        // `./` has git read each path from the folder it runs in.
        input: asked.map(file => `${commit}:./${file}\n`).join(''),
        encoding: 'latin1',
      }
    );
    if (ran?.ok !== true || ran.out === null) return null;
    let at = 0;
    for (const file of asked) {
      const end = ran.out.indexOf('\n', at);
      if (end === -1) return null;
      const [, kind, size] = OBJECT_FOUND.exec(ran.out.slice(at, end)) ?? [];
      at = end + 1;
      if (size === undefined) continue;
      const content = ran.out.slice(at, at + Number(size));
      at += content.length + 1;
      if (kind === 'blob') {
        inRef.set(file, digestOf(Buffer.from(content, 'latin1')));
      }
    }
  }
  return [...digests]
    .filter(([file, digest]) => inRef.get(file) !== digest)
    .map(([file]) => file)
    .sort();
}

/** An untracked file larger than this is named in a change, not shown. */
const MAX_UNTRACKED_SHOWN_BYTES = 1024 * 1024;
const HASH_CHUNK_BYTES = 64 * 1024;

interface ChangeFound {
  readonly ok: true;
  /** git's text of the change; null when it is longer than the most asked for. */
  readonly text: string | null;
  readonly files: readonly string[];
  /** Tells one change from another, whether or not its text was kept. */
  readonly digest: string;
}

interface ChangeFailed {
  readonly ok: false;
  readonly problem: string;
}

type Change = ChangeFound | ChangeFailed;

/**
 * The options git diff takes for settings a user may have changed, pinned so
 * one change gives one text. `core.quotePath` and `diff.orderFile` are not
 * pinned: the first needs `-c`, which a command runner is not given, and the
 * second `-O`. A user who sets either changes the text of tracked files, and
 * the digest with it, which asks for the instructions again; it never hides
 * a change.
 */
const PINNED_DIFF_OPTIONS: readonly string[] = [
  NOT_INSIDE_SUBMODULES,
  '--no-ext-diff',
  '--no-textconv',
  '--no-color',
  '--full-index',
  '--find-renames',
  '--no-relative',
  '--src-prefix=a/',
  '--dst-prefix=b/',
  '--diff-algorithm=myers',
  '--unified=3',
  '--inter-hunk-context=0',
  '--indent-heuristic',
];

const C_ESCAPES: Readonly<Record<number, string>> = {
  7: '\\a',
  8: '\\b',
  9: '\\t',
  10: '\\n',
  11: '\\v',
  12: '\\f',
  13: '\\r',
  34: '\\"',
  92: '\\\\',
};

/**
 * A path as git writes it in a difference: unchanged when plain, otherwise in
 * double quotes with control characters, quotes, backslashes and bytes past
 * ASCII escaped, so no name can break a line.
 */
export function quotedPath(name: string): string {
  let quoted = false;
  let out = '';
  for (const byte of Buffer.from(name, 'utf8')) {
    const escape = C_ESCAPES[byte];
    if (escape !== undefined) {
      out += escape;
      quoted = true;
    } else if (byte < 0x20 || byte >= 0x7f) {
      out += `\\${byte.toString(8).padStart(3, '0')}`;
      quoted = true;
    } else {
      out += String.fromCharCode(byte);
    }
  }
  return quoted ? `"${out}"` : name;
}

/**
 * The work since `commit`, as git's text of a difference: committed and
 * uncommitted changes to tracked files, then each file git does not track yet,
 * leaving out `exclude` (pathspecs), the files in `leaveOut` and lilcaddie's
 * own state. Text is gathered only up to `maxChars`. Writes nothing.
 */
export function changeSince(
  root: string,
  commit: string,
  exclude: readonly string[],
  maxChars: number,
  leaveOut: ReadonlySet<string> = new Set()
): Change {
  if (!COMMIT_NAME.test(commit)) {
    return {ok: false, problem: `"${commit}" is not a commit.`};
  }
  const failed: Change = {
    ok: false,
    problem: `git could not compare the work with commit ${commit}.`,
  };
  const scope = ['--', '.', EXCLUDE_STATE, ...exclude.map(excludeLiteral)];
  // Counted as the text is made, renames found; a renamed file is listed
  // under both its paths.
  const counted = git(root, [
    'diff',
    ...PINNED_DIFF_OPTIONS,
    '--numstat',
    '-z',
    commit,
    ...scope,
  ]);
  const untrackedListed = git(root, [
    'ls-files',
    '--others',
    '--exclude-standard',
    '-z',
    ...scope,
  ]);
  if (counted === null || untrackedListed === null) return failed;
  const counts = numstatOf(counted);
  const isLeft = (count: LineCount): boolean =>
    count.files.some(file => leaveOut.has(file));
  const left = counts.filter(isLeft);
  const shown = counts.filter(count => !isLeft(count));
  const added = splitZ(untrackedListed)
    .filter(file => !leaveOut.has(file))
    .sort();
  const files = [
    ...new Set([...shown.flatMap(count => count.files), ...added]),
  ].sort();
  const budget = new HashBudget();
  // Each changed line is at least two characters of text, so a change
  // whose lines alone pass the limit is never loaded.
  const leastLength = 2 * shown.reduce((sum, count) => sum + count.lines, 0);
  let tracked: string | null = null;
  if (leastLength <= maxChars) {
    // A character is at most four bytes of UTF-8, so git is stopped once it
    // has said more than can fit.
    const said = gitWithin(
      root,
      [
        'diff',
        ...PINNED_DIFF_OPTIONS,
        commit,
        ...scope,
        ...left.flatMap(count => count.files.map(excludeLiteral)),
      ],
      MAX_UTF8_BYTES_PER_CHARACTER * maxChars
    );
    if (said === null) return failed;
    tracked = said.tooLong ? null : said.out;
  }
  const hashes =
    tracked === null
      ? shown.map(
          count =>
            `${count.files.join('\0')}\0${count.lines}\0${count.files.map(file => markOfFile(root, file, budget)).join('\0')}`
        )
      : [sha256(tracked)];
  // Counted in characters, as the specification is.
  let length = tracked === null ? 0 : characterCount(tracked);
  let kept: string[] | null =
    tracked === null || length > maxChars ? null : [tracked];
  for (const file of added) {
    const entry = addedFile(root, file, budget, kept !== null);
    hashes.push(`${file}\0${entry.hash}`);
    if (kept === null) continue;
    length += characterCount(entry.text);
    if (length > maxChars) {
      kept = null;
    } else {
      kept.push(entry.text);
    }
  }
  return {
    ok: true,
    text: kept === null ? null : kept.join(''),
    files,
    digest: sha256(hashes.join('\n')),
  };
}

interface LineCount {
  /** The file's path, or a renamed file's old and new paths. */
  readonly files: readonly string[];
  /** Lines added and removed; none for a binary file. */
  readonly lines: number;
}

/**
 * The files and line counts in the output of `git diff --numstat -z`. A
 * renamed file is `added\tremoved\t` with its two paths in the next fields.
 */
function numstatOf(listed: string): LineCount[] {
  const fields = splitZ(listed);
  const counts: LineCount[] = [];
  for (let at = 0; at < fields.length; at += 1) {
    const found = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(fields[at] ?? '');
    if (found === null) continue;
    const [, plus = '-', minus = '-', file = ''] = found;
    const lines =
      (plus === '-' ? 0 : Number(plus)) + (minus === '-' ? 0 : Number(minus));
    if (file !== '') {
      counts.push({files: [file], lines});
      continue;
    }
    const from = fields[at + 1];
    const to = fields[at + 2];
    if (from === undefined || to === undefined) break;
    counts.push({files: [from, to], lines});
    at += 2;
  }
  return counts;
}

/** At most this many files, and bytes, are read to tell one change from another. */
const MAX_FILES_HASHED = 2_000;
const MAX_BYTES_HASHED = 16 * 1024 * 1024;
/** At most this many files are looked at on disk at all; the rest are named only. */
const MAX_FILES_LOOKED_AT = 4_000;
const NOT_LOOKED_AT = 'not looked at';

/** How much more may be looked at and read to tell one change from another. */
class HashBudget {
  private files = MAX_FILES_HASHED;
  private bytes = MAX_BYTES_HASHED;
  private looks = MAX_FILES_LOOKED_AT;

  /** Takes one look at a file on disk from the budget; false when none is left. */
  look(): boolean {
    if (this.looks === 0) return false;
    this.looks -= 1;
    return true;
  }

  /** Takes a file of `size` bytes from the budget; false when it does not fit. */
  take(size: number): boolean {
    if (this.files === 0 || size > this.bytes) return false;
    this.files -= 1;
    this.bytes -= size;
    return true;
  }
}

/** What is found at a path in the work, decided once for every use. */
type FileFound =
  | {readonly kind: 'gone' | 'unreadable link' | 'special' | 'outside'}
  | {readonly kind: 'link'; readonly target: string}
  | {
      readonly kind: 'regular';
      readonly absolute: string;
      readonly stat: fs.Stats;
    };

/**
 * What is at `file`, looked at with `lstat`: a link is never followed, and a
 * file reached through a link out of the repository is never to be read.
 */
function fileFound(root: string, file: string): FileFound {
  const absolute = path.join(root, file);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(absolute);
  } catch {
    return {kind: 'gone'};
  }
  if (stat.isSymbolicLink()) {
    try {
      return {kind: 'link', target: fs.readlinkSync(absolute)};
    } catch {
      return {kind: 'unreadable link'};
    }
  }
  if (!stat.isFile()) return {kind: 'special'};
  if (!isInside(root, absolute)) return {kind: 'outside'};
  return {kind: 'regular', absolute, stat};
}

/**
 * What a file holds, for telling one change from another: its hash while
 * the budget lasts, otherwise its size and the time it was last written.
 */
function markOf(found: FileFound, budget: HashBudget): string {
  if (found.kind === 'link') return `link\0${found.target}`;
  if (found.kind !== 'regular') return found.kind;
  const {size, mtimeMs} = found.stat;
  if (size <= MAX_UNTRACKED_SHOWN_BYTES && budget.take(size)) {
    return regularMark(found.stat, hashOfFile(found.absolute) ?? 'unreadable');
  }
  return regularMark(found.stat, `stat\0${size}\0${mtimeMs}`);
}

/** The one form of a regular file's mark: its mode, then what it holds. */
function regularMark(stat: fs.Stats, held: string): string {
  return `${gitMode(stat)}\0${held}`;
}

/** The mode git records for a regular file: executable or not. */
function gitMode(stat: fs.Stats): '100755' | '100644' {
  return (stat.mode & 0o111) === 0 ? '100644' : '100755';
}

function markOfFile(root: string, file: string, budget: HashBudget): string {
  if (!budget.look()) return NOT_LOOKED_AT;
  return markOf(fileFound(root, file), budget);
}

/** The SHA-256 of a file, read a piece at a time; null when it cannot be read. */
function hashOfFile(absolute: string): string | null {
  let descriptor: number | null = null;
  try {
    descriptor = fs.openSync(absolute, 'r');
    const hash = createHash('sha256');
    const chunk = Buffer.alloc(HASH_CHUNK_BYTES);
    for (;;) {
      const read = fs.readSync(descriptor, chunk, 0, chunk.length, null);
      if (read === 0) break;
      hash.update(chunk.subarray(0, read));
    }
    return hash.digest('hex');
  } catch {
    return null;
  } finally {
    if (descriptor !== null) fs.closeSync(descriptor);
  }
}

/** Why a new file is named and not shown, for each kind that is not read. */
const NOT_SHOWN: Readonly<
  Record<'gone' | 'unreadable link' | 'special' | 'outside', string>
> = {
  gone: 'unreadable',
  'unreadable link': 'a link that cannot be read',
  special: 'not a regular file, not shown',
  outside: 'through a link out of the repository, not shown',
};

interface AddedFile {
  /** The text of the new file's difference, as git writes it less its index line. */
  readonly text: string;
  /** What it holds and its mode, for telling one change from another. */
  readonly hash: string;
}

/**
 * The text git gives for a new file, made here so the index is never touched,
 * less the `index` line, whose abbreviated hash depends on the repository.
 * A link is shown as the path it points to, as git shows it; a file reached
 * through a link out of the repository, or one that is not a regular file, is
 * named and never read. With `withText` false, only what it holds is marked.
 */
function addedFile(
  root: string,
  file: string,
  budget: HashBudget,
  withText: boolean
): AddedFile {
  const name = quotedPath(file);
  const header = (mode: string): string =>
    `diff --git ${quotedPath(`a/${file}`)} ${quotedPath(`b/${file}`)}\nnew file${mode}\n`;
  // Past the most files looked at, a file is named and never touched.
  if (!budget.look()) {
    return {
      text: withText
        ? `${header('')}File ${name} added, ${NOT_LOOKED_AT}: past the most files lilcaddie looks at\n`
        : '',
      hash: NOT_LOOKED_AT,
    };
  }
  const found = fileFound(root, file);
  if (!withText) return {text: '', hash: markOf(found, budget)};
  const named = (why: string, mode = ''): AddedFile => ({
    text: `${header(mode)}File ${name} added, ${why}\n`,
    hash: markOf(found, budget),
  });
  if (found.kind === 'link') {
    return {
      text: `${header(' mode 120000')}--- /dev/null\n+++ ${quotedPath(`b/${file}`)}\n@@ -0,0 +1 @@\n+${quotedPath(found.target)}\n\\ No newline at end of file\n`,
      hash: markOf(found, budget),
    };
  }
  if (found.kind !== 'regular') return named(NOT_SHOWN[found.kind]);
  const {absolute, stat} = found;
  const mode = ` mode ${gitMode(stat)}`;
  if (stat.size > MAX_UNTRACKED_SHOWN_BYTES) {
    return named(`${stat.size} bytes, too large to show`, mode);
  }
  // Past the budget a file is named, not read: binary files are not held to the
  // limit on the text, so this is what bounds how much is read.
  if (!budget.take(stat.size)) {
    return named(
      `${stat.size} bytes, not read: past the most lilcaddie reads`,
      mode
    );
  }
  let content: Buffer;
  try {
    content = fs.readFileSync(absolute);
  } catch {
    return named('unreadable', mode);
  }
  const hash = regularMark(stat, sha256(content));
  if (content.length === 0) return {text: header(mode), hash};
  const body = content.includes(0) ? null : utf8Text(content);
  if (body === null) {
    return {text: `${header(mode)}Binary file ${name} added\n`, hash};
  }
  const ends = body.endsWith('\n');
  const lines = (ends ? body.slice(0, -1) : body).split('\n');
  const range = lines.length === 1 ? '1' : `1,${lines.length}`;
  return {
    text: [
      `${header(mode)}--- /dev/null\n+++ ${quotedPath(`b/${file}`)}\n@@ -0,0 +${range} @@\n`,
      ...lines.map(line => `+${line}\n`),
      ends ? '' : '\\ No newline at end of file\n',
    ].join(''),
    hash,
  };
}

const STRICT_UTF8 = new TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});

/**
 * The bytes as text, or null when they are not valid UTF-8: decoding them
 * anyway would put replacement characters in place of bytes the reviewer
 * never sees, so such a file is named as binary instead.
 */
function utf8Text(bytes: Buffer): string | null {
  try {
    return STRICT_UTF8.decode(bytes);
  } catch {
    return null;
  }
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

/**
 * Whether `commit` is `head` or in its history; null where git cannot say,
 * as where either is not a full commit name or this repository lacks one of
 * them.
 */
export function holdsCommit(
  root: string,
  head: string,
  commit: string
): boolean | null {
  if (!COMMIT_NAME.test(head) || !COMMIT_NAME.test(commit)) return null;
  if (head === commit) return true;
  const known = [head, commit].every(
    name =>
      gitHere(root, [
        'rev-parse',
        '--verify',
        '--quiet',
        `${name}^{commit}`,
      ]) !== null
  );
  if (!known) return null;
  // git answers 0 for yes and 1 for no; anything else, or no answer, is not an answer.
  const asked = runGit(root, ['merge-base', '--is-ancestor', commit, head]);
  if (asked?.code === 0) return true;
  if (asked?.code === 1) return false;
  return null;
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
 * Every file in `root` that `commit` changed since it left `base`, by its path
 * from there; null when git could not say. Letter case is put aside in the name
 * of that folder, and not in what is given. A file that was moved is named at
 * both places.
 */
export function changedOnBranch(
  root: string,
  base: string,
  commit: string
): string[] | null {
  if (!COMMIT_NAME.test(base) || !COMMIT_NAME.test(commit)) return null;
  const differing = gitHere(root, [
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
    '--no-relative',
    // A setting, or `.gitmodules`, can have git keep a changed submodule to itself.
    '--ignore-submodules=none',
    '--name-only',
    '-z',
    `${base}...${commit}`,
    '--',
  ]);
  return differing === null ? null : filesBelow(root, splitZ(differing));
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
    if (program === null || filters === null || inPlantedRepository(root)) {
      return;
    }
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
