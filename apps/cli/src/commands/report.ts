import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  DEFAULT_REPORT_HOURS,
  MAX_REPORT_HOURS,
  describeReport,
  findProjectRoot,
} from '@lilcaddie/core';
import {LilCaddieError} from '@lilcaddie/shared';

import {EXIT_OK, text, whole, type Command} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';

const REPORT_HEADING = '# lilcaddie report';

function reportFile(root: string, cwd: string, given: string): string {
  const file = path.resolve(cwd, given);
  const inside = path.relative(root, file);
  if (
    inside === '' ||
    inside.startsWith('..') ||
    path.isAbsolute(inside) ||
    path.extname(file).toLowerCase() !== '.md'
  ) {
    throw new LilCaddieError(`A report is not written to "${given}".`, {
      code: 'E_INVALID_INPUT',
      hint: 'Give a Markdown file inside the repository, e.g. --out lilcaddie-report.md.',
    });
  }
  let existing: string | null = null;
  try {
    existing = fs.readFileSync(file, 'utf8');
  } catch {
    // Nothing is there yet.
  }
  if (existing !== null && !existing.startsWith(REPORT_HEADING)) {
    throw new LilCaddieError(
      `"${given}" is there already and is not a lilcaddie report, so it was left alone.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Give another name. A report is only ever written over an earlier report.',
      }
    );
  }
  return file;
}

export const REPORT_COMMANDS: Readonly<Record<string, Command>> = {
  report: {
    usage: 'lilcaddie report [--hours <n>] [--out <file.md>]',
    summary: `Say what happened here over the last ${DEFAULT_REPORT_HOURS} hours (or --hours, up to ${MAX_REPORT_HOURS}), as one page: what is worth a look, the runs, the checks that failed, who worked and what it used, what was refused. Made to be read in a chat. --out also writes it to a Markdown file.`,
    options: {hours: {type: 'string'}, out: {type: 'string'}},
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const given = text(args, 'out');
      const file =
        given === undefined
          ? null
          : reportFile(findProjectRoot(io.cwd), io.cwd, given);
      const report = engine.report({hours: whole(args, 'hours')});
      if (wantsJson(args)) {
        printJson(io, 'report', {
          ...report,
          runs: report.runs.map(run => ({
            ...run,
            goal: run.goal === null ? null : agentText(run.goal),
            reason: run.reason === null ? null : agentText(run.reason),
          })),
          checks: report.checks.map(check => ({
            ...check,
            lastMessage: agentText(check.lastMessage),
          })),
          refusals: report.refusals.map(refusal => ({
            ...refusal,
            lastMessage: agentText(refusal.lastMessage),
          })),
        });
        return EXIT_OK;
      }
      const page = describeReport(report);
      if (file !== null) {
        fs.writeFileSync(file, page);
        io.err(`lilcaddie: wrote the report to ${given ?? ''}.`);
      }
      io.out(page.trimEnd());
      return EXIT_OK;
    },
  },
};
