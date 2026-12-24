import {createPrivateKey, createPublicKey, verify} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import {z} from 'zod';

import {
  AGENT_ENV_MARKERS,
  ENV,
  LilCaddieError,
  canonicalJson,
  errorCode,
  isLilCaddieError,
  parseId,
  sha256,
  type RunId,
} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  fileLinksCanBeMade,
  stubHome,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {MAX_BUNDLE_BYTES, type RunBundle} from '../engine/bundle.js';
import {projectDirectory, stateDirectory} from '../engine/context.js';
import {Engine} from '../engine/engine.js';
import {createSigningKey, enrollApprover} from '../engine/signing.js';
import {openProject, type OpenProject} from '../project/project.js';
import {recordTrust} from '../project/trust.js';
import {appendEvent} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {KEPT_AS_BUNDLE, sealRecord} from './record.js';
import {sendWaiting} from './send.js';

// Sealing a record is made to fail where a test says, so that what was said of it can name the checkout as a test
// chooses; otherwise it seals as it does.
vi.mock(import('./record.js'), async importOriginal => {
  const real = await importOriginal();
  return {...real, sealRecord: vi.fn(real.sealRecord)};
});

// The state folder and the folder of the checkout's own files are made to be where a test says, so that a test can put
// them at a drive's root, where no test may write; otherwise they are where they are.
vi.mock(import('../engine/context.js'), async importOriginal => {
  const real = await importOriginal();
  return {
    ...real,
    stateDirectory: vi.fn(real.stateDirectory),
    projectDirectory: vi.fn(real.projectDirectory),
  };
});

allowLongTests();

const CODE = 'A'.repeat(22);
const NOW = '2026-03-01T11:00:00.000Z';

const recordSchema = z.object({
  run: z.object({id: z.string(), status: z.string()}),
});
const linkSchema = z.object({message: z.string(), signature: z.string()});
const linkMessageSchema = z.object({
  type: z.string(),
  server: z.string(),
  code: z.string(),
  key: z.string(),
});

interface Received {
  readonly path: string;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

type Answer = (
  request: Received,
  response: http.ServerResponse
) => void | Promise<void>;

let home: string;
let root: string;
let session: OpenProject;
let server: http.Server;
let address: string;
let received: Received[];
/** What the stand-in for the organisation's server answers to a record. */
let answerRecord: Answer;

function say(
  response: http.ServerResponse,
  status: number,
  body: unknown
): void {
  response.writeHead(status, {'content-type': 'application/json'});
  response.end(JSON.stringify(body));
}

const accept: Answer = (_request, response) => {
  say(response, 200, {mark: 'signed'});
};

beforeEach(async () => {
  clearLilCaddieEnv();
  home = stubHome();
  vi.stubEnv(ENV.now, NOW);
  received = [];
  answerRecord = accept;
  server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const got = {
        path: request.url ?? '',
        headers: request.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      };
      received.push(got);
      if (got.path === '/api/links') {
        say(response, 200, {checkout: 'c1', repository: 'shop'});
        return;
      }
      void answerRecord(got, response);
    });
  });
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const bound = server.address();
  address = `http://127.0.0.1:${typeof bound === 'object' && bound !== null ? bound.port : 0}`;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-send-'));
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [{id: 'do', gates: [{type: 'evidence', kind: 'built'}]}],
  });
  session = openProject(root, {actor: 'cli:chris'});
});

afterEach(async () => {
  session.close();
  server.closeAllConnections();
  await new Promise<void>(resolve => {
    server.close(() => {
      resolve();
    });
  });
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const runIn = (request: Received): z.infer<typeof recordSchema>['run'] =>
  recordSchema.parse(JSON.parse(request.body)).run;

const records = (): Received[] =>
  received.filter(request => request.path === '/api/records');

const levelledSchema = z.object({
  level: z.string(),
  run: z.record(z.string(), z.unknown()),
});
/** A record as the server receives it, so far as a run taken in from a record of its own is checked. */
const ownRecordSchema = z.object({
  run: z.object({id: z.string(), status: z.string()}),
  events: z.array(z.unknown()),
});
/** `.lilcaddie/clubhouse.json`, whatever it holds. */
const settingSchema = z.record(z.string(), z.unknown());

/** The reasons of the `record.deferred` events written for one run's record, oldest first. */
const deferralsOf = (runId: RunId): unknown[] =>
  session.engine
    .queryLedger({kind: 'record.deferred', limit: 500})
    .events.filter(event => event.payload['run'] === runId)
    .map(event => event.payload['reason']);

async function linkedAt(level: 'off' | 'results' | 'full'): Promise<void> {
  await session.engine.linkCheckout({server: address, code: CODE});
  session.engine.setForwardLevel(level);
  recordTrust(root);
}

async function finishRun(): Promise<{runId: RunId; status: string}> {
  const run = session.engine.startRun('work', {goal: 'Do it'});
  session.engine.addEvidence({kind: 'built', summary: 'Built it.'});
  const advanced = await session.engine.advance();
  return {runId: run.id, status: advanced.run.status};
}

/** Stops the stand-in listening, so that a connection to the linked address is refused. */
async function stopListening(): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>(resolve => {
    server.close(() => {
      resolve();
    });
  });
}

/** Listens again at the address the checkout is linked to. */
async function listenAgain(): Promise<void> {
  const port = Number(new URL(address).port);
  await new Promise<void>(resolve => {
    server.listen(port, '127.0.0.1', resolve);
  });
}

/** What a proxy in front of the server says when the server behind it is away: not a Clubhouse answer. */
function proxyAnswers(status: number, response: http.ServerResponse): void {
  response.writeHead(status, {'content-type': 'text/html'});
  response.end(`<html><body>${status}</body></html>`);
}

/** The time `minutes` after NOW, as lilcaddie's clock gives it. */
const minutesAfterNow = (minutes: number): string =>
  new Date(Date.parse(NOW) + minutes * 60_000).toISOString();

/** What Clubhouse answers when it is too busy to take a record now. */
const BUSY = 'The server is busy. Send the record again later.';

const clubhouseBusy: Answer = (_request, response) => {
  say(response, 503, {code: 'busy', reason: BUSY});
};

/** Adds events to a run, as many as it takes for the run to hold `total`. */
function fillRun(runId: RunId, total: number): void {
  const held = session.engine.exportBundle(runId).events.length;
  const store = openStore(session.project.storeFile);
  try {
    store.write(tx => {
      for (let index = held; index < total; index += 1) {
        appendEvent(tx, {
          runId,
          kind: 'evidence.added',
          actor: 'cli:chris',
          payload: {index},
        });
      }
    });
  } finally {
    store.close();
  }
}

/** The bundle of a run that completed in a checkout of its own, as a run on a record of its own comes back. */
async function bundleFromOwnRecord(): Promise<RunBundle> {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-own-'));
  try {
    writeFixture(own, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'built'}]}],
    });
    const opened = openProject(own, {actor: 'cli:chris'});
    try {
      const run = opened.engine.startRun('work', {goal: 'Do it apart'});
      opened.engine.addEvidence({kind: 'built', summary: 'Built it.'});
      await opened.engine.advance();
      return opened.engine.exportBundle(run.id);
    } finally {
      opened.close();
    }
  } finally {
    fs.rmSync(own, {recursive: true, force: true});
  }
}

/**
 * Whether a folder moved onto a file is refused here, as on Linux and macOS (ENOTDIR). On Windows the folder replaces
 * the file, so a kept bundle moved aside cannot be kept from being put back that way.
 */
function aFolderCannotReplaceAFile(): boolean {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-rename-'));
  try {
    fs.mkdirSync(path.join(scratch, 'folder'));
    fs.writeFileSync(path.join(scratch, 'file'), '');
    fs.renameSync(path.join(scratch, 'folder'), path.join(scratch, 'file'));
    return false;
  } catch (error) {
    if (errorCode(error) === undefined) throw error;
    return true;
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}

/** The file this checkout keeps the bundle of a run in, that it holds only as a bundle. */
const keptBundle = (runId: string): string =>
  path.join(root, '.lilcaddie', 'state', 'imported', `${runId}.json`);

/** The names of the bundles this checkout keeps to make records from. */
function keptBundles(): string[] {
  const folder = path.join(root, '.lilcaddie', 'state', 'imported');
  return fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [];
}

/** Two bundles of one run done in a checkout of its own: as it stood while going, and once it completed. */
async function bundlesOfOneRun(): Promise<{
  going: RunBundle;
  completed: RunBundle;
}> {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-own-'));
  try {
    writeFixture(own, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'built'}]}],
    });
    const opened = openProject(own, {actor: 'cli:chris'});
    try {
      const run = opened.engine.startRun('work', {goal: 'Do it apart'});
      const going = opened.engine.exportBundle(run.id);
      opened.engine.addEvidence({kind: 'built', summary: 'Built it.'});
      await opened.engine.advance();
      return {going, completed: opened.engine.exportBundle(run.id)};
    } finally {
      opened.close();
    }
  } finally {
    fs.rmSync(own, {recursive: true, force: true});
  }
}

/** The time a person enrolled their key, before NOW. */
const ENROLLED = '2026-03-01T10:00:00.000Z';

/**
 * The bundle of a run that completed in a checkout of its own, with an approval an enrolled person signed, the key
 * enrolled in this checkout too. Gives the bundle, a bundle of the same run as it stood once it started (`going`),
 * and this checkout opened again, so that it reads the key.
 */
async function signedBundleFromOwnRecord(): Promise<{
  bundle: RunBundle;
  going: RunBundle;
  enrolled: OpenProject;
}> {
  vi.stubEnv(ENV.keys, path.join(home, 'keys'));
  vi.stubEnv(ENV.now, ENROLLED);
  const {publicKey} = createSigningKey();
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-own-'));
  try {
    writeFixture(own, '.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [
        {id: 'build', gates: [{type: 'evidence', kind: 'built'}]},
        {id: 'ship', gates: [{type: 'approval'}]},
      ],
    });
    for (const where of [own, root]) {
      enrollApprover(path.join(where, '.lilcaddie'), {
        name: 'chris',
        publicKey,
      });
    }
    vi.stubEnv(ENV.now, NOW);
    const opened = openProject(own, {actor: 'cli:chris'});
    let bundle: RunBundle;
    let going: RunBundle;
    try {
      const run = opened.engine.startRun('ship', {goal: 'Ship it apart'});
      going = opened.engine.exportBundle(run.id);
      opened.engine.addEvidence({kind: 'built', summary: 'Built it.'});
      await opened.engine.advance();
      await opened.engine.advance();
      opened.engine.approveRun(undefined, {by: 'chris'});
      await opened.engine.advance();
      bundle = opened.engine.exportBundle(run.id);
    } finally {
      opened.close();
    }
    return {bundle, going, enrolled: openProject(root, {actor: 'cli:chris'})};
  } finally {
    fs.rmSync(own, {recursive: true, force: true});
  }
}

async function refusalOf(action: () => Promise<unknown>): Promise<unknown> {
  try {
    await action();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('linking a checkout', () => {
  it('sends the public key, signed for this server and this code', async () => {
    // Arrange: a server that accepts the code.

    // Act
    const linked = await session.engine.linkCheckout({
      server: address,
      code: CODE,
    });

    // Assert
    const body = linkSchema.parse(JSON.parse(received[0]?.body ?? ''));
    const message = linkMessageSchema.parse(JSON.parse(body.message));
    const key = createPublicKey({
      key: Buffer.from(message.key, 'base64url'),
      format: 'der',
      type: 'spki',
    });
    expect(linked).toEqual({checkout: 'c1', repository: 'shop'});
    expect(message).toMatchObject({
      type: 'lilcaddie.link/1',
      server: address,
      code: CODE,
    });
    expect(
      verify(
        null,
        Buffer.from(body.message, 'utf8'),
        key,
        Buffer.from(body.signature, 'base64url')
      )
    ).toBe(true);
  });

  it('never sends the private key', async () => {
    // Arrange
    const file = path.join(root, '.lilcaddie', 'state', 'checkout.key');

    // Act
    await session.engine.linkCheckout({server: address, code: CODE});

    // Assert
    const secret = fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .find(line => line !== '' && !line.startsWith('-----'));
    const sent = JSON.stringify(received);
    expect(secret).toHaveLength(64);
    expect(sent.includes(secret ?? '')).toBe(false);
    expect(sent.includes('PRIVATE KEY')).toBe(false);
  });

  it('is refused to an agent, and nothing is sent', async () => {
    // Arrange
    vi.stubEnv(AGENT_ENV_MARKERS[0] ?? '', '1');

    // Act
    const refused = await refusalOf(() =>
      session.engine.linkCheckout({server: address, code: CODE})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_HUMAN_ONLY')).toBe(true);
    expect(received).toEqual([]);
  });

  it.each([
    ['a code in another form', '{"digest":"ab","type":"lilcaddie.record/1"}'],
    ['a code one character short', 'A'.repeat(21)],
    ['a code one character long', 'A'.repeat(23)],
  ])('signs nothing for %s', async (_what, code) => {
    // Arrange: the code is in the table.

    // Act
    const refused = await refusalOf(() =>
      session.engine.linkCheckout({server: address, code})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(received).toEqual([]);
  });

  it('is refused for another server than the repository names', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/clubhouse.json', {
      server: 'https://c.example',
      level: 'off',
    });

    // Act
    const refused = await refusalOf(() =>
      session.engine.linkCheckout({server: address, code: CODE})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(received).toEqual([]);
  });
});

describe('sending a record', () => {
  it('happens when a run ends, without being asked', async () => {
    // Arrange
    await linkedAt('results');

    // Act
    const {runId} = await finishRun();

    // Assert
    expect(records().map(request => runIn(request).id)).toEqual([runId]);
  });

  it('happens when a person aborts a run and sends what waits', async () => {
    // Arrange
    await linkedAt('results');
    const run = session.engine.startRun('work', {goal: 'Do it'});
    session.engine.abort(run.id, 'Not needed');

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(records().map(request => runIn(request).status)).toEqual([
      'aborted',
    ]);
  });

  it('proves in its headers which checkout sends which body', async () => {
    // Arrange
    await linkedAt('results');

    // Act
    await finishRun();

    // Assert
    const [request] = records();
    const message = Buffer.from(
      String(request?.headers['clubhouse-message']),
      'base64url'
    ).toString('utf8');
    expect(JSON.parse(message)).toEqual({
      type: 'lilcaddie.send/1',
      server: address,
      checkout: 'c1',
      digest: sha256(request?.body ?? ''),
      length: Buffer.byteLength(request?.body ?? '', 'utf8'),
      time: NOW,
    });
  });

  it('waits while no person agreed to the file that names the server', async () => {
    // Arrange
    await session.engine.linkCheckout({server: address, code: CODE});
    session.engine.setForwardLevel('results');

    // Act
    await finishRun();

    // Assert
    expect(records()).toEqual([]);
    expect(session.engine.sentRecords()).toMatchObject([{state: 'waiting'}]);
  });

  it('never happens where no level was chosen', async () => {
    // Arrange
    await session.engine.linkCheckout({server: address, code: CODE});
    recordTrust(root);

    // Act
    await finishRun();

    // Assert
    expect(records()).toEqual([]);
    expect(session.engine.sentRecords()).toEqual([]);
  });

  it('never happens where the level is none of the three', async () => {
    // Arrange
    await linkedAt('results');
    writeFixture(root, '.lilcaddie/clubhouse.json', {
      server: address,
      level: 'everything',
    });
    recordTrust(root);

    // Act
    const {status} = await finishRun();

    // Assert
    expect(status).toBe('completed');
    expect(records()).toEqual([]);
  });

  it('warns, naming the file and the three levels, when a run ends under a level that is none of them', async () => {
    // Arrange
    await linkedAt('results');
    writeFixture(root, '.lilcaddie/clubhouse.json', {
      server: address,
      level: 'everything',
    });
    recordTrust(root);
    session.engine.startRun('work', {goal: 'Do it'});
    session.engine.addEvidence({kind: 'built', summary: 'Built it.'});

    // Act
    const advanced = await session.engine.advance();

    // Assert
    expect(advanced).toMatchObject({
      outcome: 'completed',
      warnings: [
        [
          '.lilcaddie/clubhouse.json: is invalid.',
          '✖ must be one of "off", "results", "full"',
          '  → at level',
          '→ It is {"level": "...", "server": "https://..."}, and the level is one of "off", "results", "full". Nothing is sent until it is.',
        ].join('\n'),
      ],
    });
    expect(records()).toEqual([]);
  });

  it('goes at the level it was queued at, where a higher one was chosen after', async () => {
    // Arrange
    await session.engine.linkCheckout({server: address, code: CODE});
    session.engine.setForwardLevel('results');
    const {runId} = await finishRun();
    session.engine.setForwardLevel('full');
    recordTrust(root);

    // Act
    await session.engine.sendWaiting();

    // Assert
    const sent = records().map(request => {
      const {level, run} = levelledSchema.parse(JSON.parse(request.body));
      return {level, run: run['id'], hasGoal: Object.hasOwn(run, 'goal')};
    });
    expect(sent).toEqual([{level: 'results', run: runId, hasGoal: false}]);
  });

  it('goes at the level chosen now, without the goal, where a lower one was chosen after it was queued', async () => {
    // Arrange
    await session.engine.linkCheckout({server: address, code: CODE});
    session.engine.setForwardLevel('full');
    const {runId} = await finishRun();
    session.engine.setForwardLevel('results');
    recordTrust(root);

    // Act
    await session.engine.sendWaiting();

    // Assert
    const sent = records().map(request => {
      const {level, run} = levelledSchema.parse(JSON.parse(request.body));
      return {level, run: run['id'], hasGoal: Object.hasOwn(run, 'goal')};
    });
    expect(sent).toEqual([{level: 'results', run: runId, hasGoal: false}]);
    expect(records()[0]?.body.includes('Do it')).toBe(false);
  });

  it('goes at full with the goal, where full was chosen when it was queued and still is', async () => {
    // Arrange
    await linkedAt('full');

    // Act
    const {runId} = await finishRun();

    // Assert
    const sent = records().map(request => {
      const {level, run} = levelledSchema.parse(JSON.parse(request.body));
      return {level, run: run['id'], goal: run['goal']};
    });
    expect(sent).toEqual([{level: 'full', run: runId, goal: 'Do it'}]);
  });

  it('sends a run that is still going as it stands, when asked', async () => {
    // Arrange
    await linkedAt('results');
    const run = session.engine.startRun('work', {goal: 'Do it'});

    // Act
    await session.engine.sendRecord(run.id);

    // Assert
    expect(records().map(request => runIn(request).status)).toEqual(['active']);
  });

  it('sends exactly what the preview shows, and the preview sends nothing', async () => {
    // Arrange
    await linkedAt('results');
    const run = session.engine.startRun('work', {goal: 'Do it'});
    const shown = session.engine.recordPreview(run.id);
    const sentByPreview = records().length;

    // Act
    await session.engine.sendRecord(run.id);

    // Assert
    expect(sentByPreview).toBe(0);
    expect(records().map(request => request.body)).toEqual([shown]);
  });

  it('is listed with its run, level, time, size and answer', async () => {
    // Arrange
    await linkedAt('results');

    // Act
    const {runId} = await finishRun();

    // Assert
    expect(session.engine.sentRecords()).toEqual([
      {
        run: runId,
        level: 'results',
        at: NOW,
        bytes: Buffer.byteLength(records()[0]?.body ?? '', 'utf8'),
        answer: 'signed',
        attempts: 1,
        state: 'sent',
      },
    ]);
  });
});

describe('a server that does not take the record', () => {
  it.each<[string, Answer]>([
    [
      'breaks the connection',
      (_request, response) => {
        response.destroy();
      },
    ],
    [
      'answers 503',
      (_request, response) => {
        say(response, 503, {});
      },
    ],
    [
      'answers 429',
      (_request, response) => {
        say(response, 429, {});
      },
    ],
    [
      'sends it elsewhere',
      (_request, response) => {
        response.writeHead(307, {location: `${address}/elsewhere`});
        response.end();
      },
    ],
    [
      'says the clock is wrong',
      (_request, response) => {
        say(response, 403, {
          code: 'wrong-time',
          reason: 'The clocks differ by 9 minutes.',
        });
      },
    ],
  ])('leaves it waiting and the run completed: %s', async (_what, answer) => {
    // Arrange
    await linkedAt('results');
    answerRecord = answer;

    // Act
    const {status} = await finishRun();

    // Assert
    expect(status).toBe('completed');
    expect(
      session.engine.sentRecords().map(({state, attempts}) => ({
        state,
        attempts,
      }))
    ).toEqual([{state: 'waiting', attempts: 1}]);
    expect(received.filter(request => request.path === '/elsewhere')).toEqual(
      []
    );
  });

  it('is given up on after 5 seconds', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = () => undefined;
    const before = performance.now();

    // Act
    const {status} = await finishRun();

    // Assert
    const seconds = (performance.now() - before) / 1000;
    expect(status).toBe('completed');
    expect(seconds).toBeGreaterThan(4.5);
    expect(seconds).toBeLessThan(8);
    expect(session.engine.sentRecords()[0]?.state).toBe('waiting');
  });

  it('gets a waiting record at the next attempt', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = (_request, response) => {
      say(response, 503, {});
    };
    await finishRun();
    answerRecord = accept;

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(session.engine.sentRecords()).toMatchObject([
      {state: 'sent', attempts: 2, answer: 'signed'},
    ]);
    expect(records()[1]?.body).toBe(records()[0]?.body);
  });

  it('does not get a record it refused for good again', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = (_request, response) => {
      say(response, 422, {
        code: 'event',
        reason: 'event 3 does not agree',
        event: 3,
      });
    };
    await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(records()).toHaveLength(1);
    expect(session.engine.sentRecords()).toMatchObject([
      {state: 'refused', answer: 'event 3 does not agree'},
    ]);
  });

  it.each<[string, Answer]>([
    [
      'answers 200 with no mark',
      (_request, response) => {
        say(response, 200, {});
      },
    ],
    [
      'answers 200 with a mark that is not a name',
      (_request, response) => {
        say(response, 200, {mark: 'Not a mark!'});
      },
    ],
    [
      'answers nonsense',
      (_request, response) => {
        response.end('<html>');
      },
    ],
  ])(
    'leaves it refused, saying it had no valid mark: %s',
    async (_what, answer) => {
      // Arrange
      await linkedAt('results');
      answerRecord = answer;

      // Act
      await finishRun();

      // Assert
      expect(
        session.engine.sentRecords().map(({state, answer, attempts}) => ({
          state,
          answer,
          attempts,
        }))
      ).toEqual([
        {
          state: 'refused',
          answer:
            'The server answered 200 without a valid mark, and not as a Clubhouse server does.',
          attempts: 1,
        },
      ]);
    }
  );

  it('writes one deferral for a record it was not reached for three times', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = (_request, response) => {
      response.destroy();
    };
    const {runId} = await finishRun();
    await session.engine.sendWaiting();

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(deferralsOf(runId)).toEqual([
      expect.stringMatching(/^The server could not be asked: /),
    ]);
  });

  it('writes a second deferral once the record waits for another reason', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = (_request, response) => {
      response.destroy();
    };
    const {runId} = await finishRun();
    await session.engine.sendWaiting();
    await session.engine.sendWaiting();
    answerRecord = (_request, response) => {
      say(response, 503, {});
    };

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(deferralsOf(runId)).toEqual([
      expect.stringMatching(/^The server could not be asked: /),
      'The server answered 503, and not as a Clubhouse server does.',
    ]);
  });

  it('writes one deferral for a record tried 10 times while a proxy answers 502 and 503 by turns', async () => {
    // Arrange
    await linkedAt('results');
    let status = 502;
    answerRecord = (_request, response) => {
      proxyAnswers(status, response);
      status = status === 502 ? 503 : 502;
    };
    const {runId} = await finishRun();
    for (let attempt = 2; attempt < 10; attempt++) {
      await session.engine.sendWaiting();
    }

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(session.engine.sentRecords().map(({attempts}) => attempts)).toEqual([
      10,
    ]);
    expect(deferralsOf(runId)).toEqual([
      'The server answered 502, and not as a Clubhouse server does.',
    ]);
  });

  it('writes one deferral for a record tried 10 times while the server is not reached and does not answer by turns', async () => {
    // Arrange: odd attempts find nothing listening, even ones a server that never answers.
    await linkedAt('results');
    answerRecord = () => undefined;
    await stopListening();
    const {runId} = await finishRun();
    for (let attempt = 2; attempt < 10; attempt++) {
      await (attempt % 2 === 0 ? listenAgain() : stopListening());
      await session.engine.sendWaiting();
    }
    await listenAgain();

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(session.engine.sentRecords().map(({attempts}) => attempts)).toEqual([
      10,
    ]);
    expect(deferralsOf(runId)).toEqual([
      expect.stringMatching(/^The server could not be asked: .*ECONNREFUSED/),
    ]);
  });

  it('writes a second deferral where the server was not reached and then answered 503', async () => {
    // Arrange
    await linkedAt('results');
    await stopListening();
    const {runId} = await finishRun();
    await listenAgain();
    answerRecord = (_request, response) => {
      proxyAnswers(503, response);
    };

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(deferralsOf(runId)).toEqual([
      expect.stringMatching(/^The server could not be asked: .*ECONNREFUSED/),
      'The server answered 503, and not as a Clubhouse server does.',
    ]);
  });

  it('refuses for good, saying it is too large, a run larger than a record may be, and sends nothing', async () => {
    // Arrange: 500 pieces of evidence of 68,000 characters each are 34,000,000 bytes, over the 33,554,432 of 32 MiB.
    await linkedAt('full');
    session.engine.startRun('work', {goal: 'Do it'});
    for (let piece = 0; piece < 500; piece++) {
      session.engine.addEvidence({
        kind: 'built',
        summary: 'word '.repeat(800),
        data: 'data '.repeat(12_800),
      });
    }

    // Act
    await session.engine.advance();

    // Assert
    const listed = session.engine.sentRecords();
    expect(records()).toEqual([]);
    expect(
      listed.map(({state, attempts}) => ({
        state,
        attempts,
      }))
    ).toEqual([{state: 'refused', attempts: 1}]);
    expect(listed[0]?.answer).toMatch(/too large/i);
  });

  it('writes one deferral for each kind of outcome for a record tried 10 times within an hour while the connection is refused and Clubhouse answers 503 by turns', async () => {
    // Arrange: odd attempts, 5 minutes apart, find nothing listening; even ones find Clubhouse too busy.
    await linkedAt('results');
    answerRecord = clubhouseBusy;
    await stopListening();
    const {runId} = await finishRun();
    for (let attempt = 2; attempt < 10; attempt++) {
      vi.stubEnv(ENV.now, minutesAfterNow((attempt - 1) * 5));
      await (attempt % 2 === 0 ? listenAgain() : stopListening());
      await session.engine.sendWaiting();
    }
    vi.stubEnv(ENV.now, minutesAfterNow(45));
    await listenAgain();

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(session.engine.sentRecords().map(({attempts}) => attempts)).toEqual([
      10,
    ]);
    expect(deferralsOf(runId)).toEqual([
      expect.stringMatching(/^The server could not be asked: .*ECONNREFUSED/),
      BUSY,
    ]);
  });

  it('writes a deferral again for a record that still waits more than an hour after its last one', async () => {
    // Arrange: refused at 11:00, too busy at 11:05, too busy again at 11:10; the next try is at 12:06.
    await linkedAt('results');
    answerRecord = clubhouseBusy;
    await stopListening();
    const {runId} = await finishRun();
    await listenAgain();
    vi.stubEnv(ENV.now, minutesAfterNow(5));
    await session.engine.sendWaiting();
    vi.stubEnv(ENV.now, minutesAfterNow(10));
    await session.engine.sendWaiting();
    vi.stubEnv(ENV.now, minutesAfterNow(66));

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(session.engine.sentRecords().map(({attempts}) => attempts)).toEqual([
      4,
    ]);
    expect(deferralsOf(runId)).toEqual([
      expect.stringMatching(/^The server could not be asked: .*ECONNREFUSED/),
      BUSY,
      BUSY,
    ]);
  });

  it('refuses for good, saying it is too large, a run of 20,001 events, and sends nothing', async () => {
    // Arrange: the record is queued while nobody has agreed yet, so the first try is the send below.
    await session.engine.linkCheckout({server: address, code: CODE});
    session.engine.setForwardLevel('results');
    const run = session.engine.startRun('work', {goal: 'Do it'});
    session.engine.abort(run.id, 'Not needed');
    fillRun(run.id, 20_001);
    recordTrust(root);

    // Act
    await session.engine.sendWaiting();

    // Assert
    const listed = session.engine.sentRecords();
    expect(records()).toEqual([]);
    expect(listed.map(({run: of, state}) => ({run: of, state}))).toEqual([
      {run: run.id, state: 'refused'},
    ]);
    expect(listed[0]?.answer).toMatch(/too large/i);
  });

  it('is asked first for the record tried least often', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = (_request, response) => {
      say(response, 503, {});
    };
    const first = await finishRun();
    await session.engine.sendWaiting();
    const second = session.engine.startRun('work', {goal: 'Second'});
    session.engine.abort(second.id, 'Not needed');
    received = [];

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(records().map(request => runIn(request).id)).toEqual([
      second.id,
      first.runId,
    ]);
  });

  it('gets one copy when two processes send at once', async () => {
    // Arrange
    await linkedAt('results');
    const run = session.engine.startRun('work', {goal: 'Do it'});
    session.engine.abort(run.id, 'Not needed');
    const beside = openProject(root, {actor: 'cli:chris'});

    // Act
    try {
      await Promise.all([
        session.engine.sendWaiting(),
        beside.engine.sendWaiting(),
      ]);
    } finally {
      beside.close();
    }

    // Assert
    expect(records()).toHaveLength(1);
  });
});

describe('whether a person agreed to the files', () => {
  it('is asked of the engine, which holds sending for as long as it names a problem', async () => {
    // Arrange
    const problem = 'The loops changed since a person last agreed to them.';
    await linkedAt('results');
    const run = session.engine.startRun('work', {goal: 'Do it'});
    session.engine.abort(run.id, 'Not needed');
    const store = openStore(session.project.storeFile);
    const engine = new Engine({
      store,
      root: session.project.root,
      loops: session.project.loops,
      actor: 'cli:chris',
      sendRecords: sendWaiting,
      trustProblem: () => problem,
    });

    // Act
    const sending = await engine.sendWaiting().finally(() => {
      store.close();
    });

    // Assert
    expect(records()).toEqual([]);
    expect(sending).toEqual({
      tried: [],
      waiting: 1,
      problems: [
        `1 record waits to be sent to Clubhouse. ${problem} Nothing is sent until a person reads it and runs \`lilcaddie trust\`.`,
      ],
    });
  });
});

describe('a run kept on a record of its own', () => {
  it('is queued to be sent when its bundle is taken into a checkout that is linked', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();

    // Act
    session.engine.importBundle(bundle, {ownRecord: true});

    // Assert
    expect(
      session.engine.sentRecords().map(({run, state}) => ({run, state}))
    ).toEqual([{run: bundle.run.id, state: 'waiting'}]);
  });

  it('is sent, with all its events, by the next send after its bundle is taken in', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});

    // Act
    await session.engine.sendWaiting();

    // Assert
    const sent = records().map(request => {
      const record = ownRecordSchema.parse(JSON.parse(request.body));
      return {...record.run, events: record.events.length};
    });
    expect(sent).toEqual([
      {id: bundle.run.id, status: 'completed', events: bundle.events.length},
    ]);
    expect(
      session.engine.sentRecords().map(({run, state}) => ({run, state}))
    ).toEqual([{run: bundle.run.id, state: 'sent'}]);
  });

  it('is not queued where the checkout taking its bundle in is not linked', async () => {
    // Arrange
    const bundle = await bundleFromOwnRecord();

    // Act
    session.engine.importBundle(bundle, {ownRecord: true});

    // Assert
    expect(session.engine.sentRecords()).toEqual([]);
  });

  it('is queued when the record of its driving is taken in as proof of the work it was driven for', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    const item = session.engine.addWork({goal: 'Do it apart'});
    session.engine.claimWork(item.id, 'the driver', 30);

    // Act
    session.engine.takeDrivenBundle(item.id, bundle, 'Driven.', 'the driver');

    // Assert
    expect(
      session.engine.sentRecords().map(({run, state}) => ({run, state}))
    ).toEqual([{run: bundle.run.id, state: 'waiting'}]);
  });

  it('is not queued again when its bundle is taken in again after its record was sent', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();

    // Act
    session.engine.importBundle(bundle, {ownRecord: true});

    // Assert
    expect(
      session.engine.sentRecords().map(({run, state}) => ({run, state}))
    ).toEqual([{run: bundle.run.id, state: 'sent'}]);
    expect(
      session.engine.queryLedger({kind: 'record.queued'}).events
    ).toHaveLength(1);
    expect(keptBundles()).toEqual([]);
  });

  it('is queued again when a bundle of it that moved on is taken in after its record was sent', async () => {
    // Arrange
    await linkedAt('results');
    const {going, completed} = await bundlesOfOneRun();
    session.engine.importBundle(going, {ownRecord: true});
    await session.engine.sendWaiting();

    // Act
    session.engine.importBundle(completed, {ownRecord: true});

    // Assert
    expect(
      session.engine.sentRecords().map(({run, state}) => ({run, state}))
    ).toEqual([
      {run: completed.run.id, state: 'waiting'},
      {run: completed.run.id, state: 'sent'},
    ]);
  });

  it('is sent when a person asks for it by its run, while its record waits', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = clubhouseBusy;
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();
    answerRecord = accept;
    received = [];

    // Act
    const sending = await session.engine.sendRecord(
      parseId('run', bundle.run.id)
    );

    // Assert
    expect(sending.waiting).toBe(0);
    expect([...new Set(records().map(request => runIn(request).id))]).toEqual([
      bundle.run.id,
    ]);
    expect([
      ...new Set(session.engine.sentRecords().map(({state}) => state)),
    ]).toEqual(['sent']);
  });
});

describe('a run taken in from another checkout', () => {
  it('is not queued when its bundle is taken in, where this checkout is linked', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();

    // Act
    session.engine.importBundle(bundle);

    // Assert
    expect(session.engine.sentRecords()).toEqual([]);
    expect(keptBundles()).toEqual([]);
  });

  it('is not sent by the next send after its bundle is taken in', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle);

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(records()).toEqual([]);
  });

  it('is not queued when a person marks work done on its bundle', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    const item = session.engine.addWork({goal: 'Do it apart'});

    // Act
    const done = session.engine.finishWorkOnBundle(item.id, bundle);

    // Assert
    expect(done.status).toBe('done');
    expect(session.engine.sentRecords()).toEqual([]);
    expect(keptBundles()).toEqual([]);
  });
});

describe('the bundle kept to make the record of a run on a record of its own', () => {
  it('is removed once its record is sent', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    const keptBefore = fs.existsSync(keptBundle(bundle.run.id));

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(keptBefore).toBe(true);
    expect(keptBundles()).toEqual([]);
  });

  it('is kept once its record is refused for good by the server, so that a person can send it again', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = (_request, response) => {
      say(response, 422, {
        code: 'event',
        reason: 'event 3 does not agree',
        event: 3,
      });
    };
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(session.engine.sentRecords().map(({state}) => state)).toEqual([
      'refused',
    ]);
    expect(keptBundles()).toEqual([`${bundle.run.id}.json`]);
  });

  it('is kept while another record of its run waits, after one is refused for good', async () => {
    // Arrange: the first record the server is sent it refuses for good; the next it is too busy to take.
    await linkedAt('results');
    let answered = 0;
    answerRecord = (_request, response) => {
      answered += 1;
      if (answered === 1) {
        say(response, 422, {
          code: 'event',
          reason: 'event 3 does not agree',
          event: 3,
        });
        return;
      }
      say(response, 503, {code: 'busy', reason: BUSY});
    };
    const {going, completed} = await bundlesOfOneRun();
    session.engine.importBundle(going, {ownRecord: true});
    session.engine.importBundle(completed, {ownRecord: true});

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(
      session.engine
        .sentRecords()
        .map(({state}) => state)
        .sort()
    ).toEqual(['refused', 'waiting']);
    // The bundle whose record waits, under the run's id; and the one the server refused for good, kept aside under
    // its digest, as every bundle whose record the server refused for good is kept.
    expect(keptBundles()).toEqual(
      [
        `${completed.run.id}.json`,
        `${going.run.id}.${sha256(canonicalJson(going))}.json`,
      ].sort()
    );
  });

  it('is not left behind where it could not be kept, and nothing is taken in', async () => {
    // Arrange: a file where the folder of kept bundles would be made.
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    writeFixture(root, '.lilcaddie/state/imported', 'not a folder');

    // Act
    const refused = thrownBy(() =>
      session.engine.importBundle(bundle, {ownRecord: true})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(session.engine.sentRecords()).toEqual([]);
    expect(session.engine.queryLedger({kind: 'run.imported'}).events).toEqual(
      []
    );
  });

  it('is not left behind where taking it in fails after it would have been kept', async () => {
    // Arrange: a signed record of driving, taken as proof for work a person already dropped, which it cannot close.
    await linkedAt('results');
    const {bundle, enrolled} = await signedBundleFromOwnRecord();
    try {
      const item = enrolled.engine.addWork({goal: 'Ship it apart'});
      enrolled.engine.dropWork(item.id);

      // Act
      const refused = thrownBy(() =>
        enrolled.engine.takeDrivenBundle(item.id, bundle, 'Driven.')
      );

      // Assert
      expect(isLilCaddieError(refused)).toBe(true);
      expect(enrolled.engine.sentRecords()).toEqual([]);
      expect(
        enrolled.engine.queryLedger({kind: 'run.imported'}).events
      ).toEqual([]);
      expect(keptBundles()).toEqual([]);
    } finally {
      enrolled.close();
    }
  });

  it('is put back where it was, where a bundle of its run taken in after it fails to be taken in', async () => {
    // Arrange: the record of an earlier bundle of the run waits, so taking the later one in moves the earlier aside;
    // the later is a signed record of driving, taken as proof for work a person already dropped, which it cannot close.
    await linkedAt('results');
    const {bundle, going, enrolled} = await signedBundleFromOwnRecord();
    try {
      enrolled.engine.importBundle(going, {ownRecord: true});
      const item = enrolled.engine.addWork({goal: 'Ship it apart'});
      enrolled.engine.dropWork(item.id);

      // Act
      const refused = thrownBy(() =>
        enrolled.engine.takeDrivenBundle(item.id, bundle, 'Driven.')
      );

      // Assert
      expect(isLilCaddieError(refused)).toBe(true);
      expect(keptBundles()).toEqual([`${going.run.id}.json`]);
      expect(fs.readFileSync(keptBundle(going.run.id), 'utf8')).toBe(
        canonicalJson(going)
      );
    } finally {
      enrolled.close();
    }
  });

  it('still makes the record of the earlier bundle of its run, where a later bundle of it failed to be taken in', async () => {
    // Arrange: as above, the earlier bundle moved aside and put back when the later one is not taken in; the person
    // agrees again to the files, the key enrolled in this checkout among them.
    await linkedAt('results');
    const {bundle, going, enrolled} = await signedBundleFromOwnRecord();
    recordTrust(root);
    try {
      enrolled.engine.importBundle(going, {ownRecord: true});
      const item = enrolled.engine.addWork({goal: 'Ship it apart'});
      enrolled.engine.dropWork(item.id);
      thrownBy(() =>
        enrolled.engine.takeDrivenBundle(item.id, bundle, 'Driven.')
      );

      // Act
      await enrolled.engine.sendWaiting();

      // Assert
      expect(postedRuns()).toEqual([`active:${going.events.length}`]);
      expect(
        enrolled.engine.sentRecords().map(({run, state}) => ({run, state}))
      ).toEqual([{run: going.run.id, state: 'sent'}]);
      expect(keptBundles()).toEqual([]);
    } finally {
      enrolled.close();
    }
  });

  it.runIf(aFolderCannotReplaceAFile())(
    'is refused as a store failure, keeping why the bundle was not taken in as the cause, where what was moved aside cannot be put back',
    async () => {
      // Arrange: a folder in the earlier bundle's place, which taking the later one in moves aside and which cannot then
      // be moved back over the file the later one was written to; the later is a signed record of driving, taken as
      // proof for work a person already dropped, which it cannot close.
      await linkedAt('results');
      const {bundle, going, enrolled} = await signedBundleFromOwnRecord();
      try {
        enrolled.engine.importBundle(going, {ownRecord: true});
        fs.rmSync(keptBundle(going.run.id));
        fs.mkdirSync(keptBundle(going.run.id));
        const item = enrolled.engine.addWork({goal: 'Ship it apart'});
        enrolled.engine.dropWork(item.id);

        // Act
        const refused = thrownBy(() =>
          enrolled.engine.takeDrivenBundle(item.id, bundle, 'Driven.')
        );

        // Assert
        const cause = isLilCaddieError(refused) ? refused.cause : undefined;
        expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
        // The import's own refusal: the work it was to close is already dropped.
        expect(isLilCaddieError(cause, 'E_INVALID_INPUT')).toBe(true);
        expect(cause instanceof Error ? cause.message : '').toContain(
          'already dropped'
        );
        expect(isLilCaddieError(refused) ? refused.hint : null).toContain(
          `${going.run.id}.${sha256(canonicalJson(going))}.json`
        );
      } finally {
        enrolled.close();
      }
    }
  );

  it('refuses its record for good, naming no path, where the kept bundle is not there', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    fs.rmSync(keptBundle(bundle.run.id));

    // Act
    await session.engine.sendWaiting();

    // Assert
    const [settled] = session.engine.sentRecords();
    expect(records()).toEqual([]);
    expect(settled?.state).toBe('refused');
    expect(settled?.answer).not.toContain(root);
    expect(settled?.answer).not.toContain(os.tmpdir());
    expect(settled?.answer).not.toContain(`imported${path.sep}`);
  });

  it('refuses its record for good where the kept bundle is larger than a bundle may be', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    fs.truncateSync(keptBundle(bundle.run.id), MAX_BUNDLE_BYTES + 1);

    // Act
    await session.engine.sendWaiting();

    // Assert
    const [settled] = session.engine.sentRecords();
    expect(records()).toEqual([]);
    expect(settled?.state).toBe('refused');
    expect(settled?.answer).toContain(`larger than ${MAX_BUNDLE_BYTES} bytes`);
  });

  it('refuses its record for good where the kept bundle is not a bundle', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    fs.writeFileSync(keptBundle(bundle.run.id), '{not json');

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(records()).toEqual([]);
    expect(session.engine.sentRecords().map(({state}) => state)).toEqual([
      'refused',
    ]);
  });

  it('lists its record as refused for good, with the whole of what a person can do after why no record could be made, where the kept bundle is not a bundle', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    fs.writeFileSync(keptBundle(bundle.run.id), '{not json');
    await session.engine.sendWaiting();

    // Act
    const listed = session.engine.sentRecords();

    // Assert
    const answer = listed[0]?.answer ?? '';
    expect(listed.map(({state}) => state)).toEqual(['refused']);
    expect(answer).toContain(
      `The record could not be made: Run ${bundle.run.id} is not in this checkout’s record, and the bundle kept to make its record from cannot be read: That is not a bundle: it is not JSON`
    );
    expect(answer).toContain(NO_RECORD_HINT);
    expect(answer.indexOf(NO_RECORD_HINT)).toBeGreaterThan(
      answer.indexOf('That is not a bundle: it is not JSON')
    );
  });

  it.each<[string, (file: string) => void]>([
    [
      'larger than a bundle may be',
      file => {
        fs.truncateSync(file, MAX_BUNDLE_BYTES + 1);
      },
    ],
    [
      'not a bundle',
      file => {
        fs.writeFileSync(file, '{not json');
      },
    ],
  ])(
    'is removed once its record is refused for good because no record can be made from it, where it is %s',
    async (_what, spoil) => {
      // Arrange
      await linkedAt('results');
      const bundle = await bundleFromOwnRecord();
      session.engine.importBundle(bundle, {ownRecord: true});
      spoil(keptBundle(bundle.run.id));

      // Act
      await session.engine.sendWaiting();

      // Assert
      expect(session.engine.sentRecords().map(({state}) => state)).toEqual([
        'refused',
      ]);
      expect(keptBundles()).toEqual([]);
    }
  );

  it('leaves its record waiting, and what is in its place, where it cannot be read for a reason other than not being there', async () => {
    // Arrange: a folder in the bundle's place, which reading refuses as a folder (EISDIR), not as missing.
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    fs.rmSync(keptBundle(bundle.run.id));
    fs.mkdirSync(keptBundle(bundle.run.id));

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(records()).toEqual([]);
    expect(session.engine.sentRecords().map(({state}) => state)).toEqual([
      'waiting',
    ]);
    expect(fs.statSync(keptBundle(bundle.run.id)).isDirectory()).toBe(true);
  });

  it('makes its record at the next send once it can be read again', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    const kept = fs.readFileSync(keptBundle(bundle.run.id));
    fs.rmSync(keptBundle(bundle.run.id));
    fs.mkdirSync(keptBundle(bundle.run.id));
    await session.engine.sendWaiting();
    fs.rmdirSync(keptBundle(bundle.run.id));
    fs.writeFileSync(keptBundle(bundle.run.id), kept);

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(records().map(request => runIn(request).id)).toEqual([
      bundle.run.id,
    ]);
    expect(session.engine.sentRecords().map(({state}) => state)).toEqual([
      'sent',
    ]);
  });
});

/** The file this checkout keeps the key in that seals each record it makes. */
const checkoutKey = (): string =>
  path.join(root, '.lilcaddie', 'state', 'checkout.key');

/** Text in the key file that is no key. */
const NOT_A_KEY = 'not a key';

/** What a person is told to do where the key file holds no key. */
const BROKEN_KEY_HINT =
  'Delete it to have a new one made, then enroll the new key in every project that knew the old one: records this checkout seals from then on carry the new key.';

/** What a person is told to do where the key file cannot be read. */
const UNREADABLE_KEY_HINT = 'Check that the file is one this user may read.';

/** What the decoder says of text that is no key, as this machine's Node and OpenSSL word it. It names no file. */
function decoderComplaint(): string {
  const refused = thrownBy(() =>
    createPrivateKey({key: NOT_A_KEY, format: 'pem'})
  );
  return refused instanceof Error ? refused.message : '';
}

/** What reading a folder as a file says, as this machine's Node words it. It names no file. */
function folderComplaint(): string {
  const refused = thrownBy(() => fs.readFileSync(os.tmpdir(), 'utf8'));
  return refused instanceof Error ? refused.message : '';
}

/** What a reason kept for a record writes in place of the checkout's state folder, wherever it is. */
const STATE_FOLDER_WRITTEN = '<state folder>';

/** The answer kept for a record that could not be made: why, then what a person can do, if anything. */
const unmadeAnswer = (why: string, hint?: string): string =>
  `The record could not be made: ${why}${hint === undefined ? '' : ` → ${hint}`}`;

/**
 * Ways the key file is spoiled after the checkout was linked: how, what a person is told to do, words of the cause
 * that the error's own message does not repeat, which name no file, and the whole of why no record could be made, given
 * the key file as the reason writes it.
 */
const SPOILED_KEYS: ReadonlyArray<
  [
    string,
    (file: string) => void,
    string,
    () => string,
    (written: string) => string,
  ]
> = [
  [
    'holds text that is no key',
    file => {
      fs.writeFileSync(file, NOT_A_KEY);
    },
    BROKEN_KEY_HINT,
    decoderComplaint,
    written =>
      `${written} does not hold this checkout's key (an Ed25519 private key). ← ${decoderComplaint()}`,
  ],
  [
    'is a folder',
    file => {
      fs.rmSync(file);
      fs.mkdirSync(file);
    },
    UNREADABLE_KEY_HINT,
    () => 'illegal operation on a directory',
    written =>
      `This checkout's key at ${written} cannot be read. ← ${folderComplaint()}`,
  ],
];

describe("a record that cannot be made because the checkout's key file is spoiled", () => {
  it.each(SPOILED_KEYS)(
    'waits, saying no record could be made and what a person can do, without the path of the checkout or of its state folder, where the key file %s',
    async (_what, spoil, hint, _cause, why) => {
      // Arrange
      await linkedAt('results');
      spoil(checkoutKey());
      const expected = unmadeAnswer(
        why(`${STATE_FOLDER_WRITTEN}${path.sep}checkout.key`),
        hint
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const listed = session.engine.sentRecords();
      const answer = listed[0]?.answer ?? '';
      const deferrals = z.array(z.string()).parse(deferralsOf(runId));
      expect(listed.map(({state}) => state)).toEqual(['waiting']);
      expect(answer).toBe(expected);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.each(SPOILED_KEYS)(
    'keeps the words of the cause, which the message does not repeat, before what a person can do, where the key file %s',
    async (_what, spoil, hint, cause) => {
      // Arrange
      await linkedAt('results');
      spoil(checkoutKey());
      await finishRun();
      const words = cause();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const answer = session.engine.sentRecords()[0]?.answer ?? '';
      expect(words).not.toBe('');
      expect(answer).toContain(words);
      expect(answer).toContain(hint);
      expect(answer.indexOf(words)).toBeLessThan(answer.indexOf(hint));
    }
  );
});

/** Opens this checkout again with its state folder at `folder`, as `LILCADDIE_DB` puts it there. */
function stateFolderAt(folder: string): void {
  fs.mkdirSync(folder, {recursive: true});
  session.close();
  vi.stubEnv(ENV.db, path.join(folder, 'lilcaddie.db'));
  session = openProject(root, {actor: 'cli:chris'});
}

/** What the record of run `runId` was last answered, as listed, and the reasons the ledger keeps for it. */
function answersFor(runId: RunId): {
  listed: Array<{state: string; answer: string | null}>;
  deferrals: unknown[];
} {
  return {
    listed: session.engine
      .sentRecords()
      .map(({state, answer}) => ({state, answer})),
    deferrals: deferralsOf(runId),
  };
}

/**
 * What follows the checkout's folder's name in the name of a folder beside it that is not inside it: one that runs on
 * in a letter, and ones that run on after a mark, a dot or a space.
 */
const SIBLING_ENDINGS: readonly string[] = [
  'state',
  '-state',
  '.state',
  ' state',
];

describe("the reason a record could not be made, where the checkout's state folder is outside it", () => {
  it('names the state folder "<state folder>" and keeps the words of the cause and the whole of what a person can do, in the answer and the ledger alike, where the key file holds text that is no key', async () => {
    // Arrange
    const elsewhere = path.join(home, 'state-elsewhere');
    stateFolderAt(elsewhere);
    await linkedAt('results');
    fs.writeFileSync(path.join(elsewhere, 'checkout.key'), NOT_A_KEY);
    const expected = unmadeAnswer(
      `${STATE_FOLDER_WRITTEN}${path.sep}checkout.key does not hold this checkout's key (an Ed25519 private key). ← ${decoderComplaint()}`,
      BROKEN_KEY_HINT
    );
    const {runId} = await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it.each(SIBLING_ENDINGS)(
    'names the state folder "<state folder>", never as a place inside the checkout, where the state folder is beside the checkout and named as it is, then "%s"',
    async ending => {
      // Arrange
      const beside = `${root}${ending}`;
      onTestFinished(() => {
        fs.rmSync(beside, {recursive: true, force: true});
      });
      stateFolderAt(beside);
      await linkedAt('results');
      fs.writeFileSync(path.join(beside, 'checkout.key'), NOT_A_KEY);
      const expected = unmadeAnswer(
        `${STATE_FOLDER_WRITTEN}${path.sep}checkout.key does not hold this checkout's key (an Ed25519 private key). ← ${decoderComplaint()}`,
        BROKEN_KEY_HINT
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );
});

/** What a person is told to do in the failures below that are lilcaddie's own. */
const AGAIN = 'Run the command again.';

/**
 * Makes every sealing fail with `error`, as whatever a sealing calls on could, until the describe's `afterEach` resets
 * it: a record is sealed both where its run ends and where a test sends what waits, so it is never made in between.
 */
function sealingFailsWith(error: Error): void {
  vi.mocked(sealRecord).mockImplementation(() => {
    throw error;
  });
}

/** The same path written otherwise than the system writes it, each spelling turned on the whole of a path. */
const SPELLINGS: ReadonlyArray<[string, (written: string) => string]> = [
  [
    'with the other slash',
    written =>
      written.replaceAll(/[\\/]/gu, slash => (slash === '/' ? '\\' : '/')),
  ],
  ['in capitals', written => written.toUpperCase()],
  [
    'with every separator doubled',
    written => written.replaceAll(/[\\/]/gu, '$&$&'),
  ],
];

/** The start of the name of a folder that holds characters a pattern reads as its own: brackets, a plus and a dollar. */
const PATTERN_LIKE_NAME = 'lilcaddie-send (a) b+c $d [e]-';

/** The start of the name of a folder that holds a dot and braces, which a pattern also reads as its own. */
const DOTTED_NAME = 'john.smith {x}-';

/** A new folder whose name starts with `name`, removed once the test has finished. */
function newFolderNamed(name: string): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), name));
  onTestFinished(() => {
    fs.rmSync(folder, {recursive: true, force: true});
  });
  return folder;
}

/** A new folder named from `PATTERN_LIKE_NAME`, removed once the test has finished. */
function patternLikeFolder(): string {
  return newFolderNamed(PATTERN_LIKE_NAME);
}

/** Moves this checkout, closed while it moves, into `folder`, and opens it there. */
function checkoutMovedInto(folder: string): void {
  session.close();
  const moved = path.join(folder, 'checkout');
  fs.renameSync(root, moved);
  root = moved;
  session = openProject(root, {actor: 'cli:chris'});
}

/**
 * What follows the checkout's folder's name in the name of a folder beside it that is neither inside it nor its state
 * folder: a mark, then a dot, then a name a state folder could have.
 */
const OTHER_SIBLING_ENDINGS: readonly string[] = ['-old', '.bak', '-state'];

/** Marks that may follow a path where it ends a clause or a sentence, or closes a bracket. */
const PUNCTUATION: readonly string[] = ['.', ',', ':', ';', ')', ']', '!', '?'];

/**
 * A folder's path written in text with marks after it: a run of full stops, a closing bracket and a full stop, a full
 * stop and a closing bracket, a full stop and a closing quote.
 */
const MARK_RUNS: ReadonlyArray<[string, (folder: string) => string]> = [
  ['followed by "..."', folder => `${folder}...`],
  ['in brackets, followed by ")."', folder => `(at ${folder}).`],
  ['in brackets, followed by ".)"', folder => `(at ${folder}.)`],
  ['in quotes, followed by ".\'"', folder => `'${folder}.'`],
];

/**
 * A folder's path written in text alone, with no more of a path after it: between spaces, in quotes, in double quotes,
 * in curly double quotes and in backticks.
 */
const NAMED_ALONE: ReadonlyArray<[string, (folder: string) => string]> = [
  ['between spaces', folder => `nothing is in ${folder} now`],
  ['in quotes', folder => `nothing is in '${folder}'`],
  ['in double quotes', folder => `nothing is in "${folder}"`],
  ['in curly double quotes', folder => `nothing is in “${folder}”`],
  ['in backticks', folder => `nothing is in \`${folder}\``],
];

/** Brackets a path may be written in: the one that opens, and the one that closes. */
const BRACKETS: ReadonlyArray<[string, string]> = [
  ['(', ')'],
  ['[', ']'],
];

/** Text that ends with the path of the checkout, or of its state folder in its default place, without naming either. */
const ENDING_WITH_THE_CHECKOUT: ReadonlyArray<[string, () => string]> = [
  [
    'a path in a folder whose name ends with it',
    () => `${path.sep}srv${root}${path.sep}x`,
  ],
  ['an address on the web', () => `https://example.com${root}/x`],
  [
    'a word that runs into the path of the state folder',
    () =>
      `backup${path.join(root, '.lilcaddie', 'state')}${path.sep}checkout.key`,
  ],
];

/**
 * The state folder at the root of drive `letter`, as `LILCADDIE_DB=<letter>:\lilcaddie.db` puts it there: no test may
 * write there, so the engine is told it is there, and the sealing that would read it fails as a test says.
 */
const stateFolderAtDriveRoot = (letter: string): string => {
  const folder = path.win32.dirname(`${letter}:\\lilcaddie.db`);
  vi.mocked(stateDirectory).mockReturnValue(folder);
  return folder;
};

/**
 * Causes of a key file at a drive's root that cannot be read, whose first word ends in the drive's letter before a
 * colon: the drive's letter, what the cause says, given the key file's path, and what a reason writes of it.
 */
const DRIVE_ROOT_CAUSES: ReadonlyArray<
  [string, (key: string) => string, string]
> = [
  [
    'R',
    () => 'EISDIR: illegal operation on a directory, read',
    'EISDIR: illegal operation on a directory, read',
  ],
  [
    'T',
    key => `ENOENT: no such file or directory, open '${key}'`,
    `ENOENT: no such file or directory, open '${STATE_FOLDER_WRITTEN}${path.sep}checkout.key'`,
  ],
];

/** This checkout as an engine that sends as lilcaddie does, given `checkout` for its folder, as written, and `store`. */
const engineGiven = (checkout: string, store: Store): Engine =>
  new Engine({
    store,
    root: checkout,
    loops: session.project.loops,
    actor: 'cli:chris',
    sendRecords: sendWaiting,
  });

describe('the reason a record could not be made, where what was said of it names the checkout', () => {
  afterEach(() => {
    vi.mocked(sealRecord).mockReset();
    vi.mocked(stateDirectory).mockReset();
    vi.mocked(projectDirectory).mockReset();
  });

  it.each(SPELLINGS)(
    'writes a path inside the checkout relative to it, where what was said writes the path %s',
    async (_how, spelled) => {
      // Arrange
      await linkedAt('results');
      const inside = path.join('loops', 'work.json');
      sealingFailsWith(
        new LilCaddieError(
          `${spelled(path.join(root, inside))} could not be read.`,
          {code: 'E_STORE', hint: AGAIN}
        )
      );
      const expected = unmadeAnswer(
        `${spelled(inside)} could not be read.`,
        AGAIN
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.each(SPELLINGS)(
    'writes a path in a state folder outside the checkout from "<state folder>", where what was said writes the path %s',
    async (_how, spelled) => {
      // Arrange
      const elsewhere = path.join(home, 'state-elsewhere');
      stateFolderAt(elsewhere);
      await linkedAt('results');
      const inside = `${path.sep}checkout.key`;
      sealingFailsWith(
        new LilCaddieError(
          `${spelled(`${elsewhere}${inside}`)} could not be read.`,
          {code: 'E_STORE', hint: AGAIN}
        )
      );
      const expected = unmadeAnswer(
        `${STATE_FOLDER_WRITTEN}${spelled(inside)} could not be read.`,
        AGAIN
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it('writes the checkout itself as ".", where what was said names it alone, in quotes, before a space and at the end', async () => {
    // Arrange
    await linkedAt('results');
    sealingFailsWith(
      new LilCaddieError(
        `The checkout '${root}' could not be sealed: ${root} is not a folder this user may write to, nor is ${root}`,
        {code: 'E_STORE', hint: AGAIN}
      )
    );
    const expected = unmadeAnswer(
      "The checkout '.' could not be sealed: . is not a folder this user may write to, nor is .",
      AGAIN
    );
    const {runId} = await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it('writes a path inside the checkout relative to it, and on one line, in what a person can do, where that names it', async () => {
    // Arrange
    await linkedAt('results');
    sealingFailsWith(
      new LilCaddieError('The record could not be sealed.', {
        code: 'E_STORE',
        hint: `Delete ${path.join(root, 'stray.tmp')},\nthen run the command again.`,
      })
    );
    const expected = unmadeAnswer(
      'The record could not be sealed.',
      'Delete stray.tmp, ↵ then run the command again.'
    );
    const {runId} = await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it("writes a path inside the checkout relative to it, where what was said is not lilcaddie's and says nothing a person can do", async () => {
    // Arrange
    await linkedAt('results');
    sealingFailsWith(
      new Error(
        `EACCES: permission denied, open '${path.join(root, 'stray.tmp')}'`
      )
    );
    const expected = unmadeAnswer(
      "EACCES: permission denied, open 'stray.tmp'"
    );
    const {runId} = await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it.each(OTHER_SIBLING_ENDINGS)(
    'leaves a path in a folder beside the checkout as written, where that folder is not its state folder and is named as the checkout is, then "%s"',
    async ending => {
      // Arrange
      await linkedAt('results');
      const beside = `${root}${ending}${path.sep}x`;
      sealingFailsWith(
        new LilCaddieError(`${beside} could not be read.`, {
          code: 'E_STORE',
          hint: AGAIN,
        })
      );
      const expected = unmadeAnswer(`${beside} could not be read.`, AGAIN);
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.each(SPELLINGS)(
    'writes a path inside the checkout relative to it, where the checkout is in a folder whose name holds brackets, a plus and a dollar, and what was said writes the path %s',
    async (_how, spelled) => {
      // Arrange
      checkoutMovedInto(patternLikeFolder());
      await linkedAt('results');
      const inside = path.join('loops', 'work.json');
      sealingFailsWith(
        new LilCaddieError(
          `${spelled(path.join(root, inside))} could not be read.`,
          {code: 'E_STORE', hint: AGAIN}
        )
      );
      const expected = unmadeAnswer(
        `${spelled(inside)} could not be read.`,
        AGAIN
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.each(SPELLINGS)(
    'writes a path in a state folder outside the checkout from "<state folder>", where the state folder is in a folder whose name holds brackets, a plus and a dollar, and what was said writes the path %s',
    async (_how, spelled) => {
      // Arrange
      const elsewhere = path.join(patternLikeFolder(), 'state');
      stateFolderAt(elsewhere);
      await linkedAt('results');
      const inside = `${path.sep}checkout.key`;
      sealingFailsWith(
        new LilCaddieError(
          `${spelled(`${elsewhere}${inside}`)} could not be read.`,
          {code: 'E_STORE', hint: AGAIN}
        )
      );
      const expected = unmadeAnswer(
        `${STATE_FOLDER_WRITTEN}${spelled(inside)} could not be read.`,
        AGAIN
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.each(PUNCTUATION)(
    'writes the checkout itself as "." and its state folder as "<state folder>", in what was said and in what a person can do, where either is followed by "%s", then a space or the end',
    async mark => {
      // Arrange
      const elsewhere = path.join(home, 'state-elsewhere');
      stateFolderAt(elsewhere);
      await linkedAt('results');
      sealingFailsWith(
        new LilCaddieError(
          `Neither ${root}${mark} nor ${elsewhere}${mark} may be written to, so nothing is in ${root}${mark}`,
          {code: 'E_STORE', hint: `Make room in ${elsewhere}${mark}`}
        )
      );
      const expected = unmadeAnswer(
        `Neither .${mark} nor ${STATE_FOLDER_WRITTEN}${mark} may be written to, so nothing is in .${mark}`,
        `Make room in ${STATE_FOLDER_WRITTEN}${mark}`
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it('writes a path inside the checkout relative to it, where the checkout is given with a separator at its end', async () => {
    // Arrange: the run ends, and its record is first tried, in the checkout as it is opened.
    await linkedAt('results');
    const inside = path.join('loops', 'work.json');
    sealingFailsWith(
      new LilCaddieError(`${path.join(root, inside)} could not be read.`, {
        code: 'E_STORE',
        hint: AGAIN,
      })
    );
    const expected = unmadeAnswer(`${inside} could not be read.`, AGAIN);
    const {runId} = await finishRun();
    const store = openStore(session.project.storeFile);
    const engine = engineGiven(`${root}${path.sep}`, store);

    // Act
    await engine.sendWaiting().finally(() => {
      store.close();
    });

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it('writes a path in a state folder outside the checkout from "<state folder>", where the state folder is given with a separator at its end', async () => {
    // Arrange: the run ends, and its record is first tried, in the checkout as it is opened.
    const elsewhere = path.join(home, 'state-elsewhere');
    stateFolderAt(elsewhere);
    await linkedAt('results');
    const inside = `${path.sep}checkout.key`;
    sealingFailsWith(
      new LilCaddieError(`${elsewhere}${inside} could not be read.`, {
        code: 'E_STORE',
        hint: AGAIN,
      })
    );
    const expected = unmadeAnswer(
      `${STATE_FOLDER_WRITTEN}${inside} could not be read.`,
      AGAIN
    );
    const {runId} = await finishRun();
    // The folder of a store at `<folder><sep><sep>lilcaddie.db` is `<folder><sep>`, as that of one at a drive's root is.
    const store = openStore(
      `${elsewhere}${path.sep}${path.sep}${path.basename(session.project.storeFile)}`
    );
    const engine = engineGiven(root, store);

    // Act
    await engine.sendWaiting().finally(() => {
      store.close();
    });

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it('writes a path inside the checkout relative to it, where the checkout is given with a run of separators at its end', async () => {
    // Arrange: the run ends, and its record is first tried, in the checkout as it is opened.
    await linkedAt('results');
    const inside = path.join('loops', 'work.json');
    sealingFailsWith(
      new LilCaddieError(`${path.join(root, inside)} could not be read.`, {
        code: 'E_STORE',
        hint: AGAIN,
      })
    );
    const expected = unmadeAnswer(`${inside} could not be read.`, AGAIN);
    const {runId} = await finishRun();
    const store = openStore(session.project.storeFile);
    const engine = engineGiven(
      `${root}${path.sep}${path.sep}${path.sep}`,
      store
    );

    // Act
    await engine.sendWaiting().finally(() => {
      store.close();
    });

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it('writes a path in a state folder outside the checkout from "<state folder>", where the state folder is given with a run of separators at its end', async () => {
    // Arrange: the run ends, and its record is first tried, in the checkout as it is opened.
    const elsewhere = path.join(home, 'state-elsewhere');
    stateFolderAt(elsewhere);
    await linkedAt('results');
    const inside = `${path.sep}checkout.key`;
    sealingFailsWith(
      new LilCaddieError(`${elsewhere}${inside} could not be read.`, {
        code: 'E_STORE',
        hint: AGAIN,
      })
    );
    const expected = unmadeAnswer(
      `${STATE_FOLDER_WRITTEN}${inside} could not be read.`,
      AGAIN
    );
    const {runId} = await finishRun();
    // The folder of a store at `<folder><sep><sep><sep>lilcaddie.db` is `<folder><sep><sep>`.
    const store = openStore(
      `${elsewhere}${path.sep}${path.sep}${path.sep}${path.basename(session.project.storeFile)}`
    );
    const engine = engineGiven(root, store);

    // Act
    await engine.sendWaiting().finally(() => {
      store.close();
    });

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it('writes the checkout itself as ".", where what was said names it in quotes, followed only by a separator', async () => {
    // Arrange
    await linkedAt('results');
    sealingFailsWith(
      new LilCaddieError(`Could not open '${root}${path.sep}'`, {
        code: 'E_STORE',
        hint: AGAIN,
      })
    );
    const expected = unmadeAnswer("Could not open '.'", AGAIN);
    const {runId} = await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it.each(NAMED_ALONE)(
    'writes the checkout itself as ".", where the checkout is given with a run of separators at its end and what was said names it alone, %s',
    async (_how, written) => {
      // Arrange: the run ends, and its record is first tried, in the checkout as it is opened.
      await linkedAt('results');
      sealingFailsWith(
        new LilCaddieError(
          `The checkout could not be sealed: ${written(root)}.`,
          {code: 'E_STORE', hint: AGAIN}
        )
      );
      const expected = unmadeAnswer(
        `The checkout could not be sealed: ${written('.')}.`,
        AGAIN
      );
      const {runId} = await finishRun();
      const store = openStore(session.project.storeFile);
      const engine = engineGiven(
        `${root}${path.sep}${path.sep}${path.sep}`,
        store
      );

      // Act
      await engine.sendWaiting().finally(() => {
        store.close();
      });

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.each(NAMED_ALONE)(
    'writes a state folder outside the checkout as "<state folder>", where the state folder is given with a run of separators at its end and what was said names it alone, %s',
    async (_how, written) => {
      // Arrange: the run ends, and its record is first tried, in the checkout as it is opened.
      const elsewhere = path.join(home, 'state-elsewhere');
      stateFolderAt(elsewhere);
      await linkedAt('results');
      sealingFailsWith(
        new LilCaddieError(
          `The checkout could not be sealed: ${written(elsewhere)}.`,
          {code: 'E_STORE', hint: AGAIN}
        )
      );
      const expected = unmadeAnswer(
        `The checkout could not be sealed: ${written(STATE_FOLDER_WRITTEN)}.`,
        AGAIN
      );
      const {runId} = await finishRun();
      // The folder of a store at `<folder><sep><sep><sep>lilcaddie.db` is `<folder><sep><sep>`.
      const store = openStore(
        `${elsewhere}${path.sep}${path.sep}${path.sep}${path.basename(session.project.storeFile)}`
      );
      const engine = engineGiven(root, store);

      // Act
      await engine.sendWaiting().finally(() => {
        store.close();
      });

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it('writes the checkout itself as ".", where what was said names it in quotes, followed only by a run of separators', async () => {
    // Arrange
    await linkedAt('results');
    sealingFailsWith(
      new LilCaddieError(
        `Could not open '${root}${path.sep}${path.sep}${path.sep}'`,
        {code: 'E_STORE', hint: AGAIN}
      )
    );
    const expected = unmadeAnswer("Could not open '.'", AGAIN);
    const {runId} = await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it.each(BRACKETS)(
    'writes a path inside the checkout relative to it, where what was said writes the path straight after "%s"',
    async (opening, closing) => {
      // Arrange
      await linkedAt('results');
      sealingFailsWith(
        new LilCaddieError(
          `Could not read ${opening}${path.join(root, 'stray.tmp')}${closing}.`,
          {code: 'E_STORE', hint: AGAIN}
        )
      );
      const expected = unmadeAnswer(
        `Could not read ${opening}stray.tmp${closing}.`,
        AGAIN
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it('writes a path inside the checkout relative to it, and the checkout itself as ".", where what was said writes them in curly quotes', async () => {
    // Arrange
    await linkedAt('results');
    sealingFailsWith(
      new LilCaddieError(`Could not open “${root}${path.sep}x” nor ‘${root}’`, {
        code: 'E_STORE',
        hint: AGAIN,
      })
    );
    const expected = unmadeAnswer('Could not open “x” nor ‘.’', AGAIN);
    const {runId} = await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it.each(MARK_RUNS)(
    'writes the checkout itself as "." and its state folder as "<state folder>", in what was said and in what a person can do, where either is written %s, then a space or the end',
    async (_how, written) => {
      // Arrange
      const elsewhere = path.join(home, 'state-elsewhere');
      stateFolderAt(elsewhere);
      await linkedAt('results');
      sealingFailsWith(
        new LilCaddieError(
          `Neither ${written(root)} nor ${written(elsewhere)} may be written to, so nothing is in ${written(root)}`,
          {
            code: 'E_STORE',
            hint: `Make room in ${written(elsewhere)} or in ${written(root)}`,
          }
        )
      );
      const expected = unmadeAnswer(
        `Neither ${written('.')} nor ${written(STATE_FOLDER_WRITTEN)} may be written to, so nothing is in ${written('.')}`,
        `Make room in ${written(STATE_FOLDER_WRITTEN)} or in ${written('.')}`
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.each<[string, string, string]>([
    ['a line break', '\n', ' ↵ '],
    ['a tab', '\t', ''],
  ])(
    'writes the checkout itself as ".", where what was said names it followed by a full stop and then %s',
    async (_what, space, spaceWritten) => {
      // Arrange
      await linkedAt('results');
      sealingFailsWith(
        new LilCaddieError(
          `Could not write to ${root}.${space}Nothing was sealed.`,
          {code: 'E_STORE', hint: AGAIN}
        )
      );
      const expected = unmadeAnswer(
        `Could not write to ..${spaceWritten}Nothing was sealed.`,
        AGAIN
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.each(ENDING_WITH_THE_CHECKOUT)(
    'leaves as written a path that only ends with the path of the checkout or of its state folder, where it is %s',
    async (_what, text) => {
      // Arrange
      await linkedAt('results');
      const said = `${text()} could not be read.`;
      sealingFailsWith(
        new LilCaddieError(said, {code: 'E_STORE', hint: AGAIN})
      );
      const expected = unmadeAnswer(said, AGAIN);
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it('writes a path inside the checkout relative to it, where the checkout is in a folder whose name holds a dot and braces', async () => {
    // Arrange
    checkoutMovedInto(newFolderNamed(DOTTED_NAME));
    await linkedAt('results');
    const inside = path.join('loops', 'work.json');
    sealingFailsWith(
      new LilCaddieError(`${path.join(root, inside)} could not be read.`, {
        code: 'E_STORE',
        hint: AGAIN,
      })
    );
    const expected = unmadeAnswer(`${inside} could not be read.`, AGAIN);
    const {runId} = await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it("leaves a path as written in a folder named as the checkout's folder is but for a letter in place of its dot, where that name holds a dot and braces", async () => {
    // Arrange
    const folder = newFolderNamed(DOTTED_NAME);
    checkoutMovedInto(folder);
    await linkedAt('results');
    const beside = path.join(
      path.dirname(folder),
      path.basename(folder).replace('.', 'X'),
      'checkout',
      'x'
    );
    const said = `${beside} could not be read.`;
    sealingFailsWith(new LilCaddieError(said, {code: 'E_STORE', hint: AGAIN}));
    const expected = unmadeAnswer(said, AGAIN);
    const {runId} = await finishRun();

    // Act
    await session.engine.sendWaiting();

    // Assert
    const {listed, deferrals} = answersFor(runId);
    expect(listed).toEqual([{state: 'waiting', answer: expected}]);
    expect(deferrals).toEqual([expected]);
  });

  it.runIf(process.platform === 'win32').each(DRIVE_ROOT_CAUSES)(
    'writes the state folder "<state folder>" and leaves as written a word before a colon, where the state folder is at the root of drive %s and the word ends in its letter',
    async (letter, cause, causeWritten) => {
      // Arrange
      await linkedAt('results');
      const key = path.join(stateFolderAtDriveRoot(letter), 'checkout.key');
      sealingFailsWith(
        new LilCaddieError(`This checkout's key at ${key} cannot be read.`, {
          code: 'E_STORE',
          hint: UNREADABLE_KEY_HINT,
          cause: new Error(cause(key)),
        })
      );
      const expected = unmadeAnswer(
        `This checkout's key at ${STATE_FOLDER_WRITTEN}${path.sep}checkout.key cannot be read. ← ${causeWritten}`,
        UNREADABLE_KEY_HINT
      );
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.runIf(process.platform === 'win32')(
    'leaves as written the letter of a drive before a colon, standing alone, where the state folder is at the root of that drive',
    async () => {
      // Arrange
      await linkedAt('results');
      stateFolderAtDriveRoot('R');
      const said = 'Nothing could be written, as drive R: is full.';
      sealingFailsWith(
        new LilCaddieError(said, {code: 'E_STORE', hint: AGAIN})
      );
      const expected = unmadeAnswer(said, AGAIN);
      const {runId} = await finishRun();

      // Act
      await session.engine.sendWaiting();

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.runIf(process.platform === 'win32')(
    'leaves as written a word before a colon, where the checkout is at the root of drive C and the word ends in its letter',
    async () => {
      // Arrange: the run ends, and its record is first tried, in the checkout as it is opened.
      await linkedAt('results');
      const said = 'git sync: failed (abc: def)';
      sealingFailsWith(
        new LilCaddieError(said, {code: 'E_STORE', hint: AGAIN})
      );
      const expected = unmadeAnswer(said, AGAIN);
      const {runId} = await finishRun();
      // No test may write at a drive's root, so the checkout's own files are read where they are.
      vi.mocked(projectDirectory).mockReturnValue(
        path.join(root, '.lilcaddie')
      );
      const store = openStore(session.project.storeFile);
      const engine = engineGiven('C:\\', store);

      // Act
      await engine.sendWaiting().finally(() => {
        store.close();
      });

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );

  it.runIf(process.platform === 'win32')(
    'writes a path in the state folder from "<state folder>", where the checkout is given as the root of drive C with a separator more at its end and the state folder is a folder at that root',
    async () => {
      // Arrange: the run ends, and its record is first tried, in the checkout as it is opened. No test may write at a
      // drive's root, so the engine is told the state folder is at `C:\a`, and the sealing that would read it fails.
      await linkedAt('results');
      vi.mocked(stateDirectory).mockReturnValue('C:\\a');
      sealingFailsWith(
        new LilCaddieError('C:\\a\\checkout.key could not be read.', {
          code: 'E_STORE',
          hint: AGAIN,
        })
      );
      const expected = unmadeAnswer(
        `${STATE_FOLDER_WRITTEN}\\checkout.key could not be read.`,
        AGAIN
      );
      const {runId} = await finishRun();
      // The checkout's own files are read where they are.
      vi.mocked(projectDirectory).mockReturnValue(
        path.join(root, '.lilcaddie')
      );
      const store = openStore(session.project.storeFile);
      const engine = engineGiven('C:\\\\', store);

      // Act
      await engine.sendWaiting().finally(() => {
        store.close();
      });

      // Assert
      const {listed, deferrals} = answersFor(runId);
      expect(listed).toEqual([{state: 'waiting', answer: expected}]);
      expect(deferrals).toEqual([expected]);
    }
  );
});

describe('a definition folder that became a link to a folder elsewhere after a person agreed', () => {
  it('holds sending, naming the folder', async () => {
    // Arrange: the loops moved outside the repository, and a junction (a link to a folder) left in their place.
    await linkedAt('results');
    const loops = path.join(root, '.lilcaddie', 'loops');
    const elsewhere = path.join(home, 'loops-elsewhere');
    fs.cpSync(loops, elsewhere, {recursive: true});
    fs.rmSync(loops, {recursive: true});
    fs.symlinkSync(elsewhere, loops, 'junction');
    await finishRun();

    // Act
    const sending = await session.engine.sendWaiting();

    // Assert
    expect(records()).toEqual([]);
    expect(sending.problems).toEqual([
      expect.stringContaining('.lilcaddie/loops'),
    ]);
  });
});

describe('a Clubhouse setting that became a symbolic link after a person agreed', () => {
  it.runIf(fileLinksCanBeMade())(
    'holds sending, naming the file, once the file it leads to raises the level',
    async () => {
      // Arrange
      await linkedAt('results');
      const setting = path.join(root, '.lilcaddie', 'clubhouse.json');
      const target = path.join(home, 'clubhouse.json');
      const agreed = settingSchema.parse(
        JSON.parse(fs.readFileSync(setting, 'utf8'))
      );
      fs.writeFileSync(target, `${JSON.stringify(agreed)}\n`);
      fs.rmSync(setting);
      fs.symlinkSync(target, setting, 'file');
      fs.writeFileSync(
        target,
        `${JSON.stringify({...agreed, level: 'full'})}\n`
      );
      await finishRun();

      // Act
      const sending = await session.engine.sendWaiting();

      // Assert
      expect(records()).toEqual([]);
      expect(sending.problems).toEqual([
        expect.stringContaining('clubhouse.json'),
      ]);
    }
  );
});

/** What the stand-in answers a record it refuses for good: one of its events does not agree. */
const refuseForGood: Answer = (_request, response) => {
  say(response, 422, {
    code: 'event',
    reason: 'event 3 does not agree',
    event: 3,
  });
};

/** The run and state of each record this checkout holds, the newest first. */
const rows = (): Array<{run: string; state: string}> =>
  session.engine.sentRecords().map(({run, state}) => ({run, state}));

/** The status and number of events of each record the stand-in received, in the order received. */
const postedRuns = (): string[] =>
  records().map(request => {
    const record = ownRecordSchema.parse(JSON.parse(request.body));
    return `${record.run.status}:${record.events.length}`;
  });

/** How many events the bundle near the limit adds to its run, each with a share of what fills it. */
const PIECES = 2_000;
/** How far under the most a bundle may be the kept bundle near the limit is meant to be. */
const UNDER_THE_LIMIT = 50_000;

/**
 * The bundle of a run done in a checkout of its own whose kept form is just under the most a bundle may be, and whose
 * record at "results" is over it: its events keep all they hold at "results", and each gains there the fingerprint
 * of what it keeps, 2,000 of them more than the 50,000 bytes it is under.
 */
function bundleNearTheLimit(): RunBundle {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-own-'));
  try {
    writeFixture(own, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'built'}]}],
    });
    const opened = openProject(own, {actor: 'cli:chris'});
    try {
      const run = opened.engine.startRun('work', {goal: 'Do it apart'});
      const keptBytes = (): number =>
        Buffer.byteLength(
          canonicalJson(opened.engine.exportBundle(run.id)),
          'utf8'
        );
      const store = openStore(opened.project.storeFile);
      try {
        const append = (source: string, count: number): void => {
          store.write(tx => {
            for (let index = 0; index < count; index += 1) {
              appendEvent(tx, {
                runId: run.id,
                kind: 'evidence.added',
                actor: 'cli:chris',
                payload: {phase: 'do', source},
              });
            }
          });
        };
        const started = keptBytes();
        append('', 1);
        const perEvent = keptBytes() - started;
        const share =
          Math.floor(
            (MAX_BUNDLE_BYTES - UNDER_THE_LIMIT - keptBytes()) / PIECES
          ) - perEvent;
        append('x'.repeat(share), PIECES);
      } finally {
        store.close();
      }
      return opened.engine.exportBundle(run.id);
    } finally {
      opened.close();
    }
  } finally {
    fs.rmSync(own, {recursive: true, force: true});
  }
}

describe('a run kept on a record of its own whose record is too large at the level "results"', () => {
  it('is refused a preview with the hint that it is kept only as the bundle it was taken in from', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = bundleNearTheLimit();
    session.engine.importBundle(bundle, {ownRecord: true});

    // Act
    const refused = thrownBy(() =>
      session.engine.recordPreview(parseId('run', bundle.run.id))
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_TOO_LARGE')).toBe(true);
    expect(isLilCaddieError(refused) ? refused.hint : null).toBe(
      KEPT_AS_BUNDLE
    );
  });

  it('has its record refused for good, saying it is kept only as the bundle it was taken in from, and sends nothing', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = bundleNearTheLimit();
    session.engine.importBundle(bundle, {ownRecord: true});

    // Act
    await session.engine.sendWaiting();

    // Assert
    const [settled] = session.engine.sentRecords();
    expect(records()).toEqual([]);
    expect(rows()).toEqual([{run: bundle.run.id, state: 'refused'}]);
    expect(settled?.answer).toContain(KEPT_AS_BUNDLE);
    expect(settled?.answer).not.toContain('stays in the ledger here');
  });
});

/** What a person asks of a run by its id: to send its record, or to see it. */
const ASKED: ReadonlyArray<
  [string, (engine: Engine, runId: RunId) => Promise<unknown>]
> = [
  ['sending its record', (engine, runId) => engine.sendRecord(runId)],
  [
    'a preview of its record',
    (engine, runId) =>
      Promise.resolve().then(() => engine.recordPreview(runId)),
  ],
];

/**
 * What a person is told to do for a run held only as a bundle whose record cannot be made here: the sandbox keeps only
 * the newest bundles of a repository, in the `bundles` folder of lilcaddie's home, which LILCADDIE_HOME may move.
 */
const NO_RECORD_HINT =
  "Its record cannot be made here. The bundle the sandbox kept when its run ended may still hold the run, among the newest it keeps in the `bundles` folder of lilcaddie's home (`~/.lilcaddie/` unless LILCADDIE_HOME names another), under a name that ends in its id: `lilcaddie bundle verify <file>` checks it.";

describe('a run kept on a record of its own whose record was settled, its bundle no longer kept', () => {
  it.each(ASKED)(
    'refuses %s, where its record was sent, saying so and that it needs no sending again',
    async (_what, ask) => {
      // Arrange
      await linkedAt('results');
      const bundle = await bundleFromOwnRecord();
      session.engine.importBundle(bundle, {ownRecord: true});
      await session.engine.sendWaiting();
      received = [];

      // Act
      const refused = await refusalOf(() =>
        ask(session.engine, parseId('run', bundle.run.id))
      );

      // Assert
      const error = isLilCaddieError(refused) ? refused : null;
      expect(isLilCaddieError(refused, 'E_NOT_FOUND')).toBe(true);
      expect(error?.message).toMatch(/\bsent\b/);
      expect(error?.message).not.toMatch(/\brefused\b/);
      expect(error?.message).toContain('no longer kept');
      expect(error?.message).not.toContain('no such file');
      expect(error?.message).not.toContain('cannot be read');
      expect(error?.hint).toMatch(/\bsent\b/);
      expect(error?.hint).not.toContain('bundle in again');
      expect(records()).toEqual([]);
    }
  );

  it.each(ASKED)(
    'refuses %s, where no record could be made from its bundle, saying so and where the sandbox keeps the bundle that still holds the run',
    async (_what, ask) => {
      // Arrange: the kept bundle is not a bundle, so its record is refused for good at the next send and it is removed.
      await linkedAt('results');
      const bundle = await bundleFromOwnRecord();
      session.engine.importBundle(bundle, {ownRecord: true});
      fs.writeFileSync(keptBundle(bundle.run.id), '{not json');
      await session.engine.sendWaiting();
      received = [];

      // Act
      const refused = await refusalOf(() =>
        ask(session.engine, parseId('run', bundle.run.id))
      );

      // Assert
      const error = isLilCaddieError(refused) ? refused : null;
      expect(isLilCaddieError(refused, 'E_NOT_FOUND')).toBe(true);
      expect(error?.message).toBe(
        `Run ${bundle.run.id} is not in this checkout’s record, and no record could be made from the bundle kept of it, so that bundle is no longer kept.\n→ ${NO_RECORD_HINT}`
      );
      expect(error?.hint).toBe(NO_RECORD_HINT);
      expect(records()).toEqual([]);
    }
  );
});

describe('a run kept on a record of its own whose kept bundle is not a bundle', () => {
  it('is refused a preview, naming the folder where the sandbox keeps the bundle that still holds the run', async () => {
    // Arrange
    await linkedAt('results');
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    fs.writeFileSync(keptBundle(bundle.run.id), '{not json');

    // Act
    const refused = thrownBy(() =>
      session.engine.recordPreview(parseId('run', bundle.run.id))
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_NOT_FOUND')).toBe(true);
    expect(isLilCaddieError(refused) ? refused.hint : null).toBe(
      NO_RECORD_HINT
    );
  });
});

describe('a run kept on a record of its own whose record the server refused for good', () => {
  it('is queued again when a person sends its record, while the server cannot take it yet', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = refuseForGood;
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();
    answerRecord = clubhouseBusy;

    // Act
    await session.engine.sendRecord(parseId('run', bundle.run.id));

    // Assert
    expect(rows()).toEqual([
      {run: bundle.run.id, state: 'waiting'},
      {run: bundle.run.id, state: 'refused'},
    ]);
    expect(keptBundles()).toEqual([`${bundle.run.id}.json`]);
  });

  it('is sent, from the bundle kept, when a person sends its record', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = refuseForGood;
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();
    answerRecord = accept;
    received = [];

    // Act
    const sending = await session.engine.sendRecord(
      parseId('run', bundle.run.id)
    );

    // Assert
    expect(sending.waiting).toBe(0);
    expect(postedRuns()).toEqual([`completed:${bundle.events.length}`]);
    expect(rows()).toEqual([
      {run: bundle.run.id, state: 'sent'},
      {run: bundle.run.id, state: 'refused'},
    ]);
    expect(keptBundles()).toEqual([]);
  });

  it('is sent by the next send after a person sent its record while the server could not take it', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = refuseForGood;
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();
    answerRecord = clubhouseBusy;
    await session.engine.sendRecord(parseId('run', bundle.run.id));
    answerRecord = accept;
    received = [];

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(postedRuns()).toEqual([`completed:${bundle.events.length}`]);
    expect(rows()).toEqual([
      {run: bundle.run.id, state: 'sent'},
      {run: bundle.run.id, state: 'refused'},
    ]);
    expect(keptBundles()).toEqual([]);
  });

  it('is shown in a preview, from the bundle kept', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = refuseForGood;
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();
    received = [];

    // Act
    const shown = session.engine.recordPreview(parseId('run', bundle.run.id));

    // Assert
    const record = ownRecordSchema.parse(JSON.parse(shown));
    expect({...record.run, events: record.events.length}).toEqual({
      id: bundle.run.id,
      status: 'completed',
      events: bundle.events.length,
    });
    expect(records()).toEqual([]);
  });

  it('is queued again when its bundle is taken in again after its record was refused for good', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = refuseForGood;
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();

    // Act
    session.engine.importBundle(bundle, {ownRecord: true});

    // Assert
    expect(rows()).toEqual([
      {run: bundle.run.id, state: 'waiting'},
      {run: bundle.run.id, state: 'refused'},
    ]);
    expect(keptBundles()).toHaveLength(1);
  });

  it('is sent by the next send once its bundle is taken in again after its record was refused for good', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = refuseForGood;
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();
    session.engine.importBundle(bundle, {ownRecord: true});
    answerRecord = accept;
    received = [];

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(records().map(request => runIn(request).id)).toEqual([
      bundle.run.id,
    ]);
    expect(rows()).toEqual([
      {run: bundle.run.id, state: 'sent'},
      {run: bundle.run.id, state: 'refused'},
    ]);
    expect(keptBundles()).toEqual([]);
  });
});

describe('a run kept on a record of its own whose record waits', () => {
  it('is not queued again when the same bundle is taken in again', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = clubhouseBusy;
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();

    // Act
    session.engine.importBundle(bundle, {ownRecord: true});

    // Assert
    expect(rows()).toEqual([{run: bundle.run.id, state: 'waiting'}]);
    expect(
      session.engine.queryLedger({kind: 'record.queued'}).events
    ).toHaveLength(1);
  });

  it('is sent once by the next send after the same bundle was taken in again', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = clubhouseBusy;
    const bundle = await bundleFromOwnRecord();
    session.engine.importBundle(bundle, {ownRecord: true});
    await session.engine.sendWaiting();
    session.engine.importBundle(bundle, {ownRecord: true});
    answerRecord = accept;
    received = [];

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(records().map(request => runIn(request).id)).toEqual([
      bundle.run.id,
    ]);
    expect(rows()).toEqual([{run: bundle.run.id, state: 'sent'}]);
  });

  it('is sent as the bundle it was queued with, where a bundle of it that moved on is taken in after', async () => {
    // Arrange
    await linkedAt('results');
    answerRecord = clubhouseBusy;
    const {going, completed} = await bundlesOfOneRun();
    session.engine.importBundle(going, {ownRecord: true});
    await session.engine.sendWaiting();
    session.engine.importBundle(completed, {ownRecord: true});
    answerRecord = accept;
    received = [];

    // Act
    await session.engine.sendWaiting();

    // Assert: in the order they were queued, the older first, as the server holds a run's records one after another.
    expect(postedRuns()).toEqual([
      `active:${going.events.length}`,
      `completed:${completed.events.length}`,
    ]);
    expect(rows()).toEqual([
      {run: completed.run.id, state: 'sent'},
      {run: completed.run.id, state: 'sent'},
    ]);
    expect(keptBundles()).toEqual([]);
  });
});

/** A record as Clubhouse tells one record of a run from another: its run, and the number and hash of each event. */
const heldRecordSchema = z.object({
  run: z.object({id: z.string()}),
  events: z.array(z.object({seq: z.number(), hash: z.string()})),
});

/** What Clubhouse answers, with 409, a record that does not continue the one it holds of the same run. */
const DOES_NOT_CONTINUE =
  'This does not continue the record held of the same run, which stays as it is.';

/** What Clubhouse answers, with 403, a record from a checkout it does not hold linked. */
const NOT_LINKED =
  'This is not signed by a checkout linked to this server. Ask an administrator for a link code, and link it again.';

/**
 * The records a stand-in that holds a run's records in order took, by run id, oldest first, each as the number and
 * hash of each of its events. The last of a run is the one it holds.
 */
type TakenRecords = Map<string, ReadonlyArray<readonly string[]>>;

/**
 * A stand-in that holds a run's records one after another, as Clubhouse does (`RecordStore.keep`): it takes a record
 * that continues the one it holds of the run, beginning with the same events, or one it took before, and refuses any
 * other for good with 409. It is too busy to take a record `busy` says it is busy for.
 */
function holdingInOrder(
  taken: TakenRecords,
  busy: (request: Received) => boolean = () => false
): Answer {
  return (request, response) => {
    if (busy(request)) {
      say(response, 503, {code: 'busy', reason: BUSY});
      return;
    }
    const {run, events} = heldRecordSchema.parse(JSON.parse(request.body));
    const record = events.map(({seq, hash}) => `${seq}:${hash}`);
    const before = taken.get(run.id) ?? [];
    const held = before.at(-1) ?? [];
    const continues =
      held.length <= record.length &&
      held.every((event, index) => record[index] === event);
    const takenBefore = before.some(
      earlier => earlier.join(' ') === record.join(' ')
    );
    if (!continues && !takenBefore) {
      say(response, 409, {reason: DOES_NOT_CONTINUE});
      return;
    }
    if (continues) taken.set(run.id, [...before, record]);
    say(response, 200, {mark: 'signed'});
  };
}

/** Whether a record is of a run that is still going. */
const ofAGoingRun = (request: Received): boolean =>
  runIn(request).status === 'active';

/** Answers every record that the checkout is not linked, which is a refusal for good. */
const notLinked: Answer = (_request, response) => {
  say(response, 403, {reason: NOT_LINKED});
};

/** The two bundles of one run done in a checkout of its own, and the records a stand-in that holds them in order took. */
interface TwoBundlesOfOneRun {
  readonly going: RunBundle;
  readonly completed: RunBundle;
  readonly taken: TakenRecords;
}

/**
 * Two bundles of one run done in a checkout of its own taken in, each record waiting, the older ahead of the newer:
 * the older was tried at a send before the newer was taken in, and again at a send after, and the server, which
 * holds a run's records in order, was busy for it each time. The server takes records from now on.
 */
async function olderRecordWaitingAheadOfNewer(): Promise<TwoBundlesOfOneRun> {
  await linkedAt('results');
  const taken: TakenRecords = new Map();
  answerRecord = holdingInOrder(taken, () => true);
  const {going, completed} = await bundlesOfOneRun();
  session.engine.importBundle(going, {ownRecord: true});
  await session.engine.sendWaiting();
  session.engine.importBundle(completed, {ownRecord: true});
  answerRecord = holdingInOrder(taken, ofAGoingRun);
  await session.engine.sendWaiting();
  answerRecord = holdingInOrder(taken);
  received = [];
  return {going, completed, taken};
}

describe('a run kept on a record of its own whose older record waits ahead of its newer one', () => {
  it('does not have its newer record sent in the send in which its older one waits again', async () => {
    // Arrange: the older record tried once and waiting, then the newer bundle taken in.
    await linkedAt('results');
    const taken: TakenRecords = new Map();
    answerRecord = holdingInOrder(taken, () => true);
    const {going, completed} = await bundlesOfOneRun();
    session.engine.importBundle(going, {ownRecord: true});
    await session.engine.sendWaiting();
    session.engine.importBundle(completed, {ownRecord: true});
    answerRecord = holdingInOrder(taken, ofAGoingRun);
    received = [];

    // Act
    const sending = await session.engine.sendWaiting();

    // Assert
    expect(postedRuns()).toEqual([`active:${going.events.length}`]);
    expect(sending.waiting).toBe(2);
    expect(rows()).toEqual([
      {run: completed.run.id, state: 'waiting'},
      {run: completed.run.id, state: 'waiting'},
    ]);
    expect(keptBundles()).toEqual(
      [
        `${completed.run.id}.json`,
        `${going.run.id}.${sha256(canonicalJson(going))}.json`,
      ].sort()
    );
  });

  it('does not have its newer record sent by a later send while its older one still waits', async () => {
    // Arrange
    const {going, completed, taken} = await olderRecordWaitingAheadOfNewer();
    answerRecord = holdingInOrder(taken, ofAGoingRun);

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(postedRuns()).toEqual([`active:${going.events.length}`]);
    expect(rows()).toEqual([
      {run: completed.run.id, state: 'waiting'},
      {run: completed.run.id, state: 'waiting'},
    ]);
  });

  it('has its older record sent and then its newer one by the next send once the server takes them, neither refused, and keeps no bundle', async () => {
    // Arrange
    const {going, completed} = await olderRecordWaitingAheadOfNewer();

    // Act
    const sending = await session.engine.sendWaiting();

    // Assert
    expect(postedRuns()).toEqual([
      `active:${going.events.length}`,
      `completed:${completed.events.length}`,
    ]);
    expect(sending.problems).toEqual([]);
    expect(rows()).toEqual([
      {run: completed.run.id, state: 'sent'},
      {run: completed.run.id, state: 'sent'},
    ]);
    expect(keptBundles()).toEqual([]);
  });

  it('is sent, its older record first and then its newer one, when a person asks for it by its run', async () => {
    // Arrange
    const {going, completed} = await olderRecordWaitingAheadOfNewer();

    // Act
    const sending = await session.engine.sendRecord(
      parseId('run', going.run.id)
    );

    // Assert
    expect(sending.waiting).toBe(0);
    expect(postedRuns()).toEqual([
      `active:${going.events.length}`,
      `completed:${completed.events.length}`,
    ]);
    expect(rows()).toEqual([
      {run: completed.run.id, state: 'sent'},
      {run: completed.run.id, state: 'sent'},
    ]);
    expect(keptBundles()).toEqual([]);
  });

  it('is shown in a preview as the bundle taken in last, whose record waits behind the older one', async () => {
    // Arrange
    const {completed} = await olderRecordWaitingAheadOfNewer();

    // Act
    const shown = session.engine.recordPreview(
      parseId('run', completed.run.id)
    );

    // Assert
    const record = ownRecordSchema.parse(JSON.parse(shown));
    expect(`${record.run.status}:${record.events.length}`).toBe(
      `completed:${completed.events.length}`
    );
    expect(records()).toEqual([]);
  });
});

describe('a run kept on a record of its own both of whose records the server refused for good', () => {
  it('is sent from the bundle taken in last when a person sends its record, and the older bundle kept aside is removed', async () => {
    // Arrange: both records refused for good, the older first; both bundles kept, the older aside under its digest.
    await linkedAt('results');
    answerRecord = notLinked;
    const {going, completed} = await bundlesOfOneRun();
    session.engine.importBundle(going, {ownRecord: true});
    session.engine.importBundle(completed, {ownRecord: true});
    await session.engine.sendWaiting();
    const keptBefore = keptBundles();
    answerRecord = holdingInOrder(new Map());
    received = [];

    // Act
    const sending = await session.engine.sendRecord(
      parseId('run', completed.run.id)
    );

    // Assert
    expect(keptBefore).toEqual(
      [
        `${completed.run.id}.json`,
        `${going.run.id}.${sha256(canonicalJson(going))}.json`,
      ].sort()
    );
    expect(sending.waiting).toBe(0);
    expect(postedRuns()).toEqual([`completed:${completed.events.length}`]);
    expect(rows()).toEqual([
      {run: completed.run.id, state: 'sent'},
      {run: completed.run.id, state: 'refused'},
      {run: completed.run.id, state: 'refused'},
    ]);
    expect(keptBundles()).toEqual([]);
  });
});

describe('sending the record of a run by its id', () => {
  it('is refused, with a hint, for a run this checkout neither holds nor keeps a bundle of', async () => {
    // Arrange
    await linkedAt('results');
    const elsewhere = await bundleFromOwnRecord();

    // Act
    const refused = await refusalOf(() =>
      session.engine.sendRecord(parseId('run', elsewhere.run.id))
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_NOT_FOUND')).toBe(true);
    expect((isLilCaddieError(refused) ? refused.hint : null) ?? '').toMatch(
      /\S/
    );
    expect(records()).toEqual([]);
  });
});
