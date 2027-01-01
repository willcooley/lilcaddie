import * as path from 'node:path';

import {
  LilCaddieError,
  NAME_PATTERN,
  isLilCaddieError,
  type RunId,
} from '@lilcaddie/shared';

import {assertHuman} from '../engine/context.js';
import {ticketKeyIn} from '../engine/named_ticket.js';
import type {StartingOn} from '../forward/read_ticket.js';
import {addWorktree, removeWorktree} from '../orchestrator/worktree.js';
import {MAX_GOAL_CHARS} from '../work/work.js';
import {
  prepareCheckout,
  untrustedPreparation,
  type Prepared,
} from './prepare.js';
import {hasPreparation, loadProject, openProject} from './project.js';
import {loadedProblem} from './trust.js';
import {copyDefinitions} from './tune.js';

export interface BesideOptions {
  readonly loop: string;
  readonly goal?: string | undefined;
  /** The key of the ticket the run is work on. */
  readonly ticket?: string | undefined;
  readonly name: string;
  readonly requireTrust?: boolean | undefined;
  readonly actor?: string | undefined;
  readonly harness?: string | undefined;
}

export interface Beside {
  readonly path: string;
  readonly branch: string;
  /** Null when preparing the checkout failed: no run is started in a checkout that is not ready. */
  readonly runId: RunId | null;
  /** What preparing the checkout did; null where the repository states nothing. */
  readonly prepared: Prepared | null;
  /** What was read of the ticket it was given. */
  readonly reading: TicketReading;
}

export interface TicketReading {
  /** The ticket's title and the server it was read from; neither where no ticket was read. */
  readonly title?: string | undefined;
  readonly readFrom?: string | undefined;
  /** Why the ticket was not read, for the person to be told. */
  readonly warnings: readonly string[];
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

/** Read as the checkout `root`, which is the one that is linked: the new one never is. */
async function readBeside(
  root: string,
  options: BesideOptions
): Promise<StartingOn> {
  if (options.ticket === undefined) return {goal: options.goal, warnings: []};
  const session = openProject(root, {
    actor: options.actor,
    requireTrust: options.requireTrust,
  });
  try {
    const {goal, ticket} = options;
    return await session.engine.startingOn({goal, ticket});
  } finally {
    session.close();
  }
}

export async function startBeside(
  start: string,
  options: BesideOptions
): Promise<Beside> {
  assertHuman('start a run in a checkout of its own');
  return startRunBeside(start, options);
}

/** The same with no check of who asks: the caller decides who may. */
export async function startRunBeside(
  start: string,
  options: BesideOptions
): Promise<Beside> {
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
  if (options.ticket !== undefined) ticketKeyIn(options.ticket);
  const project = loadProject(start);
  if (!project.loops.has(loop)) {
    throw new LilCaddieError(`There is no loop "${loop}".`, {
      code: 'E_NOT_FOUND',
      hint: `Loops here: ${[...project.loops.keys()].sort().join(', ') || 'none'}.`,
    });
  }
  if (options.requireTrust === true || hasPreparation(project.preparation)) {
    const problem = loadedProblem(project);
    if (problem !== null) {
      throw untrustedPreparation(`Nothing was made. ${problem}`);
    }
  }

  const starting = await readBeside(project.root, options);
  const reading: TicketReading = {
    title: starting.ticketWords?.title,
    readFrom: starting.readFrom,
    warnings: starting.warnings,
  };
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
    const prepared = await prepareCheckout(project.root, made.path, {
      actor: options.actor,
    });
    // A checkout that is not ready is kept for the person to look into, with no run in it.
    if (prepared !== null && !prepared.ready) {
      return {path: made.path, branch, runId: null, prepared, reading};
    }
    const session = openProject(made.path, {
      actor: options.actor,
      requireTrust: options.requireTrust,
    });
    try {
      const run = session.engine.startRun(loop, {
        goal: starting.goal,
        ticket: starting.ticket,
        ticketWords: starting.ticketWords,
        harness: options.harness ?? 'cli',
      });
      return {path: made.path, branch, runId: run.id, prepared, reading};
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
