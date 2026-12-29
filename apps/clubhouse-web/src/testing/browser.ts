/** What the page uses of a browser and jsdom has none of, for every test. */
import {afterEach, vi} from 'vitest';

import {systemPrefers} from './system_preference.js';
import {inAnotherTurn} from './turns.js';

/** Watches nothing: jsdom lays nothing out, so nothing ever changes its size. */
class StillObserver implements ResizeObserver {
  observe(): void {
    // Nothing changes its size here.
  }
  unobserve(): void {
    // Nothing was watched.
  }
  disconnect(): void {
    // Nothing was watched.
  }
}

/** The time at the stand-in for the server, unless a test says otherwise: how old a record is depends on it. */
export const NOW = '2026-03-01T12:00:00.000Z';

let lastFrame = 0;
const framesWanted = new Map<number, FrameRequestCallback>();

/** Draws a frame in the next turn, not by the clock, so that a test waits for the same frames however busy the computer is. */
function frameInAnotherTurn(draw: FrameRequestCallback): number {
  lastFrame += 1;
  const frame = lastFrame;
  framesWanted.set(frame, draw);
  inAnotherTurn(() => {
    const wanted = framesWanted.get(frame);
    framesWanted.delete(frame);
    wanted?.(performance.now());
  });
  return frame;
}

const provide = (): void => {
  vi.useFakeTimers({toFake: ['Date'], now: Date.parse(NOW)});
  vi.stubGlobal('requestAnimationFrame', frameInAnotherTurn);
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => {
    framesWanted.delete(frame);
  });
  vi.stubGlobal('ResizeObserver', StillObserver);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Element.prototype.getAnimations = () => [];
  systemPrefers('light');
};

provide();
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  provide();
});
