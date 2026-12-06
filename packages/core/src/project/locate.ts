import * as path from 'node:path';

import {
  ENV,
  LilCaddieError,
  PROJECT_DIR,
  isDirectory,
  readEnv,
  userDirectory,
} from '@lilcaddie/shared';

export {PROJECT_DIR};

function sameDirectory(a: string, b: string): boolean {
  const [left, right] = [path.resolve(a), path.resolve(b)];
  return process.platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

export function findProjectRoot(start: string): string {
  const override = readEnv(ENV.root);
  const own = userDirectory();
  let directory = path.resolve(override ?? start);
  for (;;) {
    if (
      isDirectory(path.join(directory, PROJECT_DIR)) &&
      (override !== undefined ||
        !sameDirectory(path.join(directory, PROJECT_DIR), own))
    ) {
      return directory;
    }
    const parent = path.dirname(directory);
    if (parent === directory || override !== undefined) break;
    directory = parent;
  }
  throw new LilCaddieError(
    `No ${PROJECT_DIR} directory found at or above ${path.resolve(override ?? start)}.`,
    {
      code: 'E_NOT_INITIALIZED',
      hint: `Run \`lilcaddie setup\` at the repository root: it creates ${PROJECT_DIR}/ and connects your harnesses (\`lilcaddie init\` creates ${PROJECT_DIR}/ alone). Create ${PROJECT_DIR}/loops/<name>.json there to write one by hand; a minimal loop is { "name": "bugfix", "phases": [{ "id": "fix", "gates": [{ "type": "command", "run": "npm test" }] }] }.`,
    }
  );
}

export function resolveStoreFile(root: string): string {
  const override = readEnv(ENV.db);
  return override === undefined
    ? path.join(root, PROJECT_DIR, 'state', 'lilcaddie.db')
    : path.resolve(override);
}
