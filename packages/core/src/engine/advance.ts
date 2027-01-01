import * as path from 'node:path';

import {and, asc, desc, eq, gt} from 'drizzle-orm';
import {
  LilCaddieError,
  assertNever,
  canonicalJson,
  errorChain,
  newId,
  nowIso,
  sha256,
  toPosix,
  truncate,
  type RunId,
} from '@lilcaddie/shared';
import {tokensUsed} from '../activity/usage.js';
import {sendAfterRunEnd, sendAfterRunMoved} from '../forward/send.js';
import {assertTurn, recordPassed, type OnBehalf} from './roles.js';
import {type Loop, type Phase} from '../loop/definition.js';
import {
  blocks,
  evaluateGates,
  gateExec,
  type GateContext,
  type GateResult,
} from '../loop/gates.js';
import {
  decideAfterGates,
  TREE_MOVED_BUDGET_RULE,
  TREE_MOVED_RULE,
  type GateDecision,
} from '../loop/policy.js';
import {
  changedSince,
  worktreeState,
  type WorktreeState,
} from '../orchestrator/worktree.js';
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
  emit,
  findRun,
  getRun,
  isLive,
  keyedMemories,
  outputsFor,
  pendingDecisions,
  phaseAt,
  phaseEntry,
  positionOf,
  recordedPins,
  resolveRun,
  runEntryTree,
  type AdvanceResult,
  type EngineContext,
  type HeldAdvance,
  type JudgedTree,
} from './context.js';
import {syncCursorPhase} from './cursor.js';
import {
  evaluateInvariants,
  recordAcceptance,
  type Acceptance,
} from './invariants.js';
import {proposeLearnings} from './learning.js';
import {issuedThisVisit} from './instructions.js';
import {earlierFindings} from './review_findings.js';
import {
  freshnessFingerprint,
  movedBetween,
  namedMoved,
  withoutWritten,
} from './observe.js';
import {standardsAccess} from './standards.js';
import {
  endRun,
  enterPhase,
  evaluationsSinceApproval,
  lastApprovalSeq,
  setRunStatus,
  snapshotPhase,
} from './runs.js';
import {renderPhaseArtifacts} from './run_artifacts.js';
import {runAnchorBefore, signatureProblem} from './signing.js';
import {unconfirmedWaivers, waiversInForce} from './waivers.js';

interface Judgement {
  readonly results: readonly GateResult[];
  readonly acceptance: Acceptance | null;
  /** The working tree as the gates were about to judge it; null outside git. */
  readonly tree: WorktreeState | null;
  /** The files the gates said they wrote while they judged. */
  readonly wrote: ReadonlySet<string>;
}

const RUN_MOVED = 'Another process advanced this run first.';
const MAX_MOVED_NAMED = 5;
/** The longest basis kept with evidence that is cut: longer is no word a reader shows, and would crowd out the text, so it is cut to this. */
const MAX_CUT_BASIS_CHARS = 200;

function treeMoved(moved: readonly string[]): string {
  return `${namedMoved(moved, MAX_MOVED_NAMED)} changed while the gates ran, so the pass was not recorded: it would stand for files the gates did not judge. If another session is writing here, wait for it and advance again; if a command a gate runs writes files git does not ignore, ignore them.`;
}

async function judge(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): Promise<Judgement> {
  assertTrusted(ctx);
  renderPhaseArtifacts(ctx, run, phase);
  const tree = worktreeState(ctx.root);
  const wrote = new Set<string>();
  const before = await guardsOf(ctx, run, phase);
  const judged = await evaluateGates(
    gateContext(ctx, run, phase, wrote),
    phase.gates,
    ctx.gates
  );
  const results = judged.map(result => brokenBefore(before, result) ?? result);
  const invariants = evaluateInvariants(ctx, run);
  if (invariants === null) return {results, acceptance: null, tree, wrote};
  const early =
    before.invariants === null
      ? null
      : brokenBefore([before.invariants.result], invariants.result);
  if (early !== null) {
    return {results: [...results, early], acceptance: null, tree, wrote};
  }
  return {
    results: [...results, invariants.result],
    acceptance: invariants.acceptance,
    tree,
    wrote,
  };
}

interface Guards {
  readonly results: readonly GateResult[];
  readonly invariants: ReturnType<typeof evaluateInvariants>;
}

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

export async function assertGuardsHold(
  ctx: EngineContext,
  runId?: RunId
): Promise<void> {
  assertTrusted(ctx);
  const run = resolveRun(ctx, runId);
  if (run.status !== 'active') return;
  const {phase} = positionOf(ctx, run);
  const guards = await guardsOf(ctx, run, phase);
  const broken = [
    ...guards.results,
    ...(guards.invariants === null ? [] : [guards.invariants.result]),
  ].filter(blocks);
  const [first] = broken;
  if (first === undefined) return;
  throw new LilCaddieError(`Nothing was run: ${first.message}`, {
    code: 'E_INVALID_INPUT',
    hint: 'Put it right first. A command is observed only on a tree in which nothing the phase protects has been touched, so that its result cannot be of files that were changed for the run and restored after it.',
  });
}

export async function checkGates(
  ctx: EngineContext,
  runId?: RunId
): Promise<readonly GateResult[]> {
  const run = resolveRun(ctx, runId);
  // A run that has ended keeps the judgings it ended with: its evidence reads the last one of each gate.
  if (!isLive(run.status)) {
    throw new LilCaddieError(
      `Nothing was judged: run ${run.id} already ${run.status}.`,
      {
        code: 'E_NOT_ACTIVE',
        hint: 'Only a live run has gates to check. Read the status (loop_status, or `lilcaddie status`) and start a new run if there is more to do.',
      }
    );
  }
  const {loop, phase} = positionOf(ctx, run);
  const {results, acceptance, tree} = await judge(ctx, run, phase);
  ctx.store.write(tx => {
    // A run judged again or moved while these were judged has newer results, which these must not stand in front of.
    const now = findRun(tx, run.id);
    if (now?.iteration !== run.iteration || now.status !== run.status) return;
    recordGateResults(ctx, tx, run, loop, phase, results, tree);
    if (acceptance !== null) recordAcceptance(ctx, tx, run, acceptance);
  });
  return results;
}

function failureSignature(blocking: readonly GateResult[]): string {
  return sha256(
    canonicalJson(
      blocking.map(result => [
        result.gate,
        truncate(result.message, MAX_MESSAGE_CHARS),
      ])
    )
  ).slice(0, 16);
}

function earlierRepeats(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase,
  signature: string
): number {
  const limit = ctx.policy.stallAfter;
  if (limit <= 0) return 0;
  const {db} = ctx.store;
  const since = Math.max(
    phaseEntry(ctx, run.id, phase.id).seq,
    lastApprovalSeq(ctx.store.db, run.id)
  );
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

export async function advance(
  ctx: EngineContext,
  runId?: RunId,
  behalf?: OnBehalf
): Promise<AdvanceResult> {
  const advanced = await advanceRun(ctx, runId, behalf, true);
  if (advanced.outcome === 'held') {
    throw new LilCaddieError('A run advanced to spend was held.', {
      code: 'E_INVARIANT',
    });
  }
  return advanced;
}

/**
 * Advances the run where its gates let it go on without counting a failure:
 * all pass, or what fails waits on a person. A judgment that would count one
 * (a retry, a step back, an end) is held instead: its results are recorded,
 * and the run neither moves nor spends an attempt. For a pause the agent did
 * not mean as the end of its phase, such as a harness's stop.
 */
export async function advanceOrHold(
  ctx: EngineContext,
  runId?: RunId
): Promise<AdvanceResult | HeldAdvance> {
  return advanceRun(ctx, runId, undefined, false);
}

async function advanceRun(
  ctx: EngineContext,
  runId: RunId | undefined,
  behalf: OnBehalf | undefined,
  spend: boolean
): Promise<AdvanceResult | HeldAdvance> {
  const run = resolveRun(ctx, runId);
  if (run.status !== 'active') return {outcome: 'not-active', run};
  const {loop, phase} = positionOf(ctx, run);
  assertTurn(ctx, run, phase, behalf);
  const {results, acceptance, tree, wrote} = await judge(ctx, run, phase);
  const blocking = results.filter(blocks);
  const allPass = blocking.length === 0;
  // A pass stands for the files the gates judged: where they changed while the gates ran, it is not recorded.
  // Where git answered before the gates and not after, nothing shows a file moved, so the pass is recorded:
  // unlike an observation, it stores no fingerprint taken after the fact, and a gate that reads the tree asked git while judging.
  const moved = allPass ? (movedBetween(ctx, run.id, tree, wrote) ?? []) : [];
  if (moved.length > 0) {
    return movedAdvance(
      ctx,
      run,
      loop,
      phase,
      results,
      treeMoved(moved),
      spend
    );
  }
  const iteration = run.iteration + 1;
  const approvalGates = new Set(
    phase.gates.filter(gate => gate.type === 'approval').map(gate => gate.id)
  );
  const needsHuman = (result: GateResult): boolean =>
    approvalGates.has(result.gate);
  const awaitingApproval = !allPass && blocking.every(needsHuman);
  const unjudged =
    blocking.some(result => !result.evaluated) &&
    blocking.every(result => !result.evaluated || needsHuman(result));
  const attempt =
    allPass || awaitingApproval || unjudged ? run.attempt : run.attempt + 1;
  if (!spend && attempt !== run.attempt) {
    ctx.store.write(tx => {
      // As in checkGates: a run judged again or moved meanwhile has newer results.
      const now = findRun(tx, run.id);
      if (now?.iteration !== run.iteration || now.status !== run.status) return;
      recordGateResults(ctx, tx, run, loop, phase, results, tree);
      if (acceptance !== null) recordAcceptance(ctx, tx, run, acceptance);
    });
    return {outcome: 'held', run: getRun(ctx, run.id), results};
  }
  const signature = allPass ? null : failureSignature(blocking);
  const decision = decideAfterGates({
    allPass,
    awaitingApproval,
    unjudged,
    repeats:
      signature === null ? 0 : 1 + earlierRepeats(ctx, run, phase, signature),
    pendingApprovals: pendingDecisions(ctx, run.id).length,
    unconfirmedWaivers: unconfirmedWaivers(ctx.store.db, run.id),
    tokens:
      ctx.policy.maxTokens > 0 && !allPass
        ? tokensUsed(
            ctx.store.db,
            run.id,
            lastApprovalSeq(ctx.store.db, run.id)
          )
        : undefined,
    attempt,
    iteration: evaluationsSinceApproval(ctx.store.db, run.id) + 1,
    hasNextPhase: run.phaseIndex < loop.phases.length - 1,
    policy: ctx.policy,
    onFail: phase.onFail,
    maxIterations: loop.budget.maxIterations,
  });
  const destination = destinationOf(loop, run, decision);
  const snapshot =
    destination === null ? null : snapshotPhase(ctx, destination.phase);
  const entered = phaseEntry(ctx, run.id, phase.id).seq;

  const committed = ctx.store.write(tx => {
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
    recordGateResults(ctx, tx, run, loop, phase, results, tree);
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
    if (allPass) proposeLearnings(ctx, tx, run, loop, phase, results, entered);
    if (allPass) recordPassed(ctx, tx, run, loop, phase, behalf);
    switch (decision.action) {
      case 'advance':
      case 'goto':
        if (destination === null || snapshot === null) {
          throw new LilCaddieError(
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
  if (!committed) {
    return {outcome: 'concurrent', run: getRun(ctx, run.id), reason: RUN_MOVED};
  }
  // What follows the commit cannot undo it: a failure here is told beside the outcome, not in place of it.
  const warnings: string[] = [];
  const ended = decision.action === 'complete' || decision.action === 'abort';
  if (ended) {
    try {
      renderPhaseArtifacts(ctx, getRun(ctx, run.id), phase);
    } catch (error) {
      warnings.push(
        `The run's artifacts could not be written: ${errorChain(error)}`
      );
    }
  }
  const after = getRun(ctx, run.id);
  const outcome = OUTCOME_OF[decision.action];
  const event =
    outcome === 'escalated'
      ? 'waiting'
      : outcome === 'completed' || outcome === 'failed'
        ? outcome
        : null;
  if (event !== null) {
    try {
      await ctx.notify({
        event,
        project: path.basename(ctx.root),
        loop: loop.name,
        run: run.id,
      });
    } catch (error) {
      warnings.push(`No notice was sent: ${errorChain(error)}`);
    }
  }
  if (ended) warnings.push(...(await sendAfterRunEnd(ctx)));
  else if (decision.action !== 'retry') {
    warnings.push(...(await sendAfterRunMoved(ctx)));
  }
  return {
    outcome,
    run: after,
    from: phase.id,
    decision,
    results,
    ...(warnings.length === 0 ? {} : {warnings}),
  };
}

/**
 * An advance whose pass is not recorded because the files moved under the
 * gates. It still counts against the run's gate evaluations, so that a gate
 * whose own command moves the files hands the run to a person when the
 * budget is used up, where it would otherwise be judged without end. A pause
 * that spends nothing counts nothing.
 */
async function movedAdvance(
  ctx: EngineContext,
  run: RunRow,
  loop: Loop,
  phase: Phase,
  results: readonly GateResult[],
  reason: string,
  spend: boolean
): Promise<AdvanceResult> {
  const unrecorded = (why: string): AdvanceResult => ({
    outcome: 'concurrent',
    run: getRun(ctx, run.id),
    reason: why,
  });
  if (!spend) return unrecorded(reason);
  const used = evaluationsSinceApproval(ctx.store.db, run.id) + 1;
  const most = loop.budget.maxIterations ?? ctx.policy.maxIterations;
  const decision: GateDecision =
    used >= most
      ? {
          action: 'escalate',
          rule: TREE_MOVED_BUDGET_RULE,
          reason: `${reason} Gate evaluation budget used up (${used} of ${most} since the run started or was last approved).`,
        }
      : {action: 'retry', rule: TREE_MOVED_RULE, reason};
  const counted = ctx.store.write(tx => {
    const now = findRun(tx, run.id);
    if (now?.iteration !== run.iteration || now.status !== 'active') {
      return false;
    }
    // No gate result is recorded: each would be a pass of files the gates did not judge.
    recordPolicyDecision(ctx, tx, run, phase, decision, [], run.attempt, null);
    if (decision.action === 'escalate') {
      setRunStatus(ctx, tx, run, 'escalated', decision.reason);
    }
    return true;
  });
  if (!counted) return unrecorded(RUN_MOVED);
  if (decision.action !== 'escalate') return unrecorded(reason);
  const warnings: string[] = [];
  try {
    await ctx.notify({
      event: 'waiting',
      project: path.basename(ctx.root),
      loop: loop.name,
      run: run.id,
    });
  } catch (error) {
    warnings.push(`No notice was sent: ${errorChain(error)}`);
  }
  warnings.push(...(await sendAfterRunMoved(ctx)));
  return {
    outcome: 'escalated',
    run: getRun(ctx, run.id),
    from: phase.id,
    decision,
    results,
    ...(warnings.length === 0 ? {} : {warnings}),
  };
}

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

const MAX_JUDGED_APPROVALS = 200;

function evidenceIsRecorded(
  ctx: EngineContext,
  runId: RunId,
  kind: string,
  row: {
    readonly source: string;
    readonly command: string | null;
    readonly exitCode: number | null;
    readonly fingerprint: string | null;
    readonly weak: string | null;
    readonly method: string | null;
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
  const source = event.payload['source'] ?? 'reported';
  if (source !== row.source) return false;
  if (row.source !== 'observed') {
    return (
      (event.payload['method'] ?? null) === row.method &&
      (event.payload['weak'] ?? null) === row.weak
    );
  }
  return (
    event.payload['command'] === row.command &&
    event.payload['exitCode'] === row.exitCode &&
    (event.payload['fingerprint'] ?? null) === row.fingerprint
  );
}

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
        : signatureProblem(
            event,
            ctx.approvers,
            runAnchorBefore(ctx.store.db, run.id, event.seq)
          );
    if (unsigned !== null) {
      problems.push(
        `The approval by ${row.by} ${unsigned}, and this project accepts only approvals signed by an enrolled approver.`
      );
      continue;
    }
    const approved = event.payload['tree'];
    if (typeof approved === 'string') {
      now ??= {tree: freshnessFingerprint(ctx, run.id)};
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
  phase: Phase,
  written?: Set<string>
): GateContext {
  const {db} = ctx.store;
  const root = ctx.root;
  const entry = phaseEntry(ctx, run.id, phase.id);
  let fingerprint: {value: string | null} | undefined;
  const changedFrom = (tree: WorktreeState | null): string[] | null => {
    if (tree === null) return null;
    const changed = changedSince(root, tree);
    return changed === null ? null : withoutWritten(ctx, run.id, changed);
  };
  return {
    root,
    phase,
    waivers: waiversInForce(db, run.id),
    exec: gateExec(root, ctx.definitions),
    evidence: (kind, scope) =>
      db
        .select({
          id: evidence.id,
          source: evidence.source,
          command: evidence.command,
          exitCode: evidence.exitCode,
          fingerprint: evidence.fingerprint,
          weak: evidence.weak,
          method: evidence.method,
          eventSeq: evidence.eventSeq,
        })
        .from(evidence)
        .where(
          and(
            eq(evidence.runId, run.id),
            eq(evidence.kind, kind),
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
          method: row.method,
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
      fingerprint ??= {value: freshnessFingerprint(ctx, run.id)};
      return fingerprint.value;
    },
    changes: () => changedFrom(entry.tree),
    runChanges: () => changedFrom(runEntryTree(ctx, run.id)),
    memories: prefix => keyedMemories(db, prefix, run.id),
    instructions: () => issuedThisVisit(ctx, run, phase),
    earlierFindings: () => earlierFindings(db, run.id, phase.id),
    standards: () => standardsAccess(ctx, run.id),
    wrote: file => {
      written?.add(toPosix(path.relative(root, path.resolve(root, file))));
    },
  };
}

/**
 * A gate's evidence as its row keeps it. Evidence too long to keep whole is
 * kept cut, as JSON marked `cut` that keeps the `basis` the gate stated, cut
 * to `MAX_CUT_BASIS_CHARS` where it is longer: the residue and the report
 * read the basis from this row. The list of waivers and
 * a review's residue read the waivers a gate used from it too, so where the
 * evidence names them, those and their count are kept; otherwise the start of
 * the whole evidence is kept under `text`.
 */
function storedEvidence(evidence: GateResult['evidence']): string {
  const whole = canonicalJson(evidence);
  if (whole.length <= MAX_GATE_EVIDENCE_CHARS) return whole;
  const basis = evidence['basis'];
  const kept = {
    cut: true,
    // Cut with no mark: what is kept of it is no word a reader knows either, so the gate stays in the residue.
    ...(typeof basis === 'string'
      ? {basis: basis.slice(0, MAX_CUT_BASIS_CHARS)}
      : {}),
  };
  const used = evidence['waivers'];
  if (Array.isArray(used)) {
    const short = canonicalJson({
      ...kept,
      waivedCount: evidence['waivedCount'] ?? used.length,
      waivers: used,
    });
    if (short.length <= MAX_GATE_EVIDENCE_CHARS) return short;
  }
  const room =
    MAX_GATE_EVIDENCE_CHARS - canonicalJson({...kept, text: ''}).length;
  return canonicalJson({...kept, text: cutToFit(whole, room)});
}

/** The longest cut of `text` that takes at most `room` characters inside a JSON string. */
function cutToFit(text: string, room: number): string {
  // Escaping takes up to six characters for one, so the longest cut that fits is searched for.
  const fits = (max: number): boolean =>
    escapedLength(truncate(text, max)) <= room;
  let fitting = 0;
  let over = room + 1;
  while (over - fitting > 1) {
    const middle = Math.floor((fitting + over) / 2);
    if (fits(middle)) fitting = middle;
    else over = middle;
  }
  return truncate(text, fitting);
}

function escapedLength(text: string): number {
  return canonicalJson(text).length - '""'.length;
}

/** The commit the gates judged, and whether the tree held a change that was not committed; null for each where git could not say. */
function judgedTree(tree: WorktreeState | null): JudgedTree {
  return {
    head: tree?.head ?? null,
    dirty: tree === null ? null : Object.keys(tree.dirty).length > 0,
  };
}

export function recordGateResults(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  loop: Loop,
  phase: Phase,
  results: readonly GateResult[],
  tree: WorktreeState | null
): void {
  const event = emit(
    ctx,
    tx,
    'gates.evaluated',
    {
      loop: loop.name,
      phase: phase.id,
      // The pins the run was checked against before its gates ran, not read again: a gate's command may have changed a file since.
      pins: recordedPins(run),
      ...judgedTree(tree),
      results: results.map(r => ({
        gate: r.gate,
        pass: r.pass,
        evaluated: r.evaluated,
        enforced: r.enforced,
        // What a gate kept of a review document: a later visit is held to it, so it is in the ledger.
        ...(r.review === undefined ? {} : {review: r.review}),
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
        evidence: storedEvidence(result.evidence),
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
