import {
  BROKEN_AFTER_PHASES,
  PROMOTE_AFTER_PHASES,
  PROMOTE_AFTER_RUNS,
  type Outcomes,
  type TuneReport,
} from '@lilcaddie/core';
import {firstLine, oneLine} from '@lilcaddie/shared';
import {EXIT_OK, type CliIo, type Command} from '../command.js';

const HASH_CHARS = 12;
const MEMORY_CHARS = 100;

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

export const TUNE_COMMANDS: Readonly<Record<string, Command>> = {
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
