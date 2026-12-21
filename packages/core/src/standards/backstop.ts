import {compileGlob} from '@lilcaddie/shared';

import {MAX_GREP_FILES, filesIn, type FileSource} from './grep.js';
import type {Capability, FileSet} from './schema.js';

const MAX_NAMED = 5;

/** A capability the code shows and the specification did not tag, with where it shows. */
export interface Untagged {
  readonly capability: string;
  readonly seen: readonly string[];
}

export interface BackstopResult {
  readonly untagged: readonly Untagged[];
  /** How many files were read, and whether they were the run's changes or the whole tree. */
  readonly scanned: number;
  readonly scope: 'changes' | 'tree';
  /** Set when the files to read were too many: the backstop then did not run. */
  readonly tooMany: boolean;
  /** The files that were too large or could not be read, so nothing is known of what they show. */
  readonly unread: readonly string[];
}

/**
 * Looks in the files of the given sets for the signs of each capability the specification did not tag. The run's changed files
 * are read when they are known, every file of the sets otherwise. A sign is a fixed pattern from the library, never a
 * model's reading of the code.
 */
export function backstop(input: {
  readonly capabilities: readonly Capability[];
  readonly tagged: ReadonlySet<string>;
  readonly files: FileSource;
  readonly sets: readonly FileSet[];
  readonly changed: readonly string[] | null;
}): BackstopResult {
  const watched = input.capabilities.filter(
    one => !input.tagged.has(one.id) && one.signals.length > 0
  );
  const inSets = [
    ...new Set(input.sets.flatMap(set => filesIn(input.files, set))),
  ].sort();
  const scope = input.changed === null ? 'tree' : 'changes';
  let files: readonly string[] = inSets;
  if (input.changed !== null) {
    const changed = new Set(input.changed);
    files = inSets.filter(file => changed.has(file));
  }
  if (files.length > MAX_GREP_FILES) {
    return {untagged: [], scanned: 0, scope, tooMany: true, unread: []};
  }
  if (watched.length === 0) {
    return {
      untagged: [],
      scanned: files.length,
      scope,
      tooMany: false,
      unread: [],
    };
  }
  const signals = watched.map(one => ({
    id: one.id,
    patterns: one.signals
      .filter(signal => !signal.absent)
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      .map(signal => new RegExp(signal.pattern, signal.flags)),
  }));
  const seen = new Map<string, string[]>();
  const unread: string[] = [];
  for (const file of files) {
    const content = input.files.read(file);
    if (content === null) {
      unread.push(file);
      continue;
    }
    for (const [index, line] of content.split(/\r?\n/).entries()) {
      for (const signal of signals) {
        if (!signal.patterns.some(pattern => pattern.test(line))) continue;
        const list = seen.get(signal.id) ?? [];
        if (list.length < MAX_NAMED)
          list.push(`${file}:${index + 1}: ${line.trim().slice(0, 120)}`);
        seen.set(signal.id, list);
      }
    }
  }
  return {
    untagged: [...seen]
      .map(([capability, where]) => ({capability, seen: where}))
      .sort((a, b) => a.capability.localeCompare(b.capability)),
    scanned: files.length - unread.length,
    scope,
    tooMany: false,
    unread,
  };
}

/** Whether a file is one a file set covers. */
export function inFileSet(file: string, set: FileSet): boolean {
  const paths = set.paths.map(glob => compileGlob(glob));
  const exclude = set.exclude.map(glob => compileGlob(glob));
  return (
    paths.some(one => one.test(file)) && !exclude.some(one => one.test(file))
  );
}
