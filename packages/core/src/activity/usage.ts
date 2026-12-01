import {and, asc, desc, eq, gt, inArray, lt} from 'drizzle-orm';
import {z} from 'zod';

import {LilCaddieError, type RunId} from '@lilcaddie/shared';

import {activity, events, runs} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {TOKENS_ACTIVITY, tokenReadingSchema} from './session_records.js';

const MAX_READINGS = 20_000;
const READINGS_PAGE = 500;
const MAX_RUNS = 200;

const enteredSchema = z.looseObject({phase: z.string()});

export interface PhaseUsage {
  readonly phase: string;
  readonly tokens: number;
  readonly readings: number;
}

export interface RunUsage {
  readonly runId: RunId;
  readonly loop: string;
  readonly status: string;
  readonly startedAt: string;
  readonly tokens: number;
  readonly phases: readonly PhaseUsage[];
}

export interface UsageReport {
  readonly runs: readonly RunUsage[];
  readonly outsideRuns: number;
  readonly truncated: boolean;
}

export function tokensUsed(conn: Conn, runId: RunId, since = 0): number {
  const rows = conn
    .select({args: activity.args})
    .from(activity)
    .where(
      and(
        eq(activity.name, TOKENS_ACTIVITY),
        eq(activity.runId, runId),
        gt(activity.eventSeq, since)
      )
    )
    .orderBy(desc(activity.id))
    .limit(MAX_READINGS)
    .all();
  let tokens = 0;
  for (const row of rows) {
    let json: unknown;
    try {
      json = JSON.parse(row.args);
    } catch {
      continue;
    }
    const reading = tokenReadingSchema.safeParse(json);
    if (reading.success) tokens += reading.data.delta;
  }
  return tokens;
}

export const MAX_USAGE_HOURS = 24 * 28;
const HOUR_MS = 3_600_000;
const HOOK_ACTOR = /^hook:(.+)$/;

export interface HarnessHours {
  readonly harness: string;
  readonly hours: readonly number[];
}

export interface UsageByHour {
  readonly until: string;
  readonly harnesses: readonly HarnessHours[];
  readonly truncated: boolean;
}

export function usageByHour(
  conn: Conn,
  until: string,
  hours: number
): UsageByHour {
  const end = Date.parse(until);
  if (Number.isNaN(end)) {
    throw new LilCaddieError(`"${until}" is not an instant.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Give an ISO 8601 instant, such as 2026-11-30T12:00:00.000Z.',
    });
  }
  if (!Number.isInteger(hours) || hours < 1 || hours > MAX_USAGE_HOURS) {
    throw new LilCaddieError(`${hours} is not a number of hours to cover.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give a whole number from 1 to ${MAX_USAGE_HOURS}.`,
    });
  }
  const start = end - hours * HOUR_MS;
  const byHarness = new Map<string, number[]>();
  let read = 0;
  let before: number | undefined;
  let truncated = false;
  let reachedStart = false;
  for (;;) {
    const page = conn
      .select({
        id: activity.id,
        actor: activity.actor,
        args: activity.args,
        createdAt: activity.createdAt,
      })
      .from(activity)
      .where(
        and(
          eq(activity.name, TOKENS_ACTIVITY),
          before === undefined ? undefined : lt(activity.id, before)
        )
      )
      .orderBy(desc(activity.id))
      .limit(READINGS_PAGE)
      .all();
    for (const row of page) {
      const at = Date.parse(row.createdAt);
      if (at <= start) {
        reachedStart = true;
        break;
      }
      if (at > end) continue;
      let json: unknown;
      try {
        json = JSON.parse(row.args);
      } catch {
        continue;
      }
      const reading = tokenReadingSchema.safeParse(json);
      if (!reading.success) continue;
      const harness = HOOK_ACTOR.exec(row.actor)?.[1] ?? row.actor;
      const counted =
        byHarness.get(harness) ?? Array.from({length: hours}, () => 0);
      const hour = Math.min(hours - 1, Math.floor((at - start) / HOUR_MS));
      counted[hour] = (counted[hour] ?? 0) + reading.data.delta;
      byHarness.set(harness, counted);
    }
    read += page.length;
    before = page.at(-1)?.id;
    if (reachedStart || page.length < READINGS_PAGE || before === undefined) {
      break;
    }
    if (read >= MAX_READINGS) {
      truncated = true;
      break;
    }
  }
  return {
    until,
    harnesses: [...byHarness]
      .map(([harness, counted]) => ({harness, hours: counted}))
      .sort((a, b) => a.harness.localeCompare(b.harness)),
    truncated,
  };
}

export function usageReport(conn: Conn, runId?: RunId): UsageReport {
  const byRun = new Map<RunId, Array<{seq: number; tokens: number}>>();
  let outsideRuns = 0;
  let read = 0;
  let before: number | undefined;
  let truncated = false;
  for (;;) {
    const page = conn
      .select({
        id: activity.id,
        runId: activity.runId,
        eventSeq: activity.eventSeq,
        args: activity.args,
      })
      .from(activity)
      .where(
        and(
          eq(activity.name, TOKENS_ACTIVITY),
          runId === undefined ? undefined : eq(activity.runId, runId),
          before === undefined ? undefined : lt(activity.id, before)
        )
      )
      .orderBy(desc(activity.id))
      .limit(READINGS_PAGE)
      .all();
    for (const row of page) {
      let json: unknown;
      try {
        json = JSON.parse(row.args);
      } catch {
        continue;
      }
      const reading = tokenReadingSchema.safeParse(json);
      if (!reading.success) continue;
      if (row.runId === null) {
        outsideRuns += reading.data.delta;
        continue;
      }
      const readings = byRun.get(row.runId) ?? [];
      readings.push({seq: row.eventSeq, tokens: reading.data.delta});
      byRun.set(row.runId, readings);
    }
    read += page.length;
    before = page.at(-1)?.id;
    if (page.length < READINGS_PAGE || before === undefined) break;
    if (read >= MAX_READINGS) {
      truncated = true;
      break;
    }
  }
  const ids = [...byRun.keys()];
  if (ids.length === 0) return {runs: [], outsideRuns, truncated};
  const found = conn
    .select()
    .from(runs)
    .where(inArray(runs.id, ids.slice(0, MAX_RUNS)))
    .orderBy(desc(runs.startedAt))
    .all();
  const report: RunUsage[] = [];
  for (const run of found) {
    const entered = conn
      .select({seq: events.seq, payload: events.payload})
      .from(events)
      .where(and(eq(events.runId, run.id), eq(events.kind, 'phase.entered')))
      .orderBy(asc(events.seq))
      .all()
      .flatMap(event => {
        let json: unknown;
        try {
          json = JSON.parse(event.payload);
        } catch {
          return [];
        }
        const parsed = enteredSchema.safeParse(json);
        return parsed.success
          ? [{seq: event.seq, phase: parsed.data.phase}]
          : [];
      });
    const phases = new Map<string, {tokens: number; readings: number}>();
    for (const {phase} of entered) {
      if (!phases.has(phase)) phases.set(phase, {tokens: 0, readings: 0});
    }
    let tokens = 0;
    for (const reading of byRun.get(run.id) ?? []) {
      const phase =
        entered.findLast(entry => entry.seq < reading.seq)?.phase ?? run.phase;
      const counted = phases.get(phase) ?? {tokens: 0, readings: 0};
      counted.tokens += reading.tokens;
      counted.readings += 1;
      phases.set(phase, counted);
      tokens += reading.tokens;
    }
    report.push({
      runId: run.id,
      loop: run.loop,
      status: run.status,
      startedAt: run.startedAt,
      tokens,
      phases: [...phases].map(([phase, counted]) => ({phase, ...counted})),
    });
  }
  return {
    runs: report,
    outsideRuns,
    truncated: truncated || ids.length > MAX_RUNS,
  };
}
