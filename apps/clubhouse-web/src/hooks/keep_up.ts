import {createContext, useEffect, useRef} from 'react';

import type {Asker} from '../api/clubhouse_api.js';

import type {Asked} from './asked.js';

/** How long after it last asked a page that keeps up asks the server again. */
const KEEP_UP_MS = 30_000;

/** Whether the page is held, while which the parts of it that keep up by themselves stay as they are too. */
export const PAGE_HELD = createContext(false);

/** Who asked for the list or the ticket a part of the page stands in: what the page brought by itself never brings the sign-in page. */
export const BROUGHT_BY = createContext<Asker>('person');

const isVisible = (): boolean => document.visibilityState !== 'hidden';

/** Waits until the page can be seen: a hidden one asks the server for nothing by itself. */
export async function untilVisible(): Promise<void> {
  if (isVisible()) return;
  await new Promise(shown => {
    document.addEventListener('visibilitychange', shown, {once: true});
  });
}

/**
 * Has what is shown brought up to date by itself while the page is visible. While `held`, as where a person is moving
 * a card or has a dialog open, nothing is asked and an answer on its way is dropped; once let go, or visible again,
 * it asks at once where it is due. `beforeShown` is called just before an answer takes the place of what is shown.
 */
export function useKeepUp(
  {askedAt, refresh}: Pick<Asked<unknown>, 'askedAt' | 'refresh'>,
  held = false,
  beforeShown?: () => void
): void {
  const holding = useRef(held);
  const before = useRef(beforeShown);
  useEffect(() => {
    before.current = beforeShown;
  });
  useEffect(() => {
    holding.current = held;
    if (held) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const keepUp = (): void => {
      clearTimeout(timer);
      if (!isVisible()) return;
      const left = askedAt() + KEEP_UP_MS - performance.now();
      if (left <= 0) {
        refresh(() => {
          if (holding.current) return false;
          before.current?.();
          return true;
        });
      }
      timer = setTimeout(keepUp, left <= 0 ? KEEP_UP_MS : left);
    };
    keepUp();
    document.addEventListener('visibilitychange', keepUp);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', keepUp);
    };
  }, [askedAt, held, refresh]);
}
