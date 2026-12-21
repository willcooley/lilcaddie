import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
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
  withoutTrailing,
} from '@lilcaddie/shared';

/** A git command that throws working-tree changes away, and what it throws away: null for the whole tree. */
export interface Discard {
  readonly command: string;
  readonly paths: readonly string[] | null;
}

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
): {sub: string; args: string[]} | null {
  let start = 0;
  while (
    start < words.length &&
    (RUNNERS.has(words[start] ?? '') ||
      /^[A-Za-z_]\w*=/.test(words[start] ?? ''))
  ) {
    start += 1;
  }
  if (!isGit(words[start] ?? '')) return null;
  let index = start + 1;
  while (index < words.length) {
    const word = words[index] ?? '';
    if (GIT_VALUE_OPTIONS.has(word)) index += 2;
    else if (word.startsWith('-')) index += 1;
    else break;
  }
  const sub = words[index];
  return sub === undefined ? null : {sub, args: words.slice(index + 1)};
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

/** What one git command throws away, if it throws working-tree changes away at all. */
function discardOf(sub: string, args: readonly string[]): Discard | null {
  switch (sub) {
    case 'reset':
      return has(args, '--hard', '--merge', '--keep')
        ? {command: 'git reset --hard', paths: null}
        : null;
    case 'clean': {
      const forced = args.some(
        arg => arg === '--force' || /^-[a-zA-Z]*f/.test(arg)
      );
      if (!forced) return null;
      const paths = positional(args, new Set(['-e', '--exclude']));
      return {command: 'git clean', paths: paths.length === 0 ? null : paths};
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
      };
    }
    case 'checkout': {
      if (has(args, '-f', '--force')) {
        return {command: 'git checkout --force', paths: null};
      }
      const paths = afterDashes(args) ?? (has(args, '.') ? ['.'] : null);
      return paths === null ? null : {command: 'git checkout --', paths};
    }
    case 'restore': {
      const staged = has(args, '--staged', '-S');
      const worktree = has(args, '--worktree', '-W');
      if (staged && !worktree) return null;
      const paths = positional(args, new Set(['-s', '--source']));
      return {command: 'git restore', paths: paths.length === 0 ? null : paths};
    }
    case 'switch':
      return has(args, '--discard-changes', '-f', '--force')
        ? {command: 'git switch --discard-changes', paths: null}
        : null;
    default:
      return null;
  }
}

/** The first command of a shell line that throws working-tree changes away. */
export function discardingGit(line: string): Discard | null {
  for (const words of commandsOf(line)) {
    const call = gitCall(words);
    if (call === null) continue;
    const discard = discardOf(call.sub, call.args);
    if (discard !== null) return discard;
  }
  return null;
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
  const after =
    'Undo only your own changes, one file at a time. Do not throw the changes away another way: tell the user what you wanted to undo and why, and end your turn.';
  if (others.checkout !== null) {
    return `lilcaddie: this command was not run. \`${discard.command}\` throws working-tree changes away, and another session holds this checkout (${oneLine(others.checkout.harness)}, writing since ${others.checkout.claimedAt}): its changes would go too. ${after}`;
  }
  if (others.reservations.length === 0) return null;
  const holders = [
    ...new Set(others.reservations.map(held => oneLine(held.agent))),
  ];
  const working = `${holders.join(', ')} ${holders.length === 1 ? 'has' : 'have'} files reserved in this checkout`;
  const paths = discard.paths;
  if (paths === null || paths.some(target => isBroad(target, where.cwd))) {
    return `lilcaddie: this command was not run. \`${discard.command}\` here throws away changes to more than your own files, and ${working}: their work would go too. ${after}`;
  }
  for (const target of paths) {
    const absolute = path.resolve(where.cwd, target);
    if (!isInside(where.root, absolute)) continue;
    const relative = toPosix(path.relative(where.root, absolute));
    const held = reservedByOther(relative);
    if (held !== null) {
      return `lilcaddie: this command was not run. \`${discard.command}\` would throw away changes to "${relative}", which ${oneLine(held.agent)} reserved ("${oneLine(held.glob)}") until ${held.expires}. ${after}`;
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
