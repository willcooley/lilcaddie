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

import type {QueueItemView, WorkItemView, WorkState, WorkView} from './api.js';
import {stateView} from './snapshot.js';
import type {Forge} from './worktrunk.js';

function canonical(where: string): string {
  const resolved = path.resolve(where);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function checkoutId(where: string): string {
  return sha256(canonical(where)).slice(0, 12);
}

function projectState(tree: GitWorktree): WorkState {
  if (tree.prunable) return 'absent';
  if (!fs.existsSync(path.join(tree.path, PROJECT_DIR))) return 'absent';
  return fs.existsSync(resolveStoreFile(tree.path)) ? 'ready' : 'unused';
}

function checkouts(root: string): {
  readonly trees: readonly GitWorktree[];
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
        run: state.runs.find(run => run.live) ?? state.runs[0] ?? null,
        runs: state.runs.length,
        waiting: state.waiting.length + held,
      };
    } finally {
      session.close();
    }
  } catch (error) {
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

const MAX_QUEUE_SHOWN = 100;

function queueView(root: string): QueueItemView[] {
  try {
    const session = openProject(root, {actor: 'viewer', createStore: false});
    try {
      return session.engine
        .listWork({show: 'live', limit: MAX_QUEUE_SHOWN})
        .map(item => ({
          id: item.id,
          goal: item.goal,
          loop: item.loop,
          state:
            item.status === 'proposed'
              ? ('proposed' as const)
              : item.status === 'claimed'
                ? ('claimed' as const)
                : item.ready
                  ? ('ready' as const)
                  : ('waiting' as const),
          blockedBy: [...item.blockedBy],
          addedBy: item.addedBy,
          claimedBy: item.status === 'claimed' ? item.claimedBy : null,
          claimExpires: item.status === 'claimed' ? item.claimExpires : null,
          createdAt: item.createdAt,
        }));
    } finally {
      session.close();
    }
  } catch {
    return [];
  }
}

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
    queue: queueView(viewing),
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
