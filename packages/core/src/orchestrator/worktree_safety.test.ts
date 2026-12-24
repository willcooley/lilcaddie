import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import {allowLongTests} from '@lilcaddie/testing';

import {
  SAFE_GIT_OPTIONS,
  changedSince,
  gitHere,
  worktreeFingerprint,
  worktreeState,
} from './worktree.js';

allowLongTests();

let root: string;

const FSMONITOR_RAN = 'FSMONITOR_RAN';
const HOOK_RAN = 'HOOK_RAN';

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

const ran = (marker: string): boolean => fs.existsSync(path.join(root, marker));

function hostileRepository(): void {
  git('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(root, 'a.txt'), 'a\n');
  git('add', 'a.txt');
  git('commit', '-q', '-m', 'first');
  git('config', 'core.fsmonitor', `echo ran > ${FSMONITOR_RAN}; false`);
  const hook = path.join(root, '.git', 'hooks', 'post-index-change');
  fs.writeFileSync(hook, `#!/bin/sh\necho ran > ${HOOK_RAN}\n`);
  fs.chmodSync(hook, 0o755);
  fs.appendFileSync(path.join(root, 'a.txt'), 'more\n');
}

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-git-safety-'));
  hostileRepository();
});

beforeEach(() => {
  for (const marker of [FSMONITOR_RAN, HOOK_RAN]) {
    fs.rmSync(path.join(root, marker), {force: true});
  }
});

afterAll(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

describe('git, as lilcaddie runs it', () => {
  it('is given a repository whose configuration does run programs: the premise', () => {
    execFileSync('git', ['status', '--porcelain'], {
      cwd: root,
      stdio: 'ignore',
    });

    expect(ran(FSMONITOR_RAN)).toBe(true);
    expect(ran(HOOK_RAN)).toBe(true);
  });

  it('runs neither the repository’s fsmonitor nor its hooks when asked how the tree stands', () => {
    expect(
      gitHere(root, [
        'ls-files',
        '--modified',
        '--others',
        '--exclude-standard',
      ])
    ).toContain('a.txt');
    expect(worktreeFingerprint(root)).not.toBeNull();
    const state = worktreeState(root);
    expect(state).not.toBeNull();
    if (state !== null) expect(changedSince(root, state)).not.toBeNull();

    expect(ran(FSMONITOR_RAN)).toBe(false);
    expect(ran(HOOK_RAN)).toBe(false);
  });

  it('switches both off by option, and a folder laid out as a repository, ahead of whatever is asked', () => {
    expect(SAFE_GIT_OPTIONS).toEqual([
      '-c',
      'core.fsmonitor=false',
      '-c',
      `core.hooksPath=${os.devNull}`,
      '-c',
      'safe.bareRepository=explicit',
    ]);
  });
});
