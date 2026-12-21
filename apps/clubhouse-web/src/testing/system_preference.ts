import {vi} from 'vitest';

const PREFERS_DARK = '(prefers-color-scheme: dark)';

/** Stands in for the operating system's preferred scheme, which jsdom has none of; a test can change it while the page is open. */
export class SystemPreference extends EventTarget {
  constructor(public matches: boolean) {
    super();
  }

  changeTo(scheme: 'dark' | 'light'): void {
    this.matches = scheme === 'dark';
    this.dispatchEvent(new Event('change'));
  }
}

/** Has the system prefer `scheme`, until the test takes its stand-ins away; to any other question about the system the answer is no. */
export function systemPrefers(scheme: 'dark' | 'light'): SystemPreference {
  const preference = new SystemPreference(scheme === 'dark');
  vi.stubGlobal('matchMedia', (query: string) =>
    query === PREFERS_DARK ? preference : new SystemPreference(false)
  );
  return preference;
}
