/**
 * The core step: evaluate a phase's gates, let the policy decide, and apply
 * the decision atomically.
 *
 * Gates run outside any transaction — they execute commands and take time —
 * and the outcome is committed with a compare-and-swap on the run's
 * iteration, so two processes advancing one run cannot both win.
 */
import {and, asc, desc, eq, gt} from 'drizzle-orm';
import {
  LooprigError,
  assertNever,
  canonicalJson,
  newId,
  nowIso,
  truncate,
  type RunId,
} from '@looprig/shared';
import {type Loop, type Phase} from '../loop/definition.js';
import {
  evaluateGates,
  execCommand,
  type GateContext,
  type GateResult,
} from '../loop/gates.js';
import {decideAfterGates, type GateDecision} from '../loop/policy.js';
import {
  approvals,
  artifacts,
  decisions,
  evidence,
  gateResults,
  runs,
  type RunRow,
} from '../store/schema.js';
import {type Tx} from '../store/store.js';
import {
  MAX_GATE_EVIDENCE_CHARS,
  MAX_MESSAGE_CHARS,
  OUTCOME_OF,
  emit,
  getRun,
  outputsFor,
  pendingDecisions,
  phaseAt,
  phaseEntry,
  positionOf,
  resolveRun,
  type AdvanceResult,
  type EngineContext,
} from './context.js';
import {syncCursorPhase} from './cursor.js';
import {endRun, enterPhase, setRunStatus, snapshotPhase} from './runs.js';
import {renderPhaseArtifacts} from './run_artifacts.js';

/** Implements `Engine.checkGates`. */
export async function checkGates(
  ctx: EngineContext,
  runId?: RunId
): Promise<readonly GateResult[]> {
  const run = resolveRun(ctx, runId);
  const {loop, phase} = positionOf(ctx, run);
  renderPhaseArtifacts(ctx, run, phase);
  const results = await evaluateGates(
    gateContext(ctx, run, phase),
    phase.gates,
    ctx.gates
  );
  ctx.store.write(tx => {
    recordGateResults(ctx, tx, run, loop, phase, results);
  });
  return results;
}

/** Implements `Engine.advance`. */
export async function advance(
  ctx: EngineContext,
  runId?: RunId
): Promise<AdvanceResult> {
  const run = resolveRun(ctx, runId);
  if (run.status !== 'active') return {outcome: 'not-active', run};
  const {loop, phase} = positionOf(ctx, run);
  renderPhaseArtifacts(ctx, run, phase);
  const results = await evaluateGates(
    gateContext(ctx, run, phase),
    phase.gates,
    ctx.gates
  );
  const allPass = results.every(result => result.pass);
  const iteration = run.iteration + 1;
  const approvalGates = new Set(
    phase.gates.filter(gate => gate.type === 'approval').map(gate => gate.id)
  );
  const awaitingApproval =
    !allPass &&
    results.every(result => result.pass || approvalGates.has(result.gate));
  // Waiting for a human is not a failed attempt at the work.
  const attempt = allPass || awaitingApproval ? run.attempt : run.attempt + 1;
  const decision = decideAfterGates({
    allPass,
    awaitingApproval,
    pendingApprovals: pendingDecisions(ctx, run.id).length,
    attempt,
    iteration,
    hasNextPhase: run.phaseIndex < loop.phases.length - 1,
    policy: ctx.policy,
    onFail: phase.onFail,
    maxIterations: loop.budget.maxIterations,
  });
  // Resolve the destination and hash its protected files before the lock.
  const destination = destinationOf(loop, run, decision);
  const snapshots =
    destination === null ? {} : snapshotPhase(ctx, destination.phase);

  const committed = ctx.store.write(tx => {
    // Compare-and-swap: only the process that still sees the iteration it
    // evaluated against may record a result.
    const claimed = tx
      .update(runs)
      .set({iteration, attempt, updatedAt: nowIso()})
      .where(
        and(
          eq(runs.id, run.id),
          eq(runs.iteration, run.iteration),
          eq(runs.status, 'active')
        )
      )
      .run();
    if (claimed.changes !== 1) return false;
    recordGateResults(ctx, tx, run, loop, phase, results);
    recordPolicyDecision(ctx, tx, run, phase, decision, results, attempt);
    switch (decision.action) {
      case 'advance':
      case 'goto':
        if (destination === null) {
          throw new LooprigError(
            `Decision "${decision.action}" has no destination phase.`,
            {code: 'E_INVARIANT'}
          );
        }
        enterPhase(
          ctx,
          tx,
          run.id,
          destination.phase,
          destination.index,
          snapshots
        );
        syncCursorPhase(ctx, tx, run.id, destination.phase.id);
        break;
      case 'complete':
        endRun(ctx, tx, run, 'completed', decision.reason);
        break;
      case 'retry':
        break;
      case 'escalate':
        setRunStatus(ctx, tx, run, 'escalated', decision.reason);
        break;
      case 'abort':
        endRun(ctx, tx, run, 'failed', decision.reason);
        break;
      default:
        assertNever(decision, 'gate decision');
    }
    return true;
  });
  if (!committed) return {outcome: 'concurrent', run: getRun(ctx, run.id)};
  if (decision.action === 'complete' || decision.action === 'abort') {
    // The artifacts were rendered before the gates were judged, so they
    // still describe a run in progress. Render them once more now that the
    // run has ended, so a report records how its own run finished.
    renderPhaseArtifacts(ctx, getRun(ctx, run.id), phase);
  }
  const after = getRun(ctx, run.id);
  return {
    outcome: OUTCOME_OF[decision.action],
    run: after,
    from: phase.id,
    decision,
    results,
  };
}

/** Where a decision sends the run, or null if it stays or ends. */
export function destinationOf(
  loop: Loop,
  run: RunRow,
  decision: GateDecision
): {phase: Phase; index: number} | null {
  if (decision.action === 'advance') {
    const index = run.phaseIndex + 1;
    return {phase: phaseAt(loop, index), index};
  }
  if (decision.action === 'goto') {
    const index = loop.phases.findIndex(p => p.id === decision.target);
    return {phase: phaseAt(loop, index), index};
  }
  return null;
}

export function gateContext(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): GateContext {
  const {db} = ctx.store;
  const root = ctx.root;
  const entry = phaseEntry(ctx, run.id, phase.id);
  return {
    root,
    phase,
    exec: (command, options) => execCommand(root, command, options),
    evidence: (kind, scope) =>
      db
        .select({id: evidence.id})
        .from(evidence)
        .where(
          and(
            eq(evidence.runId, run.id),
            eq(evidence.kind, kind),
            // "phase" means: since the run last entered this phase.
            gt(evidence.eventSeq, scope === 'phase' ? entry.seq : 0)
          )
        )
        .orderBy(asc(evidence.id))
        .all(),
    outputs: () => outputsFor(ctx, run.id),
    approvals: () =>
      db
        .select({id: approvals.id, by: approvals.by})
        .from(approvals)
        .where(
          and(
            eq(approvals.runId, run.id),
            eq(approvals.phase, phase.id),
            gt(approvals.eventSeq, entry.seq)
          )
        )
        .orderBy(asc(approvals.id))
        .all(),
    artifact: name =>
      db
        .select({path: artifacts.path, sha256: artifacts.sha256})
        .from(artifacts)
        .where(and(eq(artifacts.runId, run.id), eq(artifacts.name, name)))
        .orderBy(desc(artifacts.id))
        .limit(1)
        .get() ?? null,
    phaseSnapshot: () => entry.snapshots,
  };
}

export function recordGateResults(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  loop: Loop,
  phase: Phase,
  results: readonly GateResult[]
): void {
  const event = emit(
    ctx,
    tx,
    'gates.evaluated',
    {
      loop: loop.name,
      phase: phase.id,
      results: results.map(r => ({gate: r.gate, pass: r.pass})),
    },
    run.id
  );
  for (const result of results) {
    tx.insert(gateResults)
      .values({
        runId: run.id,
        phase: phase.id,
        attempt: run.attempt,
        gate: result.gate,
        pass: result.pass,
        message: truncate(result.message, MAX_MESSAGE_CHARS),
        evidence: truncate(
          canonicalJson(result.evidence),
          MAX_GATE_EVIDENCE_CHARS
        ),
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
  }
}

export function recordPolicyDecision(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  phase: Phase,
  decision: GateDecision,
  results: readonly GateResult[],
  attempt: number
): void {
  const id = newId('decision');
  const failing = results.filter(r => !r.pass).map(r => r.gate);
  const event = emit(
    ctx,
    tx,
    'decision.made',
    {id, source: 'policy', phase: phase.id, attempt, failing, ...decision},
    run.id
  );
  tx.insert(decisions)
    .values({
      id,
      runId: run.id,
      phase: phase.id,
      source: 'policy',
      question: `After gates on "${phase.id}" (attempt ${attempt})`,
      chosen:
        decision.action === 'goto'
          ? `goto:${decision.target}`
          : decision.action,
      options: canonicalJson(Object.keys(OUTCOME_OF)),
      rationale:
        failing.length > 0
          ? `${decision.reason} Failing: ${failing.join(', ')}.`
          : decision.reason,
      reversibility: 'two-way',
      confidence: 1,
      status: 'applied',
      rule: decision.rule,
      eventSeq: event.seq,
      createdAt: event.createdAt,
    })
    .run();
}
