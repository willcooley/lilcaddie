import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {LilCaddieError} from '@lilcaddie/shared';

/** The first of these places beside this module that is there; `proof` is a file it holds, where it is a folder. */
export function installed(
  what: string,
  locations: readonly string[],
  proof = ''
): string {
  const candidates = locations.map(location =>
    fileURLToPath(new URL(location, import.meta.url))
  );
  const found = candidates.find(candidate =>
    fs.existsSync(path.join(candidate, proof))
  );
  if (found === undefined) {
    throw new LilCaddieError(
      `${what} is missing (looked in ${candidates.join(' and ')}).`,
      {
        code: 'E_STORE',
        hint: 'The installation is incomplete. Rebuild it with `pnpm build`.',
      }
    );
  }
  return found;
}
