import {execFileSync} from 'node:child_process';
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

const SLUG = 'plus-sign-login';
const CHANGE = [
  '## What changes',
  'Emails with a plus sign log in. src/login.js.',
  '',
  '## Why',
  'People who use plus addressing cannot sign in.',
  '',
  '## Done when',
  '- AC-1 a+b@example.com logs in.',
  '',
].join('\n');

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-quick-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
  installFlow(root, findFlow('quick', root), {
    variables: {
      test_command: printFile('GREEN'),
      test_report: '',
      sast_command: printFile('CLEAN'),
      sca_command: printFile('CLEAN'),
      secrets_command: printFile('CLEAN'),
    },
  });
  write('.gitignore', '.lilcaddie/state/\n');
  write('src/login.js', 'export const login = () => false;\n');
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

async function planned(): Promise<Engine> {
  const run = engine();
  run.startRun('quick', {goal: 'Emails with a plus sign cannot log in'});
  run.setOutput('slug', SLUG);
  write(`docs/changes/${SLUG}/change.md`, CHANGE);
  expect((await run.advance()).outcome).toBe('advanced');
  expect(run.status().phase?.id).toBe('build');
  return run;
}

describe('the quick flow, run', () => {
  it('takes a small change from one page to a person’s approval', async () => {
    const run = await planned();

    write('src/login.js', 'export const login = () => true;\n');
    write('src/login.test.js', 'test("AC-1", () => {});\n');
    write('GREEN', 'tests pass\n');
    expect((await run.advance()).outcome).toBe('advanced');
    expect(run.status().phase?.id).toBe('check');

    write('CLEAN', 'no findings\n');
    run.addEvidence({kind: 'checked', summary: 'Read the diff of login.js.'});
    expect((await run.advance()).outcome).toBe('advanced');
    expect(run.status().phase?.id).toBe('ship');

    expect((await run.advance()).outcome).toBe('escalated');
    run.approveRun(undefined, {by: 'chris'});
    expect((await run.advance()).outcome).toBe('completed');
    expect(run.verifyLedger().ok).toBe(true);
  });

  it('wants the page complete before any code: sections and a numbered criterion', async () => {
    const run = engine();
    run.startRun('quick', {goal: 'A change'});
    run.setOutput('slug', SLUG);
    write(`docs/changes/${SLUG}/change.md`, '## What changes\nA thing.\n');

    const said = await refusal(run);

    expect(said).toMatch(/## Why/);
    expect(said).toMatch(/AC-1/);
    expect(run.status().phase?.id).toBe('plan');
  });

  it('stops a change that reaches what is installed, whatever its size', async () => {
    const run = await planned();
    write('GREEN', 'tests pass\n');
    write('package.json', '{"dependencies": {"left-pad": "1.0.0"}}\n');

    const said = await refusal(run);

    expect(said).toMatch(/This change touches package\.json/);
    expect(said).toMatch(/start the full flow/);
    expect(run.status().phase?.id).toBe('build');
  });

  it('stops a change that touches more files than a small change does', async () => {
    const run = await planned();
    write('GREEN', 'tests pass\n');
    for (let index = 0; index < 11; index++) {
      write(`src/part${index}.js`, `export const part${index} = ${index};\n`);
    }

    expect(await refusal(run)).toMatch(/touches 12 files; a short change/);
  });

  it('stops a change that stays small in each phase and outgrows the flow across them', async () => {
    // Arrange: nine files in the build phase, then three more in the check phase.
    const run = await planned();
    write('GREEN', 'tests pass\n');
    for (let index = 0; index < 8; index++) {
      write(`src/part${index}.js`, `export const part${index} = ${index};\n`);
    }
    expect((await run.advance()).outcome).toBe('advanced');
    expect(run.status().phase?.id).toBe('check');
    write('CLEAN', 'no findings\n');
    write('src/late1.js', 'export const late1 = 1;\n');
    write('src/late2.js', 'export const late2 = 2;\n');
    run.addEvidence({kind: 'checked', summary: 'Read the diff.'});

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toMatch(/touches 12 files; a short change touches at most 10/);
    expect(run.status().phase?.id).toBe('check');
  });

  it('says of a change within its size that the count is of the whole run', async () => {
    // Arrange
    const run = await planned();
    write('src/login.js', 'export const login = () => true;\n');
    write('GREEN', 'tests pass\n');

    // Act
    const advanced = await run.advance();

    // Assert
    expect(advanced.outcome).toBe('advanced');
    const size =
      advanced.outcome === 'advanced'
        ? advanced.results.find(result => result.gate === 'custom:change-size')
        : undefined;
    expect(size?.message).toBe(
      '2 file(s) changed since the run began, at most 10 allowed, and none of them sensitive.'
    );
  });

  it('does not count the page the change writes about itself', async () => {
    const run = await planned();
    write('GREEN', 'tests pass\n');
    write(`docs/changes/${SLUG}/notes.md`, 'A note.\n');
    for (let index = 0; index < 9; index++) {
      write(`src/part${index}.js`, `export const part${index} = ${index};\n`);
    }

    expect((await run.advance()).outcome).toBe('advanced');
  });

  it('keeps the scanners: a finding sends the work back, it does not pass', async () => {
    const run = await planned();
    write('src/login.js', 'export const login = () => true;\n');
    write('GREEN', 'tests pass\n');
    await run.advance();
    run.addEvidence({kind: 'checked', summary: 'Read the diff.'});

    expect(await refusal(run)).toMatch(/semgrep|trivy|gitleaks/);
    expect(run.status().phase?.id).toBe('check');
  });

  it('cannot tell the size outside git, and says so instead of passing', async () => {
    fs.rmSync(path.join(root, '.git'), {recursive: true, force: true});
    const run = await planned();
    write('GREEN', 'tests pass\n');

    const advanced = await run.advance();

    expect(advanced.outcome).toBe('escalated');
    expect(await refusal(run)).toBe('not-active');
  });
});
