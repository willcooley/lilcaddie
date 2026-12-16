import {
  LilCaddieError,
  isLilCaddieError,
  parseId,
  type WorkId,
} from '@lilcaddie/shared';

import type {WorkItem} from '../work/work.js';
import {removeWorktree} from '../orchestrator/worktree.js';
import {
  prepareCheckout,
  untrustedPreparation,
  type Prepared,
} from './prepare.js';
import {hasPreparation, loadProject, openProject} from './project.js';
import {trustProblem} from './trust.js';
import {copyDefinitions} from './tune.js';

export interface WorkCheckout {
  readonly item: WorkItem;
  readonly path: string;
  readonly branch: string;
  /** What preparing the checkout did; null where the repository states nothing. */
  readonly prepared: Prepared | null;
}

/**
 * Takes a piece of ready work and makes the checkout to do it in, with this
 * repository's definitions copied in so that it keeps a record of its own,
 * prepared as the repository states. A checkout whose preparation fails is
 * kept, with the claim, for the person to look into. For a person.
 */
export async function startWorkCheckout(
  start: string,
  workId: string,
  options: {
    readonly minutes?: number | undefined;
    readonly actor?: string | undefined;
  } = {}
): Promise<WorkCheckout> {
  const id = parseId('work', workId);
  const project = loadProject(start);
  const {preparation} = project;
  if (hasPreparation(preparation)) {
    const problem = trustProblem(project.root);
    if (problem !== null) {
      throw untrustedPreparation(
        `Work ${id} was not started, and nothing was made. ${problem}`,
        ' The work is still in the queue.'
      );
    }
  }
  const session = openProject(project.root, {actor: options.actor});
  let started: {item: WorkItem; path: string; branch: string};
  try {
    started = session.engine.startWork(id, options.minutes);
  } finally {
    session.close();
  }
  try {
    copyDefinitions(project.root, started.path);
    const prepared = await prepareCheckout(project.root, started.path, {
      actor: options.actor,
    });
    return {...started, prepared};
  } catch (error) {
    throw undoStart(project.root, id, started, options.actor, error);
  }
}

/**
 * Takes back what starting the work made, after something failed before the
 * checkout could be used: the claim, the checkout and its branch. Says what
 * failed and anything that could not be taken back.
 */
function undoStart(
  root: string,
  id: WorkId,
  started: {readonly path: string; readonly branch: string},
  actor: string | undefined,
  cause: unknown
): LilCaddieError {
  const left: string[] = [];
  const said = (error: unknown): string =>
    error instanceof Error ? error.message : String(error);
  try {
    removeWorktree(root, started.path, started.branch);
  } catch (error) {
    left.push(
      `the checkout ${started.path} and the branch ${started.branch} (${said(error)})`
    );
  }
  try {
    const session = openProject(root, {actor});
    try {
      session.engine.releaseWork(id, 'Its checkout could not be made ready.');
    } finally {
      session.close();
    }
  } catch (error) {
    left.push(`the claim on ${id} (${said(error)})`);
  }
  return new LilCaddieError(
    left.length === 0
      ? `Work ${id} was not started: ${said(cause)} Its claim was released, and its checkout and branch taken away.`
      : `Work ${id} was not started: ${said(cause)} These are still there: ${left.join('; ')}.`,
    {
      code: isLilCaddieError(cause) ? cause.code : 'E_LILCADDIE',
      hint:
        left.length === 0
          ? 'Put right what stopped it, then start the work again.'
          : `Put right what stopped it, remove what is still there (git worktree remove --force "${started.path}", git branch -D ${started.branch}, lilcaddie work release ${id}), then start the work again.`,
      cause,
    }
  );
}
