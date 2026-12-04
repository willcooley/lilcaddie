import {desc} from 'drizzle-orm';

import type {RunId} from '@lilcaddie/shared';

import {runs} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import type {Memory} from './memory.js';

export const ALWAYS_SHOWN = 'always';
export const DECISION_RUNS = 3;
export const MAX_DECISION_RUNS = 50;
const MAX_RUNS_COUNTED = 200;

export type DecisionRuns = number | typeof ALWAYS_SHOWN;

export interface LaterRun {
  readonly loop: string;
  readonly startedAt: string;
}

export interface Shown {
  readonly kept: Memory[];
  readonly faded: Memory[];
}

const LOOP_SCOPE = 'loop:';

export function newestRuns(conn: Conn): LaterRun[] {
  return conn
    .select({loop: runs.loop, startedAt: runs.startedAt})
    .from(runs)
    .orderBy(desc(runs.startedAt))
    .limit(MAX_RUNS_COUNTED)
    .all();
}

export function isFromAnotherRun(memory: Memory, runId: RunId | null): boolean {
  return (
    memory.kind === 'decision' &&
    memory.sourceRun !== null &&
    memory.sourceRun !== runId
  );
}

function hasFaded(
  memory: Memory,
  later: readonly LaterRun[],
  runId: RunId | null,
  decisionRuns: number
): boolean {
  if (!isFromAnotherRun(memory, runId)) return false;
  if (decisionRuns === 0) return true;
  if (!memory.scope.startsWith(LOOP_SCOPE)) return false;
  const loop = memory.scope.slice(LOOP_SCOPE.length);
  const count = later.filter(
    run => run.loop === loop && run.startedAt > memory.createdAt
  ).length;
  return count > decisionRuns;
}

export function stillShown(
  memories: readonly Memory[],
  later: readonly LaterRun[],
  runId: RunId | null,
  decisionRuns: DecisionRuns
): Shown {
  if (decisionRuns === ALWAYS_SHOWN) return {kept: [...memories], faded: []};
  const kept: Memory[] = [];
  const faded: Memory[] = [];
  for (const memory of memories) {
    (hasFaded(memory, later, runId, decisionRuns) ? faded : kept).push(memory);
  }
  return {kept, faded};
}
