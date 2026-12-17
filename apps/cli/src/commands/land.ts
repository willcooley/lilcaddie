import {
  MAX_WORK_LISTED,
  finishedWorkBranches,
  landBranches,
  type LandedCandidate,
  type Landing,
} from '@lilcaddie/core';

import {
  EXIT_ERROR,
  EXIT_OK,
  UsageError,
  nonEmpty,
  type Command,
} from '../command.js';
import {printJson, wantsJson} from '../json.js';

const MS_PER_SECOND = 1000;

const LEFT_OUT: Readonly<Record<LandedCandidate['outcome'], string>> = {
  landed: 'landed',
  conflicts: 'conflicts with the base or a branch before it',
  'fails-gates': 'fails the gates',
  'not-judged': 'not judged',
};

const MARKS: Readonly<Record<LandedCandidate['outcome'], string>> = {
  landed: '✓',
  conflicts: '✗',
  'fails-gates': '✗',
  'not-judged': '·',
};

function candidateLine(candidate: LandedCandidate): string {
  const mark = MARKS[candidate.outcome];
  const gates =
    candidate.failed.length === 0 ? '' : ` (${candidate.failed.join(', ')})`;
  return `  ${mark} ${candidate.name}: ${LEFT_OUT[candidate.outcome]}${gates}`;
}

function noBranchReason(landing: Landing): string {
  if (landing.outcome === 'prepare-failed') {
    return 'the preparing command (--prepare, or else the preparation in .lilcaddie/config.json) failed in the place the landing works in';
  }
  if (landing.outcome === 'base-fails') {
    return `"${landing.base}" itself does not pass (${landing.failed.join(', ')}). If its gates need installed dependencies, name the command that installs them with --prepare`;
  }
  return 'no candidate can be landed';
}

export function landingLines(landing: Landing): string[] {
  const landed = landing.candidates
    .filter(candidate => candidate.outcome === 'landed')
    .map(candidate => candidate.name);
  return [
    landing.branch === null
      ? `No landing branch was made: ${noBranchReason(landing)}.`
      : `${landing.outcome === 'landed' ? 'landed' : 'landed in part'}: ${landing.branch} holds ${landed.join(', ')}, and passes the gates.`,
    ...landing.candidates.map(candidateLine),
    `judged ${landing.judged} ${landing.judged === 1 ? 'combination' : 'combinations'} (at most ${landing.limit}) in ${Math.round(landing.ms / MS_PER_SECOND)}s. "${landing.base}" and every branch named are where they were.`,
    ...(landing.leftover === undefined
      ? []
      : [
          `The place the landing worked in could not be removed: delete ${landing.leftover}, then run \`git worktree prune\`.`,
        ]),
    ...(landing.branch === null
      ? []
      : [
          `To take it, on ${landing.base}: git merge --ff-only ${landing.branch}`,
        ]),
  ];
}

export const LAND_COMMANDS: Readonly<Record<string, Command>> = {
  land: {
    usage:
      'lilcaddie land (<branch>... | --from-queue) --onto <base> --loop <loop> [--prepare <command>] [--json]',
    summary:
      'Human only. Combine finished branches on a base in a scratch worktree, judge the combination with the gates of a loop, find which branch breaks it, and leave a branch landing/<time> of the ones that pass together. Moves no branch: you merge the landing branch yourself.',
    options: {
      onto: {type: 'string'},
      loop: {type: 'string'},
      prepare: {type: 'string'},
      'from-queue': {type: 'boolean'},
    },
    needs: 'project',
    humanOnly: true,
    json: true,
    run: async ({io, args, engine}) => {
      const base = nonEmpty(args, 'onto');
      const loop = nonEmpty(args, 'loop');
      const fromQueue = args.values['from-queue'] === true;
      if (base === undefined || loop === undefined) {
        throw new UsageError(
          'Say what to land on and which loop judges it: --onto <base> --loop <loop>, e.g. --onto main.'
        );
      }
      if (fromQueue === args.positionals.length > 0) {
        throw new UsageError(
          'Name the branches to land, or pass --from-queue for the finished work in the queue: one or the other.'
        );
      }
      const candidates = fromQueue
        ? finishedWorkBranches(
            io.cwd,
            engine.listWork({show: 'all', limit: MAX_WORK_LISTED})
          )
        : args.positionals;
      if (candidates.length === 0) {
        io.out(
          'No finished work has a branch to land: work marked done comes back as sandbox/<work id> from `lilcaddie run --from-queue`, or is done on work/<work id>.'
        );
        return EXIT_OK;
      }
      const json = wantsJson(args);
      const landing = await landBranches(io.cwd, {
        base,
        loop,
        candidates,
        prepare: nonEmpty(args, 'prepare'),
        onJudged: json
          ? undefined
          : ({count, candidates: combined, pass}) => {
              io.err(
                `judged ${count}: ${combined.length === 0 ? `${base} alone` : combined.join(' + ')}: ${pass ? 'passes' : 'does not pass'}`
              );
            },
      });
      if (json) printJson(io, 'landing', {...landing});
      else for (const line of landingLines(landing)) io.out(line);
      return landing.outcome === 'landed' ? EXIT_OK : EXIT_ERROR;
    },
  },
};
