import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {vi} from 'vitest';

import {
  AGENT_ENV_MARKERS,
  ENV,
  setSandboxProbeForTests,
} from '@lilcaddie/shared';

export function clearLilCaddieEnv(): void {
  for (const name of [...AGENT_ENV_MARKERS, ...Object.values(ENV)]) {
    vi.stubEnv(name, undefined);
  }
  setSandboxProbeForTests(null);
  vi.stubEnv(ENV.keys, path.join(os.tmpdir(), 'lilcaddie-no-signing-keys'));
  vi.stubEnv(ENV.userHome, path.join(process.execPath, 'lilcaddie-no-home'));
}

export function stubHome(): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-home-'));
  vi.stubEnv(ENV.userHome, home);
  vi.stubEnv(ENV.home, path.join(home, '.lilcaddie'));
  return home;
}

export function standInSandbox(): void {
  vi.stubEnv(ENV.sandbox, '1');
  setSandboxProbeForTests(() => true);
}
