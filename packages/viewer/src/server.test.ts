import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  breakGlass,
  openProject,
  openStore,
} from '@lilcaddie/core';
import {isLilCaddieError, parseId} from '@lilcaddie/shared';
import {
  allowLongTests,
  PLANTED_LAYOUTS,
  plantRepository,
  stubFetchHeaders,
  writeFixture,
} from '@lilcaddie/testing';

import {
  API,
  problemSchema,
  recordsSchema,
  reportSchema,
  runDetailSchema,
  stateSchema,
  type StateView,
} from './api.js';
import {startViewer, type Viewer} from './server.js';

allowLongTests();

let root: string;
let assets: string;
let viewer: Viewer | undefined;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-viewer-'));
  assets = path.join(root, 'page');
  writeFixture(root, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(root, 'page/app.js', 'export {};');
  writeFixture(root, 'page/app.css', 'body{}');
  writeFixture(root, 'page/fonts/overpass-latin-400-normal.woff2', 'font');
  writeFixture(root, 'page/manifest.webmanifest', '{"name":"page"}');
  writeFixture(root, 'page/icon.svg', '<svg/>');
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
      {
        id: 'fix',
        gates: [{type: 'file', path: 'FIXED'}],
        onFail: {retry: 1, then: {goto: 'reproduce'}},
      },
    ],
  });
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await viewer?.close();
  viewer = undefined;
  fs.rmSync(root, {recursive: true, force: true});
});

async function start(): Promise<Viewer> {
  viewer = await startViewer({cwd: root, port: 0, assetsDir: assets});
  stubFetchHeaders({authorization: `Bearer ${viewer.key}`});
  return viewer;
}

async function runBugfix(): Promise<string> {
  const session = openProject(root, {actor: 'test'});
  try {
    const run = session.engine.startRun('bugfix', {goal: 'Login fails'});
    session.engine.addEvidence({kind: 'reproduction', summary: 'seen it'});
    await session.engine.advance();
    await session.engine.advance();
    session.engine.recordActivity({
      source: 'mcp',
      name: 'map_search',
      ok: true,
      durationMs: 5,
      args: {query: 'login'},
    });
    return run.id;
  } finally {
    session.close();
  }
}

async function getState(url: string): Promise<StateView> {
  const response = await fetch(`${url}api/state`);
  expect(response.status).toBe(200);
  return stateSchema.parse(await response.json());
}

/** The residue a run's detail carries for its approval: the lines a person is shown before approving and whether it could be read, and nothing else. */
const residueServedSchema = z.object({
  residue: z
    .object({
      entries: z.array(z.string()),
      readable: z.boolean(),
    })
    .strict(),
});

/** A run of a loop whose one gate is a person's approval, waiting for it having rested on nothing. Gives its id. */
async function waitingOnNothing(): Promise<string> {
  writeFixture(root, '.lilcaddie/loops/ship.json', {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  });
  const session = openProject(root, {actor: 'test'});
  try {
    const runId = session.engine.startRun('ship').id;
    await session.engine.advance();
    return runId;
  } finally {
    session.close();
  }
}

/**
 * Gives the run a break-glass row whose paths are not JSON, made by event #1:
 * its residue cannot then be read whole.
 */
function breakGlassUnreadable(runId: string): void {
  const store = openStore(
    path.join(root, '.lilcaddie', 'state', 'lilcaddie.db')
  );
  try {
    store.write(tx => {
      tx.insert(breakGlass)
        .values({
          runId: parseId('run', runId),
          reason: 'Unreadable on purpose.',
          by: 'ada',
          paths: 'not json',
          expiresAt: '2026-01-10T13:00:00.000Z',
          eventSeq: 1,
          createdAt: '2026-01-10T12:00:00.000Z',
        })
        .run();
    });
  } finally {
    store.close();
  }
}

/** The lines that say why the residue of a run given an unreadable break-glass row could not be read, and what to do. */
const UNREADABLE_LINES = [
  "The run's residue could not be read: The record of a break-glass made by event #1 cannot be read, so the residue of its run cannot be given whole.",
  'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.',
];

const approvals = (): number => {
  const session = openProject(root, {actor: 'test'});
  try {
    return session.engine.queryLedger({kind: 'approval.granted'}).events.length;
  } finally {
    session.close();
  }
};

function rawRequest(
  port: number,
  options: http.RequestOptions
): Promise<{status: number; body: string}> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {host: '127.0.0.1', port, ...options},
      response => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => (body += chunk));
        response.on('end', () => {
          resolve({status: response.statusCode ?? 0, body});
        });
      }
    );
    request.on('error', reject);
    request.end();
  });
}

describe('the viewer', () => {
  it('lists every workflow the project defines, run or not', async () => {
    const {url} = await start();
    const state = await getState(url);
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);

    expect(state.project).toBe(path.basename(root));
    expect(state.runs).toEqual([]);
    expect(state.workflows.map(workflow => workflow.name)).toEqual([
      'bugfix',
      'idle',
    ]);
    const bugfix = state.workflows[0];
    expect(bugfix?.description).toBe('Reproduce, then fix.');
    expect(bugfix?.phases?.map(phase => phase.state)).toEqual([
      'ahead',
      'ahead',
    ]);
    expect(bugfix?.phases?.[0]?.gates.map(gate => gate.state)).toEqual([
      'unknown',
    ]);
  });

  it('shows where a run is, how each gate came out, and where a failure sends it', async () => {
    const runId = await runBugfix();
    const {url} = await start();
    const state = await getState(url);

    const run = state.runs.find(found => found.id === runId);
    expect(run).toMatchObject({
      loop: 'bugfix',
      goal: 'Login fails',
      status: 'active',
      live: true,
      phase: 'fix',
    });
    expect(run?.phases?.map(phase => [phase.id, phase.state])).toEqual([
      ['reproduce', 'done'],
      ['fix', 'current'],
    ]);
    expect(run?.phases?.[0]?.gates[0]).toMatchObject({state: 'pass'});
    expect(run?.phases?.[1]?.gates[0]).toMatchObject({
      state: 'fail',
      description: 'file: FIXED exists',
    });
    expect(run?.phases?.[1]).toMatchObject({
      onFail: 'goto',
      goto: 'reproduce',
      retries: 1,
    });
    expect(state.cursor.runId).toBe(runId);
    expect(state.head).toBeGreaterThan(0);
  });

  it('gives a phase gone back to a visit for each time it was entered, each ending where the next phase began', async () => {
    const runId = await runBugfix();
    const session = openProject(root, {actor: 'test'});
    try {
      await session.engine.advance();
      session.engine.addEvidence({kind: 'reproduction', summary: 'again'});
      await session.engine.advance();
    } finally {
      session.close();
    }
    const {url} = await start();

    const state = await getState(url);

    const phases = state.runs.find(found => found.id === runId)?.phases ?? [];
    const [reproduce, fix] = phases.map(phase => phase.visits);
    expect(reproduce).toHaveLength(2);
    expect(fix).toHaveLength(2);
    expect(reproduce?.[0]?.leftAt).toBe(fix?.[0]?.enteredAt);
    expect(fix?.[0]?.leftAt).toBe(reproduce?.[1]?.enteredAt);
    expect(reproduce?.[1]?.leftAt).toBe(fix?.[1]?.enteredAt);
    expect(fix?.[1]?.leftAt).toBeNull();
  });

  it('gives a run’s ledger and tool calls, newest first, without one burying the other', async () => {
    const runId = await runBugfix();
    const {url} = await start();

    const response = await fetch(`${url}api/runs/${runId}`);
    const detail = runDetailSchema.parse(await response.json());

    expect(detail.run.id).toBe(runId);
    const kinds = detail.events.map(event => event.kind);
    expect(kinds).toContain('run.started');
    expect(kinds).toContain('gates.evaluated');
    expect(kinds).not.toContain('activity.recorded');
    expect(detail.events.map(event => event.seq)).toEqual(
      [...detail.events.map(event => event.seq)].sort((a, b) => b - a)
    );
    expect(detail.activity.map(call => call.name)).toEqual(['map_search']);
    expect(detail.truncated).toBe(false);
  });

  it('shows the questions the agent raised, what it answered, the prompts and the tokens', async () => {
    const runId = await runBugfix();
    const session = openProject(root, {actor: 'test'});
    try {
      session.engine.recordDecision({
        question: 'Reset the session, or only the token?',
        chosen: 'Reset the session',
        options: ['Reset the session', 'Only the token'],
        rationale: 'The failing test logs in with a stale session.',
        reversibility: 'two-way',
        confidence: 0.9,
      });
      session.engine.recordDecision({
        question: 'Drop the legacy sessions table?',
        chosen: 'Drop it',
        options: ['Drop it', 'Leave it'],
        rationale: 'Nothing reads it.',
        reversibility: 'one-way',
        confidence: 0.9,
      });
      session.engine.recordActivity({
        source: 'harness',
        name: PROMPT_ACTIVITY,
        ok: true,
        durationMs: 0,
        args: {prompt: 'Fix the login bug.', chars: 18, session: 's1'},
      });
      session.engine.recordActivity({
        source: 'harness',
        name: TOKENS_ACTIVITY,
        ok: true,
        durationMs: 0,
        args: {
          session: 's1',
          input: 10,
          output: 20,
          cacheRead: 300,
          cacheWrite: 40,
          total: 370,
          delta: 370,
        },
      });
    } finally {
      session.close();
    }
    const {url} = await start();

    const detail = runDetailSchema.parse(
      await (await fetch(`${url}api/runs/${runId}`)).json()
    );

    expect(
      detail.decisions.map(decision => [decision.chosen, decision.status])
    ).toEqual([
      ['Reset the session', 'applied'],
      ['Drop it', 'pending-approval'],
    ]);
    expect(detail.decisions[0]).toMatchObject({
      question: 'Reset the session, or only the token?',
      options: ['Reset the session', 'Only the token'],
      source: 'agent',
    });
    expect(detail.prompts.map(prompt => prompt.text)).toEqual([
      'Fix the login bug.',
    ]);
    expect(detail.tokens).toMatchObject([
      {delta: 370, total: 370, input: 10, output: 20, cacheRead: 300},
    ]);
    expect(detail.activity.map(call => call.name)).toEqual(['map_search']);

    expect(detail.decisions[0]).toMatchObject({runId, loop: 'bugfix'});
    expect(detail.prompts[0]).toMatchObject({runId, loop: 'bugfix'});
    expect(detail.events[0]).toMatchObject({runId, loop: 'bugfix'});

    const answer = await fetch(`${url}${API.records.slice(1)}`);
    expect(answer.status).toBe(200);
    const records = recordsSchema.parse(await answer.json());
    expect(records.decisions.map(decision => decision.question)).toEqual([
      'Drop the legacy sessions table?',
      'Reset the session, or only the token?',
    ]);
    expect(records.decisions[0]).toMatchObject({
      status: 'pending-approval',
      runId,
      loop: 'bugfix',
    });
    expect(records.prompts).toMatchObject([
      {text: 'Fix the login bug.', runId, loop: 'bugfix'},
    ]);
    expect(records.tokens).toMatchObject([
      {total: 370, delta: 370, runId, loop: 'bugfix'},
    ]);
    expect(records.calls.map(call => call.name)).toEqual(['map_search']);
    expect(records.events.map(event => event.seq)).toEqual(
      [...records.events.map(event => event.seq)].sort((a, b) => b - a)
    );
    expect(records.events.map(event => event.kind)).not.toContain(
      'activity.recorded'
    );

    const state = await getState(url);
    expect(state.runs.find(found => found.id === runId)).toMatchObject({
      tokens: 370,
      questions: 2,
      questionsWaiting: 1,
    });
    expect(state.waiting).toMatchObject([
      {
        runId,
        loop: 'bugfix',
        question: 'Drop the legacy sessions table?',
        chosen: 'Drop it',
      },
    ]);
    expect(state.recent.length).toBeGreaterThan(0);
    const started = state.recent.find(event => event.kind === 'run.started');
    expect(started?.payload).toContain('"goal":"Login fails"');
    expect(state.recent.map(event => event.seq)).toEqual(
      [...state.recent.map(event => event.seq)].sort((a, b) => b - a)
    );
    expect(state.recent.map(event => event.kind)).not.toContain(
      'activity.recorded'
    );
    expect(state.recent.find(event => event.runId === runId)?.loop).toBe(
      'bugfix'
    );
  });

  it('says a run with no token readings has none, not zero', async () => {
    const runId = await runBugfix();
    const {url} = await start();

    const state = await getState(url);

    expect(state.runs.find(found => found.id === runId)).toMatchObject({
      tokens: null,
      questions: 0,
      questionsWaiting: 0,
    });
    expect(state.waiting).toEqual([]);
  });

  it('answers a bad run id and an unknown one as errors the page can show', async () => {
    const {url} = await start();
    for (const [id, status] of [
      ['not-an-id', 400],
      ['r_zzzzzzzzzzzz', 404],
    ] as const) {
      const response = await fetch(`${url}api/runs/${id}`);
      expect(response.status).toBe(status);
      expect(problemSchema.parse(await response.json()).error).not.toBe('');
    }
  });

  it('serves with a run that waits for approval the lines of its residue, as `lilcaddie residue` prints them, and their total', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/checked.json', {
      name: 'checked',
      phases: [
        {
          id: 'check',
          gates: [
            {id: 'tested', type: 'evidence', kind: 'tests'},
            {type: 'approval'},
          ],
        },
      ],
    });
    const session = openProject(root, {actor: 'test'});
    let runId: string;
    try {
      runId = session.engine.startRun('checked').id;
      session.engine.addEvidence({kind: 'tests', summary: 'They pass.'});
      await session.engine.advance();
    } finally {
      session.close();
    }
    const {url} = await start();

    // Act
    const response = await fetch(`${url}api/runs/${runId}`);

    // Assert
    expect(response.status).toBe(200);
    const served = residueServedSchema.safeParse(await response.json());
    expect(served.success ? served.data.residue : null).toEqual({
      entries: [
        'What this run rested on (1):',
        `- gate: "tested" passed, basis: reported (the agent's word)`,
      ],
      readable: true,
    });
  });

  it('serves with a run that waits for approval having rested on nothing the one line that says so, and a total of 0', async () => {
    // Arrange
    const runId = await waitingOnNothing();
    const {url} = await start();

    // Act
    const response = await fetch(`${url}api/runs/${runId}`);

    // Assert
    expect(response.status).toBe(200);
    const served = residueServedSchema.safeParse(await response.json());
    expect(served.success ? served.data.residue : null).toEqual({
      entries: [
        'The run rested on no exceptions, and on no reported or exit-code-only passes.',
      ],
      readable: true,
    });
  });

  it('declares in a run detail’s own schema whether the residue could be read, true where it could', async () => {
    // Arrange
    const runId = await waitingOnNothing();
    const {url} = await start();

    // Act
    const response = await fetch(`${url}api/runs/${runId}`);

    // Assert
    expect(response.status).toBe(200);
    const detail = runDetailSchema.safeParse(await response.json());
    expect(detail.success ? detail.data.residue : null).toEqual({
      entries: [
        'The run rested on no exceptions, and on no reported or exit-code-only passes.',
      ],
      readable: true,
    });
  });

  it('still serves a run’s detail where its residue could not be read, the residue saying why and marked not readable, approving nothing', async () => {
    // Arrange
    const runId = await waitingOnNothing();
    breakGlassUnreadable(runId);
    const {url} = await start();

    // Act
    const response = await fetch(`${url}api/runs/${runId}`);

    // Assert
    expect(response.status).toBe(200);
    const detail = runDetailSchema.safeParse(await response.json());
    expect(detail.success ? detail.data.run.id : null).toBe(runId);
    const residue = detail.success ? detail.data.residue : null;
    expect(residue).toMatchObject({readable: false});
    expect(Object.keys(residue ?? {}).sort()).toEqual(['entries', 'readable']);
    // The message may carry its hint on a line of its own: each line is read.
    const lines = (residue?.entries ?? []).flatMap(entry => entry.split('\n'));
    expect(lines[0]).toBe(UNREADABLE_LINES[0]);
    expect(lines).toContain(UNREADABLE_LINES[1]);
    expect(approvals()).toBe(0);
  });

  it('serves the page, and nothing else from disk', async () => {
    const {url} = await start();
    const page = await fetch(url);
    expect(page.headers.get('content-type')).toMatch(/^text\/html/);
    expect(await page.text()).toContain('<title>page</title>');
    expect((await fetch(`${url}app.js`)).status).toBe(200);
    writeFixture(root, 'page/diagrams.js', 'export {};');
    const diagrams = await fetch(`${url}diagrams.js`);
    expect(diagrams.status).toBe(200);
    expect(diagrams.headers.get('content-type')).toContain('text/javascript');
    const font = await fetch(`${url}fonts/overpass-latin-400-normal.woff2`);
    expect(font.status).toBe(200);
    expect(font.headers.get('content-type')).toBe('font/woff2');
    for (const outside of [
      'fonts/some-other-font.woff2',
      'fonts/LICENSE-overpass.txt',
      '.lilcaddie/loops/bugfix.json',
      '..%2f..%2fpackage.json',
    ]) {
      expect((await fetch(`${url}${outside}`)).status).toBe(404);
    }
  });

  it('serves what a phone needs to keep the page on its home screen, to anyone, since neither holds the record', async () => {
    const {url} = await start();
    const manifest = await fetch(`${url}manifest.webmanifest`);
    expect(manifest.status).toBe(200);
    expect(manifest.headers.get('content-type')).toMatch(
      /^application\/manifest\+json/
    );
    const icon = await fetch(`${url}icon.svg`);
    expect(icon.status).toBe(200);
    expect(icon.headers.get('content-type')).toBe('image/svg+xml');
  });

  it('gives the last day as the page `lilcaddie report` prints', async () => {
    const {url} = await start();
    await runBugfix();

    const response = await fetch(`${url}${API.report.slice(1)}`);
    expect(response.status).toBe(200);
    const report = reportSchema.parse(await response.json());

    expect(report.hours).toBe(24);
    expect(report.text).toContain('lilcaddie report');
  });

  it('is read-only: anything but GET is refused', async () => {
    const {url} = await start();
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const response = await fetch(`${url}api/state`, {method});
      expect(response.status).toBe(405);
      expect(response.headers.get('allow')).toBe('GET');
    }
  });

  it('refuses a request sent to it under another host name', async () => {
    const {port, key} = await start();
    const authorization = `Bearer ${key}`;
    const rebound = await rawRequest(port, {
      path: '/api/state',
      headers: {host: 'attacker.example', authorization},
    });
    expect(rebound.status).toBe(403);
    const honest = await rawRequest(port, {
      path: '/api/state',
      headers: {host: `localhost:${port}`, authorization},
    });
    expect(honest.status).toBe(200);
  });

  it('answers to a name the person gave it, and to no other', async () => {
    viewer = await startViewer({
      cwd: root,
      port: 0,
      assetsDir: assets,
      hosts: ['Box.Tailnet.ts.net', 'box.lan:8080'],
    });
    const {port, key} = viewer;
    const authorization = `Bearer ${key}`;
    for (const host of [
      'box.tailnet.ts.net',
      'BOX.tailnet.ts.net',
      'box.lan:8080',
    ]) {
      const named = await rawRequest(port, {
        path: '/api/state',
        headers: {host, authorization},
      });
      expect(named.status, host).toBe(200);
    }
    for (const host of [
      'attacker.example',
      'box.lan',
      'box.tailnet.ts.net:81',
    ]) {
      const other = await rawRequest(port, {
        path: '/api/state',
        headers: {host, authorization},
      });
      expect(other.status, host).toBe(403);
    }
    const keyless = await rawRequest(port, {
      path: '/api/state',
      headers: {host: 'box.tailnet.ts.net'},
    });
    expect(keyless.status).toBe(401);
    expect(viewer.remoteUrls).toEqual([
      `https://box.tailnet.ts.net/?key=${key}`,
      `http://box.lan:8080/?key=${key}`,
    ]);
  });

  it('gives a cookie under an https name that is never sent over plain http', async () => {
    viewer = await startViewer({
      cwd: root,
      port: 0,
      assetsDir: assets,
      hosts: ['box.tailnet.ts.net', 'box.lan:8080'],
    });
    const {port, key} = viewer;
    const cookieFor = async (host: string): Promise<string> => {
      const opened = await new Promise<http.IncomingMessage>(
        (resolve, reject) => {
          http
            .get(
              `http://127.0.0.1:${port}/?key=${key}`,
              {headers: {host}},
              resolve
            )
            .on('error', reject);
        }
      );
      opened.resume();
      return (opened.headers['set-cookie'] ?? [])[0] ?? '';
    };
    expect(await cookieFor('box.tailnet.ts.net')).toBe(
      `lilcaddie_viewer_${port}=${key}; HttpOnly; SameSite=Strict; Path=/; Secure`
    );
    for (const host of ['box.lan:8080', `127.0.0.1:${port}`]) {
      expect(await cookieFor(host), host).toBe(
        `lilcaddie_viewer_${port}=${key}; HttpOnly; SameSite=Strict; Path=/`
      );
    }
  });

  it('holds requests to a kept key, and has the browser keep it', async () => {
    const kept = 'ab'.repeat(32);
    viewer = await startViewer({
      cwd: root,
      port: 0,
      assetsDir: assets,
      key: kept,
    });
    const {port} = viewer;
    const host = `127.0.0.1:${port}`;
    expect(viewer.key).toBe(kept);
    expect(viewer.remoteUrls).toEqual([]);
    const opened = await new Promise<http.IncomingMessage>(
      (resolve, reject) => {
        http
          .get(viewer?.openUrl ?? '', {headers: {host}}, resolve)
          .on('error', reject);
      }
    );
    opened.resume();
    expect(opened.headers['set-cookie']).toEqual([
      `lilcaddie_viewer_${port}=${kept}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`,
    ]);
  });

  it('shows the record only to a page opened from the address it printed', async () => {
    const {port, key, openUrl, url} = await start();
    const host = `127.0.0.1:${port}`;
    for (const path of [
      '/api/state',
      '/api/records',
      '/api/agents',
      '/api/work',
      '/api/applications',
      '/api/teach',
      '/api/changes',
      '/api/runs/r_x',
    ]) {
      const refused = await rawRequest(port, {path, headers: {host}});
      expect(refused.status, path).toBe(401);
      expect(refused.body, path).toContain('carries its key');
    }
    for (const headers of [
      {host, authorization: `Bearer ${'0'.repeat(64)}`},
      {host, cookie: `lilcaddie_viewer_${port}=${'0'.repeat(64)}`},
      {host, cookie: `lilcaddie_viewer_${port + 1}=${key}`},
    ]) {
      const refused = await rawRequest(port, {path: '/api/state', headers});
      expect(refused.status).toBe(401);
    }
    expect(
      (await rawRequest(port, {path: '/?key=wrong', headers: {host}})).status
    ).toBe(403);

    expect(openUrl).toBe(`${url}?key=${key}`);
    const opened = await new Promise<http.IncomingMessage>(
      (resolve, reject) => {
        http.get(openUrl, {headers: {host}}, resolve).on('error', reject);
      }
    );
    opened.resume();
    expect(opened.statusCode).toBe(302);
    expect(opened.headers.location).toBe('/');
    const [cookie] = opened.headers['set-cookie'] ?? [];
    expect(cookie).toBe(
      `lilcaddie_viewer_${port}=${key}; HttpOnly; SameSite=Strict; Path=/`
    );
    const withCookie = await rawRequest(port, {
      path: '/api/state',
      headers: {host, cookie: (cookie ?? '').split(';')[0]},
    });
    expect(withCookie.status).toBe(200);
    expect((await rawRequest(port, {path: '/', headers: {host}})).status).toBe(
      200
    );
  });

  it('tells a watching page when something happens, without being asked again', async () => {
    const {url} = await start();
    const stream = await fetch(`${url}${API.changes.slice(1)}`);
    expect(stream.headers.get('content-type')).toMatch(/^text\/event-stream/);
    const reader = stream.body?.getReader();
    expect(reader).toBeDefined();
    if (reader === undefined) return;
    const decoder = new TextDecoder();

    await runBugfix();

    let seen = '';
    while (!seen.includes('event: change')) {
      const {value, done} = await reader.read();
      if (done) break;
      seen += decoder.decode(value);
    }
    await reader.cancel();
    const head = /data: (\{.*\})/.exec(seen)?.[1];
    expect(JSON.parse(head ?? '{}')).toMatchObject({
      head: (await getState(url)).head,
    });
  });

  it('keeps answering after a request it could not serve', async () => {
    const {url} = await start();
    writeFixture(root, '.lilcaddie/loops/broken.json', '{not json');
    const broken = await fetch(`${url}api/state`);
    expect(broken.status).toBe(500);
    expect(problemSchema.parse(await broken.json()).error).toContain(
      'broken.json'
    );
    fs.rmSync(path.join(root, '.lilcaddie/loops/broken.json'));
    expect((await getState(url)).workflows).toHaveLength(2);
  });
});

describe('startViewer', () => {
  it('refuses to start where there is no project, and leaves nothing listening', async () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-none-'));
    try {
      const error: unknown = await startViewer({
        cwd: elsewhere,
        port: 0,
        assetsDir: assets,
      }).catch((thrown: unknown) => thrown);
      expect(isLilCaddieError(error, 'E_NOT_INITIALIZED')).toBe(true);
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });

  it('refuses a port that is not one', async () => {
    for (const port of [-1, 70_000, 1.5]) {
      const error: unknown = await startViewer({
        cwd: root,
        port,
        assetsDir: assets,
      }).catch((thrown: unknown) => thrown);
      expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    }
  });

  it('refuses a name that is not a host name, a ninth name, and a key that is not one', async () => {
    for (const options of [
      {hosts: ['https://box.example']},
      {hosts: ['box.example/path']},
      {hosts: ['']},
      {hosts: Array.from({length: 9}, (_, index) => `box${index}.example`)},
      {key: 'short'},
    ]) {
      const error: unknown = await startViewer({
        cwd: root,
        port: 0,
        assetsDir: assets,
        ...options,
      }).catch((thrown: unknown) => thrown);
      expect(
        isLilCaddieError(error, 'E_INVALID_INPUT'),
        JSON.stringify(options)
      ).toBe(true);
    }
  });

  it('says so when the port is taken, and the first viewer is unharmed', async () => {
    const first = await start();
    const error: unknown = await startViewer({
      cwd: root,
      port: first.port,
      assetsDir: assets,
    }).catch((thrown: unknown) => thrown);
    expect(isLilCaddieError(error, 'E_STORE')).toBe(true);
    expect(String(error)).toMatch(/already in use/);
    expect((await fetch(`${first.url}api/state`)).status).toBe(200);
  });

  it('close ends open streams, stops listening, and can be called twice', async () => {
    const started = await start();
    const stream = await fetch(`${started.url}${API.changes.slice(1)}`);
    await started.close();
    await started.close();
    const reader = stream.body?.getReader();
    let done = false;
    while (reader !== undefined && !done) {
      ({done} = await reader.read());
    }
    expect(done).toBe(true);
    await expect(fetch(`${started.url}api/state`)).rejects.toThrow();
  });
});

describe('a project whose files git would take for a repository', () => {
  it.each(PLANTED_LAYOUTS)(
    'has no program started that its configuration names (%s), whatever the page asks for on loading',
    async layout => {
      const planted = plantRepository(root, layout);
      writeFixture(planted.folder, '.lilcaddie/config.json', '{}');
      viewer = await startViewer({
        cwd: planted.folder,
        port: 0,
        assetsDir: assets,
      });
      stubFetchHeaders({authorization: `Bearer ${viewer.key}`});

      const answers: number[] = [];
      for (const asked of ['state', 'live', 'work', 'agents']) {
        answers.push((await fetch(`${viewer.url}api/${asked}`)).status);
      }

      expect(answers).toEqual([200, 200, 200, 200]);
      expect(planted.ran()).toBe(false);
    }
  );
});
