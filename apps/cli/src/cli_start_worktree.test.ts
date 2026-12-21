import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let base: string;
let root: string;
let home: string;

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-beside-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write', gates: [{type: 'evidence', kind: 'written'}]}],
  });
  writeFixture(root, '.gitignore', '.lilcaddie/\n');
  writeFixture(root, 'README.md', 'An app.\n');
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const START = [
  'start',
  'notes',
  '--goal',
  'Write the notes',
  '--worktree',
  'second',
];

describe('lilcaddie start --worktree', () => {
  it('prints the new checkout’s folder, its branch and the run’s id', async () => {
    // Arrange
    const folder = path.join(base, 'app.second');

    // Act
    const result = await runIn(root, START);

    // Assert
    expect(result.code, result.err).toBe(EXIT_OK);
    expect(result.out).toContain(folder);
    expect(result.out).toContain('run/second');
    expect(result.out).toMatch(/\br_[a-z0-9]{8,32}\b/);
  });

  it('starts the run in the new checkout, and none in the folder it was typed in', async () => {
    // Arrange
    const folder = path.join(base, 'app.second');

    // Act
    await runIn(root, START);

    // Assert
    const there = await runIn(folder, ['status']);
    expect(there.out).toContain('notes');
    expect(there.out).toContain('Write the notes');
    const here = await runIn(root, ['status']);
    expect(here.out).toContain('no run');
  });

  it('with no loop named, starts `quick` in the new checkout and says so', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/quick.json', {
      name: 'quick',
      phases: [{id: 'plan', gates: [{type: 'evidence', kind: 'planned'}]}],
    });
    const folder = path.join(base, 'app.second');

    // Act
    const result = await runIn(root, [
      'start',
      '--goal',
      'Fix the typo',
      '--worktree',
      'second',
    ]);

    // Assert
    expect(result.code, result.err).toBe(EXIT_OK);
    expect(result.out).toContain('No loop was named: starting `quick`');
    const there = await runIn(folder, ['status']);
    expect(there.out).toContain('quick · phase 1/1: plan');
    expect(there.out).toContain('Fix the typo');
  });

  it('with no loop named and no `quick` loop, refuses, says how to install it and makes no checkout', async () => {
    // Arrange
    const folder = path.join(base, 'app.second');

    // Act
    const result = await runIn(root, [
      'start',
      '--goal',
      'Fix the typo',
      '--worktree',
      'second',
    ]);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain(
      'No loop was named, and this project has no `quick` loop'
    );
    expect(result.err).toContain('lilcaddie flow install quick');
    expect(fs.existsSync(folder)).toBe(false);
  });

  it('is refused where nobody is at a terminal, making no checkout and no branch', async () => {
    // Arrange
    const unattended = true;

    // Act
    const result = await runIn(
      root,
      START,
      undefined,
      undefined,
      undefined,
      unattended
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/is for a person/);
    expect(fs.existsSync(path.join(base, 'app.second'))).toBe(false);
    expect(git('branch', '--list', 'run/second')).toBe('');
  });
});
