import {afterEach, describe, expect, it, vi} from 'vitest';

import {whenWords} from './when.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('a time in words', () => {
  it.each([
    ['UTC', '2026-03-01T11:15:00.000Z', '1 Mar 2026, 11:15 GMT+0'],
    ['UTC', '2026-03-01T00:05:00.000Z', '1 Mar 2026, 00:05 GMT+0'],
    ['Europe/London', '2026-07-31T11:15:00.000Z', '31 Jul 2026, 12:15 GMT+1'],
    ['Europe/Amsterdam', '2026-12-01T09:00:00.000Z', '1 Dec 2026, 10:00 GMT+1'],
    [
      'America/New_York',
      '2026-09-01T02:15:00.000Z',
      '31 Aug 2026, 22:15 GMT-4',
    ],
    ['Asia/Kolkata', '2026-09-01T11:15:00.000Z', '1 Sep 2026, 16:45 GMT+5:30'],
  ])(
    'is the day, month and year, then the time of day with its zone: in %s, %s',
    (zone, at, words) => {
      // Arrange
      vi.stubEnv('TZ', zone);

      // Act
      const written = whenWords(at);

      // Assert
      expect(written).toBe(words);
    }
  );

  it('writes the offset of a zone that has none, where the browser leaves it out', () => {
    // Arrange
    vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockReturnValue([
      {type: 'day', value: '1'},
      {type: 'month', value: 'Mar'},
      {type: 'year', value: '2026'},
      {type: 'hour', value: '11'},
      {type: 'minute', value: '15'},
      {type: 'timeZoneName', value: 'GMT'},
    ]);

    // Act
    const written = whenWords('2026-03-01T11:15:00.000Z');

    // Assert
    expect(written).toBe('1 Mar 2026, 11:15 GMT+0');
  });
});
