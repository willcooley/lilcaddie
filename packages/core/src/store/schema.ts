/**
 * The state store schema — the single source of truth for every row type.
 *
 * `events` is the ledger: append-only (enforced by triggers in a custom
 * migration) and hash-chained. Every other table is a projection of it, kept
 * in the same transaction as the event that changed it.
 *
 * Change this file, then run `pnpm --filter @looprig/core db:generate`.
 */
import type {DecisionId, MemoryId, RunId} from '@looprig/shared';
import {index, integer, real, sqliteTable, text} from 'drizzle-orm/sqlite-core';

export const RUN_STATUSES = [
  'active',
  'paused',
  'escalated',
  'completed',
  'failed',
  'aborted',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** Runs that still own the cursor. */
export const LIVE_STATUSES: readonly RunStatus[] = [
  'active',
  'paused',
  'escalated',
];

export const CURSOR_STATUSES = ['idle', 'running', 'done', 'halted'] as const;

export const DECISION_STATUSES = [
  'applied',
  'pending-approval',
  'approved',
  'rejected',
] as const;

export const DECISION_SOURCES = ['policy', 'agent'] as const;

export const REVERSIBILITY = ['two-way', 'one-way'] as const;
export type Reversibility = (typeof REVERSIBILITY)[number];

export const events = sqliteTable(
  'events',
  {
    seq: integer('seq').primaryKey(),
    runId: text('run_id').$type<RunId>(),
    kind: text('kind').notNull(),
    actor: text('actor').notNull(),
    payload: text('payload').notNull(),
    createdAt: text('created_at').notNull(),
    prevHash: text('prev_hash').notNull(),
    hash: text('hash').notNull().unique(),
    idemKey: text('idem_key').unique(),
  },
  t => [
    index('events_run').on(t.runId, t.seq),
    index('events_kind').on(t.kind, t.seq),
  ]
);

export const cursors = sqliteTable('cursors', {
  id: text('id').primaryKey(),
  epoch: integer('epoch').notNull().default(1),
  status: text('status', {enum: CURSOR_STATUSES}).notNull(),
  loop: text('loop'),
  runId: text('run_id').$type<RunId>(),
  phase: text('phase'),
  route: text('route'),
  goal: text('goal'),
  hops: integer('hops').notNull().default(0),
  version: integer('version').notNull().default(0),
  reason: text('reason'),
  updatedAt: text('updated_at').notNull(),
});

export const runs = sqliteTable(
  'runs',
  {
    id: text('id').primaryKey().$type<RunId>(),
    loop: text('loop').notNull(),
    loopVersion: text('loop_version').notNull(),
    loopHash: text('loop_hash').notNull(),
    goal: text('goal'),
    status: text('status', {enum: RUN_STATUSES}).notNull(),
    phaseIndex: integer('phase_index').notNull().default(0),
    phase: text('phase').notNull(),
    attempt: integer('attempt').notNull().default(0),
    iteration: integer('iteration').notNull().default(0),
    harness: text('harness'),
    cursorId: text('cursor_id').notNull(),
    cursorEpoch: integer('cursor_epoch').notNull(),
    leaseOwner: text('lease_owner'),
    leaseExpires: text('lease_expires'),
    reason: text('reason'),
    startedAt: text('started_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    endedAt: text('ended_at'),
  },
  t => [
    index('runs_status').on(t.status, t.startedAt),
    index('runs_cursor').on(t.cursorId, t.cursorEpoch, t.startedAt),
  ]
);

export const gateResults = sqliteTable(
  'gate_results',
  {
    id: integer('id').primaryKey(),
    runId: text('run_id').notNull().$type<RunId>(),
    phase: text('phase').notNull(),
    attempt: integer('attempt').notNull(),
    gate: text('gate').notNull(),
    pass: integer('pass', {mode: 'boolean'}).notNull(),
    message: text('message').notNull(),
    evidence: text('evidence').notNull(),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('gate_results_run').on(t.runId, t.phase, t.eventSeq)]
);

export const decisions = sqliteTable(
  'decisions',
  {
    id: text('id').primaryKey().$type<DecisionId>(),
    runId: text('run_id').$type<RunId>(),
    phase: text('phase'),
    source: text('source', {enum: DECISION_SOURCES}).notNull(),
    question: text('question').notNull(),
    chosen: text('chosen').notNull(),
    options: text('options').notNull(),
    rationale: text('rationale').notNull(),
    reversibility: text('reversibility', {enum: REVERSIBILITY}).notNull(),
    confidence: real('confidence').notNull(),
    status: text('status', {enum: DECISION_STATUSES}).notNull(),
    rule: text('rule').notNull(),
    note: text('note'),
    resolvedBy: text('resolved_by'),
    resolvedAt: text('resolved_at'),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('decisions_run').on(t.runId, t.status)]
);

export const approvals = sqliteTable('approvals', {
  id: integer('id').primaryKey(),
  runId: text('run_id').notNull().$type<RunId>(),
  phase: text('phase').notNull(),
  target: text('target'),
  note: text('note'),
  by: text('by').notNull(),
  eventSeq: integer('event_seq').notNull(),
  createdAt: text('created_at').notNull(),
});

export const evidence = sqliteTable(
  'evidence',
  {
    id: integer('id').primaryKey(),
    runId: text('run_id').notNull().$type<RunId>(),
    phase: text('phase').notNull(),
    kind: text('kind').notNull(),
    summary: text('summary').notNull(),
    data: text('data'),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('evidence_run').on(t.runId, t.kind)]
);

export const outputs = sqliteTable(
  'outputs',
  {
    id: integer('id').primaryKey(),
    runId: text('run_id').notNull().$type<RunId>(),
    loop: text('loop').notNull(),
    phase: text('phase').notNull(),
    key: text('key').notNull(),
    /** Canonical JSON of the value. */
    value: text('value').notNull(),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('outputs_run').on(t.runId, t.key, t.id)]
);

export const memories = sqliteTable(
  'memories',
  {
    id: text('id').primaryKey().$type<MemoryId>(),
    scope: text('scope').notNull(),
    kind: text('kind').notNull(),
    key: text('key'),
    content: text('content').notNull(),
    /** JSON array of strings, sorted. */
    tags: text('tags').notNull(),
    sourceRun: text('source_run').$type<RunId>(),
    supersededBy: text('superseded_by').$type<MemoryId>(),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('memories_scope').on(t.scope, t.key)]
);

/** Where a recorded call came from. */
export const ACTIVITY_SOURCES = ['mcp', 'cli', 'harness'] as const;
export type ActivitySource = (typeof ACTIVITY_SOURCES)[number];

/**
 * Every tool call and command, whether or not it changed anything: what was
 * asked, by whom, whether it worked, and the error if it did not.
 */
export const activity = sqliteTable(
  'activity',
  {
    id: integer('id').primaryKey(),
    source: text('source', {enum: ACTIVITY_SOURCES}).notNull(),
    /** The tool or command name, e.g. `loop_advance` or `approve`. */
    name: text('name').notNull(),
    /** The run that was live when the call was made, if any. */
    runId: text('run_id').$type<RunId>(),
    ok: integer('ok', {mode: 'boolean'}).notNull(),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    durationMs: integer('duration_ms').notNull(),
    /** The arguments as canonical JSON, bounded; may be cut short. */
    args: text('args').notNull(),
    actor: text('actor').notNull(),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [
    index('activity_ok').on(t.ok, t.id),
    index('activity_name').on(t.name, t.id),
    index('activity_run').on(t.runId, t.id),
  ]
);

export const artifacts = sqliteTable(
  'artifacts',
  {
    id: integer('id').primaryKey(),
    runId: text('run_id').$type<RunId>(),
    name: text('name').notNull(),
    path: text('path').notNull(),
    sha256: text('sha256').notNull(),
    templateSha256: text('template_sha256').notNull(),
    dataSha256: text('data_sha256').notNull(),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('artifacts_run').on(t.runId, t.name, t.id)]
);

/** Languages the code map can extract symbols from. */
export const CODE_LANGUAGES = [
  'typescript',
  'tsx',
  'javascript',
  'java',
  'kotlin',
  'csharp',
  'rust',
  'zig',
  'html',
] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export const SYMBOL_KINDS = [
  'class',
  'interface',
  'enum',
  'struct',
  'trait',
  'type',
  'function',
  'method',
  'variable',
  'namespace',
  'module',
  'element',
] as const;
export type SymbolKind = (typeof SYMBOL_KINDS)[number];

export const CODE_RELATIONS = ['imports', 'inherits', 'calls'] as const;
export type CodeRelation = (typeof CODE_RELATIONS)[number];

/**
 * The code map: a cache of the working tree, rebuilt from the files
 * themselves. Unlike the tables above it is not a projection of the ledger;
 * the ledger records only that a refresh happened (`index.refreshed`).
 *
 * One row per source file in a supported language. `size` and `mtimeMs` let
 * a refresh skip a file without reading it; `sha256` lets it skip parsing one
 * whose bytes did not change.
 */
export const indexedFiles = sqliteTable('indexed_files', {
  /** Posix path relative to the project root. */
  path: text('path').primaryKey(),
  sha256: text('sha256').notNull(),
  size: integer('size').notNull(),
  mtimeMs: real('mtime_ms').notNull(),
  language: text('language', {enum: CODE_LANGUAGES}).notNull(),
  /** The extractor that produced this file's rows; a newer one re-parses. */
  extractor: integer('extractor').notNull(),
  /** False when the file was recorded but not parsed (too large, no grammar). */
  parsed: integer('parsed', {mode: 'boolean'}).notNull(),
  eventSeq: integer('event_seq').notNull(),
  indexedAt: text('indexed_at').notNull(),
});

/** A definition found in a file: a class, a function, an element id. */
export const codeSymbols = sqliteTable(
  'code_symbols',
  {
    id: integer('id').primaryKey(),
    file: text('file').notNull(),
    name: text('name').notNull(),
    kind: text('kind', {enum: SYMBOL_KINDS}).notNull(),
    /** The enclosing symbol's name, e.g. a method's class. */
    container: text('container'),
    startLine: integer('start_line').notNull(),
    endLine: integer('end_line').notNull(),
  },
  t => [
    index('code_symbols_file').on(t.file, t.startLine),
    index('code_symbols_name').on(t.name),
  ]
);

/**
 * A reference from a file to something by name: an import, a supertype, a
 * call. `targetFile` is set only where the target was resolved to an indexed
 * file (imports); every other link is by name and is therefore a guess.
 */
export const codeRefs = sqliteTable(
  'code_refs',
  {
    id: integer('id').primaryKey(),
    file: text('file').notNull(),
    /** The symbol the reference sits inside, if any. */
    fromSymbol: text('from_symbol'),
    relation: text('relation', {enum: CODE_RELATIONS}).notNull(),
    /** The name or module specifier as written. */
    target: text('target').notNull(),
    targetFile: text('target_file'),
    line: integer('line').notNull(),
  },
  t => [
    index('code_refs_file').on(t.file, t.line),
    index('code_refs_target').on(t.target),
    index('code_refs_target_file').on(t.targetFile),
  ]
);

// Row types are derived here, once, and only for the tables some other
// module names a row of. Derive another when it is first needed.
export type EventRow = typeof events.$inferSelect;
export type CursorRow = typeof cursors.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type DecisionRow = typeof decisions.$inferSelect;
export type MemoryRow = typeof memories.$inferSelect;
export type ArtifactRow = typeof artifacts.$inferSelect;
export type ActivityRow = typeof activity.$inferSelect;
export type IndexedFileRow = typeof indexedFiles.$inferSelect;
export type CodeSymbolRow = typeof codeSymbols.$inferSelect;
export type CodeRefRow = typeof codeRefs.$inferSelect;
