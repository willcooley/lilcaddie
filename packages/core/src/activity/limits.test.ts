import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {ENV} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {limitsFile, limitsLine, readLimits, recordLimits} from './limits.js';

let home: string;

function input(
  fiveHour: number,
  week: number,
  resets: {readonly fiveHour: number; readonly week: number}
): string {
  return JSON.stringify({
    session_id: 's1',
    rate_limits: {
      five_hour: {used_percentage: fiveHour, resets_at: resets.fiveHour},
      seven_day: {used_percentage: week, resets_at: resets.week},
    },
  });
}

const seconds = (iso: string): number => Date.parse(iso) / 1000;
const RESETS = {
  fiveHour: seconds('2026-11-30T14:00:00.000Z'),
  week: seconds('2026-12-03T09:00:00.000Z'),
};

beforeEach(() => {
  clearLilCaddieEnv();
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-limits-'));
  vi.stubEnv(ENV.home, home);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, {recursive: true, force: true});
});

describe('recordLimits', () => {
  it('keeps each limit the input names, and returns them', () => {
    vi.stubEnv(ENV.now, '2026-11-30T10:00:00.000Z');

    const limits = recordLimits('claude', input(41.5, 63, RESETS));

    expect(limits).toEqual([
      {
        at: '2026-11-30T10:00:00.000Z',
        harness: 'claude',
        window: 'five_hour',
        used: 41.5,
        resetsAt: '2026-11-30T14:00:00.000Z',
      },
      {
        at: '2026-11-30T10:00:00.000Z',
        harness: 'claude',
        window: 'seven_day',
        used: 63,
        resetsAt: '2026-12-03T09:00:00.000Z',
      },
    ]);
    expect(limitsLine(limits)).toBe('5h 42% used · week 63% used');
  });

  it('writes a limit again only when it has changed', () => {
    vi.stubEnv(ENV.now, '2026-11-30T10:00:00.000Z');
    recordLimits('claude', input(40, 60, RESETS));
    vi.stubEnv(ENV.now, '2026-11-30T10:01:00.000Z');
    recordLimits('claude', input(40, 60, RESETS));
    vi.stubEnv(ENV.now, '2026-11-30T10:02:00.000Z');
    recordLimits('claude', input(45, 60, RESETS));

    const lines = fs.readFileSync(limitsFile(), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(3);
  });

  it('reads nothing, and writes nothing, from input that names no limit', () => {
    expect(recordLimits('claude', 'not json')).toEqual([]);
    expect(recordLimits('claude', '{"session_id":"s1"}')).toEqual([]);
    expect(
      recordLimits(
        'claude',
        '{"rate_limits":{"five_hour":{"used_percentage":"lots"}}}'
      )
    ).toEqual([]);
    expect(fs.existsSync(limitsFile())).toBe(false);
  });

  it('still answers when its folder cannot be written', () => {
    const blocked = path.join(home, 'blocked');
    fs.writeFileSync(blocked, '');
    vi.stubEnv(ENV.home, blocked);

    expect(recordLimits('claude', input(10, 20, RESETS))).toHaveLength(2);
  });
});

describe('readLimits', () => {
  it('gives each running limit with how it changed since it began', () => {
    vi.stubEnv(ENV.now, '2026-11-30T05:00:00.000Z');
    recordLimits(
      'claude',
      input(90, 50, {...RESETS, fiveHour: seconds('2026-11-30T09:00:00.000Z')})
    );
    vi.stubEnv(ENV.now, '2026-11-30T10:00:00.000Z');
    recordLimits('claude', input(10, 55, RESETS));
    vi.stubEnv(ENV.now, '2026-11-30T11:00:00.000Z');
    recordLimits('claude', input(30, 55, RESETS));

    const [fiveHour, week] = readLimits('2026-11-30T12:00:00.000Z');

    expect(fiveHour).toMatchObject({window: 'five_hour', used: 30});
    expect(fiveHour?.history).toEqual([
      {at: '2026-11-30T10:00:00.000Z', used: 10},
      {at: '2026-11-30T11:00:00.000Z', used: 30},
    ]);
    expect(week).toMatchObject({window: 'seven_day', used: 55});
    expect(week?.history.map(reading => reading.used)).toEqual([50, 55]);
  });

  it('leaves out a limit whose window has ended, and has none with no file', () => {
    expect(readLimits('2026-11-30T12:00:00.000Z')).toEqual([]);
    vi.stubEnv(ENV.now, '2026-11-30T10:00:00.000Z');
    recordLimits('claude', input(10, 55, RESETS));

    expect(
      readLimits('2026-11-30T15:00:00.000Z').map(limit => limit.window)
    ).toEqual(['seven_day']);
  });
});
