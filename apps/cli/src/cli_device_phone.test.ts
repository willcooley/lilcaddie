import {execFileSync} from 'node:child_process';
import {
  createHash,
  generateKeyPairSync,
  sign,
  type KeyObject,
} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {inflateRawSync} from 'node:zlib';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';

import {
  enrollDevice,
  openProject,
  parsePayload,
  recordTrust,
} from '@lilcaddie/core';
import {ENV, userDirectory} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn, type CliResult} from './testing/run.js';

allowLongTests();

const PAGE = 'https://willcooley.github.io/lilcaddie/approve.html';
const ORIGIN = 'https://willcooley.github.io';

let root: string;
let home: string;
let key: {readonly publicKey: KeyObject; readonly privateKey: KeyObject};

const sha256 = (data: string | Buffer): Buffer =>
  createHash('sha256').update(data).digest();

/** An agent's own shell: its mark is set, and nobody is at a terminal. */
const asAgent = (...argv: string[]): Promise<CliResult> => {
  vi.stubEnv('CLAUDECODE', '1');
  return runIn(root, argv, undefined, undefined, undefined, true);
};

function enrolled(): void {
  enrollDevice(path.join(root, '.lilcaddie'), {
    name: 'phone',
    publicKey: key.publicKey.export({type: 'spki', format: 'pem'}).toString(),
    device: {
      credentialId: 'Y3JlZGVudGlhbC0wMDAx',
      rpId: 'willcooley.github.io',
      origin: ORIGIN,
    },
  });
}

/** A run that holds decisions with these questions. Gives their ids. */
function holding(...questions: string[]): string[] {
  const session = openProject(root, {actor: 'test'});
  try {
    session.engine.startRun('ship', {goal: 'Ship it'});
    return questions.map(
      question =>
        session.engine.recordDecision({
          question,
          chosen: 'Yes',
          rationale: 'Unused.',
          reversibility: 'one-way',
          confidence: 0.9,
        }).id
    );
  } finally {
    session.close();
  }
}

const held = (): string[] => {
  const session = openProject(root, {actor: 'test'});
  try {
    return session.engine.status().pendingDecisions.map(({id}) => id);
  } finally {
    session.close();
  }
};

const addressIn = (out: string): string =>
  out.split(/\s+/).find(word => word.startsWith(PAGE)) ?? '';

/** The code the owner's phone gives for an address, approving what it asks. */
function phoneCode(address: string): string {
  const [body = ''] = address.slice(`${PAGE}#ask=`.length).split('.');
  const message = String(
    parsePayload(
      inflateRawSync(Buffer.from(body, 'base64url')).toString('utf8')
    )['message']
  );
  const says = parsePayload(message);
  const payload = parsePayload(JSON.stringify(says['payload']));
  const authenticatorData = Buffer.concat([
    sha256('willcooley.github.io'),
    Buffer.from([0x05, 0, 0, 0, 1]),
  ]);
  const clientDataJSON = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      challenge: sha256(message).toString('base64url'),
      origin: ORIGIN,
    })
  );
  const fields = Buffer.from(
    JSON.stringify({
      kind: says['kind'],
      run: says['run_id'],
      id: payload['id'] ?? null,
      by: payload['by'],
      asked: payload['asked'],
      after: says['after'],
      tree: payload['tree'] ?? null,
      proof: {
        authenticatorData: authenticatorData.toString('base64'),
        clientDataJSON: clientDataJSON.toString('base64'),
        signature: sign(
          'sha256',
          Buffer.concat([authenticatorData, sha256(clientDataJSON)]),
          key.privateKey
        ).toString('base64'),
      },
    })
  ).toString('base64url');
  return `lca1.${fields}.${sha256(fields).toString('hex').slice(0, 8)}`;
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-phone-'));
  clearLilCaddieEnv();
  home = stubHome();
  vi.stubEnv(ENV.now, '2026-12-20T12:00:00.000Z');
  key = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  writeFixture(root, '.lilcaddie/loops/ship.json', {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  });
  writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
  execFileSync('git', ['init', '-q'], {cwd: root, stdio: 'ignore'});
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('lilcaddie device, with the website’s page', () => {
  it('lets an agent carry the owner’s approval from the phone to the record', async () => {
    // Arrange
    enrolled();
    const [id = ''] = holding('Drop the old table?');
    const linked = await asAgent('device', 'link', id);
    expect(linked.code).toBe(EXIT_OK);

    // Act
    const answered = await asAgent(
      'device',
      'answer',
      phoneCode(addressIn(linked.out))
    );

    // Assert
    expect(answered.err).toBe('');
    expect(answered.code).toBe(EXIT_OK);
    expect(answered.out).toContain(`Approved decision ${id}`);
    expect(held()).toEqual([]);
  });

  /** Has the owner approve on the phone a run of a checkout linked to a server that answers its record with `status`, and gives what the command said and what the server was asked since. */
  async function approvedWhereLinked(status: number): Promise<{
    readonly run: string;
    readonly answered: Awaited<ReturnType<typeof asAgent>>;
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
        response.end('{"checkout":"c1","repository":"shop","mark":"signed"}');
      });
    });
    await new Promise<void>(resolve => {
      clubhouse.listen(0, '127.0.0.1', resolve);
    });
    onTestFinished(() => {
      clubhouse.closeAllConnections();
      clubhouse.close();
    });
    const bound = clubhouse.address();
    const port = typeof bound === 'object' && bound !== null ? bound.port : 0;
    enrolled();
    const session = openProject(root, {actor: 'test'});
    let run: string;
    try {
      await session.engine.linkCheckout({
        server: `http://127.0.0.1:${port}`,
        code: 'A'.repeat(22),
      });
      session.engine.setForwardLevel('results');
      recordTrust(root);
      run = session.engine.startRun('ship', {goal: 'Ship it'}).id;
      await session.engine.advance();
    } finally {
      session.close();
    }
    const linked = await asAgent('device', 'link', run);
    const code = phoneCode(addressIn(linked.out));
    received.length = 0;
    const answered = await asAgent('device', 'answer', code);
    return {run, answered, received};
  }

  it('sends the record of a run the owner approves from the phone, where the checkout is linked', async () => {
    // Act
    const {run, answered, received} = await approvedWhereLinked(200);

    // Assert
    expect([answered.code, answered.err]).toEqual([EXIT_OK, '']);
    expect(answered.out).toContain(`Approved run ${run}`);
    expect(received).toEqual(['/api/records']);
  });

  it('approves the run all the same where that server fails, with a warning that its record waits', async () => {
    // Act
    const {run, answered} = await approvedWhereLinked(503);

    // Assert
    expect(answered.code).toBe(EXIT_OK);
    expect(answered.out).toContain(`Approved run ${run}`);
    expect(answered.err).toContain('1 record waits to be sent to Clubhouse.');
  });

  it('says how many more wait beside the one it links to', async () => {
    // Arrange
    enrolled();
    const [first = '', second = ''] = holding('First?', 'Second?');

    // Act
    const linked = await asAgent('device', 'link');

    // Assert
    expect(linked.out).toContain(first);
    expect(linked.out).toContain(second);
    expect(addressIn(linked.out).startsWith(`${PAGE}#ask=`)).toBe(true);
  });

  it('refuses an answer an agent makes up, and the decision still waits', async () => {
    // Arrange
    enrolled();
    const [id = ''] = holding('Drop the old table?');
    const linked = await asAgent('device', 'link');
    key = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});

    // Act
    const answered = await asAgent(
      'device',
      'answer',
      phoneCode(addressIn(linked.out))
    );

    // Assert
    expect(answered.code).toBe(EXIT_ERROR);
    expect(answered.err).toContain('Nothing was recorded');
    expect(held()).toEqual([id]);
  });

  it('refuses `approve` and `reject` to an agent as before', async () => {
    // Arrange
    enrolled();
    const [id = ''] = holding('Drop the old table?');

    // Act
    const refusals = [
      await asAgent('approve', id),
      await asAgent('reject', id),
    ];

    // Assert
    expect(refusals.map(({code}) => code)).toEqual([EXIT_ERROR, EXIT_ERROR]);
    expect(held()).toEqual([id]);
  });

  it('gives no address where no phone is enrolled, and says how to enroll one', async () => {
    // Arrange
    holding('Drop the old table?');

    // Act
    const linked = await asAgent('device', 'link');

    // Assert
    expect(linked.code).toBe(EXIT_ERROR);
    expect(linked.err).toContain('lilcaddie device add phone --site');
    expect(addressIn(linked.out)).toBe('');
  });

  it('refuses a target that is neither a run nor a decision', async () => {
    // Act
    const linked = await asAgent('device', 'link', 'the-table');

    // Assert
    expect(linked.code).toBe(EXIT_ERROR);
    expect(linked.err).toContain('"the-table" is not');
  });

  it('gives the owner the page to open on the phone, and enrolls nothing', async () => {
    // Act
    const added = await runIn(root, ['device', 'add', 'phone', '--site']);

    // Assert
    expect(added.code).toBe(EXIT_OK);
    expect(added.out).toContain(`${PAGE}#add=phone`);
    expect(added.out).toContain('lilcaddie device add phone --code');
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'approvers.json'))).toBe(
      false
    );
  });

  it('takes the code the phone gives, and enrolls it once the owner confirms', async () => {
    // Arrange
    const body = Buffer.from(
      JSON.stringify({
        publicKey: key.publicKey
          .export({type: 'spki', format: 'der'})
          .toString('base64'),
        algorithm: -7,
        credentialId: 'Y3JlZGVudGlhbC0wMDAx',
      })
    ).toString('base64url');
    const given = `lce1.${body}.${sha256(body).toString('hex').slice(0, 8)}`;

    // Act
    const added = await runIn(root, [
      'device',
      'add',
      'phone',
      '--code',
      given,
    ]);
    const confirmed = await runIn(root, ['device', 'confirm', 'phone']);

    // Assert
    expect(added.code).toBe(EXIT_OK);
    expect(added.out).toMatch(/fingerprint is [0-9a-f]{16}/);
    expect(confirmed.code).toBe(EXIT_OK);
    expect(confirmed.out).toContain(ORIGIN);
  });

  it.each([[['--site']], [['--code', 'lce1.e30.00000000']]])(
    'refuses to add a phone with %j for an agent, and keeps nothing',
    async options => {
      // Act
      const added = await asAgent('device', 'add', 'phone', ...options);

      // Assert
      expect(added.code).toBe(EXIT_ERROR);
      expect(added.err).toMatch(/for a person|agent/);
      expect(fs.existsSync(path.join(userDirectory(), 'devices'))).toBe(false);
    }
  );
});
