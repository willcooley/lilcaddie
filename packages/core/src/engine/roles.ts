import {and, desc, eq} from 'drizzle-orm';
import {z} from 'zod';

import {LilCaddieError, readEnv, type RunId} from '@lilcaddie/shared';

import {sessionAgentName} from '../agent/identity.js';
import type {Loop, Phase} from '../loop/definition.js';
import {events, type RunRow} from '../store/schema.js';
import type {Tx} from '../store/store.js';
import {emit, type EngineContext} from './context.js';

const AGENT_PREFIXES = ['mcp:', 'hook:', 'harness:'] as const;

const HARNESS_MARKERS: ReadonlyArray<readonly [string, string]> = [
  ['CLAUDECODE', 'claude'],
  ['GEMINI_CLI', 'gemini'],
  ['CODEX_SANDBOX', 'codex'],
  ['OPENCODE', 'opencode'],
];

const MAX_PASSES_READ = 200;

const passedSchema = z.looseObject({phase: z.string(), agent: z.string()});

export function callerAgent(actor: string): string | null {
  const prefix = AGENT_PREFIXES.find(known => actor.startsWith(known));
  if (prefix !== undefined) return sessionAgentName(actor.slice(prefix.length));
  const harness = HARNESS_MARKERS.find(
    ([marker]) => readEnv(marker) !== undefined
  );
  return harness === undefined ? null : sessionAgentName(harness[1]);
}

export function fitsRole(agent: string, by: string): boolean {
  return agent === by || agent.split(':').includes(by);
}

export type Turn =
  | {readonly yours: true; readonly agent: string | null}
  | {
      readonly yours: false;
      readonly agent: string;
      readonly why: string;
      readonly hint: string;
    };

const NOT_YOURS_HINT =
  'Do none of this phase’s work and record nothing for it. Tell the agent it is for with agent_send, or tell the person, and end your turn. A session is given its name by the person who starts it (LILCADDIE_AGENT).';

function whoPassed(
  ctx: EngineContext,
  runId: RunId,
  phaseId: string
): string | null {
  const rows = ctx.store.db
    .select({payload: events.payload})
    .from(events)
    .where(and(eq(events.runId, runId), eq(events.kind, 'phase.passed')))
    .orderBy(desc(events.seq))
    .limit(MAX_PASSES_READ)
    .all();
  for (const row of rows) {
    let json: unknown;
    try {
      json = JSON.parse(row.payload);
    } catch {
      continue;
    }
    const passed = passedSchema.safeParse(json);
    if (passed.success && passed.data.phase === phaseId) {
      return passed.data.agent;
    }
  }
  return null;
}

export interface OnBehalf {
  readonly agent: string;
}

function actingAgent(ctx: EngineContext, behalf?: OnBehalf): string | null {
  return callerAgent(ctx.actor) ?? behalf?.agent ?? null;
}

export function passedBy(
  ctx: EngineContext,
  runId: RunId,
  phaseId: string
): string | null {
  return whoPassed(ctx, runId, phaseId);
}

export function turnOf(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase,
  behalf?: OnBehalf
): Turn {
  const agent = actingAgent(ctx, behalf);
  if (agent === null) return {yours: true, agent};
  if (phase.by !== undefined && !fitsRole(agent, phase.by)) {
    return {
      yours: false,
      agent,
      why: `Phase "${phase.id}" is for the agent "${phase.by}", and this session is "${agent}".`,
      hint: NOT_YOURS_HINT,
    };
  }
  for (const other of phase.apartFrom ?? []) {
    if (whoPassed(ctx, run.id, other) === agent) {
      return {
        yours: false,
        agent,
        why: `Phase "${phase.id}" is for another agent than the one that did "${other}", and this session ("${agent}") did that.`,
        hint: NOT_YOURS_HINT,
      };
    }
  }
  return {yours: true, agent};
}

export function assertTurn(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase,
  behalf?: OnBehalf
): void {
  const turn = turnOf(ctx, run, phase, behalf);
  if (!turn.yours) {
    throw new LilCaddieError(turn.why, {code: 'E_NOT_YOURS', hint: turn.hint});
  }
}

export function recordPassed(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  loop: Loop,
  phase: Phase,
  behalf?: OnBehalf
): void {
  const watched = loop.phases.some(
    other => other.apartFrom?.includes(phase.id) === true
  );
  if (!watched) return;
  const agent = actingAgent(ctx, behalf);
  if (agent === null) return;
  emit(ctx, tx, 'phase.passed', {phase: phase.id, agent}, run.id);
}
