import {
  DEFAULT_CLAIM_MINUTES,
  MAX_CLAIM_MINUTES,
  describePrepared,
  type Prepared,
  fromIssue,
  startWorkCheckout,
  type WorkItem,
} from '@lilcaddie/core';
import {oneLine, parseId} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  nonEmpty,
  required,
  text,
  whoami,
  whole,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';
import {readBundleFile} from './bundle.js';

function workJson(item: WorkItem): Readonly<Record<string, unknown>> {
  return {
    id: item.id,
    status: item.status,
    ready: item.ready,
    loop: item.loop,
    dependsOn: item.dependsOn,
    blockedBy: item.blockedBy,
    addedBy: item.addedBy,
    source: item.source,
    external: item.external,
    claimedBy: item.claimedBy,
    claimExpires: item.claimExpires,
    runId: item.runId,
    createdAt: item.createdAt,
    goal: agentText(item.goal),
    note: item.note === null ? null : agentText(item.note),
  };
}

function workLine(item: WorkItem): string {
  const standing =
    item.status === 'claimed'
      ? `claimed by ${oneLine(item.claimedBy ?? '')} until ${item.claimExpires ?? ''}`
      : item.status === 'open'
        ? item.ready
          ? 'ready'
          : `waits on ${item.blockedBy.join(', ')}`
        : item.status === 'proposed'
          ? `proposed${item.external === null ? ' by an agent' : ''}; waits for a person to accept it`
          : item.status;
  const loop = item.loop === null ? '' : ` · ${item.loop}`;
  return `[${item.id}] ${standing}${loop}${fromIssue(item)} — ${oneLine(item.goal)}`;
}

function report(
  io: CliIo,
  args: Parsed,
  item: WorkItem,
  sentence: string
): number {
  if (wantsJson(args)) {
    printJson(io, 'work', {work: [workJson(item)]});
    return EXIT_OK;
  }
  io.out(sentence);
  io.out(workLine(item));
  return EXIT_OK;
}

const workId = (args: Parsed) =>
  parseId('work', required(args, 0, 'the work id'));

export const WORK_COMMANDS: Readonly<Record<string, Command>> = {
  'work add': {
    usage: 'lilcaddie work add <goal> [--loop <loop>] [--after <work-id>]...',
    summary:
      'File a piece of work in the queue. --after: it waits until that work is done. Filed by an agent, it is a proposal a person accepts.',
    options: {
      loop: {type: 'string'},
      after: {type: 'string', multiple: true},
    },
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const after = args.values['after'];
      const item = engine.addWork({
        goal: required(args, 0, 'the goal'),
        loop: nonEmpty(args, 'loop'),
        dependsOn: Array.isArray(after) ? after : undefined,
      });
      return report(
        io,
        args,
        item,
        item.status === 'proposed'
          ? `Proposed ${item.id}. Nobody can take it until a person runs: lilcaddie work accept ${item.id}`
          : `Filed ${item.id}.`
      );
    },
  },

  'work list': {
    usage: 'lilcaddie work list [--ready] [--all] [--limit <n>]',
    summary:
      'The queue, oldest first. --ready: only what may be claimed now. --all: closed work too.',
    options: {
      ready: {type: 'boolean'},
      all: {type: 'boolean'},
      limit: {type: 'string'},
    },
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const items = engine.listWork({
        show:
          args.values['all'] === true
            ? 'all'
            : args.values['ready'] === true
              ? 'ready'
              : 'live',
        limit: whole(args, 'limit'),
      });
      if (wantsJson(args)) {
        printJson(io, 'work', {work: items.map(workJson)});
        return EXIT_OK;
      }
      if (items.length === 0) {
        io.out(
          args.values['ready'] === true
            ? 'Nothing is ready to take.'
            : 'The queue is empty.'
        );
      }
      for (const item of items) io.out(workLine(item));
      return EXIT_OK;
    },
  },

  'work accept': {
    usage: 'lilcaddie work accept <work-id>...',
    summary:
      'Human only. Accept proposed work, so that it may be taken; several ids accept several at once. Read each goal first: it is what the next session is told to do.',
    needs: 'project',
    humanOnly: true,
    json: true,
    run: ({io, args, engine}) => {
      workId(args);
      const ids = args.positionals.map(id => parseId('work', id));
      const accepted = ids.map(id => engine.acceptWork(id));
      if (wantsJson(args)) {
        printJson(io, 'work', {work: accepted.map(workJson)});
        return EXIT_OK;
      }
      io.out(
        accepted.length === 1 ? 'Accepted.' : `Accepted ${accepted.length}.`
      );
      for (const item of accepted) io.out(workLine(item));
      return EXIT_OK;
    },
  },

  'work claim': {
    usage: 'lilcaddie work claim <work-id> [--by <name>] [--minutes <n>]',
    summary: `Take a piece of ready work, for ${DEFAULT_CLAIM_MINUTES} minutes unless you say (at most ${MAX_CLAIM_MINUTES}). Claim again to keep it longer.`,
    options: {by: {type: 'string'}, minutes: {type: 'string'}},
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const item = engine.claimWork(
        workId(args),
        nonEmpty(args, 'by') ?? whoami(),
        whole(args, 'minutes')
      );
      if (wantsJson(args)) return report(io, args, item, '');
      io.out(`Claimed until ${item.claimExpires ?? ''}.`);
      io.out(workLine(item));
      io.out(
        `Do it in a checkout of its own, so other work can go on beside it: git worktree add ../${item.id} -b work/${item.id}`
      );
      io.out(
        `There: lilcaddie start ${item.loop ?? '<loop>'} --goal "<its goal>". When that run has completed here: lilcaddie work done ${item.id} --run <run-id>; done elsewhere, a person runs: lilcaddie work done ${item.id}`
      );
      return EXIT_OK;
    },
  },

  'work start': {
    usage: 'lilcaddie work start <work-id> [--minutes <n>]',
    summary:
      'Human only. Take a piece of ready work and make the checkout to do it in: a git worktree beside this repository, on a new branch work/<work-id>.',
    options: {minutes: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    json: true,
    run: async ({io, args}) => {
      const started = await startWorkCheckout(io.cwd, workId(args), {
        minutes: whole(args, 'minutes'),
        actor: `cli:${whoami()}`,
      });
      if (wantsJson(args)) {
        printJson(io, 'work', {
          work: [workJson(started.item)],
          worktree: started.path,
          branch: started.branch,
          prepared: preparedJson(started.prepared),
        });
        return started.prepared?.ready === false ? EXIT_NOT_YET : EXIT_OK;
      }
      io.out(`Made ${started.path} on branch ${started.branch}.`);
      io.out(workLine(started.item));
      if (started.prepared !== null) {
        for (const line of describePrepared(started.prepared, true)) {
          io.out(line);
        }
        if (!started.prepared.ready) {
          io.out(
            `The checkout and the claim are kept for you to look into. When it is put right there, start the run: lilcaddie start ${started.item.loop ?? '<loop>'} --goal "<its goal>"`
          );
          return EXIT_NOT_YET;
        }
      }
      io.out(
        `There: lilcaddie start ${started.item.loop ?? '<loop>'} --goal "<its goal>". Its loops and gates are the ones you agreed to here, so it does not ask for \`lilcaddie trust\` again.`
      );
      io.out(
        `When the run there has completed: lilcaddie bundle export <run-id> there, then here: lilcaddie work done ${started.item.id} --bundle <file>`
      );
      return EXIT_OK;
    },
  },

  'work release': {
    usage: 'lilcaddie work release <work-id> [--note <text>]',
    summary: 'Give claimed work back to the queue.',
    options: {note: {type: 'string'}},
    needs: 'project',
    json: true,
    run: ({io, args, engine}) =>
      report(
        io,
        args,
        engine.releaseWork(workId(args), text(args, 'note')),
        'Released.'
      ),
  },

  'work done': {
    usage:
      'lilcaddie work done <work-id> [--run <run-id> | --bundle <file>] [--note <text>]',
    summary:
      'Mark work done. --run: a run of this record that completed. --bundle: a run done elsewhere, shown as a bundle that holds. Without either, only a person may.',
    options: {
      run: {type: 'string'},
      bundle: {type: 'string'},
      note: {type: 'string'},
    },
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const run = text(args, 'run');
      const bundle = nonEmpty(args, 'bundle');
      if (bundle !== undefined) {
        if (run !== undefined) {
          throw new UsageError('Give --run or --bundle, not both.');
        }
        return report(
          io,
          args,
          engine.finishWorkOnBundle(
            workId(args),
            readBundleFile(io, bundle),
            text(args, 'note')
          ),
          'Done, on the bundle.'
        );
      }
      if (run === undefined && io.attended !== true) {
        throw new UsageError(
          'Name the run that did it with --run <run-id>, or a bundle of it with --bundle <file>. Without one, marking work done is for a person at a terminal.'
        );
      }
      return report(
        io,
        args,
        engine.finishWork(workId(args), {
          ...(run === undefined ? {} : {runId: parseId('run', run)}),
          ...(text(args, 'note') === undefined
            ? {}
            : {note: text(args, 'note')}),
        }),
        'Done.'
      );
    },
  },

  'work drop': {
    usage: 'lilcaddie work drop <work-id> [--note <text>]',
    summary: 'Human only. Take work off the queue: it will not be done.',
    options: {note: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    json: true,
    run: ({io, args, engine}) =>
      report(
        io,
        args,
        engine.dropWork(workId(args), text(args, 'note')),
        'Dropped.'
      ),
  },
};

/** What preparing the checkout did, for JSON: never the command's output. */
function preparedJson(
  prepared: Prepared | null
): Readonly<Record<string, unknown>> | null {
  if (prepared === null) return null;
  const {lastLines: _output, ...recorded} = prepared;
  return recorded;
}
