import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  breakGlass,
  createSigningKey,
  openProject,
  openStore,
  recordTrust,
  trustProblem,
  type LedgerEvent,
} from '@lilcaddie/core';
import {ENV, parseId} from '@lilcaddie/shared';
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
  stateSchema,
  type ActRequest,
  type StateView,
} from './api.js';
import {architectureAnswer} from './architecture.js';
import {startViewer, type Viewer, type ViewerOptions} from './server.js';

allowLongTests();

const PASSPHRASE = 'a long passphrase for a test key';

let root: string;
let home: string;
let viewer: Viewer | undefined;

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-act-'));
  writeFixture(root, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(root, '.lilcaddie/loops/release.json', {
    name: 'release',
    phases: [
      {id: 'plan', gates: [{type: 'approval'}]},
      {id: 'ship', gates: [{type: 'command', run: 'node --version'}]},
    ],
  });
});

afterEach(async () => {
  await viewer?.close();
  viewer = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

async function start(options: Partial<ViewerOptions> = {}): Promise<Viewer> {
  viewer = await startViewer({
    cwd: root,
    port: 0,
    assetsDir: path.join(root, 'page'),
    actions: {by: 'pat'},
    ...options,
  });
  return viewer;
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
  body: ActRequest | string,
  headers: Record<string, string> = own(started)
): Promise<{status: number; body: unknown}> {
  const response = await fetch(`${started.url}${API.act.slice(1)}`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return {status: response.status, body: await response.json()};
}

async function stateOf(started: Viewer): Promise<StateView> {
  const response = await fetch(`${started.url}${API.state.slice(1)}`, {
    headers: {authorization: `Bearer ${started.key}`},
  });
  return stateSchema.parse(await response.json());
}

async function waitingRun(): Promise<string> {
  const session = openProject(root, {actor: 'test'});
  try {
    const run = session.engine.startRun('release', {goal: 'Ship it'});
    expect((await session.engine.advance()).outcome).toBe('escalated');
    return run.id;
  } finally {
    session.close();
  }
}

/**
 * Gives the run a break-glass row whose paths are not JSON, made by event #1:
 * its residue cannot then be read whole.
 */
function breakGlassUnreadable(run: string): void {
  const store = openStore(
    path.join(root, '.lilcaddie', 'state', 'lilcaddie.db')
  );
  try {
    store.write(tx => {
      tx.insert(breakGlass)
        .values({
          runId: parseId('run', run),
          reason: 'Unreadable on purpose.',
          by: 'ada',
          paths: 'not json',
          expiresAt: '2099-01-10T13:00:00.000Z',
          eventSeq: 1,
          createdAt: '2026-01-10T12:00:00.000Z',
        })
        .run();
    });
  } finally {
    store.close();
  }
}

function events(): readonly LedgerEvent[] {
  const session = openProject(root, {actor: 'test'});
  try {
    return session.engine.queryLedger({after: 0, limit: 200}).events;
  } finally {
    session.close();
  }
}

function saidBy(answer: {status: number; body: unknown}): string {
  expect(answer.status).toBe(200);
  return actedSchema.parse(answer.body).said;
}

function refusedWith(answer: {status: number; body: unknown}): string {
  expect(answer.status).not.toBe(200);
  return problemSchema.parse(answer.body).error;
}

describe('a viewer nobody gave actions to', () => {
  it('says its buttons are off, and refuses to act', async () => {
    const started = await start({actions: undefined});
    recordTrust(root);
    const run = await waitingRun();

    expect(started.acting).toBe(false);
    expect((await stateOf(started)).acting.enabled).toBe(false);
    const answer = await post(started, {action: 'approve', target: run});

    expect(answer.status).toBe(403);
    expect(refusedWith(answer)).toContain('buttons are off');
    expect(events().some(event => event.kind === 'approval.granted')).toBe(
      false
    );
  });

  it('stays off inside an agent’s process, whatever it was given', async () => {
    vi.stubEnv('CLAUDECODE', '1');

    const started = await start();

    expect(started.acting).toBe(false);
    expect((await post(started, {action: 'trust'})).status).toBe(403);
  });
});

describe('a viewer a person started', () => {
  it('approves a waiting run as that person', async () => {
    const started = await start();
    recordTrust(root);
    const run = await waitingRun();

    expect((await stateOf(started)).acting).toEqual({
      enabled: true,
      passphrase: false,
      trust: null,
    });
    const said = saidBy(
      await post(started, {action: 'approve', target: run, note: 'Read it.'})
    );

    expect(said).toBe(`Approved run ${run}; it is active.`);
    const granted = events().find(event => event.kind === 'approval.granted');
    expect(granted).toMatchObject({actor: 'viewer:pat', runId: run});
    expect(granted?.payload).toMatchObject({by: 'pat', note: 'Read it.'});
  });

  it('approves a text for the architecture map, which then shows on it', async () => {
    // Arrange
    writeFixture(root, 'src/orders.ts', 'export const orders = 1;\n');
    const project = openProject(root, {actor: 'mcp:claude'});
    let id: string;
    try {
      await project.engine.refreshCodeMap();
      ({id} = project.engine.proposeForMap({
        kind: 'explanation',
        part: 'module:src',
        text: 'It takes orders.',
      }));
    } finally {
      project.close();
    }
    recordTrust(root);
    const started = await start();

    // Act
    const said = saidBy(await post(started, {action: 'approve', target: id}));

    // Assert
    expect(said).toBe(`Approved decision ${id}.`);
    expect(architectureAnswer(root, 'module:src')).toMatchObject({
      waiting: 0,
      explanation: {text: 'It takes orders.', by: 'pat'},
    });
  });

  it('agrees to nothing where the request does not say what was shown', async () => {
    // Arrange
    const started = await start();

    // Act
    const answer = await post(started, {action: 'trust'});

    // Assert
    expect(refusedWith(answer)).toContain('nothing was agreed to');
    expect(trustProblem(root)).toContain('Nobody has yet agreed');
  });

  it('ends a run, and says why', async () => {
    const started = await start();
    recordTrust(root);
    const run = await waitingRun();

    const said = saidBy(
      await post(started, {action: 'abort', target: run, note: 'Superseded'})
    );

    expect(said).toBe(`Aborted run ${run}.`);
    const state = await stateOf(started);
    expect(state.runs.find(found => found.id === run)).toMatchObject({
      live: false,
      reason: 'Superseded',
    });
  });

  /** Has a person do `action` to a waiting run of a checkout linked to a server that answers its record with `status`, and gives what the dashboard said and what the server was asked since. */
  async function doneWhereLinked(
    action: 'abort' | 'approve',
    status: number
  ): Promise<{
    readonly run: string;
    readonly said: string;
    readonly received: readonly string[];
  }> {
    const received: string[] = [];
    const clubhouse = http.createServer((request, response) => {
      request.resume();
      request.on('end', () => {
        received.push(request.url ?? '');
        response.writeHead(request.url === '/api/records' ? status : 200, {
          'content-type': 'application/json',
        });
        response.end(
          request.url === '/api/links'
            ? '{"checkout":"c1","repository":"shop"}'
            : '{"mark":"signed"}'
        );
      });
    });
    await new Promise<void>(resolve => {
      clubhouse.listen(0, '127.0.0.1', resolve);
    });
    try {
      const bound = clubhouse.address();
      const port = typeof bound === 'object' && bound !== null ? bound.port : 0;
      const session = openProject(root, {actor: 'test'});
      try {
        await session.engine.linkCheckout({
          server: `http://127.0.0.1:${port}`,
          code: 'A'.repeat(22),
        });
        session.engine.setForwardLevel('results');
      } finally {
        session.close();
      }
      const started = await start();
      recordTrust(root);
      const run = await waitingRun();
      received.length = 0;
      const said = saidBy(await post(started, {action, target: run}));
      return {run, said, received};
    } finally {
      clubhouse.closeAllConnections();
      await new Promise<void>(resolve => {
        clubhouse.close(() => {
          resolve();
        });
      });
    }
  }

  it.each([
    ['abort', 'Aborted run', '.'] as const,
    ['approve', 'Approved run', '; it is active.'] as const,
  ])(
    'sends the record of a run to the server it is linked to on %s',
    async (action, words, rest) => {
      // Act
      const {run, said, received} = await doneWhereLinked(action, 200);

      // Assert
      expect(said).toBe(`${words} ${run}${rest}`);
      expect(received).toEqual(['/api/records']);
    }
  );

  it('approves a run all the same where that server fails, and says that its record waits', async () => {
    // Act
    const {run, said} = await doneWhereLinked('approve', 503);

    // Assert
    expect(said).toContain(`Approved run ${run}; it is active.`);
    expect(said).toContain('1 record waits to be sent to Clubhouse.');
  });

  it('refuses what the engine refuses, with the engine’s words', async () => {
    const started = await start();
    recordTrust(root);
    const run = await waitingRun();
    saidBy(await post(started, {action: 'abort', target: run}));

    const ended = await post(started, {action: 'approve', target: run});
    const unnamed = await post(started, {action: 'reject'});

    expect(ended.status).toBe(409);
    expect(refusedWith(ended)).toContain(run);
    expect(unnamed.status).toBe(400);
    expect(refusedWith(unnamed)).toContain('Nothing was named to reject');
  });

  it('refuses to approve a run whose residue could not be read, saying why, and records nothing', async () => {
    // Arrange
    const started = await start();
    recordTrust(root);
    const run = await waitingRun();
    breakGlassUnreadable(run);
    const before = events();

    // Act
    const answer = await post(started, {action: 'approve', target: run});

    // Assert
    expect(answer.status).toBe(409);
    const error = refusedWith(answer);
    expect(error).toContain(
      'The record of a break-glass made by event #1 cannot be read, so the residue of its run cannot be given whole.'
    );
    expect(error).toContain(
      'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.'
    );
    expect(events()).toEqual(before);
    expect(before.some(event => event.kind === 'approval.granted')).toBe(false);
  });

  it('acts only for its own page: the key, the origin and the shape are all checked', async () => {
    const started = await start();
    recordTrust(root);
    const run = await waitingRun();
    const asked: ActRequest = {action: 'approve', target: run};
    const {authorization: _key, ...keyless} = own(started);

    const answers = [
      await post(started, asked, keyless),
      await post(started, asked, {
        ...own(started),
        origin: 'http://elsewhere.example',
      }),
      await post(started, asked, {
        ...own(started),
        'content-type': 'text/plain',
      }),
      await post(started, '{not json'),
      await post(started, JSON.stringify({...asked, extra: true})),
      await post(started, JSON.stringify({action: 'reset'})),
      await post(started, JSON.stringify({...asked, note: 'x'.repeat(40_000)})),
    ];

    expect(answers.map(answer => answer.status)).toEqual([
      401, 403, 415, 400, 400, 400, 413,
    ]);
    expect(events().some(event => event.kind === 'approval.granted')).toBe(
      false
    );
  });

  it('does not act for a page reached under another name', async () => {
    const started = await start({hosts: ['box.example']});
    recordTrust(root);
    const run = await waitingRun();

    const answer = await post(
      started,
      {action: 'approve', target: run},
      {...own(started), host: 'box.example', origin: 'https://box.example'}
    );

    expect(answer.status).toBe(403);
  });
});

describe('agreeing to definitions from the page', () => {
  it('shows what would run, before anyone has agreed', async () => {
    const started = await start();

    const {trust} = (await stateOf(started)).acting;

    expect(trust?.problem).toContain('Nobody has yet agreed');
    expect(trust?.files).toBe(1);
    expect(trust?.wouldRun).toEqual(['release / ship: runs `node --version`']);
  });

  it('agrees to exactly what the page showed', async () => {
    const started = await start();
    const shown = (await stateOf(started)).acting.trust?.digest;
    writeFixture(root, '.lilcaddie/loops/release.json', {
      name: 'release',
      phases: [{id: 'ship', gates: [{type: 'command', run: 'node -e 1'}]}],
    });

    const stale = await post(started, {action: 'trust', digest: shown});
    const now = (await stateOf(started)).acting.trust;
    const agreed = await post(started, {action: 'trust', digest: now?.digest});

    expect(stale.status).toBe(409);
    expect(refusedWith(stale)).toContain('has changed since the page showed');
    expect(now?.wouldRun).toEqual(['release / ship: runs `node -e 1`']);
    expect(saidBy(agreed)).toContain('Agreed to run what');
    expect((await stateOf(started)).acting.trust).toBeNull();
  });

  it('says that the agreement covers the project’s own commands too', async () => {
    // Arrange
    const started = await start();
    const digest = (await stateOf(started)).acting.trust?.digest;

    // Act
    const agreed = await post(started, {action: 'trust', digest});

    // Assert
    expect(saidBy(agreed)).toBe(
      `Agreed to run what ${root} defines, in 1 file(s), as they are now. This also covers its own lint and typecheck commands, for the rule check.`
    );
  });

  it('then does what the viewer was started with for an agreement, and says what that answered', async () => {
    const agreedTo: string[] = [];
    const started = await start({
      actions: {
        by: 'pat',
        agreed: where => {
          agreedTo.push(where);
          return '✓ 2 skill(s) written out.';
        },
      },
    });
    const shown = (await stateOf(started)).acting.trust?.digest;

    const stale = await post(started, {action: 'trust', digest: 'another'});
    const agreed = await post(started, {action: 'trust', digest: shown});

    expect(stale.status).toBe(409);
    expect(saidBy(agreed)).toMatch(
      /^Agreed to run what .* as they are now\. ✓ 2 skill\(s\) written out\. This also covers its own lint and typecheck commands, for the rule check\.$/
    );
    expect(agreedTo).toEqual([root]);
  });
});

describe('a signing key with a passphrase', () => {
  beforeEach(() => {
    vi.stubEnv(ENV.keys, path.join(home, 'keys'));
    createSigningKey({passphrase: PASSPHRASE});
  });

  it('is asked for by the page, and signs only with the right one', async () => {
    const started = await start();
    recordTrust(root);
    const run = await waitingRun();
    const asked: ActRequest = {action: 'approve', target: run};

    const acting = (await stateOf(started)).acting;
    const without = await post(started, asked);
    const wrong = await post(started, {...asked, passphrase: 'not this one'});

    expect(acting.passphrase).toBe(true);
    expect(without.status).toBe(400);
    expect(refusedWith(without)).toContain('protected by a passphrase');
    expect(refusedWith(wrong)).not.toContain(PASSPHRASE);
    expect(events().some(event => event.kind === 'approval.granted')).toBe(
      false
    );

    saidBy(await post(started, {...asked, passphrase: PASSPHRASE}));
    const granted = events().find(event => event.kind === 'approval.granted');
    expect(granted?.payload).toHaveProperty('signature');
  });
});
