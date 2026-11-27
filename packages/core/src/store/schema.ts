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
export const TERMINAL_STATUSES: readonly RunStatus[] = [
  'completed',
  'failed',
  'aborted',
];

export const CURSOR_STATUSES = ['idle', 'running', 'done', 'halted'] as const;
export type CursorStatus = (typeof CURSOR_STATUSES)[number];

export const DECISION_STATUSES = [
  'applied',
  'pending-approval',
  'approved',
  'rejected',
] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

export const DECISION_SOURCES = ['policy', 'agent'] as const;
export type DecisionSource = (typeof DECISION_SOURCES)[number];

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

export type EventRow = typeof events.$inferSelect;
export type CursorRow = typeof cursors.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type GateResultRow = typeof gateResults.$inferSelect;
export type DecisionRow = typeof decisions.$inferSelect;
export type ApprovalRow = typeof approvals.$inferSelect;
export type EvidenceRow = typeof evidence.$inferSelect;
export type OutputRow = typeof outputs.$inferSelect;
export type MemoryRow = typeof memories.$inferSelect;
export type ArtifactRow = typeof artifacts.$inferSelect;
