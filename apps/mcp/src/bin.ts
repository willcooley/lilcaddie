#!/usr/bin/env node
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';

import {openProject, sendMessage} from '@looprig/core';
import {inSandbox} from '@looprig/shared';

import {watchBuild} from './build.js';
import {connectRecorded} from './serve.js';
import {createMcpServer} from './server.js';

const cwd = process.cwd();
const requireTrust = !inSandbox();

function builtIn(name: string): string | null {
  try {
    return path.dirname(fileURLToPath(import.meta.resolve(name)));
  } catch {
    return null;
  }
}

const build = watchBuild(
  [
    path.dirname(fileURLToPath(import.meta.url)),
    builtIn('@looprig/core'),
    builtIn('@looprig/shared'),
  ].filter(directory => directory !== null)
);
const server = createMcpServer(
  actor => {
    build.assertCurrent();
    return openProject(cwd, {actor, requireTrust});
  },
  (input, actor) => {
    build.assertCurrent();
    return sendMessage(cwd, input, actor);
  }
);
await connectRecorded(server, new StdioServerTransport(), {
  cwd,
  warn: line => {
    process.stderr.write(`${line}\n`);
  },
});
