import * as os from 'node:os';
import * as path from 'node:path';
import {vi} from 'vitest';

import {AGENT_ENV_MARKERS, ENV} from '@looprig/shared';

/**
 * Clears every environment variable looprig reads, for the current test.
 *
 * The suites may themselves run inside an agent harness, which sets the very
 * markers the human-only guard looks for, and a developer may have looprig
 * variables set. Clearing them makes each test state its environment on
 * purpose. Pair it with `vi.unstubAllEnvs()` in `afterEach`.
 *
 * The signing-key directory is the one variable pointed somewhere instead of
 * cleared: unset, it means the developer's own home directory, and a test
 * must never read or sign with a real person's key. It is pointed at a
 * directory that does not exist, so a test has no key unless it makes one.
 */
export function clearLooprigEnv(): void {
  for (const name of [...AGENT_ENV_MARKERS, ...Object.values(ENV)]) {
    vi.stubEnv(name, undefined);
  }
  vi.stubEnv(ENV.keys, path.join(os.tmpdir(), 'looprig-no-signing-keys'));
}
