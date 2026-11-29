/** Reading how attempts came out beside what the agent had been shown. */
import type {Outcomes} from '@looprig/core';
import {firstLine} from '@looprig/shared';
import {EXIT_OK, type Command} from '../command.js';

/** How much of a hash or of a memory's text one line shows. */
const HASH_CHARS = 12;
const MEMORY_CHARS = 100;

function counts(outcomes: Outcomes): string {
  return `shown ${outcomes.shown} · passed ${outcomes.passed} · first try ${outcomes.firstTry} · failed evaluations ${outcomes.failedEvaluations}`;
}

export const TUNE_COMMANDS: Readonly<Record<string, Command>> = {
  'tune report': {
    usage: 'looprig tune report',
    summary:
      'How phases came out, beside the instructions and memories an agent was shown.',
    needs: 'record',
    run: ({io, record}) => {
      const report = record.tuneReport();
      if (report.surfaces.length === 0) {
        io.out(
          'No exposure recorded yet. One is recorded when an agent is given the status of an active run, through the MCP server or a hook.'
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
