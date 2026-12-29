import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import type {Transport} from '@modelcontextprotocol/sdk/shared/transport.js';

import {logActivity} from '@lilcaddie/core';

import {observeToolCalls} from './observe.js';

export interface ServeOptions {
  readonly cwd: string;
  readonly warn: (line: string) => void;
}

export async function connectRecorded(
  server: McpServer,
  transport: Transport,
  options: ServeOptions
): Promise<void> {
  const observed = observeToolCalls(
    transport,
    ({checkout, ...call}) => {
      const client = server.server.getClientVersion()?.name ?? 'client';
      const outcome = logActivity(
        checkout ?? options.cwd,
        {source: 'mcp', ...call},
        `mcp:${client}`
      );
      if (!outcome.recorded && !outcome.noProject) {
        options.warn(
          `lilcaddie: could not record the "${call.name}" call: ${outcome.problem}`
        );
      }
    },
    problem => {
      options.warn(`lilcaddie: could not record a tool call: ${problem}`);
    }
  );
  await server.connect(observed);
}
