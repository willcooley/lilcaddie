import {EventEmitter} from 'node:events';
import {describe, expect, it} from 'vitest';

import {readSecret, type SecretInput} from './secret.js';

/** A terminal that records what was done to it and can be typed into. */
class FakeTerminal extends EventEmitter implements SecretInput {
  readonly modes: boolean[] = [];
  readonly written: string[] = [];
  reading = false;

  setRawMode(mode: boolean): this {
    this.modes.push(mode);
    return this;
  }
  resume(): this {
    this.reading = true;
    return this;
  }
  pause(): this {
    this.reading = false;
    return this;
  }
  write(text: string): boolean {
    this.written.push(text);
    return true;
  }
  type(keys: string): void {
    this.emit('data', Buffer.from(keys, 'utf8'));
  }
}

function ask(): {terminal: FakeTerminal; answer: Promise<string>} {
  const terminal = new FakeTerminal();
  return {terminal, answer: readSecret('Passphrase: ', terminal, terminal)};
}

describe('readSecret', () => {
  it('reads what is typed up to Enter, and shows none of it', async () => {
    const {terminal, answer} = ask();
    expect(terminal.modes).toEqual([true]);
    expect(terminal.reading).toBe(true);
    terminal.type('correct ');
    terminal.type('horse\r');
    expect(await answer).toBe('correct horse');
    // The question and a line break: nothing that was typed.
    expect(terminal.written).toEqual(['Passphrase: ', '\n']);
  });

  it('puts the terminal back as it was, and stops listening', async () => {
    const {terminal, answer} = ask();
    terminal.type('secret\n');
    await answer;
    expect(terminal.modes).toEqual([true, false]);
    expect(terminal.reading).toBe(false);
    expect(terminal.listenerCount('data')).toBe(0);
  });

  it('takes back a character on backspace, whole even when it is not ASCII', async () => {
    const {terminal, answer} = ask();
    terminal.type('pasé😀');
    terminal.type('\u007f\u0008');
    terminal.type('\u007f\u007f\u007f\u007f\u007f');
    terminal.type('so\r');
    expect(await answer).toBe('so');
  });

  it('ignores arrow keys and other control keys', async () => {
    const {terminal, answer} = ask();
    terminal.type('ab');
    terminal.type('\u001b[D');
    terminal.type('\tc\u0001\r');
    expect(await answer).toBe('abc');
  });

  it('ends on Ctrl+D, and takes an empty answer as empty', async () => {
    const {terminal, answer} = ask();
    terminal.type('\u0004');
    expect(await answer).toBe('');
  });

  it('is abandoned on Ctrl+C, with the terminal still put back', async () => {
    const {terminal, answer} = ask();
    terminal.type('half\u0003');
    await expect(answer).rejects.toThrow('Stopped before a passphrase');
    expect(terminal.modes).toEqual([true, false]);
    expect(terminal.listenerCount('data')).toBe(0);
  });

  it('reads nothing typed after the answer ended', async () => {
    const {terminal, answer} = ask();
    terminal.type('one\rtwo');
    terminal.type('three\r');
    expect(await answer).toBe('one');
  });
});
