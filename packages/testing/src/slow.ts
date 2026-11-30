import {vi} from 'vitest';

export const LONG_TEST_TIMEOUT_MS = 60_000;

export function allowLongTests(): void {
  vi.setConfig({
    testTimeout: LONG_TEST_TIMEOUT_MS,
    hookTimeout: LONG_TEST_TIMEOUT_MS,
  });
}
