import {beforeEach, describe, expect, it, vi} from 'vitest';

import {timeStands} from '../testing/time.js';

import {ServerClock} from './server_clock.js';

beforeEach(timeStands);

describe('the time at the server', () => {
  it('goes on from what its latest answer told, whatever this computer’s clock says', () => {
    // Arrange
    const clock = new ServerClock();
    clock.hear('Tue, 01 Dec 2026 08:00:00 GMT');
    clock.hear('Tue, 01 Dec 2026 10:00:00 GMT');
    vi.advanceTimersByTime(90_000);

    // Act
    const time = clock.timeAt(performance.now());

    // Assert
    expect(time).toBe('2026-12-01T10:01:30.000Z');
  });

  it('is told of a moment before the answer came too', () => {
    // Arrange
    const clock = new ServerClock();
    const before = performance.now();
    vi.advanceTimersByTime(60_000);
    clock.hear('Tue, 01 Dec 2026 10:00:00 GMT');

    // Act
    const time = clock.timeAt(before);

    // Assert
    expect(time).toBe('2026-12-01T09:59:00.000Z');
  });

  it('is told as it was then of a moment before the computer slept, though a later answer tells another time', () => {
    // Arrange: the five hours of sleep go by without this page's own clock.
    const clock = new ServerClock();
    clock.hear('Tue, 01 Dec 2026 08:00:00 GMT');
    vi.advanceTimersByTime(10_000);
    const before = performance.now();
    vi.advanceTimersByTime(20_000);
    clock.hear('Tue, 01 Dec 2026 13:00:30 GMT');

    // Act
    const times = [clock.timeAt(before), clock.timeAt(performance.now())];

    // Assert
    expect(times).toEqual([
      '2026-12-01T08:00:10.000Z',
      '2026-12-01T13:00:30.000Z',
    ]);
  });

  it.each([[null], [''], ['soon']])(
    'is not known where no answer told it, as where the header is %j',
    header => {
      // Arrange
      const clock = new ServerClock();
      clock.hear(header);

      // Act
      const time = clock.timeAt(performance.now());

      // Assert
      expect(time).toBeNull();
    }
  );
});
