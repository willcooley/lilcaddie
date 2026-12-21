import * as fs from 'node:fs';
import * as path from 'node:path';

import {compileGlob, walkFiles} from '@lilcaddie/shared';

import type {FileSet, GrepCheck} from './schema.js';

/** The largest file read, the most files read, and the most matches named. */
const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_GREP_FILES = 50_000;
const MAX_NAMED = 20;
const MAX_LINE_CHARS = 10_000;

/** The files a check may read: the repository, or a binding's samples held in memory. */
export interface FileSource {
  /** Relative paths matching any of the globs, sorted. */
  list(globs: readonly string[]): readonly string[];
  /** The text of a listed file, or null when it is too large or cannot be read. */
  read(file: string): string | null;
}

export function repositoryFiles(root: string): FileSource {
  // One judging lists files for many checks: walk the tree once, when the first asks.
  let all: readonly string[] | null = null;
  return {
    list: globs => {
      all ??= walkFiles(root);
      const matchers = globs.map(glob => compileGlob(glob));
      return all.filter(file => matchers.some(one => one.test(file)));
    },
    read: file => {
      const absolute = path.join(root, file);
      try {
        if (fs.statSync(absolute).size > MAX_FILE_BYTES) return null;
        return fs.readFileSync(absolute, 'utf8');
      } catch {
        // Gone or unreadable since it was listed: the check names it among the files not read.
        return null;
      }
    },
  };
}

export function memoryFiles(
  files: ReadonlyArray<{readonly path: string; readonly content: string}>
): FileSource {
  const byPath = new Map(
    files.map(one => [one.path.replace(/\\/g, '/'), one.content])
  );
  return {
    list: globs => {
      const matchers = globs.map(glob => compileGlob(glob));
      return [...byPath.keys()]
        .filter(file => matchers.some(one => one.test(file)))
        .sort();
    },
    read: file => byPath.get(file) ?? null,
  };
}

export type GrepVerdict =
  | {readonly status: 'pass'; readonly detail: string}
  | {readonly status: 'fail'; readonly detail: string}
  | {readonly status: 'unjudged'; readonly detail: string};

/** The globs a grep check reads, from its own paths or the file set it names. */
export function grepScope(
  check: GrepCheck,
  fileSets: Readonly<Record<string, FileSet>>
): {
  readonly paths: readonly string[];
  readonly exclude: readonly string[];
} | null {
  if (check.paths !== undefined)
    return {paths: check.paths, exclude: check.exclude ?? []};
  const set = check.files === undefined ? undefined : fileSets[check.files];
  if (set === undefined) return null;
  return {
    paths: set.paths,
    exclude: [...set.exclude, ...(check.exclude ?? [])],
  };
}

/** The files a scope covers, with those its exclusions match left out. */
export function filesIn(
  source: FileSource,
  scope: {
    readonly paths: readonly string[];
    readonly exclude: readonly string[];
  }
): readonly string[] {
  const exclude = scope.exclude.map(glob => compileGlob(glob));
  return source
    .list(scope.paths)
    .filter(file => !exclude.some(one => one.test(file)));
}

/** Judges a grep check over a source of files: absent, present somewhere, or present in every file. */
export function judgeGrep(
  check: GrepCheck,
  source: FileSource,
  fileSets: Readonly<Record<string, FileSet>>
): GrepVerdict {
  const scope = grepScope(check, fileSets);
  if (scope === null) {
    return {
      status: 'unjudged',
      detail: `The check reads the file set "${check.files ?? ''}", which is not defined.`,
    };
  }
  const files = filesIn(source, scope);
  if (files.length > MAX_GREP_FILES) {
    return {
      status: 'unjudged',
      detail: `${files.length} files match ${scope.paths.join(', ')}, more than the ${MAX_GREP_FILES} a check reads. Narrow the file set in the binding.`,
    };
  }
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  const pattern = new RegExp(check.pattern, check.flags);
  const found: string[] = [];
  const without: string[] = [];
  const unread: string[] = [];
  for (const file of files) {
    const content = source.read(file);
    if (content === null) {
      unread.push(file);
      continue;
    }
    let hit = false;
    for (const [index, line] of content.split(/\r?\n/).entries()) {
      if (pattern.test(line.slice(0, MAX_LINE_CHARS))) {
        hit = true;
        if (found.length < MAX_NAMED)
          found.push(`${file}:${index + 1}: ${line.trim().slice(0, 160)}`);
        if (!check.absent) break;
      }
    }
    if (!hit) without.push(file);
  }
  const where = scope.paths.join(', ');
  if (unread.length > 0 && (check.absent || check.every)) {
    return {
      status: 'unjudged',
      detail: `${unread.length} file(s) could not be read, so /${check.pattern}/ cannot be said to hold for all of ${where}: ${unread.slice(0, MAX_NAMED).join(', ')}.`,
    };
  }
  if (check.absent && files.length === 0) {
    return {
      status: 'unjudged',
      detail: `No file matches ${where}, so nothing shows that /${check.pattern}/ is absent. Point the check at where the code is; if the project truly has no such file, a person marks the rule not applicable.`,
    };
  }
  if (check.absent) {
    return found.length === 0
      ? {
          status: 'pass',
          detail: `/${check.pattern}/ is absent from ${files.length} file(s) of ${where}.`,
        }
      : {
          status: 'fail',
          detail: `/${check.pattern}/ must not appear, and does:\n${found.join('\n')}`,
        };
  }
  if (files.length === 0) {
    return {
      status: 'fail',
      detail: `No file matches ${where}, so /${check.pattern}/ is found nowhere.`,
    };
  }
  if (check.every) {
    return without.length === 0
      ? {
          status: 'pass',
          detail: `/${check.pattern}/ is in every one of the ${files.length} file(s) of ${where}.`,
        }
      : {
          status: 'fail',
          detail: `/${check.pattern}/ must be in every file of ${where}, and is not in: ${without.slice(0, MAX_NAMED).join(', ')}.`,
        };
  }
  return found.length > 0
    ? {status: 'pass', detail: `/${check.pattern}/ is found: ${found[0] ?? ''}`}
    : {
        status: 'fail',
        detail: `/${check.pattern}/ is found nowhere in ${where}.`,
      };
}
