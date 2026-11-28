/**
 * Writing looprig's MCP server entry into a harness's own configuration.
 *
 * Like the hook installer, this merges into a file the user owns: it sets
 * one entry, named `looprig`, and leaves every other key and server as it
 * was, in the order the user wrote them. Running it twice changes nothing.
 *
 * Codex keeps its configuration in TOML, which looprig reads but does not
 * rewrite: a missing entry is appended as text, and an entry that is already
 * there and differs is left alone and reported, so comments and layout in
 * the user's file are never lost.
 *
 * FAILURE DIRECTION: closed. A file that cannot be read as its format, or
 * that has something other than a table where the entry belongs, is left
 * exactly as it is, with an error saying why.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {parse as parseToml} from 'smol-toml';
import {z} from 'zod';

import {
  LooprigError,
  canonicalJson,
  errorChain,
  stripBom,
  type HarnessId,
} from '@looprig/shared';

import {mcpEntry, tomlTable, type McpEntry} from './config.js';

const tableSchema = z.record(z.string(), z.unknown());

/** What happened to the entry. `kept` means a different one was left alone. */
export const MCP_CHANGES = ['added', 'updated', 'unchanged', 'kept'] as const;
export type McpChangeKind = (typeof MCP_CHANGES)[number];

export interface McpChange {
  /** The configuration file, relative to the repository root. */
  readonly file: string;
  readonly change: McpChangeKind;
  /** Whether this shape has been run in the harness it is for. */
  readonly verified: boolean;
}

function unusable(entry: McpEntry, problem: string, cause?: unknown): never {
  throw new LooprigError(`${entry.file} ${problem}`, {
    code: 'E_INVALID_INPUT',
    hint: 'Add the entry by hand: `looprig mcp config <harness>` prints it. Nothing was changed.',
    cause,
  });
}

/** Reads the file as a table of its format; an absent file is an empty one. */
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

/** The table at `keys`, or undefined if nothing is there yet. */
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

/** `root` with `value` at `keys`, every other key kept where it was. */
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

/**
 * Sets looprig's MCP server entry in a harness's configuration file.
 *
 * @param root The repository root.
 * @param command The executable that starts the server.
 * @param args Its arguments.
 * @throws LooprigError `E_INVALID_INPUT` when the file cannot be merged into.
 */
export function installMcp(
  root: string,
  harness: HarnessId,
  command: string,
  args: readonly string[]
): McpChange {
  const entry = mcpEntry(harness, command, args);
  const file = path.join(root, entry.file);
  // OpenCode also reads a commented variant, which cannot be merged as JSON.
  if (
    harness === 'opencode' &&
    !fs.existsSync(file) &&
    fs.existsSync(path.join(root, 'opencode.jsonc'))
  ) {
    unusable(
      {...entry, file: 'opencode.jsonc'},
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
  if (
    existing !== undefined &&
    canonicalJson(existing) === canonicalJson(entry.value)
  ) {
    return done('unchanged');
  }
  fs.mkdirSync(path.dirname(file), {recursive: true});
  if (entry.format === 'toml') {
    // Rewriting TOML would drop the user's comments. Only ever append.
    if (existing !== undefined) return done('kept');
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const before = text.trim() === '' ? '' : `${text.trimEnd()}\n\n`;
    fs.writeFileSync(file, `${before}${tomlTable(entry)}\n`);
    return done('added');
  }
  fs.writeFileSync(
    file,
    `${JSON.stringify(withValueAt(table, entry.path, entry.value, entry), null, 2)}\n`
  );
  return done(existing === undefined ? 'added' : 'updated');
}
