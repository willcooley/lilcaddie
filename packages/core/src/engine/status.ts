import {and, desc, eq, gt} from 'drizzle-orm';

import {type Phase} from '../loop/definition.js';
import {parsePayload} from '../store/ledger.js';
import {approvals, events, type RunRow} from '../store/schema.js';

import {
  MAIN_CURSOR,
  checkoutPreparedSchema,
  findRun,
  lastResults,
  outputsFor,
  pendingDecisions,
  phaseEntry,
  pinDrift,
  readCursor,
  type EngineContext,
  type NotReady,
  type RunStatusView,
} from './context.js';
import {invariantView} from './invariants.js';
import {earlierFindingsShown, NO_EARLIER_FINDINGS} from './review_findings.js';
import {turnOf} from './roles.js';
import {evaluationsSinceApproval} from './runs.js';

/**
 * The failure of this checkout's last preparation, while no run has started
 * after it. A record that cannot be read says nothing.
 */
function notReadyHere(ctx: EngineContext): NotReady | null {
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
    notReady: notReadyHere(ctx),
    invariants: invariantView(ctx, run),
    lastResults:
      run === null || phase === null ? [] : currentResults(ctx, run, phase),
    earlierFindings:
      run === null || phase === null
        ? NO_EARLIER_FINDINGS
        : earlierFindingsShown(ctx.store.db, run.id, phase.id),
    outputs: run === null ? {} : outputsFor(ctx, run.id),
    pendingDecisions: run === null ? [] : pendingDecisions(ctx, run.id),
    maxAttempts: (phase?.onFail?.retry ?? ctx.policy.retry) + 1,
    evaluations:
      run === null ? 0 : evaluationsSinceApproval(ctx.store.db, run.id),
    maxIterations: loop?.budget.maxIterations ?? ctx.policy.maxIterations,
    turn: run === null || phase === null ? null : turnOf(ctx, run, phase),
  };
}
