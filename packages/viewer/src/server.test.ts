import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {PROMPT_ACTIVITY, TOKENS_ACTIVITY, openProject} from '@looprig/core';
import {isLooprigError} from '@looprig/shared';
import {allowLongTests, stubFetchHeaders, writeFixture} from '@looprig/testing';

import {
  API,
  problemSchema,
  recordsSchema,
  runDetailSchema,
  stateSchema,
  type StateView,
} from './api.js';
import {startViewer, type Viewer} from './server.js';

// Each test starts a server and reads a store it has just filled.
allowLongTests();

let root: string;
let assets: string;
let viewer: Viewer | undefined;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-viewer-'));
  // A stand-in page: these tests are about the server, not the bundle.
  assets = path.join(root, 'page');
  writeFixture(root, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(root, 'page/app.js', 'export {};');
  writeFixture(root, 'page/app.css', 'body{}');
  writeFixture(root, 'page/fonts/overpass-latin-400-normal.woff2', 'font');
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
      {
        id: 'fix',
        gates: [{type: 'file', path: 'FIXED'}],
        onFail: {retry: 1, then: {goto: 'reproduce'}},
      },
    ],
  });
  writeFixture(root, '.looprig/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await viewer?.close();
  viewer = undefined;
  // Fails on Windows if the server left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

/** Starts the viewer, with every `fetch` of the test carrying its key. */
async function start(): Promise<Viewer> {
  viewer = await startViewer({cwd: root, port: 0, assetsDir: assets});
  stubFetchHeaders({authorization: `Bearer ${viewer.key}`});
  return viewer;
}

/** Starts a bugfix run and takes it into its second phase, one gate failing. */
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

/** A request with headers `fetch` will not let a caller set. */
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
    // Looking made nothing: the project had no store, and still has none.
    expect(fs.existsSync(path.join(root, '.looprig', 'state'))).toBe(false);

    expect(state.project).toBe(path.basename(root));
    expect(state.runs).toEqual([]);
    expect(state.workflows.map(workflow => workflow.name)).toEqual([
      'bugfix',
      'idle',
    ]);
    const bugfix = state.workflows[0];
    expect(bugfix?.description).toBe('Reproduce, then fix.');
    // The bare definition: nothing reached, nothing evaluated.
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

    // One answered on the agent's own authority, one held for a person.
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
    // Neither is a tool call, and neither is listed as one.
    expect(detail.activity.map(call => call.name)).toEqual(['map_search']);

    // Each says which run and workflow it belongs to.
    expect(detail.decisions[0]).toMatchObject({runId, loop: 'bugfix'});
    expect(detail.prompts[0]).toMatchObject({runId, loop: 'bugfix'});
    expect(detail.events[0]).toMatchObject({runId, loop: 'bugfix'});

    // The project's records list the same things by category, newest first,
    // whichever run they came from.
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

    // The overview is told the same things, across runs.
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
    // Newest first, tool calls left out, each tied to its workflow.
    expect(state.recent.length).toBeGreaterThan(0);
    // Each comes with what it recorded, so the page can say what happened.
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

  it('serves the page, and nothing else from disk', async () => {
    const {url} = await start();
    const page = await fetch(url);
    expect(page.headers.get('content-type')).toMatch(/^text\/html/);
    expect(await page.text()).toContain('<title>page</title>');
    expect((await fetch(`${url}app.js`)).status).toBe(200);
    // The typefaces ship with the page: it has no network to fetch them from.
    const font = await fetch(`${url}fonts/overpass-latin-400-normal.woff2`);
    expect(font.status).toBe(200);
    expect(font.headers.get('content-type')).toBe('font/woff2');
    for (const outside of [
      'fonts/some-other-font.woff2',
      'fonts/LICENSE-overpass.txt',
      '.looprig/loops/bugfix.json',
      '..%2f..%2fpackage.json',
    ]) {
      expect((await fetch(`${url}${outside}`)).status).toBe(404);
    }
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

  it('shows the record only to a page opened from the address it printed', async () => {
    const {port, key, openUrl, url} = await start();
    const host = `127.0.0.1:${port}`;
    // Another user of the machine, or a container that can reach the port:
    // the right address and the right Host, and no key.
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
    // A wrong key is no key, as a header, a cookie or in the address.
    for (const headers of [
      {host, authorization: `Bearer ${'0'.repeat(64)}`},
      {host, cookie: `looprig_viewer_${port}=${'0'.repeat(64)}`},
      // Another viewer's cookie, on another port of the same machine.
      {host, cookie: `looprig_viewer_${port + 1}=${key}`},
    ]) {
      const refused = await rawRequest(port, {path: '/api/state', headers});
      expect(refused.status).toBe(401);
    }
    expect(
      (await rawRequest(port, {path: '/?key=wrong', headers: {host}})).status
    ).toBe(403);

    // The printed address is taken once: it sets a cookie no script can
    // read and no other site's request carries, and goes on without the key.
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
      `looprig_viewer_${port}=${key}; HttpOnly; SameSite=Strict; Path=/`
    );
    const withCookie = await rawRequest(port, {
      path: '/api/state',
      headers: {host, cookie: (cookie ?? '').split(';')[0]},
    });
    expect(withCookie.status).toBe(200);
    // The page itself holds nothing of the record, and is served to anyone.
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
    // A definition that cannot be loaded: every answer is an error…
    writeFixture(root, '.looprig/loops/broken.json', '{not json');
    const broken = await fetch(`${url}api/state`);
    expect(broken.status).toBe(500);
    expect(problemSchema.parse(await broken.json()).error).toContain(
      'broken.json'
    );
    // …until it is fixed, with no restart.
    fs.rmSync(path.join(root, '.looprig/loops/broken.json'));
    expect((await getState(url)).workflows).toHaveLength(2);
  });
});

describe('startViewer', () => {
  it('refuses to start where there is no project, and leaves nothing listening', async () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-none-'));
    try {
      const error: unknown = await startViewer({
        cwd: elsewhere,
        port: 0,
        assetsDir: assets,
      }).catch((thrown: unknown) => thrown);
      expect(isLooprigError(error, 'E_NOT_INITIALIZED')).toBe(true);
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
      expect(isLooprigError(error, 'E_INVALID_INPUT')).toBe(true);
    }
  });

  it('says so when the port is taken, and the first viewer is unharmed', async () => {
    const first = await start();
    const error: unknown = await startViewer({
      cwd: root,
      port: first.port,
      assetsDir: assets,
    }).catch((thrown: unknown) => thrown);
    expect(isLooprigError(error, 'E_STORE')).toBe(true);
    expect(String(error)).toMatch(/already in use/);
    expect((await fetch(`${first.url}api/state`)).status).toBe(200);
  });

  it('close ends open streams, stops listening, and can be called twice', async () => {
    const started = await start();
    const stream = await fetch(`${started.url}${API.changes.slice(1)}`);
    await started.close();
    await started.close();
    // The stream was ended by the server, not left hanging.
    const reader = stream.body?.getReader();
    let done = false;
    while (reader !== undefined && !done) {
      ({done} = await reader.read());
    }
    expect(done).toBe(true);
    await expect(fetch(`${started.url}api/state`)).rejects.toThrow();
  });
});
