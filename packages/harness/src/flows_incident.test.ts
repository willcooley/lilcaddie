import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject, type Engine, type OpenProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  printFile,
  writeFixture,
} from '@lilcaddie/testing';

import {findFlow, installFlow} from './flows.js';

allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));

const SLUG = 'checkout-500s';
const FOLDER = `docs/incidents/${SLUG}`;
const doc = (name: string, body: string): void => {
  write(`${FOLDER}/${name}.md`, body);
};
const sections = (names: readonly string[], extra = ''): string =>
  `${names.map(name => `## ${name}\nSomething true about ${name}.\n`).join('\n')}\n${extra}\n`;

const INCIDENT = sections(
  ['Symptom', 'Impact', 'Timeline', 'Expected behaviour', 'Severity'],
  '- AC-1 the checkout page answers 200 with the cart'
);
const CONTAINMENT = sections(['Options', 'Chosen', 'State now', 'To undo']);
const EVIDENCE = ['Observations', 'Recent changes', 'Works and fails'];
const OBSERVED = sections(
  [...EVIDENCE, 'Not yet known'],
  '- E-1 the log line\n- E-2 the first failure\n- E-3 the merge at 09:05'
);
const HYPOTHESES = ['Hypotheses', 'Tests', 'Ruled out', 'Leading cause'];
const EXPLAINED = sections(
  HYPOTHESES,
  '- H-1 the change to loadCart\n- H-2 the session store under load'
);
const ROOT_CAUSE = ['Cause', 'Trigger', 'Why it was not caught', 'Where else'];
const POSTMORTEM = [
  'Summary',
  'Timeline',
  'Root cause',
  'What went well',
  'What went badly',
  'Follow-ups',
];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-incident-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
  installFlow(root, findFlow('incident', root), {
    variables: {
      test_command: printFile('GREEN'),
      test_report: '',
      integration_command: printFile('END_TO_END'),
      integration_report: '',
    },
  });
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
  expect(
    advanced.outcome,
    advanced.outcome === 'concurrent' || advanced.outcome === 'not-active'
      ? advanced.outcome
      : advanced.results
          .filter(result => !result.pass)
          .map(result => `${result.gate}: ${result.message}`)
          .join('\n')
  ).toBe('advanced');
  expect(run.status().phase?.id).toBe(phase);
}

async function triaged(ongoing: boolean): Promise<Engine> {
  const run = engine();
  run.startRun('incident', {goal: 'Checkout answers 500 for saved carts'});
  run.setOutput('slug', SLUG);
  doc('incident', INCIDENT);
  run.setOutput('severity', 'critical');
  run.setOutput('ongoing', ongoing);
  await advanceTo(run, 'contain');
  return run;
}

async function contained(): Promise<Engine> {
  const run = await triaged(false);
  run.addEvidence({kind: 'containment', summary: 'Not ongoing.'});
  await advanceTo(run, 'evidence');
  return run;
}

async function observed(): Promise<Engine> {
  const run = await contained();
  doc('evidence', OBSERVED);
  run.addEvidence({kind: 'investigation', summary: 'read the log'});
  await advanceTo(run, 'hypotheses');
  return run;
}

async function explained(): Promise<Engine> {
  const run = await observed();
  doc('hypotheses', EXPLAINED);
  run.addEvidence({kind: 'hypothesis-test', summary: 'H-1 held, H-2 did not'});
  await advanceTo(run, 'reproduce');
  return run;
}

function reproduction(run: Engine): void {
  write('src/cart.test.js', 'test("AC-1 an old cart loads", () => {});\n');
  doc('tests', sections(['Reproduction', 'Observed failure'], 'AC-1'));
  run.addEvidence({kind: 'reproduction', summary: 'the new test fails'});
}

async function reproduced(): Promise<Engine> {
  const run = await explained();
  reproduction(run);
  await advanceTo(run, 'root-cause');
  return run;
}

async function caused(): Promise<Engine> {
  const run = await reproduced();
  doc('root-cause', sections(ROOT_CAUSE, 'H-1 confirmed; H-2 ruled out.'));
  run.addEvidence({kind: 'investigation', summary: 'followed the value back'});
  await advanceTo(run, 'fix');
  return run;
}

describe('the incident flow, run', () => {
  it('takes an outage that is still happening from triage to a person’s approval', async () => {
    const run = await triaged(true);

    run.addEvidence({kind: 'containment', summary: 'reverted a1b2c3d'});
    expect(await refusal(run)).toMatch(/containment\.md does not exist/);
    doc('containment', CONTAINMENT);
    await advanceTo(run, 'evidence');

    doc('evidence', OBSERVED);
    run.addEvidence({kind: 'investigation', summary: 'read the log'});
    await advanceTo(run, 'hypotheses');

    doc('hypotheses', EXPLAINED);
    run.addEvidence({kind: 'hypothesis-test', summary: 'H-1 held'});
    await advanceTo(run, 'reproduce');

    reproduction(run);
    await advanceTo(run, 'root-cause');

    doc('root-cause', sections(ROOT_CAUSE, 'H-1 confirmed; H-2 ruled out.'));
    run.addEvidence({kind: 'investigation', summary: 'followed the value'});
    await advanceTo(run, 'fix');

    write('src/cart.js', 'export const loadCart = () => ({items: []});\n');
    write('GREEN', 'tests pass\n');
    run.addEvidence({kind: 'test-run', summary: 'all pass'});
    run.setOutput('summary', 'Old carts load with an empty item list.');
    await advanceTo(run, 'verify');

    doc(
      'verification',
      sections(
        ['Symptom rechecked', 'Containment', 'Regression checks'],
        'AC-1 met.'
      )
    );
    run.addEvidence({kind: 'verification', summary: 'opened the page'});
    expect(await refusal(run)).toMatch(/END_TO_END/);
    write('END_TO_END', 'integration tests pass\n');
    await advanceTo(run, 'postmortem');

    doc('postmortem', sections(POSTMORTEM, '- FU-1 a fixture of an old cart'));
    expect((await run.advance()).outcome).toBe('escalated');
    run.approveRun(undefined, {by: 'chris'});
    expect((await run.advance()).outcome).toBe('completed');
    expect(run.verifyLedger().ok).toBe(true);

    const report = read(`${FOLDER}/report.md`);
    expect(report).toContain('**Severity:** critical');
    expect(report).toContain('**Ongoing when reported:** true');
    expect(report).toContain('Old carts load with an empty item list.');
  });

  it('wants the incident stated before anything else: every section and a numbered criterion', async () => {
    const run = engine();
    run.startRun('incident', {goal: 'Checkout is down'});
    run.setOutput('slug', SLUG);
    doc('incident', '## Symptom\n500 on checkout.\n');

    const said = await refusal(run);

    expect(said).toMatch(/## Timeline/);
    expect(said).toMatch(/AC-1/);
    expect(run.status().phase?.id).toBe('triage');
  });

  it('stands the containment down when nothing is happening any more, on a record saying so', async () => {
    const run = await triaged(false);

    expect(await refusal(run)).toMatch(/containment/);
    run.addEvidence({kind: 'containment', summary: 'Not ongoing.'});
    await advanceTo(run, 'evidence');

    expect(exists(`${FOLDER}/containment.md`)).toBe(false);
  });

  it('wants three observations before any explanation', async () => {
    const run = await contained();
    doc('evidence', sections([...EVIDENCE, 'Not yet known'], '- E-1 one line'));
    run.addEvidence({kind: 'investigation', summary: 'read the log'});

    expect(await refusal(run)).toMatch(
      /has 1 E item\(s\) and needs at least 3/
    );
  });

  it('wants more than one explanation', async () => {
    const run = await observed();
    doc('hypotheses', sections(HYPOTHESES, '- H-1 the only idea'));
    run.addEvidence({kind: 'hypothesis-test', summary: 'H-1 held'});

    expect(await refusal(run)).toMatch(
      /has 1 H item\(s\) and needs at least 2/
    );
  });

  it('sends an explanation that cannot be made to fail back to the hypotheses', async () => {
    const run = await explained();
    reproduction(run);
    write('GREEN', 'tests pass\n');

    expect(await refusal(run)).toMatch(/passes, but the work is not done yet/);
    expect(await refusal(run)).toMatch(/passes, but the work is not done yet/);
    await run.advance();

    expect(run.status().phase?.id).toBe('hypotheses');
  });

  it('wants every hypothesis answered where the cause is written', async () => {
    const run = await reproduced();
    doc('root-cause', sections(ROOT_CAUSE, 'H-1 confirmed.'));
    run.addEvidence({kind: 'investigation', summary: 'followed the value'});

    expect(await refusal(run)).toMatch(/does not mention H-2/);
  });

  it('keeps the tests that reproduce it as they were while it is fixed', async () => {
    const run = await caused();
    write(
      'src/cart.test.js',
      'test.skip("AC-1 an old cart loads", () => {});\n'
    );
    write('GREEN', 'tests pass\n');
    run.addEvidence({kind: 'test-run', summary: 'all pass'});
    run.setOutput('summary', 'Skipped the test.');

    expect(await refusal(run)).toMatch(
      /protected in phase "fix".*src\/cart\.test\.js/
    );
  });

  it('wants the suite passing before the fix counts', async () => {
    const run = await caused();
    run.addEvidence({kind: 'test-run', summary: 'ran it'});
    run.setOutput('summary', 'Changed loadCart.');

    expect(await refusal(run)).toMatch(/Fix the code, not the tests/);
    expect(run.status().phase?.id).toBe('fix');
  });
});
