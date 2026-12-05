import {
  DOCKER_MEMORY_ARGS,
  DOCKER_STATS_ARGS,
  clearOutcomeWords,
  parseDockerMemoryTotal,
  parseDockerStats,
  runClearPlan,
  sandboxClearPlan,
  sandboxStopPlan,
  sandboxUsageTotal,
  type ClearPlan,
  type SandboxUsageItem,
} from '@lilcaddie/harness';
import {LilCaddieError, canonicalJson, nowIso, sha256} from '@lilcaddie/shared';
import {
  SANDBOX_CONTAINER_KINDS,
  type SandboxAsk,
  type SandboxContainerKind,
  type SandboxDesk,
  type SandboxPlanView,
  type SandboxView,
} from '@lilcaddie/viewer';

import {
  dockerSays,
  measureSandbox,
  type AskDocker,
  type Measured,
} from './sandbox_disk.js';

/** How long one measuring of the disk is shown: Docker takes seconds to count it. */
const USAGE_FRESH_MS = 15_000;
const START_DOCKER =
  'Start Docker. This page asks again by itself every few seconds.';

function containerKind(item: SandboxUsageItem): SandboxContainerKind | null {
  return SANDBOX_CONTAINER_KINDS.find(kind => kind === item.kind) ?? null;
}

function planDigest(plan: ClearPlan): string {
  return sha256(canonicalJson(plan.steps.map(step => step.action)));
}

/**
 * The sandbox as the viewer's Sandbox page asks about it: what
 * `lilcaddie sandbox usage` measures, with the memory each running
 * container is using, and the plans `lilcaddie sandbox clear` makes.
 */
export function sandboxDesk(
  root: string | null,
  docker: AskDocker
): SandboxDesk {
  let kept: {readonly at: number; readonly measured: Promise<Measured>} | null =
    null;
  let reading: Promise<SandboxView> | null = null;

  const measured = (fresh: boolean): Promise<Measured> => {
    const now = Date.parse(nowIso());
    if (!fresh && kept !== null && now - kept.at < USAGE_FRESH_MS) {
      return kept.measured;
    }
    const mine = {
      at: now,
      measured: measureSandbox(docker, root, START_DOCKER),
    };
    kept = mine;
    mine.measured.catch(() => {
      // Not kept: the next look asks Docker again.
      if (kept === mine) kept = null;
    });
    return mine.measured;
  };

  const look = async (): Promise<SandboxView> => {
    const [{items}, stats, total] = await Promise.all([
      measured(false),
      dockerSays(docker, DOCKER_STATS_ARGS, START_DOCKER).then(
        parseDockerStats
      ),
      dockerSays(docker, DOCKER_MEMORY_ARGS, START_DOCKER).then(
        parseDockerMemoryTotal
      ),
    ]);
    const containers = items.flatMap(item => {
      const kind = containerKind(item);
      if (kind === null) return [];
      const using = stats.find(reading => reading.name === item.name);
      return [
        {
          name: item.name,
          kind,
          running: item.inUse,
          repository: item.repository,
          startedAt: item.at,
          memoryBytes: using?.bytes ?? null,
          memoryLimitBytes: using?.limitBytes ?? null,
          cpuPercent: using?.cpuPercent ?? null,
          diskBytes: item.bytes,
        },
      ];
    });
    const others = stats.filter(
      reading => !containers.some(container => container.name === reading.name)
    );
    return {
      available: true,
      problem: null,
      now: nowIso(),
      containers,
      memory: {
        usedBytes: containers.reduce(
          (sum, container) => sum + (container.memoryBytes ?? 0),
          0
        ),
        totalBytes: total,
        others: others.length,
        othersBytes: others.reduce(
          (sum, reading) => sum + (reading.bytes ?? 0),
          0
        ),
      },
      held: items
        .filter(item => containerKind(item) === null)
        .sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0))
        .map(item => ({
          kind: item.kind,
          name: item.name,
          bytes: item.bytes,
          at: item.at,
          note: item.note,
          inUse: item.inUse,
          complete: item.complete,
        })),
      diskBytes: sandboxUsageTotal(items),
    };
  };

  const planOf = async (ask: SandboxAsk): Promise<ClearPlan> => {
    const {docker: usage, items} = await measured(true);
    return ask.action === 'stop'
      ? sandboxStopPlan(items, ask.names)
      : sandboxClearPlan(items, usage, {
          olderThanHours: ask.olderThanHours,
          copies: ask.copies,
          buildCache: ask.buildCache,
          stateOf: null,
          now: nowIso(),
        });
  };

  return {
    read: () => {
      // One look at a time, however many pages ask: each starts three Docker commands.
      reading ??= look().finally(() => {
        reading = null;
      });
      return reading;
    },
    plan: async (ask): Promise<SandboxPlanView> => {
      const plan = await planOf(ask);
      return {
        steps: plan.steps.map(step => ({what: step.what, bytes: step.bytes})),
        kept: [...plan.kept],
        digest: planDigest(plan),
      };
    },
    act: async asked => {
      const plan = await planOf(asked.ask);
      if (planDigest(plan) !== asked.digest) {
        throw new LilCaddieError(
          'What this would remove has changed since the page listed it, so nothing was removed.',
          {
            code: 'E_DRIFT',
            hint: 'Read what it lists now, and confirm again.',
          }
        );
      }
      if (plan.steps.length === 0) return 'There was nothing to remove.';
      const outcomes = await runClearPlan(plan, docker);
      kept = null;
      return clearOutcomeWords(outcomes);
    },
  };
}
