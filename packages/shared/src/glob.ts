import * as fs from 'node:fs';
import * as path from 'node:path';

import {inSandbox} from './env.js';
import {LilCaddieError, assertNever} from './errors.js';
import {PROJECT_DIR} from './harness_ids.js';
import {sha256} from './hash.js';
import {lf} from './text.js';

export function toPosix(p: string): string {
  return p.split(path.sep).join('/').replace(/\\/g, '/');
}

export const MAX_GLOB_CHARS = 1_000;
const MAX_GLOB_ALTERNATIVES = 64;

type GlobToken =
  | {readonly kind: 'literal'; readonly char: string}
  | {readonly kind: 'one'}
  | {readonly kind: 'segment'}
  | {readonly kind: 'any'}
  | {readonly kind: 'directories'};

/** What is left of the work that several matches may cost together, in positions of a pattern that are looked at. */
export interface MatchWork {
  left: number;
}

export interface GlobMatcher {
  /** False, too, where `work` runs out before there is an answer. */
  test(path: string, work?: MatchWork): boolean;
}

function alternativeTokens(text: string): GlobToken[] {
  const tokens: GlobToken[] = [];
  for (const char of text) {
    tokens.push(
      char === '*'
        ? {kind: 'segment'}
        : char === '?'
          ? {kind: 'one'}
          : {kind: 'literal', char}
    );
  }
  return tokens;
}

/** A run of a glob outside any `{a,b}` group, or the alternatives of one group. */
type GlobPart =
  | {readonly kind: 'text'; readonly text: string}
  | {readonly kind: 'group'; readonly choices: readonly string[]};

/** A group ends at the first `}` after its `{`; a `{` that no `}` follows is plain text. */
function globParts(glob: string): GlobPart[] {
  const parts: GlobPart[] = [];
  let start = 0;
  for (;;) {
    const open = glob.indexOf('{', start);
    const close = open === -1 ? -1 : glob.indexOf('}', open);
    if (close === -1) break;
    if (open > start) parts.push({kind: 'text', text: glob.slice(start, open)});
    parts.push({
      kind: 'group',
      choices: glob.slice(open + 1, close).split(','),
    });
    start = close + 1;
  }
  if (start < glob.length) parts.push({kind: 'text', text: glob.slice(start)});
  return parts;
}

/** Every way of taking one choice from each part in turn, refused past `MAX_GLOB_ALTERNATIVES`. */
function expandParts<T>(
  glob: string,
  choicesOf: (part: GlobPart) => ReadonlyArray<readonly T[]>
): T[][] {
  let patterns: T[][] = [[]];
  for (const part of globParts(glob)) {
    const choices = choicesOf(part);
    patterns = patterns.flatMap(pattern =>
      choices.map(choice => [...pattern, ...choice])
    );
    if (patterns.length > MAX_GLOB_ALTERNATIVES) {
      throw new LilCaddieError(
        `The glob "${glob}" stands for more than ${MAX_GLOB_ALTERNATIVES} patterns.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Use fewer {a,b} groups, or write it as several globs.',
        }
      );
    }
  }
  return patterns;
}

/** The tokens of a run outside any group, where `**` stands for any depth. */
function textTokens(text: string): GlobToken[] {
  const tokens: GlobToken[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text.charAt(i);
    if (c === '*' && text.charAt(i + 1) === '*') {
      const directories = text.charAt(i + 2) === '/';
      const kind = directories ? 'directories' : 'any';
      // One of these after another stands for nothing more, and costs as much again.
      if (tokens.at(-1)?.kind !== kind) tokens.push({kind});
      i += directories ? 3 : 2;
    } else {
      tokens.push(...alternativeTokens(c));
      i++;
    }
  }
  return tokens;
}

function expandGlob(glob: string): GlobToken[][] {
  return expandParts(glob, part =>
    part.kind === 'text'
      ? [textTokens(part.text)]
      : part.choices.map(alternativeTokens)
  );
}

/**
 * Every pattern a glob stands for once its `{a,b}` groups are expanded, in
 * the order `compileGlob` reads them, each as written: `\` and a leading
 * `./` are kept. Throws as `compileGlob` does where there are more than it
 * allows.
 */
export function braceExpansions(pattern: string): string[] {
  return expandParts(pattern, part =>
    part.kind === 'text' ? [[part.text]] : part.choices.map(choice => [choice])
  ).map(pieces => pieces.join(''));
}

/** Whether `compileGlob` reads any of `text` as a wildcard or a `{a,b}` group, not as plain characters. */
export function hasGlobSyntax(text: string): boolean {
  return globParts(text).some(
    part =>
      part.kind === 'group' ||
      textTokens(part.text).some(token => token.kind !== 'literal')
  );
}

type SameChar = (a: string, b: string) => boolean;

/** Adds `from` to `positions`, and every position reached from it without reading a character. */
function reach(
  tokens: readonly GlobToken[],
  positions: Set<number>,
  from: number
): void {
  let position = from;
  while (!positions.has(position)) {
    positions.add(position);
    if (position % 2 === 1) return;
    const kind = tokens[position / 2]?.kind;
    if (kind !== 'segment' && kind !== 'any' && kind !== 'directories') {
      return;
    }
    position += 2;
  }
}

function startOf(tokens: readonly GlobToken[]): Set<number> {
  const positions = new Set<number>();
  reach(tokens, positions, 0);
  return positions;
}

/** Where a pattern can be after reading one more character. */
function step(
  tokens: readonly GlobToken[],
  current: ReadonlySet<number>,
  char: string,
  same: SameChar
): Set<number> {
  const next = new Set<number>();
  for (const position of current) {
    const token = tokens[(position - (position % 2)) / 2];
    if (token === undefined) continue;
    switch (token.kind) {
      case 'literal':
        if (same(token.char, char)) reach(tokens, next, position + 2);
        break;
      case 'one':
        if (char !== '/') reach(tokens, next, position + 2);
        break;
      case 'segment':
        if (char !== '/') reach(tokens, next, position);
        break;
      case 'any':
        reach(tokens, next, position);
        break;
      case 'directories': {
        const inside = position - (position % 2) + 1;
        next.add(inside);
        if (char === '/') reach(tokens, next, inside + 1);
        break;
      }
      default:
        assertNever(token, 'glob token');
    }
  }
  return next;
}

function patternMatches(
  tokens: readonly GlobToken[],
  path: string,
  same: SameChar,
  work: MatchWork
): boolean {
  let current = startOf(tokens);
  for (const char of path) {
    work.left -= current.size;
    if (work.left < 0) return false;
    current = step(tokens, current, char, same);
    if (current.size === 0) return false;
  }
  return current.has(tokens.length * 2);
}

/** The most pairs of positions an overlap check visits before it answers "they may overlap". */
const MAX_OVERLAP_STATES = 20_000;
/** Stands for every character that neither pattern names: a path never holds it. */
const ANY_OTHER = '\u0000';

function literalsAt(
  tokens: readonly GlobToken[],
  positions: ReadonlySet<number>
): string[] {
  const found: string[] = [];
  for (const position of positions) {
    const token = tokens[(position - (position % 2)) / 2];
    if (token?.kind === 'literal') found.push(token.char);
  }
  return found;
}

const positionsKey = (positions: ReadonlySet<number>): string =>
  [...positions].sort((a, b) => a - b).join(',');

/**
 * Whether some path matches both patterns: the two are read side by side,
 * one character at a time, until both can end together. A step only depends
 * on whether the character is "/" and which literals it equals, so the
 * characters worth trying are "/", the literals either pattern can read next,
 * and one character neither names.
 */
function patternsOverlap(
  first: readonly GlobToken[],
  second: readonly GlobToken[],
  same: SameChar
): boolean {
  const firstEnd = first.length * 2;
  const secondEnd = second.length * 2;
  const queue: Array<readonly [Set<number>, Set<number>]> = [
    [startOf(first), startOf(second)],
  ];
  const seen = new Set<string>();
  // An array's iterator reads its length at each step, so pairs pushed below are visited in turn.
  for (const [here, there] of queue) {
    if (here.has(firstEnd) && there.has(secondEnd)) return true;
    const tried = new Set([
      '/',
      ANY_OTHER,
      ...literalsAt(first, here),
      ...literalsAt(second, there),
    ]);
    for (const char of tried) {
      const nextHere = step(first, here, char, same);
      if (nextHere.size === 0) continue;
      const nextThere = step(second, there, char, same);
      if (nextThere.size === 0) continue;
      const key = `${positionsKey(nextHere)}|${positionsKey(nextThere)}`;
      if (seen.has(key)) continue;
      if (seen.size >= MAX_OVERLAP_STATES) return true;
      seen.add(key);
      queue.push([nextHere, nextThere]);
    }
  }
  return false;
}

function patternsOf(glob: string): GlobToken[][] {
  if (glob.length > MAX_GLOB_CHARS) {
    throw new LilCaddieError(
      `A glob of ${glob.length} characters is longer than the ${MAX_GLOB_CHARS} allowed.`,
      {code: 'E_INVALID_INPUT', hint: 'Shorten it, or write several globs.'}
    );
  }
  return expandGlob(toPosix(glob).replace(/^\.\//, ''));
}

function sameChar(ignoreCase: boolean | undefined): SameChar {
  return ignoreCase === true
    ? (a, b) => a.toLowerCase() === b.toLowerCase()
    : (a, b) => a === b;
}

/**
 * Whether some path matches both globs, so that two holders of them could
 * both claim one file. Exact for the syntax `compileGlob` reads; a pair too
 * large to search to the end is answered "yes", the safe side for a lock.
 */
export function globsOverlap(
  first: string,
  second: string,
  options: {readonly ignoreCase?: boolean} = {}
): boolean {
  const same = sameChar(options.ignoreCase);
  const theirs = patternsOf(second);
  return patternsOf(first).some(mine =>
    theirs.some(other => patternsOverlap(mine, other, same))
  );
}

export function compileGlob(
  glob: string,
  options: {readonly ignoreCase?: boolean} = {}
): GlobMatcher {
  const patterns = patternsOf(glob);
  const same = sameChar(options.ignoreCase);
  return {
    test: (path, work = {left: Infinity}) =>
      patterns.some(tokens => patternMatches(tokens, path, same, work)),
  };
}

/** The folder lilcaddie keeps its state in, from the repository's root, which `walkFiles` never enters: its database changes with every call. */
export const STATE_DIR = `${PROJECT_DIR}/state`;

const ABSOLUTE_PATH = /^(?:[\\/]|[A-Za-z]:)/;

/**
 * Whether a path, written with either separator, reaches outside the
 * repository: it begins with `/` or `\` or a drive letter, or has a `..`
 * part. A wildcard's brace groups are not expanded here: apply it to each of
 * `braceExpansions`.
 */
export function reachesOutsideRepository(text: string): boolean {
  return ABSOLUTE_PATH.test(text) || text.split(/[\\/]/).includes('..');
}

/** The names of the folders `walkFiles` never enters, wherever they lie. */
export const SKIP_DIRS: ReadonlySet<string> = new Set([
  '.git',
  'node_modules',
  '.hg',
  '.svn',
  '.turbo',
]);

export interface WalkOptions {
  /** Also list symbolic links, as themselves: a link is never followed. */
  readonly links?: boolean | undefined;
  /**
   * How many levels of folders below the start may be entered: 0 lists only
   * the files directly in it. Absent, there is no limit.
   */
  readonly maxDepth?: number | undefined;
}

export function walkFiles(root: string, options: WalkOptions = {}): string[] {
  const out: string[] = [];
  const maxDepth = options.maxDepth ?? Infinity;
  const visit = (dir: string, rel: string, depth: number): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, {withFileTypes: true});
    } catch {
      return;
    }
    for (const entry of entries) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (depth >= maxDepth) continue;
        if (SKIP_DIRS.has(entry.name) || relPath === STATE_DIR) continue;
        const inside = path.join(dir, entry.name);
        // Another checkout kept inside this one (a git worktree, a submodule) is not this repository's files.
        if (fs.existsSync(path.join(inside, '.git'))) continue;
        visit(inside, relPath, depth + 1);
      } else if (
        entry.isFile() ||
        (options.links === true && entry.isSymbolicLink())
      ) {
        out.push(relPath);
      }
    }
  };
  visit(root, '', 0);
  return out.sort();
}

export function matchFiles(
  root: string,
  patterns: string | readonly string[],
  options: WalkOptions = {}
): string[] {
  const regexes = (typeof patterns === 'string' ? [patterns] : patterns).map(
    glob => compileGlob(glob)
  );
  return walkFiles(root, options).filter(f => regexes.some(r => r.test(f)));
}

/**
 * The hash of the file or link at `full`, as `hashFiles` records it. Throws
 * the file system's error when it cannot be read.
 */
export function hashFile(full: string): string {
  // A link is hashed as where it points, so one that is repointed, or put in a file's place, shows as changed.
  return fs.lstatSync(full).isSymbolicLink()
    ? sha256(`link:${fs.readlinkSync(full)}`)
    : sha256(fs.readFileSync(full));
}

export function hashFiles(
  root: string,
  patterns: string | readonly string[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of matchFiles(root, patterns, {links: true})) {
    out[file] = hashFile(path.join(root, file));
  }
  return out;
}

export function isDirectory(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isDirectory();
  } catch {
    return false;
  }
}

export function hashTextFile(absolute: string): string | null {
  try {
    return sha256(lf(fs.readFileSync(absolute, 'utf8')));
  } catch {
    return null;
  }
}

const MAX_DANGLING_LINKS = 40;
const LINK_SEPARATOR = process.platform === 'win32' ? /[\\/]+/ : /\/+/;

function linkTarget(file: string): string | null {
  try {
    return fs.readlinkSync(file);
  } catch {
    // Not a link, or not there.
    return null;
  }
}

function realPathWithin(target: string, budget: {links: number}): string {
  const resolved = path.resolve(target);
  const missing: string[] = [];
  let existing = resolved;
  for (;;) {
    try {
      return path.join(fs.realpathSync(existing), ...missing.reverse());
    } catch {
      const parent = path.dirname(existing);
      if (parent === existing) return resolved;
      const link = budget.links > 0 ? linkTarget(existing) : null;
      if (link !== null) {
        budget.links -= 1;
        const from = path.parse(link).root;
        let at = from === '' ? realPathWithin(parent, budget) : from;
        for (const part of link.slice(from.length).split(LINK_SEPARATOR)) {
          if (part === '' || part === '.') continue;
          at =
            part === '..'
              ? path.dirname(at)
              : realPathWithin(path.join(at, part), budget);
        }
        return path.join(at, ...missing.reverse());
      }
      missing.push(path.basename(existing));
      existing = parent;
    }
  }
}

const ON_WINDOWS = process.platform === 'win32';

/** Whether a path of Windows begins with the root of a share or a device that is the root of none of `known`. */
function isOnAnotherShare(target: string, known: readonly string[]): boolean {
  if (!ON_WINDOWS) return false;
  const {root} = path.parse(target);
  if (!/^[\\/]{2}/.test(root)) return false;
  const share = path.resolve(root).toLowerCase();
  return known.every(
    from => path.parse(path.resolve(from)).root.toLowerCase() !== share
  );
}

/**
 * Where a path leads by a link to another share than that of `home`, or null where none does. Each link is read before
 * anything behind it is asked for: to ask a share for a file is to sign in to the machine that its name says.
 */
function pathOnAnotherShare(target: string, home: string): string | null {
  if (!ON_WINDOWS) return null;
  let resolved = path.resolve(target);
  for (let links = 0; links <= MAX_DANGLING_LINKS; links++) {
    const {root} = path.parse(resolved);
    const parts = resolved.slice(root.length).split(LINK_SEPARATOR);
    let at = root;
    let next: string | null = null;
    for (const [index, part] of parts.entries()) {
      const step = path.join(at, part);
      let isLink: boolean;
      try {
        isLink = fs.lstatSync(step).isSymbolicLink();
      } catch {
        // Not there, or not to be looked at: no link leads on from here.
        return null;
      }
      const link = isLink ? linkTarget(step) : null;
      if (link !== null) {
        const rest = parts.slice(index + 1);
        if (isOnAnotherShare(link, [resolved, home])) {
          return path.join(link, ...rest);
        }
        next = path.resolve(at, link, ...rest);
        break;
      }
      at = step;
    }
    if (next === null) return null;
    resolved = next;
  }
  return null;
}

function followed(target: string): string {
  return realPathWithin(target, {links: MAX_DANGLING_LINKS});
}

function realPathFrom(target: string, home: string): string {
  return pathOnAnotherShare(target, home) ?? followed(target);
}

/**
 * Where a path leads once every link on it is followed, a link whose target is not there yet included. A link to
 * another share of Windows is not followed: its target is given as it is written. Give `root`, the folder of the project,
 * for a path in it: a person chose that folder, so the share it leads to is followed.
 */
export function realPathOf(target: string, root?: string): string {
  return realPathFrom(target, root === undefined ? target : followed(root));
}

/** The first link on the way from `root` to `relative`, the last step included, relative to `root`; null where none is. */
export function linkOnTheWay(root: string, relative: string): string | null {
  const parts = toPosix(path.normalize(relative)).split('/');
  for (let count = 1; count <= parts.length; count++) {
    const step = parts.slice(0, count).join('/');
    const stat = fs.lstatSync(path.join(root, step), {throwIfNoEntry: false});
    if (stat === undefined) return null;
    if (stat.isSymbolicLink()) return step;
  }
  return null;
}

/** Whether a link on the way takes a path, given from `root`, out of it. */
export function leadsOutside(root: string, relative: string): boolean {
  let isLinked: boolean;
  try {
    isLinked = linkOnTheWay(root, relative) !== null;
  } catch {
    // A folder on the way that may not be looked into can hold a link.
    isLinked = true;
  }
  return isLinked && !isInside(root, path.join(root, relative));
}

/** The text of an ordinary file of at most `maxBytes`: null for a link, a folder, a device, and what cannot be read. */
export function readSmallFile(
  absolute: string,
  maxBytes: number
): string | null {
  try {
    const stat = fs.lstatSync(absolute);
    if (!stat.isFile() || stat.size > maxBytes) return null;
    return fs.readFileSync(absolute, 'utf8');
  } catch {
    return null;
  }
}

/** Whether two names that differ in letter case alone may be one file. */
export function ignoresCase(): boolean {
  return (
    process.platform === 'win32' ||
    process.platform === 'darwin' ||
    // Its files lie on the disk of the host, of which nothing is known here.
    inSandbox()
  );
}

export function isInside(parent: string, child: string): boolean {
  if (isOnAnotherShare(path.resolve(child), [parent])) return false;
  const realParent = followed(parent);
  const rel = path.relative(realParent, realPathFrom(child, realParent));
  return (
    rel !== '' &&
    rel !== '..' &&
    !rel.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(rel)
  );
}
