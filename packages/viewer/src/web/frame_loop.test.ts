import {describe, expect, it} from 'vitest';

import {frameLoop, type FrameClock} from './frame_loop.js';

interface FakeClock extends FrameClock {
  /** Gives the browser's next frame at this time, and says whether one had been asked for. */
  next(now: number): boolean;
  asked(): number;
}

function fakeClock(): FakeClock {
  const waiting = new Map<number, (now: number) => void>();
  let handles = 0;
  return {
    request: callback => {
      handles += 1;
      waiting.set(handles, callback);
      return handles;
    },
    cancel: handle => {
      waiting.delete(handle);
    },
    next: now => {
      const [first] = waiting;
      if (first === undefined) return false;
      waiting.delete(first[0]);
      first[1](now);
      return true;
    },
    asked: () => handles,
  };
}

describe('frameLoop', () => {
  it('asks for no frame until it is run, then one after each frame', () => {
    const clock = fakeClock();
    const frames: number[] = [];
    const loop = frameLoop(now => frames.push(now), clock);

    expect(clock.next(0)).toBe(false);
    loop.run(true);
    clock.next(100);
    clock.next(116);

    expect(frames).toEqual([100, 116]);
    expect(loop.running()).toBe(true);
  });

  it('asks for no more frames once held, however long it is held', () => {
    const clock = fakeClock();
    const frames: number[] = [];
    const loop = frameLoop(now => frames.push(now), clock);
    loop.run(true);
    clock.next(100);

    loop.run(false);
    const asked = clock.asked();

    expect(clock.next(116)).toBe(false);
    expect(frames).toEqual([100]);
    expect(clock.asked()).toBe(asked);
    expect(loop.running()).toBe(false);
  });

  it('can be held from inside a frame', () => {
    const clock = fakeClock();
    let frames = 0;
    const loop = frameLoop(() => {
      frames += 1;
      loop.run(false);
    }, clock);
    loop.run(true);

    clock.next(100);

    expect(clock.next(116)).toBe(false);
    expect(frames).toBe(1);
  });

  it('carries on without counting the time it was held', () => {
    const clock = fakeClock();
    const elapsed: number[] = [];
    const loop = frameLoop((_now, passed) => elapsed.push(passed), clock);
    loop.run(true);
    clock.next(100);
    clock.next(120);
    loop.run(false);

    loop.run(true);
    clock.next(60_000);
    clock.next(60_030);

    expect(elapsed).toEqual([16, 20, 16, 30]);
  });

  it('asks for one frame at a time when run twice, and never counts a stall as more than fifty milliseconds', () => {
    const clock = fakeClock();
    const elapsed: number[] = [];
    const loop = frameLoop((_now, passed) => elapsed.push(passed), clock);

    loop.run(true);
    loop.run(true);
    clock.next(100);
    clock.next(5_000);

    expect(clock.asked()).toBe(3);
    expect(elapsed).toEqual([16, 50]);
  });
});
