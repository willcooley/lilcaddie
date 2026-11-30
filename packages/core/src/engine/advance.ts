/**
 * The core step: evaluate a phase's gates, let the policy decide, and apply
 * the decision atomically.
 *
 * Gates run outside any transaction — they execute commands and take time —
 * and the outcome is committed with a compare-and-swap on the run's
 * iteration, so two processes advancing one run cannot both win.
 */
import {and, asc, desc, eq, gt, max} from 'drizzle-orm';
import {
  LooprigError,
  assertNever,
  canonicalJson,
  newId,
  nowIso,
  sha256,
  truncate,
  type RunId,
} from '@looprig/shared';
import {type Loop, type Phase} from '../loop/definition.js';
import {
  blocks,
  evaluateGates,
  execCommand,
  type GateContext,
  type GateResult,
} from '../loop/gates.js';
import {decideAfterGates, type GateDecision} from '../loop/policy.js';
import {changedSince} from '../orchestrator/worktree.js';
import {eventAt, parsePayload} from '../store/ledger.js';
import {
  approvals,
  artifacts,
  decisions,
  events,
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
  assertTrusted,
  currentPins,
  emit,
  getRun,
  keyedMemories,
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
import {
  evaluateInvariants,
  recordAcceptance,
  type Acceptance,
} from './invariants.js';
import {freshnessFingerprint, withoutWritten} from './observe.js';
import {endRun, enterPhase, setRunStatus, snapshotPhase} from './runs.js';
import {renderPhaseArtifacts} from './run_artifacts.js';
import {signatureProblem} from './signing.js';

/** Everything judged for a phase: its own gates, then the invariants. */
interface Judgement {
  readonly results: readonly GateResult[];
  /** A change to an invariant file that a break-glass allows, if any. */
  readonly acceptance: Acceptance | null;
}

/**
 * Judges a phase: renders its artifacts, evaluates its gates, and then the
 * project's invariants, which no loop file can leave out.
 */
async function judge(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): Promise<Judgement> {
  // Before a template is rendered or a gate is run: both are the
  // repository's own, and are run only once a person has agreed to them.
  assertTrusted(ctx);
  renderPhaseArtifacts(ctx, run, phase);
  // Before anything of the phase's is run. A command gate runs what the
  // agent wrote; were the files it may not touch looked at only afterwards,
  // a script could change one, pass, and put it back.
  const before = await guardsOf(ctx, run, phase);
  const judged = await evaluateGates(
    gateContext(ctx, run, phase),
    phase.gates,
    ctx.gates
  );
  // A guard that held afterwards and not before did not hold.
  const results = judged.map(result => brokenBefore(before, result) ?? result);
  const invariants = evaluateInvariants(ctx, run);
  if (invariants === null) return {results, acceptance: null};
  const early =
    before.invariants === null
      ? null
      : brokenBefore([before.invariants.result], invariants.result);
  if (early !== null) return {results: [...results, early], acceptance: null};
  return {
    results: [...results, invariants.result],
    acceptance: invariants.acceptance,
  };
}

/** The gates that say what may not have changed, and the invariants. */
interface Guards {
  readonly results: readonly GateResult[];
  readonly invariants: ReturnType<typeof evaluateInvariants>;
}

/** A phase's guards, judged now: its `protect` and `allow`, and the invariants. */
async function guardsOf(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): Promise<Guards> {
  const guards = phase.gates.filter(
    gate => gate.type === 'unchanged' || gate.type === 'scope'
  );
  return {
    results:
      guards.length === 0
        ? []
        : await evaluateGates(gateContext(ctx, run, phase), guards, ctx.gates),
    invariants: evaluateInvariants(ctx, run),
  };
}

/**
 * The earlier result of a guard, when it failed then and passes now: what
 * it guards was changed while the phase's own commands ran, and restored.
 * Null when the later result stands.
 */
function brokenBefore(
  before: Guards | readonly GateResult[],
  after: GateResult
): GateResult | null {
  const earlier = ('results' in before ? before.results : before).find(
    result => result.gate === after.gate
  );
  if (earlier === undefined || earlier.pass || !after.pass) return null;
  return {
    ...earlier,
    message: `${earlier.message}\nThis was so before the phase's commands ran, and no longer is: what they ran put it back. A check that is only met afterwards is not met.`,
  };
}

/**
 * Refuses when a file the current phase may not touch has been touched:
 * before looprig runs a command for the agent, whose result would otherwise
 * be of a tree the command itself could put back in order.
 *
 * @throws LooprigError `E_INVALID_INPUT` naming what was changed.
 */
export async function assertGuardsHold(
  ctx: EngineContext,
  runId?: RunId
): Promise<void> {
  assertTrusted(ctx);
  const run = resolveRun(ctx, runId);
  // Not active: what is asked next says so, in its own words.
  if (run.status !== 'active') return;
  const {phase} = positionOf(ctx, run);
  const guards = await guardsOf(ctx, run, phase);
  const broken = [
    ...guards.results,
    ...(guards.invariants === null ? [] : [guards.invariants.result]),
  ].filter(blocks);
  const [first] = broken;
  if (first === undefined) return;
  throw new LooprigError(`Nothing was run: ${first.message}`, {
    code: 'E_INVALID_INPUT',
    hint: 'Put it right first. A command is observed only on a tree in which nothing the phase protects has been touched, so that its result cannot be of files that were changed for the run and restored after it.',
  });
}

/** Implements `Engine.checkGates`. */
export async function checkGates(
  ctx: EngineContext,
  runId?: RunId
): Promise<readonly GateResult[]> {
  const run = resolveRun(ctx, runId);
  const {loop, phase} = positionOf(ctx, run);
  const {results, acceptance} = await judge(ctx, run, phase);
  ctx.store.write(tx => {
    recordGateResults(ctx, tx, run, loop, phase, results);
    if (acceptance !== null) recordAcceptance(ctx, tx, run, acceptance);
  });
  return results;
}

/**
 * Identifies how an evaluation failed: which gates block the phase, and with
 * what messages. Two evaluations with the same signature failed identically.
 */
function failureSignature(blocking: readonly GateResult[]): string {
  return sha256(
    canonicalJson(
      blocking.map(result => [
        result.gate,
        // As it is stored, so a long message compares equal to itself.
        truncate(result.message, MAX_MESSAGE_CHARS),
      ])
    )
  ).slice(0, 16);
}

/**
 * How many of the policy's most recent decisions in this phase, back from
 * the latest, recorded this same failure. Counted since the phase was
 * entered or a human last approved the run, whichever is later: an approval
 * is a fresh start.
 */
function earlierRepeats(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase,
  signature: string
): number {
  const limit = ctx.policy.stallAfter;
  if (limit <= 0) return 0;
  const {db} = ctx.store;
  const approved =
    db
      .select({seq: max(approvals.eventSeq)})
      .from(approvals)
      .where(eq(approvals.runId, run.id))
      .get()?.seq ?? 0;
  const since = Math.max(phaseEntry(ctx, run.id, phase.id).seq, approved);
  const recent = db
    .select({payload: events.payload})
    .from(events)
    .where(
      and(
        eq(events.runId, run.id),
        eq(events.kind, 'decision.made'),
        gt(events.seq, since)
      )
    )
    .orderBy(desc(events.seq))
    .limit(limit)
    .all();
  let repeats = 0;
  for (const row of recent) {
    if (parsePayload(row.payload)['signature'] !== signature) break;
    repeats++;
  }
  return repeats;
}

/** Implements `Engine.advance`. */
export async function advance(
  ctx: EngineContext,
  runId?: RunId
): Promise<AdvanceResult> {
  const run = resolveRun(ctx, runId);
  if (run.status !== 'active') return {outcome: 'not-active', run};
  const {loop, phase} = positionOf(ctx, run);
  const {results, acceptance} = await judge(ctx, run, phase);
  // A gate in observe mode is recorded and never blocks.
  const blocking = results.filter(blocks);
  const allPass = blocking.length === 0;
  const iteration = run.iteration + 1;
  const approvalGates = new Set(
    phase.gates.filter(gate => gate.type === 'approval').map(gate => gate.id)
  );
  const needsHuman = (result: GateResult): boolean =>
    approvalGates.has(result.gate);
  const awaitingApproval = !allPass && blocking.every(needsHuman);
  // Like an approval, a gate that could not be judged is not something the
  // agent can change by doing the work again.
  const unjudged =
    blocking.some(result => !result.evaluated) &&
    blocking.every(result => !result.evaluated || needsHuman(result));
  // Waiting for a human is not a failed attempt at the work.
  const attempt =
    allPass || awaitingApproval || unjudged ? run.attempt : run.attempt + 1;
  const signature = allPass ? null : failureSignature(blocking);
  const decision = decideAfterGates({
    allPass,
    awaitingApproval,
    unjudged,
    repeats:
      signature === null ? 0 : 1 + earlierRepeats(ctx, run, phase, signature),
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
  const snapshot =
    destination === null ? null : snapshotPhase(ctx, destination.phase);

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
    if (acceptance !== null) recordAcceptance(ctx, tx, run, acceptance);
    recordPolicyDecision(
      ctx,
      tx,
      run,
      phase,
      decision,
      results,
      attempt,
      signature
    );
    switch (decision.action) {
      case 'advance':
      case 'goto':
        if (destination === null || snapshot === null) {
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
          snapshot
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

/** Most approvals of one phase a gate looks at (ENGINEERING.md D10). */
const MAX_JUDGED_APPROVALS = 200;

/**
 * Whether an evidence row is what the ledger recorded. The row is what a
 * gate reads, and nothing guards the table it is in: a row counts only when
 * the event it names is evidence of this kind for this run and says the same
 * about where it came from and what looprig saw.
 */
function evidenceIsRecorded(
  ctx: EngineContext,
  runId: RunId,
  kind: string,
  row: {
    readonly source: string;
    readonly command: string | null;
    readonly exitCode: number | null;
    readonly fingerprint: string | null;
    readonly eventSeq: number;
  }
): boolean {
  const event = eventAt(ctx.store.db, row.eventSeq);
  if (
    event?.kind !== 'evidence.added' ||
    event.runId !== runId ||
    event.payload['kind'] !== kind
  ) {
    return false;
  }
  // Evidence an agent reported carries no source in its event.
  const source = event.payload['source'] ?? 'reported';
  if (source !== row.source) return false;
  if (row.source !== 'observed') return true;
  return (
    event.payload['command'] === row.command &&
    event.payload['exitCode'] === row.exitCode &&
    (event.payload['fingerprint'] ?? null) === row.fingerprint
  );
}

/**
 * The approvals of a phase that count, and why the others do not.
 *
 * An approval counts when the ledger holds it: the row names an
 * `approval.granted` event of this run and phase, by the same person. Where
 * the project enrolls approvers it must also be signed by one of them, here
 * and now, not only when someone later runs a conformance check.
 */
function judgedApprovals(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase,
  since: number
): {counted: Array<{id: number; by: string}>; problems: string[]} {
  const rows = ctx.store.db
    .select({
      id: approvals.id,
      by: approvals.by,
      eventSeq: approvals.eventSeq,
    })
    .from(approvals)
    .where(
      and(
        eq(approvals.runId, run.id),
        eq(approvals.phase, phase.id),
        gt(approvals.eventSeq, since)
      )
    )
    .orderBy(asc(approvals.id))
    .limit(MAX_JUDGED_APPROVALS)
    .all();
  const counted: Array<{id: number; by: string}> = [];
  const problems: string[] = [];
  // Taken once, and only if an approval names a tree: it costs git calls.
  let now: {tree: string | null} | undefined;
  for (const row of rows) {
    const event = eventAt(ctx.store.db, row.eventSeq);
    if (
      event?.kind !== 'approval.granted' ||
      event.runId !== run.id ||
      event.payload['phase'] !== phase.id ||
      event.payload['by'] !== row.by
    ) {
      problems.push(
        `The approval by ${row.by} is not in the ledger as it is in the store, so it does not count.`
      );
      continue;
    }
    const unsigned =
      ctx.approvers.length === 0
        ? null
        : signatureProblem(event, ctx.approvers);
    if (unsigned !== null) {
      problems.push(
        `The approval by ${row.by} ${unsigned}, and this project accepts only approvals signed by an enrolled approver.`
      );
      continue;
    }
    // An approval is of the work as the person saw it. One given before
    // files were changed is not an approval of the files as they are now.
    const approved = event.payload['tree'];
    if (typeof approved === 'string') {
      now ??= {tree: freshnessFingerprint(ctx)};
      if (now.tree !== approved) {
        problems.push(
          `The approval by ${row.by} was of the working tree as it stood then, and files have changed since. Say what changed and end your turn: a person looks again and approves what is there now.`
        );
        continue;
      }
    }
    counted.push({id: row.id, by: row.by});
  }
  return {counted, problems};
}

export function gateContext(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): GateContext {
  const {db} = ctx.store;
  const root = ctx.root;
  const entry = phaseEntry(ctx, run.id, phase.id);
  // Asking git costs several processes, and more than one gate may ask.
  let fingerprint: {value: string | null} | undefined;
  return {
    root,
    phase,
    exec: (command, options) => execCommand(root, command, options),
    evidence: (kind, scope) =>
      db
        .select({
          id: evidence.id,
          source: evidence.source,
          command: evidence.command,
          exitCode: evidence.exitCode,
          fingerprint: evidence.fingerprint,
          weak: evidence.weak,
          eventSeq: evidence.eventSeq,
        })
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
        .all()
        .filter(row => evidenceIsRecorded(ctx, run.id, kind, row))
        .map(row => ({
          id: row.id,
          source: row.source,
          command: row.command,
          exitCode: row.exitCode,
          fingerprint: row.fingerprint,
          weak: row.weak,
        })),
    outputs: () => outputsFor(ctx, run.id),
    approvals: () => judgedApprovals(ctx, run, phase, entry.seq).counted,
    approvalProblems: () =>
      judgedApprovals(ctx, run, phase, entry.seq).problems,
    artifact: name =>
      db
        .select({path: artifacts.path, sha256: artifacts.sha256})
        .from(artifacts)
        .where(and(eq(artifacts.runId, run.id), eq(artifacts.name, name)))
        .orderBy(desc(artifacts.id))
        .limit(1)
        .get() ?? null,
    phaseSnapshot: () => entry.snapshots,
    fingerprint: () => {
      fingerprint ??= {value: freshnessFingerprint(ctx)};
      return fingerprint.value;
    },
    changes: () => {
      if (entry.tree === null) return null;
      const changed = changedSince(root, entry.tree);
      // What looprig rendered itself is not the agent's change.
      return changed === null ? null : withoutWritten(ctx, changed);
    },
    memories: prefix => keyedMemories(db, prefix, run.id),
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
      // What did the judging, beside the loop the run already names: the
      // policy and the custom gate files, as hashes.
      pins: currentPins(ctx, loop),
      results: results.map(r => ({
        gate: r.gate,
        pass: r.pass,
        evaluated: r.evaluated,
        enforced: r.enforced,
      })),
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
        evaluated: result.evaluated,
        enforced: result.enforced,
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
  attempt: number,
  signature: string | null
): void {
  const id = newId('decision');
  const failing = results.filter(blocks).map(r => r.gate);
  const event = emit(
    ctx,
    tx,
    'decision.made',
    {
      id,
      source: 'policy',
      phase: phase.id,
      attempt,
      failing,
      signature,
      ...decision,
    },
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
