import type {
  ApplicationsView,
  LiveRunView,
  LiveRunsView,
  UnreadCheckoutView,
} from './api.js';
import {applicationsView} from './applications.js';

export const MAX_LIVE_RUNS = 50;

const NOT_READ = 'Its record could not be read.';

function waitsOnAPerson(entry: LiveRunView): number {
  return entry.waiting ? 0 : 1;
}

export function liveRunsView(started: string): LiveRunsView {
  return liveRunsOf(applicationsView(started));
}

// For a caller that already has the applications view: reading every record twice is the cost to avoid.
export function liveRunsOf(view: ApplicationsView): LiveRunsView {
  const runs: LiveRunView[] = [];
  const unread: UnreadCheckoutView[] = [];
  for (const application of view.applications) {
    if (application.problem !== null) {
      unread.push({
        application: application.name,
        path: application.path,
        problem: application.problem,
      });
      continue;
    }
    for (const item of application.items) {
      if (item.project === 'unreadable') {
        unread.push({
          application: application.name,
          path: item.path,
          problem: item.problem ?? NOT_READ,
        });
        continue;
      }
      const {run} = item;
      if (run === null || !run.live) continue;
      runs.push({
        application: application.name,
        checkout: item.id,
        path: item.path,
        branch: item.branch,
        here: item.here,
        waiting: run.status === 'escalated' || run.questionsWaiting > 0,
        run,
      });
    }
  }
  runs.sort((a, b) => {
    const byWaiting = waitsOnAPerson(a) - waitsOnAPerson(b);
    if (byWaiting !== 0) return byWaiting;
    const byNewest = Date.parse(b.run.updatedAt) - Date.parse(a.run.updatedAt);
    if (byNewest !== 0) return byNewest;
    return a.run.id < b.run.id ? -1 : 1;
  });
  return {
    runs: runs.slice(0, MAX_LIVE_RUNS),
    more: Math.max(0, runs.length - MAX_LIVE_RUNS),
    unread,
  };
}
