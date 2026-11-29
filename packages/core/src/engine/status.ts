/**
 * The read-only view of where things stand, used by every interface that
 * reports status.
 */
import {and, desc, eq, gt} from 'drizzle-orm';

import {type Phase} from '../loop/definition.js';
import {approvals, type RunRow} from '../store/schema.js';

import {
  MAIN_CURSOR,
  findRun,
  lastResults,
  outputsFor,
  pendingDecisions,
  phaseEntry,
  pinDrift,
  readCursor,
  type EngineContext,
  type RunStatusView,
} from './context.js';
import {invariantView} from './invariants.js';

/**
 * The latest gate results, with approval gates brought up to date.
 *
 * Every other gate is only as fresh as its last evaluation, but an approval
 * is a recorded fact: once granted, saying "needs approval" would be wrong.
 */
function currentResults(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): ReturnType<typeof lastResults> {
  const results = lastResults(ctx, run, phase);
  const approvalGates = new Set(
    phase.gates.filter(gate => gate.type === 'approval').map(gate => gate.id)
  );
  if (!results.some(result => !result.pass && approvalGates.has(result.gate))) {
    return results;
  }
  const granted = ctx.store.db
    .select({by: approvals.by})
    .from(approvals)
    .where(
      and(
        eq(approvals.runId, run.id),
        eq(approvals.phase, phase.id),
        gt(approvals.eventSeq, phaseEntry(ctx, run.id, phase.id).seq)
      )
    )
    .orderBy(desc(approvals.id))
    .limit(1)
    .get();
  if (granted === undefined) return results;
  return results.map(result =>
    approvalGates.has(result.gate)
      ? {...result, pass: true, message: `Approved by ${granted.by}.`}
      : result
  );
}

/** Implements `Engine.status`. */
export function readStatus(
  ctx: EngineContext,
  cursorId = MAIN_CURSOR
): RunStatusView {
  const cursor = readCursor(ctx, cursorId);
  const run =
    cursor.runId === null
      ? null
      : (findRun(ctx.store.db, cursor.runId) ?? null);
  const loop = run === null ? null : (ctx.loops.get(run.loop) ?? null);
  // No phase is reported when the loop is gone or changed since the run
  // started: its phase index can no longer be trusted.
  let phase: Phase | null = null;
  if (run !== null && loop?.hash === run.loopHash) {
    phase = loop.phases[run.phaseIndex] ?? null;
  }
  return {
    cursor,
    run,
    loop,
    phase,
    drift:
      run === null || loop === null || phase === null
        ? null
        : pinDrift(ctx, run, loop),
    invariants: invariantView(ctx, run),
    lastResults:
      run === null || phase === null ? [] : currentResults(ctx, run, phase),
    outputs: run === null ? {} : outputsFor(ctx, run.id),
    pendingDecisions: run === null ? [] : pendingDecisions(ctx, run.id),
    maxAttempts: (phase?.onFail?.retry ?? ctx.policy.retry) + 1,
    maxIterations: loop?.budget.maxIterations ?? ctx.policy.maxIterations,
  };
}
