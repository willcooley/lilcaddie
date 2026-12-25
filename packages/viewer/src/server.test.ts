import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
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
  recordTrust,
} from '@lilcaddie/core';
import {ENV, isLilCaddieError, parseId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  PLANTED_LAYOUTS,
  plantRepository,
  stubFetchHeaders,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {
  API,
  CHECKOUT_PARAM,
  problemSchema,
  recordsSchema,
  reportSchema,
  runDetailSchema,
  stateSchema,
  type StateView,
} from './api.js';
import {addApplication, forgetApplication} from './applications.js';
import {startViewer, type Viewer} from './server.js';
import type * as wideReads from './wide_reads.js';
import {checkoutId} from './work.js';

/** The script a test has a thread run for the views across checkouts; without one it runs its own. */
const reader = vi.hoisted((): {script: string | undefined} => ({
  script: undefined,
}));

/** The script a test has every thread of the viewer run, whatever that thread is asked. */
const everyThread = vi.hoisted((): {script: string | undefined} => ({
  script: undefined,
}));

/** How many times the viewer asked which checkouts there are, and how many of those are over. */
const listings = vi.hoisted(() => ({asked: 0, over: 0}));

vi.mock('./wide_reads.js', async importOriginal => {
  const original = await importOriginal<typeof wideReads>();
  return {
    ...original,
    // What a thread is asked besides those views goes to its own script all the same.
    startWideReads: (
      options: wideReads.WideReadsOptions = {}
    ): wideReads.WideReads => {
      const thread = original.startWideReads(
        everyThread.script === undefined
          ? options
          : {...options, script: everyThread.script}
      );
      const own: wideReads.WideReads = {
        read: async ask => {
          if (ask.view !== 'checkouts') return thread.read(ask);
          listings.asked += 1;
          return thread.read(ask).finally(() => {
            listings.over += 1;
          });
        },
        close: () => thread.close(),
      };
      if (everyThread.script !== undefined || reader.script === undefined) {
        return own;
      }
      const inPlace = original.startWideReads({
        ...options,
        script: reader.script,
      });
      const views: readonly string[] = [
        'applications',
        'usage',
        'fleet',
        'work',
      ];
      return {
        read: ask => (views.includes(ask.view) ? inPlace : own).read(ask),
        close: async () => {
          await Promise.all([own.close(), inPlace.close()]);
        },
      };
    },
  };
});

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

/** The changes a stream tells of: `next` gives whether one more was told before the stream ended. */
function changesTold(stream: Response): {
  readonly next: () => Promise<boolean>;
  readonly stop: () => Promise<void>;
} {
  const chunks = stream.body?.getReader();
  const decoder = new TextDecoder();
  const change = /event: change\n[^]*?\n\n/;
  let seen = '';
  return {
    next: async () => {
      while (!change.test(seen)) {
        const chunk = await chunks?.read();
        if (chunk === undefined || chunk.done) return false;
        seen += decoder.decode(chunk.value, {stream: true});
      }
      seen = seen.replace(change, '');
      return true;
    },
    stop: async () => {
      await chunks?.cancel();
    },
  };
}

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

describe('a checkout a page asks for by its id', () => {
  const KEPT_MS = 5 * 60 * 1_000;
  const OPENED_AT = Date.parse('2026-01-10T12:00:00.000Z');

  let home: string;
  let base: string;
  let main: string;
  let side: string;

  beforeEach(() => {
    clearLilCaddieEnv();
    home = stubHome();
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-checkouts-'));
    main = path.join(base, 'shop');
    side = path.join(base, 'shop.side');
    writeFixture(main, '.lilcaddie/loops/idle.json', {
      name: 'idle',
      phases: [{id: 'only', gates: [{type: 'approval'}]}],
    });
    writeFixture(main, '.gitignore', '.lilcaddie/state/\n');
    git(main, 'init', '-q', '-b', 'main');
    git(main, 'add', '.');
    git(main, 'commit', '-q', '-m', 'A shop');
    git(main, 'worktree', 'add', '-q', '-b', 'side', side);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    fs.rmSync(base, {recursive: true, force: true});
    fs.rmSync(home, {recursive: true, force: true});
  });

  function git(cwd: string, ...args: string[]): void {
    execFileSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.invalid',
        ...args,
      ],
      {cwd, stdio: 'ignore'}
    );
  }

  /** Gives the second checkout a record, with one run going in it. */
  function runInSide(): string {
    const session = openProject(side, {actor: 'test'});
    try {
      return session.engine.startRun('idle', {goal: 'In the side'}).id;
    } finally {
      session.close();
    }
  }

  function sideRunStatus(run: string): string | undefined {
    const session = openProject(side, {actor: 'test'});
    try {
      return session.engine.getRun(parseId('run', run)).status;
    } finally {
      session.close();
    }
  }

  /** Takes the second checkout off the repository's list of worktrees; its folder stays as it is. */
  function unlistSide(): void {
    fs.rmSync(path.join(main, '.git', 'worktrees'), {
      recursive: true,
      force: true,
    });
  }

  async function startInMain(): Promise<Viewer> {
    viewer = await startViewer({
      cwd: main,
      port: 0,
      assetsDir: assets,
      actions: {by: 'pat'},
    });
    stubFetchHeaders({authorization: `Bearer ${viewer.key}`});
    return viewer;
  }

  function stateOfSide(at: Viewer): Promise<Response> {
    return fetch(`${at.url}api/state?${CHECKOUT_PARAM}=${checkoutId(side)}`);
  }

  async function goalsIn(response: Response): Promise<Array<string | null>> {
    expect(response.status).toBe(200);
    return stateSchema.parse(await response.json()).runs.map(({goal}) => goal);
  }

  /** Has the clock the viewer reads stand still at the moment the checkout is first asked for. */
  function stopTheClock(): void {
    vi.useFakeTimers({toFake: ['Date'], now: OPENED_AT});
  }

  it('is answered again though the repository no longer lists it, while its folder is there', async () => {
    // Arrange
    runInSide();
    stopTheClock();
    const at = await startInMain();
    await goalsIn(await stateOfSide(at));
    unlistSide();
    vi.setSystemTime(OPENED_AT + KEPT_MS - 1);

    // Act
    const again = await stateOfSide(at);

    // Assert
    expect(await goalsIn(again)).toEqual(['In the side']);
  });

  it('is looked for again once five minutes have passed', async () => {
    // Arrange
    runInSide();
    stopTheClock();
    const at = await startInMain();
    await goalsIn(await stateOfSide(at));
    unlistSide();
    vi.setSystemTime(OPENED_AT + KEPT_MS + 1);

    // Act
    const again = await stateOfSide(at);

    // Assert
    expect(again.status).toBe(404);
    expect(problemSchema.parse(await again.json()).error).toContain(
      'That checkout is not one of this repository’s'
    );
  });

  it('is refused once its folder is gone, found before or not', async () => {
    // Arrange
    runInSide();
    const at = await startInMain();
    await goalsIn(await stateOfSide(at));
    fs.rmSync(side, {recursive: true, force: true});

    // Act
    const again = await stateOfSide(at);

    // Assert
    expect(again.status).toBe(404);
    expect(fs.existsSync(side)).toBe(false);
  });

  it('is refused each time while it is not known, and answered as soon as it is', async () => {
    // Arrange: the second checkout has no record yet, so its id is not one to open.
    const at = await startInMain();
    const refused = [await stateOfSide(at), await stateOfSide(at)];
    runInSide();

    // Act
    const known = await stateOfSide(at);

    // Assert
    expect(refused.map(({status}) => status)).toEqual([404, 404]);
    expect(await goalsIn(known)).toEqual(['In the side']);
  });

  it('that was made after the viewer started has its changes told to the pages that watch', async () => {
    // Arrange: a page is told once of the record it opens on, once of the first look at the others, and of nothing after that.
    openProject(main, {actor: 'test'}).close();
    const at = await startInMain();
    const told = changesTold(await fetch(`${at.url}${API.changes.slice(1)}`));
    const giveUp = setTimeout(() => void told.stop(), 15_000);
    const opened = [await told.next(), await told.next()];
    clearTimeout(giveUp);
    const late = path.join(base, 'shop.late');
    git(main, 'worktree', 'add', '-q', '-b', 'late', late);
    const session = openProject(late, {actor: 'test'});
    session.engine.startRun('idle', {goal: 'In the late one'});

    // Act: work goes on there, until it is told of or 60 steps have passed.
    let steps = 0;
    const working = setInterval(() => {
      steps += 1;
      if (steps > 60) void told.stop();
      else session.engine.addEvidence({kind: 'note', summary: `Step ${steps}`});
    }, 500);
    const heard = await told.next().finally(() => {
      clearInterval(working);
      session.close();
    });

    // Assert
    await told.stop();
    expect(opened).toEqual([true, true]);
    expect(heard).toBe(true);
  });

  it('is looked for afresh by a button, which does nothing in one no longer listed', async () => {
    // Arrange
    const run = runInSide();
    recordTrust(side);
    const at = await startInMain();
    await goalsIn(await stateOfSide(at));
    unlistSide();

    // Act
    const acted = await fetch(
      `${at.url}${API.act.slice(1)}?${CHECKOUT_PARAM}=${checkoutId(side)}`,
      {
        method: 'POST',
        headers: {
          origin: at.url.slice(0, -1),
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          action: 'abort',
          target: run,
          note: 'Not needed.',
        }),
      }
    );

    // Assert
    expect(acted.status).toBe(404);
    expect(sideRunStatus(run)).toBe('active');
  });
});

/** Waits for what something outside this thread does, however long that takes it. */
async function until(done: () => boolean): Promise<void> {
  while (!done()) {
    await new Promise(resolve => {
      setImmediate(resolve);
    });
  }
}

describe('the checkouts beside the one a page shows', () => {
  const OPENED_AT = Date.parse('2026-01-10T12:00:00.000Z');

  /** Numbers each reading of a view, so that an answer says which one it is of. */
  const COUNTING = [
    "import {parentPort} from 'node:worker_threads';",
    'let count = 0;',
    "parentPort.on('message', ({id}) => {",
    '  count += 1;',
    '  parentPort.postMessage({id, ok: true, view: {read: count}});',
    '});',
  ].join('\n');

  /** Never reads the usage, and finds a checkout only while no file `held` is beside it. */
  const NEVER_READING = [
    "import * as fs from 'node:fs';",
    "import {parentPort} from 'node:worker_threads';",
    'const at = name => new URL(name, import.meta.url);',
    "parentPort.on('message', ({id, ask}) => {",
    '  fs.writeFileSync(at(`begun-${ask.view}`), "");',
    "  if (ask.view === 'usage') return;",
    '  const answer = () => {',
    "    if (fs.existsSync(at('held'))) {",
    '      setTimeout(answer, 5);',
    '      return;',
    '    }',
    "    const view = ask.view === 'checkout'",
    "      ? fs.readFileSync(at('folder'), 'utf8')",
    '      : {recorded: [], unrecorded: [], mains: []};',
    '    parentPort.postMessage({id, ok: true, view});',
    '  };',
    '  answer();',
    '});',
  ].join('\n');

  let home: string;
  let base: string;
  let main: string;
  let side: string;

  beforeEach(() => {
    clearLilCaddieEnv();
    home = stubHome();
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-beside-'));
    main = path.join(base, 'shop');
    side = path.join(base, 'shop.side');
    repositoryAt(main);
    git(main, 'worktree', 'add', '-q', '-b', 'side', side);
    startRunIn(main);
    listings.asked = 0;
    listings.over = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    reader.script = undefined;
    everyThread.script = undefined;
    fs.rmSync(base, {recursive: true, force: true});
    fs.rmSync(home, {recursive: true, force: true});
  });

  function git(cwd: string, ...args: string[]): void {
    execFileSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.invalid',
        ...args,
      ],
      {cwd, stdio: 'ignore'}
    );
  }

  function repositoryAt(folder: string): void {
    writeFixture(folder, '.lilcaddie/loops/idle.json', {
      name: 'idle',
      phases: [{id: 'only', gates: [{type: 'approval'}]}],
    });
    writeFixture(folder, '.gitignore', '.lilcaddie/state/\n');
    git(folder, 'init', '-q', '-b', 'main');
    git(folder, 'add', '.');
    git(folder, 'commit', '-q', '-m', 'A shop');
  }

  function startRunIn(checkout: string): string {
    const session = openProject(checkout, {actor: 'test'});
    try {
      return session.engine.startRun('idle', {goal: 'Work here'}).id;
    } finally {
      session.close();
    }
  }

  /** Adds to what is recorded in a checkout; gives where its ledger then ends. */
  function noteIn(checkout: string): number {
    const session = openProject(checkout, {actor: 'test'});
    try {
      session.engine.addEvidence({kind: 'note', summary: 'Work goes on.'});
      return Math.max(
        ...session.engine.queryLedger({}).events.map(({seq}) => seq)
      );
    } finally {
      session.close();
    }
  }

  async function startInMain(): Promise<Viewer> {
    viewer = await startViewer({
      cwd: main,
      port: 0,
      assetsDir: assets,
      actions: {by: 'pat'},
    });
    stubFetchHeaders({authorization: `Bearer ${viewer.key}`});
    return viewer;
  }

  const addressAt = (at: Viewer, address: string): string =>
    `${at.url}${address.slice(1)}`;
  const inSide = (address: string): string =>
    `${address}?${CHECKOUT_PARAM}=${checkoutId(side)}`;

  /** Has the viewer look for changes only when the test says that a second has passed. */
  function stopTheClock(): void {
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval'],
      now: OPENED_AT,
    });
  }

  /** Lets so many seconds pass, with each listing of the checkouts over before the next second. */
  async function secondsPass(count: number): Promise<void> {
    for (let second = 0; second < count; second++) {
      vi.advanceTimersByTime(1_000);
      await until(() => listings.over === listings.asked);
      await new Promise(resolve => {
        setImmediate(resolve);
      });
    }
  }

  /** What a page that watches is told, one after the other: where the ledger of its own checkout ends. */
  function headsTold(stream: Response): {
    readonly upTo: (head: number) => Promise<readonly number[]>;
    readonly stop: () => Promise<void>;
  } {
    const chunks = stream.body?.getReader();
    const decoder = new TextDecoder();
    const headSchema = z.object({head: z.number()});
    let seen = '';
    return {
      upTo: async head => {
        for (;;) {
          const heads = [...seen.matchAll(/^data: (.*)\n\n/gm)].map(
            ([, data = '']) => headSchema.parse(JSON.parse(data)).head
          );
          if (heads.includes(head)) return heads;
          const chunk = await chunks?.read();
          if (chunk === undefined || chunk.done) return heads;
          seen += decoder.decode(chunk.value, {stream: true});
        }
      },
      stop: async () => {
        await chunks?.cancel();
      },
    };
  }

  const readSchema = z.object({read: z.int()});
  async function usageOf(at: Viewer): Promise<number> {
    const response = await fetch(addressAt(at, API.usage));
    expect(response.status).toBe(200);
    return readSchema.parse(await response.json()).read;
  }

  /** Lets what was sent to the viewer reach it: it answers a few others in between. */
  async function reached(at: Viewer): Promise<void> {
    for (let turn = 0; turn < 10; turn++) {
      const response = await fetch(at.url);
      await response.text();
    }
  }

  it('are listed again as soon as git has added one, whose changes a page is then told of', async () => {
    // Arrange: the first listing is over, and the records it names are known, before the worktree is made.
    stopTheClock();
    const at = await startInMain();
    const told = headsTold(await fetch(addressAt(at, API.changes)));
    await secondsPass(2);
    const listedFirst = listings.over;
    const late = path.join(base, 'shop.late');
    git(main, 'worktree', 'add', '-q', '-b', 'late', late);
    startRunIn(late);

    // Act: less than the 9 seconds after which they are listed again whatever happened.
    await secondsPass(6);

    // Assert: what is told next is of the page's own checkout, so nothing told before it is missed.
    const own = noteIn(main);
    await secondsPass(1);
    const heads = await told.upTo(own);
    await told.stop();
    // The page is told of its own record, of the first look at the others, and of this change.
    const [opened] = heads;
    expect(listedFirst).toBe(1);
    expect(heads).toEqual([opened, opened, opened, own]);
  });

  it('are listed again every 9 seconds, for those of an application put on the list since', async () => {
    // Arrange
    stopTheClock();
    const at = await startInMain();
    const told = headsTold(await fetch(addressAt(at, API.changes)));
    await secondsPass(2);
    const listedFirst = listings.over;
    const blog = path.join(base, 'blog');
    repositoryAt(blog);
    startRunIn(blog);
    addApplication(blog);

    // Act: 9 seconds until they are listed, and up to 3 until a look at the records of those listed.
    await secondsPass(12);

    // Assert
    const own = noteIn(main);
    await secondsPass(1);
    const heads = await told.upTo(own);
    await told.stop();
    // The page is told of its own record, of the first look at the others, and of this change.
    const [opened] = heads;
    expect(listedFirst).toBe(1);
    expect(heads).toEqual([opened, opened, opened, own]);
  });

  it('are looked at again for a record without being listed, where one had none', async () => {
    // Arrange: the second checkout is listed, and has no record until then.
    stopTheClock();
    const at = await startInMain();
    const told = headsTold(await fetch(addressAt(at, API.changes)));
    await secondsPass(2);
    startRunIn(side);

    // Act
    await secondsPass(3);

    // Assert
    const listed = listings.over;
    const own = noteIn(main);
    await secondsPass(1);
    const heads = await told.upTo(own);
    await told.stop();
    // The page is told of its own record, of the first look at the others, and of this change.
    const [opened] = heads;
    expect(listed).toBe(1);
    expect(heads).toEqual([opened, opened, opened, own]);
  });

  /** Makes a checkout beside the main one, with a record as far as finding it goes, by writing what git would. */
  function recordedBeside(name: string): void {
    const folder = path.join(base, name);
    const own = path.join(main, '.git', 'worktrees', name);
    const asGit = (where: string): string => where.replaceAll('\\', '/');
    writeFixture(folder, '.git', `gitdir: ${asGit(own)}\n`);
    writeFixture(folder, '.lilcaddie/loops/idle.json', {
      name: 'idle',
      phases: [{id: 'only'}],
    });
    writeFixture(folder, '.lilcaddie/state/lilcaddie.db', '');
    writeFixture(own, 'gitdir', `${asGit(path.join(folder, '.git'))}\n`);
    writeFixture(own, 'commondir', '../..\n');
    writeFixture(own, 'HEAD', 'ref: refs/heads/main\n');
  }

  it('go on having the one watched where a run began, though 50 others with a record are listed before it', async () => {
    // Arrange: git lists them by name, so the one where the run begins is the last.
    for (let index = 10; index < 59; index++) recordedBeside(`shop.${index}`);
    const late = path.join(base, 'shop.zlate');
    git(main, 'worktree', 'add', '-q', '-b', 'late', late);
    stopTheClock();
    const at = await startInMain();
    const told = headsTold(await fetch(addressAt(at, API.changes)));
    await secondsPass(2);
    const markFirst = noteIn(main);
    await secondsPass(1);
    startRunIn(late);
    await secondsPass(3);
    const markListed = noteIn(main);
    // They are listed again meanwhile, with 51 that have a record.
    await secondsPass(12);
    const listed = listings.over;
    const mark = noteIn(main);
    await secondsPass(1);
    noteIn(late);

    // Act
    await secondsPass(3);

    // Assert: the page is told of the run once it began, and of the note, and of nothing between.
    const own = noteIn(main);
    await secondsPass(1);
    const heads = await told.upTo(own);
    await told.stop();
    expect(listed).toBeGreaterThan(1);
    expect(heads.slice(heads.indexOf(markFirst))).toEqual([
      markFirst,
      markFirst,
      markListed,
      mark,
      mark,
      own,
    ]);
  });

  it('are listed afresh for a page that opens after none watched, which is told of one change once they are', async () => {
    // Arrange: an application is put on the list while no page watches.
    stopTheClock();
    const at = await startInMain();
    const first = headsTold(await fetch(addressAt(at, API.changes)));
    await secondsPass(2);
    await first.stop();
    await reached(at);
    await secondsPass(1);
    const listedFirst = listings.over;
    const blog = path.join(base, 'blog');
    repositoryAt(blog);
    startRunIn(blog);
    addApplication(blog);
    const told = headsTold(await fetch(addressAt(at, API.changes)));

    // Act: less than the 9 seconds after which they are listed again whatever happened.
    await secondsPass(6);

    // Assert
    const listed = listings.over;
    const own = noteIn(main);
    await secondsPass(1);
    const heads = await told.upTo(own);
    await told.stop();
    const [opened] = heads;
    expect([listedFirst, listed]).toEqual([1, 2]);
    expect(heads).toEqual([opened, opened, own]);
  });

  /**
   * Finds the folder in the file `folder`, and lists what `listed.json` says, with the stamps of when it was
   * asked. The listing is not answered while a file `held` is beside it, and is refused while one `refusing` is.
   */
  const LISTING = [
    "import * as fs from 'node:fs';",
    "import {parentPort} from 'node:worker_threads';",
    'const at = name => new URL(name, import.meta.url);',
    "const read = name => fs.readFileSync(at(name), 'utf8');",
    'const stampOf = folder => {',
    '  try {',
    '    return fs.statSync(`${folder}/.git/worktrees`).mtimeMs;',
    '  } catch {',
    '    return 0;',
    '  }',
    '};',
    "parentPort.on('message', ({id, ask}) => {",
    "  if (ask.view !== 'checkouts') {",
    "    parentPort.postMessage({id, ok: true, view: read('folder')});",
    '    return;',
    '  }',
    "  const listed = JSON.parse(read('listed.json'));",
    '  const mains = listed.mains.map(folder => ({folder, stamp: stampOf(folder)}));',
    '  const answer = () => {',
    "    if (fs.existsSync(at('held'))) {",
    '      setTimeout(answer, 5);',
    '      return;',
    '    }',
    "    if (fs.existsSync(at('refusing'))) {",
    "      parentPort.postMessage({id, ok: false, code: 'E_STORE', message: 'Not listed.'});",
    '      return;',
    '    }',
    '    parentPort.postMessage({id, ok: true, view: {...listed, mains}});',
    '  };',
    "  fs.writeFileSync(at('begun'), '');",
    '  answer();',
    '});',
  ].join('\n');

  describe('while the test says what a listing of them gives, and when', () => {
    const beside = (name: string): string => path.join(root, 'thread', name);

    interface Listed {
      readonly recorded: readonly string[];
      readonly unrecorded: readonly string[];
      readonly mains: readonly string[];
      readonly unanswered: readonly string[];
    }
    const listing = (listed: Listed): void => {
      fs.writeFileSync(beside('listed.json'), JSON.stringify(listed));
    };
    const whole = (): Listed => ({
      recorded: [main, side],
      unrecorded: [],
      mains: [main],
      unanswered: [],
    });

    beforeEach(() => {
      startRunIn(side);
      writeFixture(root, 'thread/listing.mjs', LISTING);
      writeFixture(root, 'thread/folder', side);
      listing(whole());
      everyThread.script = beside('listing.mjs');
    });

    /** Lets a second pass without waiting for a listing that is under way. */
    async function secondPasses(at: Viewer): Promise<void> {
      vi.advanceTimersByTime(1_000);
      await reached(at);
    }

    it('are listed again within a second where one was added while git listed them, and then no more', async () => {
      // Arrange
      stopTheClock();
      fs.writeFileSync(beside('held'), '');
      const at = await startInMain();
      const stream = await fetch(addressAt(at, API.changes));
      await secondPasses(at);
      await until(() => fs.existsSync(beside('begun')));
      git(
        main,
        'worktree',
        'add',
        '-q',
        '-b',
        'late',
        path.join(base, 'shop.late')
      );
      fs.rmSync(beside('held'));
      await until(() => listings.over === listings.asked);
      const listedFirst = listings.asked;

      // Act
      await secondsPass(1);

      // Assert
      const listedNext = listings.asked;
      await secondsPass(3);
      await stream.body?.cancel();
      expect([listedFirst, listedNext, listings.asked]).toEqual([1, 2, 2]);
    });

    it('have a page told once when the first listing arrives, for what changed in them before it', async () => {
      // Arrange: work goes on in the second checkout after the page opened, and before they are listed.
      stopTheClock();
      fs.writeFileSync(beside('held'), '');
      const at = await startInMain();
      const told = headsTold(await fetch(addressAt(at, API.changes)));
      await secondPasses(at);
      await until(() => fs.existsSync(beside('begun')));
      noteIn(side);
      await secondPasses(at);
      fs.rmSync(beside('held'));
      await until(() => listings.over === listings.asked);

      // Act: a look at them, and two more with nothing new.
      await secondsPass(7);

      // Assert
      const own = noteIn(main);
      await secondsPass(1);
      const heads = await told.upTo(own);
      await told.stop();
      const [opened] = heads;
      expect(heads).toEqual([opened, opened, own]);
    });

    it('are asked for once while they are being listed, however long that takes', async () => {
      // Arrange
      stopTheClock();
      fs.writeFileSync(beside('held'), '');
      const at = await startInMain();
      const stream = await fetch(addressAt(at, API.changes));

      // Act: more than the 9 seconds after which they are listed again.
      for (let second = 0; second < 12; second++) await secondPasses(at);

      // Assert
      await stream.body?.cancel();
      expect(listings.asked).toBe(1);
    });

    it('are asked for again 5 seconds after the first listing failed, and not before', async () => {
      // Arrange
      stopTheClock();
      fs.writeFileSync(beside('refusing'), '');
      const at = await startInMain();
      const stream = await fetch(addressAt(at, API.changes));
      await secondsPass(1);
      const asked = [listings.asked];
      await secondsPass(4);
      asked.push(listings.asked);

      // Act
      await secondsPass(1);

      // Assert
      await stream.body?.cancel();
      expect([...asked, listings.asked]).toEqual([1, 1, 2]);
    });

    it('are not asked for each second where git added one and the listing fails, but 5 seconds later', async () => {
      // Arrange
      stopTheClock();
      const at = await startInMain();
      const stream = await fetch(addressAt(at, API.changes));
      await secondsPass(2);
      const asked = [listings.asked];
      fs.writeFileSync(beside('refusing'), '');
      git(
        main,
        'worktree',
        'add',
        '-q',
        '-b',
        'late',
        path.join(base, 'shop.late')
      );
      await secondsPass(1);
      asked.push(listings.asked);
      await secondsPass(4);
      asked.push(listings.asked);

      // Act
      await secondsPass(1);

      // Assert
      await stream.body?.cancel();
      expect([...asked, listings.asked]).toEqual([1, 2, 2, 3]);
    });

    it('are not asked for each second where git added one and gives no answer, but 5 seconds later', async () => {
      // Arrange
      stopTheClock();
      const at = await startInMain();
      const stream = await fetch(addressAt(at, API.changes));
      await secondsPass(2);
      const asked = [listings.asked];
      listing({
        recorded: [],
        unrecorded: [],
        mains: [],
        unanswered: [main],
      });
      git(
        main,
        'worktree',
        'add',
        '-q',
        '-b',
        'late',
        path.join(base, 'shop.late')
      );
      await secondsPass(1);
      asked.push(listings.asked);
      await secondsPass(4);
      asked.push(listings.asked);

      // Act
      await secondsPass(1);

      // Assert
      await stream.body?.cancel();
      expect([...asked, listings.asked]).toEqual([1, 2, 2, 3]);
    });

    it('stay as they were listed before while git gives no answer for their repository, and when it does again', async () => {
      // Arrange
      stopTheClock();
      const at = await startInMain();
      const told = headsTold(await fetch(addressAt(at, API.changes)));
      await secondsPass(2);
      const mark = noteIn(main);
      await secondsPass(1);
      listing({
        recorded: [],
        unrecorded: [],
        mains: [],
        unanswered: [main],
      });

      // Act: a listing with no answer, and then a whole one.
      await secondsPass(10);
      const listedWithout = listings.over;
      listing(whole());
      await secondsPass(11);

      // Assert: nothing changed in them, so nothing is told between the two of the page's own checkout.
      const own = noteIn(main);
      await secondsPass(1);
      const heads = await told.upTo(own);
      await told.stop();
      expect(listedWithout).toBe(2);
      expect(listings.over).toBe(3);
      expect(heads.slice(heads.indexOf(mark))).toEqual([mark, own]);
    });

    it('have their changes told while git gives no answer for their repository', async () => {
      // Arrange
      stopTheClock();
      const at = await startInMain();
      const told = headsTold(await fetch(addressAt(at, API.changes)));
      await secondsPass(2);
      listing({
        recorded: [],
        unrecorded: [],
        mains: [],
        unanswered: [main],
      });
      await secondsPass(13);
      const mark = noteIn(main);
      await secondsPass(1);
      noteIn(side);

      // Act
      await secondsPass(3);

      // Assert
      const own = noteIn(main);
      await secondsPass(1);
      const heads = await told.upTo(own);
      await told.stop();
      expect(heads.slice(heads.indexOf(mark))).toEqual([mark, mark, own]);
    });

    it('do not keep a page waiting for its checkout while they are listed', async () => {
      // Arrange
      stopTheClock();
      fs.writeFileSync(beside('held'), '');
      const at = await startInMain();
      const stream = await fetch(addressAt(at, API.changes));
      await secondPasses(at);
      await until(() => fs.existsSync(beside('begun')));

      // Act
      const state = await fetch(addressAt(at, inSide(API.state)));

      // Assert
      await stream.body?.cancel();
      expect(state.status).toBe(200);
      const {runs} = stateSchema.parse(await state.json());
      expect(runs.map(({goal}) => goal)).toEqual(['Work here']);
      expect(listings.over).toBe(0);
    });
  });

  it('are listed again within a second of git having added one, and looked into the second after', async () => {
    // Arrange: they were looked into a moment before, which is otherwise done every 3 seconds.
    stopTheClock();
    const at = await startInMain();
    const told = headsTold(await fetch(addressAt(at, API.changes)));
    await secondsPass(2);
    const mark = noteIn(main);
    await secondsPass(3);
    const late = path.join(base, 'shop.late');
    git(main, 'worktree', 'add', '-q', '-b', 'late', late);
    startRunIn(late);

    // Act
    await secondsPass(1);
    const listed = listings.over;
    await secondsPass(1);

    // Assert
    const own = noteIn(main);
    await secondsPass(1);
    const heads = await told.upTo(own);
    await told.stop();
    expect(listed).toBe(2);
    expect(heads.slice(heads.indexOf(mark))).toEqual([mark, mark, own]);
  });

  it('have a page told once of one that is no longer among them, though its folder is there', async () => {
    // Arrange: an application is taken off the list, which no folder of git's tells of.
    const blog = path.join(base, 'blog');
    repositoryAt(blog);
    startRunIn(blog);
    addApplication(blog);
    stopTheClock();
    const at = await startInMain();
    const told = headsTold(await fetch(addressAt(at, API.changes)));
    await secondsPass(2);
    const mark = noteIn(main);
    await secondsPass(1);
    forgetApplication(blog);

    // Act: 9 seconds until they are listed again, and up to 3 until a look at them.
    await secondsPass(11);

    // Assert
    const own = noteIn(main);
    await secondsPass(1);
    const heads = await told.upTo(own);
    await told.stop();
    expect(heads.slice(heads.indexOf(mark))).toEqual([mark, mark, own]);
  });

  it('have what was read across them read again once one of them has changed', async () => {
    // Arrange
    writeFixture(root, 'thread/counting.mjs', COUNTING);
    reader.script = path.join(root, 'thread', 'counting.mjs');
    startRunIn(side);
    stopTheClock();
    const at = await startInMain();
    const stream = await fetch(addressAt(at, API.changes));
    await secondsPass(2);
    const before = [await usageOf(at), await usageOf(at)];
    noteIn(side);
    await secondsPass(3);

    // Act
    const after = await usageOf(at);

    // Assert: 3 seconds later, where an answer is otherwise kept for 8.
    await stream.body?.cancel();
    expect(before).toEqual([1, 1]);
    expect(after).toBe(2);
  });

  it('have what was read across them read again once a button has acted', async () => {
    // Arrange: no page watches, so nothing but the button tells of a change.
    writeFixture(root, 'thread/counting.mjs', COUNTING);
    reader.script = path.join(root, 'thread', 'counting.mjs');
    const run = startRunIn(side);
    recordTrust(side);
    stopTheClock();
    const at = await startInMain();
    const before = [await usageOf(at), await usageOf(at)];
    const acted = await fetch(addressAt(at, inSide(API.act)), {
      method: 'POST',
      headers: {
        origin: at.url.slice(0, -1),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        action: 'abort',
        target: run,
        note: 'Not needed.',
      }),
    });

    // Act
    const after = await usageOf(at);

    // Assert
    expect(acted.status).toBe(200);
    expect(before).toEqual([1, 1]);
    expect(after).toBe(2);
  });

  describe('once the viewer is closed', () => {
    /** Listens on a port for as long as it runs, which it says in a file named after what it was asked. */
    const LISTENING = [
      "import * as fs from 'node:fs';",
      "import * as net from 'node:net';",
      "import {parentPort} from 'node:worker_threads';",
      'const at = name => new URL(name, import.meta.url);',
      "parentPort.on('message', ({id, ask}) => {",
      '  const server = net.createServer(socket => socket.destroy());',
      "  server.listen(0, '127.0.0.1', () => {",
      '    fs.writeFileSync(at(`port-${ask.view}`), String(server.address().port));',
      "    const view = ask.view === 'checkout' ? fs.readFileSync(at('folder'), 'utf8') : {};",
      '    parentPort.postMessage({id, ok: true, view});',
      '  });',
      '});',
    ].join('\n');

    /** Whether something listens on the port that the thread asked for `view` wrote down. */
    function listens(view: string): Promise<boolean> {
      const port = Number(
        fs.readFileSync(path.join(root, 'thread', `port-${view}`), 'utf8')
      );
      return new Promise(resolve => {
        const socket = net.connect(port, '127.0.0.1');
        socket.once('connect', () => {
          socket.destroy();
          resolve(true);
        });
        socket.once('error', () => {
          resolve(false);
        });
      });
    }

    it('have neither of its threads left running', async () => {
      // Arrange: one thread reads the usage, and the other finds the checkout.
      startRunIn(side);
      writeFixture(root, 'thread/listening.mjs', LISTENING);
      writeFixture(root, 'thread/folder', side);
      everyThread.script = path.join(root, 'thread', 'listening.mjs');
      const at = await startInMain();
      const answers = [
        await fetch(addressAt(at, API.usage)),
        await fetch(addressAt(at, inSide(API.state))),
      ];
      const before = [await listens('usage'), await listens('checkout')];

      // Act
      await at.close();

      // Assert
      expect(answers.map(({status}) => status)).toEqual([200, 200]);
      expect(before).toEqual([true, true]);
      expect([await listens('usage'), await listens('checkout')]).toEqual([
        false,
        false,
      ]);
    });

    it('have the thread that lists them not left running', async () => {
      // Arrange
      writeFixture(root, 'thread/listening.mjs', LISTENING);
      everyThread.script = path.join(root, 'thread', 'listening.mjs');
      stopTheClock();
      const at = await startInMain();
      const stream = await fetch(addressAt(at, API.changes));
      await secondsPass(1);
      const before = await listens('checkouts');

      // Act
      await at.close();

      // Assert
      await stream.body?.cancel();
      expect(before).toBe(true);
      expect(await listens('checkouts')).toBe(false);
    });
  });

  describe('while they are slow to be read', () => {
    const beside = (name: string): string => path.join(root, 'thread', name);

    beforeEach(() => {
      startRunIn(side);
      writeFixture(root, 'thread/never.mjs', NEVER_READING);
      writeFixture(root, 'thread/folder', side);
      everyThread.script = beside('never.mjs');
    });

    it('do not keep a page waiting for its checkout to be found', async () => {
      // Arrange
      const at = await startInMain();
      const usage = fetch(addressAt(at, API.usage)).then(
        () => 'answered',
        () => 'closed'
      );
      await until(() => fs.existsSync(beside('begun-usage')));

      // Act
      const state = await fetch(addressAt(at, inSide(API.state)));

      // Assert: the usage is still being read when the viewer closes.
      expect(state.status).toBe(200);
      const {runs} = stateSchema.parse(await state.json());
      expect(runs.map(({goal}) => goal)).toEqual(['Work here']);
      await at.close();
      expect(await usage).toBe('closed');
    });

    it('do not have pages counted as watching that left before their checkout was found', async () => {
      // Arrange: 32 pages, as many as may watch, leave while it is looked for.
      fs.writeFileSync(beside('held'), '');
      const at = await startInMain();
      const left = new AbortController();
      const pages = Array.from({length: 32}, () =>
        fetch(addressAt(at, inSide(API.changes)), {signal: left.signal}).then(
          () => 'answered',
          () => 'left'
        )
      );
      await until(() => fs.existsSync(beside('begun-checkout')));
      await reached(at);
      left.abort();
      const gone = await Promise.all(pages);
      await reached(at);
      fs.rmSync(beside('held'));
      await (await fetch(addressAt(at, inSide(API.state)))).text();
      await reached(at);

      // Act
      const opened = await fetch(addressAt(at, inSide(API.changes)));

      // Assert
      await opened.body?.cancel();
      expect(new Set(gone)).toEqual(new Set(['left']));
      expect(opened.status).toBe(200);
    });

    it('have a page refused after 20 seconds where its checkout is not found, before the page gives up', async () => {
      // Arrange
      fs.writeFileSync(beside('held'), '');
      vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
      const at = await startInMain();
      let refused = false;
      const asked = fetch(
        `${addressAt(at, inSide(API.architecture))}&part=app`
      ).then(response => {
        refused = true;
        return response;
      });
      await until(() => fs.existsSync(beside('begun-checkout')));
      vi.advanceTimersByTime(19_999);
      await reached(at);
      const refusedBefore = refused;

      // Act
      vi.advanceTimersByTime(1);

      // Assert: a longer limit ends as well, so that its own words are what is compared.
      await reached(at);
      vi.advanceTimersByTime(100_000);
      const response = await asked;
      expect(refusedBefore).toBe(false);
      expect(response.status).toBe(500);
      expect(problemSchema.parse(await response.json()).error).toContain(
        'within 20 seconds'
      );
    });

    it('have a page refused after 20 seconds though another was being looked for when it asked', async () => {
      // Arrange
      fs.writeFileSync(beside('held'), '');
      vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
      const at = await startInMain();
      const refused: string[] = [];
      const ask = (checkout: string): Promise<void> =>
        fetch(addressAt(at, `${API.state}?${CHECKOUT_PARAM}=${checkout}`)).then(
          async response => {
            refused.push(problemSchema.parse(await response.json()).error);
          },
          () => {
            // The viewer was closed first, so it is among those not refused.
          }
        );
      const first = ask(checkoutId(side));
      await until(() => fs.existsSync(beside('begun-checkout')));
      const second = ask('aaaaaaaaaaaa');
      await reached(at);

      // Act
      vi.advanceTimersByTime(20_000);

      // Assert: neither waits for the other's 20 seconds to pass first.
      await reached(at);
      const words = [...refused];
      await at.close();
      await Promise.all([first, second]);
      expect(words).toEqual([
        expect.stringContaining('within 20 seconds'),
        expect.stringContaining('within 20 seconds'),
      ]);
    });
  });
});

describe('a view read in the thread', () => {
  const readSchema = z.object({read: z.int()});
  type Read = z.infer<typeof readSchema>;

  /** What the thread runs: it says which reading of its own an answer is. */
  const COUNTING = [
    "import * as fs from 'node:fs';",
    "import {parentPort} from 'node:worker_threads';",
    'const at = name => new URL(name, import.meta.url);',
    'let count = 0;',
    "parentPort.on('message', ({id}) => {",
    '  count += 1;',
    '  const view = {read: count};',
    '  const answer = () => {',
    "    if (fs.existsSync(at('held'))) {",
    '      setTimeout(answer, 5);',
    '      return;',
    '    }',
    "    if (fs.existsSync(at('refusing'))) {",
    "      parentPort.postMessage({id, ok: false, code: 'E_NOT_FOUND', message: 'Not read.'});",
    '      return;',
    '    }',
    '    parentPort.postMessage({id, ok: true, view});',
    '  };',
    "  fs.writeFileSync(at('begun'), '');",
    '  answer();',
    '});',
  ].join('\n');

  beforeEach(() => {
    writeFixture(root, 'thread/reader.mjs', COUNTING);
    reader.script = path.join(root, 'thread', 'reader.mjs');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    reader.script = undefined;
  });

  const mark = (name: 'held' | 'refusing' | 'begun'): string =>
    path.join(root, 'thread', name);

  async function readOf(response: Response): Promise<Read> {
    expect(response.status).toBe(200);
    return readSchema.parse(await response.json());
  }

  it('is read once for all who ask while it is read', async () => {
    // Arrange
    fs.writeFileSync(mark('held'), '');
    const {url} = await start();
    const first = fetch(`${url}${API.usage.slice(1)}`);
    await vi.waitUntil(() => fs.existsSync(mark('begun')), {timeout: 30_000});

    // Act
    const second = fetch(`${url}${API.usage.slice(1)}`);

    // Assert: another answer comes in between, so that the second ask is there before the first is answered.
    expect((await fetch(url)).status).toBe(200);
    fs.rmSync(mark('held'));
    expect(await readOf(await first)).toEqual({read: 1});
    expect(await readOf(await second)).toEqual({read: 1});
  });

  it.each([
    ['is not read again', 'within 8 seconds', 7_999, 1],
    ['is read again', 'after 8 seconds', 8_001, 2],
  ])('%s for one who asks %s', async (_told, _when, later, read) => {
    // Arrange
    const readAt = Date.parse('2026-01-10T12:00:00.000Z');
    vi.useFakeTimers({toFake: ['Date'], now: readAt});
    const {url} = await start();
    await readOf(await fetch(`${url}${API.usage.slice(1)}`));
    vi.setSystemTime(readAt + later);

    // Act
    const again = await fetch(`${url}${API.usage.slice(1)}`);

    // Assert
    expect(await readOf(again)).toEqual({read});
  });

  it('is forgotten with all the others once a 65th is read, and not before', async () => {
    // Arrange: 64 views, each of a checkout of its own, within the 8 seconds an answer is kept.
    vi.useFakeTimers({
      toFake: ['Date'],
      now: Date.parse('2026-01-10T12:00:00.000Z'),
    });
    const {url} = await start();
    const workOf = async (checkout: number): Promise<Read> =>
      readOf(
        await fetch(`${url}${API.work.slice(1)}?${CHECKOUT_PARAM}=c${checkout}`)
      );
    for (let checkout = 1; checkout <= 64; checkout++) await workOf(checkout);
    const kept = await workOf(1);

    // Act
    const next = await workOf(65);

    // Assert
    expect(kept).toEqual({read: 1});
    expect(next).toEqual({read: 65});
    expect(await workOf(1)).toEqual({read: 66});
  });

  it('is read once for the list of applications and the runs that are live in them', async () => {
    // Arrange: a thread that writes down what it is asked.
    writeFixture(
      root,
      'thread/reader.mjs',
      [
        "import * as fs from 'node:fs';",
        "import {parentPort} from 'node:worker_threads';",
        "const asked = new URL('asked', import.meta.url);",
        "parentPort.on('message', ({id, ask}) => {",
        '  fs.appendFileSync(asked, `${ask.view} `);',
        "  const view = {file: 'list', problem: null, applications: []};",
        '  parentPort.postMessage({id, ok: true, view});',
        '});',
      ].join('\n')
    );
    const {url} = await start();
    const applications = await fetch(`${url}${API.applications.slice(1)}`);

    // Act
    const live = await fetch(`${url}${API.live.slice(1)}`);

    // Assert
    expect([applications.status, live.status]).toEqual([200, 200]);
    expect(fs.readFileSync(path.join(root, 'thread', 'asked'), 'utf8')).toBe(
      'applications '
    );
  });

  it('is read again after it was refused', async () => {
    // Arrange
    fs.writeFileSync(mark('refusing'), '');
    const {url} = await start();
    const refused = await fetch(`${url}${API.usage.slice(1)}`);
    fs.rmSync(mark('refusing'));

    // Act
    const again = await fetch(`${url}${API.usage.slice(1)}`);

    // Assert
    expect(refused.status).toBe(404);
    expect(await readOf(again)).toEqual({read: 2});
  });

  it('is kept apart for each checkout, and from any other view', async () => {
    // Arrange
    vi.stubEnv(ENV.userHome, root);
    vi.stubEnv(ENV.home, path.join(root, 'home'));
    const ids = ['blog', 'shop'].map(name => {
      const checkout = path.join(root, name);
      writeFixture(checkout, '.lilcaddie/loops/idle.json', {
        name: 'idle',
        phases: [{id: 'only'}],
      });
      openProject(checkout, {actor: 'test'}).close();
      addApplication(checkout);
      return checkoutId(checkout);
    });
    const {url} = await start();
    const ask = async (address: string): Promise<Read> =>
      readOf(await fetch(`${url}${address.slice(1)}`));
    const [one, other] = ids.map(id => `${API.work}?${CHECKOUT_PARAM}=${id}`);
    const first = [
      await ask(API.work),
      await ask(one ?? ''),
      await ask(other ?? ''),
      await ask(API.usage),
      await ask(API.fleet),
    ];

    // Act
    const again = await ask(one ?? '');

    // Assert
    expect(first).toEqual([
      {read: 1},
      {read: 2},
      {read: 3},
      {read: 4},
      {read: 5},
    ]);
    expect(again).toEqual({read: 2});
  });

  it('is read again once a page was told of a change', async () => {
    // Arrange
    vi.useFakeTimers({
      toFake: ['Date'],
      now: Date.parse('2026-01-10T12:00:00.000Z'),
    });
    const {url} = await start();
    const stream = await fetch(`${url}${API.changes.slice(1)}`);
    const told = changesTold(stream);
    const before = await readOf(await fetch(`${url}${API.usage.slice(1)}`));
    await runBugfix();
    await told.next();

    // Act
    const after = await readOf(await fetch(`${url}${API.usage.slice(1)}`));

    // Assert
    await told.stop();
    expect(before).toEqual({read: 1});
    expect(after).toEqual({read: 2});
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
