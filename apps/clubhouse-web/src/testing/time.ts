import {vi} from 'vitest';

import {NOW} from './browser.js';
import {done} from './page.js';

/** Has the time stand still at `now`, with every timer waiting for {@link timePasses}. Call it before the page is opened. */
export const timeStands = (): void => {
  vi.useFakeTimers({
    toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'],
    now: Date.parse(NOW),
  });
};

/** Lets so many milliseconds go by, and the page do what it does by itself in them. */
export const timePasses = async (milliseconds: number): Promise<void> =>
  done(() => {
    vi.advanceTimersByTime(milliseconds);
  });

/** Hides the page, as going to another tab does, or shows it again. */
export async function pageIs(state: 'hidden' | 'visible'): Promise<void> {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  await done(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
