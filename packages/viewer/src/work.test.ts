import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {openProject} from '@looprig/core';
import {allowLongTests, writeFixture} from '@looprig/testing';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {CHECKOUT_PARAM, stateSchema, workSchema} from './api.js';
import {startViewer, type Viewer} from './server.js';
import {checkoutId, resolveCheckout, workView} from './work.js';

// Each test builds real repositories with git.
allowLongTests();

let base: string;
let root: string;
let fix: string;
let viewer: Viewer | undefined;

function git(cwd: string, ...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd, stdio: 'ignore'}
  );
}

/** Starts a run of `bugfix` in a checkout, and returns its id. */
function startRun(checkout: string, goal: string): string {
  const session = openProject(checkout, {actor: 'test'});
  try {
    return session.engine.startRun('bugfix', {goal}).id;
  } finally {
    session.close();
  }
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-work-'));
  root = path.join(base, 'app');
  fix = path.join(base, 'app.fix-login');
  fs.mkdirSync(root);
  // A project whose definitions are committed and whose record is not, as
  // `looprig init` leaves one: so every checkout has the first, and its own
  // of the second.
  writeFixture(root, '.looprig/loops/bugfix.json', {
    name: 'bugfix',
    description: 'Reproduce, then fix.',
    phases: [
      {
        id: 'reproduce',
        title: 'Reproduce',
        instructions: 'Write a failing test.',
        gates: [{type: 'evidence', kind: 'reproduction'}],
      },
    ],
  });
  writeFixture(root, '.gitignore', '.looprig/state/\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'first');
  git(root, 'worktree', 'add', '-q', '-b', 'fix/login', '../app.fix-login');
  // A stand-in page: these tests are about the server, not the bundle.
  writeFixture(base, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(base, 'page/app.js', 'export {};');
  writeFixture(base, 'page/app.css', 'body{}');
});

afterEach(async () => {
  await viewer?.close();
  viewer = undefined;
  fs.rmSync(base, {recursive: true, force: true});
});

describe('workView', () => {
  it('lists each checkout with its branch and the run going on in it', () => {
    const runId = startRun(fix, 'Login fails for emails with a plus sign');

    const work = workSchema.parse(workView(root, root, null));
    expect(work.application).toBe('app');
    expect(work.git).toBe(true);
    expect(work.worktrunk).toBe(false);
    expect(work.items.map(item => item.branch)).toEqual(['main', 'fix/login']);

    const [main, added] = work.items;
    // Defined everywhere; nothing has run in the main checkout, and reading
    // it did not make it a record.
    expect(main).toMatchObject({
      main: true,
      here: true,
      viewing: true,
      project: 'unused',
      run: null,
      runs: 0,
    });
    expect(fs.existsSync(path.join(root, '.looprig', 'state'))).toBe(false);
    expect(added).toMatchObject({
      main: false,
      here: false,
      viewing: false,
      project: 'ready',
      runs: 1,
      waiting: 0,
      changes: 0,
      forge: null,
    });
    expect(added?.run).toMatchObject({
      id: runId,
      loop: 'bugfix',
      goal: 'Login fails for emails with a plus sign',
      live: true,
    });
  });

  it('counts the files changed in a checkout, and adds what Worktrunk knows of its branch', () => {
    startRun(fix, 'Login fails');
    fs.writeFileSync(path.join(fix, 'login.ts'), 'export {};');

    const work = workView(
      root,
      fix,
      new Map([
        [
          'fix/login',
          {
            pr: {number: 7, url: 'https://example.invalid/pr/7'},
            checks: 'running',
            marker: null,
            ahead: 2,
            behind: 0,
          },
        ],
      ])
    );
    const added = work.items.find(item => item.branch === 'fix/login');
    expect(work.worktrunk).toBe(true);
    expect(added?.changes).toBe(1);
    expect(added?.viewing).toBe(true);
    expect(added?.forge).toMatchObject({pr: {number: 7}, checks: 'running'});
    // A branch Worktrunk said nothing about has nothing added.
    expect(work.items.find(item => item.main)?.forge).toBeNull();
  });

  it('says a checkout has no looprig project, and one whose folder is gone', () => {
    git(root, 'worktree', 'add', '-q', '-b', 'gone', '../app.gone');
    fs.rmSync(path.join(base, 'app.gone'), {recursive: true, force: true});
    git(root, 'rm', '-q', '-r', '--cached', '.looprig');
    git(root, 'commit', '-q', '-m', 'stop tracking the project');
    git(root, 'worktree', 'add', '-q', '-b', 'bare-of-it', '../app.plain');

    const work = workView(root, root, null);
    expect(work.items.find(item => item.branch === 'gone')).toMatchObject({
      project: 'absent',
      missing: true,
      changes: null,
    });
    expect(work.items.find(item => item.branch === 'bare-of-it')).toMatchObject(
      {project: 'absent', missing: false, run: null}
    );
  });

  it('treats a folder outside git as its own only checkout', () => {
    const plain = path.join(base, 'plain');
    writeFixture(plain, '.looprig/loops/bugfix.json', {
      name: 'bugfix',
      description: 'Reproduce, then fix.',
      phases: [{id: 'reproduce', gates: []}],
    });
    const work = workView(plain, plain, null);
    expect(work.git).toBe(false);
    expect(work.items).toHaveLength(1);
    expect(work.items[0]).toMatchObject({main: true, here: true, branch: null});
  });
});

describe('resolveCheckout', () => {
  it('finds a checkout of this repository by its id, and no other folder', () => {
    startRun(fix, 'Login fails');
    expect(path.basename(resolveCheckout([root], checkoutId(fix)))).toBe(
      'app.fix-login'
    );
    // Not one of git's, however real the folder is.
    expect(() => resolveCheckout([root], checkoutId(base))).toThrow(
      /not one of this repository/
    );
    // One of git's, with no record to read yet.
    expect(() => resolveCheckout([root], checkoutId(root))).toThrow(
      /no looprig record/
    );
  });
});

describe('the viewer, asked about another checkout', () => {
  it('answers with that checkout’s runs, and refuses one it does not know', async () => {
    const runId = startRun(fix, 'Login fails');
    // The viewer is started in the main checkout, which needs a record too.
    startRun(root, 'Something on main');
    viewer = await startViewer({
      cwd: root,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });

    const work = workSchema.parse(
      await (await fetch(`${viewer.url}api/work`)).json()
    );
    const added = work.items.find(item => item.branch === 'fix/login');
    expect(added?.run?.id).toBe(runId);

    const there = stateSchema.parse(
      await (
        await fetch(
          `${viewer.url}api/state?${CHECKOUT_PARAM}=${added?.id ?? ''}`
        )
      ).json()
    );
    expect(there.project).toBe('app.fix-login');
    expect(there.runs.map(run => run.goal)).toEqual(['Login fails']);

    const here = stateSchema.parse(
      await (await fetch(`${viewer.url}api/state`)).json()
    );
    expect(here.runs.map(run => run.goal)).toEqual(['Something on main']);

    const unknown = await fetch(
      `${viewer.url}api/state?${CHECKOUT_PARAM}=${checkoutId(base)}`
    );
    expect(unknown.status).toBe(404);
  });
});
