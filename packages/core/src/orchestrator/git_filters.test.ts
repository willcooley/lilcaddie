/**
 * What a repository's own configuration can have git run, and that looprig's
 * questions about the working tree run none of it.
 */
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import {allowLongTests} from '@looprig/testing';

import {filterOverrides} from './git_filters.js';
import {
  changedWorktreeFiles,
  gitHere,
  isGitQuestion,
  worktreeFingerprint,
} from './worktree.js';

// Each test asks git about a repository built once, below.
allowLongTests();

let root: string;
let marker: string;

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', ...args],
    {cwd: root, encoding: 'utf8'}
  );
}

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-filters-'));
  marker = path.join(root, 'FILTER-RAN');
  git('init', '-q');
  fs.writeFileSync(path.join(root, '.gitignore'), 'FILTER-RAN\n');
  fs.writeFileSync(path.join(root, 'a.txt'), 'one\n');
  git('add', '.');
  git('commit', '-q', '-m', 'start');
  // What an agent that can write the repository would leave: a driver that
  // starts a program of its choosing, and a line that applies it to
  // everything. git runs it through its own shell on every platform.
  git(
    'config',
    'filter.planted.clean',
    `echo ran > "${marker.replaceAll('\\', '/')}" && cat`
  );
  fs.writeFileSync(path.join(root, '.gitattributes'), '* filter=planted\n');
  fs.writeFileSync(path.join(root, 'a.txt'), 'two\n');
});

afterAll(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

beforeEach(() => {
  fs.rmSync(marker, {force: true});
});

describe('a filter driver the repository defines', () => {
  it('is run by git itself for a command that only reads (the premise)', () => {
    git('diff');
    expect(fs.existsSync(marker)).toBe(true);
  });

  it('is not run by any question looprig asks', () => {
    expect(changedWorktreeFiles(root)).toContain('a.txt');
    expect(worktreeFingerprint(root)).toMatch(/^[0-9a-f]{16}$/);
    expect(fs.existsSync(marker)).toBe(false);
  });

  it('is found in the repository’s configuration, and in a file that includes', () => {
    expect(filterOverrides(root)).toEqual([
      '-c',
      'filter.planted.clean=',
      '-c',
      'filter.planted.smudge=',
      '-c',
      'filter.planted.process=',
      '-c',
      'filter.planted.required=false',
    ]);
    fs.writeFileSync(
      path.join(root, 'shared.gitconfig'),
      '[filter "included"]\n\tprocess = planted-too\n'
    );
    git('config', 'include.path', '../shared.gitconfig');
    try {
      expect(filterOverrides(root)).toContain('filter.included.process=');
    } finally {
      git('config', '--unset', 'include.path');
    }
  });

  it('is left alone when it is Git LFS’s own, and overridden when it only says so', () => {
    git('config', 'filter.lfs.clean', 'git-lfs clean -- %f');
    git('config', 'filter.lfs.process', 'git-lfs filter-process');
    expect(filterOverrides(root)?.join(' ')).not.toContain('filter.lfs.');
    git('config', 'filter.lfs.clean', 'not-git-lfs clean -- %f');
    expect(filterOverrides(root)).toContain('filter.lfs.clean=');
    git('config', '--remove-section', 'filter.lfs');
  });

  it('makes the answer "cannot tell" when its name could not be overridden', () => {
    const config = path.join(root, '.git', 'config');
    const before = fs.readFileSync(config, 'utf8');
    fs.appendFileSync(config, '[filter "a=b"]\n\tclean = planted\n');
    try {
      expect(filterOverrides(root)).toBeNull();
      expect(changedWorktreeFiles(root)).toBeNull();
    } finally {
      fs.writeFileSync(config, before);
    }
  });
});

describe('what looprig asks git', () => {
  it('is one of a few commands that read, named first', () => {
    for (const args of [
      ['ls-files', '--stage', '-z', '--', '.'],
      ['diff', '--no-ext-diff', '--no-color', '--', '.'],
      ['rev-parse', '--verify', '--quiet', 'HEAD'],
      ['worktree', 'list', '--porcelain'],
      // After `--` it is a path, whatever it looks like.
      ['ls-files', '--', '--output=x'],
    ]) {
      expect(isGitQuestion(args), args.join(' ')).toBe(true);
    }
  });

  it('is nothing that reconfigures git, writes a file or starts a program', () => {
    for (const args of [
      [],
      ['-c', 'core.fsmonitor=evil', 'status'],
      ['-C', '/elsewhere', 'ls-files'],
      ['config', '--global', 'core.editor', 'evil'],
      ['worktree', 'add', '../x'],
      ['diff', '--output=/tmp/x'],
      ['diff', '--ext-diff'],
      ['diff', '--textconv'],
      ['push'],
    ]) {
      expect(isGitQuestion(args), args.join(' ')).toBe(false);
      expect(gitHere(root, args), args.join(' ')).toBeNull();
    }
  });
});
