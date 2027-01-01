/** How far an answer's time may be from what the one before it leads to, and still tell nothing new. */
const SAME_WITHIN_MS = 60_000;
/** How many readings are kept: each but the first is of a sleep, or of a clock that was set. */
const MOST_READINGS = 100;

/** The time an answer gave, and when it came by `performance.now()`. */
interface Reading {
  readonly time: number;
  readonly moment: number;
}

/**
 * The time at the server, as its answers tell it. What the page compares it with, such as when a record was received,
 * is the server's time too, so a computer whose clock is wrong is told nothing wrong. This page's own clock can stand
 * still while the computer sleeps, so what an answer told is kept beside a later one that tells another time.
 */
export class ServerClock {
  private readings: readonly Reading[] = [];

  /** Takes the time from an answer's `Date` header. */
  readonly hear = (date: string | null): void => {
    const time = Date.parse(date ?? '');
    if (Number.isNaN(time)) return;
    const moment = performance.now();
    const led = this.readingAt(moment);
    if (
      led !== undefined &&
      Math.abs(led.time + (moment - led.moment) - time) <= SAME_WITHIN_MS
    ) {
      return;
    }
    this.readings = [...this.readings, {time, moment}].slice(-MOST_READINGS);
  };

  /** What time it was at the server at a moment of this page's `performance.now()`; null where no answer told the time. */
  readonly timeAt = (moment: number): string | null => {
    const reading = this.readingAt(moment);
    return reading === undefined
      ? null
      : new Date(reading.time + (moment - reading.moment)).toISOString();
  };

  /** The last reading taken by `moment`, or the first there is where none was. */
  private readingAt(moment: number): Reading | undefined {
    return (
      this.readings.findLast(reading => reading.moment <= moment) ??
      this.readings[0]
    );
  }
}
