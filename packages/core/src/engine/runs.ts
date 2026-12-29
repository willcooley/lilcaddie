import {and, count, eq, gt, max} from 'drizzle-orm';
import {
  LilCaddieError,
  canonicalJson,
  hashFiles,
  namedFew,
  newId,
  nowIso,
  oneLine,
  withoutSecrets,
  type RunId,
} from '@lilcaddie/shared';
import {queueRun} from '../forward/deliveries.js';
import {type Loop, type Phase} from '../loop/definition.js';
import {type FileHashes} from '../loop/gates.js';
import {headCommit, worktreeState} from '../orchestrator/worktree.js';
import {
  approvals,
  events,
  runs,
  type RunRow,
  type RunStatus,
} from '../store/schema.js';
import {type Conn, type Tx} from '../store/store.js';
import {
  MAIN_CURSOR,
  MEANING_NOT_A_FILE,
  RUN_STATUS_EVENT,
  assertHuman,
  assertReadyOrHuman,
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
  type Pins,
  type RoutedStart,
  type StartRunOptions,
} from './context.js';
import {moveCursor} from './cursor.js';
import {invariantBaseline} from './invariants.js';
import {ticketKeyIn} from './named_ticket.js';
import {emitHuman} from './signing.js';

const MAX_NAMED_NOT_FILES = 10;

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
  assertReadyOrHuman(ctx);
  const ticket =
    options.ticket === undefined ? undefined : ticketKeyIn(options.ticket);
  const cursorId = options.cursorId ?? MAIN_CURSOR;
  readCursor(ctx, cursorId);
  const first = phaseAt(loop, 0);
  const snapshots = snapshotPhase(ctx, first);
  const pins = currentPins(ctx, loop);
  assertMeaningFilesAreFiles(loop, pins, {
    refused: 'No run was started',
    hint: 'Name each file in `meaning`, or write a pattern such as "config/**" for the files of a folder.',
  });
  const invariants = invariantBaseline(ctx);
  const head = headCommit(ctx.root);
  const tree =
    snapshots.tree === undefined ? worktreeState(ctx.root) : snapshots.tree;
  const id = newId('run');
  ctx.store.write(tx => {
    const before = requireCursor(tx, cursorId);
    if (routed !== null && before.version !== routed.expectVersion) {
      throw new LilCaddieError(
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
        throw new LilCaddieError(
          `Run ${previous.id} (${previous.loop}) is still ${previous.status}.`,
          {
            code: 'E_RUN_LIVE',
            hint: 'Finish it: loop_status says what it needs. Only a human ends a run early, with `lilcaddie abort` or `lilcaddie start <loop> --force`.',
          }
        );
      }
      endRun(ctx, tx, previous, 'aborted', `Superseded by ${id}.`);
    }
    const cursor = requireCursor(tx, cursorId);
    const goal =
      options.goal === undefined ? cursor.goal : withoutSecrets(options.goal);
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
        ...(ticket === undefined ? {} : {ticket}),
        ...(ticket === undefined || options.ticketWords === undefined
          ? {}
          : {ticketWords: options.ticketWords}),
        harness: options.harness ?? null,
        pins,
        ...(invariants === null ? {} : {invariants}),
        ...(head === null ? {} : {head}),
        tree,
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

function assertMeaningFilesAreFiles(
  loop: Loop,
  pins: Pins,
  refusal: {readonly refused: string; readonly hint: string}
): void {
  const notFiles = Object.entries(pins.meaning ?? {})
    .filter(([, hash]) => hash === MEANING_NOT_A_FILE)
    .map(([file]) => `"${oneLine(file)}"`);
  if (notFiles.length === 0) return;
  throw new LilCaddieError(
    `${refusal.refused}: the meaning files of loop "${loop.name}" name ${namedFew(notFiles, MAX_NAMED_NOT_FILES)}, which ${notFiles.length === 1 ? 'is a folder or another thing that is' : 'are folders or other things that are'} not a file.`,
    {
      code: 'E_INVALID_DEFINITION',
      hint: refusal.hint,
    }
  );
}

export function pause(ctx: EngineContext, runId?: RunId): RunRow {
  const run = requireActive(ctx, runId);
  ctx.store.write(tx => {
    setRunStatus(ctx, tx, run, 'paused', 'Paused.');
  });
  return getRun(ctx, run.id);
}

export function resume(ctx: EngineContext, runId?: RunId): RunRow {
  const run = resolveRun(ctx, runId);
  if (run.status !== 'paused') {
    throw new LilCaddieError(`Run ${run.id} is ${run.status}, not paused.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'Only a paused run can be resumed.',
    });
  }
  ctx.store.write(tx => {
    setRunStatus(ctx, tx, run, 'active', 'Resumed.');
  });
  return getRun(ctx, run.id);
}

export function abort(
  ctx: EngineContext,
  runId?: RunId,
  reason = 'Aborted by a human.'
): RunRow {
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LilCaddieError(`Run ${run.id} already ${run.status}.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'Only a live run can be aborted.',
    });
  }
  ctx.store.write(tx => {
    endRun(ctx, tx, run, 'aborted', reason);
  });
  return getRun(ctx, run.id);
}

export function repin(
  ctx: EngineContext,
  runId?: RunId,
  action: HumanAction = {}
): {run: RunRow; changed: boolean} {
  assertHuman('accept a change to what judges a run');
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LilCaddieError(`Run ${run.id} already ${run.status}.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'Only a live run can be re-pinned.',
    });
  }
  const loop = requireLoop(ctx, run.loop);
  if (pinDrift(ctx, run, loop) === null && run.pins !== null) {
    return {run, changed: false};
  }
  const pins = currentPins(ctx, loop, {forRepin: true});
  assertMeaningFilesAreFiles(loop, pins, {
    refused: `Run ${run.id} was not repinned`,
    hint: 'A run is held only to files. Put the file back in the place of what stands there now, or a person aborts the run and starts a new one.',
  });
  ctx.store.write(tx => {
    const now = findRun(tx, run.id);
    if (now?.status !== run.status) throw runChanged(run, now);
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
      leaseOwner: null,
      leaseExpires: null,
      updatedAt: nowIso(),
    })
    .where(eq(runs.id, runId))
    .run();
  emit(ctx, tx, 'phase.entered', {phase: phase.id, index, ...snapshot}, runId);
  queueRun(ctx, tx, runId);
}

/**
 * Where in the ledger the run last entered a phase. Leaving a phase and
 * entering it again gives a new one; retrying the same phase does not.
 */
export function phaseEnteredSeq(conn: Conn, runId: RunId): number {
  return (
    conn
      .select({seq: max(events.seq)})
      .from(events)
      .where(and(eq(events.runId, runId), eq(events.kind, 'phase.entered')))
      .get()?.seq ?? 0
  );
}

/**
 * Where in the ledger the run was last approved, or 0. The run's budgets
 * count from it, so a person who lets a run go on gives it a fresh one.
 */
export function lastApprovalSeq(conn: Conn, runId: RunId): number {
  return (
    conn
      .select({seq: max(approvals.eventSeq)})
      .from(approvals)
      .where(eq(approvals.runId, runId))
      .get()?.seq ?? 0
  );
}

/** The gate evaluations since the run was last approved: what counts against its `maxIterations`. */
export function evaluationsSinceApproval(conn: Conn, runId: RunId): number {
  return (
    conn
      .select({made: count()})
      .from(events)
      .where(
        and(
          eq(events.runId, runId),
          eq(events.kind, 'decision.made'),
          gt(events.seq, lastApprovalSeq(conn, runId))
        )
      )
      .get()?.made ?? 0
  );
}

/**
 * Refuses a change made from a run read before its transaction, when the run
 * has since left that phase or that status: another process advanced,
 * paused, approved or ended it in between, and what was decided from the old
 * read no longer applies. `entered` is `phaseEnteredSeq` as it was read with
 * the run, so a run that left the phase and came back to it is refused too.
 */
export function assertRunAsRead(tx: Tx, run: RunRow, entered: number): void {
  const now = findRun(tx, run.id);
  if (
    now?.status === run.status &&
    now.phaseIndex === run.phaseIndex &&
    now.phase === run.phase &&
    phaseEnteredSeq(tx, run.id) === entered
  ) {
    return;
  }
  throw runChanged(run, now);
}

function runChanged(run: RunRow, now: RunRow | undefined): LilCaddieError {
  const where =
    now === undefined
      ? 'gone'
      : now.status !== run.status
        ? `${now.status}, not ${run.status}`
        : now.phase !== run.phase
          ? `in phase "${now.phase}", not "${run.phase}"`
          : `in phase "${now.phase}" again, having left it and come back`;
  return new LilCaddieError(
    `Run ${run.id} is now ${where}: it changed while this was being done, so nothing was changed.`,
    {
      code: 'E_CONCURRENT',
      hint: 'Another session or person got there first. Read the status again (loop_status, or `lilcaddie status`) and do it again if it still applies.',
    }
  );
}

/** Moves a run's status from the one it was read with; refuses if that is no longer its status. */
function swapStatus(
  tx: Tx,
  run: RunRow,
  values: Partial<typeof runs.$inferInsert>
): void {
  const changed = tx
    .update(runs)
    .set(values)
    .where(and(eq(runs.id, run.id), eq(runs.status, run.status)))
    .run();
  if (changed.changes !== 1) throw runChanged(run, findRun(tx, run.id));
}

export function setRunStatus(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  status: RunStatus,
  reason: string
): void {
  swapStatus(tx, run, {status, reason, updatedAt: nowIso()});
  emit(ctx, tx, RUN_STATUS_EVENT[status], {reason}, run.id);
  queueRun(ctx, tx, run.id);
}

export function endRun(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  status: 'completed' | 'failed' | 'aborted',
  reason: string
): void {
  const now = nowIso();
  swapStatus(tx, run, {
    status,
    reason,
    endedAt: now,
    updatedAt: now,
    leaseOwner: null,
    leaseExpires: null,
  });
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
  queueRun(ctx, tx, run.id);
}

export function snapshotPhase(ctx: EngineContext, phase: Phase): PhaseSnapshot {
  const snapshots: Record<string, FileHashes> = {};
  let scoped = false;
  for (const gate of phase.gates) {
    if (gate.type === 'unchanged') {
      snapshots[gate.id] = hashFiles(ctx.root, gate.paths);
    }
    if (gate.type === 'scope') scoped = true;
  }
  return scoped ? {snapshots, tree: worktreeState(ctx.root)} : {snapshots};
}
