import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {LilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {
  API,
  actedSchema,
  problemSchema,
  sandboxPlanSchema,
  sandboxSchema,
  type SandboxActRequest,
  type SandboxAsk,
  type SandboxView,
} from './api.js';
import type {SandboxDesk} from './sandbox.js';
import {startViewer, type Viewer, type ViewerOptions} from './server.js';

allowLongTests();

let root: string;
let home: string;
let viewer: Viewer | undefined;

const SEEN: SandboxView = {
  available: true,
  problem: null,
  now: '2026-12-05T00:00:00.000Z',
  containers: [
    {
      name: 'lilcaddie-sandbox-aaaa',
      kind: 'helper',
      running: true,
      repository: 'aaaa',
      startedAt: '2026-12-04T10:00:00.000Z',
      memoryBytes: 37_000_000,
      memoryLimitBytes: 8_000_000_000,
      cpuPercent: 0.4,
      diskBytes: 16_400,
    },
  ],
  memory: {
    usedBytes: 37_000_000,
    totalBytes: 8_000_000_000,
    others: 1,
    othersBytes: 900_000_000,
  },
  held: [
    {
      kind: 'image',
      name: 'lilcaddie-sandbox:local',
      bytes: 2_310_000_000,
      at: null,
      note: 'a sandbox image',
      inUse: true,
      complete: true,
    },
  ],
  diskBytes: 2_310_016_400,
};

interface Asked {
  readonly plans: SandboxAsk[];
  readonly acts: SandboxActRequest[];
}

function desk(
  asked: Asked,
  read: SandboxDesk['read'] = () => Promise.resolve(SEEN)
): SandboxDesk {
  return {
    read,
    plan: ask => {
      asked.plans.push(ask);
      return Promise.resolve({
        steps: [{what: 'lilcaddie-sandbox-aaaa: a helper', bytes: 16_400}],
        kept: [],
        digest: 'd1',
      });
    },
    act: request => {
      asked.acts.push(request);
      return request.digest === 'd1'
        ? Promise.resolve('Removed 1 of 1.')
        : Promise.reject(
            new LilCaddieError('What this would remove has changed.', {
              code: 'E_DRIFT',
              hint: 'Read what it lists now.',
            })
          );
    },
  };
}

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-viewer-sandbox-'));
  writeFixture(root, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(async () => {
  await viewer?.close();
  viewer = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

async function start(options: Partial<ViewerOptions>): Promise<Viewer> {
  viewer = await startViewer({
    cwd: root,
    port: 0,
    assetsDir: path.join(root, 'page'),
    ...options,
  });
  return viewer;
}

async function seen(started: Viewer): Promise<SandboxView> {
  const response = await fetch(`${started.url}${API.sandbox.slice(1)}`, {
    headers: {authorization: `Bearer ${started.key}`},
  });
  expect(response.status).toBe(200);
  return sandboxSchema.parse(await response.json());
}

function own(started: Viewer): Record<string, string> {
  return {
    authorization: `Bearer ${started.key}`,
    origin: started.url.slice(0, -1),
    'content-type': 'application/json',
  };
}

async function post(
  started: Viewer,
  address: string,
  body: unknown,
  headers: Record<string, string> = own(started)
): Promise<{status: number; body: unknown}> {
  const response = await fetch(`${started.url}${address.slice(1)}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return {status: response.status, body: await response.json()};
}

const STOP: SandboxAsk = {action: 'stop', names: ['lilcaddie-sandbox-aaaa']};

describe('the viewer’s sandbox page', () => {
  it('shows what the desk it was given saw', async () => {
    const started = await start({sandbox: desk({plans: [], acts: []})});

    expect(await seen(started)).toEqual(SEEN);
  });

  it('says it is not available in a viewer given no desk', async () => {
    const view = await seen(await start({}));

    expect(view.available).toBe(false);
    expect(view.problem).toBeNull();
    expect(view.containers).toEqual([]);
  });

  it('shows why, and what to do, when Docker does not answer', async () => {
    const started = await start({
      sandbox: desk({plans: [], acts: []}, () =>
        Promise.reject(
          new LilCaddieError('Docker would not say what it holds.', {
            code: 'E_NOT_FOUND',
            hint: 'Start Docker and run this again.',
          })
        )
      ),
    });

    const view = await seen(started);

    expect(view.available).toBe(true);
    expect(view.problem).toContain('Docker would not say what it holds.');
    expect(view.problem).toContain('Start Docker');
  });

  it('is shown only to a page that carries the viewer’s key', async () => {
    const started = await start({sandbox: desk({plans: [], acts: []})});

    const response = await fetch(`${started.url}${API.sandbox.slice(1)}`);

    expect(response.status).toBe(401);
  });
});

describe('a button on the sandbox page', () => {
  it('lists what it would remove, then removes exactly that list', async () => {
    const asked: Asked = {plans: [], acts: []};
    const started = await start({actions: {by: 'pat'}, sandbox: desk(asked)});

    const planned = await post(started, API.sandboxPlan, STOP);
    const plan = sandboxPlanSchema.parse(planned.body);
    const acted = await post(started, API.sandboxAct, {
      ask: STOP,
      digest: plan.digest,
    });

    expect(planned.status).toBe(200);
    expect(asked.plans).toEqual([STOP]);
    expect(acted.status).toBe(200);
    expect(actedSchema.parse(acted.body).said).toBe('Removed 1 of 1.');
    expect(asked.acts).toEqual([{ask: STOP, digest: 'd1'}]);
  });

  it('removes nothing when what would go has changed since it was listed', async () => {
    const started = await start({
      actions: {by: 'pat'},
      sandbox: desk({plans: [], acts: []}),
    });

    const acted = await post(started, API.sandboxAct, {
      ask: STOP,
      digest: 'an older plan',
    });

    expect(acted.status).toBe(409);
    expect(problemSchema.parse(acted.body).error).toContain('has changed');
  });

  it('does nothing in a viewer whose buttons are off', async () => {
    const asked: Asked = {plans: [], acts: []};
    const started = await start({sandbox: desk(asked)});

    const planned = await post(started, API.sandboxPlan, STOP);
    const acted = await post(started, API.sandboxAct, {
      ask: STOP,
      digest: 'd1',
    });

    expect(planned.status).toBe(403);
    expect(acted.status).toBe(403);
    expect(asked).toEqual({plans: [], acts: []});
  });

  it('does nothing for a request that is not from the viewer’s own page', async () => {
    const asked: Asked = {plans: [], acts: []};
    const started = await start({actions: {by: 'pat'}, sandbox: desk(asked)});
    const body = {ask: STOP, digest: 'd1'};

    const noKey = await post(started, API.sandboxAct, body, {
      ...own(started),
      authorization: 'Bearer wrong',
    });
    const elsewhere = await post(started, API.sandboxAct, body, {
      ...own(started),
      origin: 'http://attacker.example',
    });

    expect(noKey.status).toBe(401);
    expect(elsewhere.status).toBe(403);
    expect(asked.acts).toEqual([]);
  });

  it('refuses an ask it does not know, and one with anything more on it', async () => {
    const asked: Asked = {plans: [], acts: []};
    const started = await start({actions: {by: 'pat'}, sandbox: desk(asked)});

    for (const ask of [
      {action: 'prune'},
      {action: 'stop', names: []},
      {...STOP, force: true},
      {action: 'clear', olderThanHours: 0, copies: false, buildCache: false},
      {
        action: 'clear',
        olderThanHours: 24,
        copies: false,
        buildCache: false,
        stateOf: root,
      },
    ]) {
      expect((await post(started, API.sandboxPlan, ask)).status).toBe(400);
      expect(
        (await post(started, API.sandboxAct, {ask, digest: 'd1'})).status
      ).toBe(400);
    }
    expect(asked).toEqual({plans: [], acts: []});
  });

  it('has nothing to act through in a viewer given no desk', async () => {
    const started = await start({actions: {by: 'pat'}});

    const planned = await post(started, API.sandboxPlan, STOP);

    expect(planned.status).toBe(404);
    expect(problemSchema.parse(planned.body).error).toContain(
      'lilcaddie sandbox clear'
    );
  });
});
