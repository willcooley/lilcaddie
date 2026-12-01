import {MARKS} from '@lilcaddie/shared';

import {EXIT_OK, whole, type Command} from '../command.js';

const EXAMPLE_AGENT = 'claude';

export const A2A_COMMANDS: Readonly<Record<string, Command>> = {
  a2a: {
    usage: 'lilcaddie a2a --caller <name>... [--port <n>]',
    summary:
      'Serve the project’s agents over the Agent2Agent protocol, on this machine: text sent to one is handed to it, and its answer comes back. --caller names an agent that may call and makes it a token; name each one separately, and none can read, list or cancel another’s tasks. There is no token that is everyone’s.',
    options: {port: {type: 'string'}, caller: {type: 'string', multiple: true}},
    needs: 'nothing',
    unrecorded: true,
    run: async ({io, args}) => {
      const {DEFAULT_A2A_PORT, startA2a} = await import('@lilcaddie/core/a2a');
      const callers = args.values['caller'];
      const server = await startA2a({
        cwd: io.cwd,
        port: whole(args, 'port', 0) ?? DEFAULT_A2A_PORT,
        callers: Array.isArray(callers) ? callers : [],
      });
      try {
        io.out(`${MARKS.pass} lilcaddie A2A: ${server.url}`);
        io.out(
          `${MARKS.none} Each agent has an address, ${server.url}agents/<name>/, and a card there that says how to call it, e.g. ${server.cardUrl(EXAMPLE_AGENT)}`
        );
        io.out(
          `${MARKS.none} ${[...server.callers.keys()].join(', ')}: each has a token of its own under "callers" in this project’s .lilcaddie/state/a2a.json, sent as \`Authorization: Bearer <token>\`, and sees only the tasks it sent. They are not printed here. Give a token to one agent only: two that share one are one caller.`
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
