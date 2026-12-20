import {
  DEFAULT_SENT_LIMIT,
  MAX_SENT_LIMIT,
  sentLimit,
  type Engine,
  type SentRecord,
} from '@lilcaddie/core';
import {shownBytes} from '@lilcaddie/harness';
import {
  LilCaddieError,
  PROJECT_DIR,
  agentEnvMarker,
  parseId,
  type RunId,
} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  required,
  whole,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';

const TRUST_NEXT = `Run \`lilcaddie trust\` next: the setting under ${PROJECT_DIR}/ is part of what you agree to here, and nothing is sent until you have agreed to it as it is now. Commit it, so that everyone who works in this repository has it.`;

/** Sending what waits is also how a run's end is sent, which an agent may cause, so the engine asks for no person there. */
function refuseAgents(): void {
  const marker = agentEnvMarker();
  if (marker === undefined) return;
  throw new LilCaddieError(
    `Refusing to send a record from inside an agent process (${marker} is set).`,
    {
      code: 'E_HUMAN_ONLY',
      hint: 'A person decides when a record is sent by hand, in their own terminal. Say what should be sent and end your turn.',
    }
  );
}

function runIdOf(args: Parsed): RunId {
  return parseId('run', required(args, 0, 'the run id'));
}

function printRecord(io: CliIo, record: SentRecord): void {
  const attempts = `${record.attempts} ${record.attempts === 1 ? 'attempt' : 'attempts'}`;
  io.out(
    [
      record.run,
      record.level,
      record.state,
      record.at,
      shownBytes(record.bytes),
      attempts,
    ].join('  ')
  );
  if (record.answer !== null) io.out(`    “${record.answer}”`);
}

async function send(io: CliIo, args: Parsed, engine: Engine): Promise<number> {
  refuseAgents();
  const sending =
    args.positionals.length === 0
      ? await engine.sendWaiting()
      : await engine.sendRecord(runIdOf(args));
  for (const record of sending.tried) printRecord(io, record);
  for (const problem of sending.problems) io.out(problem);
  if (sending.tried.length === 0 && sending.problems.length === 0) {
    io.out('No record waits to be sent.');
  }
  return sending.problems.length === 0 ? EXIT_OK : EXIT_NOT_YET;
}

export const CLUBHOUSE_COMMANDS: Readonly<Record<string, Command>> = {
  'clubhouse link': {
    usage: 'lilcaddie clubhouse link <address> [--] <code>',
    summary:
      'Human only. Link this checkout to your organisation’s Clubhouse server, with the code its administrator made: one works once, within 15 minutes. Put `--` before a code that begins with "-".',
    needs: 'project',
    humanOnly: true,
    // The activity log keeps a command's words, and the code is a secret until it is used.
    unrecorded: true,
    run: async ({io, args, engine}) => {
      const server = required(args, 0, 'the server’s address');
      const code = required(args, 1, 'the link code');
      const linked = await engine.linkCheckout({server, code});
      io.out(
        `Linked this checkout. The server lists it as “${linked.checkout}”, under the repository “${linked.repository}”.`
      );
      io.out(TRUST_NEXT);
      return EXIT_OK;
    },
  },

  'clubhouse level': {
    usage: 'lilcaddie clubhouse level <off|results|full>',
    summary:
      'Human only. Choose how much of a run’s record may leave this machine, for everyone who works in this repository: nothing (off), how its checks came out without what anyone wrote (results), or all of it (full).',
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) => {
      const level = required(args, 0, 'the level');
      engine.setForwardLevel(level);
      io.out(`The level of this repository is now "${level}".`);
      io.out(TRUST_NEXT);
      return EXIT_OK;
    },
  },

  'clubhouse preview': {
    usage: 'lilcaddie clubhouse preview <run-id>',
    summary:
      'Print the record of a run exactly as it would be sent at the level chosen, sending nothing.',
    needs: 'project',
    run: ({io, args, engine}) => {
      io.out(engine.recordPreview(runIdOf(args)));
      return EXIT_OK;
    },
  },

  'clubhouse send': {
    usage: 'lilcaddie clubhouse send [<run-id>]',
    summary:
      'Human only. Send the record of a run as it stands, going or ended, and every record that waits. Without a run id, only those that wait. Exits 2 where one was refused or still waits.',
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) => send(io, args, engine),
  },

  'clubhouse sent': {
    usage: 'lilcaddie clubhouse sent [--limit <n>]',
    summary: `List the records of this checkout that were sent, were refused or wait, newest first: run, level, state, time, size, attempts and the server’s answer. The last ${DEFAULT_SENT_LIMIT}, or as many as --limit says, up to ${MAX_SENT_LIMIT}.`,
    options: {limit: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const limit = whole(args, 'limit') ?? DEFAULT_SENT_LIMIT;
      const records = engine.sentRecords(limit);
      if (records.length === 0) {
        io.out('No record was sent from this checkout, and none waits.');
      }
      for (const record of records) printRecord(io, record);
      const listed = sentLimit(limit);
      if (records.length === listed) {
        io.out(
          listed === MAX_SENT_LIMIT
            ? `There may be older ones: no more than ${MAX_SENT_LIMIT} are listed.`
            : 'There may be older ones: --limit <n> lists more.'
        );
      }
      return EXIT_OK;
    },
  },
};
