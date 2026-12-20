import {
  ALL_TOPICS,
  hubHealth,
  sendMessage,
  sessionAgentName,
  startHub,
  subscribeMessages,
  type AgentMessage,
} from '@lilcaddie/core';
import {LilCaddieError, MARKS, agentEnvMarker} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  nonEmpty,
  required,
  whoami,
  whole,
  type Command,
} from '../command.js';

const DEFAULT_SENDER = 'human';

function line(message: AgentMessage): string {
  const about = [
    message.contextId === undefined ? null : `context ${message.contextId}`,
    message.taskId === undefined ? null : `task ${message.taskId}`,
    message.replyTo === undefined ? null : `answers #${message.replyTo}`,
  ].filter(part => part !== null);
  return `#${message.seq} ${message.createdAt} ${message.from} → ${message.to}, through ${message.sentBy}${about.length === 0 ? '' : ` (${about.join(', ')})`}: ${message.body}`;
}

export const HUB_COMMANDS: Readonly<Record<string, Command>> = {
  hub: {
    usage: 'lilcaddie hub',
    summary:
      'Run the hub: agents’ messages are recorded in the ledger and handed at once to whoever is listening.',
    needs: 'nothing',
    unrecorded: true,
    run: async ({io}) => {
      const hub = await startHub({cwd: io.cwd});
      try {
        io.out(`${MARKS.pass} lilcaddie hub: ${hub.endpoint}`);
        io.out(
          `${MARKS.none} Reachable from this machine only, and only with the token in this project’s state directory. It carries messages; it cannot approve or advance anything.`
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
        await hub.close();
      }
      return EXIT_OK;
    },
  },

  'hub status': {
    usage: 'lilcaddie hub status',
    summary: 'Whether this project’s hub is running, and how many listen.',
    needs: 'nothing',
    run: async ({io}) => {
      const health = await hubHealth(io.cwd);
      if (health === null) {
        io.out(
          'No hub is running for this project. Messages are still recorded, and nobody is told of them. Start one with `lilcaddie hub`.'
        );
        return EXIT_NOT_YET;
      }
      io.out(
        `The hub is running (process ${health.pid}, since ${health.startedAt}) with ${health.subscribers} listening.`
      );
      return EXIT_OK;
    },
  },

  'hub send': {
    usage:
      'lilcaddie hub send <to> <text> [--from <name>] [--context <id>] [--task <id>] [--reply-to <n>]',
    summary:
      'Send a message to an agent: recorded, then handed at once to whoever listens as that name.',
    joinsWords: true,
    options: {
      from: {type: 'string'},
      context: {type: 'string'},
      task: {type: 'string'},
      'reply-to': {type: 'string'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const to = required(args, 0, 'the agent to send to');
      const body = args.positionals.slice(1).join(' ');
      if (body.trim() === '') required(args, 1, 'the text to send');
      const marker = agentEnvMarker();
      const own = marker === undefined ? null : sessionAgentName(marker);
      const asked = nonEmpty(args, 'from');
      if (own !== null && asked !== undefined && asked !== own) {
        throw new LilCaddieError(
          `Refusing to send as "${asked}" from inside an agent process (${marker ?? ''} is set).`,
          {
            code: 'E_HUMAN_ONLY',
            hint: `Leave --from out: the message is sent as "${own}", the name your session goes by. Only a person chooses another.`,
          }
        );
      }
      const sent = await sendMessage(
        io.cwd,
        {
          from: own ?? asked ?? DEFAULT_SENDER,
          to,
          body,
          contextId: nonEmpty(args, 'context'),
          taskId: nonEmpty(args, 'task'),
          replyTo: whole(args, 'reply-to'),
        },
        own === null ? `cli:${whoami()}` : `cli:agent:${own}`
      );
      io.out(
        sent.delivered === null
          ? `Recorded #${sent.message.seq} for ${to}. No hub is running, so nobody listening was told as it was sent; a session of that name is handed it by its next hook. Start a hub with \`lilcaddie hub\`.`
          : `Sent #${sent.message.seq} to ${to}; ${sent.delivered} listening received it.`
      );
      return EXIT_OK;
    },
  },

  'hub listen': {
    usage: 'lilcaddie hub listen [--to <name>] [--after <n>]',
    summary:
      'Print messages as they are sent: all of them, or those for one agent. --after also prints what was sent since that message.',
    options: {to: {type: 'string'}, after: {type: 'string'}},
    needs: 'nothing',
    unrecorded: true,
    run: async ({io, args}) => {
      const subscription = await subscribeMessages(io.cwd, {
        to: nonEmpty(args, 'to') ?? ALL_TOPICS,
        after: whole(args, 'after', 0),
        onMessage: message => {
          io.out(line(message));
        },
      });
      try {
        if (io.untilStopped === undefined) {
          io.out(
            `${MARKS.none} Nothing here can wait for it to be stopped, so it stopped listening.`
          );
        } else {
          await Promise.race([io.untilStopped(), subscription.closed]);
        }
      } finally {
        subscription.close();
      }
      return EXIT_OK;
    },
  },
};
