/** The human-only commands. The engine refuses them inside an agent process. */
import {isIdOf, parseId} from '@looprig/shared';
import {EXIT_OK, required, text, type Command, whoami} from '../command.js';

export const APPROVAL_COMMANDS: Readonly<Record<string, Command>> = {
  approve: {
    usage:
      'looprig approve [<run-id>|<decision-id>] [--note <text>] [--by <name>]',
    summary:
      'Human only. Approve a decision, or a run (and its pending decisions).',
    options: {note: {type: 'string'}, by: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const action = {
        note: text(args, 'note'),
        by: text(args, 'by') ?? whoami(),
      };
      const target = args.positionals[0];
      if (target !== undefined && isIdOf('decision', target)) {
        engine.approveDecision(parseId('decision', target), action);
        io.out(`Approved decision ${target}.`);
        return EXIT_OK;
      }
      const run = engine.approveRun(
        target === undefined ? undefined : parseId('run', target),
        action
      );
      io.out(`Approved run ${run.id}; it is ${run.status}.`);
      return EXIT_OK;
    },
  },

  reject: {
    usage: 'looprig reject <decision-id> [--note <text>] [--by <name>]',
    summary: 'Human only. Reject a pending decision.',
    options: {note: {type: 'string'}, by: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const id = parseId('decision', required(args, 0, 'the decision id'));
      engine.rejectDecision(id, {
        note: text(args, 'note'),
        by: text(args, 'by') ?? whoami(),
      });
      io.out(`Rejected decision ${id}.`);
      return EXIT_OK;
    },
  },
};
