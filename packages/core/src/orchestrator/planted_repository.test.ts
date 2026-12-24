import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  allowLongTests,
  PLANTED_LAYOUTS,
  plantRepository,
  type PlantedRepository,
} from '@lilcaddie/testing';

import {runGit} from './git_copy.js';
import {inPlantedRepository} from './git_filters.js';
import {
  changedWorktreeFiles,
  gitHere,
  listGitWorktrees,
  listWorktreeFiles,
  removeWorktree,
  SAFE_GIT_OPTIONS,
  worktreeFingerprint,
  worktreeState,
} from './worktree.js';

allowLongTests();

let base: string;
let planted: PlantedRepository;

function git(cwd: string, ...args: readonly string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  );
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-planted-'));
});

afterEach(() => {
  fs.rmSync(base, {recursive: true, force: true});
});

describe.each(PLANTED_LAYOUTS)(
  'a folder laid out as a repository of its own (%s)',
  layout => {
    beforeEach(() => {
      planted = plantRepository(base, layout);
    });

    it('has its configuration obeyed by git itself: the premise', () => {
      git(
        planted.folder,
        '-c',
        'safe.bareRepository=all',
        'ls-files',
        '--modified'
      );

      expect(planted.ran()).toBe(true);
    });

    it('starts nothing when lilcaddie asks how the tree stands', () => {
      expect(changedWorktreeFiles(planted.folder)).toBeNull();
      expect(listWorktreeFiles(planted.folder)).toBeNull();
      expect(listGitWorktrees(planted.folder)).toBeNull();
      expect(worktreeFingerprint(planted.folder)).toBeNull();
      expect(worktreeState(planted.folder)).toBeNull();
      expect(gitHere(planted.folder, ['rev-parse', '--git-dir'])).toBeNull();

      expect(planted.ran()).toBe(false);
    });

    it('starts nothing from a folder inside it', () => {
      const inside = path.join(planted.folder, 'src', 'deep');
      fs.mkdirSync(inside, {recursive: true});

      expect(changedWorktreeFiles(inside)).toBeNull();
      expect(gitHere(inside, ['ls-files', '--modified'])).toBeNull();

      expect(planted.ran()).toBe(false);
    });

    it('starts nothing where the work is taken into a copy, and says why', () => {
      const asked = runGit(planted.folder, ['add', '--all']);

      expect(asked.ok).toBe(false);
      expect(asked.err).toContain('laid out as a git repository');
      expect(planted.ran()).toBe(false);
    });

    it('starts nothing where a worktree is taken away', () => {
      const worktree = path.join(base, 'left');
      fs.mkdirSync(worktree);

      removeWorktree(planted.folder, worktree, 'run/left');

      expect(fs.existsSync(worktree)).toBe(false);
      expect(planted.ran()).toBe(false);
    });

    it('is refused by git too, by the options every call is given', () => {
      expect(() =>
        git(planted.folder, ...SAFE_GIT_OPTIONS, 'ls-files', '--modified')
      ).toThrow('Command failed');

      expect(planted.ran()).toBe(false);
    });

    it('is known for one there, inside it, and where a link leads into it', () => {
      const inside = path.join(planted.folder, 'src');
      fs.mkdirSync(inside);
      const link = path.join(base, 'link');
      fs.symlinkSync(inside, link, 'junction');

      expect(inPlantedRepository(planted.folder)).toBe(true);
      expect(inPlantedRepository(inside)).toBe(true);
      expect(inPlantedRepository(link)).toBe(true);
    });
  }
);

describe('inPlantedRepository', () => {
  beforeEach(() => {
    planted = plantRepository(base);
  });

  it('is true where a `.git` that is no repository lies beside it', () => {
    fs.mkdirSync(path.join(planted.folder, '.git'));

    expect(inPlantedRepository(planted.folder)).toBe(true);
  });

  it('is false in the repository around it, and in a checkout of its own inside it', () => {
    const own = path.join(planted.folder, 'own');
    git(base, 'init', '-q', own);

    expect(inPlantedRepository(base)).toBe(false);
    expect(inPlantedRepository(own)).toBe(false);
    expect(changedWorktreeFiles(own)).toEqual([]);
  });

  it('is false for files that only share a name with those of git', () => {
    const folder = path.join(base, 'plain');
    fs.mkdirSync(path.join(folder, 'objects'), {recursive: true});
    fs.writeFileSync(path.join(folder, 'HEAD'), 'not git\n');

    expect(inPlantedRepository(folder)).toBe(false);
    expect(changedWorktreeFiles(folder)).toEqual(['HEAD']);
  });

  it('is false outside git', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-no-git-'));
    try {
      expect(inPlantedRepository(outside)).toBe(false);
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});

describe('a checkout whose repository is kept bare', () => {
  beforeEach(() => {
    planted = plantRepository(base);
  });

  it('still answers, from a hidden folder beside it or from a linked checkout', () => {
    const project = path.join(base, 'kept');
    const main = path.join(project, 'main');
    git(base, 'init', '-q', '--bare', path.join(project, '.bare'));
    fs.writeFileSync(path.join(project, '.git'), 'gitdir: ./.bare\n');
    const tree = git(project, 'mktree', '--missing').trim();
    const commit = git(project, 'commit-tree', '-m', 'first', tree).trim();
    git(project, 'worktree', 'add', '-q', '-b', 'main', main, commit);
    fs.writeFileSync(path.join(main, 'new.txt'), 'new\n');

    expect(inPlantedRepository(project)).toBe(false);
    expect(changedWorktreeFiles(main)).toEqual(['new.txt']);
    expect(listGitWorktrees(main)?.map(one => one.branch)).toEqual(['main']);
  });
});
