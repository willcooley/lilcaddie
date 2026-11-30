import {
  MAX_RESERVATION_MINUTES,
  RESERVATION_MINUTES,
  type FileReservation,
} from '@looprig/core';
import {oneLine} from '@looprig/shared';

import {
  EXIT_OK,
  UsageError,
  nonEmpty,
  text,
  whole,
  type Command,
} from '../command.js';

function reservationLine(held: FileReservation): string {
  return `${oneLine(held.glob)}  ${oneLine(held.agent)}, until ${held.expires}${held.note === null ? '' : `  (${oneLine(held.note)})`}`;
}

export const FILES_COMMANDS: Readonly<Record<string, Command>> = {
  files: {
    usage: 'looprig files',
    summary:
      'List the files agents have reserved in this checkout: another agent’s write to them is refused until the reservation runs out or is released.',
    needs: 'project',
    run: ({io, engine}) => {
      const held = engine.fileReservations();
      if (held.length === 0) {
        io.out(
          'No files are reserved. An agent reserves the files it is about to change with the files_reserve tool; you can with `looprig files reserve <glob>...`.'
        );
        return EXIT_OK;
      }
      for (const reservation of held) io.out(reservationLine(reservation));
      io.out(
        'Where two cover one file, the one listed first has it. End one with `looprig files release`.'
      );
      return EXIT_OK;
    },
  },

  'files reserve': {
    usage: 'looprig files reserve <glob>... [--minutes <n>] [--note <text>]',
    summary: `Reserve files, so that another agent’s write to them is refused, for ${RESERVATION_MINUTES} minutes unless you say (at most ${MAX_RESERVATION_MINUTES}). Reserve again to keep them longer.`,
    options: {minutes: {type: 'string'}, note: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      if (args.positionals.length === 0) {
        throw new UsageError(
          'Say which files: looprig files reserve "src/billing/**"'
        );
      }
      const held = engine.reserveFiles({
        globs: args.positionals,
        minutes: whole(args, 'minutes'),
        note: text(args, 'note'),
      });
      io.out(held.length === 1 ? 'Reserved.' : `Reserved ${held.length}.`);
      for (const reservation of held) io.out(reservationLine(reservation));
      return EXIT_OK;
    },
  },

  'files release': {
    usage: 'looprig files release [<glob>...] [--of <agent>] [--note <text>]',
    summary:
      'End reservations: the globs named, or all of them. An agent ends only its own; a person ends anyone’s, and --of names whose.',
    options: {of: {type: 'string'}, note: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const ended = engine.releaseFiles({
        globs: args.positionals.length === 0 ? undefined : args.positionals,
        of: nonEmpty(args, 'of'),
        note: text(args, 'note'),
      });
      if (ended.length === 0) {
        io.out('Nothing was reserved that this would end.');
        return EXIT_OK;
      }
      io.out(ended.length === 1 ? 'Released.' : `Released ${ended.length}.`);
      for (const reservation of ended) io.out(reservationLine(reservation));
      return EXIT_OK;
    },
  },
};
