import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {toPosix} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

const BUILT_CLI = toPosix(
  fileURLToPath(new URL('../dist/lilcaddie.js', import.meta.url))
);
const OWN_HOOK = '#!/bin/sh\necho kept >> "$1"\n';
const LOOP = {
  name: 'change',
  phases: [{id: 'build', gates: [{type: 'evidence', kind: 'built'}]}],
};

let root: string;
let home: string;

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

const lilcaddie = (...argv: string[]) => runIn(root, argv);

const asAgent = (...argv: string[]) =>
  runIn(root, argv, undefined, undefined, undefined, true);

const hook = (name = 'prepare-commit-msg'): string =>
  path.join(root, '.git', 'hooks', name);

function messageFile(text: string): string {
  const file = path.join(root, '.git', 'COMMIT_EDITMSG');
  fs.writeFileSync(file, text);
  return file;
}

async function startRun(): Promise<string> {
  await lilcaddie('start', 'change');
  const status = await lilcaddie('status', '--json');
  const document: unknown = JSON.parse(status.out);
  const run =
    typeof document === 'object' && document !== null && 'run' in document
      ? document.run
      : undefined;
  const id =
    typeof run === 'object' && run !== null && 'id' in run ? run.id : undefined;
  return typeof id === 'string' ? id : '';
}

const claimsOfLastCommit = (): string =>
  git('log', '-1', '--format=%(trailers:key=LilCaddie-Run,valueonly)');

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-claim-'));
  git('init', '-q', '-b', 'main');
  writeFixture(root, '.lilcaddie/loops/change.json', LOOP);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('lilcaddie claim add', () => {
  it('adds the line naming the live run to the message file', async () => {
    // Arrange
    const run = await startRun();
    const file = messageFile('Fix the thing\n');

    // Act
    const added = await lilcaddie('claim', 'add', file);

    // Assert
    expect(run).toMatch(/^r_/);
    expect(added.code).toBe(EXIT_OK);
    expect(fs.readFileSync(file, 'utf8')).toBe(
      `Fix the thing\n\nLilCaddie-Run: ${run}\n`
    );
  });

  it('adds the line for an agent’s commit too', async () => {
    // Arrange
    const run = await startRun();
    const file = messageFile('Fix the thing\n');

    // Act
    const added = await asAgent('claim', 'add', file);

    // Assert
    expect(added.code).toBe(EXIT_OK);
    expect(fs.readFileSync(file, 'utf8')).toBe(
      `Fix the thing\n\nLilCaddie-Run: ${run}\n`
    );
  });

  it('leaves the message as written while no run is live', async () => {
    // Arrange
    const file = messageFile('Fix the thing\n');

    // Act
    const added = await lilcaddie('claim', 'add', file);

    // Assert
    expect(added.code).toBe(EXIT_OK);
    expect(fs.readFileSync(file, 'utf8')).toBe('Fix the thing\n');
  });

  it('leaves a message that already carries the live run’s line as written', async () => {
    // Arrange
    const run = await startRun();
    const file = messageFile(`Fix the thing\n\nLilCaddie-Run: ${run}\n`);

    // Act
    const added = await lilcaddie('claim', 'add', file);

    // Assert
    expect(added.code).toBe(EXIT_OK);
    expect(fs.readFileSync(file, 'utf8')).toBe(
      `Fix the thing\n\nLilCaddie-Run: ${run}\n`
    );
  });

  it('exits 0 and changes nothing when the file is outside the git folder', async () => {
    // Arrange
    await startRun();
    const outside = path.join(root, 'notes.txt');
    fs.writeFileSync(outside, 'Fix the thing\n');

    // Act
    const added = await lilcaddie('claim', 'add', outside);

    // Assert
    expect(added.code).toBe(EXIT_OK);
    expect(fs.readFileSync(outside, 'utf8')).toBe('Fix the thing\n');
  });

  it('exits 0 when no file is named', async () => {
    // Act
    const added = await lilcaddie('claim', 'add');

    // Assert
    expect(added.code).toBe(EXIT_OK);
  });

  it('exits 0 where there is no lilcaddie project at all', async () => {
    // Arrange
    fs.rmSync(path.join(root, '.lilcaddie'), {recursive: true, force: true});
    const file = messageFile('Fix the thing\n');

    // Act
    const added = await lilcaddie('claim', 'add', file);

    // Assert
    expect(added.code).toBe(EXIT_OK);
    expect(fs.readFileSync(file, 'utf8')).toBe('Fix the thing\n');
  });
});

describe('lilcaddie claim on and off', () => {
  it('makes each commit made while a run is live name that run', async () => {
    // Arrange
    await lilcaddie('claim', 'on', '--command', `node "${BUILT_CLI}"`);
    const run = await startRun();

    // Act
    git('commit', '-q', '--allow-empty', '-m', 'Fix the thing');

    // Assert
    expect(run).toMatch(/^r_/);
    expect(claimsOfLastCommit()).toBe(run);
  });

  it('leaves a commit made while no run is live as written', async () => {
    // Arrange
    await lilcaddie('claim', 'on', '--command', `node "${BUILT_CLI}"`);

    // Act
    git('commit', '-q', '--allow-empty', '-m', 'Fix the thing');

    // Assert
    expect(git('log', '-1', '--format=%B')).toBe('Fix the thing');
    expect(fs.existsSync(hook())).toBe(true);
  });

  it('says what it wrote and how to take it out', async () => {
    // Act
    const on = await lilcaddie('claim', 'on');

    // Assert
    expect(on.code).toBe(EXIT_OK);
    expect(on.out).toContain('prepare-commit-msg');
    expect(on.out).toContain('lilcaddie claim off');
    expect(fs.existsSync(hook())).toBe(true);
  });

  it('refuses an agent that turns claiming on, with nothing changed', async () => {
    // Act
    const on = await asAgent('claim', 'on');

    // Assert
    expect(on.code).toBe(EXIT_ERROR);
    expect(on.err).toContain('is for a person');
    expect(fs.existsSync(hook())).toBe(false);
  });

  it('refuses an agent that turns claiming off, with nothing changed', async () => {
    // Arrange
    await lilcaddie('claim', 'on');
    const written = fs.readFileSync(hook(), 'utf8');

    // Act
    const off = await asAgent('claim', 'off');

    // Assert
    expect(off.code).toBe(EXIT_ERROR);
    expect(off.err).toContain('is for a person');
    expect(fs.readFileSync(hook(), 'utf8')).toBe(written);
  });

  it('removes what it added and puts the repository’s own step back', async () => {
    // Arrange
    fs.mkdirSync(path.dirname(hook()), {recursive: true});
    fs.writeFileSync(hook(), OWN_HOOK, {mode: 0o755});
    await lilcaddie('claim', 'on');

    // Act
    const off = await lilcaddie('claim', 'off');

    // Assert
    expect(off.code).toBe(EXIT_OK);
    expect(fs.readFileSync(hook(), 'utf8')).toBe(OWN_HOOK);
    expect(fs.existsSync(hook('prepare-commit-msg.before-lilcaddie'))).toBe(
      false
    );
  });

  it('refuses where the repository keeps its hooks in a tracked folder, with nothing written', async () => {
    // Arrange
    fs.mkdirSync(path.join(root, '.husky'));
    git('config', 'core.hooksPath', '.husky');

    // Act
    const on = await lilcaddie('claim', 'on');

    // Assert
    expect(on.code).toBe(EXIT_ERROR);
    expect(on.err).toContain('claim add');
    expect(fs.readdirSync(path.join(root, '.husky'))).toEqual([]);
  });
});
