import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  MAX_BUNDLE_BYTES,
  MAX_CASE_BYTES,
  PROJECT_DIR,
  findProjectRoot,
  parseBundle,
  parseCase,
  replayCase,
  trustProblem,
  type BundleVerdict,
  type FrozenCase,
  type RunBundle,
} from '@lilcaddie/core';
import {LilCaddieError, isIdOf, parseId} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  nonEmpty,
  required,
  requiresTrust,
  whole,
  type CliIo,
  type Command,
} from '../command.js';
import {printJson, wantsJson} from '../json.js';

const BUNDLES_DIR = 'bundles';
const CASES_DIR = 'cases';

export function readBundleFile(io: CliIo, named: string): RunBundle {
  const file = path.resolve(io.cwd, named);
  let size: number;
  try {
    size = fs.statSync(file).size;
  } catch (error) {
    throw new LilCaddieError(`There is no bundle at ${file}.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Name the file `lilcaddie bundle export <run-id>` wrote.',
      cause: error,
    });
  }
  if (size > MAX_BUNDLE_BYTES) {
    throw new LilCaddieError(`${file} is too large to be a bundle.`, {
      code: 'E_INVALID_INPUT',
      hint: 'A bundle holds one run. Export it again: `lilcaddie bundle export <run-id>`.',
    });
  }
  return parseBundle(fs.readFileSync(file, 'utf8'));
}

export function readCaseFile(io: CliIo, named: string): FrozenCase {
  const file = isIdOf('run', named)
    ? path.join(
        findProjectRoot(io.cwd),
        PROJECT_DIR,
        CASES_DIR,
        `${named}.json`
      )
    : path.resolve(io.cwd, named);
  let size: number;
  try {
    size = fs.statSync(file).size;
  } catch (error) {
    throw new LilCaddieError(`There is no case at ${file}.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Name the file `lilcaddie case freeze <run-id>` wrote, or that run id.',
      cause: error,
    });
  }
  if (size > MAX_CASE_BYTES) {
    throw new LilCaddieError(`${file} is too large to be a case.`, {
      code: 'E_INVALID_INPUT',
      hint: 'A case holds counts for one run. Freeze it again: `lilcaddie case freeze <run-id>`.',
    });
  }
  return parseCase(fs.readFileSync(file, 'utf8'));
}

function verdictJson(
  bundle: RunBundle,
  verdict: BundleVerdict
): Readonly<Record<string, unknown>> {
  return {
    ok: verdict.ok,
    run: bundle.run.id,
    loop: bundle.run.loop,
    status: bundle.run.status,
    completed: verdict.completed,
    events: verdict.events,
    signed: verdict.signed,
    unsigned: verdict.unsigned,
    digest: verdict.digest,
    head: bundle.head,
    problems: verdict.problems,
  };
}

function printVerdict(
  io: CliIo,
  bundle: RunBundle,
  verdict: BundleVerdict
): void {
  if (!verdict.ok) {
    io.out(`✗ The bundle of run ${bundle.run.id} does not hold:`);
    for (const problem of verdict.problems) io.out(`    ${problem}`);
    return;
  }
  io.out(
    `✓ Run ${bundle.run.id} (${bundle.run.loop}, ${bundle.run.status}): ${verdict.events} events, each as it was hashed.`
  );
  io.out(
    verdict.signed > 0
      ? `✓ ${verdict.signed} action(s) of a person, signed with a key this project enrolls.`
      : verdict.unsigned > 0
        ? `· ${verdict.unsigned} action(s) of a person, none signed with a key this project enrolls. The bundle is its maker’s own account.`
        : '· No person acted in this run, so nothing in it is signed. The bundle is its maker’s own account.'
  );
  io.out(`  digest: ${verdict.digest}`);
}

export const BUNDLE_COMMANDS: Readonly<Record<string, Command>> = {
  'bundle export': {
    usage: 'lilcaddie bundle export <run-id> [--out <file>]',
    summary:
      'Write one run’s record to a file that can be checked and taken in elsewhere. Tool calls and prompts are left out.',
    options: {out: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const runId = parseId('run', required(args, 0, 'the run id'));
      const bundle = engine.exportBundle(runId);
      const root = findProjectRoot(io.cwd);
      const file = path.resolve(
        io.cwd,
        nonEmpty(args, 'out') ??
          path.join(root, PROJECT_DIR, BUNDLES_DIR, `${runId}.json`)
      );
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(file, `${JSON.stringify(bundle, null, 2)}\n`);
      io.out(
        `Wrote ${bundle.events.length} events of run ${runId} (${bundle.run.status}) to ${file}`
      );
      io.out(
        'Check it anywhere with: lilcaddie bundle verify <file>. Do not edit it: an edited event no longer matches its hash.'
      );
      return EXIT_OK;
    },
  },

  'bundle verify': {
    usage: 'lilcaddie bundle verify <file>',
    summary:
      'Check a run bundle: every event as it was hashed, and a person’s actions signed by a key this project enrolls. Changes nothing.',
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const bundle = readBundleFile(io, required(args, 0, 'the bundle file'));
      const verdict = engine.verifyBundle(bundle);
      if (wantsJson(args)) {
        printJson(io, 'bundle', verdictJson(bundle, verdict));
      } else {
        printVerdict(io, bundle, verdict);
      }
      return verdict.ok ? EXIT_OK : EXIT_NOT_YET;
    },
  },

  'bundle import': {
    usage: 'lilcaddie bundle import <file>',
    summary:
      'Take a run done elsewhere into this record, as one event naming the run and the bundle’s digest. Refused unless the bundle holds.',
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const bundle = readBundleFile(io, required(args, 0, 'the bundle file'));
      const verdict = engine.importBundle(bundle);
      if (wantsJson(args)) {
        printJson(io, 'bundle', verdictJson(bundle, verdict));
        return EXIT_OK;
      }
      printVerdict(io, bundle, verdict);
      io.out('Recorded here as run.imported.');
      return EXIT_OK;
    },
  },

  'case freeze': {
    usage: 'lilcaddie case freeze <run-id>',
    summary:
      'Keep a completed run as a case: its goal, its loop as it was, and how each phase’s gates came out. For measuring a later change to a loop or a skill against.',
    needs: 'project',
    run: ({io, args, engine}) => {
      const runId = parseId('run', required(args, 0, 'the run id'));
      const frozen = engine.freezeCase(runId);
      const file = path.join(
        findProjectRoot(io.cwd),
        PROJECT_DIR,
        CASES_DIR,
        `${runId}.json`
      );
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(file, `${JSON.stringify(frozen, null, 2)}\n`);
      io.out(
        `Froze run ${runId} (${frozen.loop}, ${frozen.phases.length} phase(s), ${frozen.attempts} gate evaluation(s)) as ${PROJECT_DIR}/${CASES_DIR}/${runId}.json`
      );
      io.out(
        frozen.commit === null
          ? 'No commit was recorded for where it started, so it cannot be replayed from the same tree.'
          : `It started from commit ${frozen.commit}. Do its work again with: lilcaddie case replay ${runId} -- <the command that starts your agent>`
      );
      return EXIT_OK;
    },
  },

  'case replay': {
    usage:
      'lilcaddie case replay <case-file|run-id> [--rounds <n>] [--timeout-ms <n>] [--any-tree] -- <command>',
    summary:
      'Human only. Do the work of a frozen case again with a command you name, and set how its gates went beside the first time. Changes the checkout it runs in; records nothing in this project.',
    options: {
      rounds: {type: 'string'},
      'timeout-ms': {type: 'string'},
      'any-tree': {type: 'boolean'},
    },
    needs: 'nothing',
    humanOnly: true,
    json: true,
    run: async ({io, args}) => {
      const named = required(args, 0, 'the case: a file, or the run it froze');
      const command = args.positionals.slice(1).join(' ');
      if (command === '') {
        throw new UsageError(
          'Missing the command that does the work, after `--`: what starts your agent, e.g. -- claude -p "Read lilcaddie status and do what it says."'
        );
      }
      if (requiresTrust(io)) {
        const problem = trustProblem(findProjectRoot(io.cwd));
        if (problem !== null) {
          throw new LilCaddieError(`Nothing was run. ${problem}`, {
            code: 'E_UNTRUSTED',
            hint: 'A person reads what its loops and gates would run, then runs `lilcaddie trust` in their own terminal.',
          });
        }
      }
      const replay = await replayCase(io.cwd, readCaseFile(io, named), {
        command,
        rounds: whole(args, 'rounds'),
        timeoutMs: whole(args, 'timeout-ms'),
        anyTree: args.values['any-tree'] === true,
      });
      const completed = replay.status === 'completed';
      if (wantsJson(args)) {
        printJson(io, 'replay', {
          case: replay.case,
          loop: replay.loop,
          status: replay.status,
          completed,
          rounds: replay.rounds,
          sameDefinition: replay.sameDefinition,
          sameTree: replay.sameTree,
          attempts: replay.attempts,
          gates: replay.gates,
        });
        return completed ? EXIT_OK : EXIT_NOT_YET;
      }
      io.out(
        `Replayed run ${replay.case} (${replay.loop}) in ${replay.rounds} round(s) of the command. The replay ${completed ? 'completed' : `is ${replay.status}: it did not complete`}.`
      );
      io.out(
        `Gate evaluations: ${replay.attempts.before} the first time, ${replay.attempts.now} this time.`
      );
      const times = (failures: number | null, absent: string): string =>
        failures === null ? absent : `failed ${failures}`;
      for (const gate of replay.gates) {
        io.out(
          `  ${gate.phase} / ${gate.gate}: ${times(gate.before, 'not there')} the first time, ${times(gate.now, 'not reached')} this time`
        );
      }
      io.out(
        replay.sameDefinition
          ? 'The loop is defined as it was when the case was frozen: what differs is whatever else you changed, and chance.'
          : 'The loop is not defined as it was when the case was frozen, so this is that case under the loop as it is now.'
      );
      if (!replay.sameTree) {
        io.out(
          'It did not begin from the commit the case began at, so the two started from different trees.'
        );
      }
      io.out(
        'One replay is one sample: an agent does not do the same work the same way twice. Replay several times before reading anything into a difference.'
      );
      return completed ? EXIT_OK : EXIT_NOT_YET;
    },
  },
};
