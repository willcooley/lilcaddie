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
  isInside,
  nowIso,
  hashTextFile,
  type RunId,
} from '@looprig/shared';
import {type ArtifactTemplate} from '../artifact/artifact.js';
import {type Loop, type Phase} from '../loop/definition.js';
import {
  type FileHashes,
  type GateRegistry,
  type GateResult,
} from '../loop/gates.js';
import {type GateDecision, type Policy} from '../loop/policy.js';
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
}

/** The cursor used when none is named. */
export const MAIN_CURSOR = 'main';

/** Bounds on what an agent may record (ENGINEERING.md D10). */
export const MAX_SUMMARY_CHARS = 4_000;
export const MAX_EVIDENCE_DATA_CHARS = 64_000;
export const MAX_MESSAGE_CHARS = 8_000;
export const MAX_GATE_EVIDENCE_CHARS = 16_000;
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

/** The snapshot stored in a `phase.entered` event. Parsed when read back. */
export const phaseEntryPayloadSchema = z.object({
  snapshots: z.record(z.string(), z.record(z.string(), z.string())),
});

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
  readonly lastResults: ReadonlyArray<{
    gate: string;
    pass: boolean;
    message: string;
  }>;
  readonly outputs: Readonly<Record<string, unknown>>;
  readonly pendingDecisions: readonly DecisionRow[];
  /** Evaluations allowed in this phase before its fallback applies. */
  readonly maxAttempts: number;
  readonly maxIterations: number;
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
  return {loop, phase: phaseAt(loop, run.phaseIndex)};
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
): {seq: number; snapshots: Readonly<Record<string, FileHashes>>} {
  const entered = latestEventWhere(
    ctx.store.db,
    runId,
    'phase.entered',
    '$.phase',
    phaseId
  );
  if (entered === null) return {seq: 0, snapshots: {}};
  const parsed = phaseEntryPayloadSchema.safeParse(entered.payload);
  return {
    seq: entered.seq,
    // An unreadable snapshot is treated as absent, which fails the
    // `unchanged` gate closed rather than passing it.
    snapshots: parsed.success ? parsed.data.snapshots : {},
  };
}

export function lastResults(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): Array<{gate: string; pass: boolean; message: string}> {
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
