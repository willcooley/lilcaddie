import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {errorCode} from '@lilcaddie/shared';

export function writeFixture(
  root: string,
  relative: string,
  content: unknown
): void {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(
    file,
    typeof content === 'string' ? content : JSON.stringify(content, null, 2)
  );
}

/** Whether this machine lets a test make a symbolic link to a file: Windows does only for an administrator or in developer mode. */
export function fileLinksCanBeMade(): boolean {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-link-'));
  try {
    fs.writeFileSync(path.join(scratch, 'target'), '');
    fs.symlinkSync(
      path.join(scratch, 'target'),
      path.join(scratch, 'link'),
      'file'
    );
    return true;
  } catch (error) {
    if (errorCode(error) === 'EPERM') return false;
    throw error;
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}
