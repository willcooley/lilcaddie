import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import type * as core from '@lilcaddie/core';
import {openProject} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {addApplication, applicationsView, canonical} from './applications.js';
import {keptCheckouts, workView} from './work.js';

// Every opening of a checkout's project is counted, by the folder opened: it is the costly part of the view.
const opened: string[] = [];
// So is each time git is asked for a folder's checkouts, or for its changed files: a process each time.
const listed: string[] = [];
const counted: string[] = [];
vi.mock('@lilcaddie/core', async importOriginal => {
  const real = await importOriginal<typeof core>();
  return {
    ...real,
    openProject: (...args: Parameters<typeof real.openProject>) => {
      opened.push(args[0]);
      return real.openProject(...args);
    },
    listGitWorktrees: (root: string) => {
      listed.push(root);
      return real.listGitWorktrees(root);
    },
    changedWorktreeFiles: (root: string) => {
      counted.push(root);
      return real.changedWorktreeFiles(root);
    },
  };
});

allowLongTests();

let base: string;
let shop: string;
let second: string;

function git(cwd: string, ...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd, stdio: 'ignore'}
  );
}

function startRun(checkout: string, goal: string): string {
  const session = openProject(checkout, {actor: 'test'});
  try {
    return session.engine.startRun('bugfix', {goal}).id;
  } finally {
    session.close();
  }
}

function opensOf(checkout: string, act: () => unknown): number {
  opened.length = 0;
  act();
  return opened.filter(folder => canonical(folder) === canonical(checkout))
    .length;
}

beforeEach(() => {
  clearLilCaddieEnv();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-kept-'));
  shop = path.join(base, 'shop');
  second = path.join(base, 'shop.second');
  writeFixture(shop, '.lilcaddie/loops/bugfix.json', {
    name: 'bugfix',
    phases: [{id: 'fix', gates: [{type: 'file', path: 'FIXED'}]}],
  });
  writeFixture(shop, '.gitignore', '.lilcaddie/state/\n');
  git(shop, 'init', '-q', '-b', 'main');
  git(shop, 'add', '.');
  git(shop, 'commit', '-q', '-m', 'first');
  git(shop, 'worktree', 'add', '-q', '-b', 'second', second);
  startRun(shop, 'Checkout fails');
  startRun(second, 'Cart is empty');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
});

describe('a work view that keeps what it read of each checkout', () => {
  it('does not open a checkout’s project again while its record has not changed', () => {
    // Arrange
    const kept = keptCheckouts();
    workView(shop, shop, null, shop, kept);

    // Act
    const opens = opensOf(second, () => workView(shop, shop, null, shop, kept));

    // Assert
    expect(opens).toBe(0);
  });

  it('opens a checkout again, and shows its new run, once its record has changed', () => {
    // Arrange
    const kept = keptCheckouts();
    workView(shop, shop, null, shop, kept);
    const session = openProject(second, {actor: 'test'});
    session.engine.pause();
    session.close();

    // Act
    let view: ReturnType<typeof workView> | undefined;
    const opens = opensOf(second, () => {
      view = workView(shop, shop, null, shop, kept);
    });

    // Assert
    const item = view?.items.find(found => found.branch === 'second');
    expect(item?.run?.status).toBe('paused');
    expect(opens).toBe(1);
  });

  it('leaves the checkouts that did not change unopened when another one did', () => {
    // Arrange
    const kept = keptCheckouts();
    workView(shop, second, null, shop, kept);
    const session = openProject(second, {actor: 'test'});
    session.engine.pause();
    session.close();

    // Act
    const opens = opensOf(shop, () => workView(shop, second, null, shop, kept));

    // Assert
    expect(opens).toBe(0);
  });

  it('opens every checkout each time where nothing is kept, as before', () => {
    // Arrange
    workView(shop, shop, null);

    // Act
    const opens = opensOf(second, () => workView(shop, shop, null));

    // Assert
    expect(opens).toBe(1);
  });
});

describe('what the view of every application asks git', () => {
  beforeEach(() => {
    vi.stubEnv(ENV.applications, path.join(base, 'home', 'applications.json'));
  });

  it('asks once for the checkouts of an application, and counts the changes in each', () => {
    // Arrange
    writeFixture(second, 'new.txt', 'new');
    listed.length = 0;
    counted.length = 0;

    // Act
    const view = applicationsView(shop);

    // Assert
    expect(listed).toEqual([shop]);
    expect(counted.map(canonical).sort()).toEqual(
      [shop, second].map(canonical).sort()
    );
    expect(view.applications[0]?.items.map(item => item.changes)).toEqual([
      0, 1,
    ]);
  });

  it('does not count changes in a folder outside git, and still shows its run', () => {
    // Arrange
    const plain = path.join(base, 'plain');
    writeFixture(plain, '.lilcaddie/loops/bugfix.json', {
      name: 'bugfix',
      phases: [{id: 'fix', gates: [{type: 'file', path: 'FIXED'}]}],
    });
    const run = startRun(plain, 'Work outside git');
    addApplication(plain);
    counted.length = 0;

    // Act
    const view = applicationsView(shop);

    // Assert
    const items = view.applications.find(
      application => application.name === 'plain'
    )?.items;
    expect(counted.map(canonical)).not.toContain(canonical(plain));
    expect(items?.map(item => item.run?.id)).toEqual([run]);
    expect(items?.map(item => item.changes)).toEqual([null]);
  });
});
