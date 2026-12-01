import {and, asc, desc, eq, gt, inArray} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  canonicalJson,
  newId,
  parseId,
  sha256,
  truncate,
  withoutSecrets,
  type DecisionId,
} from '@lilcaddie/shared';

import {type Loop, type Phase} from '../loop/definition.js';
import {type GateResult} from '../loop/gates.js';
import {memoryInputSchema, writeMemory} from '../memory/memory.js';
import {eventAt} from '../store/ledger.js';
import {
  decisions,
  gateResults,
  memories,
  type DecisionRow,
  type RunRow,
} from '../store/schema.js';
import {type Conn, type Tx} from '../store/store.js';
import {emit, type EngineContext} from './context.js';

export const LEARNING_AFTER_FAILURES = 2;
export const LEARNING_KEY_PREFIX = 'learned-';
const MAX_PROPOSALS_PER_PASS = 3;
const MAX_FAILURE_CHARS = 600;
const MAX_FAILURES_READ = 2_000;
const MAX_LISTED = 50;

const RULE_PREFIX = 'learning:';

export function learningKey(loop: string, phase: string, gate: string): string {
  return `${LEARNING_KEY_PREFIX}${sha256(canonicalJson([loop, phase, gate])).slice(0, 12)}`;
}

const draftSchema = z.object({
  run: z.string(),
  memory: z.object({
    content: z.string(),
    scope: z.string(),
    key: z.string(),
  }),
});

export interface ProposedLearning {
  readonly id: DecisionId;
  readonly content: string;
  readonly question: string;
  readonly createdAt: string;
}

function failuresSince(
  conn: Conn,
  run: RunRow,
  phase: Phase,
  since: number
): Map<string, {count: number; last: string}> {
  const rows = conn
    .select({gate: gateResults.gate, message: gateResults.message})
    .from(gateResults)
    .where(
      and(
        eq(gateResults.runId, run.id),
        eq(gateResults.phase, phase.id),
        gt(gateResults.eventSeq, since),
        eq(gateResults.pass, false),
        eq(gateResults.enforced, true),
        eq(gateResults.evaluated, true)
      )
    )
    .orderBy(desc(gateResults.eventSeq))
    .limit(MAX_FAILURES_READ)
    .all();
  const failures = new Map<string, {count: number; last: string}>();
  for (const row of rows) {
    const known = failures.get(row.gate);
    failures.set(row.gate, {
      count: (known?.count ?? 0) + 1,
      last: known?.last ?? row.message,
    });
  }
  return failures;
}

function alreadySettled(conn: Conn, scope: string, key: string): boolean {
  const drafted = conn
    .select({id: decisions.id})
    .from(decisions)
    .where(
      and(
        eq(decisions.source, 'learning'),
        eq(decisions.rule, `${RULE_PREFIX}${key}`),
        inArray(decisions.status, ['pending-approval', 'rejected'])
      )
    )
    .limit(1)
    .get();
  if (drafted !== undefined) return true;
  const kept = conn
    .select({
      supersededBy: memories.supersededBy,
      retiredAt: memories.retiredAt,
    })
    .from(memories)
    .where(and(eq(memories.scope, scope), eq(memories.key, key)))
    .all();
  return kept.some(row => row.supersededBy === null && row.retiredAt === null);
}

export function proposeLearnings(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  loop: Loop,
  phase: Phase,
  results: readonly GateResult[],
  since: number
): DecisionId[] {
  const approvals = new Set(
    phase.gates.filter(gate => gate.type === 'approval').map(gate => gate.id)
  );
  const failures = failuresSince(tx, run, phase, since);
  const scope = `loop:${loop.name}`;
  const proposed: DecisionId[] = [];
  for (const result of results) {
    if (proposed.length >= MAX_PROPOSALS_PER_PASS) break;
    const failed = failures.get(result.gate);
    if (
      failed === undefined ||
      failed.count < LEARNING_AFTER_FAILURES ||
      !result.pass ||
      approvals.has(result.gate)
    ) {
      continue;
    }
    const key = learningKey(loop.name, phase.id, result.gate);
    const lastFailure = truncate(
      withoutSecrets(failed.last.trim()),
      MAX_FAILURE_CHARS
    );
    const memory = memoryInputSchema.safeParse({
      content: `The "${result.gate}" check of phase "${phase.id}" failed ${failed.count} times before it passed. It last failed with: ${lastFailure}`,
      kind: 'learning',
      scope,
      key,
    });
    if (!memory.success || alreadySettled(tx, scope, key)) continue;

    const id = newId('decision');
    const question = `Keep this as a lesson for later sessions? The "${result.gate}" check of ${loop.name}/${phase.id} failed ${failed.count} times in run ${run.id} before it passed.`;
    const rationale = `lilcaddie drafted this from the check's own results; no model wrote it and nobody has read it. Approved, later sessions of the "${loop.name}" loop are shown it.`;
    const rule = `${RULE_PREFIX}${key}`;
    const event = emit(ctx, tx, 'decision.recorded', {
      id,
      source: 'learning',
      run: run.id,
      phase: phase.id,
      gate: result.gate,
      failures: failed.count,
      question,
      chosen: memory.data.content,
      rationale,
      status: 'pending-approval',
      rule,
      memory: {content: memory.data.content, scope, key},
    });
    tx.insert(decisions)
      .values({
        id,
        runId: null,
        phase: phase.id,
        source: 'learning',
        question,
        chosen: memory.data.content,
        options: canonicalJson(['approve', 'reject']),
        rationale,
        reversibility: 'two-way',
        confidence: 0,
        status: 'pending-approval',
        rule,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
    proposed.push(id);
  }
  return proposed;
}

export function keepLearning(
  ctx: EngineContext,
  tx: Tx,
  decision: DecisionRow
): void {
  const event = eventAt(tx, decision.eventSeq);
  const draft =
    event?.kind === 'decision.recorded' && event.payload['id'] === decision.id
      ? draftSchema.safeParse(event.payload)
      : null;
  if (draft?.success !== true) {
    throw new LilCaddieError(
      `Nothing was kept: decision ${decision.id} is not in the ledger as it is in the store.`,
      {
        code: 'E_INVARIANT',
        hint: `Reject it with \`lilcaddie reject ${decision.id}\`, and check the record with \`lilcaddie ledger verify\`.`,
      }
    );
  }
  writeMemory(
    tx,
    memoryInputSchema.parse({...draft.data.memory, kind: 'learning'}),
    {actor: ctx.actor, sourceRun: parseId('run', draft.data.run)}
  );
}

export function proposedLearnings(conn: Conn): ProposedLearning[] {
  return conn
    .select({
      id: decisions.id,
      content: decisions.chosen,
      question: decisions.question,
      createdAt: decisions.createdAt,
    })
    .from(decisions)
    .where(
      and(
        eq(decisions.source, 'learning'),
        eq(decisions.status, 'pending-approval')
      )
    )
    .orderBy(asc(decisions.eventSeq))
    .limit(MAX_LISTED)
    .all();
}
