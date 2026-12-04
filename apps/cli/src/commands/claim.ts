import {LIVE_STATUSES, openProject} from '@lilcaddie/core';
import {
  addClaim,
  installClaimStep,
  uninstallClaimStep,
} from '@lilcaddie/harness';

import {
  EXIT_OK,
  nonEmpty,
  requiresTrust,
  type CliIo,
  type Command,
} from '../command.js';
import {selfCommands} from '../self.js';

function claimLiveRun(io: CliIo, file: string): void {
  const session = openProject(io.cwd, {
    actor: 'cli:claim',
    requireTrust: requiresTrust(io),
  });
  try {
    const run = session.engine.currentRun();
    if (run !== null && LIVE_STATUSES.includes(run.status)) {
      addClaim(io.cwd, file, run.id);
    }
  } finally {
    session.close();
  }
}

export const CLAIM_COMMANDS: Readonly<Record<string, Command>> = {
  'claim on': {
    usage: 'lilcaddie claim on [--command <command>]',
    summary:
      'Human only. Make each commit made while a run is live name that run, with one line in its message (LilCaddie-Run: <run-id>), through git’s own prepare-commit-msg step. A step already there is kept and still runs first. --command names another way to run lilcaddie.',
    options: {command: {type: 'string'}},
    needs: 'nothing',
    humanOnly: true,
    run: ({io, args}) => {
      const installed = installClaimStep(
        io.cwd,
        nonEmpty(args, 'command') ?? selfCommands().cli
      );
      io.out(`Wrote git’s prepare-commit-msg step: ${installed.hook}`);
      io.out(
        'Each commit made here while a run is live now carries the line `LilCaddie-Run: <run-id>`. Other commits are left as written.'
      );
      if (installed.kept) {
        io.out(
          'The step that was there is kept beside it and still runs first.'
        );
      }
      io.out('Take it out with: lilcaddie claim off');
      return EXIT_OK;
    },
  },

  'claim off': {
    usage: 'lilcaddie claim off',
    summary:
      'Human only. Take out the step `claim on` wrote, and put back the prepare-commit-msg step the repository had before.',
    needs: 'nothing',
    humanOnly: true,
    run: ({io}) => {
      const removed = uninstallClaimStep(io.cwd);
      if (!removed.removed) {
        io.out('lilcaddie’s step is not there: nothing was changed.');
        return EXIT_OK;
      }
      io.out(
        removed.restored
          ? 'Took lilcaddie’s step out and put the repository’s own prepare-commit-msg step back.'
          : 'Took lilcaddie’s prepare-commit-msg step out.'
      );
      io.out('Commits already made keep the line they carry.');
      return EXIT_OK;
    },
  },

  'claim add': {
    usage: 'lilcaddie claim add <message-file>',
    summary:
      'What git’s step runs for each commit: adds the line naming the live run to the message in that file. Does nothing with no live run, and always exits 0, so a commit is never held up.',
    needs: 'nothing',
    unrecorded: true,
    run: ({io, args}) => {
      const file = args.positionals[0];
      if (file === undefined || file === '') return EXIT_OK;
      try {
        claimLiveRun(io, file);
      } catch {
        // A commit is never held up by its claim: no line is added.
      }
      return EXIT_OK;
    },
  },
};
