import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  filterOverrides,
  resolveStoreFile,
  runGit,
  type CheckoutClaim,
  type FileReservation,
} from '@lilcaddie/core';
import {
  canonicalJson,
  compileGlob,
  isInside,
  nowIso,
  oneLine,
  sha256,
  toPosix,
  truncate,
  withoutTrailing,
} from '@lilcaddie/shared';

/** A git command that throws working-tree changes away, and what it throws away: null for the whole tree. */
export interface Discard {
  readonly command: string;
  readonly paths: readonly string[] | null;
  /** How to ask git what it takes, or null where this line does not tell. */
  readonly takes: Takes | null;
}

type Takes =
  | {
      readonly what: 'changes';
      readonly verb: 'thrown away' | 'put away';
      readonly staged: boolean;
      readonly untracked: boolean;
    }
  | {readonly what: 'untracked'; readonly args: readonly string[]};

const ALL_CHANGES: Takes = {
  what: 'changes',
  verb: 'thrown away',
  staged: true,
  untracked: false,
};
const UNSTAGED_CHANGES: Takes = {...ALL_CHANGES, staged: false};

/** Global options of git that take the next word as their value. */
const GIT_VALUE_OPTIONS: ReadonlySet<string> = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
]);

/** The simple commands of a shell line, each as its words, with quotes and grouping brackets taken off. */
function commandsOf(line: string): string[][] {
  return line
    .split(/&&|\|\||[;|\n]/)
    .map(part =>
      (part.match(/"[^"]*"|'[^']*'|\S+/g) ?? [])
        .map(word => withoutTrailing(word.replace(/^\(+/, ''), /\)/))
        .map(word => word.replace(/^(["'])(.*)\1$/, '$2'))
        .filter(word => word !== '')
    )
    .filter(words => words.length > 0);
}

/** Words that run the command after them, and so come before it. */
const RUNNERS: ReadonlySet<string> = new Set([
  '&',
  'command',
  'exec',
  'nohup',
  'sudo',
  'time',
]);

function isGit(word: string): boolean {
  const base = path.basename(word.toLowerCase());
  return base === 'git' || base === 'git.exe';
}

/** The subcommand of a git command and its arguments, past git's own options; null where git is not what runs. */
function gitCall(
  words: readonly string[]
): {sub: string; args: string[]; elsewhere: boolean} | null {
  let start = 0;
  while (
    start < words.length &&
    (RUNNERS.has(words[start] ?? '') ||
      /^[A-Za-z_]\w*=/.test(words[start] ?? ''))
  ) {
    start += 1;
  }
  if (!isGit(words[start] ?? '')) return null;
  let elsewhere = words.slice(0, start).some(word => word.startsWith('GIT_'));
  let index = start + 1;
  while (index < words.length) {
    const word = words[index] ?? '';
    if (/^(?:-C|--git-dir|--work-tree)/.test(word)) elsewhere = true;
    if (GIT_VALUE_OPTIONS.has(word)) index += 2;
    else if (word.startsWith('-')) index += 1;
    else break;
  }
  const sub = words[index];
  return sub === undefined
    ? null
    : {sub, args: words.slice(index + 1), elsewhere};
}

function afterDashes(args: readonly string[]): string[] | null {
  const at = args.indexOf('--');
  return at === -1 ? null : args.slice(at + 1);
}

function positional(
  args: readonly string[],
  valued: ReadonlySet<string>
): string[] {
  const found: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const word = args[index] ?? '';
    if (word === '--') return [...found, ...args.slice(index + 1)];
    if (valued.has(word)) index += 1;
    else if (!word.startsWith('-')) found.push(word);
  }
  return found;
}

const has = (args: readonly string[], ...flags: string[]): boolean =>
  args.some(arg => flags.includes(arg));

/** The arguments for a `git clean` that only lists, or null where one is not known to be safe to pass on. */
function cleanListing(args: readonly string[]): string[] | null {
  const listing: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const word = args[index] ?? '';
    if (word === '--') return [...listing, ...args.slice(index)];
    if (word === '-e' || word === '--exclude') {
      const pattern = args[index + 1];
      if (pattern === undefined) return null;
      listing.push(`--exclude=${pattern}`);
      index += 1;
    } else if (/^-[dfqxX]+$/.test(word)) {
      const flags = word.slice(1).replaceAll('q', '');
      if (flags !== '') listing.push(`-${flags}`);
    } else if (word.startsWith('--exclude=') || !word.startsWith('-')) {
      listing.push(word);
    } else if (word !== '--force' && word !== '--quiet') {
      return null;
    }
  }
  return listing;
}

const STASH_UNTRACKED: ReadonlySet<string> = new Set([
  '-u',
  '--include-untracked',
]);
const STASH_PLAIN: ReadonlySet<string> = new Set([
  'push',
  '-k',
  '--keep-index',
  '-q',
  '--quiet',
]);

function stashTakes(args: readonly string[]): Takes | null {
  let untracked = false;
  for (let index = 0; index < args.length; index += 1) {
    const word = args[index] ?? '';
    if (word === '--') break;
    if (word === '-m' || word === '--message') index += 1;
    else if (STASH_UNTRACKED.has(word)) untracked = true;
    else if (!STASH_PLAIN.has(word)) return null;
  }
  return {what: 'changes', verb: 'put away', staged: true, untracked};
}

/** What one git command throws away, if it throws working-tree changes away at all. */
function discardOf(sub: string, args: readonly string[]): Discard | null {
  switch (sub) {
    case 'reset':
      return has(args, '--hard', '--merge', '--keep')
        ? {
            command: 'git reset --hard',
            paths: null,
            takes: has(args, '--merge', '--keep') ? null : ALL_CHANGES,
          }
        : null;
    case 'clean': {
      const forced = args.some(
        arg => arg === '--force' || /^-[a-zA-Z]*f/.test(arg)
      );
      if (!forced) return null;
      const paths = positional(args, new Set(['-e', '--exclude']));
      const listing = cleanListing(args);
      return {
        command: 'git clean',
        paths: paths.length === 0 ? null : paths,
        takes: listing === null ? null : {what: 'untracked', args: listing},
      };
    }
    case 'stash': {
      const [first] = args;
      const pushes =
        first === undefined ||
        first === 'push' ||
        first === 'save' ||
        first.startsWith('-');
      if (!pushes) return null;
      const paths = afterDashes(args);
      return {
        command: 'git stash',
        paths: paths === null || paths.length === 0 ? null : paths,
        takes: stashTakes(args),
      };
    }
    case 'checkout': {
      if (has(args, '-f', '--force')) {
        return {
          command: 'git checkout --force',
          paths: null,
          takes: has(args, '--') ? null : ALL_CHANGES,
        };
      }
      const paths = afterDashes(args) ?? (has(args, '.') ? ['.'] : null);
      if (paths === null) return null;
      const before = args.includes('--')
        ? args.slice(0, args.indexOf('--'))
        : args.filter(arg => arg !== '.');
      const fromCommit = before.some(arg => !arg.startsWith('-'));
      return {
        command: 'git checkout --',
        paths,
        takes: has(args, '-p', '--patch')
          ? null
          : fromCommit
            ? ALL_CHANGES
            : UNSTAGED_CHANGES,
      };
    }
    case 'restore': {
      const staged = has(args, '--staged', '-S');
      const worktree = has(args, '--worktree', '-W');
      if (staged && !worktree) return null;
      const paths = positional(args, new Set(['-s', '--source']));
      return {
        command: 'git restore',
        paths: paths.length === 0 ? null : paths,
        takes: has(args, '-p', '--patch')
          ? null
          : staged
            ? ALL_CHANGES
            : UNSTAGED_CHANGES,
      };
    }
    case 'switch':
      return has(args, '--discard-changes', '-f', '--force')
        ? {
            command: 'git switch --discard-changes',
            paths: null,
            takes: ALL_CHANGES,
          }
        : null;
    default:
      return null;
  }
}

/** Commands after which the rest of a line runs in another folder. */
const MOVES: ReadonlySet<string> = new Set([
  'cd',
  'chdir',
  'popd',
  'push-location',
  'pushd',
  'set-location',
]);

/** What a shell would expand or act on before git saw it. */
const SHELL_WORDS = /[$`~\\{<>&]/;

/** The first command of a shell line that throws working-tree changes away. */
export function discardingGit(line: string): Discard | null {
  let moved = false;
  for (const words of commandsOf(line)) {
    if (MOVES.has((words[0] ?? '').toLowerCase())) moved = true;
    const call = gitCall(words);
    if (call === null) continue;
    const discard = discardOf(call.sub, call.args);
    if (discard === null) continue;
    const unread = call.args.some(arg => SHELL_WORDS.test(arg));
    return moved || call.elsewhere || unread
      ? {...discard, takes: null}
      : discard;
  }
  return null;
}

const MEASURE_TIMEOUT_MS = 2_000;
const MAX_TAKEN_NAMED = 5;
const MAX_NAME_CHARS = 200;
const NOT_MEASURED = 'What it would have taken was not measured.';
const NOTHING_TAKEN =
  'It would have found nothing to take in the tree as it stands.';
const WOULD_REMOVE = 'Would remove ';

function ask(cwd: string, args: readonly string[]): string | null {
  const filters = filterOverrides(cwd);
  if (filters === null) return null;
  const asked = runGit(
    cwd,
    args,
    ['--no-optional-locks', '-c', 'core.quotePath=false', ...filters],
    {LC_ALL: 'C'},
    {timeoutMs: MEASURE_TIMEOUT_MS}
  );
  return asked.ok ? asked.out : null;
}

function changedFiles(
  takes: Extract<Takes, {what: 'changes'}>,
  paths: readonly string[] | null,
  cwd: string
): string[] | null {
  const scope = ['--', ...(paths ?? [':/'])];
  const changed = ask(cwd, [
    'diff',
    '--name-only',
    '--no-renames',
    '--no-relative',
    '--no-ext-diff',
    '--no-textconv',
    '--ignore-submodules=dirty',
    '-z',
    ...(takes.staged ? ['HEAD'] : []),
    ...scope,
  ]);
  const untracked = takes.untracked
    ? ask(cwd, [
        'ls-files',
        '--others',
        '--exclude-standard',
        '--full-name',
        '-z',
        ...scope,
      ])
    : '';
  if (changed === null || untracked === null) return null;
  return `${changed}\0${untracked}`.split('\0').filter(file => file !== '');
}

/** One sentence on what a refused command would have taken, from questions to git that change nothing. */
function taken({takes, paths}: Discard, cwd: string): string {
  if (takes === null) return NOT_MEASURED;
  let names: string[] | null;
  let what: string;
  if (takes.what === 'untracked') {
    names =
      ask(cwd, ['clean', '-n', ...takes.args])
        ?.split(/\r?\n/)
        .filter(line => line.startsWith(WOULD_REMOVE))
        .map(line => line.slice(WOULD_REMOVE.length)) ?? null;
    const noun = names?.length === 1 ? 'file or folder' : 'files or folders';
    what = `deleted ${names?.length ?? 0} untracked ${noun}`;
  } else {
    names = changedFiles(takes, paths, cwd);
    const noun = names?.length === 1 ? 'file' : 'files';
    what = `${takes.verb} uncommitted changes to ${names?.length ?? 0} ${noun}`;
  }
  if (names === null) return NOT_MEASURED;
  if (names.length === 0) return NOTHING_TAKEN;
  const named = names
    .sort()
    .slice(0, MAX_TAKEN_NAMED)
    .map(name => oneLine(truncate(name, MAX_NAME_CHARS)))
    .join(', ');
  const more = names.length - MAX_TAKEN_NAMED;
  return `It would have ${what}: ${named}${more > 0 ? ` and ${more} more` : ''}.`;
}

/** Whether a path a command names stands for more than one file: the whole tree, a folder, or a pattern. */
function isBroad(target: string, cwd: string): boolean {
  if (target === '.' || target === './' || target.startsWith(':')) return true;
  if (/[*?[]/.test(target)) return true;
  try {
    return fs.statSync(path.resolve(cwd, target)).isDirectory();
  } catch {
    return false;
  }
}

export interface OthersAtWork {
  /** Another session's claim on the checkout, where one holds it. */
  readonly checkout: CheckoutClaim | null;
  /** Other agents' live reservations. */
  readonly reservations: readonly FileReservation[];
}

/**
 * Why a git command that throws changes away is refused, or null where it may run: nobody else works in this
 * checkout, or it names only files no other agent reserved.
 */
export function discardRefusal(
  discard: Discard,
  others: OthersAtWork,
  where: {readonly root: string; readonly cwd: string},
  reservedByOther: (file: string) => FileReservation | null
): string | null {
  const after = (): string =>
    `${taken(discard, where.cwd)} Undo only your own changes, one file at a time. Do not throw the changes away another way: tell the user what you wanted to undo and why, and end your turn.`;
  if (others.checkout !== null) {
    return `lilcaddie: this command was not run. \`${discard.command}\` throws working-tree changes away, and another session holds this checkout (${oneLine(others.checkout.harness)}, writing since ${others.checkout.claimedAt}): its changes would go too. ${after()}`;
  }
  if (others.reservations.length === 0) return null;
  const holders = [
    ...new Set(others.reservations.map(held => oneLine(held.agent))),
  ];
  const working = `${holders.join(', ')} ${holders.length === 1 ? 'has' : 'have'} files reserved in this checkout`;
  const paths = discard.paths;
  if (paths === null || paths.some(target => isBroad(target, where.cwd))) {
    return `lilcaddie: this command was not run. \`${discard.command}\` here throws away changes to more than your own files, and ${working}: their work would go too. ${after()}`;
  }
  for (const target of paths) {
    const absolute = path.resolve(where.cwd, target);
    if (!isInside(where.root, absolute)) continue;
    const relative = toPosix(path.relative(where.root, absolute));
    const held = reservedByOther(relative);
    if (held !== null) {
      return `lilcaddie: this command was not run. \`${discard.command}\` would throw away changes to "${relative}", which ${oneLine(held.agent)} reserved ("${oneLine(held.glob)}") until ${held.expires}. ${after()}`;
    }
  }
  return null;
}

const MAX_WATCHED_FILES = 20_000;
const STALE_WATCH_MS = 3_600_000;

const watchSchema = z.object({
  takenAt: z.string(),
  reservations: z.array(
    z.object({glob: z.string(), agent: z.string(), expires: z.string()})
  ),
  files: z.record(z.string(), z.string()),
});
type Watch = z.infer<typeof watchSchema>;

function watchFolder(root: string): string {
  return path.join(path.dirname(resolveStoreFile(root)), 'shell-watch');
}

function watchFile(root: string, key: string): string {
  return path.join(watchFolder(root), `${sha256(key).slice(0, 32)}.json`);
}

/** Size and change time of each file under another agent's reservation, as git sees the tree. */
function stamps(
  root: string,
  reservations: Watch['reservations']
): Record<string, string> | null {
  const listed = runGit(root, [
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
  ]);
  if (!listed.ok) return null;
  const ignoreCase =
    process.platform === 'win32' || process.platform === 'darwin';
  const patterns = reservations.map(held =>
    compileGlob(held.glob, {ignoreCase})
  );
  const files: Record<string, string> = {};
  let counted = 0;
  for (const file of new Set(listed.out.split('\0'))) {
    if (file === '' || !patterns.some(pattern => pattern.test(file))) continue;
    counted += 1;
    if (counted > MAX_WATCHED_FILES) return null;
    try {
      const stat = fs.statSync(path.join(root, file));
      files[file] = `${stat.size}:${stat.mtimeMs}`;
    } catch {
      files[file] = 'gone';
    }
  }
  return files;
}

function dropStaleWatches(root: string): void {
  const folder = watchFolder(root);
  let names: string[];
  try {
    names = fs.readdirSync(folder);
  } catch {
    return;
  }
  const now = Date.parse(nowIso());
  for (const name of names) {
    const file = path.join(folder, name);
    try {
      if (now - fs.statSync(file).mtimeMs > STALE_WATCH_MS) fs.rmSync(file);
    } catch {
      // Another hook took it first.
    }
  }
}

/**
 * Before a shell command runs while other agents hold reservations, notes the state of their files, so that the
 * hook after it can say which of them the command changed. A shell command's writes are not seen otherwise.
 */
export function watchShell(
  root: string,
  key: string,
  reservations: readonly FileReservation[]
): void {
  if (reservations.length === 0) return;
  const held = reservations.map(({glob, agent, expires}) => ({
    glob,
    agent,
    expires,
  }));
  const files = stamps(root, held);
  if (files === null) return;
  dropStaleWatches(root);
  const watch: Watch = {takenAt: nowIso(), reservations: held, files};
  fs.mkdirSync(watchFolder(root), {recursive: true});
  fs.writeFileSync(watchFile(root, key), canonicalJson(watch));
}

/**
 * After a shell command, the files under another agent's reservation that changed while it ran, said to the
 * agent that ran it; null where nothing was watched or nothing changed.
 */
export function shellTouched(root: string, key: string): string | null {
  const file = watchFile(root, key);
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
    fs.rmSync(file);
  } catch {
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = watchSchema.safeParse(json);
  if (!parsed.success) return null;
  const before = parsed.data;
  const after = stamps(root, before.reservations);
  if (after === null) return null;
  const names = new Set([...Object.keys(before.files), ...Object.keys(after)]);
  const changed = [...names]
    .filter(name => (before.files[name] ?? 'gone') !== (after[name] ?? 'gone'))
    .sort();
  if (changed.length === 0) return null;
  const ignoreCase =
    process.platform === 'win32' || process.platform === 'darwin';
  const owners = [
    ...new Set(
      changed.flatMap(name =>
        before.reservations
          .filter(held => compileGlob(held.glob, {ignoreCase}).test(name))
          .map(held => oneLine(held.agent))
      )
    ),
  ];
  const shown = changed.slice(0, 10).map(name => `"${oneLine(name)}"`);
  const more = changed.length > 10 ? ` and ${changed.length - 10} more` : '';
  return `lilcaddie: while your shell command ran, files that ${owners.join(', ')} reserved changed: ${shown.join(', ')}${more}. If your command changed them, that agent's work is overwritten: put back what you can, tell ${owners.length === 1 ? 'it' : 'them'} with agent_send what happened, and tell the user. If it did not, carry on.`;
}
