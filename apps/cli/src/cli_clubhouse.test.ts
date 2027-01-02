import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  appendEvent,
  openProject,
  openStore,
  recordDeliveries,
  recordTrust,
} from '@lilcaddie/core';
import {parseId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

/** No server listens here, so a record stays where it is. */
const NOWHERE = 'http://127.0.0.1:9';
const CODE = 'A'.repeat(22);
let root: string;
let home: string;
const setting = (): string => path.join(root, '.lilcaddie', 'clubhouse.json');

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-clubhouse-'));
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [{id: 'do', gates: [{type: 'evidence', kind: 'built'}]}],
  });
});

afterEach(async () => {
  await closeStandIn();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

function startedRun(): string {
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    return session.engine.startRun('work', {goal: 'A private goal'}).id;
  } finally {
    session.close();
  }
}

describe('lilcaddie clubhouse level', () => {
  it('keeps the level, and says to run trust next', async () => {
    // Arrange: a repository with no level.

    // Act
    const result = await runIn(root, ['clubhouse', 'level', 'results']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('lilcaddie trust');
    expect(JSON.parse(fs.readFileSync(setting(), 'utf8'))).toEqual({
      level: 'results',
    });
  });

  it('names the three levels for a word that is none of them', async () => {
    // Arrange: a repository with no level.

    // Act
    const result = await runIn(root, ['clubhouse', 'level', 'everything']);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/off.*results.*full/s);
    expect(fs.existsSync(setting())).toBe(false);
  });

  it('is refused where no person is at the terminal', async () => {
    // Arrange: a repository with no level.

    // Act
    const result = await runIn(
      root,
      ['clubhouse', 'level', 'full'],
      undefined,
      undefined,
      undefined,
      true
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('person');
    expect(fs.existsSync(setting())).toBe(false);
  });
});

describe('lilcaddie clubhouse link', () => {
  it('says a person must do it where none is at the terminal', async () => {
    // Arrange: a repository that is not linked.

    // Act
    const result = await runIn(
      root,
      ['clubhouse', 'link', NOWHERE, CODE],
      undefined,
      undefined,
      undefined,
      true
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('person');
    expect(fs.existsSync(setting())).toBe(false);
  });
});

describe('lilcaddie clubhouse preview', () => {
  it('prints the content that would leave at the level chosen', async () => {
    // Arrange
    const run = startedRun();
    await runIn(root, ['clubhouse', 'level', 'results']);

    // Act
    const result = await runIn(root, ['clubhouse', 'preview', run]);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(JSON.parse(result.out)).toMatchObject({
      format: 'lilcaddie.record/1',
      level: 'results',
      run: {id: run},
    });
    expect(result.out).not.toContain('A private goal');
  });
});

/** Links the checkout to a server that then goes away, and aborts one run. Gives the server's address and the run. */
async function waitingRecord(): Promise<{server: string; run: string}> {
  const clubhouse = http.createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      response.writeHead(200, {'content-type': 'application/json'});
      response.end('{"checkout":"c1","repository":"shop"}');
    });
  });
  await new Promise<void>(resolve => {
    clubhouse.listen(0, '127.0.0.1', resolve);
  });
  const bound = clubhouse.address();
  const server = `http://127.0.0.1:${typeof bound === 'object' && bound !== null ? bound.port : 0}`;
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    await session.engine.linkCheckout({server, code: CODE});
    session.engine.setForwardLevel('results');
    const run = session.engine.startRun('work', {goal: 'Do it'});
    session.engine.abort(run.id, 'Not needed');
    return {server, run: run.id};
  } finally {
    session.close();
    clubhouse.closeAllConnections();
    await new Promise<void>(resolve => {
      clubhouse.close(() => {
        resolve();
      });
    });
  }
}

describe('records that wait', () => {
  it('are counted on the status', async () => {
    // Arrange
    await waitingRecord();

    // Act
    const result = await runIn(root, ['status']);

    // Assert
    expect(result.out).toContain('1 record waits to be sent to Clubhouse');
  });

  it('say on the status that the repository names another server', async () => {
    // Arrange
    const {server} = await waitingRecord();
    writeFixture(root, '.lilcaddie/clubhouse.json', {
      server: 'https://c.example',
      level: 'results',
    });

    // Act
    const result = await runIn(root, ['status']);

    // Assert
    expect(result.out).toContain(server);
    expect(result.out).toContain('https://c.example');
  });

  it('are listed by "clubhouse sent" with their run, level and attempts', async () => {
    // Arrange
    const {run} = await waitingRecord();

    // Act
    const result = await runIn(root, ['clubhouse', 'sent']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(run);
    expect(result.out).toContain('results');
    expect(result.out).toContain('waiting');
    expect(result.out).toContain('0 attempts');
  });
});

/** How many records `clubhouse sent` lists at the most, whatever --limit asks for. */
const MOST_LISTED = 500;

/** Queues `count` records of one run that waits, as many runs ending while the checkout is linked would. Gives the run. */
function queuedRecords(count: number): string {
  const run = startedRun();
  const session = openProject(root, {actor: 'cli:chris'});
  const store = openStore(session.project.storeFile);
  try {
    store.write(tx => {
      for (let index = 0; index < count; index += 1) {
        const event = appendEvent(tx, {
          kind: 'record.queued',
          actor: 'cli:chris',
          payload: {run, level: 'results'},
        });
        tx.insert(recordDeliveries)
          .values({
            runId: parseId('run', run),
            level: 'results',
            eventSeq: event.seq,
            queuedAt: event.createdAt,
          })
          .run();
      }
    });
  } finally {
    store.close();
    session.close();
  }
  return run;
}

/** The lines of `clubhouse sent` that list a record of `run`. */
const listedOf = (out: string, run: string): string[] =>
  out.split('\n').filter(line => line.startsWith(`${run}  `));

describe('lilcaddie clubhouse sent', () => {
  it('lists the last 50 records, and says there may be older ones, where more are kept and no --limit is given', async () => {
    // Arrange
    const run = queuedRecords(700);

    // Act
    const result = await runIn(root, ['clubhouse', 'sent']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(listedOf(result.out, run)).toHaveLength(50);
    expect(result.out).toContain(
      'There may be older ones: --limit <n> lists more.'
    );
  });

  it(`lists ${MOST_LISTED} records, and says there may be older ones, where --limit asks for 600 and 700 are kept`, async () => {
    // Arrange
    const run = queuedRecords(700);

    // Act
    const result = await runIn(root, ['clubhouse', 'sent', '--limit', '600']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(listedOf(result.out, run)).toHaveLength(MOST_LISTED);
    expect(result.out).toContain(
      `There may be older ones: no more than ${MOST_LISTED} are listed.`
    );
  });

  it('lists every record, and does not say there may be older ones, where fewer are kept than it lists', async () => {
    // Arrange
    const run = queuedRecords(3);

    // Act
    const result = await runIn(root, ['clubhouse', 'sent']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(listedOf(result.out, run)).toHaveLength(3);
    expect(result.out).not.toContain('There may be older ones');
  });

  it(`says in its usage that it lists no more than ${MOST_LISTED}, whatever --limit asks for`, async () => {
    // Arrange: a repository with nothing sent.

    // Act
    const result = await runIn(root, ['help', 'clubhouse', 'sent']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(new RegExp(`\\b${MOST_LISTED}\\b`));
  });
});

/** A stand-in for the organisation's server: it links any code and answers each record with `recordStatus`. */
let standIn: http.Server | null = null;
/** The bodies of the records the stand-in received. */
let received: string[] = [];
let recordStatus = 200;
/** What the stand-in answers to a set of documents. */
let documentsAnswer = {status: 200, body: '{"documents":0}'};

async function standInServer(): Promise<string> {
  received = [];
  recordStatus = 200;
  standIn = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      if (request.url === '/api/documents') {
        response.writeHead(documentsAnswer.status, {
          'content-type': 'application/json',
        });
        response.end(documentsAnswer.body);
        return;
      }
      response.writeHead(request.url === '/api/records' ? recordStatus : 200, {
        'content-type': 'application/json',
      });
      if (request.url === '/api/records') {
        received.push(Buffer.concat(chunks).toString('utf8'));
        response.end(recordStatus === 200 ? '{"mark":"signed"}' : '{}');
        return;
      }
      response.end('{"checkout":"c1","repository":"shop"}');
    });
  });
  const server = standIn;
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const bound = server.address();
  return `http://127.0.0.1:${typeof bound === 'object' && bound !== null ? bound.port : 0}`;
}

async function closeStandIn(): Promise<void> {
  const server = standIn;
  standIn = null;
  if (server === null) return;
  server.closeAllConnections();
  await new Promise<void>(resolve => {
    server.close(() => {
      resolve();
    });
  });
}

/** Links the checkout to the stand-in at the level "results". A person agrees to the files where `agreed`. */
async function linkedToStandIn(agreed: boolean): Promise<void> {
  const server = await standInServer();
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    await session.engine.linkCheckout({server, code: CODE});
    session.engine.setForwardLevel('results');
  } finally {
    session.close();
  }
  if (agreed) recordTrust(root);
}

/** The run and its state in each record the stand-in received. */
function sentRuns(): Array<{id: unknown; status: unknown}> {
  return received.map(body => {
    const parsed: unknown = JSON.parse(body);
    const run =
      typeof parsed === 'object' && parsed !== null && 'run' in parsed
        ? parsed.run
        : null;
    return typeof run === 'object' &&
      run !== null &&
      'id' in run &&
      'status' in run
      ? {id: run.id, status: run.status}
      : {id: null, status: null};
  });
}

/** Starts a run and aborts it through the engine, as an agent's session could end one. */
function abortedRun(): string {
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    const run = session.engine.startRun('work', {goal: 'Do it'});
    session.engine.abort(run.id, 'Not needed');
    return run.id;
  } finally {
    session.close();
  }
}

function recordStates(): string[] {
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    return session.engine.sentRecords().map(record => record.state);
  } finally {
    session.close();
  }
}

describe('lilcaddie clubhouse documents', () => {
  it.each([
    ['on', true],
    ['off', false],
  ] as const)(
    'keeps that documents are %s, and says to run trust next',
    async (word, documents) => {
      // Arrange
      await runIn(root, ['clubhouse', 'level', 'results']);

      // Act
      const result = await runIn(root, ['clubhouse', 'documents', word]);

      // Assert
      expect(result.code).toBe(EXIT_OK);
      expect(result.out).toContain(`Documents are now ${word}`);
      expect(result.out).toContain('lilcaddie trust');
      expect(result.out).not.toContain('until a level is chosen');
      expect(JSON.parse(fs.readFileSync(setting(), 'utf8'))).toEqual({
        level: 'results',
        documents,
      });
    }
  );

  it('says that nothing is sent until a level is chosen, where they are switched on at the level off', async () => {
    // Arrange: a repository with no level.

    // Act
    const result = await runIn(root, ['clubhouse', 'documents', 'on']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('Nothing is sent until a level is chosen');
  });

  it('names the two words for a word that is neither', async () => {
    // Arrange: a repository where nobody chose.

    // Act
    const result = await runIn(root, ['clubhouse', 'documents', 'yes']);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/"on".*"off"/s);
    expect(fs.existsSync(setting())).toBe(false);
  });

  it('refuses a word where no person is at the terminal', async () => {
    // Arrange: a repository where nobody chose.

    // Act
    const result = await runIn(
      root,
      ['clubhouse', 'documents', 'on'],
      undefined,
      undefined,
      undefined,
      true
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('person');
    expect(fs.existsSync(setting())).toBe(false);
  });

  it.each([
    [null, 'Documents are off'],
    ['on', 'Documents are on'],
    ['off', 'Documents are off'],
  ])(
    'says whether they are on, with no word and no person at the terminal, after the choice %s',
    async (chosen, said) => {
      // Arrange
      if (chosen !== null) {
        await runIn(root, ['clubhouse', 'documents', chosen]);
      }
      const held = (): string | null =>
        fs.existsSync(setting()) ? fs.readFileSync(setting(), 'utf8') : null;
      const before = held();

      // Act
      const result = await runIn(
        root,
        ['clubhouse', 'documents'],
        undefined,
        undefined,
        undefined,
        true
      );

      // Assert
      expect(result.code).toBe(EXIT_OK);
      expect(result.out).toContain(said);
      expect(held()).toBe(before);
    }
  );
});

/** Has the run render nothing and hold two documents in its own folder, one of them not text. */
function runWithDocuments(): string {
  writeFixture(root, '.lilcaddie/loops/documented.json', {
    name: 'documented',
    phases: [
      {
        id: 'do',
        outputs: {slug: {type: 'string'}},
        gates: [{type: 'custom', name: 'doc', options: {area: 'features'}}],
      },
    ],
  });
  writeFixture(
    root,
    '.lilcaddie/gates/doc.mjs',
    "export default () => ({pass: true, message: 'ok'});\n"
  );
  writeFixture(root, 'docs/features/export/odd.md', 'a\u0000b');
  writeFixture(root, 'docs/features/export/spec.md', 'a'.repeat(2_000));
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    const run = session.engine.startRun('documented', {goal: 'Do it'});
    session.engine.setOutput('slug', 'export');
    return run.id;
  } finally {
    session.close();
  }
}

describe('lilcaddie clubhouse preview --documents', () => {
  it('lists each document with its size and each left out with why, sending nothing', async () => {
    // Arrange
    await linkedToStandIn(false);
    const run = runWithDocuments();
    recordTrust(root);

    // Act
    const result = await runIn(root, [
      'clubhouse',
      'preview',
      run,
      '--documents',
    ]);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/docs\/features\/export\/spec\.md {2}2\.00 kB/);
    expect(result.out).toMatch(
      /docs\/features\/export\/odd\.md {2}left out: .*not text/
    );
    expect(received).toEqual([]);
  });

  it('says that a run has no document', async () => {
    // Arrange
    const run = startedRun();

    // Act
    const result = await runIn(root, [
      'clubhouse',
      'preview',
      run,
      '--documents',
    ]);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('This run has no documents.');
  });
});

describe('lilcaddie clubhouse sent, of the documents of a run', () => {
  /** Sends one run with its documents to a server that answers the set so, and gives the lines that list it. */
  async function listedAfter(
    status: number,
    answer: object
  ): Promise<string[]> {
    await linkedToStandIn(false);
    documentsAnswer = {status, body: JSON.stringify(answer)};
    await runIn(root, ['clubhouse', 'documents', 'on']);
    const run = runWithDocuments();
    recordTrust(root);
    await runIn(root, ['clubhouse', 'send', run]);
    const result = await runIn(root, ['clubhouse', 'sent']);
    return result.out.split('\n');
  }

  it('says how many the server holds with the sending', async () => {
    // Arrange
    const answer = {documents: 1};

    // Act
    const [line] = await listedAfter(200, answer);

    // Assert
    expect(line).toMatch(/ {2}1 document$/);
  });

  it('says that they were refused, with the server’s answer', async () => {
    // Arrange
    const answer = {code: 'over-quota', reason: 'The store is full.'};

    // Act
    const lines = await listedAfter(403, answer);

    // Assert
    expect(lines[0]).toMatch(/ {2}sent {2}.* {2}documents refused$/);
    expect(lines).toContain('    documents: “The store is full.”');
  });
});

describe('a run a person ends on the command line', () => {
  it('is sent when the person aborts it', async () => {
    // Arrange
    await linkedToStandIn(true);
    const run = startedRun();

    // Act
    const result = await runIn(root, ['abort']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(sentRuns()).toEqual([{id: run, status: 'aborted'}]);
  });

  it('is sent when start --force ends it to start another, which is sent too', async () => {
    // Arrange
    await linkedToStandIn(true);
    const run = startedRun();

    // Act
    const result = await runIn(root, ['start', 'work', '--force']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(sentRuns().map(({status}) => status)).toEqual(['aborted', 'active']);
    expect(sentRuns()[0]?.id).toBe(run);
  });
});

/** A run that waits for a person, started and advanced through the engine, with what was sent of it forgotten by the test. */
async function waitingRun(): Promise<string> {
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    const run = session.engine.startRun('ship');
    const {outcome} = await session.engine.advance();
    expect(outcome).toBe('escalated');
    received = [];
    return run.id;
  } finally {
    session.close();
  }
}

describe('a run that goes on, on the command line', () => {
  beforeEach(() => {
    writeFixture(root, '.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
  });

  it('is sent when it is started', async () => {
    // Arrange
    await linkedToStandIn(true);

    // Act
    const result = await runIn(root, ['start', 'work', '--goal', 'Do it']);

    // Assert
    expect([result.code, result.err]).toEqual([EXIT_OK, '']);
    expect(sentRuns().map(({status}) => status)).toEqual(['active']);
  });

  it('is sent when it is paused', async () => {
    // Arrange
    await linkedToStandIn(true);
    const run = startedRun();

    // Act
    const result = await runIn(root, ['pause']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(sentRuns()).toEqual([{id: run, status: 'paused'}]);
  });

  it('is sent when a person resumes it', async () => {
    // Arrange
    await linkedToStandIn(true);
    const run = startedRun();
    await runIn(root, ['pause']);
    received = [];

    // Act
    const result = await runIn(root, ['resume']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(sentRuns()).toEqual([{id: run, status: 'active'}]);
  });

  it('is sent when a person approves it', async () => {
    // Arrange
    await linkedToStandIn(true);
    const run = await waitingRun();

    // Act
    const result = await runIn(root, ['approve', run]);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(sentRuns()).toEqual([{id: run, status: 'active'}]);
  });

  it.each<[string, () => Promise<readonly string[]>, string]>([
    [
      'a route starts it',
      () => {
        writeFixture(root, '.lilcaddie/orchestrator.json', {
          routes: [{id: 'go', to: 'work'}],
        });
        recordTrust(root);
        return Promise.resolve(['route']);
      },
      'start → work',
    ],
    [
      'it is paused',
      () => {
        startedRun();
        return Promise.resolve(['pause']);
      },
      'Paused run r_',
    ],
    [
      'it is resumed',
      async () => {
        startedRun();
        await runIn(root, ['pause']);
        return ['resume'];
      },
      'Resumed run r_',
    ],
    [
      'it is approved',
      async () => ['approve', await waitingRun()],
      'Approved run r_',
    ],
  ])(
    'has a warning say that its record waits where the server fails as %s',
    async (_change, prepared, said) => {
      // Arrange
      await linkedToStandIn(true);
      recordStatus = 503;
      const command = await prepared();

      // Act
      const result = await runIn(root, [...command]);

      // Assert
      expect(result.code).toBe(EXIT_OK);
      expect(result.out).toContain(said);
      expect(result.err).toContain('1 record waits to be sent to Clubhouse.');
      expect(recordStates()).toEqual(['waiting']);
    }
  );

  it('is started all the same where the server fails, with a warning that its record waits', async () => {
    // Arrange
    await linkedToStandIn(true);
    recordStatus = 503;

    // Act
    const result = await runIn(root, ['start', 'work', '--goal', 'Do it']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^Started r_/);
    expect(result.err).toContain('1 record waits to be sent to Clubhouse.');
    expect(recordStates()).toEqual(['waiting']);
  });
});

describe('lilcaddie clubhouse send', () => {
  it('says no record waits, and exits 0, where none waits', async () => {
    // Arrange
    await linkedToStandIn(true);

    // Act
    const result = await runIn(root, ['clubhouse', 'send']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toBe('No record waits to be sent.');
    expect(received).toEqual([]);
  });

  it('exits 2, saying so, where a record still waits after it', async () => {
    // Arrange
    await linkedToStandIn(true);
    recordStatus = 503;
    abortedRun();

    // Act
    const result = await runIn(root, ['clubhouse', 'send']);

    // Assert
    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toContain('1 record waits to be sent to Clubhouse.');
  });

  it.each<[string, boolean]>([
    ['where nobody is at the terminal', true],
    ['to an agent at a terminal', false],
  ])('is refused, and nothing is sent, %s', async (_who, unattended) => {
    // Arrange: a record that waits because nobody had agreed to the files when its run ended.
    await linkedToStandIn(false);
    abortedRun();
    recordTrust(root);
    if (!unattended) vi.stubEnv('AI_AGENT', '1');

    // Act
    const result = await runIn(
      root,
      ['clubhouse', 'send'],
      undefined,
      undefined,
      undefined,
      unattended
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('person');
    expect(received).toEqual([]);
    expect(recordStates()).toEqual(['waiting']);
  });
});
