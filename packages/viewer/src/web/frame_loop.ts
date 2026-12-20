const FIRST_FRAME_MS = 16;
const MAX_FRAME_MS = 50;

export interface FrameLoop {
  /** Runs the loop, or holds it: a held loop asks the browser for no frames. */
  run(wanted: boolean): void;
  running(): boolean;
}

export interface FrameClock {
  readonly request: (callback: (now: number) => void) => number;
  readonly cancel: (handle: number) => void;
}

const BROWSER: FrameClock = {
  request: callback => requestAnimationFrame(callback),
  cancel: handle => {
    cancelAnimationFrame(handle);
  },
};

export function frameLoop(
  frame: (now: number, elapsed: number) => void,
  clock: FrameClock = BROWSER
): FrameLoop {
  let handle: number | null = null;
  let last: number | null = null;
  const tick = (now: number): void => {
    const elapsed =
      last === null ? FIRST_FRAME_MS : Math.min(MAX_FRAME_MS, now - last);
    last = now;
    handle = clock.request(tick);
    frame(now, elapsed);
  };
  return {
    run(wanted) {
      if (wanted === (handle !== null)) return;
      if (handle !== null) {
        clock.cancel(handle);
        handle = null;
        return;
      }
      last = null;
      handle = clock.request(tick);
    },
    running: () => handle !== null,
  };
}
