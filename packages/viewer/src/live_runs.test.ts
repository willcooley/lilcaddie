import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {openProject} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {API, liveRunsSchema} from './api.js';
import {addApplication, forgetApplication} from './applications.js';
import {MAX_LIVE_RUNS, liveRunsView} from './live_runs.js';
import {startViewer, type Viewer} from './server.js';

allowLongTests();

let base: string;
let viewer: Viewer | undefined;

function git(cwd: string, ...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd, stdio: 'ignore'}
  );
}

function repository(name: string, inGit = false): string {
  const root = path.join(base, name);
  writeFixture(root, '.lilcaddie/loops/bugfix.json', {
    name: 'bugfix',
    description: 'Reproduce, then fix.',
    phases: [
      {id: 'reproduce', gates: [{type: 'file', path: 'REPRODUCED'}]},
      {id: 'fix', gates: [{type: 'file', path: 'FIXED'}]},
    ],
  });
  writeFixture(root, '.lilcaddie/loops/release.json', {
    name: 'release',
    phases: [{id: 'sign-off', gates: [{type: 'approval'}]}],
  });
  if (!inGit) return root;
  writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'first');
  return root;
}

function startRun(checkout: string, goal: string, loop = 'bugfix'): string {
  const session = openProject(checkout, {actor: 'test'});
  try {
    return session.engine.startRun(loop, {goal}).id;
  } finally {
    session.close();
  }
}

async function holdForAPerson(checkout: string, goal: string): Promise<string> {
  const session = openProject(checkout, {actor: 'test'});
  try {
    const run = session.engine.startRun('release', {goal});
    await session.engine.advance();
    return run.id;
  } finally {
    session.close();
  }
}

/** A page that opens is told once of its own record, and once of the first look at the other checkouts. */
const TOLD_ON_OPENING = 2;
/** How long it may take to be told of both. */
const OPENING_MS = 20_000;

interface Watch {
  /** Waits until the page was told all it is told of before anything changes. */
  readonly opened: () => Promise<void>;
  readonly readFor: (ms: number) => Promise<void>;
  readonly changes: () => number;
  readonly stop: () => Promise<void>;
}

async function watch(served: Viewer): Promise<Watch> {
  const stream = await fetch(`${served.url}${API.changes.slice(1)}`, {
    headers: {authorization: `Bearer ${served.key}`},
  });
  const reader = stream.body?.getReader();
  if (reader === undefined) throw new Error('no stream');
  const decoder = new TextDecoder();
  let seen = '';
  // One read is kept waiting across the pauses: a read given up on would take the next event with it.
  let waiting = reader.read();
  const changes = (): number => seen.split('event: change').length - 1;
  /** Reads for so long, or until `isEnough`. */
  const readWhile = async (
    ms: number,
    isEnough: () => boolean
  ): Promise<void> => {
    const until = performance.now() + ms;
    while (performance.now() < until && !isEnough()) {
      const next = await Promise.race([
        waiting,
        new Promise<null>(resolve => setTimeout(resolve, 250, null)),
      ]);
      if (next === null) continue;
      if (next.value !== undefined) seen += decoder.decode(next.value);
      if (next.done) return;
      waiting = reader.read();
    }
  };
  return {
    changes,
    stop: () => reader.cancel(),
    opened: () => readWhile(OPENING_MS, () => changes() >= TOLD_ON_OPENING),
    readFor: ms => readWhile(ms, () => false),
  };
}

beforeEach(() => {
  clearLilCaddieEnv();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-live-'));
  vi.stubEnv(ENV.applications, path.join(base, 'home', 'applications.json'));
  writeFixture(base, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(base, 'page/app.js', 'export {};');
  writeFixture(base, 'page/app.css', 'body{}');
});

afterEach(async () => {
  await viewer?.close();
  viewer = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
});

describe('the list of live runs', () => {
  it('lists every live run in each checkout of this repository', () => {
    // Arrange
    const shop = repository('shop', true);
    const second = path.join(base, 'shop.second');
    git(shop, 'worktree', 'add', '-q', '-b', 'second', second);
    const inMain = startRun(shop, 'Checkout fails');
    const inSecond = startRun(second, 'Cart is empty');

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(view.runs.map(entry => entry.run.id).sort()).toEqual(
      [inMain, inSecond].sort()
    );
  });

  it('lists every live run in each checkout of each application on the person’s list', () => {
    // Arrange
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);
    const inBlog = startRun(blog, 'Feed is empty');

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(view.runs.map(entry => [entry.application, entry.run.id])).toEqual([
      ['blog', inBlog],
    ]);
  });

  it('shows the application’s name, the checkout’s branch and the checkout’s folder', () => {
    // Arrange
    const shop = repository('shop', true);
    const second = path.join(base, 'shop.second');
    git(shop, 'worktree', 'add', '-q', '-b', 'second', second);
    startRun(second, 'Cart is empty');

    // Act
    const [entry] = liveRunsView(shop).runs;

    // Assert
    expect(entry?.application).toBe('shop');
    expect(entry?.branch).toBe('second');
    expect(fs.realpathSync.native(entry?.path ?? '')).toBe(
      fs.realpathSync.native(second)
    );
  });

  it('shows the run’s goal, its workflow’s name and its current phase as a position', () => {
    // Arrange
    const shop = repository('shop');
    startRun(shop, 'Checkout fails');

    // Act
    const [entry] = liveRunsView(shop).runs;

    // Assert
    expect(entry?.run.goal).toBe('Checkout fails');
    expect(entry?.run.loop).toBe('bugfix');
    expect(entry?.run.phaseIndex).toBe(0);
    expect(entry?.run.phases?.length).toBe(2);
  });

  it('shows whether the run is working or waiting on a person', async () => {
    // Arrange
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);
    startRun(shop, 'Checkout fails');
    await holdForAPerson(blog, 'Ship the blog');

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(
      view.runs.map(entry => [
        entry.application,
        entry.run.status,
        entry.waiting,
      ])
    ).toEqual([
      ['blog', 'escalated', true],
      ['shop', 'active', false],
    ]);
  });

  it('places a run that waits on a person before every run that does not', async () => {
    // Arrange
    const shop = repository('shop');
    const blog = repository('blog');
    const docs = repository('docs');
    addApplication(blog);
    addApplication(docs);
    await holdForAPerson(blog, 'Ship the blog');
    startRun(shop, 'Checkout fails');
    startRun(docs, 'Fix a link');

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(view.runs[0]?.application).toBe('blog');
    expect(view.runs.slice(1).map(entry => entry.waiting)).toEqual([
      false,
      false,
    ]);
  });

  it('shows, for a run that waits on a person, the folder in which the person has to act', async () => {
    // Arrange
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);
    await holdForAPerson(blog, 'Ship the blog');

    // Act
    const [entry] = liveRunsView(shop).runs;

    // Assert
    expect(entry?.waiting).toBe(true);
    expect(fs.realpathSync.native(entry?.path ?? '')).toBe(
      fs.realpathSync.native(blog)
    );
  });

  it('is empty, with nothing left out and nothing unread, when no run is live in any checkout', () => {
    // Arrange
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(view).toEqual({runs: [], more: 0, unread: []});
  });

  it('lists the live runs of the other checkouts when one checkout’s record cannot be read', () => {
    // Arrange
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);
    const inShop = startRun(shop, 'Checkout fails');
    writeFixture(blog, '.lilcaddie/state/lilcaddie.db', 'not a database');

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(view.runs.map(entry => entry.run.id)).toEqual([inShop]);
  });

  it('names a checkout whose record cannot be read as not read', () => {
    // Arrange
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);
    writeFixture(blog, '.lilcaddie/state/lilcaddie.db', 'not a database');

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(view.unread.map(entry => entry.application)).toEqual(['blog']);
    expect(fs.realpathSync.native(view.unread[0]?.path ?? '')).toBe(
      fs.realpathSync.native(blog)
    );
    expect(view.unread[0]?.problem).not.toBe('');
  });
});

describe('more live runs than the first page lists', () => {
  async function applicationsWithRuns(count: number): Promise<string> {
    const shop = repository('shop');
    await holdForAPerson(shop, 'Ship the shop');
    for (let number = 1; number < count; number++) {
      const other = repository(`app-${number}`);
      addApplication(other);
      startRun(other, `Work ${number}`);
    }
    return shop;
  }

  it('lists exactly 50 runs when 50 are live, and leaves none out', async () => {
    // Arrange
    const shop = await applicationsWithRuns(MAX_LIVE_RUNS);

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(MAX_LIVE_RUNS).toBe(50);
    expect(view.runs).toHaveLength(50);
    expect(view.more).toBe(0);
  });

  it('lists 50 runs when 51 are live, the one waiting on a person first, and says one is not listed', async () => {
    // Arrange
    const shop = await applicationsWithRuns(MAX_LIVE_RUNS + 1);

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(view.runs).toHaveLength(50);
    expect(view.runs[0]?.application).toBe('shop');
    expect(view.more).toBe(1);
  });
});

describe('the list of live runs, asked of the viewer', () => {
  it('is refused with status 401, and sends no run, without the dashboard’s key', async () => {
    // Arrange
    const shop = repository('shop');
    startRun(shop, 'Checkout fails');
    viewer = await startViewer({
      cwd: shop,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });

    // Act
    const response = await fetch(`${viewer.url}${API.live.slice(1)}`);

    // Assert
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain('Checkout fails');
  });

  it('is sent to a request that carries the key', async () => {
    // Arrange
    const shop = repository('shop');
    const inShop = startRun(shop, 'Checkout fails');
    viewer = await startViewer({
      cwd: shop,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });

    // Act
    const response = await fetch(`${viewer.url}${API.live.slice(1)}`, {
      headers: {authorization: `Bearer ${viewer.key}`},
    });

    // Assert
    expect(response.status).toBe(200);
    expect(
      liveRunsSchema
        .parse(await response.json())
        .runs.map(entry => entry.run.id)
    ).toEqual([inShop]);
  });

  it('tells a watching page within 10 seconds when a run starts in another listed checkout', async () => {
    // Arrange
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);
    openProject(blog, {actor: 'test'}).close();
    viewer = await startViewer({
      cwd: shop,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });
    const headers = {authorization: `Bearer ${viewer.key}`};
    const {opened, readFor, changes, stop} = await watch(viewer);
    await opened();
    const before = changes();

    // Act
    const inBlog = startRun(blog, 'Feed is empty');
    await readFor(10_000);

    // Assert
    expect(changes()).toBeGreaterThan(before);
    const listed = liveRunsSchema.parse(
      await (await fetch(`${viewer.url}${API.live.slice(1)}`, {headers})).json()
    );
    expect(listed.runs.map(entry => entry.run.id)).toEqual([inBlog]);
    await stop();
  });

  it('tells a watching page within 5 seconds when a run starts in a checkout made a moment before', async () => {
    // Arrange
    const shop = repository('shop', true);
    openProject(shop, {actor: 'test'}).close();
    viewer = await startViewer({
      cwd: shop,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });
    const headers = {authorization: `Bearer ${viewer.key}`};
    const {opened, readFor, changes, stop} = await watch(viewer);
    await opened();
    const before = changes();
    const second = path.join(base, 'shop.second');

    // Act
    git(shop, 'worktree', 'add', '-q', '-b', 'second', second);
    const inSecond = startRun(second, 'Cart is empty');
    await readFor(4_500);

    // Assert
    expect(changes()).toBeGreaterThan(before);
    const listed = liveRunsSchema.parse(
      await (await fetch(`${viewer.url}${API.live.slice(1)}`, {headers})).json()
    );
    expect(listed.runs.map(entry => entry.run.id)).toEqual([inSecond]);
    await stop();
  });

  it('tells a watching page once, not twice, of one change in the checkout it is looking at', async () => {
    // Arrange
    const shop = repository('shop');
    openProject(shop, {actor: 'test'}).close();
    viewer = await startViewer({
      cwd: shop,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });
    const {opened, readFor, changes, stop} = await watch(viewer);
    await opened();
    const before = changes();

    // Act
    startRun(shop, 'Checkout fails');
    await readFor(7_000);

    // Assert
    expect(changes() - before).toBe(1);
    await stop();
  });

  it('forgets a run that is no longer on the person’s list', () => {
    // Arrange
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);
    startRun(blog, 'Feed is empty');
    forgetApplication(blog);

    // Act
    const view = liveRunsView(shop);

    // Assert
    expect(view.runs).toEqual([]);
  });
});
