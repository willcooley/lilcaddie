/**
 * Writing a file that already means something to a person or a program: a
 * harness's settings, a context file.
 *
 * WHY: written in place, a file is empty from the moment it is opened until
 * the last byte lands. A process killed in between, or a full disk, leaves a
 * person's settings cut short, and a harness that reads them at that moment
 * reads half a file. Written beside it and renamed over it, the file is
 * always either what it was or what it was meant to become.
 */
import {randomBytes} from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

const TEMPORARY_NAME_BYTES = 6;

/**
 * Replaces `file` with `text`, whole or not at all. The directory must
 * exist. A file that is there keeps its permissions.
 *
 * @throws Error as `fs` does when the directory cannot be written. Nothing
 *     is left behind: the file is as it was, and the temporary one is gone.
 */
export function writeFileWhole(file: string, text: string): void {
  // In the same directory, so that the rename stays on one file system.
  const temporary = path.join(
    path.dirname(file),
    // A name nothing else has: not an id of anything that is recorded.
    `.${path.basename(file)}.${randomBytes(TEMPORARY_NAME_BYTES).toString('hex')}.tmp`
  );
  let mode: number | undefined;
  try {
    mode = fs.statSync(file).mode;
  } catch {
    // Not there yet: made with the default permissions.
    mode = undefined;
  }
  try {
    fs.writeFileSync(temporary, text, mode === undefined ? {} : {mode});
    fs.renameSync(temporary, file);
  } catch (error) {
    fs.rmSync(temporary, {force: true});
    throw error;
  }
}
