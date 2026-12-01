import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {nowIso, userDirectory, type HarnessId} from '@lilcaddie/shared';

export const LIMIT_WINDOWS = ['five_hour', 'seven_day'] as const;
export type LimitWindow = (typeof LIMIT_WINDOWS)[number];

export const LIMIT_WINDOW_HOURS: Readonly<Record<LimitWindow, number>> = {
  five_hour: 5,
  seven_day: 24 * 7,
};

const MAX_LIMITS_BYTES = 2 * 1024 * 1024;
const KEPT_MS = 28 * 24 * 60 * 60 * 1000;
const MAX_HISTORY = 240;

const windowSchema = z.looseObject({
  used_percentage: z.number().nonnegative(),
  resets_at: z.number().positive(),
});

const statusInputSchema = z.looseObject({
  rate_limits: z
    .looseObject({
      five_hour: windowSchema.optional().catch(undefined),
      seven_day: windowSchema.optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});

const limitReadingSchema = z.object({
  at: z.string().min(1),
  harness: z.string().min(1),
  window: z.enum(LIMIT_WINDOWS),
  used: z.number().min(0).max(100),
  resetsAt: z.string().min(1),
});
export type LimitReading = z.infer<typeof limitReadingSchema>;

export interface LimitStanding extends LimitReading {
  readonly history: ReadonlyArray<{readonly at: string; readonly used: number}>;
}

export function limitsFile(): string {
  return path.join(userDirectory(), 'limits.jsonl');
}

function stored(): LimitReading[] {
  let text: string;
  try {
    text = fs.readFileSync(limitsFile(), 'utf8');
  } catch {
    return [];
  }
  const readings: LimitReading[] = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch {
      continue;
    }
    const reading = limitReadingSchema.safeParse(json);
    if (reading.success) readings.push(reading.data);
  }
  return readings;
}

export function recordLimits(
  harness: HarnessId,
  rawInput: string
): LimitReading[] {
  let json: unknown;
  try {
    json = JSON.parse(rawInput);
  } catch {
    return [];
  }
  const limits = statusInputSchema.safeParse(json).data?.rate_limits;
  if (limits === undefined) return [];
  const at = nowIso();
  const now: LimitReading[] = [];
  for (const window of LIMIT_WINDOWS) {
    const limit = limits[window];
    if (limit === undefined) continue;
    now.push({
      at,
      harness,
      window,
      used: Math.min(100, limit.used_percentage),
      resetsAt: new Date(limit.resets_at * 1000).toISOString(),
    });
  }
  if (now.length === 0) return now;
  try {
    const before = stored();
    const fresh = now.filter(reading => {
      const last = before.findLast(
        other => other.harness === harness && other.window === reading.window
      );
      return last?.used !== reading.used || last.resetsAt !== reading.resetsAt;
    });
    if (fresh.length === 0) return now;
    const file = limitsFile();
    const lines = (readings: readonly LimitReading[]): string =>
      readings.map(reading => `${JSON.stringify(reading)}\n`).join('');
    fs.mkdirSync(path.dirname(file), {recursive: true});
    if (fs.existsSync(file) && fs.statSync(file).size > MAX_LIMITS_BYTES) {
      const oldest = Date.parse(at) - KEPT_MS;
      fs.writeFileSync(
        file,
        lines([
          ...before.filter(reading => Date.parse(reading.at) >= oldest),
          ...fresh,
        ])
      );
    } else {
      fs.appendFileSync(file, lines(fresh));
    }
  } catch {
    // A folder that cannot be written: the status line still gets its text.
  }
  return now;
}

export function readLimits(until: string): LimitStanding[] {
  return standingLimits(stored(), until);
}

export function standingLimits(
  readings: readonly LimitReading[],
  until: string
): LimitStanding[] {
  const end = Date.parse(until);
  const standing: LimitStanding[] = [];
  const harnesses = [...new Set(readings.map(reading => reading.harness))];
  for (const harness of harnesses.sort()) {
    for (const window of LIMIT_WINDOWS) {
      const mine = readings.filter(
        reading => reading.harness === harness && reading.window === window
      );
      const last = mine.at(-1);
      if (last === undefined || Date.parse(last.resetsAt) <= end) continue;
      const history = mine
        .filter(reading => reading.resetsAt === last.resetsAt)
        .map(({at, used}) => ({at, used}));
      const step = Math.ceil(history.length / MAX_HISTORY);
      standing.push({
        ...last,
        history: history.filter(
          (_, index) => index % step === 0 || index === history.length - 1
        ),
      });
    }
  }
  return standing;
}

export function limitsLine(readings: readonly LimitReading[]): string {
  const names: Readonly<Record<LimitWindow, string>> = {
    five_hour: '5h',
    seven_day: 'week',
  };
  return readings
    .map(
      reading => `${names[reading.window]} ${Math.round(reading.used)}% used`
    )
    .join(' · ');
}
