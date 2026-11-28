/**
 * The cursor: the one pointer to "where are we".
 *
 * It is moved only by compare-and-swap on its version, and every move is a
 * ledger event. Depends on `context` only.
 */
import {and, eq} from 'drizzle-orm';
import {LooprigError, nowIso, type RunId} from '@looprig/shared';
import {type EventPayload} from '../store/ledger.js';
import {cursors, type CursorRow} from '../store/schema.js';
import {type Tx} from '../store/store.js';
import {
  MAIN_CURSOR,
  emit,
  findCursor,
  findRun,
  isLive,
  readCursor,
  requireCursor,
  type EngineContext,
} from './context.js';

/**
 * Moves the cursor by compare-and-swap on its version, and records the move.
 *
 * @throws LooprigError `E_CURSOR_CONFLICT` if it moved since `from` was read.
 */
export function moveCursor(
  ctx: EngineContext,
  tx: Tx,
  from: CursorRow,
  patch: Partial<
    Pick<
      CursorRow,
      | 'epoch'
      | 'status'
      | 'loop'
      | 'runId'
      | 'phase'
      | 'route'
      | 'goal'
      | 'hops'
      | 'reason'
    >
  >,
  details: EventPayload
): CursorRow {
  const moved = tx
    .update(cursors)
    .set({...patch, version: from.version + 1, updatedAt: nowIso()})
    .where(and(eq(cursors.id, from.id), eq(cursors.version, from.version)))
    .run();
  if (moved.changes !== 1) {
    throw new LooprigError(
      `Cursor "${from.id}" moved underneath this operation (expected version ${from.version}).`,
      {
        code: 'E_CURSOR_CONFLICT',
        hint: 'Another process advanced it. Read the status again and retry.',
      }
    );
  }
  const to: CursorRow = {...from, ...patch, version: from.version + 1};
  emit(
    ctx,
    tx,
    'cursor.moved',
    {
      cursor: to.id,
      epoch: to.epoch,
      version: to.version,
      from: {
        status: from.status,
        loop: from.loop,
        run: from.runId,
        phase: from.phase,
      },
      to: {status: to.status, loop: to.loop, run: to.runId, phase: to.phase},
      ...details,
    },
    to.runId
  );
  return to;
}

export function syncCursorPhase(
  ctx: EngineContext,
  tx: Tx,
  runId: RunId,
  phase: string
): void {
  const run = findRun(tx, runId);
  if (run === undefined) return;
  const cursor = findCursor(tx, run.cursorId);
  if (cursor?.runId === runId) {
    moveCursor(ctx, tx, cursor, {phase}, {via: 'phase'});
  }
}

/** Implements `Engine.resetCursor`. */
export function resetCursor(
  ctx: EngineContext,
  options: {cursorId?: string; goal?: string} = {}
): CursorRow {
  const cursorId = options.cursorId ?? MAIN_CURSOR;
  readCursor(ctx, cursorId);
  return ctx.store.write(tx => {
    const cursor = requireCursor(tx, cursorId);
    const run = cursor.runId === null ? undefined : findRun(tx, cursor.runId);
    if (run !== undefined && isLive(run.status)) {
      throw new LooprigError(`Run ${run.id} is still ${run.status}.`, {
        code: 'E_RUN_LIVE',
        hint: 'Finish or abort it before resetting the cursor.',
      });
    }
    return moveCursor(
      ctx,
      tx,
      cursor,
      {
        epoch: cursor.epoch + 1,
        status: 'idle',
        loop: null,
        runId: null,
        phase: null,
        route: null,
        hops: 0,
        reason: null,
        goal: options.goal ?? null,
      },
      {via: 'reset'}
    );
  });
}
