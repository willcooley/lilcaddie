import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  PROJECT_DIR,
  changedWorktreeFiles,
  listGitWorktrees,
  openProject,
  openRecord,
  resolveStoreFile,
  type GitWorktree,
} from '@lilcaddie/core';
import {LilCaddieError, errorChain, nowIso, sha256} from '@lilcaddie/shared';

import type {QueueItemView, WorkItemView, WorkState, WorkView} from './api.js';
import {canonical} from './applications.js';
import {stateView} from './snapshot.js';
import type {Forge} from './worktrunk.js';

export function checkoutId(where: string): string {
  return sha256(canonical(where)).slice(0, 12);
}

/** Whether lilcaddie has kept a record of this checkout. */
export function hasRecord(checkout: string): boolean {
  try {
    return fs.existsSync(resolveStoreFile(checkout));
  } catch {
    // Not a project any more: it has no record to read.
    return false;
  }
}

function projectState(tree: GitWorktree): WorkState {
  if (tree.prunable) return 'absent';
  if (!fs.existsSync(path.join(tree.path, PROJECT_DIR))) return 'absent';
  return fs.existsSync(resolveStoreFile(tree.path)) ? 'ready' : 'unused';
}

export interface Checkouts {
  readonly trees: readonly GitWorktree[];
  readonly git: boolean;
}

export function checkouts(
  root: string,
  listed: readonly GitWorktree[] | null = listGitWorktrees(root)
): Checkouts {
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

/** How long git may take to list the checkouts of one application, where the others wait for it. */
export const LISTING_LIMIT_MS = 5_000;

type ListCheckouts = (
  root: string,
  timeoutMs: number
) => readonly GitWorktree[] | null;

function checkoutIn(
  root: string,
  id: string,
  list: ListCheckouts
): GitWorktree | undefined {
  if (!fs.existsSync(root)) return undefined;
  try {
    return checkouts(root, list(root, LISTING_LIMIT_MS)).trees.find(
      tree => checkoutId(tree.path) === id
    );
  } catch {
    // Passed over: one application that cannot be listed must not keep the checkouts of the others from opening.
    return undefined;
  }
}

/** The folder of the checkout with this id. The applications are asked in order, and none after the one that has it. */
export function resolveCheckout(
  roots: readonly string[],
  id: string,
  list: ListCheckouts = listGitWorktrees
): string {
  let tree: GitWorktree | undefined;
  for (const root of roots) {
    tree = checkoutIn(root, id, list);
    if (tree !== undefined) break;
  }
  if (tree === undefined || projectState(tree) !== 'ready') {
    throw new LilCaddieError(
      'That checkout is not one of this repository’s, or has no lilcaddie record.',
      {
        code: 'E_NOT_FOUND',
        hint: 'Open the Work page and choose a checkout listed there.',
      }
    );
  }
  return tree.path;
}

const RECORD_KEPT_MS = 60_000;
const CHANGES_KEPT_MS = 8_000;
const MAX_KEPT_CHECKOUTS = 200;

type RecordPart = Pick<
  WorkItemView,
  'project' | 'problem' | 'run' | 'runs' | 'waiting'
>;

// What was read of each checkout, kept so that a change in one does not have every other opened again.
// A record's part is kept while its newest ledger entry is the same, and for a minute at most: what the
// ledger does not carry, such as tokens used, is then never older than that.
export interface KeptCheckouts {
  readonly records: Map<
    string,
    {readonly head: number; readonly at: number; readonly part: RecordPart}
  >;
  readonly changes: Map<
    string,
    {readonly at: number; readonly count: number | null}
  >;
  // How long a count of changed files is used before git is asked again: asking costs a process for each checkout.
  readonly changesKeptMs: number;
}

export function keptCheckouts(): KeptCheckouts {
  return {
    records: new Map(),
    changes: new Map(),
    changesKeptMs: CHANGES_KEPT_MS,
  };
}

function headOf(checkout: string): number | null {
  try {
    const record = openRecord(checkout, {createStore: false});
    try {
      return record.ledgerHead();
    } finally {
      record.close();
    }
  } catch {
    return null;
  }
}

function changesOf(
  tree: GitWorktree,
  kept: KeptCheckouts | undefined,
  now: number
): number | null {
  if (tree.prunable) return null;
  const key = canonical(tree.path);
  const found = kept?.changes.get(key);
  if (
    kept !== undefined &&
    found !== undefined &&
    now - found.at < kept.changesKeptMs
  ) {
    return found.count;
  }
  const count = changedWorktreeFiles(tree.path)?.length ?? null;
  if (kept !== undefined) {
    if (kept.changes.size >= MAX_KEPT_CHECKOUTS) kept.changes.clear();
    kept.changes.set(key, {at: now, count});
  }
  return count;
}

function readRecord(tree: GitWorktree): RecordPart {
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
        project: 'ready',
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
      project: 'unreadable',
      problem: errorChain(error),
      run: null,
      runs: 0,
      waiting: 0,
    };
  }
}

function recordOf(
  tree: GitWorktree,
  kept: KeptCheckouts | undefined,
  now: number
): RecordPart {
  if (kept === undefined) return readRecord(tree);
  const key = canonical(tree.path);
  // The head is read before the record: a change in between is then seen as one the next time, never missed.
  const head = headOf(tree.path);
  const found = kept.records.get(key);
  if (
    head !== null &&
    found?.head === head &&
    now - found.at < RECORD_KEPT_MS
  ) {
    return found.part;
  }
  const part = readRecord(tree);
  if (head !== null && part.project === 'ready') {
    if (kept.records.size >= MAX_KEPT_CHECKOUTS) kept.records.clear();
    kept.records.set(key, {head, at: now, part});
  }
  return part;
}

function itemView(
  tree: GitWorktree,
  root: string,
  viewing: string,
  forge: Forge | undefined,
  kept: KeptCheckouts | undefined,
  now: number
): Omit<WorkItemView, 'changes'> {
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
    forge: forge ?? null,
  };
  if (project !== 'ready') {
    return {...item, project, problem: null, run: null, runs: 0, waiting: 0};
  }
  return {...item, ...recordOf(tree, kept, now)};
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
          external: item.external,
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
  started: string = root,
  kept?: KeptCheckouts,
  // For a caller that has already asked: git is a process each time.
  {trees, git}: Checkouts = checkouts(root)
): WorkView {
  const now = Date.parse(nowIso());
  const main = trees.find(tree => tree.main) ?? trees[0];
  return {
    application: path.basename(main?.path ?? root),
    git,
    worktrunk: forges !== null,
    queue: queueView(viewing),
    items: trees.map(tree => ({
      ...itemView(
        tree,
        started,
        viewing,
        tree.branch === null ? undefined : forges?.get(tree.branch),
        kept,
        now
      ),
      // Outside git there is nothing to count changes against, so git is not asked.
      changes: git ? changesOf(tree, kept, now) : null,
    })),
  };
}
