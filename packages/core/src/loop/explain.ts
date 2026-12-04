import {z} from 'zod';

const NEAR = 2;
const MAX_PROBLEMS = 20;

function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({length: b.length + 1}, (_, index) => index);
  for (let row = 1; row <= a.length; row++) {
    const current = [row];
    for (let column = 1; column <= b.length; column++) {
      current.push(
        Math.min(
          (previous[column] ?? 0) + 1,
          (current[column - 1] ?? 0) + 1,
          (previous[column - 1] ?? 0) + (a[row - 1] === b[column - 1] ? 0 : 1)
        )
      );
    }
    previous = current;
  }
  return previous[b.length] ?? limit + 1;
}

export function nearest(
  word: string,
  candidates: readonly string[]
): string | undefined {
  let best: string | undefined;
  let least = NEAR + 1;
  for (const candidate of candidates) {
    if (candidate === word) continue;
    const edits = distance(word.toLowerCase(), candidate.toLowerCase(), NEAR);
    if (edits < least) {
      least = edits;
      best = candidate;
    }
  }
  return best;
}

type Path = ReadonlyArray<string | number>;

function positions(text: string): ReadonlyMap<string, number> {
  const found = new Map<string, number>();
  let at = 0;
  const space = (): void => {
    while (at < text.length && /\s/.test(text.charAt(at))) at++;
  };
  const string = (): string => {
    const start = at;
    at++;
    while (at < text.length && text.charAt(at) !== '"') {
      at += text.charAt(at) === '\\' ? 2 : 1;
    }
    at++;
    try {
      const parsed: unknown = JSON.parse(text.slice(start, at));
      return typeof parsed === 'string' ? parsed : '';
    } catch {
      return '';
    }
  };
  const value = (path: Path, depth: number): void => {
    space();
    if (depth > 64 || at >= text.length) return;
    const first = text.charAt(at);
    if (first === '{') {
      at++;
      for (;;) {
        space();
        if (at >= text.length || text.charAt(at) !== '"') break;
        const keyAt = at;
        const key = string();
        found.set(JSON.stringify([...path, key]), keyAt);
        space();
        if (text.charAt(at) !== ':') return;
        at++;
        value([...path, key], depth + 1);
        space();
        if (text.charAt(at) !== ',') break;
        at++;
      }
      if (text.charAt(at) === '}') at++;
      return;
    }
    if (first === '[') {
      at++;
      for (let index = 0; ; index++) {
        space();
        if (at >= text.length || text.charAt(at) === ']') break;
        found.set(JSON.stringify([...path, index]), at);
        value([...path, index], depth + 1);
        space();
        if (text.charAt(at) !== ',') break;
        at++;
      }
      if (text.charAt(at) === ']') at++;
      return;
    }
    if (first === '"') {
      string();
      return;
    }
    while (at < text.length && !/[\s,\]}]/.test(text.charAt(at))) at++;
  };
  found.set('[]', 0);
  value([], 0);
  return found;
}

function valueAt(input: unknown, path: Path): unknown {
  let current = input;
  for (const part of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    // Reads a value and writes nothing.
    // nosemgrep: javascript.lang.security.audit.prototype-pollution.prototype-pollution-loop.prototype-pollution-loop
    current = (current as Readonly<Record<string | number, unknown>>)[part];
  }
  return current;
}

export interface Explained {
  readonly input: unknown;
  readonly text?: string | undefined;
  readonly keys?: readonly string[] | undefined;
}

export function explainIssues(error: z.ZodError, given: Explained): string {
  const where = given.text === undefined ? null : positions(given.text);
  const lineOf = (path: Path): number | null => {
    const offset = where?.get(JSON.stringify(path));
    if (offset === undefined || given.text === undefined) return null;
    return given.text.slice(0, offset).split('\n').length;
  };
  const problems = error.issues.map(issue => {
    const path: Path = issue.path.filter(
      (part): part is string | number => typeof part !== 'symbol'
    );
    let message = issue.message;
    let line = lineOf(path);
    if (issue.code === 'unrecognized_keys') {
      const [key] = issue.keys;
      if (key !== undefined) {
        line = lineOf([...path, key]) ?? line;
        const meant = nearest(key, given.keys ?? []);
        if (meant !== undefined) message += `. Did you mean "${meant}"?`;
      }
    } else {
      const written = valueAt(given.input, path);
      const allowed =
        issue.code === 'invalid_value'
          ? issue.values
          : issue.code === 'invalid_union' && 'options' in issue
            ? issue.options
            : [];
      const words = Array.isArray(allowed)
        ? allowed.filter((word): word is string => typeof word === 'string')
        : [];
      if (typeof written === 'string') {
        const meant = nearest(written, words);
        if (meant !== undefined) {
          message += `. "${written}" is written; did you mean "${meant}"?`;
        }
      }
    }
    const at = [
      path.length === 0 ? null : `at ${z.core.toDotPath([...path])}`,
      line === null ? null : `line ${line}`,
    ].filter(part => part !== null);
    return {
      line: line ?? Number.MAX_SAFE_INTEGER,
      text: `✖ ${message}${at.length === 0 ? '' : `\n  → ${at.join(', ')}`}`,
    };
  });
  const shown = problems
    .sort((a, b) => a.line - b.line)
    .slice(0, MAX_PROBLEMS)
    .map(problem => problem.text);
  if (problems.length > MAX_PROBLEMS) {
    shown.push(`… and ${problems.length - MAX_PROBLEMS} more.`);
  }
  return shown.join('\n');
}

export function schemaKeys(schema: unknown): string[] {
  const keys = new Set<string>();
  const walk = (node: unknown, depth: number): void => {
    if (typeof node !== 'object' || node === null || depth > 32) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    for (const [name, child] of Object.entries(
      node as Readonly<Record<string, unknown>>
    )) {
      if (
        name === 'properties' &&
        typeof child === 'object' &&
        child !== null
      ) {
        for (const key of Object.keys(child)) keys.add(key);
      }
      walk(child, depth + 1);
    }
  };
  walk(schema, 0);
  return [...keys].sort();
}
