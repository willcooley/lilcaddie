/**
 * Locating a project and its store, without loading any definition.
 *
 * Kept apart from `project.ts` so that code which only needs the store — the
 * activity record, above all — does not depend on the definitions being valid.
 */
import * as path from 'node:path';

import {
  ENV,
  LooprigError,
  PROJECT_DIR,
  isDirectory,
  readEnv,
} from '@looprig/shared';

export {PROJECT_DIR};

/**
 * Finds the project root: the nearest directory at or above `start` that
 * contains `.looprig`, or `LOOPRIG_ROOT` when set.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` when there is none.
 */
export function findProjectRoot(start: string): string {
  const override = readEnv(ENV.root);
  let directory = path.resolve(override ?? start);
  for (;;) {
    if (isDirectory(path.join(directory, PROJECT_DIR))) return directory;
    const parent = path.dirname(directory);
    // An explicit override names the root itself; do not search above it.
    if (parent === directory || override !== undefined) break;
    directory = parent;
  }
  throw new LooprigError(
    `No ${PROJECT_DIR} directory found at or above ${path.resolve(override ?? start)}.`,
    {
      code: 'E_NOT_INITIALIZED',
      hint: `Run \`looprig init\` at the repository root. Create ${PROJECT_DIR}/loops/<name>.json there to write one by hand; a minimal loop is { "name": "bugfix", "phases": [{ "id": "fix", "gates": [{ "type": "command", "run": "npm test" }] }] }.`,
    }
  );
}

/** The store file for the project rooted at `root`: `LOOPRIG_DB` if set. */
export function resolveStoreFile(root: string): string {
  const override = readEnv(ENV.db);
  return override === undefined
    ? path.join(root, PROJECT_DIR, 'state', 'looprig.db')
    : path.resolve(override);
}
