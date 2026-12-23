import * as fs from 'node:fs';
import * as path from 'node:path';

/** The key of a folder by its real path: a short Windows name or a link names the same folder; where it is not there, the path as written. */
export function pathKey(where: string): string {
  let resolved = path.resolve(where);
  try {
    resolved = fs.realpathSync.native(resolved);
  } catch {
    // Not there: compared as written.
  }
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}
