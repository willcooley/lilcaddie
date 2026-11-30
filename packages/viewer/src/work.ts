/**
 * Work in progress across a repository's checkouts.
 *
 * looprig keeps its record inside a working copy (`.looprig/state/`), so a
 * repository with several checkouts (git worktrees: one per bug or feature
 * under way, as Worktrunk sets them up) has several records, one each. This
 * gathers them into one list: each checkout, the branch it is on, and the
 * run going on there.
 *
 * Only checkouts git itself lists are ever read, and only for the repository
 * the viewer was started in and those a person added to their list of
 * applications. The page names a checkout by an id worked out from its path,
 * and that id is looked up in git's lists again on every request, so nothing
 * here can be pointed at a folder of someone's choosing.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  PROJECT_DIR,
  changedWorktreeFiles,
  listGitWorktrees,
  openProject,
  resolveStoreFile,
  type GitWorktree,
} from '@looprig/core';
import {LooprigError, errorChain, sha256} from '@looprig/shared';

import type {WorkItemView, WorkState, WorkView} from './api.js';
import {stateView} from './snapshot.js';
import type {Forge} from './worktrunk.js';

/** A path in the one form two spellings of it share. */
function canonical(where: string): string {
  const resolved = path.resolve(where);
  // Windows names a folder the same whatever its letters' case.
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** The id the page names a checkout by. */
export function checkoutId(where: string): string {
  return sha256(canonical(where)).slice(0, 12);
}

/** Whether a checkout holds a looprig project, and whether it has a record. */
function projectState(tree: GitWorktree): WorkState {
  if (tree.prunable) return 'absent';
  if (!fs.existsSync(path.join(tree.path, PROJECT_DIR))) return 'absent';
  // A project nothing has run in has no store yet, and reading must not be
  // what creates one.
  return fs.existsSync(resolveStoreFile(tree.path)) ? 'ready' : 'unused';
}

/**
 * The repository's checkouts, the main one first. A folder that is not in a
 * git repository is its own, only, checkout.
 */
function checkouts(root: string): {
  readonly trees: readonly GitWorktree[];
  /** False when `root` is not in a git repository. */
  readonly git: boolean;
} {
  const listed = listGitWorktrees(root);
  return listed === null
    ? {
        git: false,
        trees: [
          {
            path: root,
            head: null,
            branch: null,
            main: true,
            locked: false,
            prunable: false,
          },
        ],
      }
    : {git: true, trees: listed};
}

/**
 * The folder of the checkout the page asked for.
 *
 * @param roots The repositories it may be in: the one the viewer was started
 *     in, and those on the person's list.
 * @throws LooprigError `E_NOT_FOUND` when no checkout of those repositories
 *     has that id, or the one that has holds no looprig record to read.
 */
export function resolveCheckout(roots: readonly string[], id: string): string {
  const tree = roots
    .flatMap(root => (fs.existsSync(root) ? checkouts(root).trees : []))
    .find(found => checkoutId(found.path) === id);
  if (tree === undefined || projectState(tree) !== 'ready') {
    throw new LooprigError(
      'That checkout is not one of this repository’s, or has no looprig record.',
      {
        code: 'E_NOT_FOUND',
        hint: 'Open the Work page and choose a checkout listed there.',
      }
    );
  }
  return tree.path;
}

function itemView(
  tree: GitWorktree,
  root: string,
  viewing: string,
  forge: Forge | undefined
): WorkItemView {
  const project = projectState(tree);
  const item = {
    id: checkoutId(tree.path),
    path: tree.path,
    branch: tree.branch,
    main: tree.main,
    here: canonical(tree.path) === canonical(root),
    viewing: canonical(tree.path) === canonical(viewing),
    locked: tree.locked,
    missing: tree.prunable,
    changes: tree.prunable
      ? null
      : (changedWorktreeFiles(tree.path)?.length ?? null),
    forge: forge ?? null,
  };
  if (project !== 'ready') {
    return {...item, project, problem: null, run: null, runs: 0, waiting: 0};
  }
  try {
    const session = openProject(tree.path, {
      actor: 'viewer',
      createStore: false,
    });
    try {
      const state = stateView(session.engine, tree.path);
      const held = state.runs.filter(
        run => run.live && run.status !== 'active'
      ).length;
      return {
        ...item,
        project,
        problem: null,
        // The run that says how the work stands: the live one, else the newest.
        run: state.runs.find(run => run.live) ?? state.runs[0] ?? null,
        runs: state.runs.length,
        waiting: state.waiting.length + held,
      };
    } finally {
      session.close();
    }
  } catch (error) {
    // One checkout that cannot be read must not hide the others.
    return {
      ...item,
      project: 'unreadable',
      problem: errorChain(error),
      run: null,
      runs: 0,
      waiting: 0,
    };
  }
}

/**
 * Every checkout of the repository and the work in it.
 *
 * @param root A checkout of the repository to list.
 * @param viewing The checkout the page is looking at now.
 * @param forges What Worktrunk says about each branch, or null without it.
 * @param started The checkout the viewer was started in, when that is not
 *     `root`: the one an item is "here" for.
 */
export function workView(
  root: string,
  viewing: string,
  forges: ReadonlyMap<string, Forge> | null,
  started: string = root
): WorkView {
  const {trees, git} = checkouts(root);
  const main = trees.find(tree => tree.main) ?? trees[0];
  return {
    application: path.basename(main?.path ?? root),
    git,
    worktrunk: forges !== null,
    items: trees.map(tree =>
      itemView(
        tree,
        started,
        viewing,
        tree.branch === null ? undefined : forges?.get(tree.branch)
      )
    ),
  };
}
