import * as fs from 'node:fs';
import * as path from 'node:path';

import {LilCaddieError, sha256, walkFiles} from '@lilcaddie/shared';

const MAX_BUILD_FILES = 5_000;
const RECHECK_AFTER_MS = 2_000;
const CODE_FILE = /\.(?:js|mjs|cjs)$/;

export function buildIdentity(directories: readonly string[]): string | null {
  const parts: string[] = [];
  try {
    for (const directory of [...new Set(directories)].sort()) {
      const files = walkFiles(directory)
        .filter(file => CODE_FILE.test(file))
        .filter(file => !file.split('/').includes('node_modules'))
        .sort();
      if (files.length > MAX_BUILD_FILES) return null;
      for (const file of files) {
        parts.push(
          `${file}\0${sha256(fs.readFileSync(path.join(directory, file)))}`
        );
      }
    }
  } catch {
    return null;
  }
  return parts.length === 0 ? null : sha256(parts.join('\n'));
}

export interface BuildWatch {
  assertCurrent(): void;
}

/** Claude Code leaves this in a plugin version's folder once another version, or none, is installed in its place. */
export const SUPERSEDED_MARKER = '.orphaned_at';

/** `superseded` is a file whose appearance says another version took this one's place, in a folder of its own, so that this code never changes. */
export function watchBuild(
  directories: readonly string[],
  clock: () => number = () => performance.now(),
  superseded?: string
): BuildWatch {
  const loaded = buildIdentity(directories);
  let checkedAt = clock();
  let current = loaded !== null;
  return {
    assertCurrent: () => {
      if (superseded !== undefined && fs.existsSync(superseded)) {
        throw new LilCaddieError(
          'This lilcaddie server belongs to a version of the lilcaddie plugin that has been updated or removed since the session started.',
          {
            code: 'E_STALE_SERVER',
            hint: 'Nothing was done. Tell the person: type /reload-plugins in Claude Code, or start a new session, so that the installed version answers.',
          }
        );
      }
      if (current && clock() - checkedAt >= RECHECK_AFTER_MS) {
        checkedAt = clock();
        current = buildIdentity(directories) === loaded;
      }
      if (current) return;
      throw new LilCaddieError(
        'This lilcaddie server is older than the lilcaddie on disk: lilcaddie was rebuilt or upgraded after the server started, and a running server keeps the code it started with.',
        {
          code: 'E_STALE_SERVER',
          hint: 'Nothing was done. Tell the person: reconnect the lilcaddie MCP server (in Claude Code, /mcp) or start a new session, so that a current server answers. Until then use the command line, which is started fresh each time: `lilcaddie status`.',
        }
      );
    },
  };
}
