import type {
  DecisionId,
  MemoryId,
  RunId,
  SignoffId,
  WaiverId,
  WorkId,
} from '@lilcaddie/shared';
import {sql} from 'drizzle-orm';
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const RUN_STATUSES = [
  'active',
  'paused',
  'escalated',
  'completed',
  'failed',
  'aborted',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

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

export const DECISION_SOURCES = [
  'policy',
  'agent',
  'learning',
  'retirement',
  'map',
] as const;

export const REVERSIBILITY = ['two-way', 'one-way'] as const;
export type Reversibility = (typeof REVERSIBILITY)[number];

export const EVIDENCE_SOURCES = ['reported', 'observed'] as const;
export type EvidenceSource = (typeof EVIDENCE_SOURCES)[number];

/**
 * How a piece of evidence was made, as whoever recorded it states: by a
 * session that did not write the work, or by the one that did. lilcaddie does
 * not observe which; it keeps the word and marks `author` with a caveat.
 */
export const EVIDENCE_METHODS = ['separate', 'author'] as const;
export type EvidenceMethod = (typeof EVIDENCE_METHODS)[number];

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
    pins: text('pins'),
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
    evaluated: integer('evaluated', {mode: 'boolean'}).notNull().default(true),
    enforced: integer('enforced', {mode: 'boolean'}).notNull().default(true),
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
    source: text('source', {enum: EVIDENCE_SOURCES})
      .notNull()
      .default('reported'),
    command: text('command'),
    exitCode: integer('exit_code'),
    fingerprint: text('fingerprint'),
    weak: text('weak'),
    method: text('method', {enum: EVIDENCE_METHODS}),
    /** How many entries the checks' residue had when it answered this record. */
    residueShown: integer('residue_shown'),
    /** Whether the residue had already answered a record in this visit to the phase. */
    afterResidue: integer('after_residue', {mode: 'boolean'}),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('evidence_run').on(t.runId, t.kind)]
);

export const breakGlass = sqliteTable(
  'break_glass',
  {
    id: integer('id').primaryKey(),
    runId: text('run_id').notNull().$type<RunId>(),
    reason: text('reason').notNull(),
    by: text('by').notNull(),
    paths: text('paths').notNull(),
    expiresAt: text('expires_at').notNull(),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('break_glass_run').on(t.runId, t.id)]
);

export const outputs = sqliteTable(
  'outputs',
  {
    id: integer('id').primaryKey(),
    runId: text('run_id').notNull().$type<RunId>(),
    loop: text('loop').notNull(),
    phase: text('phase').notNull(),
    key: text('key').notNull(),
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
    tags: text('tags').notNull(),
    sourceRun: text('source_run').$type<RunId>(),
    files: text('files'),
    supersededBy: text('superseded_by').$type<MemoryId>(),
    retiredAt: text('retired_at'),
    retiredReason: text('retired_reason'),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('memories_scope').on(t.scope, t.key)]
);

export const WORK_STATUSES = [
  'proposed',
  'open',
  'claimed',
  'done',
  'dropped',
] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

export const WORK_SOURCES = ['local', 'github'] as const;
export type WorkSource = (typeof WORK_SOURCES)[number];

export const workItems = sqliteTable(
  'work_items',
  {
    id: text('id').primaryKey().$type<WorkId>(),
    goal: text('goal').notNull(),
    loop: text('loop'),
    dependsOn: text('depends_on').notNull(),
    status: text('status', {enum: WORK_STATUSES}).notNull(),
    addedBy: text('added_by').notNull(),
    claimedBy: text('claimed_by'),
    /** The agent that holds the claim, by name; null where a person or the driver claimed it. */
    claimedAgent: text('claimed_agent'),
    /** When the holder first claimed it: a claim kept by claiming again keeps this. */
    claimedAt: text('claimed_at'),
    claimExpires: text('claim_expires'),
    runId: text('run_id').$type<RunId>(),
    note: text('note'),
    /** Where the piece came from; every piece filed on this machine is local. */
    source: text('source', {enum: WORK_SOURCES}).notNull().default('local'),
    /** The issue a linked piece names, as owner/name#number; null for a local piece. */
    external: text('external'),
    /** The SHA-256 of the issue's title and body as taken in; null for a local piece. */
    seenHash: text('seen_hash'),
    version: integer('version').notNull().default(0),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  t => [
    index('work_items_status').on(t.status, t.createdAt),
    uniqueIndex('work_items_external').on(t.external),
  ]
);

export const checkoutClaims = sqliteTable('checkout_claims', {
  id: text('id').primaryKey(),
  session: text('session').notNull(),
  harness: text('harness').notNull(),
  claimedAt: text('claimed_at').notNull(),
  renewedAt: text('renewed_at').notNull(),
  eventSeq: integer('event_seq').notNull(),
});

export const fileReservations = sqliteTable(
  'file_reservations',
  {
    id: integer('id').primaryKey(),
    glob: text('glob').notNull(),
    agent: text('agent').notNull(),
    note: text('note'),
    reservedAt: text('reserved_at').notNull(),
    expires: text('expires').notNull(),
    eventSeq: integer('event_seq').notNull(),
  },
  t => [index('file_reservations_agent').on(t.agent, t.id)]
);

export const wouldBeRefusals = sqliteTable(
  'would_be_refusals',
  {
    id: integer('id').primaryKey(),
    reason: text('reason').notNull(),
    cut: integer('cut', {mode: 'boolean'}).notNull(),
    tool: text('tool'),
    session: text('session'),
    harness: text('harness').notNull(),
    runId: text('run_id').$type<RunId>(),
    phase: text('phase'),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('would_be_refusals_created').on(t.createdAt, t.id)]
);

/** What a waiver may cover, narrowest first. */
export const WAIVER_SCOPES = ['finding', 'file', 'path', 'everywhere'] as const;
export type WaiverScope = (typeof WAIVER_SCOPES)[number];

/** What a waiver is now: waiting for a person, counted, turned down, or taken back. */
export const WAIVER_STATES = [
  'awaiting',
  'in-force',
  'refused',
  'revoked',
] as const;
export type WaiverState = (typeof WAIVER_STATES)[number];

/** Findings of a gate that someone decided may stand, each with the reason and who decided. */
export const waivers = sqliteTable(
  'waivers',
  {
    id: text('id').primaryKey().$type<WaiverId>(),
    gate: text('gate').notNull(),
    scope: text('scope', {enum: WAIVER_SCOPES}).notNull(),
    rule: text('rule'),
    file: text('file'),
    text: text('line_text'),
    path: text('path'),
    reason: text('reason').notNull(),
    by: text('by').notNull(),
    agent: integer('agent', {mode: 'boolean'}).notNull(),
    runId: text('run_id').$type<RunId>(),
    state: text('state', {enum: WAIVER_STATES}).notNull(),
    settledBy: text('settled_by'),
    settledAt: text('settled_at'),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('waivers_state').on(t.state, t.runId)]
);

/** What the rule packs keep a copy of, by hash: the library a run was resolved with, a profile, binding or pack a person approved. */
export const STANDARD_DOCUMENT_KINDS = [
  'library',
  'binding',
  'pack',
  'profile',
] as const;
export type StandardDocumentKind = (typeof STANDARD_DOCUMENT_KINDS)[number];

/**
 * Copies of the documents the rule packs judge by, one row per distinct content, never changed once written: a run
 * records a hash, and reads what it was judged by back from here.
 */
export const standardDocuments = sqliteTable('standard_documents', {
  hash: text('hash').primaryKey(),
  kind: text('kind', {enum: STANDARD_DOCUMENT_KINDS}).notNull(),
  name: text('name').notNull(),
  body: text('body').notNull(),
  eventSeq: integer('event_seq').notNull(),
  createdAt: text('created_at').notNull(),
});

/** What a person signs about the rule packs. */
export const SIGNOFF_KINDS = [
  'approve',
  'not-applicable',
  'drop',
  'lower-level',
] as const;
export type SignoffKind = (typeof SIGNOFF_KINDS)[number];

export const SIGNOFF_STATES = ['in-force', 'revoked'] as const;
export type SignoffState = (typeof SIGNOFF_STATES)[number];

/** A person's decision about the rule packs, with the reason; only ever recorded from their own terminal. */
export const standardSignoffs = sqliteTable(
  'standard_signoffs',
  {
    id: text('id').primaryKey().$type<SignoffId>(),
    kind: text('kind', {enum: SIGNOFF_KINDS}).notNull(),
    subject: text('subject').notNull(),
    hash: text('hash'),
    runId: text('run_id').$type<RunId>(),
    reason: text('reason').notNull(),
    by: text('by').notNull(),
    state: text('state', {enum: SIGNOFF_STATES}).notNull(),
    revokedBy: text('revoked_by'),
    revokedAt: text('revoked_at'),
    eventSeq: integer('event_seq').notNull(),
    createdAt: text('created_at').notNull(),
  },
  t => [index('standard_signoffs_kind').on(t.kind, t.state)]
);

/** The harness sessions that have worked on a run: a session's stop judges only a run it is one of. */
export const runSessions = sqliteTable(
  'run_sessions',
  {
    id: integer('id').primaryKey(),
    runId: text('run_id').$type<RunId>().notNull(),
    session: text('session').notNull(),
    harness: text('harness').notNull(),
    eventSeq: integer('event_seq').notNull(),
    joinedAt: text('joined_at').notNull(),
  },
  t => [uniqueIndex('run_sessions_run_session').on(t.runId, t.session)]
);

/** The id of the one row `clubhouse_link` may hold. */
export const CLUBHOUSE_LINK_ID = 1;

/** The server this checkout is linked to. Linking again replaces the row. */
export const clubhouseLink = sqliteTable(
  'clubhouse_link',
  {
    id: integer('id').primaryKey(),
    server: text('server').notNull(),
    /** The id the server gave this checkout. */
    checkout: text('checkout').notNull(),
    eventSeq: integer('event_seq').notNull(),
    linkedAt: text('linked_at').notNull(),
  },
  t => [
    check(
      'clubhouse_link_one_row',
      sql`${t.id} = ${sql.raw(String(CLUBHOUSE_LINK_ID))}`
    ),
  ]
);

/** How much of a run a record carries. A repository may also choose to send none. */
export const RECORD_LEVELS = ['results', 'full'] as const;

export const DELIVERY_STATES = ['waiting', 'sent', 'refused'] as const;
export type DeliveryState = (typeof DELIVERY_STATES)[number];

/**
 * Records queued for the server. A run may have several, waiting ones included: its record can be asked for
 * while it goes on, and is queued again when it ends.
 */
export const recordDeliveries = sqliteTable(
  'record_deliveries',
  {
    id: integer('id').primaryKey(),
    runId: text('run_id').notNull().$type<RunId>(),
    level: text('level', {enum: RECORD_LEVELS}).notNull(),
    state: text('state', {enum: DELIVERY_STATES}).notNull().default('waiting'),
    attempts: integer('attempts').notNull().default(0),
    /** The record's size at the last attempt; null until it is built. */
    bytes: integer('bytes'),
    /** The mark the server gave, or why the record was refused or still waits; null where nothing was said. */
    answer: text('answer'),
    /** The one sender that holds the row, by a token of its own, until `claimExpires`. */
    claimedBy: text('claimed_by'),
    claimExpires: text('claim_expires'),
    eventSeq: integer('event_seq').notNull(),
    queuedAt: text('queued_at').notNull(),
    attemptedAt: text('attempted_at'),
    /** How many of the run's documents the server holds with this sending; null where that is not known, or none were to be sent. */
    documents: integer('documents'),
    /** Why the server refused the run's documents, which it does apart from the record. */
    documentsAnswer: text('documents_answer'),
    /** Which set of documents was sent, to which server; null where none was. */
    documentsDigest: text('documents_digest'),
  },
  t => [
    index('record_deliveries_next').on(t.state, t.attempts, t.queuedAt, t.id),
    index('record_deliveries_run').on(t.runId),
  ]
);

export const ACTIVITY_SOURCES = ['mcp', 'cli', 'harness'] as const;
export type ActivitySource = (typeof ACTIVITY_SOURCES)[number];

export const activity = sqliteTable(
  'activity',
  {
    id: integer('id').primaryKey(),
    source: text('source', {enum: ACTIVITY_SOURCES}).notNull(),
    name: text('name').notNull(),
    runId: text('run_id').$type<RunId>(),
    ok: integer('ok', {mode: 'boolean'}).notNull(),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    durationMs: integer('duration_ms').notNull(),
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
  'python',
  'go',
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

export const indexedFiles = sqliteTable('indexed_files', {
  path: text('path').primaryKey(),
  sha256: text('sha256').notNull(),
  size: integer('size').notNull(),
  mtimeMs: real('mtime_ms').notNull(),
  language: text('language', {enum: CODE_LANGUAGES}).notNull(),
  extractor: integer('extractor').notNull(),
  parsed: integer('parsed', {mode: 'boolean'}).notNull(),
  eventSeq: integer('event_seq').notNull(),
  indexedAt: text('indexed_at').notNull(),
});

export const codeSymbols = sqliteTable(
  'code_symbols',
  {
    id: integer('id').primaryKey(),
    file: text('file').notNull(),
    name: text('name').notNull(),
    kind: text('kind', {enum: SYMBOL_KINDS}).notNull(),
    container: text('container'),
    startLine: integer('start_line').notNull(),
    endLine: integer('end_line').notNull(),
  },
  t => [
    index('code_symbols_file').on(t.file, t.startLine),
    index('code_symbols_name').on(t.name),
  ]
);

export const codeRefs = sqliteTable(
  'code_refs',
  {
    id: integer('id').primaryKey(),
    file: text('file').notNull(),
    fromSymbol: text('from_symbol'),
    relation: text('relation', {enum: CODE_RELATIONS}).notNull(),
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

export const appProfile = sqliteTable('app_profile', {
  id: integer('id').primaryKey(),
  stamp: text('stamp').notNull(),
  profile: text('profile').notNull(),
  shape: text('shape').notNull(),
  shapeChangedAt: text('shape_changed_at').notNull(),
  eventSeq: integer('event_seq').notNull(),
  builtAt: text('built_at').notNull(),
});

export type EventRow = typeof events.$inferSelect;
export type CursorRow = typeof cursors.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type DecisionRow = typeof decisions.$inferSelect;
export type MemoryRow = typeof memories.$inferSelect;
export type WorkItemRow = typeof workItems.$inferSelect;
export type CheckoutClaimRow = typeof checkoutClaims.$inferSelect;
export type FileReservationRow = typeof fileReservations.$inferSelect;
export type WouldBeRefusalRow = typeof wouldBeRefusals.$inferSelect;
export type WaiverRow = typeof waivers.$inferSelect;
export type RunSessionRow = typeof runSessions.$inferSelect;
export type ClubhouseLinkRow = typeof clubhouseLink.$inferSelect;
export type RecordDeliveryRow = typeof recordDeliveries.$inferSelect;
export type EvidenceRow = typeof evidence.$inferSelect;
export type BreakGlassRow = typeof breakGlass.$inferSelect;
export type ArtifactRow = typeof artifacts.$inferSelect;
export type ActivityRow = typeof activity.$inferSelect;
export type IndexedFileRow = typeof indexedFiles.$inferSelect;
export type CodeSymbolRow = typeof codeSymbols.$inferSelect;
export type CodeRefRow = typeof codeRefs.$inferSelect;
