// Reads the report a test runner writes, so a gate can judge what ran and not
// only how the command exited. Shared by tests-run and visual-check.
//
// Formats, all read without any package:
//
//   junit       JUnit XML. Almost every runner writes it: `node --test
//               --test-reporter=junit`, `pytest --junitxml`, `vitest
//               --reporter=junit`, `go test` through gotestsum, Maven, Gradle.
//   ctrf        Common Test Report Format, a JSON schema with reporters for
//               most runners (ctrf.io).
//   jest        The JSON that `jest --json` and `vitest --reporter=json` write.
//   playwright  The JSON of Playwright's `json` reporter.
//
// The format is recognised from the content. Every reader returns the same
// thing: one entry per test, with a name and one of three statuses.
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

/** Reports larger than this are refused, not read into memory. */
const MAX_REPORT_BYTES = 64 * 1024 * 1024;

const ENTITIES = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&amp;': '&',
};

function unescapeXml(text) {
  return text.replace(/&(?:lt|gt|quot|apos|amp);/g, entity => ENTITIES[entity]);
}

function attribute(attributes, name) {
  const pairs = attributes.matchAll(
    /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  );
  for (const match of pairs) {
    if (match[1] === name) return unescapeXml(match[2] ?? match[3] ?? '');
  }
  return '';
}

function fromJunit(text) {
  const tests = [];
  // Output a test printed is kept in CDATA and may contain anything, a
  // "<failure" included. It says nothing about how the test ended.
  const xml = text.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  // An attribute value may hold ">", so the tag ends at the first ">" that
  // is outside quotes.
  const cases = xml.matchAll(
    /<testcase\b((?:[^>"']|"[^"]*"|'[^']*')*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g
  );
  for (const match of cases) {
    const attributes = match[1];
    const body = match[2] ?? '';
    const suite = attribute(attributes, 'classname');
    const name = attribute(attributes, 'name');
    tests.push({
      name: suite === '' || suite === name ? name : `${suite} › ${name}`,
      status: /<(?:failure|error)\b/.test(body)
        ? 'failed'
        : /<skipped\b/.test(body)
          ? 'skipped'
          : 'passed',
    });
  }
  return tests;
}

const STATUS = {
  passed: 'passed',
  expected: 'passed',
  failed: 'failed',
  unexpected: 'failed',
  // A test that passed only on a retry did fail: it is not proof of anything.
  flaky: 'failed',
  timedOut: 'failed',
  interrupted: 'failed',
};

/** Anything that is neither a pass nor a failure did not run: skipped. */
const statusOf = raw => STATUS[raw] ?? 'skipped';

function fromCtrf(report) {
  return report.results.tests.map(test => ({
    name: [test.suite, test.name]
      .flat()
      .filter(part => typeof part === 'string' && part !== '')
      .join(' › '),
    status: statusOf(test.status),
  }));
}

function fromJest(report) {
  return report.testResults.flatMap(file =>
    (file.assertionResults ?? []).map(test => ({
      name: String(test.fullName ?? test.title ?? ''),
      status: statusOf(test.status),
    }))
  );
}

function fromPlaywright(report) {
  const tests = [];
  const walk = (suite, titles) => {
    const here = suite.title ? [...titles, suite.title] : titles;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        tests.push({
          name: [...here, spec.title, test.projectName]
            .filter(part => typeof part === 'string' && part !== '')
            .join(' › '),
          status: statusOf(test.status),
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child, here);
  };
  for (const suite of report.suites) walk(suite, []);
  return tests;
}

function parse(text) {
  const start = text.trimStart();
  if (start.startsWith('<')) {
    if (!/<testsuites?\b/.test(start)) return null;
    return {format: 'junit', tests: fromJunit(text)};
  }
  let report;
  try {
    // Some tools write a byte-order mark first. JSON.parse refuses one.
    report = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (report === null || typeof report !== 'object') return null;
  if (Array.isArray(report.results?.tests)) {
    return {format: 'ctrf', tests: fromCtrf(report)};
  }
  if (Array.isArray(report.testResults)) {
    return {format: 'jest', tests: fromJest(report)};
  }
  if (Array.isArray(report.suites) && report.stats !== undefined) {
    return {format: 'playwright', tests: fromPlaywright(report)};
  }
  return null;
}

/**
 * Where a report option points, or why it cannot be used. The path is written
 * in the loop file and must stay inside the repository.
 *
 * @returns {{ok: true, file: string, rel: string} | {ok: false, message: string}}
 */
export function reportPath(context, option) {
  const rel = String(option).trim().replaceAll('\\', '/');
  const file = path.resolve(context.root, rel);
  const inside = path.relative(context.root, file);
  if (rel === '' || inside.startsWith('..') || path.isAbsolute(inside)) {
    return {
      ok: false,
      message: `This gate's report path is ${JSON.stringify(option)}, which is not a file inside the repository. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  return {ok: true, file, rel};
}

/**
 * Removes a report left by an earlier run, so only a new one can be read.
 *
 * The path comes from the loop file, and a wrong one could name anything. So
 * only a file that IS a test report, or is empty, is removed; anything else
 * is left alone and the gate fails with the reason.
 *
 * @returns {{ok: true} | {ok: false, message: string}}
 */
export function clearReport(file, rel) {
  if (!fs.existsSync(file)) return {ok: true};
  const stat = fs.statSync(file);
  const isReport =
    stat.isFile() &&
    (stat.size === 0 ||
      (stat.size <= MAX_REPORT_BYTES &&
        parse(fs.readFileSync(file, 'utf8')) !== null));
  if (!isReport) {
    return {
      ok: false,
      message: `${rel} exists and is not a test report, so looprig will not delete it to make room for one. A person must point the report option in the loop file at the file the test command writes. Stop and tell the user.`,
    };
  }
  fs.rmSync(file, {force: true});
  return {ok: true};
}

/**
 * Reads a test report.
 *
 * @returns {{ok: true, format: string, sha256: string, total: number,
 *     passed: string[], failed: string[], skipped: string[]}
 *     | {ok: false, message: string}}
 */
export function readTestReport(file, rel) {
  if (!fs.existsSync(file)) {
    return {
      ok: false,
      message: `the command did not write ${rel}. Either it stopped before any test ran, or it is not set to write its report there`,
    };
  }
  if (fs.statSync(file).size > MAX_REPORT_BYTES) {
    return {ok: false, message: `${rel} is too large to read`};
  }
  const bytes = fs.readFileSync(file);
  const parsed = parse(bytes.toString('utf8'));
  if (parsed === null) {
    return {
      ok: false,
      message: `${rel} is not a test report looprig can read. It reads JUnit XML, CTRF, Jest or Vitest JSON, and Playwright JSON`,
    };
  }
  const named = status =>
    parsed.tests.filter(test => test.status === status).map(test => test.name);
  return {
    ok: true,
    format: parsed.format,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    total: parsed.tests.length,
    passed: named('passed'),
    failed: named('failed'),
    skipped: named('skipped'),
  };
}

/** At most `limit` names, and how many more there were. */
export function listed(names, limit = 10) {
  const shown = names.slice(0, limit).join('; ');
  return names.length > limit
    ? `${shown}; and ${names.length - limit} more`
    : shown;
}
