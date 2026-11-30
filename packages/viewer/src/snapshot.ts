/**
 * Builds what the viewer shows from an engine. Read-only: every function here
 * only asks the engine questions.
 */
import * as path from 'node:path';

import {
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  describeGate,
  promptRecordSchema,
  tokenReadingSchema,
  type ActivityRow,
  type DecisionRow,
  type Engine,
  type LedgerEvent,
  type LatestGateResult,
  type Loop,
  type RunRow,
} from '@looprig/core';
import {
  LooprigError,
  assertNever,
  nowIso,
  parseId,
  truncate,
} from '@looprig/shared';

import {z} from 'zod';

import type {
  ActivityView,
  DecisionView,
  PromptView,
  RecordsView,
  TokenReadingView,
  EventView,
  GateView,
  PhaseState,
  PhaseView,
  RunDetailView,
  RunView,
  StateView,
} from './api.js';
import {visualsView} from './visuals.js';

/** Bounds on one answer (ENGINEERING.md D10). */
const MAX_RUNS = 50;
const MAX_EVENTS = 300;
const MAX_ACTIVITY = 300;
const MAX_PAYLOAD_CHARS = 600;
const MAX_INSTRUCTION_CHARS = 1_200;
/** The engine's default when a phase does not say how often it may retry. */
const DEFAULT_RETRIES = 2;
const MAX_PROMPTS = 200;
/** Events shown as recent, and how far back is read to find them. */
const MAX_RECENT = 40;
const RECENT_SCANNED = 400;
/** How far back the ledger is read for the project's list of events. */
const PROJECT_EVENTS_SCANNED = 2_000;
const MAX_TOKEN_READINGS = 500;
/** Hook records that have a view of their own, and are not tool calls. */
const NOT_TOOL_CALLS: ReadonlySet<string> = new Set([
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  'hook:pre-search',
]);
/** A decision's options, as stored: JSON in our own column, parsed back. */
const optionsSchema = z.array(z.string()).catch([]);
const DECISION_STATUS = z.enum([
  'applied',
  'pending-approval',
  'approved',
  'rejected',
]);

/** Parses a stored record, or null for one that is not in the form expected. */
function stored<T>(schema: z.ZodType<T>, json: string): T | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    // Cut short when it was stored: it cannot be read back.
    return null;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const LIVE: ReadonlySet<string> = new Set(['active', 'paused', 'escalated']);

function phaseState(run: RunRow, index: number): PhaseState {
  if (run.status === 'completed') return 'done';
  if (index < run.phaseIndex) return 'done';
  if (index > run.phaseIndex) return 'ahead';
  switch (run.status) {
    case 'active':
      return 'current';
    case 'paused':
    case 'escalated':
      return 'waiting';
    case 'failed':
    case 'aborted':
      return 'stopped';
    default:
      return assertNever(run.status, 'run status');
  }
}

/**
 * A loop's phases as the page draws them. With a run, each carries that run's
 * progress; without one, it is the bare definition.
 */
/** When a run was in one phase. */
interface PhaseTiming {
  readonly enteredAt: string;
  readonly leftAt: string | null;
  readonly visits: number;
}

/**
 * When a run entered and left each phase, from its `phase.entered` events: a
 * phase is left when the next one is entered, or when the run ends.
 */
function phaseTimings(engine: Engine, run: RunRow): Map<string, PhaseTiming> {
  const entries = engine
    .queryLedger({runId: run.id, kind: 'phase.entered', limit: 500})
    .events.map(event => ({
      phase:
        typeof event.payload['phase'] === 'string'
          ? event.payload['phase']
          : '',
      at: event.createdAt,
    }));
  const timings = new Map<string, PhaseTiming>();
  entries.forEach((entry, index) => {
    const known = timings.get(entry.phase);
    timings.set(entry.phase, {
      enteredAt: known?.enteredAt ?? entry.at,
      leftAt: entries[index + 1]?.at ?? run.endedAt,
      visits: (known?.visits ?? 0) + 1,
    });
  });
  return timings;
}

function phaseViews(
  run: RunRow | null,
  loop: Loop,
  results: readonly LatestGateResult[],
  timings: ReadonlyMap<string, PhaseTiming> = new Map()
): PhaseView[] {
  const byGate = new Map(
    results.map(result => [`${result.phase}\n${result.gate}`, result])
  );
  return loop.phases.map((phase, index) => {
    const then = phase.onFail?.then;
    const gates: GateView[] = phase.gates.map(gate => {
      const result = byGate.get(`${phase.id}\n${gate.id}`);
      return {
        id: gate.id,
        description: describeGate(gate),
        state: result === undefined ? 'unknown' : result.pass ? 'pass' : 'fail',
        message: truncate(result?.message ?? '', MAX_PAYLOAD_CHARS),
      };
    });
    return {
      id: phase.id,
      title: phase.title,
      instructions: truncate(phase.instructions, MAX_INSTRUCTION_CHARS),
      state: run === null ? 'ahead' : phaseState(run, index),
      gates,
      retries: phase.onFail?.retry ?? DEFAULT_RETRIES,
      onFail: typeof then === 'object' ? 'goto' : (then ?? 'escalate'),
      goto: typeof then === 'object' ? then.goto : null,
      enteredAt: timings.get(phase.id)?.enteredAt ?? null,
      leftAt: timings.get(phase.id)?.leftAt ?? null,
      visits: timings.get(phase.id)?.visits ?? 0,
    };
  });
}

/** One run as the page shows it, with its loop's phases if still defined. */
function runView(engine: Engine, run: RunRow): RunView {
  const loop = engine.loopNames().includes(run.loop)
    ? engine.loop(run.loop)
    : null;
  const readings = engine
    .activity({runId: run.id, name: TOKENS_ACTIVITY, limit: MAX_TOKEN_READINGS})
    .flatMap(row => {
      const reading = stored(tokenReadingSchema, row.args);
      return reading === null ? [] : [reading.delta];
    });
  const questions = engine
    .decisions(run.id)
    .filter(row => row.source === 'agent');
  return {
    id: run.id,
    loop: run.loop,
    goal: run.goal,
    status: run.status,
    live: LIVE.has(run.status),
    phase: run.phase,
    phaseIndex: run.phaseIndex,
    attempt: run.attempt,
    iteration: run.iteration,
    harness: run.harness,
    reason: run.reason,
    startedAt: run.startedAt,
    updatedAt: run.updatedAt,
    endedAt: run.endedAt,
    phases:
      loop === null
        ? null
        : phaseViews(
            run,
            loop,
            engine.gateResults(run.id),
            phaseTimings(engine, run)
          ),
    loopChanged: loop !== null && loop.hash !== run.loopHash,
    tokens:
      readings.length === 0
        ? null
        : readings.reduce((sum, delta) => sum + delta, 0),
    questions: questions.length,
    questionsWaiting: questions.filter(row => row.status === 'pending-approval')
      .length,
  };
}

/** Everything the page's first screen needs: the cursor and recent runs. */
export function stateView(engine: Engine, root: string): StateView {
  const cursor = engine.cursor();
  const runs = engine.runs(MAX_RUNS);
  const defined = engine.loopNames();
  const head = engine.ledgerHead();
  const loopOf = new Map(runs.map(run => [run.id as string, run.loop]));
  return {
    project: path.basename(root),
    now: nowIso(),
    head,
    waiting: runs.flatMap(run =>
      engine
        .decisions(run.id)
        .filter(
          row => row.source === 'agent' && row.status === 'pending-approval'
        )
        .map(row => ({
          id: row.id,
          runId: run.id,
          loop: run.loop,
          question: row.question,
          chosen: row.chosen,
          rule: row.rule,
          createdAt: row.createdAt,
        }))
    ),
    recent: engine
      // The ledger pages forwards, so the newest are read from near its end.
      .queryLedger({
        after: Math.max(0, head - RECENT_SCANNED),
        limit: RECENT_SCANNED,
      })
      .events.filter(event => event.kind !== 'activity.recorded')
      .slice(-MAX_RECENT)
      .reverse()
      .map(event => ({
        seq: event.seq,
        kind: event.kind,
        actor: event.actor,
        createdAt: event.createdAt,
        runId: event.runId,
        loop: event.runId === null ? null : (loopOf.get(event.runId) ?? null),
        payload: truncate(JSON.stringify(event.payload), MAX_PAYLOAD_CHARS),
      })),
    cursor: {
      status: cursor.status,
      epoch: cursor.epoch,
      hops: cursor.hops,
      runId: cursor.runId,
      reason: cursor.reason,
    },
    runs: runs.map(run => runView(engine, run)),
    workflows: [
      ...defined.map(name => {
        const loop = engine.loop(name);
        return {
          name,
          description: loop.description,
          phases: phaseViews(null, loop, []),
        };
      }),
      ...[...new Set(runs.map(run => run.loop))]
        .filter(name => !defined.includes(name))
        .map(name => ({name, description: '', phases: null})),
    ].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
  };
}

/** The workflow of each run, for records that only carry a run's id. */
type LoopOf = (runId: string | null) => string | null;

function decisionView(row: DecisionRow, loopOf: LoopOf): DecisionView {
  return {
    id: row.id,
    runId: row.runId,
    loop: loopOf(row.runId),
    phase: row.phase,
    question: row.question,
    chosen: row.chosen,
    options: stored(optionsSchema, row.options) ?? [],
    rationale: row.rationale,
    reversibility: row.reversibility,
    confidence: row.confidence,
    status: DECISION_STATUS.catch('applied').parse(row.status),
    source: row.source,
    rule: row.rule,
    note: row.note,
    resolvedBy: row.resolvedBy,
    createdAt: row.createdAt,
  };
}

function promptViews(
  rows: readonly ActivityRow[],
  loopOf: LoopOf
): PromptView[] {
  return rows.flatMap(row => {
    const record = stored(promptRecordSchema, row.args);
    return record === null
      ? []
      : [
          {
            id: row.id,
            runId: row.runId,
            loop: loopOf(row.runId),
            text: record.prompt,
            chars: record.chars,
            actor: row.actor,
            createdAt: row.createdAt,
          },
        ];
  });
}

function tokenViews(
  rows: readonly ActivityRow[],
  loopOf: LoopOf
): TokenReadingView[] {
  return rows.flatMap(row => {
    const reading = stored(tokenReadingSchema, row.args);
    return reading === null
      ? []
      : [
          {
            at: row.createdAt,
            runId: row.runId,
            loop: loopOf(row.runId),
            delta: reading.delta,
            total: reading.total,
            input: reading.input,
            output: reading.output,
            cacheRead: reading.cacheRead,
            cacheWrite: reading.cacheWrite,
          },
        ];
  });
}

function callViews(
  rows: readonly ActivityRow[],
  loopOf: LoopOf
): ActivityView[] {
  return rows
    .filter(row => !NOT_TOOL_CALLS.has(row.name))
    .map(row => ({
      id: row.id,
      runId: row.runId,
      loop: loopOf(row.runId),
      source: row.source,
      name: row.name,
      ok: row.ok,
      errorMessage: row.errorMessage,
      durationMs: row.durationMs,
      actor: row.actor,
      createdAt: row.createdAt,
      args: truncate(row.args, MAX_PAYLOAD_CHARS),
    }));
}

function eventView(event: LedgerEvent, loopOf: LoopOf): EventView {
  return {
    seq: event.seq,
    runId: event.runId,
    loop: loopOf(event.runId),
    kind: event.kind,
    actor: event.actor,
    createdAt: event.createdAt,
    payload: truncate(JSON.stringify(event.payload), MAX_PAYLOAD_CHARS),
  };
}

/**
 * The project's records by category, across every run, newest first: what
 * the Decisions, Prompts, Activity and Usage pages list.
 */
export function recordsView(engine: Engine): RecordsView {
  const runs = engine.runs(MAX_RUNS);
  const loops = new Map(runs.map(run => [run.id as string, run.loop]));
  const loopOf: LoopOf = runId =>
    runId === null ? null : (loops.get(runId) ?? null);
  const head = engine.ledgerHead();
  return {
    decisions: runs
      .flatMap(run => engine.decisions(run.id))
      .filter(row => row.source === 'agent')
      .sort((a, b) => b.eventSeq - a.eventSeq)
      .slice(0, MAX_EVENTS)
      .map(row => decisionView(row, loopOf)),
    prompts: promptViews(
      engine.activity({name: PROMPT_ACTIVITY, limit: MAX_PROMPTS}),
      loopOf
    ),
    tokens: tokenViews(
      engine.activity({name: TOKENS_ACTIVITY, limit: MAX_TOKEN_READINGS}),
      loopOf
    ),
    events: engine
      // The ledger pages forwards, so the newest are read from near its end.
      .queryLedger({
        after: Math.max(0, head - PROJECT_EVENTS_SCANNED),
        limit: PROJECT_EVENTS_SCANNED,
      })
      .events.filter(event => event.kind !== 'activity.recorded')
      .slice(-MAX_EVENTS)
      .reverse()
      .map(event => eventView(event, loopOf)),
    calls: callViews(engine.activity({limit: MAX_ACTIVITY * 2}), loopOf).slice(
      0,
      MAX_ACTIVITY
    ),
  };
}

/**
 * One run with its ledger events and activity, newest first.
 *
 * @param rawId The run id as it arrived in the URL; it is parsed, not trusted.
 * @param root The checkout the run happened in, where its screenshots are.
 * @throws LooprigError `E_INVALID_INPUT` for something that is not a run id,
 *     `E_NOT_FOUND` for one that names no run.
 */
export function runDetailView(
  engine: Engine,
  rawId: string,
  root: string
): RunDetailView {
  const runId = parseId('run', rawId);
  const run = engine
    .runs(MAX_RUNS * 4)
    .find(candidate => candidate.id === runId);
  if (run === undefined) {
    throw new LooprigError(`There is no run "${rawId}".`, {
      code: 'E_NOT_FOUND',
      hint: 'Pick a run from the list.',
    });
  }
  const loopOf: LoopOf = () => run.loop;
  // The ledger pages forwards; a run's history is read whole, then reversed,
  // so the newest events are the ones kept when it is long.
  const collected: EventView[] = [];
  let after = 0;
  let more = true;
  while (more && collected.length < MAX_EVENTS * 4) {
    const page = engine.queryLedger({runId, after, limit: 500});
    for (const event of page.events) collected.push(eventView(event, loopOf));
    more = page.events.length > 0 && page.next !== after;
    after = page.next;
  }
  const events = collected
    // Tool calls have their own tab; here they would bury everything else.
    .filter(event => event.kind !== 'activity.recorded')
    .reverse();
  const activity = callViews(
    engine.activity({runId, limit: MAX_ACTIVITY + 1}),
    loopOf
  );
  return {
    run: runView(engine, run),
    visuals: visualsView(engine, root, runId),
    // What the loop's own policy decided (advance, retry) is in the ledger;
    // this is the questions an agent raised. Told in order, oldest first.
    decisions: engine
      .decisions(runId)
      .filter(row => row.source === 'agent')
      .map(row => decisionView(row, loopOf)),
    prompts: promptViews(
      engine.activity({runId, name: PROMPT_ACTIVITY, limit: MAX_PROMPTS}),
      loopOf
    ).reverse(),
    tokens: tokenViews(
      engine.activity({
        runId,
        name: TOKENS_ACTIVITY,
        limit: MAX_TOKEN_READINGS,
      }),
      loopOf
    ).reverse(),
    events: events.slice(0, MAX_EVENTS),
    activity: activity.slice(0, MAX_ACTIVITY),
    truncated: events.length > MAX_EVENTS || activity.length > MAX_ACTIVITY,
  };
}
