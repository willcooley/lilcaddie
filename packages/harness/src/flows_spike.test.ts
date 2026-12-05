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

const SLUG = 'offline-sync';
const FOLDER = `docs/spikes/${SLUG}`;
const APP = 'src/orders.js';

const sections = (names: readonly string[], body = 'Written.'): string =>
  names.map(name => `## ${name}\n${body}\n`).join('\n');

const QUESTION = [
  '## Proposal',
  'Orders can be read with no connection.',
  '',
  '## Questions',
  '- Q-1 Can the order list be kept on the device?',
  '- Q-2 What else reads the order list?',
  '',
  '## What would settle each',
  '- Q-1: a script that stores and reads 10,000 orders.',
  '- Q-2: the list of callers.',
  '',
  '## Out of scope',
  'Writing orders offline.',
  '',
].join('\n');

const INVESTIGATION = sections([
  'How it works today',
  'Relevant code',
  'Constraints',
  'Unknowns',
]);

const RESEARCH = sections(
  ['Question', 'Options', 'Comparison', 'Recommendation', 'Sources'],
  '- OPT-1 by hand\n- OPT-2 a package\nhttps://example.com/a https://example.com/b'
);

const EXPERIMENTS = [
  '## Experiments',
  '### E-1 [Q-1] Store and read 10,000 orders',
  '- Result: 40 ms.',
  '',
  '## Not tried',
  '- Q-2: answered by the investigation.',
  '',
].join('\n');

const IMPACT = sections([
  'Files and modules touched',
  'Behaviour that changes',
  'Risks',
  'Data and migrations',
  'Rollback',
]);

const FINDINGS_SECTIONS = [
  'Answers',
  'Feasibility',
  'Issues',
  'Impact and effort',
  'Recommendation',
  'Not established',
  'Next step',
];
const FINDINGS = sections(
  FINDINGS_SECTIONS,
  'Q-1 yes (E-1). Q-2 one caller. OPT-1 recommended, OPT-2 ruled out.'
);

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-spike-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
  installFlow(root, findFlow('spike', root));
  write('.gitignore', '.lilcaddie/state/\n');
  write(APP, 'export const orders = () => [];\n');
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

async function asked(): Promise<Engine> {
  const run = engine();
  run.startRun('spike', {goal: 'Could orders be read offline?'});
  run.setOutput('slug', SLUG);
  write(`${FOLDER}/question.md`, QUESTION);
  await advanceTo(run, 'investigate');
  return run;
}

async function researched(): Promise<Engine> {
  const run = await asked();
  write(`${FOLDER}/investigation.md`, INVESTIGATION);
  run.addEvidence({kind: 'investigation', summary: 'Read src/orders.js.'});
  await advanceTo(run, 'research');
  write(`${FOLDER}/research.md`, RESEARCH);
  run.addEvidence({kind: 'research', summary: 'Two pages read.'});
  await advanceTo(run, 'experiment');
  return run;
}

async function analysed(): Promise<Engine> {
  const run = await researched();
  write(`${FOLDER}/experiments.md`, EXPERIMENTS);
  write(`${FOLDER}/prototype/store.mjs`, 'console.log("40 ms");\n');
  run.addEvidence({kind: 'experiment', summary: 'E-1: 40 ms.'});
  await advanceTo(run, 'impact');
  write(`${FOLDER}/impact.md`, IMPACT);
  run.setOutput('risk', 'low');
  await advanceTo(run, 'findings');
  return run;
}

describe('the spike flow, run', () => {
  it(
    'takes new work from its questions to findings a person accepts, building nothing',
    async () => {
      const run = await analysed();

      write(`${FOLDER}/findings.md`, FINDINGS);
      run.setOutput('verdict', 'go');
      run.setOutput('summary', 'Orders fit on the device: 40 ms for 10,000.');
      await advanceTo(run, 'decide');

      expect((await run.advance()).outcome).toBe('escalated');
      run.approveRun(undefined, {by: 'chris'});
      expect((await run.advance()).outcome).toBe('completed');
      expect(run.verifyLedger().ok).toBe(true);

      const report = read(`${FOLDER}/report.md`);
      expect(report).toContain('**Verdict:** go · **Risk if built:** low');
      expect(report).toContain('Orders fit on the device');
      expect(read(APP)).toBe('export const orders = () => [];\n');
    },
    WHOLE_RUN_TIMEOUT_MS
  );

  it('wants questions evidence can answer, numbered, before anything is looked into', async () => {
    const run = engine();
    run.startRun('spike', {goal: 'Could orders be read offline?'});
    run.setOutput('slug', SLUG);
    write(`${FOLDER}/question.md`, '## Proposal\nOffline orders.\n');

    const said = await refusal(run);

    expect(said).toMatch(/## Questions/);
    expect(said).toMatch(/Q-1/);
    expect(run.status().phase?.id).toBe('question');
  });

  it('refuses a change to the application: a spike writes only in its own folder', async () => {
    const run = await researched();
    write(`${FOLDER}/experiments.md`, EXPERIMENTS);
    run.addEvidence({kind: 'experiment', summary: 'E-1: 40 ms.'});
    write(APP, 'export const orders = () => cached();\n');

    const said = await refusal(run);

    expect(said).toMatch(/may only change docs\/spikes\/\*\*/);
    expect(said).toContain(APP);
    expect(run.status().phase?.id).toBe('experiment');
  });

  it('keeps the questions as they were asked once the looking has begun', async () => {
    const run = await asked();
    write(`${FOLDER}/investigation.md`, INVESTIGATION);
    run.addEvidence({kind: 'investigation', summary: 'Read src/orders.js.'});
    write(`${FOLDER}/question.md`, QUESTION.replace('- Q-2', '- Q-9'));

    expect(await refusal(run)).toContain(`${FOLDER}/question.md`);
    expect(run.status().phase?.id).toBe('investigate');
  });

  it('wants every question tried or said to be left, and real output for what was tried', async () => {
    const run = await researched();
    write(
      `${FOLDER}/experiments.md`,
      EXPERIMENTS.replace('- Q-2: answered by the investigation.', 'Nothing.')
    );

    const said = await refusal(run);

    expect(said).toMatch(/does not mention Q-2/);
    expect(said).toMatch(/experiment/);
    expect(run.status().phase?.id).toBe('experiment');
  });

  it('wants the findings to answer every question and every option', async () => {
    const run = await analysed();
    write(
      `${FOLDER}/findings.md`,
      sections(FINDINGS_SECTIONS, 'Q-1 yes. OPT-1 recommended.')
    );
    run.setOutput('verdict', 'go-with-changes');
    run.setOutput('summary', 'It can be done.');

    const said = await refusal(run);

    expect(said).toMatch(/does not mention Q-2/);
    expect(said).toMatch(/does not mention OPT-2/);
    expect(run.status().phase?.id).toBe('findings');
  });

  it('takes only a verdict it knows', async () => {
    const run = await analysed();

    expect(() => {
      run.setOutput('verdict', 'probably');
    }).toThrow();
    for (const verdict of ['go', 'go-with-changes', 'no-go', 'inconclusive']) {
      run.setOutput('verdict', verdict);
    }
  });

  it('cannot hold itself to its folder outside git, and says so instead of passing', async () => {
    fs.rmSync(path.join(root, '.git'), {recursive: true, force: true});
    const run = engine();
    run.startRun('spike', {goal: 'Could orders be read offline?'});
    run.setOutput('slug', SLUG);
    write(`${FOLDER}/question.md`, QUESTION);

    const advanced = await run.advance();

    expect(advanced.outcome).toBe('escalated');
    expect(run.status().phase?.id).toBe('question');
  });
});
