import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {TOKENS_ACTIVITY, openProject, recordLimits} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubFetchHeaders,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {API, USAGE_HOURS, usageSchema} from './api.js';
import {addApplication} from './applications.js';
import {startViewer, type Viewer} from './server.js';
import {usageView} from './usage.js';

allowLongTests();

let base: string;
let viewer: Viewer | undefined;

function repository(name: string): string {
  const root = path.join(base, name);
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
  return root;
}

function reading(
  root: string,
  harness: string,
  at: string,
  delta: number
): void {
  vi.stubEnv(ENV.now, at);
  const session = openProject(root, {actor: `hook:${harness}`});
  try {
    session.engine.recordActivity({
      source: 'harness',
      name: TOKENS_ACTIVITY,
      ok: true,
      durationMs: 0,
      args: {
        session: 's1',
        input: delta,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        total: delta,
        delta,
      },
    });
  } finally {
    session.close();
  }
}

function reply(project: string, id: string, at: string, tokens: number): void {
  const file = path.join(
    base,
    'user',
    '.claude',
    'projects',
    project,
    's.jsonl'
  );
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.appendFileSync(
    file,
    `${JSON.stringify({
      type: 'assistant',
      timestamp: at,
      message: {id, usage: {input_tokens: tokens, output_tokens: 0}},
    })}\n`
  );
}

beforeEach(() => {
  clearLilCaddieEnv();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-usage-'));
  vi.stubEnv(ENV.userHome, path.join(base, 'user'));
  vi.stubEnv(ENV.home, path.join(base, 'home'));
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

describe('usageView', () => {
  it('counts Claude Code, Codex and Gemini CLI from their session files, and another harness from the records of the applications on the list', () => {
    const shop = repository('shop');
    const blog = repository('blog');
    addApplication(blog);
    reply('shop', 'old', '2026-11-01T00:00:00.000Z', 9_999);
    reply('shop', 'a', '2026-11-30T10:30:00.000Z', 100);
    reply('elsewhere', 'b', '2026-11-30T10:40:00.000Z', 20);
    reply('elsewhere', 'c', '2026-11-30T11:50:00.000Z', 3);
    reading(shop, 'claude', '2026-11-30T11:55:00.000Z', 5_000);
    reading(blog, 'codex', '2026-11-30T11:55:00.000Z', 6_000);
    reading(blog, 'opencode', '2026-11-29T11:30:00.000Z', 7);
    writeFixture(
      path.join(base, 'user'),
      '.codex/sessions/2026/11/30/rollout-2026-11-30T11-00-00-a.jsonl',
      `${JSON.stringify({
        timestamp: '2026-11-30T11:20:00.000Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: {total_tokens: 40},
            last_token_usage: {total_tokens: 40},
          },
          rate_limits: {
            primary: {
              used_percent: 25,
              window_minutes: 300,
              resets_at: Date.parse('2026-11-30T15:00:00.000Z') / 1000,
            },
            secondary: null,
          },
        },
      })}\n`
    );
    writeFixture(
      path.join(base, 'user'),
      '.gemini/tmp/shop/chats/session-2026-11-30T11-00-abcd1234.jsonl',
      `${JSON.stringify({
        id: 'g1',
        timestamp: '2026-11-30T11:30:00.000Z',
        type: 'gemini',
        tokens: {total: 9},
      })}\n`
    );
    vi.stubEnv(ENV.now, '2026-11-30T12:00:00.000Z');

    const view = usageSchema.parse(usageView(shop));

    expect(view).toMatchObject({
      until: '2026-11-30T12:00:00.000Z',
      records: 2,
      transcripts: 4,
      limits: [
        {
          harness: 'codex',
          window: 'five_hour',
          hours: 5,
          used: 25,
          at: '2026-11-30T11:20:00.000Z',
          resetsAt: '2026-11-30T15:00:00.000Z',
          history: [{at: '2026-11-30T11:20:00.000Z', used: 25}],
        },
      ],
      unread: [],
      truncated: false,
    });
    expect(view.harnesses.map(entry => entry.harness)).toEqual([
      'claude',
      'codex',
      'gemini',
      'opencode',
    ]);
    const [claude, codex, gemini, opencode] = view.harnesses;
    expect(claude?.hours).toHaveLength(USAGE_HOURS);
    expect(claude?.hours.slice(-2)).toEqual([120, 3]);
    expect(claude?.hours.reduce((sum, hour) => sum + hour, 0)).toBe(123);
    expect(codex?.hours.reduce((sum, hour) => sum + hour, 0)).toBe(40);
    expect(gemini?.hours.at(-1)).toBe(9);
    expect(opencode?.hours.at(-25)).toBe(7);
  });

  it('has no harness where nothing was counted, and makes no store by looking', () => {
    const shop = repository('shop');

    expect(usageView(shop)).toMatchObject({harnesses: [], records: 1});
    expect(fs.existsSync(path.join(shop, '.lilcaddie', 'state'))).toBe(false);
  });

  it('says how much of each limit is used, with how long the limit runs', () => {
    const shop = repository('shop');
    vi.stubEnv(ENV.now, '2026-11-30T11:00:00.000Z');
    recordLimits(
      'claude',
      JSON.stringify({
        rate_limits: {
          five_hour: {
            used_percentage: 40,
            resets_at: Date.parse('2026-11-30T14:00:00.000Z') / 1000,
          },
        },
      })
    );
    vi.stubEnv(ENV.now, '2026-11-30T12:00:00.000Z');

    expect(usageSchema.parse(usageView(shop)).limits).toEqual([
      {
        harness: 'claude',
        window: 'five_hour',
        hours: 5,
        used: 40,
        at: '2026-11-30T11:00:00.000Z',
        resetsAt: '2026-11-30T14:00:00.000Z',
        history: [{at: '2026-11-30T11:00:00.000Z', used: 40}],
      },
    ]);
  });

  it('names an application it cannot read and still answers for the rest', () => {
    const shop = repository('shop');
    const gone = repository('gone');
    addApplication(gone);
    fs.rmSync(gone, {recursive: true, force: true});
    reply('shop', 'a', '2026-11-30T11:30:00.000Z', 5);
    vi.stubEnv(ENV.now, '2026-11-30T12:00:00.000Z');

    const view = usageView(shop);

    expect(view.unread).toEqual(['gone']);
    expect(view.harnesses[0]?.hours.at(-1)).toBe(5);
  });

  it('is served to a page that carries the viewer’s key, and to no other', async () => {
    const shop = repository('shop');
    reply('shop', 'a', '2026-11-30T11:30:00.000Z', 5);
    vi.stubEnv(ENV.now, '2026-11-30T12:00:00.000Z');
    viewer = await startViewer({
      cwd: shop,
      port: 0,
      assetsDir: path.join(base, 'page'),
    });

    const refused = await fetch(`${viewer.url}${API.usage.slice(1)}`);
    expect(refused.status).toBe(401);

    stubFetchHeaders({authorization: `Bearer ${viewer.key}`});
    const answered = await fetch(`${viewer.url}${API.usage.slice(1)}`);
    expect(answered.status).toBe(200);
    expect(
      usageSchema.parse(await answered.json()).harnesses[0]?.hours.at(-1)
    ).toBe(5);
  });
});
