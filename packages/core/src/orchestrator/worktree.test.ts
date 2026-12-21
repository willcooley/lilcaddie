import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import {listGitWorktrees, repositoryName} from './worktree.js';
import {allowLongTests} from '@lilcaddie/testing';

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

beforeAll(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-worktrees-'));
  root = path.join(base, 'app');
  fs.mkdirSync(root);
  git(root, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(root, 'a.txt'), 'a');
  git(root, 'add', 'a.txt');
  git(root, 'commit', '-q', '-m', 'first');
  git(root, 'worktree', 'add', '-q', '-b', 'fix/login', '../app.fix-login');
  git(root, 'worktree', 'add', '-q', '--detach', '../app.look');
  git(root, 'worktree', 'add', '-q', '-b', 'kept', '../app.kept');
  git(root, 'worktree', 'add', '-q', '-b', 'gone', '../app.gone');
  git(root, 'worktree', 'lock', '../app.kept');
  fs.rmSync(path.join(base, 'app.gone'), {recursive: true, force: true});
});

afterAll(() => {
  fs.rmSync(base, {recursive: true, force: true});
});

describe('repositoryName', () => {
  it('is the main checkout’s folder, from it and from a worktree of another name', () => {
    expect(repositoryName(root)).toBe('app');
    expect(repositoryName(path.join(base, 'app.look'))).toBe('app');
  });

  it('is the folder’s own name outside a repository', () => {
    const plain = path.join(base, 'plain');
    fs.mkdirSync(plain);
    expect(repositoryName(plain)).toBe('plain');
  });

  it.each([
    ['project/.bare', 'project'],
    ['shop.git', 'shop'],
  ])('of a worktree of the bare %s is %s', (bare, name) => {
    const linked = path.join(base, `linked-${name}`);
    git(base, 'clone', '-q', '--bare', root, bare);
    git(path.join(base, bare), 'worktree', 'add', '-q', '--detach', linked);
    expect(repositoryName(linked)).toBe(name);
  });
});

describe('listGitWorktrees', () => {
  it('is null outside a git repository', () => {
    const outside = path.join(base, 'outside');
    fs.mkdirSync(outside);
    expect(listGitWorktrees(outside)).toBeNull();
  });

  it('lists the main checkout first, then each one added beside it, with its branch', () => {
    const worktrees = listGitWorktrees(root) ?? [];
    expect(worktrees[0]).toMatchObject({branch: 'main', main: true});
    expect(path.basename(worktrees[0]?.path ?? '')).toBe('app');
    expect(worktrees.slice(1).every(tree => !tree.main)).toBe(true);
    const named = (trees: typeof worktrees): string[] =>
      trees
        .map(
          tree => `${tree.branch ?? 'detached'} in ${path.basename(tree.path)}`
        )
        .sort();
    const all = [
      'detached in app.look',
      'fix/login in app.fix-login',
      'gone in app.gone',
      'kept in app.kept',
      'main in app',
    ];
    expect(named(worktrees)).toEqual(all);
    for (const tree of worktrees) {
      expect(tree.head).toMatch(/^[0-9a-f]{40}$/);
    }
    expect(
      named(listGitWorktrees(path.join(base, 'app.fix-login')) ?? [])
    ).toEqual(all);
  });

  it('says when a checkout is locked, and when its folder is gone', () => {
    const worktrees = listGitWorktrees(root) ?? [];
    const of = (branch: string): (typeof worktrees)[number] | undefined =>
      worktrees.find(tree => tree.branch === branch);
    expect(of('kept')).toMatchObject({locked: true, prunable: false});
    expect(of('gone')).toMatchObject({locked: false, prunable: true});
    expect(of('fix/login')).toMatchObject({locked: false, prunable: false});
  });
});
