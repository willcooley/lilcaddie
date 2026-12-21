import * as fs from 'node:fs';
import * as path from 'node:path';
import {and, asc, desc, eq, gt} from 'drizzle-orm';
import {z} from 'zod';

import type {Sending, WaitingRecords} from '../forward/send.js';
import type {Notice} from '../project/notify.js';
import {
  LilCaddieError,
  NAME_PATTERN,
  PROJECT_DIR,
  agentEnvMarker,
  canonicalJson,
  isInside,
  nowIso,
  hashTextFile,
  sha256,
  type RunId,
} from '@lilcaddie/shared';
import {type ArtifactTemplate} from '../artifact/artifact.js';
import {
  MAX_GATE_TIMEOUT_MS,
  type Loop,
  type Phase,
} from '../loop/definition.js';
import {
  type FileHashes,
  type GateRegistry,
  type GateResult,
  type KeyedMemory,
} from '../loop/gates.js';
import {type GateDecision, type Policy} from '../loop/policy.js';
import type {DecisionRuns} from '../memory/decay.js';
import {recallByKeyPrefix} from '../memory/memory.js';
import {COMMIT_NAME} from '../orchestrator/git_copy.js';
import {type WorktreeState} from '../orchestrator/worktree.js';
import type {Approver, Signer} from './signing.js';
import {type Orchestrator, type RouteTrace} from '../orchestrator/routes.js';
import {
  appendEvent,
  latestEventWhere,
  parsePayload,
  queryEvents,
  type EventKind,
  type EventPayload,
  type LedgerEvent,
} from '../store/ledger.js';
import {
  EVIDENCE_METHODS,
  LIVE_STATUSES,
  REVERSIBILITY,
  cursors,
  decisions,
  events,
  gateResults,
  outputs,
  runs,
  type CursorRow,
  type DecisionRow,
  type RunRow,
  type RunStatus,
} from '../store/schema.js';
import {type Conn, type Store, type Tx} from '../store/store.js';
import type {EarlierFindings} from './review_findings.js';
import type {Turn} from './roles.js';

const MAX_GATE_MEMORIES = 50;

export type {Turn};

export interface EngineContext {
  readonly store: Store;
  readonly root: string;
  readonly loops: ReadonlyMap<string, Loop>;
  readonly gates: GateRegistry;
  readonly policy: Policy;
  readonly actor: string;
  readonly orchestrator: Orchestrator | null;
  readonly artifactTemplates: ReadonlyMap<string, ArtifactTemplate>;
  readonly invariants: Invariants;
  readonly signer: () => Signer | null;
  readonly approvers: readonly Approver[];
  readonly gateFiles: () => Readonly<Record<string, string>>;
  readonly untrusted: () => string | null;
  readonly notify: (notice: Notice) => Promise<boolean>;
  /** Why a person has not agreed to the files, or null where they have. Asked before sending, even where `untrusted` is not. */
  readonly trustProblem: () => string | null;
  /** Sends the records that wait for the Clubhouse server. */
  readonly sendRecords: (ctx: EngineContext) => Promise<Sending>;
  readonly maxClaimed: number;
  readonly decisionRuns: DecisionRuns;
}

export function projectDirectory(ctx: EngineContext): string {
  return path.join(ctx.root, PROJECT_DIR);
}

/** The folder this checkout's store is in, where its own key is kept beside it. Refused for a store with no file on disk, which has no such folder. */
export function stateDirectory(ctx: EngineContext): string {
  const {file} = ctx.store;
  if (!fs.existsSync(file)) {
    throw new LilCaddieError(
      'This store is not a file on disk, so there is no folder to keep a checkout’s key in.',
      {
        code: 'E_STORE',
        hint: 'Open the project from its folder, so that its store is the file in its state folder, and run this again. Nothing was written.',
      }
    );
  }
  return path.dirname(file);
}

export function assertTrusted(ctx: EngineContext): void {
  const problem = ctx.untrusted();
  if (problem === null) return;
  throw new LilCaddieError(`Nothing was run. ${problem}`, {
    code: 'E_UNTRUSTED',
    hint: "Running them is a person's decision, made once for each set of definitions: they read what the loops and gates would run and then run `lilcaddie trust` in their own terminal. If you are an agent, say so and end your turn; do not look for another way to run them.",
  });
}

export interface Invariants {
  readonly protect: readonly string[];
}

export const NO_INVARIANTS: Invariants = {protect: []};

export const MAIN_CURSOR = 'main';

export const MAX_SUMMARY_CHARS = 4_000;
export const MAX_EVIDENCE_DATA_CHARS = 64_000;
export const MAX_MESSAGE_CHARS = 8_000;
export const MAX_GATE_EVIDENCE_CHARS = 16_000;
export const MAX_OBSERVED_OUTPUT_LINES = 60;
export const MAX_SNAPSHOT_FILES = 5_000;
export const MAX_DECISION_MEMORY_CHARS = 1_900;

export const RUN_STATUS_EVENT: Readonly<Record<RunStatus, EventKind>> = {
  active: 'run.active',
  paused: 'run.paused',
  escalated: 'run.escalated',
  completed: 'run.completed',
  failed: 'run.failed',
  aborted: 'run.aborted',
};

export const evidenceInputSchema = z.strictObject({
  kind: z
    .string()
    .regex(NAME_PATTERN, 'must be lowercase-dashed, e.g. "reproduction"'),
  summary: z.string().trim().min(1, 'say what you observed'),
  data: z.string().optional(),
  method: z
    .enum(EVIDENCE_METHODS, {
      error: `must be one of: ${EVIDENCE_METHODS.join(', ')}`,
    })
    .optional(),
});
export type EvidenceInput = z.input<typeof evidenceInputSchema>;

export const decisionInputSchema = z.strictObject({
  question: z.string().trim().min(1),
  chosen: z.string().trim().min(1),
  options: z.array(z.string()).default([]),
  rationale: z.string().trim().min(1, 'say why, in a sentence'),
  reversibility: z.enum(REVERSIBILITY),
  confidence: z.number().min(0).max(1),
});
export type DecisionInput = Omit<
  z.input<typeof decisionInputSchema>,
  'options'
> & {readonly options?: readonly string[] | undefined};

const worktreeStateSchema = z.object({
  head: z.string().nullable(),
  dirty: z.record(z.string(), z.string()),
});

export const phaseEntryPayloadSchema = z.object({
  snapshots: z.record(z.string(), z.record(z.string(), z.string())),
  tree: worktreeStateSchema.nullable().optional(),
});

const runStartPayloadSchema = z.object({
  tree: worktreeStateSchema.nullable().optional(),
});

export interface PhaseSnapshot {
  readonly snapshots: Readonly<Record<string, FileHashes>>;
  readonly tree?: WorktreeState | null;
}

export const observeInputSchema = z.strictObject({
  kind: z
    .string()
    .regex(NAME_PATTERN, 'must be lowercase-dashed, e.g. "test-run"'),
  command: z.string().trim().min(1, 'say which command to run'),
  cwd: z.string().min(1).optional(),
  timeoutMs: z.number().int().positive().max(MAX_GATE_TIMEOUT_MS).optional(),
});
export type ObserveInput = z.input<typeof observeInputSchema>;

export const MAX_BREAK_GLASS_MINUTES = 24 * 60;
export const DEFAULT_BREAK_GLASS_MINUTES = 60;

export const breakGlassInputSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .min(20, 'say why, in a sentence: it is what a reviewer will read'),
  paths: z.array(z.string().min(1)).min(1).optional(),
  minutes: z
    .number()
    .int()
    .min(1)
    .max(MAX_BREAK_GLASS_MINUTES)
    .default(DEFAULT_BREAK_GLASS_MINUTES),
  by: z.string().trim().min(1).optional(),
});
export type BreakGlassInput = z.input<typeof breakGlassInputSchema>;

export const pinsSchema = z.object({
  policy: z.string(),
  gates: z.string().nullable(),
  artifacts: z.string().nullable().optional(),
});
export type Pins = z.infer<typeof pinsSchema>;

export interface EngineOptions {
  readonly store: Store;
  readonly root: string;
  readonly loops: ReadonlyMap<string, Loop>;
  readonly gates?: GateRegistry | undefined;
  readonly policy?: Policy | undefined;
  readonly actor?: string | undefined;
  readonly orchestrator?: Orchestrator | undefined;
  readonly artifacts?: ReadonlyMap<string, ArtifactTemplate> | undefined;
  readonly invariants?: Invariants | undefined;
  readonly signer?: (() => Signer | null) | undefined;
  readonly approvers?: readonly Approver[] | undefined;
  readonly gateFiles?: (() => Readonly<Record<string, string>>) | undefined;
  readonly untrusted?: (() => string | null) | undefined;
  readonly notify?: ((notice: Notice) => Promise<boolean>) | undefined;
  readonly trustProblem?: EngineContext['trustProblem'] | undefined;
  readonly sendRecords?: EngineContext['sendRecords'] | undefined;
  readonly maxClaimed?: number | undefined;
  readonly decisionRuns?: DecisionRuns | undefined;
}

export interface ArtifactCheck {
  readonly name: string;
  readonly path: string;
  readonly runId: RunId | null;
  readonly onDisk: 'match' | 'modified' | 'missing';
  readonly reproducible: boolean | null;
  readonly ok: boolean;
}

export interface RouteResult {
  readonly action: 'none' | 'stay' | 'start' | 'done' | 'halt';
  readonly to: string | null;
  readonly route: string | null;
  readonly reason: string;
  readonly traces: readonly RouteTrace[];
  readonly run: RunRow | null;
  readonly cursor: CursorRow;
  readonly dryRun: boolean;
}

export interface RoutedStart {
  readonly routeId: string;
  readonly reason: string;
  readonly fingerprint: string;
  readonly traces: readonly RouteTrace[];
  readonly expectVersion: number;
}

export interface StartRunOptions {
  readonly goal?: string | undefined;
  readonly harness?: string | undefined;
  readonly force?: boolean | undefined;
  readonly cursorId?: string | undefined;
}

export const MAX_CHOICE_CHARS = 2_000;

export interface HumanAction {
  readonly note?: string | undefined;
  readonly by?: string | undefined;
  readonly chosen?: string | undefined;
  /**
   * The ids of the held decisions the person was shown with the run. Given,
   * approving the run refuses if it holds any other: those would be approved
   * unread. Left out, every held decision is approved with the run.
   */
  readonly decisions?: readonly string[] | undefined;
}

export type AdvanceResult =
  | {
      readonly outcome:
        'advanced' | 'completed' | 'retry' | 'goto' | 'escalated' | 'failed';
      readonly run: RunRow;
      readonly from: string;
      readonly decision: GateDecision;
      readonly results: readonly GateResult[];
      /** What went wrong after the outcome was recorded, which did not change it. */
      readonly warnings?: readonly string[] | undefined;
    }
  | {
      readonly outcome: 'not-active';
      readonly run: RunRow;
    }
  | {
      readonly outcome: 'concurrent';
      readonly run: RunRow;
      /** Why nothing was recorded: another process moved the run, or the files changed under the gates. */
      readonly reason: string;
    };

/** A judgment that would have counted a failure, kept from the run: its results are recorded, and nothing moved or was spent. */
export interface HeldAdvance {
  readonly outcome: 'held';
  readonly run: RunRow;
  readonly results: readonly GateResult[];
}

/** What a `checkout.prepared` event says, as written by preparing a checkout and read back by the status. */
export const checkoutPreparedSchema = z.strictObject({
  ready: z.boolean(),
  commands: z.array(
    z.strictObject({
      command: z.string(),
      code: z.number().int(),
      seconds: z.number().int().min(0),
    })
  ),
  copied: z.array(z.string()),
  notCopied: z.array(
    z.strictObject({
      path: z.string(),
      why: z.enum([
        'missing',
        'folder',
        'link',
        'tracked',
        'too-large',
        'failed',
      ]),
    })
  ),
  failed: z
    .strictObject({command: z.string(), code: z.number().int()})
    .nullable(),
  timedOut: z.boolean(),
});
export type CheckoutPrepared = Readonly<z.infer<typeof checkoutPreparedSchema>>;

/** The failed command of a checkout whose preparation did not finish. */
export type NotReady = Readonly<
  NonNullable<CheckoutPrepared['failed']> & Pick<CheckoutPrepared, 'timedOut'>
>;

const commitNameSchema = z.string().regex(COMMIT_NAME);

/** What a `gates.evaluated` event says of the working tree it judged; each is null where git could not say. */
export const judgedTreeSchema = z.object({
  head: commitNameSchema.nullable(),
  dirty: z.boolean().nullable(),
});
export type JudgedTree = Readonly<z.infer<typeof judgedTreeSchema>>;

const LEDGER_HASH = /^[0-9a-f]{64}$/;
const MAX_ADDRESS_CHARS = 2_000;

/** An address on the web as lilcaddie keeps one: `https`, and no longer than a page's address is. */
export const httpsAddressSchema = z
  .string()
  .startsWith('https://')
  .max(MAX_ADDRESS_CHARS);

/** What a `pr.commented` event says: the comment that was posted, and what it quoted. */
export const prCommentedSchema = z.strictObject({
  pullRequest: z.number().int().positive(),
  url: httpsAddressSchema,
  commentId: z.number().int().positive(),
  replaced: z.boolean(),
  judgedCommit: commitNameSchema.nullable(),
  headCommit: commitNameSchema,
  ledgerHead: z.string().regex(LEDGER_HASH),
});
export type PrCommented = Readonly<z.infer<typeof prCommentedSchema>>;

export interface RunStatusView {
  readonly cursor: CursorRow;
  readonly run: RunRow | null;
  readonly loop: Loop | null;
  readonly phase: Phase | null;
  readonly lastResults: readonly LastResult[];
  /** The findings earlier reviews of the current phase kept, which this visit's review must answer. */
  readonly earlierFindings: EarlierFindings;
  readonly drift: string | null;
  /** Set while this checkout's last preparation failed and no run has started since. */
  readonly notReady: NotReady | null;
  readonly invariants: {
    readonly protect: readonly string[];
    readonly excused: readonly string[];
  };
  readonly outputs: Readonly<Record<string, unknown>>;
  readonly pendingDecisions: readonly DecisionRow[];
  readonly maxAttempts: number;
  /** Gate evaluations since the run started or was last approved: what counts against `maxIterations`. */
  readonly evaluations: number;
  readonly maxIterations: number;
  readonly turn: Turn | null;
  readonly waitingRecords: WaitingRecords;
}

export interface LastResult {
  readonly gate: string;
  readonly pass: boolean;
  readonly evaluated: boolean;
  readonly enforced: boolean;
  readonly message: string;
}

export function isLive(status: RunStatus): boolean {
  return LIVE_STATUSES.includes(status);
}

export const ROUTE_GATE_PHASE: Phase = {
  id: 'route',
  title: 'route',
  instructions: '',
  gates: [],
  protect: [],
  artifacts: [],
  outputs: {},
};

export function fileMatches(
  root: string,
  relative: string,
  hash: string
): boolean {
  const absolute = path.resolve(root, relative);
  if (!isInside(root, absolute)) return false;
  return hashTextFile(absolute) === hash;
}

export const OUTCOME_OF = {
  advance: 'advanced',
  complete: 'completed',
  retry: 'retry',
  goto: 'goto',
  escalate: 'escalated',
  abort: 'failed',
} as const satisfies Record<GateDecision['action'], string>;

export function assertHuman(action: string): void {
  const marker = agentEnvMarker();
  if (marker !== undefined) {
    throw new LilCaddieError(
      `Refusing to ${action} from inside an agent process (${marker} is set).`,
      {
        code: 'E_HUMAN_ONLY',
        hint: 'Approvals come from a human, in their own terminal. Summarize what needs approval and end your turn.',
      }
    );
  }
}

const AGENT_ACTORS = ['mcp:', 'hook:', 'harness:'] as const;

export function isAgentActor(actor: string): boolean {
  return AGENT_ACTORS.some(prefix => actor.startsWith(prefix));
}

/**
 * The failure of this checkout's last preparation, while no run has started
 * after it. A record that cannot be read says nothing.
 */
export function notReadyHere(ctx: EngineContext): NotReady | null {
  const last = ctx.store.db
    .select({seq: events.seq, payload: events.payload})
    .from(events)
    .where(eq(events.kind, 'checkout.prepared'))
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  if (last === undefined) return null;
  const parsed = checkoutPreparedSchema.safeParse(parsePayload(last.payload));
  if (!parsed.success || parsed.data.ready || parsed.data.failed === null) {
    return null;
  }
  const startedSince = ctx.store.db
    .select({seq: events.seq})
    .from(events)
    .where(and(eq(events.kind, 'run.started'), gt(events.seq, last.seq)))
    .limit(1)
    .get();
  if (startedSince !== undefined) return null;
  return {
    command: parsed.data.failed.command,
    code: parsed.data.failed.code,
    timedOut: parsed.data.timedOut,
  };
}

/**
 * Refuses an agent a run in a checkout whose preparation failed. A run
 * started there ends "not ready", so starting one is how the person says the
 * checkout is put right.
 */
export function assertReadyOrHuman(ctx: EngineContext): void {
  const notReady = notReadyHere(ctx);
  if (notReady === null) return;
  if (agentEnvMarker() === undefined && !isAgentActor(ctx.actor)) return;
  const {command, code, timedOut} = notReady;
  throw new LilCaddieError(
    `No run was started: this checkout is not ready. \`${command}\` ${timedOut ? 'timed out' : `failed with exit code ${code}`} when it was prepared.`,
    {
      code: 'E_HUMAN_ONLY',
      hint: 'Stop and tell the person: preparing this checkout failed, and only they start a run in it, once it is put right.',
    }
  );
}

export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown,
  what: string
): z.output<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new LilCaddieError(
      `Invalid ${what}:\n${z.prettifyError(parsed.error)}`,
      {code: 'E_INVALID_INPUT', hint: 'Fix the fields listed above and retry.'}
    );
  }
  return parsed.data;
}

export function emit(
  ctx: EngineContext,
  tx: Tx,
  kind: EventKind,
  payload: EventPayload,
  runId: RunId | null = null
): LedgerEvent {
  return appendEvent(tx, {runId, kind, actor: ctx.actor, payload});
}

export function findRun(conn: Conn, id: RunId): RunRow | undefined {
  return conn.select().from(runs).where(eq(runs.id, id)).get();
}

export function findCursor(conn: Conn, id: string): CursorRow | undefined {
  return conn.select().from(cursors).where(eq(cursors.id, id)).get();
}

export function requireCursor(conn: Conn, id: string): CursorRow {
  const cursor = findCursor(conn, id);
  if (cursor === undefined) {
    throw new LilCaddieError(`Cursor "${id}" does not exist.`, {
      code: 'E_INVARIANT',
    });
  }
  return cursor;
}

export function noSuchRun(id: RunId): LilCaddieError {
  return new LilCaddieError(`No run "${id}".`, {
    code: 'E_NOT_FOUND',
    hint: 'Name a run this checkout holds by its whole id: `lilcaddie status` shows the current one, and `lilcaddie report` lists those of the last day.',
  });
}

export function getRun(ctx: EngineContext, id: RunId): RunRow {
  const run = findRun(ctx.store.db, id);
  if (run === undefined) throw noSuchRun(id);
  return run;
}

export function currentRun(
  ctx: EngineContext,
  cursorId = MAIN_CURSOR
): RunRow | null {
  const cursor = readCursor(ctx, cursorId);
  if (cursor.runId === null) return null;
  return findRun(ctx.store.db, cursor.runId) ?? null;
}

export function resolveRun(
  ctx: EngineContext,
  runId: RunId | undefined
): RunRow {
  if (runId !== undefined) return getRun(ctx, runId);
  const run = currentRun(ctx);
  if (run === null) {
    throw new LilCaddieError('There is no current run.', {
      code: 'E_NOT_FOUND',
      hint: 'Start one first.',
    });
  }
  return run;
}

export function requireActive(
  ctx: EngineContext,
  runId: RunId | undefined
): RunRow {
  const run = resolveRun(ctx, runId);
  if (run.status !== 'active') {
    throw new LilCaddieError(`Run ${run.id} is ${run.status}, not active.`, {
      code: 'E_NOT_ACTIVE',
      hint:
        run.status === 'escalated'
          ? 'It is waiting for a human to approve or abort it. End your turn.'
          : run.status === 'paused'
            ? 'It must be resumed first.'
            : 'Start a new run.',
    });
  }
  return run;
}

export function requireLoop(ctx: EngineContext, name: string): Loop {
  const loop = ctx.loops.get(name);
  if (loop === undefined) {
    const known = [...ctx.loops.keys()].sort().join(', ');
    throw new LilCaddieError(`Unknown loop "${name}".`, {
      code: 'E_NOT_FOUND',
      hint: known
        ? `Known loops: ${known}.`
        : 'No loops are defined. Add one under .lilcaddie/loops/.',
    });
  }
  return loop;
}

export function positionOf(
  ctx: EngineContext,
  run: RunRow
): {loop: Loop; phase: Phase} {
  const loop = requireLoop(ctx, run.loop);
  if (loop.hash !== run.loopHash) {
    throw new LilCaddieError(
      `Loop "${loop.name}" changed while run ${run.id} was in progress (started with ${run.loopHash}, now ${loop.hash}).`,
      {
        code: 'E_DRIFT',
        hint: 'Restore the loop definition the run started with, or abort the run and start a new one.',
      }
    );
  }
  const drift = pinDrift(ctx, run, loop);
  if (drift !== null) {
    throw new LilCaddieError(drift, {
      code: 'E_DRIFT',
      hint: "Put it back as it was when the run started. If the change is meant, that is a person's decision: they accept it for this run with `lilcaddie repin`, or abort the run and start a new one.",
    });
  }
  return {loop, phase: phaseAt(loop, run.phaseIndex)};
}

function usesCustomGates(loop: Loop): boolean {
  return loop.phases.some(phase =>
    phase.gates.some(gate => gate.type === 'custom')
  );
}

export function currentPins(ctx: EngineContext, loop: Loop): Pins {
  const short = (value: unknown): string =>
    sha256(canonicalJson(value)).slice(0, 16);
  const {maxTokens, ...unbudgeted} = ctx.policy;
  return {
    policy: short({
      policy: maxTokens === 0 ? unbudgeted : ctx.policy,
      invariants: ctx.invariants,
      ...(ctx.approvers.length === 0 ? {} : {approvers: ctx.approvers}),
    }),
    gates: usesCustomGates(loop) ? short(ctx.gateFiles()) : null,
    artifacts: renderedTemplates(ctx, loop),
  };
}

function renderedTemplates(ctx: EngineContext, loop: Loop): string | null {
  const names = [
    ...new Set(
      loop.phases.flatMap(phase => [
        ...phase.artifacts,
        ...(phase.reviewer === undefined ? [] : [phase.reviewer.template]),
      ])
    ),
  ];
  if (names.length === 0) return null;
  return sha256(
    canonicalJson(
      names
        .sort()
        .map(name => [name, ctx.artifactTemplates.get(name)?.sha256 ?? null])
    )
  ).slice(0, 16);
}

export function recordedPins(run: RunRow): Pins | null {
  if (run.pins === null) return null;
  const parsed = pinsSchema.safeParse(JSON.parse(run.pins) as unknown);
  return parsed.success ? parsed.data : null;
}

export function pinDrift(
  ctx: EngineContext,
  run: RunRow,
  loop: Loop
): string | null {
  const recorded = recordedPins(run);
  if (recorded === null) return null;
  const now = currentPins(ctx, loop);
  const changed = [
    recorded.policy === now.policy
      ? ''
      : 'the policy or the invariants in .lilcaddie/config.json',
    recorded.gates === now.gates ? '' : 'a custom gate under .lilcaddie/gates/',
    recorded.artifacts === undefined || recorded.artifacts === now.artifacts
      ? ''
      : 'an artifact template under .lilcaddie/artifacts/',
  ].filter(part => part !== '');
  if (changed.length === 0) return null;
  return `What judges run ${run.id} changed while it was in progress: ${changed.join(', and ')}. A run is held to the rules it started under, so that nothing it is checked by can be edited to let it pass.`;
}

export function phaseAt(loop: Loop, index: number): Phase {
  const phase = loop.phases[index];
  if (phase === undefined) {
    throw new LilCaddieError(
      `Loop "${loop.name}" has no phase at index ${index}.`,
      {code: 'E_INVARIANT'}
    );
  }
  return phase;
}

export function phaseEntry(
  ctx: EngineContext,
  runId: RunId,
  phaseId: string
): {
  seq: number;
  snapshots: Readonly<Record<string, FileHashes>>;
  tree: WorktreeState | null;
} {
  const entered = latestEventWhere(
    ctx.store.db,
    runId,
    'phase.entered',
    '$.phase',
    phaseId
  );
  if (entered === null) return {seq: 0, snapshots: {}, tree: null};
  const parsed = phaseEntryPayloadSchema.safeParse(entered.payload);
  // A person who lets a held run go on accepts the protected files as they then stand.
  const retaken = latestEventWhere(
    ctx.store.db,
    runId,
    'phase.snapshot-retaken',
    '$.phase',
    phaseId
  );
  const accepted =
    retaken !== null && retaken.seq > entered.seq
      ? phaseEntryPayloadSchema.safeParse(retaken.payload)
      : null;
  if (accepted?.success === true) {
    return {
      seq: entered.seq,
      snapshots: accepted.data.snapshots,
      tree: parsed.success ? (parsed.data.tree ?? null) : null,
    };
  }
  return {
    seq: entered.seq,
    snapshots: parsed.success ? parsed.data.snapshots : {},
    tree: parsed.success ? (parsed.data.tree ?? null) : null,
  };
}

/** How the working tree stood when the run began; null when that was not recorded. */
export function runEntryTree(
  ctx: EngineContext,
  runId: RunId
): WorktreeState | null {
  const [started] = queryEvents(ctx.store.db, {
    runId,
    kind: 'run.started',
    limit: 1,
  }).events;
  if (started === undefined) return null;
  const parsed = runStartPayloadSchema.safeParse(started.payload);
  return parsed.success ? (parsed.data.tree ?? null) : null;
}

export function lastResults(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): LastResult[] {
  const {db} = ctx.store;
  const entry = phaseEntry(ctx, run.id, phase.id);
  const scope = and(
    eq(gateResults.runId, run.id),
    eq(gateResults.phase, phase.id),
    gt(gateResults.eventSeq, entry.seq)
  );
  const latest = db
    .select({seq: gateResults.eventSeq})
    .from(gateResults)
    .where(scope)
    .orderBy(desc(gateResults.eventSeq))
    .limit(1)
    .get();
  if (latest === undefined) return [];
  return db
    .select({
      gate: gateResults.gate,
      pass: gateResults.pass,
      evaluated: gateResults.evaluated,
      enforced: gateResults.enforced,
      message: gateResults.message,
    })
    .from(gateResults)
    .where(and(scope, eq(gateResults.eventSeq, latest.seq)))
    .orderBy(asc(gateResults.id))
    .all();
}

export function outputsFor(
  ctx: EngineContext,
  runId: RunId
): Record<string, unknown> {
  const rows = ctx.store.db
    .select({key: outputs.key, value: outputs.value})
    .from(outputs)
    .where(eq(outputs.runId, runId))
    .orderBy(asc(outputs.id))
    .all();
  const result: Record<string, unknown> = {};
  for (const row of rows) result[row.key] = JSON.parse(row.value) as unknown;
  return result;
}

export function pendingDecisions(
  ctx: EngineContext,
  runId: RunId
): DecisionRow[] {
  return ctx.store.db
    .select()
    .from(decisions)
    .where(
      and(eq(decisions.runId, runId), eq(decisions.status, 'pending-approval'))
    )
    .orderBy(asc(decisions.eventSeq))
    .all();
}

export function pendingDecisionsIn(conn: Conn, runId: RunId): DecisionRow[] {
  return conn
    .select()
    .from(decisions)
    .where(
      and(eq(decisions.runId, runId), eq(decisions.status, 'pending-approval'))
    )
    .orderBy(asc(decisions.eventSeq))
    .all();
}

export function keyedMemories(
  conn: Conn,
  prefix: string,
  runId: RunId | null
): KeyedMemory[] {
  return recallByKeyPrefix(conn, prefix, MAX_GATE_MEMORIES).flatMap(memory =>
    memory.key === null
      ? []
      : [
          {
            key: memory.key,
            kind: memory.kind,
            content: memory.content,
            createdAt: memory.createdAt,
            thisRun: runId !== null && memory.sourceRun === runId,
          },
        ]
  );
}

export function readCursor(ctx: EngineContext, id = MAIN_CURSOR): CursorRow {
  if (!NAME_PATTERN.test(id)) {
    throw new LilCaddieError(`"${id}" is not a valid cursor id.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Cursor ids are lowercase-dashed, e.g. "main".',
    });
  }
  const existing = findCursor(ctx.store.db, id);
  if (existing !== undefined) return existing;
  return ctx.store.write(tx => {
    const raced = findCursor(tx, id);
    if (raced !== undefined) return raced;
    const row: CursorRow = {
      id,
      epoch: 1,
      status: 'idle',
      loop: null,
      runId: null,
      phase: null,
      route: null,
      goal: null,
      hops: 0,
      version: 0,
      reason: null,
      updatedAt: nowIso(),
    };
    tx.insert(cursors).values(row).run();
    emit(ctx, tx, 'cursor.moved', {
      cursor: id,
      epoch: row.epoch,
      version: row.version,
      via: 'create',
      to: {status: row.status},
    });
    return row;
  });
}
