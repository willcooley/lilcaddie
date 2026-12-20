import {compileGlob} from '@lilcaddie/shared';

import {MAX_GREP_FILES, filesIn, type FileSource} from './grep.js';
import type {Capability, FileSet} from './schema.js';

const MAX_LINE_CHARS = 10_000;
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
}

/**
 * Looks in the source files for the signs of each capability the specification did not tag. The run's changed files
 * are read when they are known, every source file otherwise. A sign is a fixed pattern from the library, never a
 * model's reading of the code.
 */
export function backstop(input: {
  readonly capabilities: readonly Capability[];
  readonly tagged: ReadonlySet<string>;
  readonly files: FileSource;
  readonly source: FileSet;
  readonly changed: readonly string[] | null;
}): BackstopResult {
  const watched = input.capabilities.filter(
    one => !input.tagged.has(one.id) && one.signals.length > 0
  );
  const inSource = filesIn(input.files, {
    paths: input.source.paths,
    exclude: input.source.exclude,
  });
  const scope = input.changed === null ? 'tree' : 'changes';
  let files = inSource;
  if (input.changed !== null) {
    const changed = new Set(input.changed);
    files = inSource.filter(file => changed.has(file));
  }
  if (files.length > MAX_GREP_FILES) {
    return {untagged: [], scanned: 0, scope, tooMany: true};
  }
  if (watched.length === 0)
    return {untagged: [], scanned: files.length, scope, tooMany: false};
  const signals = watched.map(one => ({
    id: one.id,
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
    patterns: one.signals
      .filter(signal => !signal.absent)
      .map(signal => new RegExp(signal.pattern, signal.flags)),
  }));
  const seen = new Map<string, string[]>();
  for (const file of files) {
    const content = input.files.read(file);
    if (content === null) continue;
    for (const [index, line] of content.split(/\r?\n/).entries()) {
      const text = line.slice(0, MAX_LINE_CHARS);
      for (const signal of signals) {
        if (!signal.patterns.some(pattern => pattern.test(text))) continue;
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
    scanned: files.length,
    scope,
    tooMany: false,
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
