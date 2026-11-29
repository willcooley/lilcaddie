/**
 * `a2a`: the project's agents, reachable over the Agent2Agent protocol by an
 * agent that is not looprig's.
 *
 * Like `view` and `hub` it keeps running until the person stops it. The
 * server and the protocol library behind it are loaded only here, when the
 * command runs: every other command, and every hook, starts without them.
 */
import {MARKS} from '@looprig/shared';

import {EXIT_OK, whole, type Command} from '../command.js';

/** An agent name to show an address for; any agent name works the same. */
const EXAMPLE_AGENT = 'claude';

export const A2A_COMMANDS: Readonly<Record<string, Command>> = {
  a2a: {
    usage: 'looprig a2a [--port <n>]',
    summary:
      'Serve the project’s agents over the Agent2Agent protocol, on this machine: text sent to one is handed to it, and its answer comes back.',
    options: {port: {type: 'string'}},
    needs: 'nothing',
    // It runs until stopped; an entry for it would say nothing of use.
    unrecorded: true,
    run: async ({io, args}) => {
      const {DEFAULT_A2A_PORT, startA2a} = await import('@looprig/core/a2a');
      const server = await startA2a({
        cwd: io.cwd,
        port: whole(args, 'port', 0) ?? DEFAULT_A2A_PORT,
      });
      try {
        io.out(`${MARKS.pass} looprig A2A: ${server.url}`);
        io.out(
          `${MARKS.none} Each agent has an address, ${server.url}agents/<name>/, and a card there that says how to call it, e.g. ${server.cardUrl(EXAMPLE_AGENT)}`
        );
        io.out(
          `${MARKS.none} A call needs the token in this project’s .looprig/state/a2a.json, sent as \`Authorization: Bearer <token>\`. It is not printed here.`
        );
        io.out(
          `${MARKS.none} Reachable from this machine only. It passes text to an agent and returns the answer; it cannot approve or advance anything. ${server.ownsHub ? 'It started the hub as well, and stops it when it stops.' : 'It is using the hub that was already running.'}`
        );
        if (io.untilStopped === undefined) {
          io.out(
            `${MARKS.none} Nothing here can wait for it to be stopped, so it was closed again.`
          );
        } else {
          io.out(`${MARKS.none} Press Ctrl+C to stop it.`);
          await io.untilStopped();
        }
      } finally {
        await server.close();
      }
      return EXIT_OK;
    },
  },
};
