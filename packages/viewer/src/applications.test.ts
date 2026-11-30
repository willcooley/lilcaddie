import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {openProject} from '@looprig/core';
import {ENV} from '@looprig/shared';
import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {CHECKOUT_PARAM, applicationsSchema, stateSchema} from './api.js';
import {
  addApplication,
  applicationsFile,
  applicationsView,
  forgetApplication,
  readApplications,
} from './applications.js';
import {startViewer, type Viewer} from './server.js';

// Each test builds real repositories with git.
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

/**
 * A folder with a looprig project in it. Returns its root. It is made a git
 * repository only where a test is about checkouts: git is slow to start, and
 * most of these tests are about the list.
 */
function repository(name: string, inGit = false): string {
  const root = path.join(base, name);
  writeFixture(root, '.looprig/loops/bugfix.json', {
    name: 'bugfix',
    description: 'Reproduce, then fix.',
    phases: [{id: 'reproduce', gates: [{type: 'file', path: 'FIXED'}]}],
  });
  if (!inGit) return root;
  writeFixture(root, '.gitignore', '.looprig/state/\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'first');
  return root;
}

function startRun(checkout: string, goal: string): string {
  const session = openProject(checkout, {actor: 'test'});
  try {
    return session.engine.startRun('bugfix', {goal}).id;
  } finally {
    session.close();
  }
}

beforeEach(() => {
  clearLooprigEnv();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-apps-'));
  // The list is a person's own; a test's is in its own folder.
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

describe('the list of applications', () => {
  it('is empty until something is added, and keeps each repository once', () => {
    const shop = repository('shop');
    expect(readApplications()).toEqual([]);

    expect(addApplication(shop)).toEqual({root: shop, added: true});
    // Named again, from a folder inside it: the same repository.
    fs.mkdirSync(path.join(shop, 'src'));
    expect(addApplication(path.join(shop, 'src'))).toEqual({
      root: shop,
      added: false,
    });
    expect(readApplications()).toEqual([shop]);
    expect(fs.existsSync(applicationsFile())).toBe(true);
  });

  it('refuses a folder with no looprig project, and adds nothing', () => {
    const plain = path.join(base, 'plain');
    fs.mkdirSync(plain);
    expect(() => addApplication(plain)).toThrow();
    expect(readApplications()).toEqual([]);
    expect(fs.existsSync(applicationsFile())).toBe(false);
  });

  it('forgets a repository, leaving its record alone', () => {
    const shop = repository('shop');
    const blog = repository('blog');
    startRun(shop, 'Checkout fails');
    addApplication(shop);
    addApplication(blog);

    expect(forgetApplication(shop)).toBe(true);
    expect(forgetApplication(shop)).toBe(false);
    expect(readApplications()).toEqual([blog]);
    expect(fs.existsSync(path.join(shop, '.looprig', 'state'))).toBe(true);
  });

  it('says a list it cannot read is one, with what to do', () => {
    writeFixture(base, 'home/applications.json', '{"applications": "all"}');
    expect(() => readApplications()).toThrow(/not a list of applications/);
  });
});

describe('applicationsView', () => {
  it('lists the repository it was started in first, then each added, with its work', () => {
    const shop = repository('shop');
    const blog = repository('blog', true);
    git(blog, 'worktree', 'add', '-q', '-b', 'fix/feed', '../blog.fix-feed');
    const runId = startRun(path.join(base, 'blog.fix-feed'), 'Feed is empty');
    addApplication(blog);
    // Added as well as started in: still listed once.
    addApplication(shop);

    const view = applicationsSchema.parse(applicationsView(shop));
    expect(view.problem).toBeNull();
    expect(view.applications.map(app => [app.name, app.here])).toEqual([
      ['shop', true],
      ['blog', false],
    ]);
    const items = view.applications[1]?.items ?? [];
    expect(items.map(item => item.branch)).toEqual(['main', 'fix/feed']);
    expect(items[1]?.run?.id).toBe(runId);
    // Nothing in another repository is the checkout the viewer started in.
    expect(items.every(item => !item.here)).toBe(true);
  });

  it('keeps showing the others when one has gone, or the list cannot be read', () => {
    const shop = repository('shop');
    const gone = repository('gone');
    addApplication(gone);
    fs.rmSync(gone, {recursive: true, force: true});
    const [, missing] = applicationsView(shop).applications;
    expect(missing).toMatchObject({name: 'gone', items: []});
    expect(missing?.problem).toMatch(/not there any more/);

    fs.writeFileSync(applicationsFile(), 'not json');
    const broken = applicationsView(shop);
    expect(broken.problem).toMatch(/is not JSON/);
    expect(broken.applications.map(app => app.name)).toEqual(['shop']);
  });
});

describe('the viewer, asked about another application', () => {
  it('reads a run in a repository on the list, and in no other', async () => {
    const shop = repository('shop');
    const blog = repository('blog');
    const stray = repository('stray');
    startRun(shop, 'Checkout fails');
    startRun(blog, 'Feed is empty');
    startRun(stray, 'Not on the list');
    addApplication(blog);
    viewer = await startViewer({
      cwd: shop,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });

    const {url, key} = viewer;
    const get = (pathAndQuery: string): Promise<Response> =>
      fetch(`${url}${pathAndQuery}`, {
        headers: {authorization: `Bearer ${key}`},
      });

    const view = applicationsSchema.parse(
      await (await get('api/applications')).json()
    );
    const blogId = view.applications[1]?.items[0]?.id ?? '';
    const there = stateSchema.parse(
      await (await get(`api/state?${CHECKOUT_PARAM}=${blogId}`)).json()
    );
    expect(there.runs.map(run => run.goal)).toEqual(['Feed is empty']);

    const strayId = applicationsView(stray).applications[0]?.items[0]?.id;
    const refused = await get(`api/state?${CHECKOUT_PARAM}=${strayId ?? ''}`);
    expect(refused.status).toBe(404);
  });
});
