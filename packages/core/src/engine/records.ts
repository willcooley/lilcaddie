import {eq} from 'drizzle-orm';
import {
  LilCaddieError,
  UNCHECKED_TEXT,
  canonicalJson,
  newId,
  nowIso,
  truncate,
  withoutSecrets,
  type DecisionId,
  type RunId,
} from '@lilcaddie/shared';
import {checkOutput} from '../loop/definition.js';
import {classifyDecision, type DecisionClass} from '../loop/policy.js';
import {memoryInputSchema, writeMemory} from '../memory/memory.js';
import {
  approvals,
  decisions,
  evidence,
  outputs,
  runs,
  type DecisionRow,
  type EvidenceMethod,
  type RunRow,
} from '../store/schema.js';
import {type EventPayload, type LedgerEvent} from '../store/ledger.js';
import {type Tx} from '../store/store.js';
import {
  MAX_CHOICE_CHARS,
  MAX_DECISION_MEMORY_CHARS,
  MAX_EVIDENCE_DATA_CHARS,
  MAX_SUMMARY_CHARS,
  assertHuman,
  decisionInputSchema,
  emit,
  evidenceInputSchema,
  findRun,
  getRun,
  isLive,
  parseInput,
  pendingDecisionsIn,
  positionOf,
  prCommentedSchema,
  requireActive,
  resolveRun,
  type DecisionInput,
  type EngineContext,
  type EvidenceInput,
  type HumanAction,
  type PrCommented,
} from './context.js';
import {keepLearning} from './learning.js';
import {
  REVIEW_KIND,
  caveatOf,
  checksResidue,
  residueShownThisVisit,
  type Residue,
} from './residue.js';
import {retireOnApproval} from './retirement.js';
import {freshnessFingerprint} from './observe.js';
import {
  assertRunAsRead,
  phaseEnteredSeq,
  setRunStatus,
  snapshotPhase,
} from './runs.js';
import {
  emitHuman,
  signedMessage,
  signingAnchor,
  withRunHistory,
} from './signing.js';
import {assertTurn} from './roles.js';

/** What recording a piece of evidence answers with. */
export interface EvidenceAdded {
  readonly id: number;
  readonly seq: number;
  /** How the recorder says it was made, or null when they did not say. */
  readonly method: EvidenceMethod | null;
  /** The caveat the record carries for its method, or null. */
  readonly caveat: string | null;
  /** What the checks let through, for a review that states its method; null otherwise. */
  readonly residue: Residue | null;
  /** Whether the residue had already answered a review in this visit to the phase. */
  readonly afterResidue: boolean;
}

export function addEvidence(
  ctx: EngineContext,
  input: EvidenceInput,
  runId?: RunId
): EvidenceAdded {
  const parsed = parseInput(evidenceInputSchema, input, 'evidence');
  const run = requireActive(ctx, runId);
  const loop = ctx.loops.get(run.loop);
  const phase =
    loop?.hash === run.loopHash ? loop.phases[run.phaseIndex] : undefined;
  if (phase !== undefined) assertTurn(ctx, run, phase);
  const entered = phaseEnteredSeq(ctx.store.db, run.id);
  const summary = truncate(withoutSecrets(parsed.summary), MAX_SUMMARY_CHARS);
  const data =
    parsed.data === undefined
      ? null
      : truncate(withoutSecrets(parsed.data), MAX_EVIDENCE_DATA_CHARS);
  const method = parsed.method ?? null;
  const caveat = caveatOf(parsed.method);
  const answered = method !== null && parsed.kind === REVIEW_KIND;
  return ctx.store.write(tx => {
    assertRunAsRead(tx, run, entered);
    const afterResidue = answered && residueShownThisVisit(tx, run.id, entered);
    const residue = answered ? checksResidue(tx, run.id) : null;
    const event = emit(
      ctx,
      tx,
      'evidence.added',
      {
        kind: parsed.kind,
        summary,
        data,
        phase: run.phase,
        ...(method === null ? {} : {method}),
        ...(caveat === null ? {} : {weak: caveat}),
        ...(residue === null
          ? {}
          : {residueShown: residue.total, afterResidue}),
      },
      run.id
    );
    const inserted = tx
      .insert(evidence)
      .values({
        runId: run.id,
        phase: run.phase,
        kind: parsed.kind,
        summary,
        data,
        weak: caveat,
        method,
        residueShown: residue === null ? null : residue.total,
        afterResidue: residue === null ? null : afterResidue,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
    return {
      id: Number(inserted.lastInsertRowid),
      seq: event.seq,
      method,
      caveat,
      residue,
      afterResidue,
    };
  });
}

/** The most characters an output that is text may hold. */
export const MAX_OUTPUT_CHARS = 4_000;

export function setOutput(
  ctx: EngineContext,
  key: string,
  value: unknown,
  runId?: RunId
): void {
  const run = requireActive(ctx, runId);
  const {loop, phase} = positionOf(ctx, run);
  assertTurn(ctx, run, phase);
  const entered = phaseEnteredSeq(ctx.store.db, run.id);
  const spec = Object.hasOwn(phase.outputs, key)
    ? phase.outputs[key]
    : undefined;
  if (spec === undefined) {
    const declared = Object.keys(phase.outputs).sort().join(', ');
    throw new LilCaddieError(
      `Phase "${phase.id}" does not declare an output "${key}".`,
      {
        code: 'E_INVALID_INPUT',
        hint: declared
          ? `Declared outputs: ${declared}.`
          : 'This phase declares no outputs.',
      }
    );
  }
  const problem = checkOutput(spec, value);
  if (problem !== null) {
    throw new LilCaddieError(`Output "${key}" ${problem}.`, {
      code: 'E_INVALID_INPUT',
      hint:
        typeof value === spec.type
          ? 'Use a value the phase allows; loop_status lists them.'
          : `Pass a ${spec.type}, not a ${typeof value}. Values are never converted.`,
    });
  }
  const refusal = typeof value === 'string' ? secretRefusal(key, value) : null;
  if (refusal !== null) {
    throw new LilCaddieError(refusal.message, {
      code: 'E_INVALID_INPUT',
      hint: `${refusal.hint} An output is routed on and shown, so it is never cleaned silently.`,
    });
  }
  if (typeof value === 'string' && value.length > MAX_OUTPUT_CHARS) {
    throw new LilCaddieError(
      `Output "${key}" is ${value.length} characters, and an output holds at most ${MAX_OUTPUT_CHARS}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'An output is a short value a gate reads. Put long text in a file or in evidence, and set the output to what names it.',
      }
    );
  }
  ctx.store.write(tx => {
    assertRunAsRead(tx, run, entered);
    const event = emit(
      ctx,
      tx,
      'output.set',
      {key, value, phase: phase.id, loop: loop.name},
      run.id
    );
    tx.insert(outputs)
      .values({
        runId: run.id,
        loop: loop.name,
        phase: phase.id,
        key,
        value: canonicalJson(value),
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
  });
}

/** The mark the secret check leaves where it removed something, capturing the kind of secret. */
const REDACTION_MARKER = /\[redacted:([a-z-]+)\]/g;

function markerCounts(text: string): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const [, kind = ''] of text.matchAll(REDACTION_MARKER)) {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return counts;
}

/** The kinds of secret the check removed: those marked more often in the cleaned text than in the text as written. */
function kindsRemoved(written: string, cleaned: string): readonly string[] {
  const before = markerCounts(written);
  return [...markerCounts(cleaned)]
    .filter(([kind, count]) => count > (before.get(kind) ?? 0))
    .map(([kind]) => kind)
    .sort();
}

interface SecretRefusal {
  readonly message: string;
  readonly hint: string;
}

/**
 * Why a string output cannot be recorded as written, or null where the secret check leaves it unchanged.
 * The check changes a text in three ways only: it marks each secret with its kind, it cuts a text too long
 * to check, and it answers with `UNCHECKED_TEXT` where it failed. The value is never repeated.
 */
function secretRefusal(key: string, value: string): SecretRefusal | null {
  const cleaned = withoutSecrets(value);
  if (cleaned === value) return null;
  if (cleaned === UNCHECKED_TEXT) {
    return {
      message: `Output "${key}" could not be checked for secrets.`,
      hint: 'Record it again, shorter and in plain words if it fails a second time.',
    };
  }
  const kinds = kindsRemoved(value, cleaned);
  if (kinds.length === 0) {
    return {
      message: `Output "${key}" is too long to check for secrets, at ${value.length.toLocaleString('en-US')} characters.`,
      hint: 'Shorten it and record it again: say where the full text is kept and record only what the next phase needs.',
    };
  }
  const named = kinds.join(', ');
  return {
    message: `Output "${key}" looks like it holds a secret (${named}).`,
    hint: `Reword or leave out the part that reads as ${named}, and record the output again without it.`,
  };
}

/** Keeps in the run's record that its evidence was posted as a comment on a pull request, and gives the event kept. It changes no row of any table. */
export function recordPrComment(
  ctx: EngineContext,
  runId: RunId,
  posted: PrCommented
): LedgerEvent {
  const parsed = parseInput(prCommentedSchema, posted, 'record of a comment');
  const run = getRun(ctx, runId);
  return ctx.store.write(tx => emit(ctx, tx, 'pr.commented', parsed, run.id));
}

export function recordDecision(
  ctx: EngineContext,
  input: DecisionInput,
  runId?: RunId
): DecisionClass & {id: DecisionId} {
  const given = parseInput(decisionInputSchema, input, 'decision');
  const parsed = {
    ...given,
    question: withoutSecrets(given.question),
    chosen: withoutSecrets(given.chosen),
    options: given.options.map(withoutSecrets),
    rationale: withoutSecrets(given.rationale),
  };
  const run = requireActive(ctx, runId);
  const {phase} = positionOf(ctx, run);
  assertTurn(ctx, run, phase);
  const entered = phaseEnteredSeq(ctx.store.db, run.id);
  const classified = classifyDecision(
    parsed,
    ctx.policy,
    phase.decisionsRequireApproval
  );
  const id = newId('decision');
  ctx.store.write(tx => {
    assertRunAsRead(tx, run, entered);
    const event = emit(
      ctx,
      tx,
      'decision.recorded',
      {id, source: 'agent', phase: run.phase, ...parsed, ...classified},
      run.id
    );
    tx.insert(decisions)
      .values({
        id,
        runId: run.id,
        phase: run.phase,
        source: 'agent',
        question: parsed.question,
        chosen: parsed.chosen,
        options: canonicalJson(parsed.options),
        rationale: parsed.rationale,
        reversibility: parsed.reversibility,
        confidence: parsed.confidence,
        status: classified.status,
        rule: classified.rule,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
    if (classified.status === 'applied') {
      rememberDecision(ctx, tx, parsed, run);
    }
  });
  return {id, ...classified};
}

export function approveDecision(
  ctx: EngineContext,
  id: DecisionId,
  action: HumanAction = {}
): void {
  resolveDecision(ctx, id, 'approved', action);
}

export function rejectDecision(
  ctx: EngineContext,
  id: DecisionId,
  action: HumanAction = {}
): void {
  resolveDecision(ctx, id, 'rejected', action);
}

const APPROVAL_KIND = 'approval.granted';

export function approvalPayload(
  ctx: EngineContext,
  run: RunRow,
  by: string,
  note: string | null
): EventPayload {
  const tree = freshnessFingerprint(ctx, run.id);
  return {
    phase: run.phase,
    note,
    by,
    resumed: run.status === 'escalated',
    tree,
  };
}

export interface ApprovalToSign {
  readonly run: RunRow;
  readonly message: string;
}

export function approvalToSign(
  ctx: EngineContext,
  runId?: RunId,
  action: HumanAction = {}
): ApprovalToSign {
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LilCaddieError(`Run ${run.id} already ${run.status}.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'Only a live run can be approved.',
    });
  }
  const waiting = pendingDecisionsIn(ctx.store.db, run.id).length;
  if (waiting > 0) {
    throw new LilCaddieError(
      `Run ${run.id} has ${waiting} question(s) waiting for an answer, and a device signs one thing at a time.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Answer them at a terminal first (`lilcaddie approve <decision-id>` or `lilcaddie reject <decision-id>`), or approve the run and its questions together there with `lilcaddie approve`.',
      }
    );
  }
  const payload = withRunHistory(
    ctx.store.db,
    run.id,
    approvalPayload(ctx, run, action.by ?? 'human', action.note ?? null)
  );
  const after = signingAnchor(ctx.store.db, run.id);
  return {run, message: signedMessage(APPROVAL_KIND, run.id, payload, after)};
}

export function approveRun(
  ctx: EngineContext,
  runId?: RunId,
  action: HumanAction = {}
): RunRow {
  assertHuman('approve a run');
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LilCaddieError(`Run ${run.id} already ${run.status}.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'Only a live run can be approved.',
    });
  }
  if (action.chosen !== undefined) {
    throw new LilCaddieError(
      'A choice answers one decision, and approving a run answers all of its held decisions.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Approve the decision by its id with the choice, then the run: `lilcaddie brief` lists what waits.',
      }
    );
  }
  return recordApproval(ctx, run, action);
}

/**
 * Records the approval of a live run. It does not ask who approves: each
 * caller has made sure that a person does.
 */
export function recordApproval(
  ctx: EngineContext,
  run: RunRow,
  action: HumanAction,
  extra: EventPayload = {}
): RunRow {
  const by = action.by ?? 'human';
  const note = action.note ?? null;
  const entered = phaseEnteredSeq(ctx.store.db, run.id);
  const payload = {...approvalPayload(ctx, run, by, note), ...extra};
  // Letting a held run go on accepts its protected files as they stand now: a merge that changed one would otherwise fail `unchanged` for good.
  const retaken =
    run.status === 'escalated'
      ? snapshotPhase(ctx, positionOf(ctx, run).phase).snapshots
      : {};
  ctx.store.write(tx => {
    assertRunAsRead(tx, run, entered);
    const pending = pendingDecisionsIn(tx, run.id);
    if (action.decisions !== undefined) {
      assertDecisionsShown(run, pending, action.decisions);
    }
    for (const decision of pending) {
      settleDecision(ctx, tx, decision, 'approved', note, by);
    }
    const event = emitHuman(ctx, tx, APPROVAL_KIND, payload, run.id);
    if (Object.keys(retaken).length > 0) {
      emit(
        ctx,
        tx,
        'phase.snapshot-retaken',
        {phase: run.phase, snapshots: retaken},
        run.id
      );
    }
    tx.insert(approvals)
      .values({
        runId: run.id,
        phase: run.phase,
        note,
        by,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
    if (run.status === 'escalated') {
      tx.update(runs)
        .set({attempt: 0, updatedAt: nowIso()})
        .where(eq(runs.id, run.id))
        .run();
      setRunStatus(ctx, tx, run, 'active', note ?? 'Approved to continue.');
    }
  });
  return getRun(ctx, run.id);
}

/** Refuses to approve a run with a held decision the person was not shown: approving the run would approve it unread. */
function assertDecisionsShown(
  run: RunRow,
  pending: readonly DecisionRow[],
  shown: readonly string[]
): void {
  const seen = new Set(shown);
  const unseen = pending.filter(decision => !seen.has(decision.id));
  if (unseen.length === 0) return;
  throw new LilCaddieError(
    `Run ${run.id} holds ${unseen.length} decision(s) that were not shown with it (${unseen.map(decision => decision.id).join(', ')}), and approving the run would approve them too. Nothing was approved.`,
    {
      code: 'E_CONCURRENT',
      hint: 'They were recorded after what you approved was shown. Read what waits again (`lilcaddie brief`, or reload the page) and approve what it shows then.',
    }
  );
}

export function resolveDecision(
  ctx: EngineContext,
  id: DecisionId,
  status: 'approved' | 'rejected',
  action: HumanAction
): void {
  assertHuman(`mark a decision ${status}`);
  recordDecisionAnswer(ctx, id, status, action);
}

/**
 * Records the answer to a held decision. It does not ask who answers: each
 * caller has made sure that a person does.
 */
export function recordDecisionAnswer(
  ctx: EngineContext,
  id: DecisionId,
  status: 'approved' | 'rejected',
  action: HumanAction,
  extra: EventPayload = {}
): void {
  const chosen = checkedChoice(action.chosen, status);
  ctx.store.write(tx => {
    const decision = tx
      .select()
      .from(decisions)
      .where(eq(decisions.id, id))
      .get();
    if (decision === undefined) {
      throw new LilCaddieError(`No decision "${id}".`, {code: 'E_NOT_FOUND'});
    }
    if (decision.status !== 'pending-approval') {
      throw new LilCaddieError(
        `Decision ${id} is ${decision.status}, not pending.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Only a pending decision can be resolved.',
        }
      );
    }
    if (chosen !== null && decision.source !== 'agent') {
      throw new LilCaddieError(
        `Decision ${id} is a yes or a no, and takes no choice.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Approve or reject it as it stands. A choice answers a question an agent recorded with `lilcaddie decide`.',
        }
      );
    }
    settleDecision(
      ctx,
      tx,
      decision,
      status,
      action.note ?? null,
      action.by ?? 'human',
      chosen,
      extra
    );
  });
}

function checkedChoice(
  given: string | undefined,
  status: 'approved' | 'rejected'
): string | null {
  if (given === undefined) return null;
  if (status === 'rejected') {
    throw new LilCaddieError('A rejection takes no choice.', {
      code: 'E_INVALID_INPUT',
      hint: 'To have something else done, approve the decision with that choice. To refuse it, reject it with a note.',
    });
  }
  const chosen = given.trim();
  if (chosen === '' || chosen.length > MAX_CHOICE_CHARS) {
    throw new LilCaddieError(
      `A choice of ${chosen.length} character(s) cannot be recorded.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `A choice is from 1 to ${MAX_CHOICE_CHARS.toLocaleString('en-US')} characters: what is to be done, in your own words or one of the options.`,
      }
    );
  }
  return chosen;
}

export function decisionPayload(
  decision: DecisionRow,
  note: string | null,
  by: string,
  chosen: string | null
): EventPayload {
  return {
    id: decision.id,
    note,
    by,
    ...(chosen === null ? {} : {chosen, recommended: decision.chosen}),
  };
}

export function settleDecision(
  ctx: EngineContext,
  tx: Tx,
  decision: DecisionRow,
  status: 'approved' | 'rejected',
  note: string | null,
  by: string,
  chosen: string | null = null,
  extra: EventPayload = {}
): void {
  const event = emitHuman(
    ctx,
    tx,
    status === 'approved' ? 'decision.approved' : 'decision.rejected',
    {...decisionPayload(decision, note, by, chosen), ...extra},
    decision.runId
  );
  tx.update(decisions)
    .set({
      status,
      note,
      resolvedBy: by,
      resolvedAt: event.createdAt,
      ...(chosen === null ? {} : {chosen}),
    })
    .where(eq(decisions.id, decision.id))
    .run();
  if (status !== 'approved') return;
  if (decision.source === 'learning') {
    keepLearning(ctx, tx, decision);
    return;
  }
  if (decision.source === 'retirement') {
    retireOnApproval(ctx, tx, decision);
    return;
  }
  // The map reads approved text from its decision, so none of it goes to memory.
  if (decision.source === 'map') return;
  const run = decision.runId === null ? undefined : findRun(tx, decision.runId);
  rememberDecision(
    ctx,
    tx,
    chosen === null
      ? decision
      : {
          question: decision.question,
          chosen,
          rationale: `a person chose this; the agent recommended "${decision.chosen}": ${decision.rationale}`,
        },
    run ?? null
  );
}

export function rememberDecision(
  ctx: EngineContext,
  tx: Tx,
  decision: {question: string; chosen: string; rationale: string},
  run: RunRow | null
): void {
  const content = truncate(
    `${decision.question} → ${decision.chosen} (${decision.rationale})`,
    MAX_DECISION_MEMORY_CHARS
  );
  writeMemory(
    tx,
    memoryInputSchema.parse({
      content,
      kind: 'decision',
      scope: run === null ? 'repo' : `loop:${run.loop}`,
    }),
    {actor: ctx.actor, sourceRun: run?.id ?? null}
  );
}
