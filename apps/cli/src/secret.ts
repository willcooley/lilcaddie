/**
 * Asking a person for a secret at a terminal.
 *
 * The terminal is put in raw mode so nothing typed is shown, and each key is
 * read as it arrives. This is the only way a passphrase reaches looprig:
 * there is no option, variable or pipe for one, because an agent could use
 * any of those.
 */

/** As much of a terminal's input as reading a secret needs. */
export interface SecretInput {
  setRawMode(mode: boolean): unknown;
  resume(): unknown;
  pause(): unknown;
  on(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
  off(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
}

/** Where the question, and the line break after the answer, are written. */
export interface SecretOutput {
  write(text: string): unknown;
}

const ENTER: ReadonlySet<string> = new Set(['\r', '\n']);
const CTRL_C = '\u0003';
const CTRL_D = '\u0004';
const BACKSPACE: ReadonlySet<string> = new Set(['\u0008', '\u007f']);
/** Starts the sequence an arrow or function key sends; never part of a secret. */
const ESCAPE = '\u001b';

/**
 * Asks for a secret and reads it key by key, showing nothing.
 *
 * Enter or Ctrl+D ends it. Backspace takes back the last character. A chunk
 * that starts with Escape is an arrow or function key and is ignored whole.
 * The terminal is put back as it was on every path.
 *
 * @throws Error (as a rejection) if the person presses Ctrl+C.
 */
export function readSecret(
  prompt: string,
  input: SecretInput,
  output: SecretOutput
): Promise<string> {
  return new Promise((resolve, reject) => {
    // One entry per character typed, so a backspace takes back one of them.
    const typed: string[] = [];
    const finish = (settle: () => void): void => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      output.write('\n');
      settle();
    };
    const onData = (chunk: Buffer | string): void => {
      const text = String(chunk);
      if (text.startsWith(ESCAPE)) return;
      for (const key of text) {
        if (ENTER.has(key) || key === CTRL_D) {
          finish(() => {
            resolve(typed.join(''));
          });
          return;
        }
        if (key === CTRL_C) {
          finish(() => {
            reject(new Error('Stopped before a passphrase was given.'));
          });
          return;
        }
        if (BACKSPACE.has(key)) typed.pop();
        else if (key >= ' ') typed.push(key);
      }
    };
    output.write(prompt);
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}
