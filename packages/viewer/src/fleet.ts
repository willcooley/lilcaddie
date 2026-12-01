import * as path from 'node:path';

import {
  findProjectRoot,
  listGitWorktrees,
  openProject,
  openRecord,
  resolveStoreFile,
} from '@lilcaddie/core';
import {nowIso} from '@lilcaddie/shared';

import {
  FLEET_HOURS,
  FLEET_WORKING_MINUTES,
  type FleetAgentView,
  type FleetView,
  type RunView,
} from './api.js';
import {canonical, readableRoots} from './applications.js';
import {stateView} from './snapshot.js';
import {checkoutId} from './work.js';

const MAX_RECORDS = 200;
const MAX_AGENTS = 200;

interface Checkout {
  readonly path: string;
  readonly branch: string | null;
  readonly main: boolean;
}

function checkoutsOf(root: string): readonly Checkout[] {
  const trees = listGitWorktrees(root)?.filter(tree => !tree.prunable);
  return trees === undefined || trees.length === 0
    ? [{path: root, branch: null, main: true}]
    : trees;
}

function runsOf(where: string): ReadonlyMap<string, RunView> {
  try {
    const session = openProject(where, {actor: 'viewer', createStore: false});
    try {
      return new Map(
        stateView(session.engine, where).runs.map(run => [run.id, run])
      );
    } finally {
      session.close();
    }
  } catch {
    return new Map();
  }
}

function agentsOf(
  checkout: Checkout,
  application: string,
  started: string,
  since: string,
  workingAfter: number
): {readonly agents: FleetAgentView[]; readonly truncated: boolean} {
  const record = openRecord(checkout.path, {createStore: false});
  let fleet;
  let holder;
  try {
    fleet = record.fleet(since);
    holder = record.checkoutHolder();
  } finally {
    record.close();
  }
  if (fleet.sessions.length === 0) {
    return {agents: [], truncated: fleet.truncated};
  }
  const runs = runsOf(checkout.path);
  return {
    truncated: fleet.truncated,
    agents: fleet.sessions.map(session => {
      const run =
        session.runId === null ? null : (runs.get(session.runId) ?? null);
      return {
        application,
        checkout: checkoutId(checkout.path),
        here: canonical(checkout.path) === canonical(started),
        branch: checkout.branch,
        harness: session.harness,
        session: session.session,
        firstAt: session.firstAt,
        lastAt: session.lastAt,
        prompts: session.prompts,
        tokens: session.tokens,
        holdsCheckout:
          holder !== null &&
          holder.session === session.session &&
          holder.harness === session.harness,
        run,
        state:
          run?.live === true && run.status !== 'active'
            ? 'waiting'
            : Date.parse(session.lastAt) > workingAfter
              ? 'working'
              : 'quiet',
      };
    }),
  };
}

export function fleetView(started: string): FleetView {
  const now = nowIso();
  const since = new Date(
    Date.parse(now) - FLEET_HOURS * 3_600_000
  ).toISOString();
  const workingAfter = Date.parse(now) - FLEET_WORKING_MINUTES * 60_000;
  const agents: FleetAgentView[] = [];
  const seen = new Set<string>();
  const unread: string[] = [];
  let records = 0;
  let truncated = false;
  for (const root of readableRoots(started)) {
    const checkouts = checkoutsOf(root);
    const main = checkouts.find(checkout => checkout.main) ?? checkouts[0];
    const application = path.basename(main?.path ?? root);
    for (const checkout of checkouts) {
      if (records >= MAX_RECORDS) {
        truncated = true;
        break;
      }
      try {
        const store = canonical(
          resolveStoreFile(findProjectRoot(checkout.path))
        );
        if (seen.has(store)) continue;
        seen.add(store);
        const found = agentsOf(
          checkout,
          application,
          started,
          since,
          workingAfter
        );
        records += 1;
        truncated ||= found.truncated;
        agents.push(...found.agents);
      } catch {
        unread.push(path.basename(checkout.path));
      }
    }
  }
  agents.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  return {
    now,
    agents: agents.slice(0, MAX_AGENTS),
    records,
    unread,
    truncated: truncated || agents.length > MAX_AGENTS,
  };
}
