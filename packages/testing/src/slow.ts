/**
 * Time for tests whose work takes seconds.
 *
 * A test that runs shell commands, git or a whole looprig command spends its
 * time waiting: for processes to start (50 to 150 ms each on Windows), for a
 * store to be created and migrated, for a source tree to be indexed. Such a
 * test takes three to six seconds on its own, and passes the five a test
 * gets by default as soon as the machine is busy.
 *
 * Measured on 2026-11-29: every package's suite run three times, one at a
 * time. Six tests failed in one run and passed in the other two. Five were
 * that timeout. The sixth was its consequence: a command the timed-out test
 * had started went on running, and wrote into the directory of the test
 * after it, which then failed on an assertion.
 *
 * The answer is a limit that fits the work, set once here. It is not a
 * retry: a test that hangs still fails, a minute later.
 */
import {vi} from 'vitest';

/** How long one test, or one hook, whose work takes seconds may take. */
export const LONG_TEST_TIMEOUT_MS = 60_000;

/**
 * Gives every test and hook of the calling file
 * {@link LONG_TEST_TIMEOUT_MS}. Call it once, at the top of a test file
 * whose tests run shell commands, git or whole looprig commands, with a
 * comment saying which.
 */
export function allowLongTests(): void {
  vi.setConfig({
    testTimeout: LONG_TEST_TIMEOUT_MS,
    hookTimeout: LONG_TEST_TIMEOUT_MS,
  });
}
