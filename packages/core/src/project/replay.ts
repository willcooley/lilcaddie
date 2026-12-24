import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {ENV, LilCaddieError, type RunId} from '@lilcaddie/shared';

import type {FrozenCase, GateCounts} from '../engine/cases.js';
import {assertHuman} from '../engine/context.js';
import type {Engine} from '../engine/engine.js';
import {execCommandHere, type ChildMarks} from '../loop/gates.js';
import {worktreeState} from '../orchestrator/worktree.js';
import type {RunStatus} from '../store/schema.js';
import {openStore} from '../store/store.js';
import {judgeRun, roundCount, roundTime} from './drive.js';
import {loadProject, type Project} from './project.js';
import {scratchEngine} from './rehearse.js';
import {assertLoadedAgreed, type AgreementOptions} from './trust.js';

export const DEFAULT_REPLAY_ROUNDS = 1;
export const MAX_REPLAY_ROUNDS = 20;
const MAX_OUTPUT_CHARS = 4_000;

export interface ReplayOptions extends AgreementOptions {
  readonly command: string;
  readonly rounds?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly anyTree?: boolean | undefined;
}

export interface ReplayGate {
  readonly phase: string;
  readonly gate: string;
  readonly before: number | null;
  readonly now: number | null;
}

export interface Replay {
  readonly case: RunId;
  readonly loop: string;
  readonly sameDefinition: boolean;
  readonly sameTree: boolean;
  readonly status: RunStatus;
  readonly rounds: number;
  readonly attempts: {readonly before: number; readonly now: number};
  readonly gates: readonly ReplayGate[];
  readonly output: string;
}

function inRecord<T>(
  project: Project,
  storeFile: string,
  act: (engine: Engine) => T
): T {
  const store = openStore(storeFile);
  try {
    return act(scratchEngine(project, store, project.loops, 'replay'));
  } finally {
    store.close();
  }
}

async function judge(
  project: Project,
  storeFile: string,
  runId: RunId
): Promise<RunStatus> {
  const store = openStore(storeFile);
  try {
    return await judgeRun(
      scratchEngine(project, store, project.loops, 'replay'),
      runId
    );
  } finally {
    store.close();
  }
}

export interface ReplayRunOptions {
  readonly command: string;
  readonly rounds: number;
  readonly timeoutMs: number;
  readonly marks?: ChildMarks | undefined;
}

export interface ReplayRun {
  readonly run: RunId;
  readonly loopHash: string;
  readonly status: RunStatus;
  readonly rounds: number;
  readonly counted: GateCounts;
  readonly output: string;
  readonly failed: FailedRound | null;
}

export interface FailedRound {
  readonly round: number;
  readonly code: number;
  readonly timedOut: boolean;
}

// lilcaddie's own commands exit 2 for "not yet": the work ran and is not done.
const RAN_EXIT_CODES: ReadonlySet<number> = new Set([0, 2]);

export async function replayRun(
  project: Project,
  storeFile: string,
  frozen: FrozenCase,
  options: ReplayRunOptions
): Promise<ReplayRun> {
  const run = inRecord(project, storeFile, engine =>
    engine.startRun(frozen.loop, {goal: frozen.goal ?? undefined})
  );
  let status: RunStatus = run.status;
  let output = '';
  let done = 0;
  let failed: FailedRound | null = null;
  while (done < options.rounds && status === 'active') {
    done += 1;
    const ran = await execCommandHere(
      project.root,
      options.command,
      {timeoutMs: options.timeoutMs},
      {[ENV.driver]: '1', [ENV.run]: run.id, ...options.marks}
    );
    output = ran.output.slice(-MAX_OUTPUT_CHARS);
    if (ran.timedOut || !RAN_EXIT_CODES.has(ran.code)) {
      failed = {round: done, code: ran.code, timedOut: ran.timedOut};
    }
    status = await judge(project, storeFile, run.id);
  }
  return {
    run: run.id,
    loopHash: run.loopHash,
    status,
    rounds: done,
    counted: inRecord(project, storeFile, engine => engine.gateCounts(run.id)),
    output,
    failed,
  };
}

function sideBySide(frozen: FrozenCase, replayed: GateCounts): ReplayGate[] {
  const key = (phase: string, gate: string): string => `${phase}\n${gate}`;
  const now = new Map(
    replayed.phases.flatMap(phase =>
      phase.gates.map(gate => [key(phase.phase, gate.gate), gate.failures])
    )
  );
  const rows: ReplayGate[] = [];
  const seen = new Set<string>();
  for (const phase of frozen.phases) {
    for (const gate of phase.gates) {
      const id = key(phase.phase, gate.gate);
      seen.add(id);
      rows.push({
        phase: phase.phase,
        gate: gate.gate,
        before: gate.failures,
        now: now.get(id) ?? null,
      });
    }
  }
  for (const phase of replayed.phases) {
    for (const gate of phase.gates) {
      if (seen.has(key(phase.phase, gate.gate))) continue;
      rows.push({
        phase: phase.phase,
        gate: gate.gate,
        before: null,
        now: gate.failures,
      });
    }
  }
  return rows;
}

function assertSameTree(
  root: string,
  frozen: FrozenCase,
  anyTree: boolean
): boolean {
  const tree = worktreeState(root);
  const changed = tree !== null && Object.keys(tree.dirty).length > 0;
  const same =
    frozen.commit !== null && tree?.head === frozen.commit && !changed;
  if (same || anyTree) return same;
  if (frozen.commit === null) {
    throw new LilCaddieError(
      'The case records no commit, so it cannot be replayed from the tree it began at.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Replay it on the tree as it is with --any-tree; the comparison is then of two starting points.',
      }
    );
  }
  throw new LilCaddieError(
    `Nothing was replayed: the case began at commit ${frozen.commit}, and this checkout is ${tree?.head ?? 'not a git working tree'}${changed ? ' with changes not committed' : ''}.`,
    {
      code: 'E_INVALID_INPUT',
      hint: `Make a checkout for it and replay there: \`git worktree add ../replay ${frozen.commit}\`. The command changes the checkout it works in. Or replay on this tree as it is with --any-tree.`,
    }
  );
}

export async function replayCase(
  start: string,
  frozen: FrozenCase,
  options: ReplayOptions
): Promise<Replay> {
  assertHuman('replay a case');
  const rounds = roundCount(
    options.rounds,
    DEFAULT_REPLAY_ROUNDS,
    MAX_REPLAY_ROUNDS
  );
  const timeoutMs = roundTime(options.timeoutMs);
  const project = loadProject(start);
  if (options.requireTrust === true) assertLoadedAgreed(project);
  if (!project.loops.has(frozen.loop)) {
    throw new LilCaddieError(
      `This project has no loop "${frozen.loop}", which the case was a run of.`,
      {
        code: 'E_NOT_FOUND',
        hint: `Loops here: ${[...project.loops.keys()].sort().join(', ') || 'none'}.`,
      }
    );
  }
  const sameTree = assertSameTree(
    project.root,
    frozen,
    options.anyTree === true
  );

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-replay-'));
  try {
    const storeFile = path.join(scratch, 'lilcaddie.db');
    const done = await replayRun(project, storeFile, frozen, {
      command: options.command,
      rounds,
      timeoutMs,
      marks: {[ENV.db]: storeFile},
    });
    return {
      case: frozen.run,
      loop: frozen.loop,
      sameDefinition: done.loopHash === frozen.loopHash,
      sameTree,
      status: done.status,
      rounds: done.rounds,
      attempts: {before: frozen.attempts, now: done.counted.attempts},
      gates: sideBySide(frozen, done.counted),
      output: done.output,
    };
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}
