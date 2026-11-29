#!/usr/bin/env node
/**
 * `looprig-mcp`: serves the looprig project in the current directory over
 * stdio. A harness starts it; nothing here is meant for a human to read.
 *
 * stdout carries the protocol, so nothing else may ever be written to it.
 */
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';

import {openProject, sendMessage} from '@looprig/core';

import {connectRecorded} from './serve.js';
import {createMcpServer} from './server.js';

// The project is opened per tool call, not here. A repository whose
// definitions are broken still gets a running server, and the agent is told
// what is wrong the moment it calls a tool, instead of the server failing to
// start with an error nobody sees.
const cwd = process.cwd();
const server = createMcpServer(
  actor => openProject(cwd, {actor}),
  (input, actor) => sendMessage(cwd, input, actor)
);
await connectRecorded(server, new StdioServerTransport(), {
  cwd,
  warn: line => {
    process.stderr.write(`${line}\n`);
  },
});
