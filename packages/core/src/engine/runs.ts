/**
 * The life of a run: starting it, entering a phase, pausing, resuming,
 * aborting and ending it. Depends on `context` and `cursor`.
 */
import {eq} from 'drizzle-orm';
import {
  LooprigError,
  canonicalJson,
  hashFiles,
  newId,
  nowIso,
  type RunId,
} from '@looprig/shared';
import {type Loop, type Phase} from '../loop/definition.js';
import {type FileHashes} from '../loop/gates.js';
import {worktreeState} from '../orchestrator/worktree.js';
import {runs, type RunRow, type RunStatus} from '../store/schema.js';
import {type Tx} from '../store/store.js';
import {
  MAIN_CURSOR,
  RUN_STATUS_EVENT,
  assertHuman,
  currentPins,
  emit,
  findCursor,
  findRun,
  getRun,
  isLive,
  phaseAt,
  pinDrift,
  readCursor,
  recordedPins,
  requireActive,
  requireCursor,
  requireLoop,
  resolveRun,
  type EngineContext,
  type HumanAction,
  type PhaseSnapshot,
  type RoutedStart,
  type StartRunOptions,
} from './context.js';
import {moveCursor} from './cursor.js';
import {invariantBaseline} from './invariants.js';
import {emitHuman} from './signing.js';

/** Implements `Engine.startRun`. */
export function startRun(
  ctx: EngineContext,
  loopName: string,
  options: StartRunOptions = {}
): RunRow {
  return beginRun(ctx, requireLoop(ctx, loopName), options, null);
}

export function beginRun(
  ctx: EngineContext,
  loop: Loop,
  options: StartRunOptions,
  routed: RoutedStart | null
): RunRow {
  const cursorId = options.cursorId ?? MAIN_CURSOR;
  readCursor(ctx, cursorId);
  const first = phaseAt(loop, 0);
  // Hash protected files before taking the write lock.
  const snapshots = snapshotPhase(ctx, first);
  const pins = currentPins(ctx, loop);
  const invariants = invariantBaseline(ctx);
  const id = newId('run');
  ctx.store.write(tx => {
    const before = requireCursor(tx, cursorId);
    if (routed !== null && before.version !== routed.expectVersion) {
      // The routing decision was made against a cursor that has since
      // moved; acting on it now could start the wrong loop.
      throw new LooprigError(
        `Cursor "${cursorId}" moved while a route was being chosen (expected version ${routed.expectVersion}, found ${before.version}).`,
        {
          code: 'E_CURSOR_CONFLICT',
          hint: 'Another process routed or started a run. Read the status again.',
        }
      );
    }
    const previous =
      before.runId === null ? undefined : findRun(tx, before.runId);
    if (previous !== undefined && isLive(previous.status)) {
      if (options.force !== true) {
        throw new LooprigError(
          `Run ${previous.id} (${previous.loop}) is still ${previous.status}.`,
          {
            code: 'E_RUN_LIVE',
            hint: 'Finish it: loop_status says what it needs. Only a human ends a run early, with `looprig abort` or `looprig start <loop> --force`.',
          }
        );
      }
      endRun(ctx, tx, previous, 'aborted', `Superseded by ${id}.`);
    }
    const cursor = requireCursor(tx, cursorId);
    const goal = options.goal ?? cursor.goal;
    const now = nowIso();
    tx.insert(runs)
      .values({
        id,
        loop: loop.name,
        loopVersion: loop.version,
        loopHash: loop.hash,
        goal,
        status: 'active',
        phaseIndex: 0,
        phase: first.id,
        attempt: 0,
        iteration: 0,
        harness: options.harness ?? null,
        cursorId,
        cursorEpoch: cursor.epoch,
        pins: canonicalJson(pins),
        startedAt: now,
        updatedAt: now,
      })
      .run();
    emit(
      ctx,
      tx,
      'run.started',
      {
        loop: loop.name,
        version: loop.version,
        hash: loop.hash,
        goal,
        harness: options.harness ?? null,
        pins,
        // How the files under the project's invariants stood at the start:
        // what every later phase is compared with.
        ...(invariants === null ? {} : {invariants}),
      },
      id
    );
    enterPhase(ctx, tx, id, first, 0, snapshots);
    moveCursor(
      ctx,
      tx,
      cursor,
      {
        status: 'running',
        loop: loop.name,
        runId: id,
        phase: first.id,
        reason: routed?.reason ?? null,
        route: routed?.routeId ?? null,
        hops: routed === null ? cursor.hops : cursor.hops + 1,
        goal,
      },
      routed === null
        ? {via: 'start'}
        : {
            via: 'route',
            route: routed.routeId,
            reason: routed.reason,
            fingerprint: routed.fingerprint,
            traces: routed.traces,
          }
    );
  });
  return getRun(ctx, id);
}

/** Implements `Engine.pause`. */
export function pause(ctx: EngineContext, runId?: RunId): RunRow {
  const run = requireActive(ctx, runId);
  ctx.store.write(tx => {
    setRunStatus(ctx, tx, run, 'paused', 'Paused by a human.');
  });
  return getRun(ctx, run.id);
}

export function resume(ctx: EngineContext, runId?: RunId): RunRow {
  const run = resolveRun(ctx, runId);
  if (run.status !== 'paused') {
    throw new LooprigError(`Run ${run.id} is ${run.status}, not paused.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'Only a paused run can be resumed.',
    });
  }
  ctx.store.write(tx => {
    setRunStatus(ctx, tx, run, 'active', 'Resumed.');
  });
  return getRun(ctx, run.id);
}

/** Implements `Engine.abort`. */
export function abort(
  ctx: EngineContext,
  runId?: RunId,
  reason = 'Aborted by a human.'
): RunRow {
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LooprigError(`Run ${run.id} already ${run.status}.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'Only a live run can be aborted.',
    });
  }
  ctx.store.write(tx => {
    endRun(ctx, tx, run, 'aborted', reason);
  });
  return getRun(ctx, run.id);
}

/**
 * Implements `Engine.repin`: a human accepts, for one live run, a change to
 * what judges it. The run then continues under the policy, invariants and
 * custom gates as they are now. The loop itself cannot be re-pinned: a run's
 * position is only meaningful in the definition it started with.
 */
export function repin(
  ctx: EngineContext,
  runId?: RunId,
  action: HumanAction = {}
): {run: RunRow; changed: boolean} {
  assertHuman('accept a change to what judges a run');
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LooprigError(`Run ${run.id} already ${run.status}.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'Only a live run can be re-pinned.',
    });
  }
  const loop = requireLoop(ctx, run.loop);
  if (pinDrift(ctx, run, loop) === null && run.pins !== null) {
    return {run, changed: false};
  }
  const pins = currentPins(ctx, loop);
  ctx.store.write(tx => {
    tx.update(runs)
      .set({pins: canonicalJson(pins), updatedAt: nowIso()})
      .where(eq(runs.id, run.id))
      .run();
    emitHuman(
      ctx,
      tx,
      'run.repinned',
      {
        from: recordedPins(run),
        to: pins,
        by: action.by ?? 'human',
        note: action.note ?? null,
      },
      run.id
    );
  });
  return {run: getRun(ctx, run.id), changed: true};
}

export function enterPhase(
  ctx: EngineContext,
  tx: Tx,
  runId: RunId,
  phase: Phase,
  index: number,
  snapshot: PhaseSnapshot
): void {
  tx.update(runs)
    .set({
      phaseIndex: index,
      phase: phase.id,
      attempt: 0,
      updatedAt: nowIso(),
    })
    .where(eq(runs.id, runId))
    .run();
  emit(ctx, tx, 'phase.entered', {phase: phase.id, index, ...snapshot}, runId);
}

export function setRunStatus(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  status: RunStatus,
  reason: string
): void {
  tx.update(runs)
    .set({status, reason, updatedAt: nowIso()})
    .where(eq(runs.id, run.id))
    .run();
  emit(ctx, tx, RUN_STATUS_EVENT[status], {reason}, run.id);
}

export function endRun(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  status: 'completed' | 'failed' | 'aborted',
  reason: string
): void {
  const now = nowIso();
  tx.update(runs)
    .set({
      status,
      reason,
      endedAt: now,
      updatedAt: now,
      leaseOwner: null,
      leaseExpires: null,
    })
    .where(eq(runs.id, run.id))
    .run();
  emit(ctx, tx, RUN_STATUS_EVENT[status], {reason}, run.id);
  const cursor = findCursor(tx, run.cursorId);
  if (cursor?.runId === run.id) {
    moveCursor(
      ctx,
      tx,
      cursor,
      {status: 'idle', reason},
      {via: 'run-end', outcome: status}
    );
  }
}

/**
 * Records what a phase's gates will compare with: the hash of every file an
 * `unchanged` gate protects and, for a phase with a `scope` gate, how the
 * working tree stands.
 */
export function snapshotPhase(ctx: EngineContext, phase: Phase): PhaseSnapshot {
  const snapshots: Record<string, FileHashes> = {};
  let scoped = false;
  for (const gate of phase.gates) {
    if (gate.type === 'unchanged') {
      snapshots[gate.id] = hashFiles(ctx.root, gate.paths);
    }
    if (gate.type === 'scope') scoped = true;
  }
  // Taken only where a gate needs it: it costs a few git processes.
  return scoped ? {snapshots, tree: worktreeState(ctx.root)} : {snapshots};
}
