import {createPublicKey, verify} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {ENV, canonicalJson, sha256, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from '../project/project.js';
import {recordTrust} from '../project/trust.js';

allowLongTests();

const CODE = 'A'.repeat(22);
const NOW = '2026-03-01T11:00:00.000Z';
const SPEC = 'docs/features/export/spec.md';
const LOOP = {
  name: 'work',
  phases: [
    {
      id: 'do',
      outputs: {slug: {type: 'string'}},
      gates: [
        {type: 'custom', name: 'doc', options: {area: 'features'}},
        {type: 'evidence', kind: 'built'},
      ],
    },
  ],
};
const GATE = "export default () => ({pass: true, message: 'ok'});\n";

const recordSchema = z.object({
  level: z.string(),
  run: z.record(z.string(), z.unknown()),
});
const linkSchema = z.object({message: z.string()});
const linkMessageSchema = z.object({key: z.string()});

interface Received {
  readonly path: string;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

type Answer = (response: http.ServerResponse) => void;

let home: string;
let root: string;
let session: OpenProject;
let server: http.Server;
let address: string;
let received: Received[];
/** What the stand-in for the organisation's server answers to a record, and to a set of documents. */
let answerRecord: Answer;
let answerDocuments: Answer;

function say(
  response: http.ServerResponse,
  status: number,
  body: unknown
): void {
  response.writeHead(status, {'content-type': 'application/json'});
  response.end(JSON.stringify(body));
}

const saying =
  (status: number, body: unknown): Answer =>
  response => {
    say(response, status, body);
  };

beforeEach(async () => {
  clearLilCaddieEnv();
  home = stubHome();
  vi.stubEnv(ENV.now, NOW);
  received = [];
  answerRecord = saying(200, {mark: 'signed'});
  answerDocuments = saying(200, {documents: 1});
  server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const asked = request.url ?? '';
      received.push({
        path: asked,
        headers: request.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      if (asked === '/api/links') {
        say(response, 200, {checkout: 'c1', repository: 'shop'});
      } else if (asked === '/api/documents') {
        answerDocuments(response);
      } else {
        answerRecord(response);
      }
    });
  });
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const bound = server.address();
  address = `http://127.0.0.1:${typeof bound === 'object' && bound !== null ? bound.port : 0}`;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-send-documents-'));
  writeFixture(root, '.lilcaddie/loops/work.json', LOOP);
  writeFixture(root, '.lilcaddie/gates/doc.mjs', GATE);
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

const sets = (): Received[] =>
  received.filter(request => request.path === '/api/documents');
const records = (): Received[] =>
  received.filter(request => request.path === '/api/records');

async function linkedAt(
  level: 'off' | 'results' | 'full',
  documents: 'on' | 'off' | null
): Promise<void> {
  await session.engine.linkCheckout({server: address, code: CODE});
  session.engine.setForwardLevel(level);
  if (documents !== null) session.engine.setForwardDocuments(documents);
  recordTrust(root);
}

/** A run that goes on and has written its specification, saying `text`; null where it wrote nothing. */
function startedRun(text: string | null = '# Spec\n'): RunId {
  const run = session.engine.startRun('work', {goal: 'A private goal'});
  session.engine.setOutput('slug', 'export');
  if (text !== null) writeFixture(root, SPEC, text);
  return run.id;
}

const setOf = (run: RunId, text: string): string =>
  canonicalJson({
    format: 'lilcaddie.documents/1',
    run,
    documents: [{file: SPEC, text}],
    leftOut: [],
  });

/** What the list of sendings says became of each one's documents, newest first. */
const outcomes = (): object[] =>
  session.engine.sentRecords().map(({state, documents, documentsAnswer}) => ({
    state,
    documents,
    documentsAnswer,
  }));

describe('the choice to send documents', () => {
  it('sends none where nobody chose, at the level full', async () => {
    // Arrange
    await linkedAt('full', null);
    const run = startedRun();

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect(session.engine.forwardSetting()).toEqual({
      level: 'full',
      server: address,
      documents: false,
    });
    expect([records().length, sets().length]).toEqual([1, 0]);
  });

  it.each(['results', 'full'] as const)(
    'sends none where they are off, at the level %s',
    async level => {
      // Arrange
      await linkedAt(level, 'off');
      const run = startedRun();

      // Act
      await session.engine.sendRecord(run);

      // Assert
      expect(session.engine.forwardSetting().documents).toBe(false);
      expect([records().length, sets().length]).toEqual([1, 0]);
    }
  );

  it('sends none where they are on and the level is off, when a run ends', async () => {
    // Arrange
    await linkedAt('off', 'on');
    startedRun();
    session.engine.addEvidence({kind: 'built', summary: 'Built it.'});

    // Act
    const {outcome} = await session.engine.advance();

    // Assert
    expect(outcome).toBe('completed');
    expect([records().length, sets().length]).toEqual([0, 0]);
  });

  it('sends nothing until a person agreed to the changed setting', async () => {
    // Arrange
    await linkedAt('full', null);
    session.engine.setForwardDocuments('on');
    const run = startedRun();

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect([records().length, sets().length]).toEqual([0, 0]);
  });

  it('sends them at the level results, the record staying without what anyone wrote', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();

    // Act
    await session.engine.sendRecord(run);

    // Assert
    const record = recordSchema.parse(JSON.parse(records()[0]?.body ?? ''));
    expect(record.level).toBe('results');
    expect(Object.hasOwn(record.run, 'goal')).toBe(false);
    expect(sets().map(set => set.body)).toEqual([setOf(run, '# Spec\n')]);
  });
});

describe('the set of a run’s documents', () => {
  it('goes when a run ends, after its record, as the files are on disk then', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun('# A first draft\n');
    session.engine.addEvidence({kind: 'built', summary: 'Built it.'});
    writeFixture(root, SPEC, '# Spec\n\nAC-1\n');

    // Act
    await session.engine.advance();

    // Assert
    expect(received.slice(1).map(request => request.path)).toEqual([
      '/api/records',
      '/api/documents',
    ]);
    expect(sets()[0]?.body).toBe(setOf(run, '# Spec\n\nAC-1\n'));
  });

  it('is signed as a record is: for this server, this checkout and this time', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();

    // Act
    await session.engine.sendRecord(run);

    // Assert
    const [set] = sets();
    const message = Buffer.from(
      String(set?.headers['clubhouse-message']),
      'base64url'
    ).toString('utf8');
    const link = linkSchema.parse(JSON.parse(received[0]?.body ?? ''));
    const {key} = linkMessageSchema.parse(JSON.parse(link.message));
    expect(JSON.parse(message)).toEqual({
      type: 'lilcaddie.send/1',
      server: address,
      checkout: 'c1',
      digest: sha256(set?.body ?? ''),
      length: Buffer.byteLength(set?.body ?? '', 'utf8'),
      time: NOW,
    });
    expect(
      verify(
        null,
        Buffer.from(message, 'utf8'),
        createPublicKey({
          key: Buffer.from(key, 'base64url'),
          format: 'der',
          type: 'spki',
        }),
        Buffer.from(String(set?.headers['clubhouse-signature']), 'base64url')
      )
    ).toBe(true);
  });

  it('holds no secret lilcaddie recognises', async () => {
    // Arrange
    const secret = ['ghp', 'a1B2'.repeat(9)].join('_');
    await linkedAt('results', 'on');
    const run = startedRun(`The key is ${secret}, kept safe.\n`);

    // Act
    await session.engine.sendRecord(run);

    // Assert
    const [set] = sets();
    expect(set?.body.includes(secret)).toBe(false);
    expect(set?.body.includes('The key is ')).toBe(true);
    expect(set?.body.includes(', kept safe.')).toBe(true);
  });

  it('holds the replacement character for half a character that a cut at 200,000 leaves', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun(`${'a'.repeat(199_999)}😀b`);

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect(sets()[0]?.body).toBe(
      setOf(
        run,
        `${'a'.repeat(199_999)}\ufffd\n… [2 chars not kept: too long to check for secrets]`
      )
    );
  });

  it('is not sent for a run without a document', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun(null);

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect([records().length, sets().length]).toEqual([1, 0]);
    expect(outcomes()).toEqual([{state: 'sent', documents: 0}]);
  });

  it('is not sent for a run this checkout holds only as a bundle', async () => {
    // Arrange
    await linkedAt('results', 'on');
    writeFixture(root, SPEC, '# Of another run\n');
    const own = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-own-'));
    writeFixture(own, '.lilcaddie/loops/work.json', LOOP);
    writeFixture(own, '.lilcaddie/gates/doc.mjs', GATE);
    const opened = openProject(own, {actor: 'cli:chris'});
    try {
      const run = opened.engine.startRun('work', {goal: 'Do it apart'});
      opened.engine.setOutput('slug', 'export');
      opened.engine.addEvidence({kind: 'built', summary: 'Built it.'});
      await opened.engine.advance();
      session.engine.importBundle(opened.engine.exportBundle(run.id), {
        ownRecord: true,
      });
    } finally {
      opened.close();
      fs.rmSync(own, {recursive: true, force: true});
    }

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect([records().length, sets().length]).toEqual([1, 0]);
    expect(outcomes()).toEqual([{state: 'sent'}]);
  });

  it('is not sent again with a later record while no document changed, and the later sending says the server holds as many', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();
    await session.engine.sendRecord(run);

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect([records().length, sets().length]).toEqual([2, 1]);
    expect(outcomes()).toEqual([
      {state: 'sent', documents: 1},
      {state: 'sent', documents: 1},
    ]);
  });

  it('is sent again with a later record once a document changed', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();
    await session.engine.sendRecord(run);
    writeFixture(root, SPEC, '# Another\n');

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect(sets().map(set => set.body)).toEqual([
      setOf(run, '# Spec\n'),
      setOf(run, '# Another\n'),
    ]);
  });

  it('is sent again once a document is as it was before the last set', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();
    await session.engine.sendRecord(run);
    writeFixture(root, SPEC, '# Another\n');
    await session.engine.sendRecord(run);
    writeFixture(root, SPEC, '# Spec\n');

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect(sets()).toHaveLength(3);
  });
});

describe('a server that does not take a set', () => {
  it.each([
    ['does not answer', (response: http.ServerResponse) => response.destroy()],
    [
      'is busy',
      saying(503, {code: 'busy', reason: 'Send it again in a while.'}),
    ],
    [
      'was sent too many',
      saying(429, {code: 'too-many', reason: 'Send it again in a while.'}),
    ],
  ])(
    'gets it with the next sending, which waited, where it %s',
    async (_what, answer) => {
      // Arrange
      await linkedAt('results', 'on');
      const run = startedRun();
      answerDocuments = answer;
      await session.engine.sendRecord(run);
      const before = outcomes();
      answerDocuments = saying(200, {documents: 1});

      // Act
      await session.engine.sendWaiting();

      // Assert
      expect(before).toEqual([{state: 'waiting'}]);
      expect(sets()).toHaveLength(2);
      expect(outcomes()).toEqual([{state: 'sent', documents: 1}]);
    }
  );

  it('is sent a set again that it took before another it may have taken, where it did not answer for that one', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();
    await session.engine.sendRecord(run);
    writeFixture(root, SPEC, '# Another\n');
    answerDocuments = response => response.destroy();
    await session.engine.sendRecord(run);
    writeFixture(root, SPEC, '# Spec\n');
    answerDocuments = saying(200, {documents: 1});

    // Act
    await session.engine.sendWaiting();

    // Assert
    expect(sets().at(-1)?.body).toBe(setOf(run, '# Spec\n'));
    expect(sets()).toHaveLength(3);
  });

  it('says that the record was taken and its documents were not, while they wait', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();
    answerDocuments = saying(503, {
      code: 'busy',
      reason: 'Send it again in a while.',
    });

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect(session.engine.sentRecords()[0]?.answer).toBe(
      'The record was taken, and its documents were not yet: Send it again in a while.'
    );
  });

  it('is not sent it again until the run’s next record, where it refused it for good, and the record stays sent', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();
    answerDocuments = saying(403, {
      code: 'over-quota',
      reason: 'The store of this checkout is full.',
    });
    await session.engine.sendRecord(run);
    await session.engine.sendWaiting();
    const before = {outcomes: outcomes(), sets: sets().length};
    answerDocuments = saying(200, {documents: 1});

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect(before).toEqual({
      outcomes: [
        {
          state: 'sent',
          documentsAnswer: 'The store of this checkout is full.',
        },
      ],
      sets: 1,
    });
    expect(sets()).toHaveLength(2);
    expect(outcomes()[0]).toEqual({state: 'sent', documents: 1});
  });

  it('is sent no set where it refused the record', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();
    answerRecord = saying(400, {code: 'not-a-record', reason: 'No.'});

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect([records().length, sets().length]).toEqual([1, 0]);
    expect(outcomes()).toEqual([{state: 'refused'}]);
  });

  it('is sent no set, and the sending waits, where it could not take the record yet', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();
    answerRecord = saying(503, {code: 'busy', reason: 'Later.'});

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect(sets()).toHaveLength(0);
    expect(outcomes()).toEqual([{state: 'waiting'}]);
  });

  it('is held to have kept what it does not say it kept: the sending waits where its answer is of another form', async () => {
    // Arrange
    await linkedAt('results', 'on');
    const run = startedRun();
    answerDocuments = saying(200, {fine: true});

    // Act
    await session.engine.sendRecord(run);

    // Assert
    expect(outcomes()).toEqual([{state: 'waiting'}]);
  });
});
