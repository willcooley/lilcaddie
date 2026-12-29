import {
  ENV,
  LilCaddieError,
  MINUTE_MS,
  envFlag,
  inSandbox,
  nowIso,
  readEnv,
  type RunId,
} from '@lilcaddie/shared';

import type {Engine} from '../engine/engine.js';
import {fitsRole} from '../engine/roles.js';
import {MAX_GATE_TIMEOUT_MS} from '../loop/definition.js';
import {blocks, execCommandHere} from '../loop/gates.js';
import {LIVE_STATUSES, type RunStatus} from '../store/schema.js';

export const DEFAULT_DRIVE_ROUNDS = 10;
export const MAX_DRIVE_ROUNDS = 50;
const MAX_OUTPUT_CHARS = 4_000;
const MAX_PHASES_PER_ROUND = 100;

export const DEFAULT_DRIVE_WAITS = 0;
export const MAX_DRIVE_WAITS = 12;
export const DEFAULT_DRIVE_WAIT_MINUTES = 30;
export const MAX_DRIVE_WAIT_MINUTES = 300;

const DEFAULT_DRIVE_RETRIES = 0;
const MAX_DRIVE_RETRIES = 10;
const MAX_DRIVE_STALL_MINUTES = 240;
const RETRY_FIRST_WAIT_SECONDS = 10;
const RETRY_LONGEST_WAIT_SECONDS = 300;
const STALL_WATCH_MS = 15_000;

const DRIVE_ROUND_ENDINGS = [
  'worked',
  'not-started',
  'error',
  'timed-out',
  'stalled',
] as const;
export type DriveRoundEnding = (typeof DRIVE_ROUND_ENDINGS)[number];

export const DRIVE_ENDS = [
  'completed',
  'stopped',
  'rounds',
  'command',
  'unstaffed',
] as const;
export type DriveEnd = (typeof DRIVE_ENDS)[number];

export interface DriveRound {
  readonly round: number;
  readonly agent: string | null;
  readonly code: number;
  readonly timedOut: boolean;
  readonly ending: DriveRoundEnding;
  readonly status: RunStatus;
  readonly phase: string | null;
}

export interface DriveRoundResult {
  readonly ran: boolean;
  readonly code: number;
  readonly timedOut: boolean;
  readonly output: string;
}

export interface DriveRoundContext {
  readonly root: string;
  readonly marks: Readonly<Record<string, string>>;
  readonly timeoutMs: number;
  readonly signal: AbortSignal;
}

export interface DriveFailure {
  readonly round: number;
  readonly agent: string | null;
  readonly ending: DriveRoundEnding;
}

export interface DriveRetry {
  readonly agent: string | null;
  readonly ending: DriveRoundEnding;
  readonly attempt: number;
  readonly seconds: number;
}

export interface DriveAgent {
  readonly name: string | null;
  round(context: DriveRoundContext): Promise<DriveRoundResult>;
}

export function shellAgent(name: string | null, command: string): DriveAgent {
  return {
    name,
    round: async ({root, marks, timeoutMs, signal}) => {
      const ran = await execCommandHere(
        root,
        command,
        {timeoutMs, signal},
        marks
      );
      return {
        ran: ran.ran !== false,
        code: ran.code,
        timedOut: ran.timedOut,
        output: ran.output,
      };
    },
  };
}

export const MAX_DRIVE_AGENTS = 8;

export interface DriveOptions {
  readonly command?: string | undefined;
  readonly agents?: readonly DriveAgent[] | undefined;
  readonly loop?: string | undefined;
  readonly goal?: string | undefined;
  readonly rounds?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly onStart?: (() => void) | undefined;
  readonly onRound?: ((round: DriveRound) => void) | undefined;
  readonly waits?: number | undefined;
  readonly waitMinutes?: number | undefined;
  readonly onWait?: ((wait: number, minutes: number) => void) | undefined;
  readonly sleep?: ((ms: number) => Promise<void>) | undefined;
  readonly retries?: number | undefined;
  readonly stallMinutes?: number | undefined;
  readonly onRetry?: ((retry: DriveRetry) => void) | undefined;
  readonly watchEveryMs?: number | undefined;
}

export interface Drive {
  readonly run: RunId;
  readonly loop: string;
  readonly started: boolean;
  readonly status: RunStatus;
  readonly phase: string | null;
  readonly rounds: number;
  readonly end: DriveEnd;
  readonly failed: readonly string[];
  readonly failures: readonly DriveFailure[];
  readonly waited: number;
  readonly output: string;
}

export function roundCount(
  rounds: number | undefined,
  fallback: number,
  most: number
): number {
  const count = rounds ?? fallback;
  if (!Number.isInteger(count) || count < 1 || count > most) {
    throw new LilCaddieError(`${count} is not a number of rounds.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give a whole number from 1 to ${most}: how many times the command may be started while the run is still going.`,
    });
  }
  return count;
}

export function driveWaits(
  waits: number | undefined,
  minutes: number | undefined
): {readonly waits: number; readonly minutes: number} {
  const count = waits ?? DEFAULT_DRIVE_WAITS;
  if (!Number.isInteger(count) || count < 0 || count > MAX_DRIVE_WAITS) {
    throw new LilCaddieError(`${count} is not a number of waits.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give a whole number from 0 to ${MAX_DRIVE_WAITS}: how many times the driving may wait and start every harness again, once each has ended with an error.`,
    });
  }
  const length = minutes ?? DEFAULT_DRIVE_WAIT_MINUTES;
  if (
    !Number.isInteger(length) ||
    length < 1 ||
    length > MAX_DRIVE_WAIT_MINUTES
  ) {
    throw new LilCaddieError(`${length} minutes is not a time to wait.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give whole minutes from 1 to ${MAX_DRIVE_WAIT_MINUTES}.`,
    });
  }
  return {waits: count, minutes: length};
}

export function driveRecovery(
  retries: number | undefined,
  stallMinutes: number | undefined,
  roundMs: number
): {readonly retries: number; readonly stallMs: number | null} {
  const count = retries ?? DEFAULT_DRIVE_RETRIES;
  if (!Number.isInteger(count) || count < 0 || count > MAX_DRIVE_RETRIES) {
    throw new LilCaddieError(`${count} is not a number of retries.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give a whole number from 0 to ${MAX_DRIVE_RETRIES}: how many times in a row an agent whose round ended with an error, ran out of time or went quiet is started again before it is put aside.`,
    });
  }
  if (stallMinutes === undefined) return {retries: count, stallMs: null};
  if (
    !Number.isInteger(stallMinutes) ||
    stallMinutes < 1 ||
    stallMinutes > MAX_DRIVE_STALL_MINUTES
  ) {
    throw new LilCaddieError(
      `${stallMinutes} minutes is not a time after which a quiet round is stopped.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Give whole minutes from 1 to ${MAX_DRIVE_STALL_MINUTES}.`,
      }
    );
  }
  const stallMs = stallMinutes * MINUTE_MS;
  if (stallMs >= roundMs) {
    throw new LilCaddieError(
      `A stall time of ${stallMinutes} minute(s) is not shorter than the ${roundMs} ms one round may take, so it would never stop a round.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Give a shorter stall time, or a longer time for a round.',
      }
    );
  }
  return {retries: count, stallMs};
}

function retryWaitSeconds(failuresInARow: number): number {
  return Math.min(
    RETRY_FIRST_WAIT_SECONDS * 2 ** Math.max(0, failuresInARow - 1),
    RETRY_LONGEST_WAIT_SECONDS
  );
}

function roundEnding(
  result: DriveRoundResult,
  stoppedForQuiet: boolean
): DriveRoundEnding {
  if (stoppedForQuiet) return 'stalled';
  if (!result.ran) return 'not-started';
  if (result.timedOut) return 'timed-out';
  return result.code === 0 ? 'worked' : 'error';
}

function sleepFor(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

export function roundTime(timeoutMs: number | undefined): number {
  const time = timeoutMs ?? MAX_GATE_TIMEOUT_MS;
  if (!Number.isInteger(time) || time < 1 || time > MAX_GATE_TIMEOUT_MS) {
    throw new LilCaddieError(`${time} ms is not a time one round may take.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give milliseconds from 1 to ${MAX_GATE_TIMEOUT_MS} (an hour).`,
    });
  }
  return time;
}

export async function judgeRun(
  engine: Engine,
  runId: RunId,
  startedOn?: number,
  agent?: string
): Promise<RunStatus> {
  const behalf = agent === undefined ? undefined : {agent};
  let worked =
    startedOn === undefined || engine.getRun(runId).phaseIndex === startedOn;
  for (let phases = 0; phases < MAX_PHASES_PER_ROUND; phases++) {
    if (!worked) {
      if (engine.getRun(runId).status !== 'active') break;
      const ahead = await engine.checkGates(runId);
      if (ahead.some(blocks)) break;
    }
    if (!worked && !mayDo(engine, runId, agent ?? null)) break;
    const result = await engine.advance(runId, behalf);
    if (result.outcome !== 'advanced') break;
    worked = false;
  }
  return engine.getRun(runId).status;
}

function mayDo(engine: Engine, runId: RunId, name: string | null): boolean {
  const {phase} = engine.status();
  if (phase === null) return true;
  if (phase.by !== undefined && (name === null || !fitsRole(name, phase.by))) {
    return false;
  }
  return (
    name === null ||
    !(phase.apartFrom ?? []).some(
      other => engine.passedBy(runId, other) === name
    )
  );
}

const NO_PHASE_WORKED = -1;

// A run that is driven on where a person's approval was asked and given: judged as it stands before an agent is started, so that the approval is not made stale by what a round writes.
function approvalGiven(engine: Engine): boolean {
  const {phase, lastResults} = engine.status();
  if (phase === null) return false;
  const asked = new Set(
    phase.gates.filter(gate => gate.type === 'approval').map(gate => gate.id)
  );
  return lastResults.some(result => result.pass && asked.has(result.gate));
}

function assertDrivable(): void {
  if (!inSandbox()) {
    throw new LilCaddieError(
      'Nothing was started: a harness is driven only inside the sandbox, where what it may change is a copy.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'If you are the person: `lilcaddie run` in your own terminal starts the sandbox and drives the run there. If you are an agent: say so and end your turn.',
      }
    );
  }
  if (envFlag(ENV.driver) || envFlag(ENV.gate)) {
    throw new LilCaddieError(
      'Nothing was started: this process was itself started by a driver or by a gate, and neither drives another run.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Do the work of the current phase (`lilcaddie status` says what it is) and stop; the driver that started you judges it.',
      }
    );
  }
  if (readEnv(ENV.runner) !== undefined) {
    throw new LilCaddieError(
      'Nothing was started: this sandbox sends what its gates run to the person’s own machine, and a driven run’s gates are run where its work is.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Drive from the host with `lilcaddie run`, which works on a copy of the repository in a container of its own.',
      }
    );
  }
}

function runToDrive(
  engine: Engine,
  options: DriveOptions
): {readonly id: RunId; readonly loop: string; readonly started: boolean} {
  const current = engine.currentRun();
  const live = current !== null && LIVE_STATUSES.includes(current.status);
  if (options.loop !== undefined) {
    if (live) {
      throw new LilCaddieError(
        `Nothing was started: run ${current.id} (${current.loop}) is ${current.status}, and a driver ends no run to begin another.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Drive that run by leaving the loop out, or have the person end it first.',
        }
      );
    }
    const run = engine.startRun(options.loop, {
      goal: options.goal,
      harness: 'driver',
    });
    return {id: run.id, loop: run.loop, started: true};
  }
  if (current?.status === 'active') {
    return {id: current.id, loop: current.loop, started: false};
  }
  if (current !== null && live) {
    throw new LilCaddieError(
      `Nothing was started: run ${current.id} (${current.loop}) is ${current.status}, and waits for a person.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'The person looks at it with `lilcaddie status` and decides; a driver approves nothing and resumes nothing.',
      }
    );
  }
  if (current !== null) {
    throw new LilCaddieError(
      `Nothing was started: run ${current.id} (${current.loop}) is ${current.status}, and a run that has ended is not driven on.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Nothing is left of it to drive. To start another run, name a loop and what it is for: --loop <name> --goal <text>.',
      }
    );
  }
  throw new LilCaddieError(
    'Nothing was started: no run is active here to drive.',
    {
      code: 'E_INVALID_INPUT',
      hint: 'Name a loop to start a run of, and what it is for: --loop <name> --goal <text>.',
    }
  );
}

function watchForQuiet(
  engine: Engine,
  stallMs: number | null,
  everyMs: number | undefined,
  quiet: AbortController
): NodeJS.Timeout | undefined {
  if (stallMs === null) return undefined;
  const started = Date.parse(nowIso());
  const watch = setInterval(
    () => {
      let heard = started;
      try {
        const [newest] = engine.activity({limit: 1});
        if (newest !== undefined) {
          heard = Math.max(started, Date.parse(newest.createdAt));
        }
      } catch {
        // A record that cannot be read says nothing about quiet: stop nothing.
        return;
      }
      if (Date.parse(nowIso()) - heard >= stallMs) {
        clearInterval(watch);
        quiet.abort();
      }
    },
    everyMs ?? Math.min(STALL_WATCH_MS, stallMs)
  );
  return watch;
}

export async function driveRun(
  engine: Engine,
  root: string,
  options: DriveOptions
): Promise<Drive> {
  assertDrivable();
  const rounds = roundCount(
    options.rounds,
    DEFAULT_DRIVE_ROUNDS,
    MAX_DRIVE_ROUNDS
  );
  const timeoutMs = roundTime(options.timeoutMs);
  const waiting = driveWaits(options.waits, options.waitMinutes);
  const recovery = driveRecovery(
    options.retries,
    options.stallMinutes,
    timeoutMs
  );
  const agents: readonly DriveAgent[] =
    options.agents ??
    (options.command === undefined || options.command.trim() === ''
      ? []
      : [shellAgent(null, options.command)]);
  if (agents.length === 0 || agents.length > MAX_DRIVE_AGENTS) {
    throw new LilCaddieError(
      agents.length === 0
        ? 'There is no command to start as the agent.'
        : `A driving is given at most ${MAX_DRIVE_AGENTS} agents; ${agents.length} were given.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Name a harness, or give the command that starts one.',
      }
    );
  }
  const run = runToDrive(engine, options);
  // As at each phase judged below, `lilcaddie status` says what could not be sent.
  if (run.started) await engine.sendAfterRunMoved();

  let status: RunStatus = engine.getRun(run.id).status;
  let end: DriveEnd = 'rounds';
  let output = '';
  let done = 0;
  const out = new Set<DriveAgent>();
  const failed: string[] = [];
  const failures: DriveFailure[] = [];
  const inARow = new Map<DriveAgent, number>();
  let waited = 0;
  if (!run.started && status === 'active' && approvalGiven(engine)) {
    const first = agents.find(candidate =>
      mayDo(engine, run.id, candidate.name)
    );
    if (first !== undefined) {
      status = await judgeRun(
        engine,
        run.id,
        NO_PHASE_WORKED,
        first.name ?? undefined
      );
    }
  }
  while (done < rounds && status === 'active') {
    if (agents.every(candidate => out.has(candidate))) {
      if (waited >= waiting.waits) {
        end = 'command';
        break;
      }
      waited += 1;
      options.onWait?.(waited, waiting.minutes);
      await (options.sleep ?? sleepFor)(waiting.minutes * MINUTE_MS);
      out.clear();
    }
    const left = agents.filter(agent => !out.has(agent));
    const agent = left.find(candidate => mayDo(engine, run.id, candidate.name));
    if (agent === undefined) {
      end = 'unstaffed';
      break;
    }
    done += 1;
    if (done === 1) options.onStart?.();
    const startedOn = engine.getRun(run.id).phaseIndex;
    const quiet = new AbortController();
    const watch = watchForQuiet(
      engine,
      recovery.stallMs,
      options.watchEveryMs,
      quiet
    );
    let ran: DriveRoundResult;
    try {
      ran = await agent.round({
        root,
        marks: {
          [ENV.driver]: '1',
          [ENV.run]: run.id,
          ...(agent.name === null ? {} : {[ENV.agent]: agent.name}),
        },
        timeoutMs,
        signal: quiet.signal,
      });
    } finally {
      clearInterval(watch);
    }
    output = ran.output.slice(-MAX_OUTPUT_CHARS);
    const ending = roundEnding(ran, quiet.signal.aborted);
    const worked = ending === 'worked';
    status = worked
      ? await judgeRun(engine, run.id, startedOn, agent.name ?? undefined)
      : engine.getRun(run.id).status;
    options.onRound?.({
      round: done,
      agent: agent.name,
      code: ran.code,
      timedOut: ran.timedOut,
      ending,
      status,
      phase: engine.status().phase?.id ?? null,
    });
    if (worked) {
      inARow.set(agent, 0);
      continue;
    }
    failures.push({round: done, agent: agent.name, ending});
    if (status !== 'active') break;
    const count = (inARow.get(agent) ?? 0) + 1;
    inARow.set(agent, count);
    if (ending === 'not-started' || count > recovery.retries) {
      out.add(agent);
      failed.push(agent.name ?? 'command');
      continue;
    }
    if (done >= rounds) break;
    const seconds = retryWaitSeconds(count);
    options.onRetry?.({agent: agent.name, ending, attempt: count, seconds});
    await (options.sleep ?? sleepFor)(seconds * 1_000);
  }
  if (
    end === 'rounds' &&
    status === 'active' &&
    agents.every(candidate => out.has(candidate))
  ) {
    end = 'command';
  }
  if (end === 'rounds' && status !== 'active') {
    end = status === 'completed' ? 'completed' : 'stopped';
  }
  return {
    run: run.id,
    loop: run.loop,
    started: run.started,
    status,
    phase: engine.status().phase?.id ?? null,
    rounds: done,
    end,
    failed,
    failures,
    waited,
    output,
  };
}
