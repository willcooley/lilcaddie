import {and, desc, eq, gt} from 'drizzle-orm';

import {waitingRecords} from '../forward/send.js';
import {type Phase} from '../loop/definition.js';
import {approvals, type RunRow} from '../store/schema.js';

import {
  MAIN_CURSOR,
  findRun,
  lastResults,
  notReadyHere,
  outputsFor,
  pendingDecisions,
  phaseEntry,
  pinDrift,
  readCursor,
  type EngineContext,
  type RunStatusView,
} from './context.js';
import {invariantView} from './invariants.js';
import {NO_TICKET, namedTicket} from './named_ticket.js';
import {personRequests} from './person_requests.js';
import {websitePhones} from './phone.js';
import {earlierFindingsShown, NO_EARLIER_FINDINGS} from './review_findings.js';
import {turnOf} from './roles.js';
import {evaluationsSinceApproval} from './runs.js';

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
    ...(run === null ? NO_TICKET : namedTicket(ctx, run.id)),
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
    phones: websitePhones(ctx.approvers).map(({name}) => name),
    maxAttempts: (phase?.onFail?.retry ?? ctx.policy.retry) + 1,
    evaluations:
      run === null ? 0 : evaluationsSinceApproval(ctx.store.db, run.id),
    maxIterations: loop?.budget.maxIterations ?? ctx.policy.maxIterations,
    turn: run === null || phase === null ? null : turnOf(ctx, run, phase),
    waitingRecords: waitingRecords(ctx),
    // Nothing waits on a drafted lesson, and there may be many.
    personRequests: personRequests(ctx.store.db).filter(
      request => request.kind !== 'lesson'
    ),
  };
}
