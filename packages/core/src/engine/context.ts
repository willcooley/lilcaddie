/**
 * What every part of the engine shares: the context it runs in, its public
 * types and input schemas, and the lookups everything else is built on.
 *
 * The engine is a set of modules of plain functions that take an
 * `EngineContext`; the `Engine` class in `engine.ts` is the public face of
 * them. This module is the bottom layer: it imports no other engine module.
 */
import * as path from 'node:path';
import {and, asc, desc, eq, gt} from 'drizzle-orm';
import {z} from 'zod';
import {
  LooprigError,
  NAME_PATTERN,
  agentEnvMarker,
  canonicalJson,
  isInside,
  nowIso,
  hashTextFile,
  sha256,
  type RunId,
} from '@looprig/shared';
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
import {recallByKeyPrefix} from '../memory/memory.js';
import {type WorktreeState} from '../orchestrator/worktree.js';
import type {Approver, Signer} from './signing.js';
import {type Orchestrator, type RouteTrace} from '../orchestrator/routes.js';
import {
  appendEvent,
  latestEventWhere,
  type EventKind,
  type EventPayload,
  type LedgerEvent,
} from '../store/ledger.js';
import {
  LIVE_STATUSES,
  REVERSIBILITY,
  cursors,
  decisions,
  gateResults,
  outputs,
  runs,
  type CursorRow,
  type DecisionRow,
  type RunRow,
  type RunStatus,
} from '../store/schema.js';
import {type Conn, type Store, type Tx} from '../store/store.js';

/** Memories one gate may read at a time (ENGINEERING.md D10). */
const MAX_GATE_MEMORIES = 50;

/** Everything the engine's functions need, assembled once per engine. */
export interface EngineContext {
  readonly store: Store;
  /** Absolute path of the repository the loops act on. */
  readonly root: string;
  readonly loops: ReadonlyMap<string, Loop>;
  readonly gates: GateRegistry;
  readonly policy: Policy;
  /** Who is acting, recorded on every event. */
  readonly actor: string;
  readonly orchestrator: Orchestrator | null;
  readonly artifactTemplates: ReadonlyMap<string, ArtifactTemplate>;
  readonly invariants: Invariants;
  /**
   * This user's signing key, or null if they have none. A function, so the
   * key is read only when a person acts, never for an agent's tool call.
   */
  readonly signer: () => Signer | null;
  /** Whose signatures the project accepts, from `.looprig/approvers.json`. */
  readonly approvers: readonly Approver[];
  /**
   * Every file custom gates are made of, by path, with its hash, as they
   * are on disk when it is called. A function, not a value: a server holds
   * one engine across many edits, and a gate's module is read afresh each
   * time it is judged, so what is pinned must be read afresh too.
   */
  readonly gateFiles: () => Readonly<Record<string, string>>;
  /**
   * Why what the repository defines may not be run, or null when it may:
   * see `project/trust.ts`. Asked before anything of the repository's is
   * started.
   */
  readonly untrusted: () => string | null;
}

/**
 * Refuses to go on to run anything the repository defines (a gate's
 * command, a custom gate, a route's command) unless a person has agreed to
 * these definitions on this machine.
 *
 * @throws LooprigError `E_UNTRUSTED` saying what a person does about it.
 */
export function assertTrusted(ctx: EngineContext): void {
  const problem = ctx.untrusted();
  if (problem === null) return;
  throw new LooprigError(`Nothing was run. ${problem}`, {
    code: 'E_UNTRUSTED',
    hint: "Running them is a person's decision, made once for each set of definitions: they read what the loops and gates would run and then run `looprig trust` in their own terminal. If you are an agent, say so and end your turn; do not look for another way to run them.",
  });
}

/**
 * Rules of the project that hold in every phase of every loop. They come
 * from the project's configuration, never from a loop file, so no loop can
 * relax them; only a human's break-glass can, for one run and a limited time.
 */
export interface Invariants {
  /** Globs of files no run may add, change or remove. */
  readonly protect: readonly string[];
}

export const NO_INVARIANTS: Invariants = {protect: []};

/** The cursor used when none is named. */
export const MAIN_CURSOR = 'main';

/** Bounds on what an agent may record (ENGINEERING.md D10). */
export const MAX_SUMMARY_CHARS = 4_000;
export const MAX_EVIDENCE_DATA_CHARS = 64_000;
export const MAX_MESSAGE_CHARS = 8_000;
export const MAX_GATE_EVIDENCE_CHARS = 16_000;
/** Output kept from a command looprig observed. */
export const MAX_OBSERVED_OUTPUT_LINES = 60;
/** Files recorded in one snapshot of protected or changed paths. */
export const MAX_SNAPSHOT_FILES = 5_000;
/** Kept under the memory content limit, with room for truncation's note. */
export const MAX_DECISION_MEMORY_CHARS = 1_900;

/** The ledger event written when a run enters each status. */
export const RUN_STATUS_EVENT: Readonly<Record<RunStatus, EventKind>> = {
  active: 'run.active',
  paused: 'run.paused',
  escalated: 'run.escalated',
  completed: 'run.completed',
  failed: 'run.failed',
  aborted: 'run.aborted',
};

/** Input for {@link Engine.addEvidence}. Parsed, because agents supply it. */
export const evidenceInputSchema = z.strictObject({
  kind: z
    .string()
    .regex(NAME_PATTERN, 'must be lowercase-dashed, e.g. "reproduction"'),
  summary: z.string().trim().min(1, 'say what you observed'),
  data: z.string().optional(),
});
export type EvidenceInput = z.input<typeof evidenceInputSchema>;

/** Input for {@link Engine.recordDecision}. Parsed, because agents supply it. */
export const decisionInputSchema = z.strictObject({
  question: z.string().trim().min(1),
  chosen: z.string().trim().min(1),
  options: z.array(z.string()).default([]),
  rationale: z.string().trim().min(1, 'say why, in a sentence'),
  reversibility: z.enum(REVERSIBILITY),
  confidence: z.number().min(0).max(1),
});
export type DecisionInput = z.input<typeof decisionInputSchema>;

const worktreeStateSchema = z.object({
  head: z.string().nullable(),
  dirty: z.record(z.string(), z.string()),
});

/** The snapshot stored in a `phase.entered` event. Parsed when read back. */
export const phaseEntryPayloadSchema = z.object({
  snapshots: z.record(z.string(), z.record(z.string(), z.string())),
  /**
   * How the working tree stood, for a phase with a `scope` gate. Absent for
   * other phases and for entries recorded before scope gates existed; null
   * where it could not be taken.
   */
  tree: worktreeStateSchema.nullable().optional(),
});

/** What is recorded when a phase is entered, for its gates to compare with. */
export interface PhaseSnapshot {
  readonly snapshots: Readonly<Record<string, FileHashes>>;
  /** Present only for a phase with a `scope` gate. */
  readonly tree?: WorktreeState | null;
}

/** Input for {@link Engine.observe}. Parsed, because agents supply it. */
export const observeInputSchema = z.strictObject({
  kind: z
    .string()
    .regex(NAME_PATTERN, 'must be lowercase-dashed, e.g. "test-run"'),
  command: z.string().trim().min(1, 'say which command to run'),
  /** Working directory, relative to the repository root. */
  cwd: z.string().min(1).optional(),
  timeoutMs: z.number().int().positive().max(MAX_GATE_TIMEOUT_MS).optional(),
});
export type ObserveInput = z.input<typeof observeInputSchema>;

/** The longest a break-glass may stay in force. */
export const MAX_BREAK_GLASS_MINUTES = 24 * 60;
export const DEFAULT_BREAK_GLASS_MINUTES = 60;

/** Input for {@link Engine.breakGlass}. Parsed, because a person types it. */
export const breakGlassInputSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .min(20, 'say why, in a sentence: it is what a reviewer will read'),
  /** Globs it covers. Omitted: every invariant path. */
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

/**
 * What judges a run besides its loop, as hashes: the policy with the
 * invariants, and the custom gate files. Recorded when a run starts and
 * compared on every step, so neither can be changed underneath it.
 */
export const pinsSchema = z.object({
  policy: z.string(),
  /** Null when the run's loop uses no custom gate. */
  gates: z.string().nullable(),
  /**
   * The artifact templates the run's loop renders: where each writes and
   * what. Null when it renders none; absent for a run that started before
   * templates were pinned, which is then not held to them.
   */
  artifacts: z.string().nullable().optional(),
});
export type Pins = z.infer<typeof pinsSchema>;

export interface EngineOptions {
  readonly store: Store;
  /** Absolute path of the repository the loops act on. */
  readonly root: string;
  readonly loops: ReadonlyMap<string, Loop>;
  readonly gates?: GateRegistry | undefined;
  readonly policy?: Policy | undefined;
  /** Who is acting, recorded on every event. */
  readonly actor?: string | undefined;
  /** Routing rules. Without them, loops are only started explicitly. */
  readonly orchestrator?: Orchestrator | undefined;
  /** Artifact templates, by name. */
  readonly artifacts?: ReadonlyMap<string, ArtifactTemplate> | undefined;
  /** Project-wide rules no loop can relax. */
  readonly invariants?: Invariants | undefined;
  /** Loads the acting user's signing key. Omitted: nothing is signed. */
  readonly signer?: (() => Signer | null) | undefined;
  /** Whose signatures count. Omitted: none are required. */
  readonly approvers?: readonly Approver[] | undefined;
  /**
   * Reads the files custom gates are made of, by path, with the hash of
   * each. A run pins them when it starts and compares on every step.
   */
  readonly gateFiles?: (() => Readonly<Record<string, string>>) | undefined;
  /**
   * Says why the repository's definitions may not be run, or null. Omitted:
   * they may, which is right for code that made them itself.
   */
  readonly untrusted?: (() => string | null) | undefined;
}

/** One artifact's state, from {@link Engine.verifyArtifacts}. */
export interface ArtifactCheck {
  readonly name: string;
  readonly path: string;
  readonly runId: RunId | null;
  /** Whether the file on disk is what was rendered. */
  readonly onDisk: 'match' | 'modified' | 'missing';
  /**
   * Whether re-rendering the stored data reproduces the recorded bytes.
   * Null when the template has changed or gone, so it cannot be checked.
   */
  readonly reproducible: boolean | null;
  readonly ok: boolean;
}

/** What {@link Engine.route} decided, and whether it acted. */
export interface RouteResult {
  /**
   * - `none`: no orchestrator is configured.
   * - `stay`: a run is still live; routing happens only between runs.
   * - `start`: a route matched and its loop was (or would be) started.
   * - `done` / `halt`: the cursor reached (or would reach) that state.
   */
  readonly action: 'none' | 'stay' | 'start' | 'done' | 'halt';
  /** The loop started, or null. */
  readonly to: string | null;
  /** The id of the route that matched, or null. */
  readonly route: string | null;
  readonly reason: string;
  /** Every route evaluated, in order, with what its condition saw. */
  readonly traces: readonly RouteTrace[];
  readonly run: RunRow | null;
  readonly cursor: CursorRow;
  /** True when nothing was changed. */
  readonly dryRun: boolean;
}

/** Internal: how a routed start differs from a manual one. */
export interface RoutedStart {
  readonly routeId: string;
  readonly reason: string;
  readonly fingerprint: string;
  readonly traces: readonly RouteTrace[];
  /** The cursor version the routing decision was made against. */
  readonly expectVersion: number;
}

export interface StartRunOptions {
  readonly goal?: string | undefined;
  readonly harness?: string | undefined;
  /** Abort a live run on this cursor instead of refusing to start. */
  readonly force?: boolean | undefined;
  readonly cursorId?: string | undefined;
}

export interface HumanAction {
  readonly note?: string | undefined;
  /** Who approved. Recorded; not authenticated. */
  readonly by?: string | undefined;
}

/** What {@link Engine.advance} did. */
export type AdvanceResult =
  | {
      /** Gates were evaluated and the policy's decision was applied. */
      readonly outcome:
        'advanced' | 'completed' | 'retry' | 'goto' | 'escalated' | 'failed';
      readonly run: RunRow;
      /** The phase whose gates were evaluated. */
      readonly from: string;
      readonly decision: GateDecision;
      readonly results: readonly GateResult[];
    }
  | {
      /** The run is not active; nothing was evaluated. */
      readonly outcome: 'not-active';
      readonly run: RunRow;
    }
  | {
      /** Another process advanced the run first; nothing was recorded. */
      readonly outcome: 'concurrent';
      readonly run: RunRow;
    };

export interface RunStatusView {
  readonly cursor: CursorRow;
  readonly run: RunRow | null;
  /** Null when there is no run, or its loop is no longer defined. */
  readonly loop: Loop | null;
  readonly phase: Phase | null;
  /** Results of the latest gate evaluation in the current phase. */
  readonly lastResults: readonly LastResult[];
  /**
   * Why the run cannot continue although its loop is unchanged: the policy
   * or a custom gate changed after it started. Null when nothing did.
   */
  readonly drift: string | null;
  /** The project's invariants as they bind the run now. */
  readonly invariants: {
    /** Globs no run may touch. */
    readonly protect: readonly string[];
    /** Globs a break-glass in force excuses for this run. */
    readonly excused: readonly string[];
  };
  readonly outputs: Readonly<Record<string, unknown>>;
  readonly pendingDecisions: readonly DecisionRow[];
  /** Evaluations allowed in this phase before its fallback applies. */
  readonly maxAttempts: number;
  readonly maxIterations: number;
}

/** One gate's latest result, as a status reports it. */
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

/** The phase a route's gate is evaluated in: it has nothing of its own. */
export const ROUTE_GATE_PHASE: Phase = {
  id: 'route',
  title: 'route',
  instructions: '',
  gates: [],
  protect: [],
  artifacts: [],
  outputs: {},
};

/** True when the file at `relative` exists inside `root` with this hash. */
export function fileMatches(
  root: string,
  relative: string,
  hash: string
): boolean {
  const absolute = path.resolve(root, relative);
  if (!isInside(root, absolute)) return false;
  return hashTextFile(absolute) === hash;
}

/** The outcome reported for each policy action. */
export const OUTCOME_OF = {
  advance: 'advanced',
  complete: 'completed',
  retry: 'retry',
  goto: 'goto',
  escalate: 'escalated',
  abort: 'failed',
} as const satisfies Record<GateDecision['action'], string>;

/**
 * Refuses human-only actions inside an agent process. A guardrail, not a
 * security boundary: an agent with a shell can unset a variable. What holds
 * against that is a signature made with a passphrase typed at a terminal
 * (`signing.ts`), which gates check where the project enrolls approvers,
 * and the terminal the command line itself asks for (`apps/cli`).
 */
export function assertHuman(action: string): void {
  const marker = agentEnvMarker();
  if (marker !== undefined) {
    throw new LooprigError(
      `Refusing to ${action} from inside an agent process (${marker} is set).`,
      {
        code: 'E_HUMAN_ONLY',
        hint: 'Approvals come from a human, in their own terminal. Summarize what needs approval and end your turn.',
      }
    );
  }
}

/** Actors that are an agent or its harness, by the prefix they record under. */
const AGENT_ACTORS = ['mcp:', 'hook:', 'harness:'] as const;

/** Whether what is recorded under `actor` was done by an agent's interface. */
export function isAgentActor(actor: string): boolean {
  return AGENT_ACTORS.some(prefix => actor.startsWith(prefix));
}

/** Parses agent-supplied input, turning schema errors into a prompt. */
export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown,
  what: string
): z.output<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new LooprigError(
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
    throw new LooprigError(`Cursor "${id}" does not exist.`, {
      code: 'E_INVARIANT',
    });
  }
  return cursor;
}

/** Implements `Engine.getRun`. */
export function getRun(ctx: EngineContext, id: RunId): RunRow {
  const run = findRun(ctx.store.db, id);
  if (run === undefined) {
    throw new LooprigError(`No run "${id}".`, {code: 'E_NOT_FOUND'});
  }
  return run;
}

/** Implements `Engine.currentRun`. */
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
    throw new LooprigError('There is no current run.', {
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
    throw new LooprigError(`Run ${run.id} is ${run.status}, not active.`, {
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

/** Implements `Engine.loop`. */
export function requireLoop(ctx: EngineContext, name: string): Loop {
  const loop = ctx.loops.get(name);
  if (loop === undefined) {
    const known = [...ctx.loops.keys()].sort().join(', ');
    throw new LooprigError(`Unknown loop "${name}".`, {
      code: 'E_NOT_FOUND',
      hint: known
        ? `Known loops: ${known}.`
        : 'No loops are defined. Add one under .looprig/loops/.',
    });
  }
  return loop;
}

/**
 * The loop and phase a run is in.
 *
 * @throws LooprigError `E_DRIFT` if the loop definition changed since the
 *     run started: its phase index can no longer be trusted.
 */
export function positionOf(
  ctx: EngineContext,
  run: RunRow
): {loop: Loop; phase: Phase} {
  const loop = requireLoop(ctx, run.loop);
  if (loop.hash !== run.loopHash) {
    throw new LooprigError(
      `Loop "${loop.name}" changed while run ${run.id} was in progress (started with ${run.loopHash}, now ${loop.hash}).`,
      {
        code: 'E_DRIFT',
        hint: 'Restore the loop definition the run started with, or abort the run and start a new one.',
      }
    );
  }
  const drift = pinDrift(ctx, run, loop);
  if (drift !== null) {
    throw new LooprigError(drift, {
      code: 'E_DRIFT',
      hint: "Put it back as it was when the run started. If the change is meant, that is a person's decision: they accept it for this run with `looprig repin`, or abort the run and start a new one.",
    });
  }
  return {loop, phase: phaseAt(loop, run.phaseIndex)};
}

/** Whether a loop has a gate whose code lives in the project. */
function usesCustomGates(loop: Loop): boolean {
  return loop.phases.some(phase =>
    phase.gates.some(gate => gate.type === 'custom')
  );
}

/** What judges a run of `loop` right now, besides the loop itself. */
export function currentPins(ctx: EngineContext, loop: Loop): Pins {
  const short = (value: unknown): string =>
    sha256(canonicalJson(value)).slice(0, 16);
  return {
    policy: short({
      policy: ctx.policy,
      invariants: ctx.invariants,
      // Who may sign is part of what judges a run. Left out when nobody is
      // enrolled, so a project without approvers pins as it always did.
      ...(ctx.approvers.length === 0 ? {} : {approvers: ctx.approvers}),
    }),
    gates: usesCustomGates(loop) ? short(ctx.gateFiles()) : null,
    artifacts: renderedTemplates(ctx, loop),
  };
}

/**
 * The templates a loop renders, as one hash, or null when it renders none.
 * A template says where looprig writes and what; a file it wrote is left out
 * when the tree is checked for changes. So a template is part of what judges
 * a run, and is held as the run found it.
 */
function renderedTemplates(ctx: EngineContext, loop: Loop): string | null {
  const names = [...new Set(loop.phases.flatMap(phase => phase.artifacts))];
  if (names.length === 0) return null;
  return sha256(
    canonicalJson(
      names
        .sort()
        .map(name => [name, ctx.artifactTemplates.get(name)?.sha256 ?? null])
    )
  ).slice(0, 16);
}

/** The pins a run recorded when it started, or null if it recorded none. */
export function recordedPins(run: RunRow): Pins | null {
  if (run.pins === null) return null;
  const parsed = pinsSchema.safeParse(JSON.parse(run.pins) as unknown);
  return parsed.success ? parsed.data : null;
}

/**
 * Says what changed, if the policy or a custom gate is no longer what the
 * run started with. Null when nothing did, or the run predates pins.
 */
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
      : 'the policy or the invariants in .looprig/config.json',
    recorded.gates === now.gates ? '' : 'a custom gate under .looprig/gates/',
    // A run from before templates were pinned recorded none to compare.
    recorded.artifacts === undefined || recorded.artifacts === now.artifacts
      ? ''
      : 'an artifact template under .looprig/artifacts/',
  ].filter(part => part !== '');
  if (changed.length === 0) return null;
  return `What judges run ${run.id} changed while it was in progress: ${changed.join(', and ')}. A run is held to the rules it started under, so that nothing it is checked by can be edited to let it pass.`;
}

export function phaseAt(loop: Loop, index: number): Phase {
  const phase = loop.phases[index];
  if (phase === undefined) {
    throw new LooprigError(
      `Loop "${loop.name}" has no phase at index ${index}.`,
      {code: 'E_INVARIANT'}
    );
  }
  return phase;
}

/** The ledger seq and file snapshots of the latest entry into a phase. */
export function phaseEntry(
  ctx: EngineContext,
  runId: RunId,
  phaseId: string
): {
  seq: number;
  snapshots: Readonly<Record<string, FileHashes>>;
  /** Null when no usable record of the working tree was taken at entry. */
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
  return {
    seq: entered.seq,
    // An unreadable snapshot is treated as absent, which fails the
    // `unchanged` gate closed rather than passing it.
    snapshots: parsed.success ? parsed.data.snapshots : {},
    tree: parsed.success ? (parsed.data.tree ?? null) : null,
  };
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

/** Implements `Engine.outputsFor`. */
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

/**
 * The keyed repository memories a gate may read; see
 * `GateContext.memories`.
 *
 * @param runId The run being judged, or null between runs.
 */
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

/** Implements `Engine.cursor`. */
export function readCursor(ctx: EngineContext, id = MAIN_CURSOR): CursorRow {
  if (!NAME_PATTERN.test(id)) {
    throw new LooprigError(`"${id}" is not a valid cursor id.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Cursor ids are lowercase-dashed, e.g. "main".',
    });
  }
  const existing = findCursor(ctx.store.db, id);
  if (existing !== undefined) return existing;
  return ctx.store.write(tx => {
    // Another process may have created it between the read and this write.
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
