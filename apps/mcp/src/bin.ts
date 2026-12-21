#!/usr/bin/env node
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';

import {openProject, sendMessage} from '@lilcaddie/core';
import {inSandbox} from '@lilcaddie/shared';

import {SUPERSEDED_MARKER, watchBuild} from './build.js';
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

const directory = path.dirname(fileURLToPath(import.meta.url));
const build = watchBuild(
  [directory, builtIn('@lilcaddie/core'), builtIn('@lilcaddie/shared')].filter(
    each => each !== null
  ),
  undefined,
  path.join(directory, '..', SUPERSEDED_MARKER)
);
const server = createMcpServer(
  actor => {
    build.assertCurrent();
    return openProject(cwd, {actor, requireTrust});
  },
  (input, actor) => {
    build.assertCurrent();
    return sendMessage(cwd, input, actor);
  },
  inSandbox()
    ? undefined
    : {
        cwd,
        requireTrust,
        openAt: (root, actor) => {
          build.assertCurrent();
          return openProject(root, {actor, requireTrust});
        },
      }
);
await connectRecorded(server, new StdioServerTransport(), {
  cwd,
  warn: line => {
    process.stderr.write(`${line}\n`);
  },
});
