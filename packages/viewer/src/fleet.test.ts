import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {PROMPT_ACTIVITY, TOKENS_ACTIVITY, openProject} from '@lilcaddie/core';
import {ENV, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubFetchHeaders,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {API, fleetSchema} from './api.js';
import {addApplication} from './applications.js';
import {fleetView} from './fleet.js';
import {startViewer, type Viewer} from './server.js';
import {fleetSentence} from './web/fleet_page.js';

allowLongTests();

let base: string;
let viewer: Viewer | undefined;

function repository(name: string): string {
  const root = path.join(base, name);
  writeFixture(root, '.lilcaddie/loops/held.json', {
    name: 'held',
    phases: [{id: 'only', gates: [{type: 'approval'}]}],
  });
  return root;
}

function heard(
  root: string,
  harness: string,
  session: string,
  at: string,
  tokens?: number
): void {
  vi.stubEnv(ENV.now, at);
  const project = openProject(root, {actor: `hook:${harness}`});
  try {
    project.engine.recordActivity({
      source: 'harness',
      name: tokens === undefined ? PROMPT_ACTIVITY : TOKENS_ACTIVITY,
      ok: true,
      durationMs: 0,
      args:
        tokens === undefined
          ? {prompt: 'Go on', chars: 5, session}
          : {
              session,
              input: tokens,
              output: 0,
              cacheRead: 0,
              cacheWrite: 0,
              total: tokens,
              delta: tokens,
            },
    });
  } finally {
    project.close();
  }
}

beforeEach(() => {
  clearLilCaddieEnv();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-fleet-'));
  vi.stubEnv(ENV.applications, path.join(base, 'home', 'applications.json'));
  writeFixture(base, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(base, 'page/app.js', 'export {};');
  writeFixture(base, 'page/app.css', 'body{}');
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await viewer?.close();
  viewer = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
});

describe('fleetView', () => {
  it('lists each session of each harness across the applications, the latest first', () => {
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);
    heard(shop, 'claude', 'old', '2026-11-28T09:00:00.000Z');
    heard(shop, 'claude', 's1', '2026-11-30T10:00:00.000Z');
    heard(shop, 'claude', 's1', '2026-11-30T10:05:00.000Z', 1_200);
    heard(blog, 'codex', 's2', '2026-11-30T11:58:00.000Z');
    vi.stubEnv(ENV.now, '2026-11-30T12:00:00.000Z');

    const view = fleetSchema.parse(fleetView(shop));

    expect(view).toMatchObject({
      now: '2026-11-30T12:00:00.000Z',
      records: 2,
      unread: [],
      truncated: false,
    });
    expect(view.agents).toMatchObject([
      {
        application: 'blog',
        here: false,
        harness: 'codex',
        session: 's2',
        prompts: 1,
        tokens: 0,
        run: null,
        holdsCheckout: false,
        state: 'working',
      },
      {
        application: 'shop',
        here: true,
        harness: 'claude',
        session: 's1',
        firstAt: '2026-11-30T10:00:00.000Z',
        lastAt: '2026-11-30T10:05:00.000Z',
        prompts: 1,
        tokens: 1_200,
        state: 'quiet',
      },
    ]);
    expect(fleetSentence(view.agents)).toBe(
      'Nothing is waiting on you, and 1 session is working.'
    );
  });

  it('says a session waits on a person when the run it was on is held, and who holds the checkout', async () => {
    const shop = repository('shop');
    vi.stubEnv(ENV.now, '2026-11-30T11:45:00.000Z');
    const project = openProject(shop, {actor: 'test'});
    let run: RunId;
    try {
      run = project.engine.startRun('held', {goal: 'Ship it'}).id;
      project.engine.claimCheckout('s1', 'claude');
    } finally {
      project.close();
    }
    heard(shop, 'claude', 's1', '2026-11-30T11:59:00.000Z');
    const held = openProject(shop, {actor: 'test'});
    try {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        if (held.engine.getRun(run).status !== 'active') break;
        await held.engine.advance();
      }
      expect(held.engine.getRun(run).status).not.toBe('active');
    } finally {
      held.close();
    }
    vi.stubEnv(ENV.now, '2026-11-30T12:00:00.000Z');

    const [agent] = fleetView(shop).agents;

    expect(agent).toMatchObject({
      session: 's1',
      holdsCheckout: true,
      state: 'waiting',
      run: {id: run, loop: 'held'},
    });
    expect(fleetSentence([agent].filter(found => found !== undefined))).toBe(
      '1 session is waiting on you, and no session is working.'
    );
  });

  it('has nobody where nothing was recorded, and makes no store by looking', () => {
    const shop = repository('shop');

    const view = fleetView(shop);

    expect(view).toMatchObject({agents: [], records: 1});
    expect(fleetSentence(view.agents)).toBe(
      'No session has been heard from in the last 24 hours.'
    );
    expect(fs.existsSync(path.join(shop, '.lilcaddie', 'state'))).toBe(false);
  });

  it('names an application it cannot read and still answers for the rest', () => {
    const shop = repository('shop');
    const gone = repository('gone');
    addApplication(gone);
    fs.rmSync(gone, {recursive: true, force: true});
    heard(shop, 'claude', 's1', '2026-11-30T11:30:00.000Z');
    vi.stubEnv(ENV.now, '2026-11-30T12:00:00.000Z');

    const view = fleetView(shop);

    expect(view.unread).toEqual(['gone']);
    expect(view.agents).toHaveLength(1);
  });

  it('is served to a page that carries the viewer’s key, and to no other', async () => {
    const shop = repository('shop');
    heard(shop, 'claude', 's1', '2026-11-30T11:30:00.000Z');
    vi.stubEnv(ENV.now, '2026-11-30T12:00:00.000Z');
    viewer = await startViewer({
      cwd: shop,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });

    const refused = await fetch(`${viewer.url}${API.fleet.slice(1)}`);
    expect(refused.status).toBe(401);

    stubFetchHeaders({authorization: `Bearer ${viewer.key}`});
    const answered = await fetch(`${viewer.url}${API.fleet.slice(1)}`);
    expect(answered.status).toBe(200);
    expect(fleetSchema.parse(await answered.json()).agents[0]?.session).toBe(
      's1'
    );
  });
});
