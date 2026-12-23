import * as fs from 'node:fs';
import * as path from 'node:path';

import {neverRan, notRun} from './lib/commands.mjs';
import {
  clearReport,
  listed,
  readTestReport,
  reportPath,
} from './lib/reports.mjs';
import {
  BASIS_EXIT_CODE,
  BASIS_REPORT,
  notApplicableOutcome,
  returnVisit,
  returnVisitReason,
  workFolder,
} from './lib/work.mjs';

const TWENTY_MINUTES = 20 * 60 * 1000;
const NOT_FOUND_CODES = new Set([127, 9009]);
const PROOF_FILE = 'tests.json';

function tail(output, lines) {
  return output.trimEnd().split(/\r?\n/).slice(-lines).join('\n');
}

const isNames = value =>
  Array.isArray(value) && value.every(name => typeof name === 'string');

const LISTS = ['red', 'baseline', 'added'];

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

function readProof(folder) {
  const lists = readRecord(folder);
  if (lists === null) return null;
  return Object.fromEntries(
    Object.entries(lists).map(([list, entry]) => [list, entry.tests])
  );
}

function record(folder, list, command, report, tests) {
  const lists = readRecord(folder) ?? {};
  const names = [...new Set([...(lists[list]?.tests ?? []), ...tests])].sort();
  const body = {...lists, [list]: {command, report, tests: names}};
  const directory = path.join(folder.dir, 'proof');
  folder.wrote(directory);
  fs.mkdirSync(directory, {recursive: true});
  fs.writeFileSync(
    path.join(directory, PROOF_FILE),
    `${JSON.stringify(body, null, 2)}\n`
  );
  return names;
}

function judgeByExitCode(command, expect, result, evidence) {
  const caveat =
    'Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.';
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

function againstRecord(folder, report, problems) {
  const proof = readProof(folder);
  if (proof === null) {
    problems.push(
      `${folder.rel}/proof/${PROOF_FILE} is missing or unreadable, so there is no record of the tests from before the work was done. lilcaddie writes that file in an earlier phase; it must not be removed or edited`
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

async function onReturnVisit(context, gate, skip, set) {
  const {command} = gate.options;
  const wanted = String(gate.options.report ?? '').trim();
  if (
    gate.options.proof !== 'record-red' ||
    wanted === '' ||
    typeof command !== 'string' ||
    command.trim() === ''
  ) {
    return skip;
  }
  const folder = workFolder(context, gate);
  if (!folder.ok) return {pass: false, message: folder.message};
  const where = reportPath(context, wanted);
  if (!where.ok) return {pass: false, message: where.message};
  context.wrote?.(where.file);
  const cleared = clearReport(where.file, where.rel);
  if (!cleared.ok) return {pass: false, message: cleared.message};
  const result = await context.exec(command, {
    timeoutMs: Number(gate.options.timeoutMs ?? TWENTY_MINUTES),
  });
  if (neverRan(result)) return notRun(command, result);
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
    message: `${returnVisitReason(set, context.outputs()[set])} The suite now holds ${present.length} test(s) that run (${report.failed.length} failing). Each is recorded in ${folder.rel}/proof/${PROOF_FILE} and must pass, unchanged in name, before this run can finish.`,
    evidence: {
      command,
      code: result.code,
      timedOut: false,
      basis: BASIS_REPORT,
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
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) {
    const set = returnVisit(context, gate);
    if (set !== null) {
      return onReturnVisit(context, gate, skip, set);
    }
    const folder = workFolder(context, gate);
    if (
      gate.options.proof === 'record-red' &&
      folder.ok &&
      readRecord(folder) === null
    ) {
      record(folder, 'red', String(command ?? ''), '', []);
    }
    return skip;
  }
  if (typeof command !== 'string' || command.trim() === '') {
    return {
      pass: false,
      message:
        'This gate has no command. A person must set options.command for it in the loop file under .lilcaddie/loops/. Stop and tell the user.',
    };
  }
  const wanted = String(gate.options.report ?? '').trim();
  let where = null;
  if (wanted !== '') {
    where = reportPath(context, wanted);
    if (!where.ok) return {pass: false, message: where.message};
    context.wrote?.(where.file);
    const cleared = clearReport(where.file, where.rel);
    if (!cleared.ok) return {pass: false, message: cleared.message};
  }
  const result = await context.exec(command, {
    timeoutMs: Number(gate.options.timeoutMs ?? TWENTY_MINUTES),
  });
  if (neverRan(result)) return notRun(command, result);
  const base = {command, code: result.code, timedOut: result.timedOut};
  if (result.timedOut) {
    return {
      pass: false,
      message: `\`${command}\` did not finish in time. Find what hangs.\n${tail(result.output, 20)}`,
      evidence: {
        ...base,
        basis: where === null ? BASIS_EXIT_CODE : BASIS_REPORT,
      },
    };
  }
  if (where === null) {
    return judgeByExitCode(command, expect, result, {
      ...base,
      basis: BASIS_EXIT_CODE,
    });
  }
  const report = readTestReport(where.file, where.rel);
  if (!report.ok) {
    return {
      pass: false,
      message: `\`${command}\` exited ${result.code}, and ${report.message}. Without the report nothing is proven either way.\n${tail(result.output, 20)}`,
      evidence: {...base, basis: BASIS_REPORT},
    };
  }
  const evidence = {
    ...base,
    basis: BASIS_REPORT,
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
