#!/usr/bin/env node
import {runCli} from './cli.js';
import {runLilCaddieInSandbox} from './commands/sandbox.js';
import {readSecret} from './secret.js';
import {colorWanted, paint, terminalMode} from './theme.js';

const MAX_STDIN_BYTES = 4 * 1024 * 1024;

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += bytes.length;
    if (size > MAX_STDIN_BYTES) return '';
    chunks.push(bytes);
  }
  return Buffer.concat(chunks).toString('utf8');
}

let closed = false;
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') throw error;
    closed = true;
  });
}
const mode = terminalMode();
const write = (stream: NodeJS.WriteStream, text: string): void => {
  if (closed) return;
  stream.write(`${colorWanted(stream.isTTY) ? paint(text, mode) : text}\n`);
};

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
  inSandbox: runLilCaddieInSandbox,
  untilStopped,
  attended: process.stdin.isTTY && process.stderr.isTTY,
  terminal: process.stdout.isTTY,
  ...(process.stdin.isTTY && process.stderr.isTTY
    ? {
        secret: (prompt: string) =>
          readSecret(prompt, process.stdin, process.stderr),
      }
    : {}),
});
