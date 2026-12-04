import {and, desc, gt, gte, sql} from 'drizzle-orm';
import {z} from 'zod';

import {HOUR_MS, nowIso, withoutSecrets} from '@lilcaddie/shared';

import {checkedHours} from '../engine/report.js';
import {appendEvent, liveRun} from '../store/ledger.js';
import {wouldBeRefusals, type WouldBeRefusalRow} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

const MAX_WOULD_REFUSE_REASON_CHARS = 2_000;
export const MAX_WOULD_REFUSALS_LISTED = 500;
export const WOULD_REFUSE_HOURS = 24;
const MAX_TOOL_CHARS = 120;
const MAX_SESSION_CHARS = 200;

export interface WouldRefuseInput {
  readonly reason: string;
  readonly tool: string | null;
  readonly session: string | null;
  readonly harness: string;
}

export interface WouldRefusalList {
  readonly refusals: readonly WouldBeRefusalRow[];
  readonly more: boolean;
}

export function recordWouldRefuse(
  tx: Tx,
  input: WouldRefuseInput,
  actor: string
): WouldBeRefusalRow {
  const whole = withoutSecrets(input.reason);
  const cut = whole.length > MAX_WOULD_REFUSE_REASON_CHARS;
  const reason = whole.slice(0, MAX_WOULD_REFUSE_REASON_CHARS);
  const tool = input.tool?.slice(0, MAX_TOOL_CHARS) ?? null;
  const session = input.session?.slice(0, MAX_SESSION_CHARS) ?? null;

  const run = liveRun(tx);
  const runId = run?.id ?? null;
  const phase = run?.phase ?? null;

  const event = appendEvent(tx, {
    runId,
    kind: 'guard.would-refuse',
    actor,
    payload: {reason, cut, tool, session, harness: input.harness, phase},
  });
  return tx
    .insert(wouldBeRefusals)
    .values({
      reason,
      cut,
      tool,
      session,
      harness: input.harness,
      runId,
      phase,
      eventSeq: event.seq,
      createdAt: event.createdAt,
    })
    .returning()
    .get();
}

export function listWouldRefusals(
  conn: Conn,
  options: {readonly hours?: number | undefined} = {}
): WouldRefusalList {
  const hours = checkedHours(
    options.hours ?? WOULD_REFUSE_HOURS,
    'to list would-be refusals for'
  );
  const since = new Date(Date.parse(nowIso()) - hours * HOUR_MS).toISOString();
  const rows = conn
    .select()
    .from(wouldBeRefusals)
    .where(gte(wouldBeRefusals.createdAt, since))
    .orderBy(desc(wouldBeRefusals.id))
    .limit(MAX_WOULD_REFUSALS_LISTED + 1)
    .all();
  return {
    refusals: rows.slice(0, MAX_WOULD_REFUSALS_LISTED),
    more: rows.length > MAX_WOULD_REFUSALS_LISTED,
  };
}

const countSchema = z.object({kept: z.number().int().min(0)});

export function countWouldRefusalsSince(
  conn: Conn,
  since: string | null
): number {
  const row = conn
    .select({kept: sql<unknown>`count(*)`})
    .from(wouldBeRefusals)
    .where(
      and(since === null ? undefined : gt(wouldBeRefusals.createdAt, since))
    )
    .get();
  return countSchema.parse(row).kept;
}
