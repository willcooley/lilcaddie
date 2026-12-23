import * as fs from 'node:fs';
import * as path from 'node:path';

import {couldNotStart, neverRan, notRun, tail} from './lib/commands.mjs';
import {
  clearReport,
  listed,
  readTestReport,
  reportPath,
} from './lib/reports.mjs';
import {readDoc, workFolder} from './lib/work.mjs';

const TWENTY_MINUTES = 20 * 60 * 1000;
const DEFAULT_RUNS = 5;
const MIN_RUNS = 2;
const MAX_RUNS = 50;
const RECORD_FILE = 'flaky.json';
const EXPECTATIONS = ['find', 'steady'];
const ABSENT = 'absent';

const forAPerson = message => ({
  pass: false,
  message: `${message} A person must fix it in the loop file under .lilcaddie/loops/. Stop and tell the user.`,
});

function readRecord(folder) {
  try {
    const record = JSON.parse(
      fs.readFileSync(path.join(folder.dir, 'proof', RECORD_FILE), 'utf8')
    );
    const names = value =>
      Array.isArray(value) && value.every(name => typeof name === 'string');
    return names(record?.flaky) && names(record?.failing)
      ? {flaky: record.flaky, failing: record.failing}
      : null;
  } catch {
    return null;
  }
}

function writeRecord(folder, record) {
  const directory = path.join(folder.dir, 'proof');
  folder.wrote(directory);
  fs.mkdirSync(directory, {recursive: true});
  fs.writeFileSync(
    path.join(directory, RECORD_FILE),
    `${JSON.stringify(record, null, 2)}\n`
  );
}

async function runOnce(context, command, where, timeoutMs) {
  if (where !== null) {
    context.wrote?.(where.file);
    const cleared = clearReport(where.file, where.rel);
    if (!cleared.ok) return {ok: false, message: cleared.message};
  }
  const result = await context.exec(command, {timeoutMs});
  if (neverRan(result)) {
    return {ok: false, outcome: notRun(command, result)};
  }
  if (result.timedOut) {
    return {
      ok: false,
      message: `it did not finish in time. A suite that hangs on some runs is flaky: find what hangs.\n${tail(result.output, 20)}`,
    };
  }
  if (where === null) {
    return couldNotStart(result)
      ? {
          ok: false,
          message: `it could not start (exit ${result.code}). The test command in the loop file does not run here. Stop and tell the user`,
        }
      : {ok: true, code: result.code, output: result.output, statuses: null};
  }
  const report = readTestReport(where.file, where.rel);
  if (!report.ok) {
    return {
      ok: false,
      message: `it exited ${result.code}, and ${report.message}. Without the report nothing is proven either way.\n${tail(result.output, 20)}`,
    };
  }
  const statuses = new Map();
  for (const status of ['passed', 'failed', 'skipped']) {
    for (const name of report[status]) statuses.set(name, status);
  }
  return {ok: true, code: result.code, output: result.output, statuses};
}

function compare(runs) {
  const names = [...new Set(runs.flatMap(run => [...run.statuses.keys()]))];
  const flaky = [];
  const failing = [];
  const steady = [];
  for (const name of names.sort()) {
    const seen = runs.map(run => run.statuses.get(name) ?? ABSENT);
    const failed = seen.filter(status => status === 'failed').length;
    if (new Set(seen).size > 1) {
      flaky.push({name, failed, seen});
    } else if (failed > 0) {
      failing.push(name);
    } else if (seen[0] === 'passed') {
      steady.push(name);
    }
  }
  const crashed = runs.filter(
    run =>
      run.code !== 0 &&
      ![...run.statuses.values()].some(status => status === 'failed')
  ).length;
  return {flaky, failing, steady, crashed};
}

const counted = (found, runs) =>
  listed(
    found.map(test =>
      test.failed > 0
        ? `${test.name} (failed ${test.failed} of ${runs})`
        : `${test.name} (${[...new Set(test.seen)].join(', ')})`
    )
  );

function findByExitCode(folder, command, runs, evidence) {
  const failedRuns = runs.filter(run => run.code !== 0).length;
  writeRecord(folder, {
    command,
    runs: runs.length,
    basis: 'exit-code',
    failedRuns,
    flaky: [],
    failing: [],
  });
  const caveat =
    'Judged by exit code only: no report is set, so lilcaddie cannot see which tests changed. What you found yourself is all the diagnosis has.';
  const said =
    failedRuns === 0
      ? `\`${command}\` passed in all ${runs.length} runs.`
      : failedRuns === runs.length
        ? `\`${command}\` failed in all ${runs.length} runs: that is a suite that is broken, not one that is flaky.`
        : `\`${command}\` failed in ${failedRuns} of ${runs.length} runs: something in it is flaky.`;
  return {
    pass: true,
    message: `${said} ${caveat}`,
    evidence: {...evidence, failedRuns},
  };
}

function find(context, gate, folder, command, where, runs, evidence) {
  if (where === null) return findByExitCode(folder, command, runs, evidence);
  const {flaky, failing, steady, crashed} = compare(runs);
  const earlier = readRecord(folder) ?? {flaky: [], failing: []};
  const union = (before, now) => [...new Set([...before, ...now])].sort();
  writeRecord(folder, {
    command,
    report: where.rel,
    runs: runs.length,
    basis: 'report',
    flaky: union(
      earlier.flaky,
      flaky.map(test => test.name)
    ),
    failing: union(earlier.failing, failing),
  });
  const found = {
    ...evidence,
    flaky: flaky.length,
    failing: failing.length,
    steady: steady.length,
    crashed,
  };
  const doc = readDoc(context, gate, String(gate.options.doc ?? 'flaky'));
  const saw = `lilcaddie ran \`${command}\` ${runs.length} times: ${flaky.length} test(s) changed result between runs${flaky.length > 0 ? ` (${counted(flaky, runs.length)})` : ''}, ${failing.length} failed every time${failing.length > 0 ? ` (${listed(failing)})` : ''}, ${steady.length} passed every time. The full list is in ${folder.rel}/proof/${RECORD_FILE}.`;
  if (!doc.ok) return {pass: false, message: `${saw} ${doc.message}`};
  const unnamed = [...flaky.map(test => test.name), ...failing].filter(
    name => !doc.text.includes(name)
  );
  if (unnamed.length > 0) {
    return {
      pass: false,
      message: `${saw} ${doc.rel} does not name ${unnamed.length} of them: ${listed(unnamed)}. Diagnose each one and name it there exactly as it is written here.`,
      evidence: found,
    };
  }
  return {
    pass: true,
    message: `${saw} ${doc.rel} names every one.`,
    evidence: found,
  };
}

function steadyByExitCode(command, runs, evidence) {
  const failed = runs.filter(run => run.code !== 0);
  if (failed.length > 0) {
    return {
      pass: false,
      message: `\`${command}\` failed in ${failed.length} of ${runs.length} runs. A suite is steady only when every run passes. Find the cause; do not retry, skip or wait longer.\n${tail(failed[0].output, 30)}`,
      evidence: {...evidence, failedRuns: failed.length},
    };
  }
  return {
    pass: true,
    message: `\`${command}\` passed in all ${runs.length} runs. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.`,
    evidence: {...evidence, failedRuns: 0},
  };
}

function steady(gate, folder, command, where, runs, evidence) {
  if (where === null) return steadyByExitCode(command, runs, evidence);
  const result = compare(runs);
  const problems = [];
  if (result.flaky.length > 0) {
    problems.push(
      `${result.flaky.length} test(s) did not give the same result in every run: ${counted(result.flaky, runs.length)}`
    );
  }
  if (result.failing.length > 0) {
    problems.push(
      `${result.failing.length} test(s) failed in every run: ${listed(result.failing)}`
    );
  }
  if (result.crashed > 0) {
    problems.push(
      `${result.crashed} run(s) exited non-zero although no test in ${where.rel} failed; something other than a test went wrong`
    );
  }
  const minTests = Number(gate.options.minTests ?? 1);
  if (result.steady.length < minTests) {
    problems.push(
      `${result.steady.length} test(s) passed in every run and at least ${minTests} must. A run with no tests proves nothing`
    );
  }
  let kept;
  if (gate.options.kept === true) {
    const record = readRecord(folder);
    if (record === null) {
      problems.push(
        `${folder.rel}/proof/${RECORD_FILE} is missing or unreadable, so there is no record of which tests were flaky. lilcaddie writes that file in an earlier phase; it must not be removed or edited`
      );
    } else {
      const passing = new Set(result.steady);
      const recorded = [...new Set([...record.flaky, ...record.failing])];
      const lost = recorded.filter(name => !passing.has(name));
      if (lost.length > 0) {
        problems.push(
          `${lost.length} test(s) recorded as flaky or failing are not passing in every run now (failed, skipped, renamed or deleted): ${listed(lost)}. A flaky test is made steady by removing its cause, with its name unchanged`
        );
      }
      kept = recorded.length - lost.length;
    }
  }
  const found = {
    ...evidence,
    flaky: result.flaky.length,
    failing: result.failing.length,
    steady: result.steady.length,
    crashed: result.crashed,
    ...(kept === undefined ? {} : {madeSteady: kept}),
  };
  if (problems.length > 0) {
    const bad = runs.find(run => run.code !== 0) ?? runs[0];
    return {
      pass: false,
      message: `\`${command}\`, run ${runs.length} times: ${problems.join(' | ')}. Find the cause; do not retry, skip or wait longer.\n${tail(bad.output, 30)}`,
      evidence: found,
    };
  }
  return {
    pass: true,
    message: `\`${command}\` gave the same result in all ${runs.length} runs: ${result.steady.length} test(s) passed every time, none failed.${kept === undefined ? '' : ` All ${kept} test(s) recorded as flaky or failing now pass every time.`}`,
    evidence: found,
  };
}

export default async (context, gate) => {
  const {command} = gate.options;
  const expect = String(gate.options.expect ?? 'steady');
  if (typeof command !== 'string' || command.trim() === '') {
    return forAPerson('This gate has no command.');
  }
  if (!EXPECTATIONS.includes(expect)) {
    return forAPerson(
      `This gate's "expect" option is ${JSON.stringify(gate.options.expect)}; it is "find" or "steady".`
    );
  }
  const count = gate.options.runs ?? DEFAULT_RUNS;
  if (!Number.isInteger(count) || count < MIN_RUNS || count > MAX_RUNS) {
    return forAPerson(
      `This gate's "runs" option is ${JSON.stringify(gate.options.runs)}; it is a whole number from ${MIN_RUNS} to ${MAX_RUNS}.`
    );
  }
  const folder = workFolder(context, gate);
  if (!folder.ok) return {pass: false, message: folder.message};
  const wanted = String(gate.options.report ?? '').trim();
  let where = null;
  if (wanted !== '') {
    where = reportPath(context, wanted);
    if (!where.ok) return {pass: false, message: where.message};
  }
  const timeoutMs = Number(gate.options.timeoutMs ?? TWENTY_MINUTES);
  const runs = [];
  for (let run = 1; run <= count; run++) {
    const result = await runOnce(context, command, where, timeoutMs);
    if (!result.ok) {
      if (result.outcome !== undefined) return result.outcome;
      return {
        pass: false,
        message: `Run ${run} of ${count} of \`${command}\`: ${result.message}`,
        evidence: {command, runs: run, expect},
      };
    }
    runs.push(result);
  }
  const evidence = {
    command,
    runs: count,
    expect,
    basis: where === null ? 'exit-code' : 'report',
    codes: runs.map(run => run.code),
  };
  return expect === 'find'
    ? find(context, gate, folder, command, where, runs, evidence)
    : steady(gate, folder, command, where, runs, evidence);
};
