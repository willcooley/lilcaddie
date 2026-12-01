import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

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
  const xml = text.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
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
  flaky: 'failed',
  timedOut: 'failed',
  interrupted: 'failed',
};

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
      message: `${rel} exists and is not a test report, so lilcaddie will not delete it to make room for one. A person must point the report option in the loop file at the file the test command writes. Stop and tell the user.`,
    };
  }
  fs.rmSync(file, {force: true});
  return {ok: true};
}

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
      message: `${rel} is not a test report lilcaddie can read. It reads JUnit XML, CTRF, Jest or Vitest JSON, and Playwright JSON`,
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

export function listed(names, limit = 10) {
  const shown = names.slice(0, limit).join('; ');
  return names.length > limit
    ? `${shown}; and ${names.length - limit} more`
    : shown;
}
