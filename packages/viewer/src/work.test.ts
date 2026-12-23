import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {listGitWorktrees, openProject, type GitWorktree} from '@lilcaddie/core';
import {isLilCaddieError} from '@lilcaddie/shared';
import {
  clearLilCaddieEnv,
  allowLongTests,
  writeFixture,
} from '@lilcaddie/testing';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import {
  CHECKOUT_PARAM,
  stateSchema,
  workSchema,
  type WorkItemView,
  type WorkView,
} from './api.js';
import {startViewer, type Viewer} from './server.js';
import {checkoutId, resolveCheckout, workView} from './work.js';

allowLongTests();

let base: string;
let root: string;
let fix: string;
let mainRun: string;
let fixRun: string;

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

function on(work: WorkView, branch: string): WorkItemView | undefined {
  return work.items.find(item => item.branch === branch);
}

beforeAll(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-work-'));
  root = path.join(base, 'app');
  fix = path.join(base, 'app.fix-login');
  writeFixture(root, '.lilcaddie/loops/bugfix.json', {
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
  writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'first');
  git(root, 'worktree', 'add', '-q', '-b', 'fix/login', '../app.fix-login');
  git(root, 'worktree', 'add', '-q', '-b', 'spike', '../app.spike');
  git(root, 'worktree', 'add', '-q', '-b', 'plain', '../app.plain');
  git(root, 'worktree', 'add', '-q', '-b', 'gone', '../app.gone');
  fs.rmSync(path.join(base, 'app.plain', '.lilcaddie'), {
    recursive: true,
    force: true,
  });
  fs.rmSync(path.join(base, 'app.gone'), {recursive: true, force: true});

  mainRun = startRun(root, 'Something on main');
  fixRun = startRun(fix, 'Login fails for emails with a plus sign');
  fs.writeFileSync(path.join(fix, 'login.ts'), 'export {};');

  writeFixture(base, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(base, 'page/app.js', 'export {};');
  writeFixture(base, 'page/app.css', 'body{}');
});

afterAll(() => {
  fs.rmSync(base, {recursive: true, force: true});
});

describe('workView', () => {
  it('lists each checkout with its branch and the run going on in it', () => {
    const work = workSchema.parse(workView(root, root, null));
    expect(work.application).toBe('app');
    expect(work.git).toBe(true);
    expect(work.worktrunk).toBe(false);
    expect(work.items[0]?.branch).toBe('main');
    expect(work.items.map(item => item.branch).sort()).toEqual([
      'fix/login',
      'gone',
      'main',
      'plain',
      'spike',
    ]);

    expect(on(work, 'main')).toMatchObject({
      main: true,
      here: true,
      viewing: true,
      project: 'ready',
      runs: 1,
    });
    expect(on(work, 'main')?.run?.id).toBe(mainRun);
    expect(on(work, 'fix/login')).toMatchObject({
      main: false,
      here: false,
      viewing: false,
      project: 'ready',
      runs: 1,
      waiting: 0,
      changes: 1,
      forge: null,
    });
    expect(on(work, 'fix/login')?.run).toMatchObject({
      id: fixRun,
      loop: 'bugfix',
      goal: 'Login fails for emails with a plus sign',
      live: true,
    });
  });

  it('says why a checkout has no run, and does not make it a record by looking', () => {
    const work = workView(root, root, null);
    expect(on(work, 'spike')).toMatchObject({
      project: 'unused',
      run: null,
      runs: 0,
    });
    expect(
      fs.existsSync(path.join(base, 'app.spike', '.lilcaddie', 'state'))
    ).toBe(false);
    expect(on(work, 'plain')).toMatchObject({
      project: 'absent',
      missing: false,
      run: null,
    });
    expect(on(work, 'gone')).toMatchObject({
      project: 'absent',
      missing: true,
      changes: null,
    });
  });

  it('adds what Worktrunk knows of a branch, and marks the checkout being looked at', () => {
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
    expect(work.worktrunk).toBe(true);
    expect(on(work, 'fix/login')).toMatchObject({
      viewing: true,
      here: false,
      forge: {pr: {number: 7}, checks: 'running'},
    });
    expect(on(work, 'main')?.forge).toBeNull();
  });

  it('treats a folder outside git as its own only checkout', () => {
    const outside = path.join(base, 'outside');
    writeFixture(outside, '.lilcaddie/loops/bugfix.json', {
      name: 'bugfix',
      description: 'Reproduce, then fix.',
      phases: [{id: 'reproduce', gates: []}],
    });
    const work = workView(outside, outside, null);
    expect(work.git).toBe(false);
    expect(work.items).toHaveLength(1);
    expect(work.items[0]).toMatchObject({main: true, here: true, branch: null});
  });
});

describe('resolveCheckout', () => {
  it('finds a checkout of this repository by its id, and no other folder', () => {
    expect(path.basename(resolveCheckout([root], checkoutId(fix)))).toBe(
      'app.fix-login'
    );
    expect(() => resolveCheckout([root], checkoutId(base))).toThrow(
      /not one of this repository/
    );
    expect(() =>
      resolveCheckout([root], checkoutId(path.join(base, 'app.spike')))
    ).toThrow(/no lilcaddie record/);
  });
});

describe('resolveCheckout, asking one application after the other', () => {
  type Listing = readonly GitWorktree[] | null;
  type Question = readonly [root: string, timeoutMs: number];

  /** Answers for an application as `answers` says, else as git does; keeps what was asked. */
  function listing(answers: ReadonlyMap<string, () => Listing>): {
    readonly asked: Question[];
    readonly list: (where: string, timeoutMs: number) => Listing;
  } {
    const asked: Question[] = [];
    return {
      asked,
      list: (where, timeoutMs) => {
        asked.push([where, timeoutMs]);
        const answer = answers.get(where);
        return answer === undefined ? listGitWorktrees(where) : answer();
      },
    };
  }

  /** Two more applications, which are folders outside git with a record. */
  let blog: string;
  let docs: string;

  beforeAll(() => {
    [blog = '', docs = ''] = ['blog', 'docs'].map(name => {
      const folder = path.join(base, name);
      writeFixture(folder, '.lilcaddie/loops/bugfix.json', {
        name: 'bugfix',
        phases: [{id: 'reproduce', gates: [{type: 'approval'}]}],
      });
      startRun(folder, `Work in ${name}`);
      return folder;
    });
  });

  const slow = (): never => {
    throw new Error('git did not answer in time.');
  };

  it('stops at the first that has the checkout, and gives each 5 seconds', () => {
    // Arrange
    const {asked, list} = listing(new Map([[docs, slow]]));

    // Act
    const found = resolveCheckout([blog, root, docs], checkoutId(fix), list);

    // Assert
    expect(path.basename(found)).toBe('app.fix-login');
    expect(asked).toEqual([
      [blog, 5_000],
      [root, 5_000],
    ]);
  });

  it.each([
    ['throws', slow],
    ['gives nothing', () => null],
    ['gives no checkout', () => []],
  ])('passes over one that %s', (_what, answer) => {
    // Arrange
    const {asked, list} = listing(
      new Map<string, () => Listing>([[blog, answer]])
    );

    // Act
    const found = resolveCheckout([blog, root], checkoutId(fix), list);

    // Assert
    expect(path.basename(found)).toBe('app.fix-login');
    expect(asked.map(([where]) => where)).toEqual([blog, root]);
  });

  it('asks nothing of an application whose folder is gone', () => {
    // Arrange
    const gone = path.join(base, 'nowhere');
    const {asked, list} = listing(new Map());

    // Act
    resolveCheckout([gone, root], checkoutId(fix), list);

    // Assert
    expect(asked).toEqual([[root, 5_000]]);
  });

  it('finds an application outside git, of which git gives nothing', () => {
    // Arrange
    const {asked, list} = listing(new Map());

    // Act
    const found = resolveCheckout([root, docs], checkoutId(docs), list);

    // Assert
    expect(found).toBe(docs);
    expect(asked.map(([where]) => where)).toEqual([root, docs]);
  });

  it('refuses a checkout that only an application it passed over has', () => {
    // Arrange
    const {list} = listing(new Map([[root, slow]]));
    let refused: unknown = null;

    // Act
    try {
      resolveCheckout([root, docs], checkoutId(fix), list);
    } catch (error) {
      refused = error;
    }

    // Assert
    expect(isLilCaddieError(refused, 'E_NOT_FOUND')).toBe(true);
  });
});

describe('the viewer, asked about another checkout', () => {
  let viewer: Viewer | undefined;

  afterAll(async () => {
    await viewer?.close();
  });

  it('answers with that checkout’s runs, and refuses one it does not know', async () => {
    viewer = await startViewer({
      cwd: root,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });

    const {url, key} = viewer;
    const get = (pathAndQuery: string): Promise<Response> =>
      fetch(`${url}${pathAndQuery}`, {
        headers: {authorization: `Bearer ${key}`},
      });

    const work = workSchema.parse(await (await get('api/work')).json());
    const added = on(work, 'fix/login');
    expect(added?.run?.id).toBe(fixRun);

    const there = stateSchema.parse(
      await (await get(`api/state?${CHECKOUT_PARAM}=${added?.id ?? ''}`)).json()
    );
    expect(there.project).toBe('app.fix-login');
    expect(there.runs.map(run => run.goal)).toEqual([
      'Login fails for emails with a plus sign',
    ]);

    const here = stateSchema.parse(await (await get('api/state')).json());
    expect(here.runs.map(run => run.goal)).toEqual(['Something on main']);

    const unknown = await get(
      `api/state?${CHECKOUT_PARAM}=${checkoutId(base)}`
    );
    expect(unknown.status).toBe(404);
  });
});

describe('the queue in a work view', () => {
  it('is empty where nothing is queued, and where there is no record to read', () => {
    expect(workView(root, root, null).queue).toEqual([]);
    expect(workView(root, path.join(base, 'app.plain'), null).queue).toEqual(
      []
    );
  });

  it('is the queue of the checkout looked at: what stands how, and who holds what', () => {
    clearLilCaddieEnv();
    const person = openProject(fix, {actor: 'test'});
    let first: string;
    try {
      first = person.engine.addWork({goal: 'Fix the login form.'}).id;
      const held = person.engine.addWork({goal: 'Write the release notes.'});
      person.engine.claimWork(held.id, 'app.notes');
      person.engine.addWork({
        goal: 'Ship it.',
        loop: 'bugfix',
        dependsOn: [held.id],
      });
    } finally {
      person.close();
    }
    const agent = openProject(fix, {actor: 'mcp:claude'});
    try {
      agent.engine.addWork({goal: 'Rename the helper.'});
    } finally {
      agent.close();
    }

    const {queue} = workSchema.parse(workView(root, fix, null));

    expect(queue.map(item => [item.goal, item.state])).toEqual([
      ['Fix the login form.', 'ready'],
      ['Write the release notes.', 'claimed'],
      ['Ship it.', 'waiting'],
      ['Rename the helper.', 'proposed'],
    ]);
    expect(queue[0]).toMatchObject({id: first, claimedBy: null, loop: null});
    expect(queue[1]).toMatchObject({claimedBy: 'app.notes'});
    expect(queue[1]?.claimExpires).not.toBeNull();
    expect(queue[2]).toMatchObject({loop: 'bugfix', blockedBy: [queue[1]?.id]});
    expect(workView(root, root, null).queue).toEqual([]);
  });

  it('gives, for a linked piece, the issue it names, and null for a local piece (AC-18, AC-19)', () => {
    // Arrange
    clearLilCaddieEnv();
    const person = openProject(fix, {actor: 'test'});
    try {
      person.engine.addWork({goal: 'Tidy the changelog.'});
      person.engine.addLinkedWork(
        {goal: 'Fix the avatar upload.'},
        {source: 'github', external: 'acme/app#12', seenHash: 'a'.repeat(64)}
      );
    } finally {
      person.close();
    }

    // Act
    const {queue} = workSchema.parse(workView(root, fix, null));

    // Assert
    expect(
      queue
        .filter(item =>
          ['Tidy the changelog.', 'Fix the avatar upload.'].includes(item.goal)
        )
        .map(item => [item.goal, item.state, item.external])
    ).toEqual([
      ['Tidy the changelog.', 'ready', null],
      ['Fix the avatar upload.', 'proposed', 'acme/app#12'],
    ]);
  });
});
