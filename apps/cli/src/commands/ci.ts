import * as fs from 'node:fs';
import * as path from 'node:path';

import {blocks, headCommit, judgeChange, type CiVerdict} from '@lilcaddie/core';
import {
  LilCaddieError,
  lf,
  truncate,
  withGitHubTokensWithheld,
  withoutSecrets,
} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  nonEmpty,
  resultLine,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {evaluatedGateJson, printJson, wantsJson} from '../json.js';
import {
  MAX_STATUS_DESCRIPTION_CHARS,
  STATUS_CONTEXT,
  ghRunner,
  heldStatus,
  putStatus,
  type CommitStatus,
  type HeldStatus,
} from './github.js';

/** The most a summary shows of what one gate said. */
export const MAX_SUMMARY_MESSAGE_CHARS = 4_000;
const MAX_SUMMARY_ROWS = 100;
const MAX_STATUS_LOOP_CHARS = 60;
/** What a change to the definitions waits for, under a rule that requires the status: it can never be judged before it is in the base. */
const PERSON_MERGES = 'A person reviews it and merges it.';

/** Text as one Markdown code span: nothing in it can end the span, break a table row or run on. */
export function span(text: string): string {
  return `\`${text.replace(/[`|\r\n]/g, ' ').slice(0, 200)}\``;
}

/** Text as a fenced block whose fence is longer than any run of backticks in it, so nothing in it can close the block. */
export function fenced(text: string): string {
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

/** A loop's name as every status description of it quotes it: the mark by which a status is known to be that loop's. */
function statusLoopName(loop: string): string {
  return `"${withoutSecrets(loop).slice(0, MAX_STATUS_LOOP_CHARS)}"`;
}

const NOT_PASSED: ReadonlySet<string> = new Set(['failure', 'error']);

/**
 * Whether a status already held for the commit stands, and this one is not
 * sent: one name serves every loop, so a loop's success does not replace
 * another loop's `failure` or `error`. A loop replaces its own status, and
 * a status that did not pass replaces any.
 */
export function heldStatusStands(
  held: HeldStatus | null,
  next: CommitStatus,
  loop: string
): boolean {
  return (
    held !== null &&
    next.state === 'success' &&
    NOT_PASSED.has(held.state) &&
    !held.description.includes(statusLoopName(loop))
  );
}

/**
 * A verdict as the commit status a branch rule can require: `failure` where a
 * gate that was judged failed; else `error` where the change did not pass
 * (the definitions changed, or a gate could not be judged); `success` only
 * for a verdict that passed.
 */
export function ciStatus(verdict: CiVerdict): CommitStatus {
  const loop = statusLoopName(verdict.loop);
  const status = (
    state: CommitStatus['state'],
    description: string
  ): CommitStatus => ({
    state,
    description: withoutSecrets(description).slice(
      0,
      MAX_STATUS_DESCRIPTION_CHARS
    ),
  });
  if (verdict.outcome === 'definitions-changed') {
    return status(
      'error',
      `Not judged: it changes what judges ${loop}. ${PERSON_MERGES}`
    );
  }
  const failed = verdict.judged.filter(
    ({result}) => blocks(result) && result.evaluated
  ).length;
  if (failed > 0) {
    return status('failure', `${failed} gate(s) of ${loop} failed.`);
  }
  if (!verdict.pass) {
    return status('error', `${loop} could not be judged in full.`);
  }
  return status('success', `Every repository-only gate of ${loop} passed.`);
}

function printVerdict(io: CliIo, args: Parsed, verdict: CiVerdict): void {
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
    return;
  }
  if (verdict.outcome === 'definitions-changed') {
    io.out(
      `not judged: this change alters what would judge it. These are not as ${verdict.base} has them:`
    );
    for (const file of verdict.changed) io.out(`  ${file}`);
    io.out(
      'Nothing was run. A person reads those files; once they are in the base, the change is judged.'
    );
    return;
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
}

/** The commit a status is to be set on: the checkout's, read before anything is judged. */
function commitToMark(io: CliIo): string {
  const commit = headCommit(io.cwd);
  if (commit === null) {
    throw new LilCaddieError(
      'This checkout has no commit to set a status on.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Run `lilcaddie ci --status` in a git checkout of the commit to be judged. Nothing was run.',
      }
    );
  }
  return commit;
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
      'lilcaddie ci --loop <loop> --base <ref> [--trust-base] [--summary <file>] [--status]',
    summary: `For a CI job. Judge this checkout by a loop’s repository-only gates, if its definitions are exactly those of the branch it is going into. With --status, set the commit status ${STATUS_CONTEXT} on the checkout’s commit through \`gh\`: success, failure, or error where the change could not be judged.`,
    options: {
      loop: {type: 'string'},
      base: {type: 'string'},
      'trust-base': {type: 'boolean'},
      summary: {type: 'string'},
      status: {type: 'boolean'},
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
      const commit =
        args.values['status'] === true ? commitToMark(io) : undefined;
      // The commands the gates run are the change's own code: they get no token that can write to GitHub.
      const verdict = await withGitHubTokensWithheld(() =>
        judgeChange(io.cwd, {
          loop,
          base,
          trustBase: args.values['trust-base'] === true,
        })
      );
      const summaryFile = nonEmpty(args, 'summary');
      if (summaryFile !== undefined) {
        fs.appendFileSync(
          path.resolve(io.cwd, summaryFile),
          ciSummary(verdict)
        );
      }
      printVerdict(io, args, verdict);
      if (commit !== undefined) {
        const gh = io.gh ?? ghRunner(io.cwd);
        const next = ciStatus(verdict);
        const held = heldStatus(gh, commit);
        if (heldStatusStands(held, next, verdict.loop)) {
          io.err(
            `The status ${STATUS_CONTEXT} on ${commit} stays ${held?.state ?? ''}: a judging of another loop set it, and it did not pass. This judging passed; the status was not changed.`
          );
        } else {
          putStatus(gh, commit, next);
        }
      }
      return verdict.outcome === 'judged' && verdict.pass
        ? EXIT_OK
        : EXIT_NOT_YET;
    },
  },
};
