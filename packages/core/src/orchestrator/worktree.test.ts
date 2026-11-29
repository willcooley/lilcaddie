import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {allowLongTests} from '@looprig/testing';

import {listGitWorktrees} from './worktree.js';

// Each test builds real repositories with git.
allowLongTests();

let base: string;
let root: string;

function git(cwd: string, ...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd, stdio: 'ignore'}
  );
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-worktrees-'));
  root = path.join(base, 'app');
  fs.mkdirSync(root);
});

afterEach(() => {
  fs.rmSync(base, {recursive: true, force: true});
});

describe('listGitWorktrees', () => {
  it('is null outside a git repository', () => {
    expect(listGitWorktrees(root)).toBeNull();
  });

  it('lists the main checkout first, then each one added beside it, with its branch', () => {
    git(root, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(root, 'a.txt'), 'a');
    git(root, 'add', 'a.txt');
    git(root, 'commit', '-q', '-m', 'first');
    git(root, 'worktree', 'add', '-q', '-b', 'fix/login', '../app.fix-login');
    git(root, 'worktree', 'add', '-q', '--detach', '../app.look');

    const worktrees = listGitWorktrees(root);
    expect(worktrees?.map(tree => tree.branch)).toEqual([
      'main',
      'fix/login',
      null,
    ]);
    expect(worktrees?.map(tree => tree.main)).toEqual([true, false, false]);
    expect(worktrees?.map(tree => path.basename(tree.path))).toEqual([
      'app',
      'app.fix-login',
      'app.look',
    ]);
    for (const tree of worktrees ?? []) {
      expect(tree.head).toMatch(/^[0-9a-f]{40}$/);
      expect(tree.locked).toBe(false);
      expect(tree.prunable).toBe(false);
    }
    // Asked from inside an added checkout, the answer is the same list.
    expect(
      listGitWorktrees(path.join(base, 'app.fix-login'))?.map(
        tree => tree.branch
      )
    ).toEqual(['main', 'fix/login', null]);
  });

  it('says when a checkout is locked, and when its folder is gone', () => {
    git(root, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(root, 'a.txt'), 'a');
    git(root, 'add', 'a.txt');
    git(root, 'commit', '-q', '-m', 'first');
    git(root, 'worktree', 'add', '-q', '-b', 'kept', '../app.kept');
    git(root, 'worktree', 'add', '-q', '-b', 'gone', '../app.gone');
    git(root, 'worktree', 'lock', '../app.kept');
    fs.rmSync(path.join(base, 'app.gone'), {recursive: true, force: true});

    const worktrees = listGitWorktrees(root) ?? [];
    expect(worktrees.find(tree => tree.branch === 'kept')?.locked).toBe(true);
    expect(worktrees.find(tree => tree.branch === 'gone')?.prunable).toBe(true);
  });
});
