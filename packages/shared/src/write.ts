import {randomBytes} from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

const TEMPORARY_NAME_BYTES = 6;
const REMOVE_RETRIES = 5;
const REMOVE_RETRY_MS = 100;

/**
 * Writes a file so that a reader sees the old text or the new, never part of one.
 * A file that is already there keeps its mode; a new one is given `newMode`.
 */
export function writeFileWhole(
  file: string,
  text: string,
  newMode?: number
): void {
  const temporary = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${randomBytes(TEMPORARY_NAME_BYTES).toString('hex')}.tmp`
  );
  let mode: number | undefined;
  try {
    mode = fs.statSync(file).mode;
  } catch {
    // No file yet: the new one takes the mode it was asked to have.
    mode = newMode;
  }
  try {
    fs.writeFileSync(temporary, text, mode === undefined ? {} : {mode});
    fs.renameSync(temporary, file);
  } catch (error) {
    fs.rmSync(temporary, {force: true});
    throw error;
  }
}

/**
 * Removes a directory and all in it, trying again where a file is briefly held (a scanner, an editor).
 * Says why where it could not, and never throws: it is called while something else is being reported.
 */
export function removeTree(directory: string): string | null {
  try {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
      maxRetries: REMOVE_RETRIES,
      retryDelay: REMOVE_RETRY_MS,
    });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
