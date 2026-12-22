import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  BROKEN_AFTER_PHASES,
  PROJECT_DIR,
  PROMOTE_AFTER_PHASES,
  PROMOTE_AFTER_RUNS,
  TUNE_AREA,
  TUNE_CANDIDATE_DIR,
  TUNE_RESULTS_FILE,
  applyCandidate,
  findProjectRoot,
  measureCase,
  parseTuneResults,
  readCandidate,
  readDefinitions,
  trustProblem,
  type Outcomes,
  type TuneReport,
} from '@lilcaddie/core';
import {syncHarnesses} from '@lilcaddie/harness';
import {
  LilCaddieError,
  NAME_PATTERN,
  firstLine,
  oneLine,
} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  commandLine,
  nonEmpty,
  required,
  requiresTrust,
  whole,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';
import {readCaseFile} from './bundle.js';

const HASH_CHARS = 12;
const MEMORY_CHARS = 100;
const FAILURE_CHARS = 200;
const MAX_COMMAND_FILE_BYTES = 16_384;

function counts(outcomes: Outcomes): string {
  return `shown ${outcomes.shown} · passed ${outcomes.passed} · first try ${outcomes.firstTry} · failed evaluations ${outcomes.failedEvaluations}`;
}

function sayWhatWaits(io: CliIo, report: TuneReport): void {
  if (report.proposed.length > 0) {
    io.out('Lessons drafted from gate results, waiting for you:');
    for (const draft of report.proposed) {
      io.out(`  ${draft.id} — ${oneLine(draft.content)}`);
    }
    io.out(
      '  Keep one with `lilcaddie approve <decision-id>`; turn it down with `lilcaddie reject <decision-id>`. Kept, later sessions of that loop are shown it. No model wrote these, and nobody has read them.'
    );
    io.out('');
  }
  if (report.toSkill.length > 0) {
    io.out(
      `Shown in ${PROMOTE_AFTER_PHASES} phases of ${PROMOTE_AFTER_RUNS} runs or more. If one is a rule of the work, it belongs in the phase's instructions or its skill:`
    );
    for (const memory of report.toSkill) {
      io.out(
        `  ${memory.id} — ${memory.runs} runs · ${counts(memory)}\n    ${firstLine(memory.content ?? '', MEMORY_CHARS)}`
      );
    }
    io.out('');
  }
  if (report.toGate.length > 0) {
    io.out(
      `Lessons shown in ${BROKEN_AFTER_PHASES} phases or more whose check failed repeatedly all the same. Telling the agent has not worked; a check that runs earlier might:`
    );
    for (const lesson of report.toGate) {
      io.out(
        `  ${lesson.id} — ${lesson.loop}/${lesson.phase} "${lesson.gate}": failed repeatedly in ${lesson.brokenAgain} of ${lesson.shown} phases shown it\n    ${firstLine(lesson.content, MEMORY_CHARS)}`
      );
    }
    io.out('');
  }
}

function tuneFolder(io: CliIo, slug: string): string {
  if (!NAME_PATTERN.test(slug)) {
    throw new UsageError(
      `"${slug}" is not the name of a tuning: lower case, digits and hyphens, as the run's \`slug\` output has it.`
    );
  }
  return path.join(findProjectRoot(io.cwd), 'docs', TUNE_AREA, slug);
}

function included(args: Parsed): string[] {
  const given = args.values['include'];
  return Array.isArray(given)
    ? given.filter(value => typeof value === 'string')
    : [];
}

function replayCommand(io: CliIo, args: Parsed): string {
  const typed = commandLine(args.positionals.slice(1));
  const named = nonEmpty(args, 'command-file');
  if ((typed === '') === (named === undefined)) {
    throw new UsageError(
      'Give the command that does the work once: after `--`, e.g. -- claude -p "Run lilcaddie status and do what it says.", or as the one line of a file named with --command-file, which keeps its quoting.'
    );
  }
  if (named === undefined) return typed;
  const file = path.resolve(io.cwd, named);
  let held: string;
  try {
    if (fs.statSync(file).size > MAX_COMMAND_FILE_BYTES) {
      throw new UsageError(
        `${file} is too large to hold one command: at most ${MAX_COMMAND_FILE_BYTES} bytes.`
      );
    }
    held = fs.readFileSync(file, 'utf8').trim();
  } catch (cause) {
    if (cause instanceof UsageError) throw cause;
    throw new LilCaddieError(
      `--command-file names ${file}, which cannot be read.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Name a file that holds the command that starts your agent, on one line.',
        cause,
      }
    );
  }
  if (held === '' || /[\r\n]/.test(held)) {
    throw new UsageError(
      `${file} must hold one command on one line; it holds ${held === '' ? 'nothing' : 'several lines'}.`
    );
  }
  return held;
}

export const TUNE_COMMANDS: Readonly<Record<string, Command>> = {
  'tune replay': {
    usage:
      'lilcaddie tune replay <case-file|run-id> [--candidate <folder>] [--include <path>]... [--rounds <n>] [--timeout-ms <n>] (--command-file <file> | -- <command>)',
    summary:
      'Do the work of a frozen case again on a throwaway copy of this repository, from the commit the case began at and under the definitions as they are now, with a candidate’s one reworded file over them if --candidate names its folder. The command after `--`, or the one line --command-file holds (which keeps its quoting), is started in the copy as a run’s worker, round after round, and lilcaddie judges the gates. The copy has that one commit and none of the history; --include copies in a file or folder git ignores, such as installed dependencies. A person’s approval is left out of the copy’s loops, since nobody is there to give it. Says how it went; changes nothing here. The `tune` flow’s gates run this.',
    options: {
      candidate: {type: 'string'},
      include: {type: 'string', multiple: true},
      'command-file': {type: 'string'},
      rounds: {type: 'string'},
      'timeout-ms': {type: 'string'},
    },
    needs: 'nothing',
    json: true,
    run: async ({io, args}) => {
      const named = required(args, 0, 'the case: a file, or the run it froze');
      const command = replayCommand(io, args);
      const root = findProjectRoot(io.cwd);
      if (requiresTrust(io)) {
        const problem = trustProblem(root);
        if (problem !== null) {
          throw new LilCaddieError(`Nothing was run. ${problem}`, {
            code: 'E_UNTRUSTED',
            hint: 'A person reads what its loops and gates would run, then runs `lilcaddie trust` in their own terminal.',
          });
        }
      }
      const candidate = nonEmpty(args, 'candidate');
      const measured = await measureCase(root, readCaseFile(io, named), {
        command,
        candidate:
          candidate === undefined ? undefined : path.resolve(io.cwd, candidate),
        rounds: whole(args, 'rounds'),
        timeoutMs: whole(args, 'timeout-ms'),
        include: included(args),
        prepare: copy => {
          syncHarnesses(copy, {force: true});
        },
      });
      const code = measured.completed ? EXIT_OK : EXIT_NOT_YET;
      if (wantsJson(args)) {
        const {output, ...counted} = measured;
        printJson(io, 'tune-replay', {...counted, output: agentText(output)});
        return code;
      }
      io.out(
        `Did the work of run ${measured.case} (${measured.loop}) again from commit ${measured.commit.slice(0, 12)}, ${measured.candidate.changes.length === 0 ? 'under the definitions as they are' : `with the candidate's ${measured.candidate.changes.map(change => change.path).join(', ')}`}: ${measured.completed ? 'completed' : `${measured.status}, not completed`} in ${measured.rounds} round(s), ${measured.failedEvaluations} of ${measured.evaluations} gate evaluation(s) failed. Score ${measured.score.toFixed(2)}.`
      );
      for (const gate of measured.gates.filter(each => each.failures > 0)) {
        io.out(
          `  ${gate.phase} / ${gate.gate}: failed ${gate.failures} time(s); last: ${firstLine(gate.lastFailure ?? '', FAILURE_CHARS)}`
        );
      }
      if (measured.approvalsLeftOut > 0) {
        io.out(
          `${measured.approvalsLeftOut} approval gate(s) were left out of the copy's loops: nobody is there to approve.`
        );
      }
      if (measured.agentFailed !== null) {
        io.out(
          `${measured.agentFailed} That is the command failing, not the work: this replay measures nothing.`
        );
      }
      io.out(
        measured.tokens === null
          ? 'No token reading was recorded in the copy, so what it cost is not known.'
          : `${measured.tokens} tokens were recorded.`
      );
      io.out(
        'One replay is one sample: an agent does not do the same work the same way twice.'
      );
      return code;
    },
  },

  'tune apply': {
    usage: 'lilcaddie tune apply <slug>',
    summary: `Human only. Put the candidate of a tuning that won into ${PROJECT_DIR}/: the one reworded file under docs/${TUNE_AREA}/<slug>/${TUNE_CANDIDATE_DIR}/, exactly as it was measured.`,
    needs: 'record',
    humanOnly: true,
    run: ({io, args, record}) => {
      const slug = required(args, 0, 'the tuning: its slug');
      const folder = tuneFolder(io, slug);
      const root = findProjectRoot(io.cwd);
      const where = `docs/${TUNE_AREA}/${slug}`;
      let recorded: string;
      try {
        recorded = fs.readFileSync(
          path.join(folder, TUNE_RESULTS_FILE),
          'utf8'
        );
      } catch (cause) {
        throw new LilCaddieError(
          `Nothing was changed: ${where}/${TUNE_RESULTS_FILE} is not there, so nothing shows a candidate was measured.`,
          {
            code: 'E_NOT_FOUND',
            hint: 'It is written when the `tune` run measures its candidate. `lilcaddie status` says where that run stands.',
            cause,
          }
        );
      }
      const results = parseTuneResults(recorded);
      if (results?.pass !== true) {
        throw new LilCaddieError(
          `Nothing was changed: ${where}/${TUNE_RESULTS_FILE} does not record a candidate that won.`,
          {
            code: 'E_INVALID_INPUT',
            hint: 'Only a candidate that beat the text as it stands, on the cases held out, is put in place.',
          }
        );
      }
      const directory = path.join(folder, TUNE_CANDIDATE_DIR);
      if (readCandidate(root, directory).digest !== results.candidateDigest) {
        throw new LilCaddieError(
          `Nothing was changed: ${where}/${TUNE_CANDIDATE_DIR}/ is not the candidate that was measured.`,
          {
            code: 'E_INVALID_INPUT',
            hint: `It was edited after the measurement, or is already in place. \`git diff -- ${PROJECT_DIR}\` shows what is there now.`,
          }
        );
      }
      if (!record.tuningWon(slug, results.candidateDigest)) {
        throw new LilCaddieError(
          `Nothing was changed: this record holds no completed run of the tune flow named "${slug}" in which that candidate won.`,
          {
            code: 'E_INVALID_INPUT',
            hint: `${where}/${TUNE_RESULTS_FILE} is a file anyone can write. A candidate is put in place only where lilcaddie's own record shows it measured and winning, in a run a person approved to its end: \`lilcaddie status\` says where the run stands.`,
          }
        );
      }
      if (readDefinitions(root).digest !== results.definitions) {
        throw new LilCaddieError(
          `Nothing was changed: what ${PROJECT_DIR}/ defines is not what the candidate was measured against.`,
          {
            code: 'E_INVALID_INPUT',
            hint: 'The definitions changed after the measurement, so the result is for other text. Run the `tune` flow again.',
          }
        );
      }
      const applied = applyCandidate(root, directory);
      for (const change of applied.changes) {
        io.out(
          `Changed ${PROJECT_DIR}/${change.path}: ${change.added} line(s) added, ${change.removed} removed.`
        );
      }
      io.out(
        'The definitions here are no longer the ones you agreed to run. Read the change (`git diff`), then `lilcaddie trust`, then `lilcaddie sync` to write a reworded skill out for your harness.'
      );
      return EXIT_OK;
    },
  },

  'tune report': {
    usage: 'lilcaddie tune report',
    summary:
      'How phases came out, beside the instructions and memories an agent was shown; the lessons drafted for you to keep or turn down.',
    needs: 'record',
    run: ({io, record}) => {
      const report = record.tuneReport();
      sayWhatWaits(io, report);
      if (report.surfaces.length === 0) {
        io.out(
          'No exposure recorded yet. One is recorded when an agent is given the status of an active run: through the MCP server, a hook, or `lilcaddie status` run in the agent’s own process.'
        );
        return EXIT_OK;
      }
      io.out('Instructions, by version:');
      for (const surface of report.surfaces) {
        io.out(
          `  ${surface.loop}/${surface.phase} ${surface.instructions.slice(0, HASH_CHARS)}${surface.skill === null ? '' : ` skill ${surface.skill}`} — ${counts(surface)}`
        );
      }
      if (report.memories.length > 0) {
        io.out('');
        io.out('Memories, most shown first:');
        for (const memory of report.memories) {
          io.out(`  ${memory.id} — ${counts(memory)}`);
          io.out(
            `    ${memory.content === null ? '(no memory has this id)' : firstLine(memory.content, MEMORY_CHARS)}`
          );
        }
      }
      io.out('');
      io.out(
        `From ${report.exposures} exposure record(s)${report.briefings === 0 ? '' : ` and ${report.briefings} prompt briefing(s)`}${report.unread === 0 ? '' : `, ${report.unread} of which could not be read`}. "shown" counts phases of runs. A few of them show what happened, not what works.`
      );
      return EXIT_OK;
    },
  },
};
