import * as path from 'node:path';

import {nowIso} from '@lilcaddie/shared';

import {
  readLimits,
  type LimitReading,
  type LimitWindow,
} from '../activity/limits.js';
import {
  DEFAULT_LIMIT_PERCENT,
  DEFAULT_STALLED_MINUTES,
  type Notice,
  type NotifySetting,
} from './notify.js';
import {openProject} from './project.js';

const WINDOW_NAMES: Readonly<Record<LimitWindow, string>> = {
  five_hour: '5-hour',
  seven_day: 'weekly',
};

export interface WatchedRun {
  readonly id: string;
  readonly loop: string;
  readonly status: string;
}

export interface Watched {
  readonly now: string;
  readonly project: string;
  readonly run: WatchedRun | null;
  readonly lastHeard: string | null;
  readonly limits: readonly LimitReading[];
}

export interface WatchSetting {
  readonly stalledAfterMinutes: number;
  readonly limitAt: number;
}

export function watchSetting(setting: NotifySetting | null): WatchSetting {
  return {
    stalledAfterMinutes:
      setting?.stalledAfterMinutes ?? DEFAULT_STALLED_MINUTES,
    limitAt: setting?.limitAt ?? DEFAULT_LIMIT_PERCENT,
  };
}

export interface WatchResult {
  readonly notices: readonly Notice[];
  readonly told: ReadonlySet<string>;
}

export function watchNotices(
  told: ReadonlySet<string>,
  seen: Watched,
  setting: WatchSetting
): WatchResult {
  const now = new Map<string, Notice>();
  const {run, lastHeard} = seen;
  if (
    run?.status === 'active' &&
    lastHeard !== null &&
    Date.parse(seen.now) - Date.parse(lastHeard) >=
      setting.stalledAfterMinutes * 60_000
  ) {
    now.set(`stalled:${run.id}:${lastHeard}`, {
      event: 'stalled',
      project: seen.project,
      loop: run.loop,
      run: run.id,
    });
  }
  for (const limit of seen.limits) {
    if (limit.used < setting.limitAt) continue;
    now.set(`limit:${limit.harness}:${limit.window}:${limit.resetsAt}`, {
      event: 'limit',
      harness: limit.harness,
      window: WINDOW_NAMES[limit.window],
      used: limit.used,
      resetsAt: limit.resetsAt,
    });
  }
  return {
    notices: [...now].filter(([key]) => !told.has(key)).map(([, n]) => n),
    told: new Set(now.keys()),
  };
}

export function lookAt(root: string | null): Watched {
  const now = nowIso();
  let limits: readonly LimitReading[] = [];
  try {
    limits = readLimits(now);
  } catch {
    // See FAILURE DIRECTION.
  }
  const nothing: Watched = {
    now,
    project: root === null ? '' : path.basename(root),
    run: null,
    lastHeard: null,
    limits,
  };
  if (root === null) return nothing;
  try {
    const session = openProject(root, {createStore: false});
    try {
      const run = session.engine.currentRun();
      const last = session.engine.activity({limit: 1})[0];
      return {
        ...nothing,
        run:
          run === null
            ? null
            : {id: run.id, loop: run.loop, status: run.status},
        lastHeard: last?.createdAt ?? null,
      };
    } finally {
      session.close();
    }
  } catch {
    return nothing;
  }
}
