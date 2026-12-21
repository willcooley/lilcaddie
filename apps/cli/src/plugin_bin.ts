#!/usr/bin/env node
import {createRequire} from 'node:module';

import {withoutDatabase} from './plugin_start.js';

let problem: string | null = null;
try {
  createRequire(import.meta.url)('better-sqlite3');
} catch (error) {
  problem = error instanceof Error ? error.message : String(error);
}
if (problem === null) {
  await import(new URL('./lilcaddie.js', import.meta.url).href);
} else {
  const reply = withoutDatabase(process.argv.slice(2), problem);
  if (reply.out !== undefined) process.stdout.write(`${reply.out}\n`);
  if (reply.err !== undefined) process.stderr.write(`${reply.err}\n`);
  process.exitCode = reply.code;
}
