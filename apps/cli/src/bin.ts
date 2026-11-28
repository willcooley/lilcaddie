#!/usr/bin/env node
import {runCli} from './cli.js';

/** Reads all of standard input, or nothing when it is a terminal. */
async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString('utf8');
}

process.exitCode = await runCli(process.argv.slice(2), {
  cwd: process.cwd(),
  out: text => {
    process.stdout.write(`${text}\n`);
  },
  err: text => {
    process.stderr.write(`${text}\n`);
  },
  stdin: readStdin,
});
