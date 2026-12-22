import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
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

/** The payload of each `run.started` in the record of the checkout at a folder, oldest first. */
function startsIn(folder: string): unknown[] {
  const session = openProject(folder);
  try {
    return session.engine
      .queryLedger({kind: 'run.started'})
      .events.map(event => event.payload);
  } finally {
    session.close();
  }
}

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

  it('with --ticket, records the key with the start of the run in the new checkout', async () => {
    // Arrange
    const folder = path.join(base, 'app.second');
    const argv = [...START, '--ticket', 'T-12'];

    // Act
    const result = await runIn(root, argv);

    // Assert
    expect(result.code, result.err).toBe(EXIT_OK);
    expect(startsIn(folder)).toHaveLength(1);
    expect(startsIn(folder)[0]).toHaveProperty('ticket', 'T-12');
  });

  it('with --ticket, shows the key in the status of the new checkout, on the line after the goal', async () => {
    // Arrange
    const folder = path.join(base, 'app.second');
    await runIn(root, [...START, '--ticket', 'T-12']);

    // Act
    const there = await runIn(folder, ['status']);

    // Assert
    expect(there.out).toContain(
      '**Goal:** Write the notes\n**Ticket:** T-12\n'
    );
  });

  it('with a --ticket that is not a ticket’s key, refuses, says so and makes no checkout and no branch', async () => {
    // Arrange
    const argv = [...START, '--ticket', '12'];

    // Act
    const result = await runIn(root, argv);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('"12" is not a ticket\'s key.');
    expect(result.err).not.toContain('usage:');
    expect(fs.existsSync(path.join(base, 'app.second'))).toBe(false);
    expect(git('branch', '--list', 'run/second')).toBe('');
  });

  it('with an empty --ticket, refuses it as not a ticket’s key and makes no checkout, no branch and no run', async () => {
    // Arrange
    const argv = [...START, '--ticket', ''];

    // Act
    const result = await runIn(root, argv);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('"" is not a ticket\'s key.');
    expect(result.err).not.toContain('usage:');
    expect(fs.existsSync(path.join(base, 'app.second'))).toBe(false);
    expect(git('branch', '--list', 'run/second')).toBe('');
    expect(startsIn(root)).toEqual([]);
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
