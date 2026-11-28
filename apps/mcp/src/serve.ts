import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import type {Transport} from '@modelcontextprotocol/sdk/shared/transport.js';

import {logActivity} from '@looprig/core';

import {observeToolCalls} from './observe.js';

export interface ServeOptions {
  /** The directory the project is found from. */
  readonly cwd: string;
  /**
   * Receives a line when a call could not be recorded. Never stdout: on a
   * stdio transport that carries the protocol.
   */
  readonly warn: (line: string) => void;
}

/**
 * Connects a server to a transport, recording every tool call — including
 * rejected and failed ones — in the project's activity record.
 *
 * A call that cannot be recorded is still answered. Where there is no project
 * at all there is nowhere to record to, and nothing is reported; any other
 * recording failure is reported through `warn`.
 */
export async function connectRecorded(
  server: McpServer,
  transport: Transport,
  options: ServeOptions
): Promise<void> {
  const observed = observeToolCalls(
    transport,
    call => {
      const client = server.server.getClientVersion()?.name ?? 'client';
      const outcome = logActivity(
        options.cwd,
        {source: 'mcp', ...call},
        `mcp:${client}`
      );
      if (!outcome.recorded && !outcome.noProject) {
        options.warn(
          `looprig: could not record the "${call.name}" call: ${outcome.problem}`
        );
      }
    },
    problem => {
      options.warn(`looprig: could not record a tool call: ${problem}`);
    }
  );
  await server.connect(observed);
}
