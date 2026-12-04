import * as path from 'node:path';

import {
  LilCaddieError,
  NAME_PATTERN,
  isLilCaddieError,
  type RunId,
} from '@lilcaddie/shared';

import {assertHuman} from '../engine/context.js';
import {addWorktree, removeWorktree} from '../orchestrator/worktree.js';
import {MAX_GOAL_CHARS} from '../work/work.js';
import {loadProject, openProject} from './project.js';
import {trustProblem} from './trust.js';
import {copyDefinitions} from './tune.js';

export interface BesideOptions {
  readonly loop: string;
  readonly goal?: string | undefined;
  readonly name: string;
  readonly requireTrust?: boolean | undefined;
  readonly actor?: string | undefined;
  readonly harness?: string | undefined;
}

export interface Beside {
  readonly path: string;
  readonly branch: string;
  readonly runId: RunId;
}

function refused(message: string, hint: string): never {
  throw new LilCaddieError(message, {code: 'E_INVALID_INPUT', hint});
}

function leftBehind(cause: unknown, folder: string, branch: string): Error {
  const why =
    cause instanceof Error ? cause.message : 'The run could not be started.';
  return new LilCaddieError(
    `${why}\nThe checkout made for it could not be taken away again: ${folder} and the branch ${branch} are still there.`,
    {
      code: isLilCaddieError(cause) ? cause.code : 'E_LILCADDIE',
      hint: `Put right what stopped the run, then remove what was left: git worktree remove --force "${folder}", then git branch -D ${branch}.`,
      cause,
    }
  );
}

export function startBeside(start: string, options: BesideOptions): Beside {
  assertHuman('start a run in a checkout of its own');
  return startRunBeside(start, options);
}

/** The same with no check of who asks: the caller decides who may. */
export function startRunBeside(start: string, options: BesideOptions): Beside {
  const {loop, goal, name} = options;
  if (!NAME_PATTERN.test(name)) {
    refused(
      `"${name}" cannot name a checkout: it becomes a folder and a branch.`,
      'Use lower case, digits and hyphens, e.g. login-fix.'
    );
  }
  if (goal !== undefined && goal.length > MAX_GOAL_CHARS) {
    refused(
      `The goal is ${goal.length} characters and may be at most ${MAX_GOAL_CHARS}.`,
      'Say what the run is for in a sentence or two; the detail belongs in its documents.'
    );
  }
  const project = loadProject(start);
  if (!project.loops.has(loop)) {
    throw new LilCaddieError(`There is no loop "${loop}".`, {
      code: 'E_NOT_FOUND',
      hint: `Loops here: ${[...project.loops.keys()].sort().join(', ') || 'none'}.`,
    });
  }
  if (options.requireTrust === true) {
    const problem = trustProblem(project.root);
    if (problem !== null) {
      throw new LilCaddieError(`Nothing was made. ${problem}`, {
        code: 'E_UNTRUSTED',
        hint: 'A person reads what its loops and gates would run, then runs `lilcaddie trust` in their own terminal.',
      });
    }
  }

  const branch = `run/${name}`;
  const made = addWorktree(
    project.root,
    branch,
    `${path.basename(project.root)}.${name}`
  );
  if (!made.ok) {
    refused(
      `No checkout was made for "${name}". ${made.problem}`,
      'This needs a git repository with at least one commit, and no folder or branch of that name already. Choose another name, or remove the one that is there.'
    );
  }
  try {
    copyDefinitions(project.root, made.path);
    const session = openProject(made.path, {
      actor: options.actor,
      requireTrust: options.requireTrust,
    });
    try {
      const run = session.engine.startRun(loop, {
        goal,
        harness: options.harness ?? 'cli',
      });
      return {path: made.path, branch, runId: run.id};
    } finally {
      session.close();
    }
  } catch (error) {
    try {
      removeWorktree(project.root, made.path, branch);
    } catch {
      // The clean-up failed too. What the person needs first is why the run was not started.
      throw leftBehind(error, made.path, branch);
    }
    throw error;
  }
}
