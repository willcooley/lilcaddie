#!/usr/bin/env node
import {runCli} from './cli.js';
import {colorWanted, paint, terminalMode} from './theme.js';

/** Reads all of standard input, or nothing when it is a terminal. */
async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * A reader that stops early (`looprig flow list | head`) closes the pipe. That
 * is not a failure of the command, so stop writing quietly instead of
 * crashing with an unhandled EPIPE. The command itself still runs to the end,
 * so whatever it records is recorded.
 */
let closed = false;
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') throw error;
    closed = true;
  });
}
// Colour is added here, on the way to a terminal, and nowhere else: what a
// command prints is the same text whoever reads it.
const mode = terminalMode();
const write = (stream: NodeJS.WriteStream, text: string): void => {
  if (closed) return;
  stream.write(`${colorWanted(stream.isTTY) ? paint(text, mode) : text}\n`);
};

const ENTER = new Set(['\r', '\n']);
const CTRL_C = '\u0003';
const CTRL_D = '\u0004';
const BACKSPACE = new Set(['\u0008', '\u007f']);

/**
 * Asks for a secret at the terminal and reads it key by key, showing
 * nothing. Only ever called when standard input is a terminal.
 */
function readSecret(prompt: string): Promise<string> {
  const input = process.stdin;
  return new Promise((resolve, reject) => {
    let typed = '';
    const finish = (settle: () => void): void => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stderr.write('\n');
      settle();
    };
    const onData = (chunk: Buffer | string): void => {
      for (const key of String(chunk)) {
        if (ENTER.has(key) || key === CTRL_D) {
          finish(() => {
            resolve(typed);
          });
          return;
        }
        if (key === CTRL_C) {
          finish(() => {
            reject(new Error('Stopped before a passphrase was given.'));
          });
          return;
        }
        if (BACKSPACE.has(key)) typed = typed.slice(0, -1);
        else if (key >= ' ') typed += key;
      }
    };
    process.stderr.write(prompt);
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}

/** Resolves on Ctrl+C, or when the process is asked to end. */
function untilStopped(): Promise<void> {
  return new Promise(resolve => {
    const stop = (): void => {
      resolve();
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
}

process.exitCode = await runCli(process.argv.slice(2), {
  cwd: process.cwd(),
  out: text => {
    write(process.stdout, text);
  },
  err: text => {
    write(process.stderr, text);
  },
  stdin: readStdin,
  untilStopped,
  // Only where a person can be asked, and see that they are being asked.
  ...(process.stdin.isTTY && process.stderr.isTTY ? {secret: readSecret} : {}),
});
