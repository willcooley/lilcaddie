import type {HarnessId} from '@lilcaddie/shared';

import type {UsageView} from '../api.js';

const HOUR_MS = 3_600_000;
const DAY_HOURS = 24;

export const USAGE_SPANS = ['day', 'week'] as const;
export type UsageSpan = (typeof USAGE_SPANS)[number];

export const SPAN_NAMES: Readonly<Record<UsageSpan, string>> = {
  day: '24 hours',
  week: '7 days',
};

const HARNESS_NAMES: Readonly<Record<HarnessId, string>> = {
  claude: 'Claude Code',
  codex: 'Codex',
  gemini: 'Gemini CLI',
  opencode: 'OpenCode',
  copilot: 'Copilot CLI',
};

export function harnessName(harness: string): string {
  const names: Readonly<Record<string, string>> = HARNESS_NAMES;
  return Object.hasOwn(names, harness) ? (names[harness] ?? harness) : harness;
}

export interface UsageBar {
  readonly from: string;
  readonly to: string;
  readonly tokens: number;
}

export interface UsageFigures {
  readonly total: number;
  readonly lastHour: number;
  readonly perHour: number;
  readonly bars: readonly UsageBar[];
  readonly peak: UsageBar | null;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function usageFigures(
  hours: readonly number[],
  until: string,
  span: UsageSpan
): UsageFigures {
  const end = Date.parse(until);
  const size = span === 'day' ? 1 : DAY_HOURS;
  const count = span === 'day' ? DAY_HOURS : 7;
  const covered = hours.slice(-size * count);
  const bars: UsageBar[] = [];
  for (let index = 0; index < count; index += 1) {
    const back = count - index;
    const last = covered.length - (back - 1) * size;
    bars.push({
      from: new Date(end - back * size * HOUR_MS).toISOString(),
      to: new Date(end - (back - 1) * size * HOUR_MS).toISOString(),
      tokens: sum(covered.slice(Math.max(0, last - size), Math.max(0, last))),
    });
  }
  const total = sum(covered);
  const fullest = bars.reduce<UsageBar | null>(
    (most, bar) =>
      bar.tokens > 0 && (most === null || bar.tokens > most.tokens)
        ? bar
        : most,
    null
  );
  return {
    total,
    lastHour: hours.at(-1) ?? 0,
    perHour: Math.round(total / (size * count)),
    bars,
    peak: fullest,
  };
}

export type UsageLimit = UsageView['limits'][number];

export const LIMIT_NAMES: Readonly<Record<UsageLimit['window'], string>> = {
  five_hour: '5-hour limit',
  seven_day: 'Weekly limit',
};

export interface LimitPoint {
  readonly x: number;
  readonly left: number;
  readonly at: string;
}

export interface LimitFigures {
  readonly used: number;
  readonly left: number;
  readonly startsAt: string;
  readonly points: readonly LimitPoint[];
  readonly now: number;
  readonly runsOutAt: string | null;
  readonly leftAtReset: number;
}

export function limitFigures(limit: UsageLimit, until: string): LimitFigures {
  const end = Date.parse(limit.resetsAt);
  const length = limit.hours * HOUR_MS;
  const start = end - length;
  const share = (at: number): number =>
    Math.min(1, Math.max(0, (at - start) / length));
  const now = share(Date.parse(until));
  const used = Math.min(100, Math.max(0, limit.used));
  const points: LimitPoint[] = [
    ...limit.history.map(reading => ({
      x: share(Date.parse(reading.at)),
      left: 100 - Math.min(100, Math.max(0, reading.used)),
      at: reading.at,
    })),
    {x: now, left: 100 - used, at: until},
  ];
  const atReset = now === 0 ? used : used / now;
  return {
    used,
    left: 100 - used,
    startsAt: new Date(start).toISOString(),
    points,
    now,
    runsOutAt:
      atReset > 100 && used < 100
        ? new Date(start + (length * 100) / atReset).toISOString()
        : null,
    leftAtReset: Math.max(0, 100 - atReset),
  };
}
