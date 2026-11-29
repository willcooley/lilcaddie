// Gate: the project's tests pass — or, before the work is done, fail.
//
//   {"type": "custom", "name": "tests-run", "options": {
//     "command": "npm test",       the command; edit it to suit the project
//     "expect": "pass" | "fail",   "fail" is the red step of test-first
//     "report": "reports/tests.xml",  optional: the report the command writes
//     "minTests": 1,               with a report: fewer tests than this fails
//     "maxSkipped": 0,             with a report: more skipped than this fails
//     "proof": "record-red" | "record-baseline" | "require-green",
//     "timeoutMs": 1200000         optional
//   }}
//
// looprig runs the command itself. It is written in the loop file, which a
// person owns, and never taken from anything the agent records, so the agent
// cannot choose an easier one or merely say that it ran.
//
// WITHOUT A REPORT the gate has only the exit code. That cannot tell "the
// tests fail" from "the command crashed", nor "all pass" from "none ran", and
// the gate says so in its result (`basis: "exit-code"`).
//
// WITH A REPORT the gate deletes any old report, runs the command, and reads
// the one it wrote (JUnit XML, CTRF, Jest/Vitest JSON or Playwright JSON):
//
//   "pass"  needs exit 0, no failed test, and at least `minTests` tests.
//   "fail"  needs at least one test that ran and failed. A command that
//           crashed before running a test is not a failing test.
//
// PROOF ACROSS PHASES (needs a report). "record-red" writes the names of the
// failing tests to docs/<area>/<slug>/proof/tests.json. "record-baseline"
// does the same for the passing tests, where the work must not change
// behaviour. "require-green", in a later phase, requires each recorded test
// to be in the report as passed: a test that was deleted, renamed or skipped
// since is named and fails the gate. The later phases protect proof/, so the
// record cannot be edited in between.
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  clearReport,
  listed,
  readTestReport,
  reportPath,
} from './lib/reports.mjs';
import {notApplicable, returnVisit, workFolder} from './lib/work.mjs';

const TWENTY_MINUTES = 20 * 60 * 1000;
/** Exit codes a shell gives for a command it cannot find. */
const NOT_FOUND_CODES = new Set([127, 9009]);
const PROOF_FILE = 'tests.json';

function tail(output, lines) {
  return output.trimEnd().split(/\r?\n/).slice(-lines).join('\n');
}

const isNames = value =>
  Array.isArray(value) && value.every(name => typeof name === 'string');

/**
 * The lists a record may hold, and what each says about its tests:
 *
 *   red       failed before the work was done
 *   baseline  passed before work that must not change behaviour
 *   added     were in the suite when the work came back from review
 */
const LISTS = ['red', 'baseline', 'added'];

/**
 * The record of earlier phases as it is on disk, or null when there is none
 * that can be read. Each list is `{command, report, tests}`.
 */
function readRecord(folder) {
  try {
    const proof = JSON.parse(
      fs.readFileSync(path.join(folder.dir, 'proof', PROOF_FILE), 'utf8')
    );
    const lists = {};
    for (const list of LISTS) {
      const entry = proof?.[list];
      if (entry === undefined) continue;
      if (!isNames(entry?.tests)) return null;
      lists[list] = {
        command: String(entry.command ?? ''),
        report: String(entry.report ?? ''),
        tests: entry.tests,
      };
    }
    return Object.keys(lists).length === 0 ? null : lists;
  } catch {
    return null;
  }
}

/** The test names of each list in the record, or null when there is none. */
function readProof(folder) {
  const lists = readRecord(folder);
  if (lists === null) return null;
  return Object.fromEntries(
    Object.entries(lists).map(([list, entry]) => [list, entry.tests])
  );
}

/**
 * Adds test names to one list of the record. A second visit to the phase
 * (work sent back for more tests) adds to what is there: a test recorded the
 * first time still has to pass at the end.
 */
function record(folder, list, command, report, tests) {
  const lists = readRecord(folder) ?? {};
  const names = [...new Set([...(lists[list]?.tests ?? []), ...tests])].sort();
  // Only this list is rewritten: the others keep the command and report
  // they were recorded from.
  const body = {...lists, [list]: {command, report, tests: names}};
  const directory = path.join(folder.dir, 'proof');
  fs.mkdirSync(directory, {recursive: true});
  fs.writeFileSync(
    path.join(directory, PROOF_FILE),
    `${JSON.stringify(body, null, 2)}\n`
  );
  return names;
}

function judgeByExitCode(command, expect, result, evidence) {
  const caveat =
    'Judged by exit code only: no report is set, so looprig cannot see which tests ran.';
  if (expect === 'fail') {
    if (NOT_FOUND_CODES.has(result.code)) {
      return {
        pass: false,
        message: `\`${command}\` could not start (exit ${result.code}). That is not a failing test. Stop and tell the user: the test command in the loop file does not run here.`,
        evidence,
      };
    }
    return result.code === 0
      ? {
          pass: false,
          message: `\`${command}\` passes, but the work is not done yet, so these tests cannot be testing it. Write tests that fail until it is.`,
          evidence,
        }
      : {
          pass: true,
          message: `\`${command}\` fails (exit ${result.code}), as it should before the work is done. ${caveat}`,
          evidence,
        };
  }
  return result.code === 0
    ? {pass: true, message: `\`${command}\` passes. ${caveat}`, evidence}
    : {
        pass: false,
        message: `\`${command}\` failed (exit ${result.code}). Fix the code, not the tests.\n${tail(result.output, 40)}`,
        evidence,
      };
}

function judgeRed(context, gate, command, result, report, where, evidence) {
  if (report.failed.length === 0) {
    return {
      pass: false,
      message:
        result.code === 0
          ? `\`${command}\` passes: all ${report.total} test(s) in ${where.rel} pass, but the work is not done yet, so they cannot be testing it. Write tests that fail until it is.`
          : `\`${command}\` exited ${result.code}, but no test in ${where.rel} failed. A crash is not a failing test. Make the tests run, and fail for the right reason.\n${tail(result.output, 20)}`,
      evidence,
    };
  }
  const failing = `${report.failed.length} test(s) fail, as they should before the work is done: ${listed(report.failed)}.`;
  if (gate.options.proof !== 'record-red') {
    return {pass: true, message: failing, evidence};
  }
  const folder = workFolder(context, gate);
  if (!folder.ok) return {pass: false, message: folder.message, evidence};
  const recorded = record(folder, 'red', command, where.rel, report.failed);
  return {
    pass: true,
    message: `${failing} Recorded in ${folder.rel}/proof/${PROOF_FILE}; each must pass, unchanged in name, before this run can finish.`,
    evidence: {...evidence, recordedRed: recorded.length},
  };
}

/** Checks the report against the record of earlier phases. */
function againstRecord(folder, report, problems) {
  const proof = readProof(folder);
  if (proof === null) {
    problems.push(
      `${folder.rel}/proof/${PROOF_FILE} is missing or unreadable, so there is no record of the tests from before the work was done. looprig writes that file in an earlier phase; it must not be removed or edited`
    );
    return {};
  }
  const passed = new Set(report.passed);
  const proved = {};
  if (proof.red !== undefined) {
    const lost = proof.red.filter(name => !passed.has(name));
    if (lost.length > 0) {
      problems.push(
        `${lost.length} test(s) that failed before the work was done are not passing now (failed, skipped, renamed or deleted): ${listed(lost)}. Restore each one as it was and make the code pass it`
      );
    }
    proved.redThenGreen = proof.red.length - lost.length;
  }
  if (proof.baseline !== undefined) {
    const lost = proof.baseline.filter(name => !passed.has(name));
    if (lost.length > 0) {
      problems.push(
        `${lost.length} test(s) that passed before the work began are not passing now (failed, skipped, renamed or deleted): ${listed(lost)}. Behaviour must not change: restore each test as it was and make the code pass it`
      );
    }
    proved.stillGreen = proof.baseline.length - lost.length;
  }
  if (proof.added !== undefined) {
    const lost = proof.added.filter(name => !passed.has(name));
    if (lost.length > 0) {
      problems.push(
        `${lost.length} test(s) that were in the suite when the work came back from review are not passing now (failed, skipped, renamed or deleted): ${listed(lost)}. Restore each one as it was and make the code pass it`
      );
    }
    proved.addedGreen = proof.added.length - lost.length;
  }
  return proved;
}

function judgeGreen(context, gate, command, result, report, where, evidence) {
  const {proof} = gate.options;
  const folder = proof === undefined ? null : workFolder(context, gate);
  if (folder !== null && !folder.ok) {
    return {pass: false, message: folder.message, evidence};
  }
  const problems = [];
  if (report.failed.length > 0) {
    problems.push(
      `${report.failed.length} test(s) failed: ${listed(report.failed)}`
    );
  } else if (result.code !== 0) {
    problems.push(
      `the command exited ${result.code} although no test in ${where.rel} failed; something other than a test went wrong`
    );
  }
  const minTests = Number(gate.options.minTests ?? 1);
  const ran = report.passed.length + report.failed.length;
  if (ran < minTests) {
    problems.push(
      `${ran} test(s) ran and at least ${minTests} must. A run with no tests proves nothing`
    );
  }
  if (
    gate.options.maxSkipped !== undefined &&
    report.skipped.length > Number(gate.options.maxSkipped)
  ) {
    problems.push(
      `${report.skipped.length} test(s) were skipped and at most ${gate.options.maxSkipped} may be: ${listed(report.skipped)}`
    );
  }
  let proved = {...evidence};
  if (proof === 'require-green') {
    proved = {...proved, ...againstRecord(folder, report, problems)};
  }
  if (problems.length > 0) {
    return {
      pass: false,
      message: `\`${command}\`: ${problems.join(' | ')}. Fix the code, not the tests.\n${tail(result.output, 30)}`,
      evidence: proved,
    };
  }
  let also = '';
  if (proved.redThenGreen !== undefined) {
    also += ` All ${proved.redThenGreen} test(s) that failed before the work was done now pass.`;
  }
  if (proved.addedGreen !== undefined) {
    also += ` All ${proved.addedGreen} test(s) in the suite when the work came back from review pass.`;
  }
  if (proved.stillGreen !== undefined) {
    also += ` All ${proved.stillGreen} test(s) that passed before the work began still pass.`;
  }
  if (proof === 'record-baseline') {
    const kept = record(folder, 'baseline', command, where.rel, report.passed);
    proved.recordedBaseline = kept.length;
    also += ` Recorded in ${folder.rel}/proof/${PROOF_FILE}; each must still pass, unchanged in name, when this run finishes.`;
  }
  return {
    pass: true,
    message: `\`${command}\` passes: ${report.passed.length} test(s) passed, ${report.skipped.length} skipped, none failed.${also}`,
    evidence: proved,
  };
}

/**
 * A gate that needs failing tests, met again after the work has been further
 * on. It no longer asks for failures: the code exists, so a test added now
 * may pass. Where it keeps the record, it runs the suite and records every
 * test in it, so that a test added on the way back cannot be dropped later.
 */
async function onReturnVisit(context, gate, skip) {
  const {command} = gate.options;
  const wanted = String(gate.options.report ?? '').trim();
  if (
    gate.options.proof !== 'record-red' ||
    wanted === '' ||
    typeof command !== 'string' ||
    command.trim() === ''
  ) {
    return {pass: true, message: skip};
  }
  const folder = workFolder(context, gate);
  if (!folder.ok) return {pass: false, message: folder.message};
  const where = reportPath(context, wanted);
  if (!where.ok) return {pass: false, message: where.message};
  const cleared = clearReport(where.file, where.rel);
  if (!cleared.ok) return {pass: false, message: cleared.message};
  const result = await context.exec(command, {
    timeoutMs: Number(gate.options.timeoutMs ?? TWENTY_MINUTES),
  });
  const report = result.timedOut
    ? {ok: false, message: 'it did not finish in time'}
    : readTestReport(where.file, where.rel);
  if (!report.ok) {
    return {
      pass: false,
      message: `Return visit: \`${command}\` exited ${result.code}, and ${report.message}. A test added on a return visit may pass or fail, but the suite must run.\n${tail(result.output, 20)}`,
      evidence: {command, code: result.code, timedOut: result.timedOut},
    };
  }
  const present = [...report.passed, ...report.failed];
  const recorded = record(folder, 'added', command, where.rel, present);
  return {
    pass: true,
    message: `${skip} The suite now holds ${present.length} test(s) that run (${report.failed.length} failing). Each is recorded in ${folder.rel}/proof/${PROOF_FILE} and must pass, unchanged in name, before this run can finish.`,
    evidence: {
      command,
      code: result.code,
      timedOut: false,
      basis: 'report',
      report: where.rel,
      format: report.format,
      sha256: report.sha256,
      passed: report.passed.length,
      failed: report.failed.length,
      skipped: report.skipped.length,
      recordedAdded: recorded.length,
    },
  };
}

export default async (context, gate) => {
  const {command, expect} = gate.options;
  const skip = notApplicable(context, gate);
  if (skip !== null) {
    if (returnVisit(context, gate) !== null) {
      return onReturnVisit(context, gate, skip);
    }
    // A step that does not apply still leaves its record, empty, so a later
    // gate can tell "nothing had to fail" from "the record was removed".
    const folder = workFolder(context, gate);
    if (
      gate.options.proof === 'record-red' &&
      folder.ok &&
      readRecord(folder) === null
    ) {
      record(folder, 'red', String(command ?? ''), '', []);
    }
    return {pass: true, message: skip};
  }
  if (typeof command !== 'string' || command.trim() === '') {
    return {
      pass: false,
      message:
        'This gate has no command. A person must set options.command for it in the loop file under .looprig/loops/. Stop and tell the user.',
    };
  }
  const wanted = String(gate.options.report ?? '').trim();
  let where = null;
  if (wanted !== '') {
    where = reportPath(context, wanted);
    if (!where.ok) return {pass: false, message: where.message};
    // Only a report this run writes may be read.
    const cleared = clearReport(where.file, where.rel);
    if (!cleared.ok) return {pass: false, message: cleared.message};
  }
  const result = await context.exec(command, {
    timeoutMs: Number(gate.options.timeoutMs ?? TWENTY_MINUTES),
  });
  const base = {command, code: result.code, timedOut: result.timedOut};
  if (result.timedOut) {
    return {
      pass: false,
      message: `\`${command}\` did not finish in time. Find what hangs.\n${tail(result.output, 20)}`,
      evidence: {...base, basis: where === null ? 'exit-code' : 'report'},
    };
  }
  if (where === null) {
    return judgeByExitCode(command, expect, result, {
      ...base,
      basis: 'exit-code',
    });
  }
  const report = readTestReport(where.file, where.rel);
  if (!report.ok) {
    return {
      pass: false,
      message: `\`${command}\` exited ${result.code}, and ${report.message}. Without the report nothing is proven either way.\n${tail(result.output, 20)}`,
      evidence: {...base, basis: 'report'},
    };
  }
  const evidence = {
    ...base,
    basis: 'report',
    report: where.rel,
    format: report.format,
    sha256: report.sha256,
    passed: report.passed.length,
    failed: report.failed.length,
    skipped: report.skipped.length,
  };
  return expect === 'fail'
    ? judgeRed(context, gate, command, result, report, where, evidence)
    : judgeGreen(context, gate, command, result, report, where, evidence);
};
