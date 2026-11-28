import {vi} from 'vitest';

import {AGENT_ENV_MARKERS, ENV} from '@looprig/shared';

/**
 * Clears every environment variable looprig reads, for the current test.
 *
 * The suites may themselves run inside an agent harness, which sets the very
 * markers the human-only guard looks for, and a developer may have looprig
 * variables set. Clearing them makes each test state its environment on
 * purpose. Pair it with `vi.unstubAllEnvs()` in `afterEach`.
 */
export function clearLooprigEnv(): void {
  for (const name of [...AGENT_ENV_MARKERS, ...Object.values(ENV)]) {
    vi.stubEnv(name, undefined);
  }
}
