import * as fs from 'node:fs';
import * as path from 'node:path';

import {LooprigError, assertNever} from './errors.js';
import {sha256} from './hash.js';
import {lf} from './text.js';

/** Converts an OS path to forward slashes. */
export function toPosix(p: string): string {
  return p.split(path.sep).join('/').replace(/\\/g, '/');
}

/** The longest glob accepted (ENGINEERING.md D10). */
export const MAX_GLOB_CHARS = 1_000;
/** The most patterns one glob's `{a,b}` groups may multiply out to. */
const MAX_GLOB_ALTERNATIVES = 64;

/** One step of a pattern. */
type GlobToken =
  | {readonly kind: 'literal'; readonly char: string}
  /** `?`: one character that is not a separator. */
  | {readonly kind: 'one'}
  /** `*`: any run of characters within a segment. */
  | {readonly kind: 'segment'}
  /** `**`: any run of characters at all. */
  | {readonly kind: 'any'}
  /** A leading `**` with its `/`: nothing, or any run that ends in `/`. */
  | {readonly kind: 'directories'};

/** Something a path can be tested against. */
export interface GlobMatcher {
  /** Whether the posix-relative `path` matches, all of it. */
  test(path: string): boolean;
}

/** The tokens of one `{a,b}` alternative: text, `*` and `?` only. */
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

/**
 * Every pattern a glob stands for, each a flat run of tokens: its `{a,b}`
 * groups multiplied out.
 *
 * @throws LooprigError `E_INVALID_INPUT` when they multiply out to too many.
 */
function expandGlob(glob: string): GlobToken[][] {
  let patterns: GlobToken[][] = [[]];
  const append = (choices: readonly GlobToken[][]): void => {
    patterns = patterns.flatMap(pattern =>
      choices.map(choice => [...pattern, ...choice])
    );
    if (patterns.length > MAX_GLOB_ALTERNATIVES) {
      throw new LooprigError(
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

/**
 * Whether one flat pattern matches all of `path`.
 *
 * It follows every way the pattern could match at once, a character of the
 * path at a time, so the work is the pattern's length times the path's and
 * never more. A regular expression built from the same glob would try those
 * ways one after another, and a glob with several wildcards against a long
 * name would take longer than anyone would wait.
 *
 * A position is a token's index doubled; an odd one is inside a
 * `directories` token, after it has taken something.
 */
function patternMatches(
  tokens: readonly GlobToken[],
  path: string,
  same: (a: string, b: string) => boolean
): boolean {
  const end = tokens.length * 2;
  /** Adds a position and every position reachable from it for free. */
  const reach = (positions: Set<number>, from: number): void => {
    let position = from;
    while (!positions.has(position)) {
      positions.add(position);
      if (position % 2 === 1) return;
      const kind = tokens[position / 2]?.kind;
      // A wildcard may match nothing; a `directories` token only before it
      // has taken anything (its odd position must go on to a separator).
      if (kind !== 'segment' && kind !== 'any' && kind !== 'directories') {
        return;
      }
      position += 2;
    }
  };
  let current = new Set<number>();
  reach(current, 0);
  for (const char of path) {
    const next = new Set<number>();
    for (const position of current) {
      const token = tokens[(position - (position % 2)) / 2];
      if (token === undefined) continue;
      switch (token.kind) {
        case 'literal':
          if (same(token.char, char)) reach(next, position + 2);
          break;
        case 'one':
          if (char !== '/') reach(next, position + 2);
          break;
        case 'segment':
          if (char !== '/') reach(next, position);
          break;
        case 'any':
          reach(next, position);
          break;
        case 'directories': {
          const inside = position - (position % 2) + 1;
          next.add(inside);
          if (char === '/') reach(next, inside + 1);
          break;
        }
        default:
          assertNever(token, 'glob token');
      }
    }
    if (next.size === 0) return false;
    current = next;
  }
  return current.has(end);
}

/**
 * Compiles a glob to a matcher over posix-relative paths. Supports `**`
 * (any depth), `*` (one segment), `?`, and `{a,b}`.
 *
 * Matching takes time in proportion to the glob's length times the path's,
 * whatever the two hold: both can come from an agent.
 *
 * @param options.ignoreCase Match as a case-insensitive file system would.
 * @throws LooprigError `E_INVALID_INPUT` for a glob that is too long, or
 *     whose `{a,b}` groups stand for too many patterns.
 */
export function compileGlob(
  glob: string,
  options: {readonly ignoreCase?: boolean} = {}
): GlobMatcher {
  if (glob.length > MAX_GLOB_CHARS) {
    throw new LooprigError(
      `A glob of ${glob.length} characters is longer than the ${MAX_GLOB_CHARS} allowed.`,
      {code: 'E_INVALID_INPUT', hint: 'Shorten it, or write several globs.'}
    );
  }
  const patterns = expandGlob(toPosix(glob).replace(/^\.\//, ''));
  const same =
    options.ignoreCase === true
      ? (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
      : (a: string, b: string): boolean => a === b;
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

/**
 * Lists files under `root` as sorted posix-relative paths. Skips VCS
 * directories, node_modules and looprig's own state directory.
 */
export function walkFiles(root: string): string[] {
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
        if (SKIP_DIRS.has(entry.name) || relPath === '.looprig/state') continue;
        visit(path.join(dir, entry.name), relPath);
      } else if (entry.isFile()) {
        out.push(relPath);
      }
    }
  };
  visit(root, '');
  return out.sort();
}

export function matchFiles(
  root: string,
  patterns: string | readonly string[]
): string[] {
  const regexes = (typeof patterns === 'string' ? [patterns] : patterns).map(
    glob => compileGlob(glob)
  );
  return walkFiles(root).filter(f => regexes.some(r => r.test(f)));
}

/** Maps each matching file to the sha256 of its bytes. */
export function hashFiles(
  root: string,
  patterns: string | readonly string[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of matchFiles(root, patterns)) {
    out[file] = sha256(fs.readFileSync(path.join(root, file)));
  }
  return out;
}

/** True when `candidate` exists and is a directory. */
export function isDirectory(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isDirectory();
  } catch {
    // Missing or unreadable: not a directory we can use.
    return false;
  }
}

/**
 * Hash of a text file with its line endings normalized to LF, or null when it
 * is missing or unreadable.
 *
 * Rendered artifacts are LF. Git on Windows checks them out as CRLF by
 * default, and that is not a hand edit, so comparisons ignore it.
 */
export function hashTextFile(absolute: string): string | null {
  try {
    return sha256(lf(fs.readFileSync(absolute, 'utf8')));
  } catch {
    // Missing or unreadable: there is nothing to hash.
    return null;
  }
}

/**
 * The real path of `target`, following every link in it. Where the end of
 * the path does not exist yet, the nearest part that does is resolved and
 * the rest is kept as written: what a write there would create.
 */
export function realPathOf(target: string): string {
  const resolved = path.resolve(target);
  const missing: string[] = [];
  let existing = resolved;
  for (;;) {
    try {
      return path.join(fs.realpathSync(existing), ...missing.reverse());
    } catch {
      // Not there (or not readable): try the directory above it.
      const parent = path.dirname(existing);
      if (parent === existing) return resolved;
      missing.push(path.basename(existing));
      existing = parent;
    }
  }
}

/**
 * True when `child` is somewhere below `parent`, as the file system has it.
 *
 * Both are resolved through any links first, so a path that reads as inside
 * and leads out (a link, or a directory that is one) is outside, and `..`
 * cannot climb out. A name that merely begins with two dots (`..cfg`) is an
 * ordinary name. `parent` itself is not inside `parent`.
 */
export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(realPathOf(parent), realPathOf(child));
  return (
    rel !== '' &&
    rel !== '..' &&
    !rel.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(rel)
  );
}
