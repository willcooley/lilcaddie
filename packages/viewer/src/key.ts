import {randomBytes} from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

import {LilCaddieError, errorCode, userDirectory} from '@lilcaddie/shared';

export const VIEWER_KEY_FILE = 'viewer.key';
const KEY_BYTES = 32;
export const VIEWER_KEY_PATTERN = /^[0-9a-f]{64}$/;

export function keptViewerKey(): string {
  const file = path.join(userDirectory(), VIEWER_KEY_FILE);
  let found: string | null = null;
  try {
    found = fs.readFileSync(file, 'utf8').trim();
  } catch {
    // No key has been kept yet.
  }
  if (found !== null) {
    if (VIEWER_KEY_PATTERN.test(found)) return found;
    throw new LilCaddieError(`${file} does not hold a viewer key.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Delete it and run `lilcaddie view --keep-key` again to make a new one. Addresses you saved with the old key stop working.',
    });
  }
  const key = randomBytes(KEY_BYTES).toString('hex');
  fs.mkdirSync(path.dirname(file), {recursive: true});
  try {
    fs.writeFileSync(file, `${key}\n`, {mode: 0o600, flag: 'wx'});
  } catch (error) {
    if (errorCode(error) !== 'EEXIST') throw error;
    return keptViewerKey();
  }
  return key;
}
