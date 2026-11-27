import * as fs from 'node:fs';
import * as path from 'node:path';

import {sha256} from './hash.js';

/** Converts an OS path to forward slashes. */
export function toPosix(p: string): string {
  return p.split(path.sep).join('/').replace(/\\/g, '/');
}

const REGEX_SPECIALS = /[.+^$()|[\]\\{}]/g;

/**
 * Converts a glob to an anchored RegExp over posix-relative paths.
 * Supports `**` (any depth), `*` (one segment), `?`, and `{a,b}`.
 */
export function globToRegExp(glob: string): RegExp {
  const g = toPosix(glob).replace(/^\.\//, '');
  let re = '';
  let i = 0;
  while (i < g.length) {
    const c = g.charAt(i);
    if (c === '*') {
      if (g.charAt(i + 1) === '*') {
        if (g.charAt(i + 2) === '/') {
          re += '(?:.*/)?';
          i += 3;
        } else {
          re += '.*';
          i += 2;
        }
        continue;
      }
      re += '[^/]*';
      i++;
      continue;
    }
    if (c === '?') {
      re += '[^/]';
      i++;
      continue;
    }
    if (c === '{') {
      const end = g.indexOf('}', i);
      if (end > i) {
        const alternatives = g
          .slice(i + 1, end)
          .split(',')
          .map(a => a.replace(REGEX_SPECIALS, '\\$&').replace(/\*/g, '[^/]*'));
        re += `(?:${alternatives.join('|')})`;
        i = end + 1;
        continue;
      }
    }
    re += c.replace(REGEX_SPECIALS, '\\$&');
    i++;
  }
  return new RegExp(`^${re}$`);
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
    globToRegExp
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

/** True when `child` resolves inside `parent` (defends against `..` escapes). */
export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}
