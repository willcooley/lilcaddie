/**
 * Memory: what the repository has learned, held outside any harness.
 *
 * A memory is scoped (`repo`, `loop:<name>`, `path:<glob>`) and typed. Writing
 * with a `key` supersedes the active memory that has the same scope and key,
 * so a fact can be corrected without deleting history: the superseded row
 * stays, and the ledger keeps every version.
 */
import {and, desc, eq, inArray, isNull, like, sql, type SQL} from 'drizzle-orm';
import {z} from 'zod';

import {
  LooprigError,
  globToRegExp,
  newId,
  pageLimit,
  toPosix,
  type MemoryId,
  type RunId,
} from '@looprig/shared';

import {appendEvent} from '../store/ledger.js';
import {memories, type MemoryRow} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

export const MEMORY_KINDS = [
  'fact',
  'correction',
  'decision',
  'learning',
  'preference',
  'warning',
] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

/** A memory is one actionable statement, not a document. */
const MAX_MEMORY_CHARS = 2_000;
const MAX_TAGS = 16;
const MAX_RECALL = 100;
/** Path-scoped memories examined by one path recall; bounds the glob matching. */
const MAX_PATH_SCOPED = 1_000;
const PATH_SCOPE_PREFIX = 'path:';
/** Words taken from a recall query; bounds the full-text expression. */
const MAX_QUERY_TERMS = 24;

const scopeSchema = z
  .string()
  .regex(
    /^(repo|loop:[a-z][a-z0-9-]*|path:.+)$/,
    'must be "repo", "loop:<name>" or "path:<glob>"'
  );

/** Input for writing a memory. Parsed, because agents supply it. */
export const memoryInputSchema = z.strictObject({
  content: z
    .string()
    .trim()
    .min(1, 'write one sentence a future session can act on')
    .max(MAX_MEMORY_CHARS),
  kind: z.enum(MEMORY_KINDS).default('fact'),
  scope: scopeSchema.default('repo'),
  /** Stable name for this fact, so a later write can supersede it. */
  key: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/, 'must be lowercase-dashed, e.g. "test-command"')
    .optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(MAX_TAGS).default([]),
});
export type MemoryInput = z.input<typeof memoryInputSchema>;
export type ParsedMemoryInput = z.output<typeof memoryInputSchema>;

/** Tags are stored as JSON in our own column; parsed back, never cast. */
const tagsSchema = z.array(z.string());

export interface Memory {
  readonly id: MemoryId;
  readonly scope: string;
  readonly kind: string;
  readonly key: string | null;
  readonly content: string;
  readonly tags: readonly string[];
  readonly sourceRun: RunId | null;
  readonly createdAt: string;
}

export interface RecallOptions {
  /** Free text. Matching memories are ranked by relevance. */
  readonly query?: string | undefined;
  /** Restrict to these scopes. Omitted means every scope. */
  readonly scopes?: readonly string[] | undefined;
  readonly kind?: MemoryKind | undefined;
  readonly limit?: number | undefined;
}

function toMemory(row: MemoryRow): Memory {
  const tags = tagsSchema.safeParse(JSON.parse(row.tags) as unknown);
  return {
    id: row.id,
    scope: row.scope,
    kind: row.kind,
    key: row.key,
    content: row.content,
    tags: tags.success ? tags.data : [],
    sourceRun: row.sourceRun,
    createdAt: row.createdAt,
  };
}

/**
 * Writes a memory: ledger event, row and full-text entry in the caller's
 * transaction. With a key, the active memory of the same scope and key is
 * marked superseded.
 */
export function writeMemory(
  tx: Tx,
  input: ParsedMemoryInput,
  context: {readonly actor: string; readonly sourceRun: RunId | null}
): {id: MemoryId; supersedes: MemoryId | null} {
  const id = newId('memory');
  const tags = [...new Set(input.tags)].sort();
  const key = input.key ?? null;
  const previous =
    key === null
      ? undefined
      : tx
          .select({id: memories.id})
          .from(memories)
          .where(
            and(
              eq(memories.scope, input.scope),
              eq(memories.key, key),
              isNull(memories.supersededBy)
            )
          )
          .get();
  const supersedes = previous?.id ?? null;
  const event = appendEvent(tx, {
    runId: context.sourceRun,
    kind: 'memory.written',
    actor: context.actor,
    payload: {
      id,
      scope: input.scope,
      kind: input.kind,
      key,
      content: input.content,
      tags,
      supersedes,
    },
  });
  tx.insert(memories)
    .values({
      id,
      scope: input.scope,
      kind: input.kind,
      key,
      content: input.content,
      tags: JSON.stringify(tags),
      sourceRun: context.sourceRun,
      eventSeq: event.seq,
      createdAt: event.createdAt,
    })
    .run();
  // The full-text table is created by a custom migration, so it has no
  // Drizzle model. Values are bound parameters, never interpolated.
  tx.run(
    sql`INSERT INTO memories_fts (memory_id, key, content, tags)
        VALUES (${id}, ${key ?? ''}, ${input.content}, ${tags.join(' ')})`
  );
  if (supersedes !== null) {
    tx.update(memories)
      .set({supersededBy: id})
      .where(eq(memories.id, supersedes))
      .run();
  }
  return {id, supersedes};
}

/**
 * Turns free text into a full-text expression: its words, each quoted, joined
 * with OR. Quoting makes every word a literal term, so query syntax in the
 * text (`*`, `:`, `NEAR`, parentheses) has no effect.
 */
function matchExpression(query: string): string | null {
  const words = query.toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) ?? [];
  const terms = [...new Set(words)].slice(0, MAX_QUERY_TERMS);
  return terms.length === 0 ? null : terms.map(t => `"${t}"`).join(' OR ');
}

/**
 * Recalls active (not superseded) memories. With a query that contains
 * words, results are ranked by BM25 relevance; otherwise newest first.
 */
export function recallMemories(
  conn: Conn,
  options: RecallOptions = {}
): Memory[] {
  const limit = pageLimit(options.limit, 10, MAX_RECALL);
  const filters: SQL[] = [isNull(memories.supersededBy)];
  if (options.scopes !== undefined) {
    // An empty list means "no scope is acceptable", not "any scope".
    if (options.scopes.length === 0) return [];
    for (const scope of options.scopes) {
      // A scope no memory can have would otherwise read as "nothing learned".
      if (!scopeSchema.safeParse(scope).success) {
        throw new LooprigError(`"${scope}" is not a memory scope.`, {
          code: 'E_INVALID_INPUT',
          hint: 'Use "repo", "loop:<name>" or "path:<glob>", or leave the scope out to search every scope.',
        });
      }
    }
    filters.push(inArray(memories.scope, [...options.scopes]));
  }
  if (options.kind !== undefined) filters.push(eq(memories.kind, options.kind));

  const match = matchExpression(options.query ?? '');
  if (match === null) {
    return conn
      .select()
      .from(memories)
      .where(and(...filters))
      .orderBy(desc(memories.eventSeq))
      .limit(limit)
      .all()
      .map(toMemory);
  }
  const ranked = conn.all<{memory_id: string}>(
    sql`SELECT memory_id FROM memories_fts
        WHERE memories_fts MATCH ${match}
        ORDER BY bm25(memories_fts)`
  );
  if (ranked.length === 0) return [];
  const rank = new Map(ranked.map((row, index) => [row.memory_id, index]));
  const rows = conn
    .select()
    .from(memories)
    .where(
      and(
        ...filters,
        inArray(
          memories.id,
          ranked.map(row => row.memory_id as MemoryId)
        )
      )
    )
    .all();
  // Each id has its own rank, so there are no ties to break.
  return rows
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
    .slice(0, limit)
    .map(toMemory);
}

/**
 * Whether a `path:` scope covers `file`: its glob matches the file, or names
 * a directory the file is under (`path:src/store` covers `src/store/a.ts`).
 */
function scopeCovers(glob: string, file: string): boolean {
  const pattern = toPosix(glob).replace(/^\.\//, '').replace(/\/+$/, '');
  return file.startsWith(`${pattern}/`) || globToRegExp(pattern).test(file);
}

/** Whether any active memory is attached to a path. One indexed lookup. */
export function hasPathMemories(conn: Conn): boolean {
  return (
    conn
      .select({id: memories.id})
      .from(memories)
      .where(
        and(
          isNull(memories.supersededBy),
          like(memories.scope, `${PATH_SCOPE_PREFIX}%`)
        )
      )
      .limit(1)
      .get() !== undefined
  );
}

/**
 * Recalls active memories attached to any of `files` by a `path:<glob>`
 * scope, newest first. `files` are posix paths relative to the project root.
 */
export function recallForPaths(
  conn: Conn,
  files: readonly string[],
  limit?: number
): Memory[] {
  const bounded = pageLimit(limit, 10, MAX_RECALL);
  const wanted = files.map(file => toPosix(file).replace(/^\.\//, ''));
  if (wanted.length === 0) return [];
  return conn
    .select()
    .from(memories)
    .where(
      and(
        isNull(memories.supersededBy),
        like(memories.scope, `${PATH_SCOPE_PREFIX}%`)
      )
    )
    .orderBy(desc(memories.eventSeq))
    .limit(MAX_PATH_SCOPED)
    .all()
    .filter(row => {
      const glob = row.scope.slice(PATH_SCOPE_PREFIX.length);
      return wanted.some(file => scopeCovers(glob, file));
    })
    .slice(0, bounded)
    .map(toMemory);
}
