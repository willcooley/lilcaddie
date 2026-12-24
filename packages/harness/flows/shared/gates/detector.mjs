import * as fs from 'node:fs';

import {couldNotStart, neverRan, notRun, tail} from './lib/commands.mjs';
import {reportPath} from './lib/reports.mjs';
import {looksLikeSarif, readSarif} from './lib/sarif.mjs';
import {notApplicableOutcome} from './lib/work.mjs';

const TWENTY_MINUTES = 20 * 60 * 1000;
/** The most findings named in the message. */
const MAX_NAMED = 50;
/** The most findings handed over for waivers: the engine takes no more, and past it none can be set aside. */
const MAX_HANDED_OVER = 2_000;
/** The levels a result can count at, lowest first. `none` never counts. */
const RANK = {note: 1, warning: 2, error: 3};
const DEFAULT_LEVEL = 'warning';
const STOP = 'A person must fix it in the loop file. Stop and tell the user.';

const refused = message => ({pass: false, message: `${message} ${STOP}`});

/** What the loop file set, checked, or the refusal to give when it set something wrong. */
function optionsOf(context, gate) {
  const options = gate.options ?? {};
  const command =
    typeof options.command === 'string' ? options.command.trim() : '';
  if (command === '') {
    return {refusal: refused('This gate names no command to run.')};
  }
  const wanted =
    typeof options.report === 'string' ? options.report.trim() : '';
  if (wanted === '') {
    return {
      refusal: refused(
        'This gate names no report: the file inside the repository that its command writes its SARIF report to.'
      ),
    };
  }
  const where = reportPath(context, wanted);
  if (!where.ok) return {refusal: {pass: false, message: where.message}};
  const level = options.level ?? DEFAULT_LEVEL;
  if (typeof level !== 'string' || !Object.hasOwn(RANK, level)) {
    return {
      refusal: refused(
        `This gate's level is ${JSON.stringify(level)}, and it must be one of ${Object.keys(RANK).join(', ')}.`
      ),
    };
  }
  const timeoutMs = options.timeoutMs ?? TWENTY_MINUTES;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return {
      refusal: refused(
        `This gate's timeoutMs is ${JSON.stringify(timeoutMs)}, and it must be a number of milliseconds above 0.`
      ),
    };
  }
  const failedExit = options.failedExit ?? [];
  if (!Array.isArray(failedExit) || !failedExit.every(Number.isInteger)) {
    return {
      refusal: refused(
        `This gate's failedExit is ${JSON.stringify(failedExit)}, and it must be a list of exit codes, as whole numbers.`
      ),
    };
  }
  return {command, where, level, timeoutMs, failedExit};
}

const lineOf = finding =>
  `${finding.file}${finding.line === undefined ? '' : `:${finding.line}`}: [${finding.rule}] ${finding.text}`;

/**
 * Runs an outside detector and judges the SARIF report it writes.
 *
 * Options: `command`, the detector; `report`, the file inside the repository the command writes its report to;
 * `level`, the lowest level that counts (`error`, `warning` or `note`; `warning` unless set); `timeoutMs`;
 * `failedExit`, exit codes that mean the detector could not scan. What was found comes from the report alone: the
 * exit code only tells a detector that could not scan from one that found nothing.
 */
export default async (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const set = optionsOf(context, gate);
  if (set.refusal !== undefined) return set.refusal;
  const {command, where, level, timeoutMs, failedExit} = set;

  if (fs.existsSync(where.file)) {
    if (!looksLikeSarif(where.file)) {
      return refused(
        `${where.rel} exists and is not a SARIF report, so lilcaddie will not delete it to make room for one. The report option must name the file the detector writes.`
      );
    }
    fs.rmSync(where.file, {force: true});
  }
  // The report is this gate's own: deleted here and written again by the command it runs.
  context.wrote?.(where.rel);

  const result = await context.exec(command, {timeoutMs});
  const evidence = {
    command,
    code: result.code,
    report: where.rel,
    level,
    timeoutMs,
  };
  const notJudged = message => ({
    pass: false,
    evaluated: false,
    message,
    evidence,
  });
  if (result.timedOut) {
    return {
      pass: false,
      message: `\`${command}\` did not finish in time. Find what hangs.\n${tail(result.output, 20)}`,
      evidence,
    };
  }
  if (couldNotStart(result)) {
    return notJudged(
      `The detector is not installed, or not on the PATH (\`${command}\` could not start). Ask the user to install it; lilcaddie does not install tools.`
    );
  }
  if (neverRan(result)) return notRun(command, result);
  if (failedExit.includes(result.code)) {
    return notJudged(
      `\`${command}\` could not scan: it exited ${result.code}, which the loop file lists as a failure of the detector, not as findings. Nothing was judged. Find why it failed:\n${tail(result.output, 20)}`
    );
  }
  const report = readSarif(where.file, where.rel, context.root);
  if (!report.ok) {
    return notJudged(
      report.missing === true
        ? `\`${command}\` did not write ${where.rel} (exit ${result.code}). Either it stopped before it scanned anything, or it is not set to write its report there. Nothing was judged.\n${tail(result.output, 20)}`
        : `${report.message} (\`${command}\` exited ${result.code}). Nothing was judged.\n${tail(result.output, 20)}`
    );
  }
  const counted = report.results.filter(
    one => (RANK[one.level] ?? 0) >= RANK[level]
  );
  const read = {
    ...evidence,
    tool: report.tool,
    findings: counted.length,
    below: report.results.length - counted.length,
  };
  if (report.failed) {
    return {
      ...notJudged(
        `${where.rel} says a run of ${report.tool} did not succeed, so what it lists is not the whole of what a scan would find. Nothing was judged. Find why it failed:\n${tail(result.output, 20)}`
      ),
      evidence: read,
    };
  }
  if (counted.length === 0) {
    return result.code === 0
      ? {
          pass: true,
          message: `${report.tool} found nothing at level ${level} or above (\`${command}\`).`,
          evidence: read,
        }
      : {
          ...notJudged(
            read.below > 0
              ? `\`${command}\` exited ${result.code}, and its report lists ${read.below} result(s), all below level ${level}. lilcaddie cannot tell whether the code stands for those or for a scan that failed in part, so nothing was judged. If the detector exits like this for results below the level, a person can lower the gate's level to count them, or have the command exit 0 for them. Do not list this code under failedExit: that would leave real findings unjudged too.\n${tail(result.output, 20)}`
              : `\`${command}\` exited ${result.code}, and its report lists nothing at level ${level} or above, so the code does not stand for findings: the detector could not scan, or failed in part. Nothing was judged. If this code is how the detector says it failed, a person can list it under failedExit in the loop file.\n${tail(result.output, 20)}`
          ),
          evidence: read,
        };
  }
  const named = counted.slice(0, MAX_NAMED).map(lineOf).join('\n');
  const more =
    counted.length > MAX_NAMED
      ? `\n… and ${counted.length - MAX_NAMED} more; ${where.rel} lists them all.`
      : '';
  const findings = counted.map(one => ({
    rule: one.rule,
    file: one.file,
    ...(one.line === undefined ? {} : {line: one.line}),
    text: one.text,
  }));
  return {
    pass: false,
    message: `${report.tool} reports ${counted.length} finding(s) at level ${level} or above. Fix each one in the code. Do not switch a rule off, lower the level or leave a file out to make it pass: a person decides that, and a person can waive a finding.\n${named}${more}`,
    evidence: read,
    ...(findings.length <= MAX_HANDED_OVER ? {findings} : {}),
  };
};
