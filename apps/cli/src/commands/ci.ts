import * as fs from 'node:fs';
import * as path from 'node:path';

import {blocks, judgeChange, type CiVerdict} from '@lilcaddie/core';
import {lf, truncate} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  nonEmpty,
  resultLine,
  type Command,
} from '../command.js';
import {evaluatedGateJson, printJson, wantsJson} from '../json.js';

const MAX_SUMMARY_MESSAGE_CHARS = 4_000;
const MAX_SUMMARY_ROWS = 100;

function span(text: string): string {
  return `\`${text.replace(/[`|\r\n]/g, ' ').slice(0, 200)}\``;
}

function fenced(text: string): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map(run => run.length)
  );
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}text\n${text}\n${fence}`;
}

function verdictWord(verdict: CiVerdict): string {
  if (verdict.outcome === 'definitions-changed') return 'not judged';
  return verdict.pass ? 'passed' : 'failed';
}

export function ciSummary(verdict: CiVerdict): string {
  const lines = [
    `## lilcaddie: ${span(verdict.loop)} ${verdictWord(verdict)}`,
    '',
  ];
  if (verdict.outcome === 'definitions-changed') {
    lines.push(
      `Nothing was run. This change alters what would judge it: these files are not as ${span(verdict.base)} has them. A person reads them first.`,
      '',
      ...verdict.changed
        .slice(0, MAX_SUMMARY_ROWS)
        .map(file => `- ${span(file)}`)
    );
    if (verdict.changed.length > MAX_SUMMARY_ROWS) {
      lines.push(`- and ${verdict.changed.length - MAX_SUMMARY_ROWS} more`);
    }
    return `${lines.join('\n')}\n`;
  }
  lines.push(
    `Judged from the repository, by the gates ${span(verdict.base)} defines.`,
    '',
    '| Gate | Phases | Result |',
    '| --- | --- | --- |'
  );
  for (const {phases, result} of verdict.judged.slice(0, MAX_SUMMARY_ROWS)) {
    const outcome = result.pass
      ? 'passed'
      : result.evaluated
        ? 'failed'
        : 'could not be judged';
    lines.push(
      `| ${span(result.gate)} | ${span(phases.join(', '))} | ${outcome} |`
    );
  }
  for (const {result} of verdict.judged.filter(entry => blocks(entry.result))) {
    lines.push(
      '',
      `### ${span(result.gate)}`,
      '',
      fenced(truncate(lf(result.message), MAX_SUMMARY_MESSAGE_CHARS))
    );
  }
  if (verdict.unjudged.length > 0) {
    lines.push(
      '',
      `Not judged here (${verdict.unjudged.length}): gates that read a run’s record, which a CI job does not have. They are judged where the run is.`
    );
  }
  return `${lines.join('\n')}\n`;
}

export const CI_COMMANDS: Readonly<Record<string, Command>> = {
  ci: {
    usage:
      'lilcaddie ci --loop <loop> --base <ref> [--trust-base] [--summary <file>]',
    summary:
      'For a CI job. Judge this checkout by a loop’s repository-only gates, if its definitions are exactly those of the branch it is going into.',
    options: {
      loop: {type: 'string'},
      base: {type: 'string'},
      'trust-base': {type: 'boolean'},
      summary: {type: 'string'},
    },
    needs: 'nothing',
    unrecorded: true,
    json: true,
    run: async ({io, args}) => {
      const loop = nonEmpty(args, 'loop');
      const base = nonEmpty(args, 'base');
      if (loop === undefined || base === undefined) {
        throw new UsageError(
          'Say which loop and what it is going into: --loop <loop> --base <ref>, e.g. --base origin/main.'
        );
      }
      const verdict = await judgeChange(io.cwd, {
        loop,
        base,
        trustBase: args.values['trust-base'] === true,
      });
      const summaryFile = nonEmpty(args, 'summary');
      if (summaryFile !== undefined) {
        fs.appendFileSync(
          path.resolve(io.cwd, summaryFile),
          ciSummary(verdict)
        );
      }
      const code =
        verdict.outcome === 'judged' && verdict.pass ? EXIT_OK : EXIT_NOT_YET;
      if (wantsJson(args)) {
        printJson(
          io,
          'ci',
          verdict.outcome === 'definitions-changed'
            ? {...verdict, pass: false}
            : {
                outcome: verdict.outcome,
                loop: verdict.loop,
                base: verdict.base,
                pass: verdict.pass,
                gates: verdict.judged.map(({phases, result}) => ({
                  ...evaluatedGateJson(result),
                  phases,
                })),
                unjudged: verdict.unjudged,
              }
        );
        return code;
      }
      if (verdict.outcome === 'definitions-changed') {
        io.out(
          `not judged: this change alters what would judge it. These are not as ${verdict.base} has them:`
        );
        for (const file of verdict.changed) io.out(`  ${file}`);
        io.out(
          'Nothing was run. A person reads those files; once they are in the base, the change is judged.'
        );
        return code;
      }
      for (const {result} of verdict.judged) io.out(resultLine(result));
      if (verdict.unjudged.length > 0) {
        io.out(
          `· ${verdict.unjudged.length} gate(s) not judged here: they read a run’s record, which a CI job does not have.`
        );
      }
      io.out(
        verdict.pass
          ? `passed: every repository-only gate of "${verdict.loop}", as ${verdict.base} defines them.`
          : `failed: a gate of "${verdict.loop}" does not pass on this checkout.`
      );
      return code;
    },
  },
};
