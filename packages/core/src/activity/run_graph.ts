import * as path from 'node:path';
import {and, desc, eq, inArray, isNotNull, or} from 'drizzle-orm';
import {z} from 'zod';

import {toPosix, type RunId} from '@lilcaddie/shared';

import {activity, codeRefs, indexedFiles} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {
  BRIEFING_ACTIVITY,
  EXPOSURE_ACTIVITY,
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  readRecord,
} from './session_records.js';

export const MAX_GRAPH_STEPS = 1500;
export const MAX_GRAPH_TARGETS = 300;
export const MAX_GRAPH_NEIGHBOURS = 150;
const MAX_GRAPH_IMPORTS = 4000;
export const MAX_GRAPH_FILES = 600;
const MAX_SCRIPT_CHARS = 40;

export const GRAPH_NODE_KINDS = ['tool', 'file', 'document', 'script'] as const;
export type GraphNodeKind = (typeof GRAPH_NODE_KINDS)[number];

export interface GraphNode {
  readonly id: string;
  readonly kind: GraphNodeKind;
  readonly label: string;
  readonly calls: number;
  readonly group: string | null;
}

export interface GraphLink {
  readonly from: string;
  readonly to: string;
}

export interface GraphStep {
  readonly id: number;
  readonly at: string;
  readonly tool: string;
  readonly target: string | null;
  readonly ok: boolean;
  readonly actor: string;
}

export interface RunGraph {
  readonly nodes: readonly GraphNode[];
  readonly links: readonly GraphLink[];
  readonly steps: readonly GraphStep[];
  readonly whole: boolean;
  readonly truncated: boolean;
}

export interface RunGraphOptions {
  readonly maxFiles?: number | undefined;
}

const NOT_CALLS: ReadonlySet<string> = new Set([
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  EXPOSURE_ACTIVITY,
  BRIEFING_ACTIVITY,
]);
const HOOK_RECORD = 'hook:';

const argsSchema = z.record(z.string(), z.unknown());
const FILE_KEYS = [
  'file_path',
  'filePath',
  'notebook_path',
  'absolute_path',
  'file',
  'path',
] as const;
const COMMAND_KEYS = ['command', 'cmd'] as const;
const DOCUMENT = /\.(md|mdx|markdown|txt|rst|adoc)$/i;
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const PLAIN_WORD = /^[A-Za-z0-9][A-Za-z0-9:._-]*$/;

function firstString(
  args: Readonly<Record<string, unknown>>,
  keys: readonly string[]
): string | null {
  for (const key of keys) {
    const value = args[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

function fileOf(root: string, named: string): string | null {
  const relative = path.relative(root, path.resolve(root, named));
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative))
    return null;
  return toPosix(relative);
}

function scriptOf(command: string): string | null {
  const words = (command.split('\n')[0] ?? '')
    .split(/\s+/)
    .filter(word => word !== '' && !ASSIGNMENT.test(word));
  const [first, second] = words;
  if (first === undefined) return null;
  const program = path.posix.basename(
    toPosix(first.replace(/^["']|["']$/g, ''))
  );
  if (program === '') return null;
  const name =
    second !== undefined && PLAIN_WORD.test(second)
      ? `${program} ${second}`
      : program;
  return name.slice(0, MAX_SCRIPT_CHARS);
}

function toolLabel(source: string, name: string): string {
  return source === 'cli' ? `lilcaddie ${name}` : name;
}

function groupOf(file: string): string | null {
  const parts = file.split('/');
  if (parts.length < 2) return null;
  return parts.slice(0, Math.min(2, parts.length - 1)).join('/');
}

function fileNode(file: string, calls: number): GraphNode {
  return {
    id: file,
    kind: DOCUMENT.test(file) ? 'document' : 'file',
    label: path.posix.basename(file),
    calls,
    group: groupOf(file),
  };
}

export function runGraph(
  conn: Conn,
  root: string,
  runId: RunId,
  options: RunGraphOptions = {}
): RunGraph {
  const rows = conn
    .select({
      id: activity.id,
      source: activity.source,
      name: activity.name,
      ok: activity.ok,
      args: activity.args,
      actor: activity.actor,
      createdAt: activity.createdAt,
    })
    .from(activity)
    .where(eq(activity.runId, runId))
    .orderBy(desc(activity.id))
    .limit(MAX_GRAPH_STEPS + 1)
    .all();
  let truncated = rows.length > MAX_GRAPH_STEPS;
  const calls = rows
    .slice(0, MAX_GRAPH_STEPS)
    .reverse()
    .filter(
      row => !NOT_CALLS.has(row.name) && !row.name.startsWith(HOOK_RECORD)
    );

  const nodes = new Map<string, GraphNode>();
  let targets = 0;
  const reach = (node: GraphNode): void => {
    const known = nodes.get(node.id);
    nodes.set(node.id, {...node, calls: (known?.calls ?? 0) + 1});
  };
  const steps: GraphStep[] = [];
  for (const row of calls) {
    const tool = `tool:${row.name}`;
    reach({
      id: tool,
      kind: 'tool',
      label: toolLabel(row.source, row.name),
      calls: 0,
      group: null,
    });
    const args = readRecord(argsSchema, row.args) ?? {};
    const named = firstString(args, FILE_KEYS);
    const file = named === null ? null : fileOf(root, named);
    const command = firstString(args, COMMAND_KEYS);
    const script = command === null ? null : scriptOf(command);
    let target: GraphNode | null =
      file !== null
        ? fileNode(file, 0)
        : script !== null
          ? {
              id: `script:${script}`,
              kind: 'script',
              label: script,
              calls: 0,
              group: null,
            }
          : null;
    if (target !== null && !nodes.has(target.id)) {
      if (targets >= MAX_GRAPH_TARGETS) {
        truncated = true;
        target = null;
      } else {
        targets += 1;
      }
    }
    if (target !== null) reach(target);
    steps.push({
      id: row.id,
      at: row.createdAt,
      tool,
      target: target?.id ?? null,
      ok: row.ok,
      actor: row.actor,
    });
  }

  if (steps.length === 0) {
    return {nodes: [], links: [], steps, whole: false, truncated};
  }
  const maxFiles = options.maxFiles ?? MAX_GRAPH_FILES;
  const mapped = conn
    .select({path: indexedFiles.path})
    .from(indexedFiles)
    .orderBy(indexedFiles.path)
    .limit(maxFiles + 1)
    .all();
  const whole = mapped.length > 0 && mapped.length <= maxFiles;
  if (whole) {
    for (const {path: file} of mapped) {
      if (!nodes.has(file)) nodes.set(file, fileNode(file, 0));
    }
  }
  const touched = [...nodes.values()]
    .filter(
      node =>
        node.calls > 0 && (node.kind === 'file' || node.kind === 'document')
    )
    .map(node => node.id);
  const links: GraphLink[] = [];
  if (whole || touched.length > 0) {
    const imports = conn
      .selectDistinct({from: codeRefs.file, to: codeRefs.targetFile})
      .from(codeRefs)
      .where(
        and(
          eq(codeRefs.relation, 'imports'),
          isNotNull(codeRefs.targetFile),
          whole
            ? undefined
            : or(
                inArray(codeRefs.file, touched),
                inArray(codeRefs.targetFile, touched)
              )
        )
      )
      .orderBy(codeRefs.file, codeRefs.targetFile)
      .limit(MAX_GRAPH_IMPORTS + 1)
      .all();
    truncated ||= imports.length > MAX_GRAPH_IMPORTS;
    let neighbours = 0;
    for (const {from, to} of imports.slice(0, MAX_GRAPH_IMPORTS)) {
      if (to === null || to === from) continue;
      const missing = [from, to].filter(file => !nodes.has(file));
      if (whole && missing.length > 0) continue;
      if (neighbours + missing.length > MAX_GRAPH_NEIGHBOURS) {
        truncated = true;
        continue;
      }
      for (const file of missing) {
        nodes.set(file, fileNode(file, 0));
        neighbours += 1;
      }
      links.push({from, to});
    }
  }
  return {nodes: [...nodes.values()], links, steps, whole, truncated};
}
