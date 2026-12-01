import * as fs from 'node:fs';
import * as path from 'node:path';
import {parse as parseToml} from 'smol-toml';
import {z} from 'zod';

import {
  LilCaddieError,
  canonicalJson,
  errorChain,
  stripBom,
  writeFileWhole,
  type HarnessId,
} from '@lilcaddie/shared';

import {mcpEntry, tomlTable, type McpEntry} from './config.js';
import {type InstallScope} from './scope.js';

const tableSchema = z.record(z.string(), z.unknown());

export const MCP_CHANGES = ['added', 'updated', 'unchanged', 'kept'] as const;
export type McpChangeKind = (typeof MCP_CHANGES)[number];

export interface McpChange {
  readonly file: string;
  readonly change: McpChangeKind;
  readonly verified: boolean;
}

function unusable(entry: McpEntry, problem: string, cause?: unknown): never {
  throw new LilCaddieError(`${entry.file} ${problem}`, {
    code: 'E_INVALID_INPUT',
    hint: 'Add the entry by hand: `lilcaddie mcp config <harness>` prints it. Nothing was changed.',
    cause,
  });
}

function readTable(file: string, entry: McpEntry): Record<string, unknown> {
  if (!fs.existsSync(file)) return {};
  const text = stripBom(fs.readFileSync(file, 'utf8'));
  let raw: unknown;
  try {
    raw = entry.format === 'toml' ? parseToml(text) : JSON.parse(text);
  } catch (error) {
    unusable(
      entry,
      `is not valid ${entry.format.toUpperCase()} (${errorChain(error)}).`,
      error
    );
  }
  const parsed = tableSchema.safeParse(raw);
  if (!parsed.success) unusable(entry, 'is not a table of settings.');
  return parsed.data;
}

function tableAt(
  root: Readonly<Record<string, unknown>>,
  keys: readonly string[],
  entry: McpEntry
): Record<string, unknown> | undefined {
  let current: Record<string, unknown> = root;
  for (const key of keys) {
    if (!Object.hasOwn(current, key)) return undefined;
    const parsed = tableSchema.safeParse(current[key]);
    if (!parsed.success) {
      unusable(entry, `has "${key}" set to something that is not a table.`);
    }
    current = parsed.data;
  }
  return current;
}

function withValueAt(
  root: Readonly<Record<string, unknown>>,
  keys: readonly string[],
  value: unknown,
  entry: McpEntry
): Record<string, unknown> {
  const [first, ...rest] = keys;
  if (first === undefined) return {...root};
  if (rest.length === 0) return {...root, [first]: value};
  const inner = tableAt(root, [first], entry) ?? {};
  return {...root, [first]: withValueAt(inner, rest, value, entry)};
}

function sameTextOrPath(a: string, b: string, root: string): boolean {
  if (a === b) return true;
  const [left, right] = [path.resolve(root, a), path.resolve(root, b)];
  return process.platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

function sameEntry(existing: unknown, wanted: unknown, root: string): boolean {
  if (typeof existing === 'string' && typeof wanted === 'string') {
    return sameTextOrPath(existing, wanted, root);
  }
  if (Array.isArray(existing) && Array.isArray(wanted)) {
    const items: readonly unknown[] = wanted;
    return (
      existing.length === items.length &&
      existing.every((item, index) => sameEntry(item, items[index], root))
    );
  }
  if (
    typeof existing === 'object' &&
    existing !== null &&
    !Array.isArray(existing) &&
    typeof wanted === 'object' &&
    wanted !== null &&
    !Array.isArray(wanted)
  ) {
    const [mine, theirs] = [
      existing as Readonly<Record<string, unknown>>,
      wanted as Readonly<Record<string, unknown>>,
    ];
    const keys = Object.keys(theirs);
    return (
      Object.keys(mine).length === keys.length &&
      keys.every(
        key =>
          Object.hasOwn(mine, key) && sameEntry(mine[key], theirs[key], root)
      )
    );
  }
  return canonicalJson(existing) === canonicalJson(wanted);
}

export function installMcp(
  root: string,
  harness: HarnessId,
  command: string,
  args: readonly string[],
  scope: InstallScope = 'project'
): McpChange {
  const entry = mcpEntry(harness, command, args, scope);
  const file = path.join(root, entry.file);
  const commented = `${entry.file}c`;
  if (
    harness === 'opencode' &&
    !fs.existsSync(file) &&
    fs.existsSync(path.join(root, commented))
  ) {
    unusable(
      {...entry, file: commented},
      'may hold comments, which merging would lose.'
    );
  }
  const table = readTable(file, entry);
  const existing = tableAt(table, entry.path, entry);
  const done = (change: McpChangeKind): McpChange => ({
    file: entry.file,
    change,
    verified: entry.verified,
  });
  if (existing !== undefined && sameEntry(existing, entry.value, root)) {
    return done('unchanged');
  }
  fs.mkdirSync(path.dirname(file), {recursive: true});
  if (entry.format === 'toml') {
    if (existing !== undefined) return done('kept');
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const before = text.trim() === '' ? '' : `${text.trimEnd()}\n\n`;
    writeFileWhole(file, `${before}${tomlTable(entry)}\n`);
    return done('added');
  }
  writeFileWhole(
    file,
    `${JSON.stringify(withValueAt(table, entry.path, entry.value, entry), null, 2)}\n`
  );
  return done(existing === undefined ? 'added' : 'updated');
}

export function hasMcpEntry(
  root: string,
  harness: HarnessId,
  scope: InstallScope = 'project'
): boolean {
  const entry = mcpEntry(harness, 'lilcaddie-mcp', [], scope);
  const table = readTable(path.join(root, entry.file), entry);
  return tableAt(table, entry.path, entry) !== undefined;
}

function withoutValueAt(
  root: Readonly<Record<string, unknown>>,
  keys: readonly string[],
  entry: McpEntry
): Record<string, unknown> {
  const [first, ...rest] = keys;
  if (first === undefined) return {...root};
  if (rest.length === 0) {
    return Object.fromEntries(
      Object.entries(root).filter(([key]) => key !== first)
    );
  }
  const inner = tableAt(root, [first], entry);
  return inner === undefined
    ? {...root}
    : {...root, [first]: withoutValueAt(inner, rest, entry)};
}

export const MCP_REMOVALS = ['removed', 'absent', 'kept'] as const;
export type McpRemoval = (typeof MCP_REMOVALS)[number];

export function uninstallMcp(
  root: string,
  harness: HarnessId,
  scope: InstallScope = 'project'
): {readonly file: string; readonly change: McpRemoval} {
  const entry = mcpEntry(harness, 'lilcaddie-mcp', [], scope);
  const file = path.join(root, entry.file);
  const table = readTable(file, entry);
  if (tableAt(table, entry.path, entry) === undefined) {
    return {file: entry.file, change: 'absent'};
  }
  if (entry.format === 'toml') return {file: entry.file, change: 'kept'};
  writeFileWhole(
    file,
    `${JSON.stringify(withoutValueAt(table, entry.path, entry), null, 2)}\n`
  );
  return {file: entry.file, change: 'removed'};
}
