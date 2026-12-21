import {LilCaddieError, agentEnvMarker, canonicalJson} from '@lilcaddie/shared';

import {statelessGateSchema, type Gate, type Loop} from '../loop/definition.js';
import {
  evaluateGates,
  execCommand,
  gatesPass,
  type GateContext,
  type GateResult,
} from '../loop/gates.js';
import {changedFromRef, worktreeFingerprint} from '../orchestrator/worktree.js';
import {loadProject} from './project.js';
import {DEFINITION_PATHS, trustProblem} from './trust.js';

export interface JudgedGate {
  readonly phases: readonly string[];
  readonly result: GateResult;
}

export interface UnjudgedGate {
  readonly phase: string;
  readonly gate: string;
  readonly type: string;
  readonly why: string;
}

export type CiVerdict =
  | {
      readonly outcome: 'definitions-changed';
      readonly loop: string;
      readonly base: string;
      readonly changed: readonly string[];
    }
  | {
      readonly outcome: 'judged';
      readonly loop: string;
      readonly base: string;
      readonly pass: boolean;
      readonly judged: readonly JudgedGate[];
      readonly unjudged: readonly UnjudgedGate[];
    };

const NEEDS_THE_RECORD =
  'It reads a run’s record, and a CI job has none: it is judged where the run is.';

function sameGate(gate: Gate): string {
  return canonicalJson(
    Object.fromEntries(Object.entries(gate).filter(([key]) => key !== 'id'))
  );
}

function plan(loop: Loop): {
  readonly toJudge: ReadonlyArray<{gate: Gate; phases: string[]}>;
  readonly unjudged: UnjudgedGate[];
} {
  const toJudge = new Map<string, {gate: Gate; phases: string[]}>();
  const unjudged: UnjudgedGate[] = [];
  for (const phase of loop.phases) {
    for (const gate of phase.gates) {
      const observed = gate.mode === 'observe';
      if (observed || !statelessGateSchema.safeParse(gate).success) {
        unjudged.push({
          phase: phase.id,
          gate: gate.id,
          type: gate.type,
          why: observed
            ? 'It is in observe mode, and blocks nothing.'
            : NEEDS_THE_RECORD,
        });
        continue;
      }
      const key = sameGate(gate);
      const known = toJudge.get(key);
      if (known === undefined) toJudge.set(key, {gate, phases: [phase.id]});
      else known.phases.push(phase.id);
    }
  }
  return {toJudge: [...toJudge.values()], unjudged};
}

export interface FolderVerdict {
  readonly pass: boolean;
  readonly judged: readonly JudgedGate[];
  readonly unjudged: readonly UnjudgedGate[];
}

/**
 * Judges a folder with the gates of `loop` that need no run. The loop is the
 * caller's to have trusted; the folder is where the gates run and what they
 * read, and need not be where the loop was loaded from.
 */
export async function judgeFolder(
  loop: Loop,
  folder: string
): Promise<FolderVerdict> {
  const {toJudge, unjudged} = plan(loop);
  if (toJudge.length === 0) {
    throw new LilCaddieError(
      `The loop "${loop.name}" has no gate that can be judged from the repository alone.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A CI job judges `command`, `file` and `grep` gates. Name a loop that has one, or add the command that proves the work (its tests) as a `command` gate.',
      }
    );
  }
  const judged: JudgedGate[] = [];
  for (const {gate, phases} of toJudge) {
    const phase = loop.phases.find(candidate => candidate.id === phases[0]);
    if (phase === undefined) continue;
    const context: GateContext = {
      root: folder,
      phase,
      exec: (command, execOptions) => execCommand(folder, command, execOptions),
      evidence: () => [],
      outputs: () => ({}),
      approvals: () => [],
      approvalProblems: () => [],
      artifact: () => null,
      phaseSnapshot: () => ({}),
      fingerprint: () => worktreeFingerprint(folder),
      changes: () => null,
      runChanges: () => null,
      memories: () => [],
      instructions: () => null,
      wrote: () => undefined,
    };
    const [result] = await evaluateGates(context, [gate]);
    if (result !== undefined) judged.push({phases, result});
  }
  return {
    pass:
      judged.length === toJudge.length &&
      gatesPass(judged.map(entry => entry.result)),
    judged,
    unjudged,
  };
}

export async function judgeChange(
  start: string,
  options: {
    readonly loop: string;
    readonly base: string;
    readonly trustBase?: boolean | undefined;
  }
): Promise<CiVerdict> {
  const marker = agentEnvMarker();
  if (marker !== undefined) {
    throw new LilCaddieError(
      `Refusing to judge a change this way from inside an agent process (${marker} is set).`,
      {
        code: 'E_HUMAN_ONLY',
        hint: 'This runs a repository’s gates on the say-so of a branch, not of a person, and is for a CI job. Here, use loop_advance or `lilcaddie check`: they run the gates once a person has run `lilcaddie trust`.',
      }
    );
  }
  const project = loadProject(start);
  const loop = project.loops.get(options.loop);
  if (loop === undefined) {
    throw new LilCaddieError(`There is no loop "${options.loop}".`, {
      code: 'E_NOT_FOUND',
      hint: `Loops here: ${[...project.loops.keys()].sort().join(', ') || 'none'}.`,
    });
  }
  if (options.trustBase !== true) {
    const problem = trustProblem(project.root);
    if (problem !== null) {
      throw new LilCaddieError(`Nothing was run. ${problem}`, {
        code: 'E_UNTRUSTED',
        hint: `On your own machine: read what its loops and gates would run, then run \`lilcaddie trust\`. On a CI runner, where nobody can: pass --trust-base, which runs them because they are exactly what "${options.base}" has.`,
      });
    }
  }
  const changed = changedFromRef(project.root, options.base, DEFINITION_PATHS);
  if (changed === null) {
    throw new LilCaddieError(
      `The definitions could not be compared with "${options.base}".`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Name a branch, tag or commit that exists in this checkout, e.g. --base origin/main, and fetch it first: a shallow clone of one commit does not have it (actions/checkout: fetch-depth: 0).',
      }
    );
  }
  if (changed.length > 0) {
    return {
      outcome: 'definitions-changed',
      loop: loop.name,
      base: options.base,
      changed,
    };
  }
  return {
    outcome: 'judged',
    loop: loop.name,
    base: options.base,
    ...(await judgeFolder(loop, project.root)),
  };
}
