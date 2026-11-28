/**
 * What agents and humans record against a run: evidence, outputs and
 * decisions, and the human-only approvals that release a held run.
 */
import {eq} from 'drizzle-orm';
import {
  ENV,
  LooprigError,
  agentEnvMarker,
  canonicalJson,
  envFlag,
  newId,
  nowIso,
  truncate,
  type DecisionId,
  type RunId,
} from '@looprig/shared';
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
  type RunRow,
} from '../store/schema.js';
import {type Tx} from '../store/store.js';
import {
  MAX_DECISION_MEMORY_CHARS,
  MAX_EVIDENCE_DATA_CHARS,
  MAX_SUMMARY_CHARS,
  decisionInputSchema,
  emit,
  evidenceInputSchema,
  findRun,
  getRun,
  isLive,
  parseInput,
  pendingDecisionsIn,
  positionOf,
  requireActive,
  resolveRun,
  type DecisionInput,
  type EngineContext,
  type EvidenceInput,
  type HumanAction,
} from './context.js';
import {setRunStatus} from './runs.js';

/** Implements `Engine.addEvidence`. */
export function addEvidence(
  ctx: EngineContext,
  input: EvidenceInput,
  runId?: RunId
): {id: number; seq: number} {
  const parsed = parseInput(evidenceInputSchema, input, 'evidence');
  const run = requireActive(ctx, runId);
  const summary = truncate(parsed.summary, MAX_SUMMARY_CHARS);
  const data =
    parsed.data === undefined
      ? null
      : truncate(parsed.data, MAX_EVIDENCE_DATA_CHARS);
  return ctx.store.write(tx => {
    const event = emit(
      ctx,
      tx,
      'evidence.added',
      {kind: parsed.kind, summary, data, phase: run.phase},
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
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
    return {id: Number(inserted.lastInsertRowid), seq: event.seq};
  });
}

/** Implements `Engine.setOutput`. */
export function setOutput(
  ctx: EngineContext,
  key: string,
  value: unknown,
  runId?: RunId
): void {
  const run = requireActive(ctx, runId);
  const {loop, phase} = positionOf(ctx, run);
  const spec = Object.hasOwn(phase.outputs, key)
    ? phase.outputs[key]
    : undefined;
  if (spec === undefined) {
    const declared = Object.keys(phase.outputs).sort().join(', ');
    throw new LooprigError(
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
    throw new LooprigError(`Output "${key}" ${problem}.`, {
      code: 'E_INVALID_INPUT',
      hint:
        typeof value === spec.type
          ? 'Use a value the phase allows; loop_status lists them.'
          : `Pass a ${spec.type}, not a ${typeof value}. Values are never converted.`,
    });
  }
  ctx.store.write(tx => {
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

/** Implements `Engine.recordDecision`. */
export function recordDecision(
  ctx: EngineContext,
  input: DecisionInput,
  runId?: RunId
): DecisionClass & {id: DecisionId} {
  const parsed = parseInput(decisionInputSchema, input, 'decision');
  const run = requireActive(ctx, runId);
  const classified = classifyDecision(parsed, ctx.policy);
  const id = newId('decision');
  ctx.store.write(tx => {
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

/** Implements `Engine.approveDecision`. */
export function approveDecision(
  ctx: EngineContext,
  id: DecisionId,
  action: HumanAction = {}
): void {
  resolveDecision(ctx, id, 'approved', action);
}

/** Implements `Engine.rejectDecision`. */
export function rejectDecision(
  ctx: EngineContext,
  id: DecisionId,
  action: HumanAction = {}
): void {
  resolveDecision(ctx, id, 'rejected', action);
}

/** Implements `Engine.approveRun`. */
export function approveRun(
  ctx: EngineContext,
  runId?: RunId,
  action: HumanAction = {}
): RunRow {
  assertHuman('approve a run');
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LooprigError(`Run ${run.id} already ${run.status}.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'Only a live run can be approved.',
    });
  }
  const by = action.by ?? 'human';
  const note = action.note ?? null;
  ctx.store.write(tx => {
    for (const decision of pendingDecisionsIn(tx, run.id)) {
      settleDecision(ctx, tx, decision, 'approved', note, by);
    }
    const event = emit(
      ctx,
      tx,
      'approval.granted',
      {phase: run.phase, note, by, resumed: run.status === 'escalated'},
      run.id
    );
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

export function resolveDecision(
  ctx: EngineContext,
  id: DecisionId,
  status: 'approved' | 'rejected',
  action: HumanAction
): void {
  assertHuman(`mark a decision ${status}`);
  ctx.store.write(tx => {
    const decision = tx
      .select()
      .from(decisions)
      .where(eq(decisions.id, id))
      .get();
    if (decision === undefined) {
      throw new LooprigError(`No decision "${id}".`, {code: 'E_NOT_FOUND'});
    }
    if (decision.status !== 'pending-approval') {
      throw new LooprigError(
        `Decision ${id} is ${decision.status}, not pending.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Only a pending decision can be resolved.',
        }
      );
    }
    settleDecision(
      ctx,
      tx,
      decision,
      status,
      action.note ?? null,
      action.by ?? 'human'
    );
  });
}

export function settleDecision(
  ctx: EngineContext,
  tx: Tx,
  decision: DecisionRow,
  status: 'approved' | 'rejected',
  note: string | null,
  by: string
): void {
  const event = emit(
    ctx,
    tx,
    status === 'approved' ? 'decision.approved' : 'decision.rejected',
    {id: decision.id, note, by},
    decision.runId
  );
  tx.update(decisions)
    .set({status, note, resolvedBy: by, resolvedAt: event.createdAt})
    .where(eq(decisions.id, decision.id))
    .run();
  if (status === 'approved') {
    const run =
      decision.runId === null ? undefined : findRun(tx, decision.runId);
    rememberDecision(ctx, tx, decision, run ?? null);
  }
}

/**
 * Refuses human-only actions inside an agent process. A guardrail, not a
 * security boundary: an agent with a shell can unset a variable.
 */
export function assertHuman(action: string): void {
  const marker = agentEnvMarker();
  if (marker !== undefined && !envFlag(ENV.allowAgentApproval)) {
    throw new LooprigError(
      `Refusing to ${action} from inside an agent process (${marker} is set).`,
      {
        code: 'E_HUMAN_ONLY',
        hint: 'Approvals come from a human, in their own terminal. Summarize what needs approval and end your turn.',
      }
    );
  }
}

/** Keeps an applied or approved decision where future sessions find it. */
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
