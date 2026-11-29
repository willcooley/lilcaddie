import * as fs from 'node:fs';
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
 *
 * The home directory is pointed somewhere too, for the same reason: unset,
 * it is the developer's own, and a test must never write into a real
 * person's harness settings. It is pointed below a file, where no folder
 * can be made, so a test that installs for the user fails until it names a
 * home of its own.
 */
export function clearLooprigEnv(): void {
  for (const name of [...AGENT_ENV_MARKERS, ...Object.values(ENV)]) {
    vi.stubEnv(name, undefined);
  }
  vi.stubEnv(ENV.keys, path.join(os.tmpdir(), 'looprig-no-signing-keys'));
  vi.stubEnv(ENV.userHome, path.join(process.execPath, 'looprig-no-home'));
}

/**
 * Gives the current test a home directory of its own, empty, and returns
 * it: what a command that installs for the user writes into, with looprig's
 * own folder at `.looprig` inside it. Call it after `clearLooprigEnv`, and
 * remove the directory in `afterEach`.
 */
export function stubHome(): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-home-'));
  vi.stubEnv(ENV.userHome, home);
  vi.stubEnv(ENV.home, path.join(home, '.looprig'));
  return home;
}
