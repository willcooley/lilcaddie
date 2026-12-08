import * as fs from 'node:fs';
import * as path from 'node:path';

import {LilCaddieError, assertNever} from './errors.js';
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

export interface GlobMatcher {
  test(path: string): boolean;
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

function expandGlob(glob: string): GlobToken[][] {
  let patterns: GlobToken[][] = [[]];
  const append = (choices: readonly GlobToken[][]): void => {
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
  };
  let i = 0;
  while (i < glob.length) {
    const c = glob.charAt(i);
    if (c === '*' && glob.charAt(i + 1) === '*') {
      const directories = glob.charAt(i + 2) === '/';
      append([[{kind: directories ? 'directories' : 'any'}]]);
      i += directories ? 3 : 2;
    } else if (c === '*') {
      append([[{kind: 'segment'}]]);
      i++;
    } else if (c === '?') {
      append([[{kind: 'one'}]]);
      i++;
    } else if (c === '{' && glob.indexOf('}', i) > i) {
      const end = glob.indexOf('}', i);
      append(
        glob
          .slice(i + 1, end)
          .split(',')
          .map(alternativeTokens)
      );
      i = end + 1;
    } else {
      append([[{kind: 'literal', char: c}]]);
      i++;
    }
  }
  return patterns;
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
  same: SameChar
): boolean {
  let current = startOf(tokens);
  for (const char of path) {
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
    test: path => patterns.some(tokens => patternMatches(tokens, path, same)),
  };
}

const SKIP_DIRS: ReadonlySet<string> = new Set([
  '.git',
  'node_modules',
  '.hg',
  '.svn',
  '.turbo',
]);

export interface WalkOptions {
  /** Also list symbolic links, as themselves: a link is never followed. */
  readonly links?: boolean | undefined;
}

export function walkFiles(root: string, options: WalkOptions = {}): string[] {
  const out: string[] = [];
  const visit = (dir: string, rel: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, {withFileTypes: true});
    } catch {
      return;
    }
    for (const entry of entries) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || relPath === '.lilcaddie/state')
          continue;
        const inside = path.join(dir, entry.name);
        // Another checkout kept inside this one (a git worktree, a submodule) is not this repository's files.
        if (fs.existsSync(path.join(inside, '.git'))) continue;
        visit(inside, relPath);
      } else if (
        entry.isFile() ||
        (options.links === true && entry.isSymbolicLink())
      ) {
        out.push(relPath);
      }
    }
  };
  visit(root, '');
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

export function hashFiles(
  root: string,
  patterns: string | readonly string[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of matchFiles(root, patterns, {links: true})) {
    const full = path.join(root, file);
    // A link is hashed as where it points, so one that is repointed, or put in a file's place, shows as changed.
    out[file] = fs.lstatSync(full).isSymbolicLink()
      ? sha256(`link:${fs.readlinkSync(full)}`)
      : sha256(fs.readFileSync(full));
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

export function realPathOf(target: string): string {
  const resolved = path.resolve(target);
  const missing: string[] = [];
  let existing = resolved;
  for (;;) {
    try {
      return path.join(fs.realpathSync(existing), ...missing.reverse());
    } catch {
      const parent = path.dirname(existing);
      if (parent === existing) return resolved;
      missing.push(path.basename(existing));
      existing = parent;
    }
  }
}

export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(realPathOf(parent), realPathOf(child));
  return (
    rel !== '' &&
    rel !== '..' &&
    !rel.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(rel)
  );
}
