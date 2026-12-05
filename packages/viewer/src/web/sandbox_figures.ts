import type {
  SandboxAsk,
  SandboxContainerKind,
  SandboxContainerView,
  SandboxView,
} from '../api.js';

const UNITS = ['B', 'kB', 'MB', 'GB', 'TB'] as const;

/** A count of bytes as a person reads it, in the units Docker prints. */
export function bytesWords(bytes: number | null): string {
  if (bytes === null) return 'not known';
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  const digits = unit === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${UNITS[unit] ?? 'B'}`;
}

export const KIND_WORDS: Readonly<Record<SandboxContainerKind, string>> = {
  run: 'A sandbox run',
  proxy: 'A run’s network proxy',
  helper: 'A repository’s helper',
};

export const KIND_HOLDS: Readonly<Record<SandboxContainerKind, string>> = {
  run: 'A command, or an agent, working on a copy of a repository.',
  proxy: 'Lets its run reach only the hosts it was allowed.',
  helper:
    'Kept running so commands and hooks in its repository do not each start their own. Stopping it is safe: the next command starts it again.',
};

function plural(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`;
}

/** How things stand, in one sentence: what is running, what it uses, what is held. */
export function sandboxSentence(view: SandboxView): string {
  const running = view.containers.filter(container => container.running);
  const stopped = view.containers.length - running.length;
  const disk =
    view.diskBytes > 0
      ? `The sandbox holds about ${bytesWords(view.diskBytes)} on disk.`
      : 'The sandbox holds nothing on disk.';
  if (view.containers.length === 0) return `No container is here. ${disk}`;
  const now =
    running.length === 0
      ? 'No container is running'
      : `${plural(running.length, 'container is', 'containers are')} running, using ${bytesWords(view.memory.usedBytes)} of memory`;
  const left =
    stopped === 0
      ? ''
      : `, and ${plural(stopped, 'stopped one is', 'stopped ones are')} left behind`;
  return `${now}${left}. ${disk}`;
}

/** The share of Docker's memory the sandbox's containers use, 0 to 100, when Docker said its total. */
export function memoryShare(view: SandboxView): number | null {
  const total = view.memory.totalBytes;
  if (total === null || total <= 0) return null;
  return Math.min(100, Math.round((view.memory.usedBytes / total) * 100));
}

/** The helpers that are running: what one press of “Free memory” stops, since each starts again when needed. */
export function idleHelpers(
  containers: readonly SandboxContainerView[]
): string[] {
  return containers
    .filter(container => container.kind === 'helper' && container.running)
    .map(container => container.name);
}

export const CLEAR_AGES = [
  {hours: 1, label: 'More than an hour old'},
  {hours: 24, label: 'More than a day old'},
  {hours: 168, label: 'More than a week old'},
] as const;

export const CLEAR_EXTRAS = [
  {id: 'none', label: 'Nothing more', copies: false, buildCache: false},
  {
    id: 'copies',
    label: 'The kept copies of runs',
    copies: true,
    buildCache: false,
  },
  {
    id: 'cache',
    label: 'Docker’s build cache',
    copies: false,
    buildCache: true,
  },
  {
    id: 'both',
    label: 'The kept copies and the build cache',
    copies: true,
    buildCache: true,
  },
] as const;
export type ClearExtra = (typeof CLEAR_EXTRAS)[number]['id'];

/** The ask a choice in the clean-up dialog stands for. An unknown choice is the most careful one. */
export function clearAsk(hours: string, extra: string): SandboxAsk {
  const age =
    CLEAR_AGES.find(known => String(known.hours) === hours) ?? CLEAR_AGES[1];
  const more =
    CLEAR_EXTRAS.find(known => known.id === extra) ?? CLEAR_EXTRAS[0];
  return {
    action: 'clear',
    olderThanHours: age.hours,
    copies: more.copies,
    buildCache: more.buildCache,
  };
}

/** The command a person would type for an ask, shown beside the button that does it. */
export function commandOf(ask: SandboxAsk): string {
  if (ask.action === 'stop') return `docker rm --force ${ask.names.join(' ')}`;
  return [
    'lilcaddie sandbox clear',
    `--older-than ${ask.olderThanHours}`,
    ...(ask.copies ? ['--copies'] : []),
    ...(ask.buildCache ? ['--build-cache'] : []),
    '--remove',
  ].join(' ');
}

export function freedWords(
  steps: ReadonlyArray<{readonly bytes: number | null}>
): string {
  return bytesWords(steps.reduce((sum, step) => sum + (step.bytes ?? 0), 0));
}
