import {and, asc, eq} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  canonicalJson,
  newId,
  parseId,
  truncate,
  withoutSecrets,
  type DecisionId,
  type MemoryId,
} from '@lilcaddie/shared';

import {retireMemory} from '../memory/memory.js';
import {eventAt} from '../store/ledger.js';
import {decisions, memories, type DecisionRow} from '../store/schema.js';
import {type Conn, type Tx} from '../store/store.js';
import {emit, type EngineContext} from './context.js';

const MAX_REASON_CHARS = 500;
const MAX_QUOTED_CHARS = 400;
const MAX_LISTED = 50;

const RULE_PREFIX = 'retire:';

const requestSchema = z.object({memory: z.string(), reason: z.string()});

export interface RetirementRequest {
  readonly id: DecisionId;
  readonly question: string;
  readonly reason: string;
  readonly createdAt: string;
}

export function requestRetirement(
  ctx: EngineContext,
  id: MemoryId,
  reason: string
): {id: DecisionId} {
  const why = truncate(withoutSecrets(reason.trim()), MAX_REASON_CHARS);
  if (why === '') {
    throw new LilCaddieError('A request to retire a memory gives a reason.', {
      code: 'E_INVALID_INPUT',
      hint: 'Say what no longer holds, in a sentence: a person reads it to decide.',
    });
  }
  const rule = `${RULE_PREFIX}${id}`;
  return ctx.store.write(tx => {
    const memory = tx.select().from(memories).where(eq(memories.id, id)).get();
    if (memory === undefined) {
      throw new LilCaddieError(`There is no memory ${id}.`, {
        code: 'E_NOT_FOUND',
        hint: 'Find it with memory_recall, or `lilcaddie memory list`.',
      });
    }
    if (memory.retiredAt !== null || memory.supersededBy !== null) {
      throw new LilCaddieError(`Memory ${id} is no longer recalled.`, {
        code: 'E_INVALID_INPUT',
        hint: 'Nothing needs doing: it was retired or replaced already.',
      });
    }
    const waiting = tx
      .select({id: decisions.id})
      .from(decisions)
      .where(
        and(
          eq(decisions.source, 'retirement'),
          eq(decisions.rule, rule),
          eq(decisions.status, 'pending-approval')
        )
      )
      .get();
    if (waiting !== undefined) {
      throw new LilCaddieError(
        `A request to retire memory ${id} already waits for a person (${waiting.id}).`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Tell the user it is waiting. Only they can approve it.',
        }
      );
    }
    const decision = newId('decision');
    const question = `Retire this ${memory.kind} (${memory.scope}), so that no later session is shown it? ${id}: ${truncate(memory.content, MAX_QUOTED_CHARS)}`;
    const event = emit(ctx, tx, 'decision.recorded', {
      id: decision,
      source: 'retirement',
      question,
      chosen: 'retire',
      rationale: why,
      status: 'pending-approval',
      rule,
      memory: id,
      reason: why,
    });
    tx.insert(decisions)
      .values({
        id: decision,
        runId: null,
        phase: null,
        source: 'retirement',
        question,
        chosen: 'retire',
        options: canonicalJson(['retire', 'keep']),
        rationale: why,
        reversibility: 'two-way',
        confidence: 0,
        status: 'pending-approval',
        rule,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
    return {id: decision};
  });
}

export function retireOnApproval(
  ctx: EngineContext,
  tx: Tx,
  decision: DecisionRow
): void {
  const event = eventAt(tx, decision.eventSeq);
  const request =
    event?.kind === 'decision.recorded' && event.payload['id'] === decision.id
      ? requestSchema.safeParse(event.payload)
      : null;
  if (request?.success !== true) {
    throw new LilCaddieError(
      `Nothing was retired: decision ${decision.id} is not in the ledger as it is in the store.`,
      {
        code: 'E_INVARIANT',
        hint: `Reject it with \`lilcaddie reject ${decision.id}\`, and check the record with \`lilcaddie ledger verify\`.`,
      }
    );
  }
  retireMemory(tx, parseId('memory', request.data.memory), {
    actor: ctx.actor,
    reason: `Asked for in ${decision.id}: ${request.data.reason}`,
  });
}

export function retirementRequests(conn: Conn): RetirementRequest[] {
  return conn
    .select({
      id: decisions.id,
      question: decisions.question,
      reason: decisions.rationale,
      createdAt: decisions.createdAt,
    })
    .from(decisions)
    .where(
      and(
        eq(decisions.source, 'retirement'),
        eq(decisions.status, 'pending-approval')
      )
    )
    .orderBy(asc(decisions.eventSeq))
    .limit(MAX_LISTED)
    .all();
}
