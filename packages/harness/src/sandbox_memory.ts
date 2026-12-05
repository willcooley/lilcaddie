import {z} from 'zod';

import {
  LilCaddieError,
  assertNever,
  errorChain,
  stripBom,
} from '@lilcaddie/shared';

import {
  parseDockerSize,
  sandboxNetworkOf,
  shownBytes,
  type ClearPlan,
  type ClearStep,
  type SandboxUsageItem,
} from './sandbox_disk.js';

/** One reading of every running container, and no stream after it. */
export const DOCKER_STATS_ARGS: readonly string[] = [
  'stats',
  '--no-stream',
  '--format',
  '{{json .}}',
];

/** The memory Docker itself may use: the whole machine's, or its virtual machine's. */
export const DOCKER_MEMORY_ARGS: readonly string[] = [
  'info',
  '--format',
  '{{.MemTotal}}',
];

/** What one running container is using now. */
export interface ContainerMemory {
  readonly name: string;
  readonly bytes: number | null;
  readonly limitBytes: number | null;
  readonly cpuPercent: number | null;
}

const statsRowSchema = z.object({
  Name: z.string(),
  MemUsage: z.string().optional(),
  CPUPerc: z.string().optional(),
});

function percent(printed: string | undefined): number | null {
  const value = Number.parseFloat(printed ?? '');
  return Number.isFinite(value) ? value : null;
}

/** Reads what `docker stats --no-stream --format "{{json .}}"` printed: one object to a line. */
export function parseDockerStats(printed: string): ContainerMemory[] {
  const readings: ContainerMemory[] = [];
  for (const line of stripBom(printed).split(/\r?\n/)) {
    if (line.trim() === '') continue;
    let raw: unknown;
    try {
      raw = JSON.parse(line) as unknown;
    } catch (error) {
      throw new LilCaddieError(
        'Docker’s answer about what its containers use was not JSON.',
        {
          code: 'E_INVALID_INPUT',
          hint: 'Run `docker stats --no-stream --format "{{json .}}"` yourself to see what it prints; lilcaddie reads that.',
          cause: error,
        }
      );
    }
    const row = statsRowSchema.safeParse(raw);
    if (!row.success) {
      throw new LilCaddieError(
        `Docker’s answer about what its containers use was not in the shape lilcaddie reads: ${errorChain(row.error)}`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Run `docker stats --no-stream --format "{{json .}}"` yourself to see what it prints.',
        }
      );
    }
    const [used, limit] = (row.data.MemUsage ?? '').split('/');
    readings.push({
      name: row.data.Name,
      bytes: parseDockerSize(used?.trim()),
      limitBytes: parseDockerSize(limit?.trim()),
      cpuPercent: percent(row.data.CPUPerc),
    });
  }
  return readings;
}

/** Reads what `docker info --format "{{.MemTotal}}"` printed: a count of bytes. */
export function parseDockerMemoryTotal(printed: string): number | null {
  const text = stripBom(printed).trim();
  if (!/^[0-9]+$/.test(text)) return null;
  const bytes = Number.parseInt(text, 10);
  return bytes > 0 ? bytes : null;
}

type ContainerKind = 'run' | 'proxy' | 'helper';

type Container = SandboxUsageItem & {readonly kind: ContainerKind};

function isContainer(item: SandboxUsageItem): item is Container {
  return item.kind === 'run' || item.kind === 'proxy' || item.kind === 'helper';
}

function stopWords(item: Container): string {
  const running = item.inUse;
  switch (item.kind) {
    case 'helper':
      return running
        ? `${item.name}: a repository’s helper container, running. The next lilcaddie command in that repository starts it again`
        : `${item.name}: a repository’s helper container that has stopped`;
    case 'run':
      return running
        ? `${item.name}: a sandbox run that is still running. What it is doing ends, and what it had not finished is not brought back`
        : `${item.name}: a sandbox run that has ended`;
    case 'proxy':
      return running
        ? `${item.name}: a run’s proxy, running. Its run can no longer reach the network`
        : `${item.name}: a run’s proxy that has stopped`;
    default:
      return assertNever(item.kind, 'kind');
  }
}

/**
 * What stopping the named sandbox containers comes to: each is removed, a
 * run takes its proxy with it, and a closed network goes once nothing that
 * stays is on it. A name that is not a sandbox container here now is left
 * alone, and said so.
 */
export function sandboxStopPlan(
  items: readonly SandboxUsageItem[],
  names: readonly string[]
): ClearPlan {
  const containers = items.filter(isContainer);
  const going = new Map<string, Container>();
  const kept: string[] = [];
  for (const name of new Set(names)) {
    const found = containers.find(item => item.name === name);
    if (found === undefined) {
      kept.push(`${name}: it is not a sandbox container on this machine now.`);
      continue;
    }
    going.set(found.name, found);
    if (found.kind !== 'run') continue;
    const network = sandboxNetworkOf(found.name);
    for (const proxy of containers) {
      if (proxy.kind === 'proxy' && sandboxNetworkOf(proxy.name) === network) {
        going.set(proxy.name, proxy);
      }
    }
  }
  const order: readonly ContainerKind[] = ['run', 'proxy', 'helper'];
  const steps: ClearStep[] = [...going.values()]
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
    .map(item => ({
      what: stopWords(item),
      bytes: item.bytes,
      action: {docker: ['rm', '--force', item.name]},
    }));
  const emptied = new Set(
    [...going.keys()]
      .map(sandboxNetworkOf)
      .filter((network): network is string => network !== null)
  );
  for (const network of emptied) {
    const exists = items.some(
      item => item.kind === 'network' && item.name === network
    );
    const stillOn = containers.some(
      item => !going.has(item.name) && sandboxNetworkOf(item.name) === network
    );
    if (!exists || stillOn) continue;
    steps.push({
      what: `${network}: a run’s closed network, with no run left on it`,
      bytes: 0,
      action: {docker: ['network', 'rm', network]},
    });
  }
  return {steps, kept};
}

/** One sentence on how a plan that was carried out went, for the person who asked. */
export function clearOutcomeWords(
  outcomes: ReadonlyArray<{
    readonly step: ClearStep;
    readonly problem: string | null;
  }>
): string {
  const done = outcomes.filter(outcome => outcome.problem === null);
  const failed = outcomes.filter(outcome => outcome.problem !== null);
  const freed = done.reduce(
    (sum, outcome) => sum + (outcome.step.bytes ?? 0),
    0
  );
  const lines = [
    `Removed ${done.length} of ${outcomes.length}${done.length > 0 ? `, freeing about ${shownBytes(freed)} of disk` : ''}.`,
    ...failed.map(
      outcome => `Not removed: ${outcome.step.what}: ${outcome.problem ?? ''}`
    ),
  ];
  return lines.join('\n');
}
