export interface SecretInput {
  setRawMode(mode: boolean): unknown;
  resume(): unknown;
  pause(): unknown;
  on(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
  off(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
}

export interface SecretOutput {
  write(text: string): unknown;
}

const ENTER: ReadonlySet<string> = new Set(['\r', '\n']);
const CTRL_C = '\u0003';
const CTRL_D = '\u0004';
const BACKSPACE: ReadonlySet<string> = new Set(['\u0008', '\u007f']);
const ESCAPE = '\u001b';

export function readSecret(
  prompt: string,
  input: SecretInput,
  output: SecretOutput
): Promise<string> {
  return new Promise((resolve, reject) => {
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
