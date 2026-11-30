import {describe, expect, it} from 'vitest';

import {
  harnessName,
  limitFigures,
  usageFigures,
  type UsageLimit,
} from './usage_figures.js';

const NOON = '2026-11-30T12:00:00.000Z';

function hours(count: number, ...last: number[]): number[] {
  return [...Array.from({length: count - last.length}, () => 0), ...last];
}

describe('usageFigures', () => {
  it('shows a day as 24 bars of an hour each, the last ending now', () => {
    const figures = usageFigures(hours(168, 500, 0, 40), NOON, 'day');

    expect(figures.bars).toHaveLength(24);
    expect(figures.bars.at(-1)).toEqual({
      from: '2026-11-30T11:00:00.000Z',
      to: NOON,
      tokens: 40,
    });
    expect(figures.bars.at(-3)?.tokens).toBe(500);
    expect(figures).toMatchObject({
      total: 540,
      lastHour: 40,
      perHour: Math.round(540 / 24),
      peak: {from: '2026-11-30T09:00:00.000Z', tokens: 500},
    });
  });

  it('shows a week as 7 bars of 24 hours each, counted back from now', () => {
    const week = hours(168, 7, ...Array.from({length: 24}, () => 10));

    const figures = usageFigures(week, NOON, 'week');

    expect(figures.bars.map(bar => bar.tokens)).toEqual([
      0, 0, 0, 0, 0, 7, 240,
    ]);
    expect(figures.bars[0]?.from).toBe('2026-11-23T12:00:00.000Z');
    expect(figures.bars.at(-1)?.to).toBe(NOON);
    expect(figures.total).toBe(247);
    expect(figures.lastHour).toBe(10);
  });

  it('leaves a day out of a week’s readings older than a day', () => {
    const figures = usageFigures(
      hours(168, 9_000, ...hours(24, 5)),
      NOON,
      'day'
    );

    expect(figures.total).toBe(5);
  });

  it('has no peak where nothing was used, and empty bars where the hours do not reach', () => {
    expect(usageFigures(hours(168), NOON, 'day').peak).toBeNull();

    const short = usageFigures([3, 4], NOON, 'week');
    expect(short.bars.map(bar => bar.tokens)).toEqual([0, 0, 0, 0, 0, 0, 7]);
  });
});

describe('harnessName', () => {
  it('names a harness as its users do, and leaves one it does not know', () => {
    expect(harnessName('claude')).toBe('Claude Code');
    expect(harnessName('someone-else')).toBe('someone-else');
  });
});

describe('limitFigures', () => {
  const limit: UsageLimit = {
    harness: 'claude',
    window: 'five_hour',
    hours: 5,
    used: 60,
    at: '2026-11-30T11:30:00.000Z',
    resetsAt: '2026-11-30T14:00:00.000Z',
    history: [
      {at: '2026-11-30T10:00:00.000Z', used: 20},
      {at: '2026-11-30T11:30:00.000Z', used: 60},
    ],
  };

  it('draws what is left from the first figure the harness gave to now', () => {
    const figures = limitFigures(limit, NOON);

    expect(figures).toMatchObject({
      used: 60,
      left: 40,
      startsAt: '2026-11-30T09:00:00.000Z',
      now: 0.6,
    });
    expect(figures.points).toEqual([
      {x: 0.2, left: 80, at: '2026-11-30T10:00:00.000Z'},
      {x: 0.5, left: 40, at: '2026-11-30T11:30:00.000Z'},
      {x: 0.6, left: 40, at: NOON},
    ]);
  });

  it('says when the pace so far uses the limit up before it starts again', () => {
    expect(limitFigures(limit, NOON)).toMatchObject({
      runsOutAt: null,
      leftAtReset: 0,
    });
    expect(limitFigures(limit, '2026-11-30T11:00:00.000Z')).toMatchObject({
      runsOutAt: '2026-11-30T12:20:00.000Z',
      leftAtReset: 0,
    });
  });

  it('says what is left at the end when the pace is slower than that', () => {
    const figures = limitFigures(
      {...limit, used: 30},
      '2026-11-30T13:00:00.000Z'
    );

    expect(figures.runsOutAt).toBeNull();
    expect(figures.leftAtReset).toBeCloseTo(62.5);
  });

  it('has nothing running out once nothing is left', () => {
    expect(limitFigures({...limit, used: 100}, NOON)).toMatchObject({
      left: 0,
      runsOutAt: null,
    });
  });
});
