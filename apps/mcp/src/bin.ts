#!/usr/bin/env node
/**
 * `looprig-mcp`: serves the looprig project in the current directory over
 * stdio. A harness starts it; nothing here is meant for a human to read.
 *
 * stdout carries the protocol, so nothing else may ever be written to it.
 */
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';

import {openProject, sendMessage} from '@looprig/core';
import {ENV, envFlag} from '@looprig/shared';

import {connectRecorded} from './serve.js';
import {createMcpServer} from './server.js';

// The project is opened per tool call, not here. A repository whose
// definitions are broken still gets a running server, and the agent is told
// what is wrong the moment it calls a tool, instead of the server failing to
// start with an error nobody sees.
const cwd = process.cwd();
// What the repository defines (a gate's command, a custom gate) is run for
// an agent only once a person has agreed to it with `looprig trust`. Not
// asked inside the sandbox: `looprig sandbox mcp` asks on the person's
// machine, where those commands are run, before it starts this.
const requireTrust = !envFlag(ENV.sandbox);
const server = createMcpServer(
  actor => openProject(cwd, {actor, requireTrust}),
  (input, actor) => sendMessage(cwd, input, actor)
);
await connectRecorded(server, new StdioServerTransport(), {
  cwd,
  warn: line => {
    process.stderr.write(`${line}\n`);
  },
});
