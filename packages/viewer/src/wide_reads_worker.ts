import * as fs from 'node:fs';
import * as path from 'node:path';
import {parentPort} from 'node:worker_threads';

import {gitDirectories, listGitWorktrees} from '@lilcaddie/core';
import {
  LilCaddieError,
  errorChain,
  invariant,
  isLilCaddieError,
} from '@lilcaddie/shared';

import {applicationsView, canonical, readableRoots} from './applications.js';
import {fleetView} from './fleet.js';
import {usageView} from './usage.js';
import {
  MAX_LISTED_CHECKOUTS,
  wideRequestSchema,
  worktreesStamp,
  type ListedCheckouts,
  type WideAsk,
  type WideReply,
} from './wide_reads.js';
import {
  LISTING_LIMIT_MS,
  hasRecord,
  keptCheckouts,
  resolveCheckout,
  workView,
} from './work.js';
import {readWorktrunk} from './worktrunk.js';

const port = parentPort;
invariant(port !== null, `${import.meta.url} runs only as a thread`);

const kept = keptCheckouts();

function folderOf(root: string, checkout: string): string {
  return resolveCheckout(readableRoots(root), checkout);
}

/** The main checkout of the repository a folder is in, as the files of git tell: git is not asked, and its answer may differ. */
function likelyMainOf(gitDirectory: string): string {
  const holder = path.dirname(gitDirectory);
  // One beside the main checkout has its own in `<main>/.git/worktrees/`.
  return path.basename(holder) === 'worktrees'
    ? path.resolve(holder, '..', '..')
    : holder;
}

// A checkout with no record yet is kept apart: one made a moment ago gets its record when its run starts.
function listCheckouts(root: string): ListedCheckouts {
  const recorded: string[] = [];
  const unrecorded: string[] = [];
  const mains = new Map<string, ListedCheckouts['mains'][number]>();
  const unanswered: string[] = [];
  const seen = new Set<string>();
  for (const application of readableRoots(root)) {
    if (seen.has(canonical(application)) || !fs.existsSync(application)) {
      continue;
    }
    const inGit = gitDirectories(application);
    const likelyMain = inGit === null ? application : likelyMainOf(inGit.own);
    // Before git is asked: a worktree added while it lists them then still shows as a change.
    const stamp = worktreesStamp(likelyMain);
    const listed = listGitWorktrees(application, LISTING_LIMIT_MS);
    if (listed === null && inGit !== null) {
      unanswered.push(application);
    }
    const main = listed?.find(tree => tree.main)?.path;
    if (main !== undefined && !mains.has(canonical(main))) {
      mains.set(canonical(main), {
        folder: main,
        stamp:
          canonical(main) === canonical(likelyMain)
            ? stamp
            : worktreesStamp(main),
      });
    }
    const trees = listed
      ?.filter(tree => !tree.prunable)
      .map(tree => tree.path) ?? [application];
    for (const tree of trees) {
      if (seen.has(canonical(tree))) continue;
      seen.add(canonical(tree));
      const into = hasRecord(tree) ? recorded : unrecorded;
      if (into.length < MAX_LISTED_CHECKOUTS) into.push(tree);
    }
  }
  return {recorded, unrecorded, mains: [...mains.values()], unanswered};
}

function viewOf(ask: WideAsk): unknown {
  switch (ask.view) {
    case 'applications':
      return applicationsView(ask.root, kept);
    case 'usage':
      return usageView(ask.root);
    case 'fleet':
      return fleetView(ask.root);
    case 'work': {
      const checkout =
        ask.checkout === null ? ask.root : folderOf(ask.root, ask.checkout);
      return workView(
        checkout,
        checkout,
        readWorktrunk(checkout),
        ask.root,
        kept
      );
    }
    case 'checkout':
      return folderOf(ask.root, ask.checkout);
    case 'checkouts':
      return listCheckouts(ask.root);
  }
}

function refusalOf(id: number, error: unknown): WideReply {
  if (!isLilCaddieError(error)) {
    return {
      id,
      ok: false,
      code: 'E_STORE',
      message: errorChain(error),
      hint: 'Reload the page. If it is refused again, run `lilcaddie doctor` in the repository.',
    };
  }
  const {code, message, hint} = error;
  if (hint === undefined) return {id, ok: false, code, message};
  // An error's message ends with its hint, which the error made of this answer adds again.
  const ending = new LilCaddieError('', {hint}).message;
  return {
    id,
    ok: false,
    code,
    message: message.slice(0, -ending.length),
    hint,
  };
}

function replyTo(id: number, ask: WideAsk): WideReply {
  try {
    return {id, ok: true, view: viewOf(ask)};
  } catch (error) {
    return refusalOf(id, error);
  }
}

port.on('message', (given: unknown) => {
  const {id, ask} = wideRequestSchema.parse(given);
  port.postMessage(replyTo(id, ask));
});
