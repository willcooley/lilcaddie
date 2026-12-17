import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError, type LilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import type * as worktree from '../orchestrator/worktree.js';
import {startBeside} from './beside.js';

// The clean-up is stood in for by one that fails, as it does when a file in the new folder is held open.
vi.mock('../orchestrator/worktree.js', async importOriginal => ({
  ...(await importOriginal<typeof worktree>()),
  removeWorktree: (): void => {
    throw new Error('The folder is in use.');
  },
}));

allowLongTests();

let base: string;
let root: string;
let home: string;

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-beside-left-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write', gates: [{type: 'evidence', kind: 'written'}]}],
  });
  writeFixture(root, '.lilcaddie/loops/reported.json', {
    name: 'reported',
    phases: [{id: 'report', artifacts: ['missing-template']}],
  });
  writeFixture(root, '.gitignore', '.lilcaddie/\n');
  writeFixture(root, 'README.md', 'An app.\n');
  const git = (...args: string[]): void => {
    execFileSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.invalid',
        ...args,
      ],
      {cwd: root, stdio: 'ignore'}
    );
  };
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

async function failureOf(act: () => unknown): Promise<LilCaddieError> {
  try {
    await act();
  } catch (error) {
    if (isLilCaddieError(error)) return error;
    throw error;
  }
  throw new Error('It was not refused.');
}

describe('a checkout that cannot be taken away again', () => {
  it('still says why the run could not be started, not why the folder could not be removed', async () => {
    // Arrange
    const options = {loop: 'notes', goal: 'Write the notes', name: 'second'};

    // Act
    const failure = await failureOf(() => startBeside(root, options));

    // Assert
    expect(failure.code).toBe('E_INVALID_DEFINITION');
    expect(failure.message).not.toContain('The folder is in use.');
  });

  it('says which folder and which branch were left, and how to remove them', async () => {
    // Arrange
    const options = {loop: 'notes', goal: 'Write the notes', name: 'second'};

    // Act
    const failure = await failureOf(() => startBeside(root, options));

    // Assert
    expect(failure.message).toContain('app.second');
    expect(failure.hint).toContain('git worktree remove --force');
    expect(failure.hint).toContain('git branch -D run/second');
  });
});
