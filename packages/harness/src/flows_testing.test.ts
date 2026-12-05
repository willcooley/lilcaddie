import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject, type Engine, type OpenProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {findFlow, installFlow} from './flows.js';

allowLongTests();

const WHOLE_RUN_TIMEOUT_MS = 180_000;

let root: string;
const sessions: OpenProject[] = [];

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');

const SLUG = 'orders-tests';
const FOLDER = `docs/testing/${SLUG}`;
const APP = 'src/orders.js';
const APP_TEXT = 'export const orders = () => [];\n';
const LOOP = '.lilcaddie/loops/testing.json';
const PLAN = 'test/plan.json';
const LATER = '.suite/plan.json';
const REPORT = '.suite/report.json';
const COMMAND = 'node test/suite.mjs';

const STEADY = 'orders › lists nothing for a new shop';
const FLAKY = 'orders › lists the newest order first';
const BROKEN = 'orders › totals an empty order';

// A stand-in for a test runner: it reports each test in test/plan.json as
// the plan says, and a test planned as "flaky" fails on every other run. A
// plan in the ignored folder stands for a suite whose behaviour changes with
// no file of the repository changing.
const SUITE = `
import * as fs from 'node:fs';
const planned = fs.existsSync('${LATER}') ? '${LATER}' : '${PLAN}';
const plan = JSON.parse(fs.readFileSync(planned, 'utf8'));
fs.mkdirSync('.suite', {recursive: true});
const counter = '.suite/count';
const run = fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0;
fs.writeFileSync(counter, String(run + 1));
const STATUS = {pass: 'passed', fail: 'failed', skip: 'skipped'};
const tests = Object.entries(plan).map(([name, kind]) => ({
  name,
  status: kind === 'flaky' ? (run % 2 === 0 ? 'failed' : 'passed') : STATUS[kind],
}));
fs.writeFileSync('${REPORT}', JSON.stringify({results: {tests}}));
console.log(tests.map(test => test.status + ' ' + test.name).join('\\n'));
process.exitCode = tests.some(test => test.status === 'failed') ? 1 : 0;
`;

type Kind = 'pass' | 'fail' | 'flaky' | 'skip';

const plan = (tests: Readonly<Record<string, Kind>>): void => {
  write(PLAN, JSON.stringify(tests));
};

const sections = (names: readonly string[], body = 'Written.'): string =>
  names.map(name => `## ${name}\n${body}\n`).join('\n');

const SURVEY = sections([
  'Scope',
  'Commands',
  'Inventory',
  'Shape today',
  'Known trouble',
]);
const FLAKY_SECTIONS = [
  'Runs',
  'Flaky tests',
  'Failing every time',
  'Not reproduced',
];
const FLAKY_DOC = sections(
  FLAKY_SECTIONS,
  `### F-1 ${FLAKY}\n- Cause: shared state.`
);
const STABILIZED = sections(
  ['Fixes', 'Application changes', 'Left unfixed'],
  'F-1 each test makes its own rows.'
);
const STRUCTURE = sections(
  [
    'Pyramid as found',
    'Changes',
    'Removed or merged',
    'Pyramid now',
    'Left as it is',
  ],
  'S-1 (pyramid) validation moved to unit tests.'
);
const SCENARIOS = sections(
  ['Sources', 'Scenarios', 'Defects found', 'Not covered'],
  'SC-1 SC-2 SC-3 SC-4 SC-5. D-1 from SC-1.'
);
const REVIEW_SECTIONS = ['Scope', 'Probes', 'Findings', 'Verdict'];
const REVIEW = sections(
  REVIEW_SECTIONS,
  'P-1 caught. P-2 SURVIVED. P-3 P-4 P-5 caught. W-1 from P-2. W-2 a name.'
);
const STRENGTHENED_SECTIONS = ['Answers', 'Left as it is'];
const STRENGTHENED = sections(
  STRENGTHENED_SECTIONS,
  'W-1 a test at the limit; P-2 now caught. W-2 left: minor.'
);
const VERIFICATION = sections([
  'Stability',
  'Shape',
  'What the suite now catches',
  'Defects for a person',
  'Not done',
]);

const SHIPPED_RUNS = '"runs": 5';
const RUNS = 3;

function install(
  settings: Readonly<Record<string, string>> = {},
  runs = `"runs": ${RUNS}`
): void {
  installFlow(root, findFlow('testing', root), {
    variables: {test_command: COMMAND, test_report: REPORT, ...settings},
  });
  expect(read(LOOP)).toContain(SHIPPED_RUNS);
  write(LOOP, read(LOOP).replaceAll(SHIPPED_RUNS, runs));
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-testing-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
  write('.gitignore', '.lilcaddie/state/\n.suite/\n');
  write(APP, APP_TEXT);
  write('test/suite.mjs', SUITE);
  plan({[STEADY]: 'pass', [FLAKY]: 'flaky'});
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
});

afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function engine(): Engine {
  const session = openProject(root);
  sessions.push(session);
  return session.engine;
}

async function refusal(run: Engine): Promise<string> {
  const advanced = await run.advance();
  if (advanced.outcome === 'concurrent' || advanced.outcome === 'not-active') {
    return advanced.outcome;
  }
  return advanced.results
    .filter(result => !result.pass)
    .map(result => result.message)
    .join(' | ');
}

async function advanceTo(run: Engine, phase: string): Promise<void> {
  const advanced = await run.advance();
  expect(advanced.outcome, JSON.stringify(advanced)).toBe('advanced');
  expect(run.status().phase?.id).toBe(phase);
}

async function surveyed(): Promise<Engine> {
  const run = engine();
  run.startRun('testing', {goal: 'Make the order tests worth trusting'});
  run.setOutput('slug', SLUG);
  write(`${FOLDER}/survey.md`, SURVEY);
  run.addEvidence({kind: 'inventory', summary: '2 unit tests.'});
  await advanceTo(run, 'flaky');
  return run;
}

async function diagnosed(): Promise<Engine> {
  const run = await surveyed();
  write(`${FOLDER}/flaky.md`, FLAKY_DOC);
  run.addEvidence({kind: 'flaky-run', summary: 'Failed 2 of 3 runs.'});
  await advanceTo(run, 'stabilize');
  return run;
}

async function steadied(): Promise<Engine> {
  const run = await diagnosed();
  plan({[STEADY]: 'pass', [FLAKY]: 'pass'});
  write(`${FOLDER}/stabilized.md`, STABILIZED);
  await advanceTo(run, 'structure');
  return run;
}

async function reviewing(): Promise<Engine> {
  const run = await steadied();
  write(`${FOLDER}/structure.md`, STRUCTURE);
  run.addEvidence({kind: 'structure', summary: '11 checks moved down.'});
  await advanceTo(run, 'scenarios');
  write(`${FOLDER}/scenarios.md`, SCENARIOS);
  run.setOutput('defects_found', 1);
  run.addEvidence({kind: 'scenario', summary: '5 scenarios, 1 defect.'});
  await advanceTo(run, 'review');
  return run;
}

async function strengthening(): Promise<Engine> {
  const run = await reviewing();
  write(`${FOLDER}/review.md`, REVIEW);
  run.addEvidence({kind: 'probe', summary: '5 probes, 1 survived.'});
  await advanceTo(run, 'strengthen');
  return run;
}

describe('the testing flow, run', () => {
  beforeEach(() => {
    install();
  });

  it(
    'takes a suite from a flaky test to a steady, reviewed one a person approves, and reports the defect it found',
    async () => {
      const run = await strengthening();

      write(`${FOLDER}/strengthened.md`, STRENGTHENED);
      run.addEvidence({kind: 'probe', summary: 'P-2 repeated: caught.'});
      await advanceTo(run, 'verify');
      write(`${FOLDER}/verification.md`, VERIFICATION);
      run.setOutput('summary', 'One flaky test fixed; one defect found.');
      run.addEvidence({kind: 'verification', summary: '3 of 3 runs passed.'});
      await advanceTo(run, 'ship');

      expect((await run.advance()).outcome).toBe('escalated');
      run.approveRun(undefined, {by: 'chris'});
      expect((await run.advance()).outcome).toBe('completed');
      expect(run.verifyLedger().ok).toBe(true);

      const report = read(`${FOLDER}/report.md`);
      expect(report).toContain('**Defects found in the application:** 1');
      expect(report).toContain('One flaky test fixed; one defect found.');
      expect(read(APP)).toBe(APP_TEXT);
    },
    WHOLE_RUN_TIMEOUT_MS
  );

  it('changes no test while the suite is only being counted', async () => {
    const run = engine();
    run.startRun('testing', {goal: 'Make the order tests worth trusting'});
    run.setOutput('slug', SLUG);
    write(`${FOLDER}/survey.md`, SURVEY);
    run.addEvidence({kind: 'inventory', summary: '2 unit tests.'});
    plan({[STEADY]: 'pass'});

    const said = await refusal(run);

    expect(said).toMatch(/may only change docs\/testing\/\*\*/);
    expect(said).toContain(PLAN);
    expect(run.status().phase?.id).toBe('survey');
  });

  it('runs the suite itself and wants every test it saw change named in the diagnosis', async () => {
    const run = await surveyed();
    write(`${FOLDER}/flaky.md`, sections(FLAKY_SECTIONS, 'None found.'));
    run.addEvidence({kind: 'flaky-run', summary: 'Passed 3 of 3 runs.'});

    const said = await refusal(run);

    expect(said).toContain('1 test(s) changed result between runs');
    expect(said).toContain(`does not name 1 of them: ${FLAKY}`);
    expect(run.status().phase?.id).toBe('flaky');
    expect(JSON.parse(read(`${FOLDER}/proof/flaky.json`))).toMatchObject({
      command: COMMAND,
      runs: RUNS,
      basis: 'report',
      flaky: [FLAKY],
      failing: [],
    });
  });

  it('tells a test that fails every time from one that is flaky, and wants both named', async () => {
    plan({[STEADY]: 'pass', [FLAKY]: 'flaky', [BROKEN]: 'fail'});
    git('commit', '-q', '-am', 'a broken test');
    const run = await surveyed();
    write(`${FOLDER}/flaky.md`, FLAKY_DOC);
    run.addEvidence({kind: 'flaky-run', summary: 'Failed 3 of 3 runs.'});

    const said = await refusal(run);

    expect(said).toContain(`1 failed every time (${BROKEN})`);
    expect(said).toContain(`does not name 1 of them: ${BROKEN}`);

    write(`${FOLDER}/flaky.md`, `${FLAKY_DOC}\nBroken: ${BROKEN}\n`);
    await advanceTo(run, 'stabilize');
  });

  it('does not take a suite for steady while one test still changes between runs', async () => {
    const run = await diagnosed();
    write(`${FOLDER}/stabilized.md`, STABILIZED);

    const said = await refusal(run);

    expect(said).toContain(
      '1 test(s) did not give the same result in every run'
    );
    expect(said).toContain(FLAKY);
    expect(said).toContain('do not retry, skip or wait longer');
    expect(run.status().phase?.id).toBe('stabilize');
  });

  it.each([
    ['skipped', {[STEADY]: 'pass', [FLAKY]: 'skip'}],
    ['deleted', {[STEADY]: 'pass'}],
    ['renamed', {[STEADY]: 'pass', 'orders › lists orders': 'pass'}],
  ] as const)(
    'does not take a flaky test for fixed when it was %s',
    async (_how, tests) => {
      const run = await diagnosed();
      plan(tests);
      write(`${FOLDER}/stabilized.md`, STABILIZED);

      const said = await refusal(run);

      expect(said).toContain(
        `1 test(s) recorded as flaky or failing are not passing in every run now (failed, skipped, renamed or deleted): ${FLAKY}`
      );
      expect(run.status().phase?.id).toBe('stabilize');
    }
  );

  it('wants every flaky test answered, and keeps the diagnosis as it was written', async () => {
    const run = await diagnosed();
    plan({[STEADY]: 'pass', [FLAKY]: 'pass'});
    write(
      `${FOLDER}/stabilized.md`,
      sections(['Fixes', 'Application changes', 'Left unfixed'])
    );
    write(`${FOLDER}/flaky.md`, FLAKY_DOC.replace('shared state', 'the moon'));

    const said = await refusal(run);

    expect(said).toMatch(/does not mention F-1/);
    expect(said).toContain(`${FOLDER}/flaky.md`);
    expect(run.status().phase?.id).toBe('stabilize');
  });

  it('refuses a review that leaves a probe behind in the application', async () => {
    const run = await reviewing();
    write(`${FOLDER}/review.md`, REVIEW);
    run.addEvidence({kind: 'probe', summary: '5 probes, 1 survived.'});
    write(APP, 'export const orders = () => [1];\n');

    const said = await refusal(run);

    expect(said).toMatch(/may only change docs\/testing\/\*\*/);
    expect(said).toContain(APP);
    expect(run.status().phase?.id).toBe('review');
  });

  it('wants five probes that were really made before the tests are called reviewed', async () => {
    const run = await reviewing();
    write(`${FOLDER}/review.md`, sections(REVIEW_SECTIONS, 'P-1 caught.'));

    const said = await refusal(run);

    expect(said).toMatch(/has 1 P item\(s\) and needs at least 5/);
    expect(said).toMatch(/probe/);
    expect(run.status().phase?.id).toBe('review');
  });

  it('wants every weakness the review found answered', async () => {
    const run = await strengthening();
    write(
      `${FOLDER}/strengthened.md`,
      sections(STRENGTHENED_SECTIONS, 'W-1 a test at the limit.')
    );
    run.addEvidence({kind: 'probe', summary: 'P-2 repeated: caught.'});

    expect(await refusal(run)).toMatch(/does not mention W-2/);
    expect(run.status().phase?.id).toBe('strengthen');
  });

  it('sends a suite that turns flaky again back to the diagnosis', async () => {
    const run = await strengthening();
    write(`${FOLDER}/strengthened.md`, STRENGTHENED);
    run.addEvidence({kind: 'probe', summary: 'P-2 repeated: caught.'});
    await advanceTo(run, 'verify');
    write(`${FOLDER}/verification.md`, VERIFICATION);
    run.setOutput('summary', 'One flaky test fixed.');
    run.addEvidence({kind: 'verification', summary: '3 of 3 runs passed.'});
    write(LATER, JSON.stringify({[STEADY]: 'flaky', [FLAKY]: 'pass'}));

    const outcomes: string[] = [];
    while (run.status().phase?.id === 'verify' && outcomes.length < 5) {
      outcomes.push((await run.advance()).outcome);
    }

    expect(outcomes.at(-1)).toBe('goto');
    expect(run.status().phase?.id).toBe('flaky');
  });
});

describe('the testing flow, with a test command that writes no report', () => {
  beforeEach(() => {
    install({test_report: ''});
  });

  it('says a flaky suite is flaky, and that it cannot see which test', async () => {
    const run = engine();
    run.startRun('testing', {goal: 'Make the order tests worth trusting'});
    run.setOutput('slug', SLUG);
    write(`${FOLDER}/survey.md`, SURVEY);
    run.addEvidence({kind: 'inventory', summary: '2 unit tests.'});
    await advanceTo(run, 'flaky');
    write(`${FOLDER}/flaky.md`, FLAKY_DOC);
    run.addEvidence({kind: 'flaky-run', summary: 'Failed 2 of 3 runs.'});

    const advanced = await run.advance();

    expect(advanced.outcome).toBe('advanced');
    expect(JSON.parse(read(`${FOLDER}/proof/flaky.json`))).toMatchObject({
      basis: 'exit-code',
      runs: RUNS,
    });
    write(`${FOLDER}/stabilized.md`, STABILIZED);
    expect(await refusal(run)).toMatch(
      /failed in [12] of 3 runs\. A suite is steady only when every run passes/
    );
  });
});

describe('the testing flow, with its loop file changed', () => {
  it.each([
    [
      `"runs": ${RUNS}`,
      '"runs": 1',
      /"runs" option is 1; it is a whole number/,
    ],
    [
      '"expect": "find"',
      '"expect": "hope"',
      /"expect" option is "hope"; it is "find" or "steady"/,
    ],
  ])('tells a person when %s has become %s', async (from, to, message) => {
    install();
    expect(read(LOOP)).toContain(from);
    write(LOOP, read(LOOP).replaceAll(from, to));
    const run = await surveyed();
    write(`${FOLDER}/flaky.md`, FLAKY_DOC);
    run.addEvidence({kind: 'flaky-run', summary: 'Failed 2 of 3 runs.'});

    const said = await refusal(run);

    expect(said).toMatch(message);
    expect(said).toContain('Stop and tell the user');
  });
});
