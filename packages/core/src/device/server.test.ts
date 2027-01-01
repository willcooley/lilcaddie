import {
  createHash,
  generateKeyPairSync,
  sign,
  type KeyObject,
} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import type {AddressInfo} from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {ENV, isLilCaddieError, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {enrollDevice} from '../engine/engine.js';
import {
  assertionProblem,
  challengeFor,
  passkeyKeyOf,
  toBase64Url,
} from '../engine/passkey.js';
import {openProject} from '../project/project.js';
import {openRecord} from '../project/record.js';
import {recordTrust} from '../project/trust.js';
import {breakGlass} from '../store/schema.js';
import {openStore} from '../store/store.js';
import {
  deviceFingerprint,
  forgetPendingDevice,
  readPendingDevice,
  startDeviceServer,
  type DeviceServer,
  type DeviceTask,
} from './server.js';

allowLongTests();

let root: string;
let home: string;
let server: DeviceServer | undefined;
let host: string;
let port: number;

interface Passkey {
  readonly privateKey: KeyObject;
  readonly spki: string;
  readonly pem: string;
  readonly credentialId: string;
}

function passkey(): Passkey {
  const pair = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  return {
    privateKey: pair.privateKey,
    spki: pair.publicKey
      .export({type: 'spki', format: 'der'})
      .toString('base64'),
    pem: pair.publicKey.export({type: 'spki', format: 'pem'}).toString(),
    credentialId: toBase64Url(Buffer.from('credential-0001')),
  };
}

const sha256 = (data: string | Buffer): Buffer =>
  createHash('sha256').update(data).digest();

function clientData(
  type: string,
  challenge: string,
  origin = `http://${host}`
): string {
  return Buffer.from(
    JSON.stringify({type, challenge, origin, crossOrigin: false})
  ).toString('base64');
}

function assertion(
  key: Passkey,
  challenge: string,
  change: {
    readonly origin?: string;
    readonly rpId?: string;
    readonly flags?: number;
    readonly type?: string;
  } = {}
): {
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
} {
  const authenticatorData = Buffer.concat([
    sha256(change.rpId ?? 'localhost'),
    Buffer.from([change.flags ?? 0x05]),
    Buffer.from([0, 0, 0, 1]),
  ]);
  const clientDataJSON = clientData(
    change.type ?? 'webauthn.get',
    challenge,
    change.origin
  );
  return {
    credentialId: key.credentialId,
    authenticatorData: authenticatorData.toString('base64'),
    clientDataJSON,
    signature: sign(
      'sha256',
      Buffer.concat([
        authenticatorData,
        sha256(Buffer.from(clientDataJSON, 'base64')),
      ]),
      key.privateKey
    ).toString('base64'),
  };
}

async function freePort(): Promise<number> {
  const probe = http.createServer();
  await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
  const found = (probe.address() as AddressInfo).port;
  await new Promise<void>(resolve =>
    probe.close(() => {
      resolve();
    })
  );
  return found;
}

const answerSchema = z.record(z.string(), z.unknown());

interface Answer {
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  readonly json: Record<string, unknown>;
}

function ask(
  method: string,
  where: string,
  options: {
    readonly cookie?: string;
    readonly body?: unknown;
    readonly raw?: string;
    readonly host?: string;
    readonly origin?: string;
  } = {}
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const payload =
      options.raw ??
      (options.body === undefined ? undefined : JSON.stringify(options.body));
    const request = http.request(
      {
        host: '127.0.0.1',
        port,
        method,
        path: where,
        headers: {
          host: options.host ?? host,
          ...(options.cookie === undefined ? {} : {cookie: options.cookie}),
          ...(options.origin === undefined ? {} : {origin: options.origin}),
          ...(payload === undefined
            ? {}
            : {'content-type': 'application/json'}),
        },
      },
      response => {
        let text = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => (text += chunk));
        response.on('end', () => {
          let parsed: unknown;
          try {
            parsed = JSON.parse(text);
          } catch {
            // The page itself, or a redirect: not JSON.
          }
          const read = answerSchema.safeParse(parsed);
          const json = read.success ? read.data : {};
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            json,
          });
        });
      }
    );
    request.on('error', reject);
    request.end(payload);
  });
}

async function open(
  task: DeviceTask,
  waitMs?: number
): Promise<{cookie: string; challenge: string; task: Answer}> {
  server = await startDeviceServer({
    cwd: root,
    task,
    hosts: [host],
    port,
    waitMs,
  });
  const [address = ''] = server.openUrls;
  expect(address.startsWith(`http://${host}/?key=`)).toBe(true);
  const opened = await ask('GET', address.slice(`http://${host}`.length));
  expect(opened.status).toBe(302);
  const cookie = (opened.headers['set-cookie']?.[0] ?? '').split(';')[0] ?? '';
  const told = await ask('GET', '/api/task', {cookie});
  return {cookie, challenge: String(told.json['challenge']), task: told};
}

function withEngine<T>(
  use: (engine: ReturnType<typeof openProject>['engine']) => T
): T {
  const session = openProject(root, {actor: 'test'});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

function enrolled(key: Passkey, name = 'phone'): void {
  enrollDevice(path.join(root, '.lilcaddie'), {
    name,
    publicKey: key.pem,
    device: {
      credentialId: key.credentialId,
      rpId: 'localhost',
      origin: `http://${host}`,
    },
  });
}

function waitingRun(): RunId {
  return withEngine(engine => engine.startRun('ship', {goal: 'Ship it'}).id);
}

/**
 * Gives the run a break-glass row whose paths are not JSON, made by event #1:
 * its residue cannot then be read whole.
 */
function breakGlassUnreadable(run: RunId): void {
  const store = openStore(
    path.join(root, '.lilcaddie', 'state', 'lilcaddie.db')
  );
  try {
    store.write(tx => {
      tx.insert(breakGlass)
        .values({
          runId: run,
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

/** The lines that say why the residue of a run given an unreadable break-glass row could not be read, and what to do. */
const UNREADABLE_LINES = [
  "The run's residue could not be read: The record of a break-glass made by event #1 cannot be read, so the residue of its run cannot be given whole.",
  'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.',
];

/** The residue as the page is sent it: its lines and whether it could be read, and nothing else. */
const shownResidueSchema = z
  .object({
    entries: z.array(z.string()),
    readable: z.boolean(),
  })
  .strict();

const approvals = (): number => {
  const record = openRecord(root);
  try {
    return record.queryLedger({kind: 'approval.granted'}).events.length;
  } finally {
    record.close();
  }
};

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-device-'));
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-device-home-'));
  clearLilCaddieEnv();
  vi.stubEnv('LILCADDIE_HOME', home);
  writeFixture(root, '.lilcaddie/loops/ship.json', {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  });
  port = await freePort();
  host = `localhost:${port}`;
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('enrolling a device', () => {
  it('takes a passkey made on the page, and leaves it to be confirmed', async () => {
    const key = passkey();
    const {cookie, challenge, task} = await open({
      kind: 'enroll',
      name: 'phone',
    });
    expect(task.json).toMatchObject({
      kind: 'enroll',
      rpId: 'localhost',
      credentialId: null,
      summary: {device: 'phone'},
    });

    const answered = await ask('POST', '/api/answer', {
      cookie,
      body: {
        publicKey: key.spki,
        algorithm: -7,
        credentialId: key.credentialId,
        clientDataJSON: clientData('webauthn.create', challenge),
      },
    });

    expect(answered.status).toBe(200);
    const fingerprint = deviceFingerprint(key.pem);
    expect(answered.json).toEqual({fingerprint});
    expect(await server?.done).toEqual({
      kind: 'enrolled',
      name: 'phone',
      fingerprint,
    });
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'approvers.json'))).toBe(
      false
    );
    expect(readPendingDevice('phone')).toMatchObject({
      name: 'phone',
      device: {
        credentialId: key.credentialId,
        rpId: 'localhost',
        origin: `http://${host}`,
      },
    });
    forgetPendingDevice('phone');
    expect(readPendingDevice('phone')).toBeNull();
  });

  it('refuses a passkey made for another challenge, on another page, or of another kind', async () => {
    const key = passkey();
    const {cookie, challenge} = await open({kind: 'enroll', name: 'phone'});
    const good = {
      publicKey: key.spki,
      algorithm: -7,
      credentialId: key.credentialId,
      clientDataJSON: clientData('webauthn.create', challenge),
    };
    for (const body of [
      {...good, clientDataJSON: clientData('webauthn.create', 'another')},
      {
        ...good,
        clientDataJSON: clientData(
          'webauthn.create',
          challenge,
          'https://evil.example'
        ),
      },
      {...good, clientDataJSON: clientData('webauthn.get', challenge)},
      {...good, algorithm: -257},
      {...good, publicKey: Buffer.from('not a key').toString('base64')},
    ]) {
      const answered = await ask('POST', '/api/answer', {cookie, body});
      expect(answered.status, JSON.stringify(body).slice(0, 80)).toBe(400);
    }
    expect(readPendingDevice('phone')).toBeNull();
    expect(await server?.done).toMatchObject({kind: 'gave-up'});
    expect(
      (await ask('POST', '/api/answer', {cookie, body: good})).status
    ).toBe(409);
    expect(readPendingDevice('phone')).toBeNull();
  });
});

describe('approving a run from a device', () => {
  it('records an approval the device signed, which the approval gate then counts', async () => {
    const key = passkey();
    enrolled(key);
    const run = waitingRun();
    const {cookie, challenge, task} = await open({
      kind: 'approve',
      name: 'phone',
      note: 'Read the diff',
    });
    expect(task.json).toMatchObject({
      kind: 'approve',
      rpId: 'localhost',
      credentialId: key.credentialId,
      summary: {
        device: 'phone',
        run,
        loop: 'ship',
        phase: 'ship',
        goal: 'Ship it',
        note: 'Read the diff',
      },
    });

    const answered = await ask('POST', '/api/answer', {
      cookie,
      body: assertion(key, challenge),
      origin: `http://${host}`,
    });

    expect(answered.status).toBe(200);
    expect(answered.json).toEqual({run, status: 'active'});
    expect(await server?.done).toEqual({
      kind: 'approved',
      name: 'phone',
      run,
      status: 'active',
    });
    const record = openRecord(root);
    try {
      const [granted] = record.queryLedger({kind: 'approval.granted'}).events;
      expect(granted).toMatchObject({
        actor: 'device:phone',
        payload: {by: 'phone', note: 'Read the diff', phase: 'ship'},
      });
      expect(granted?.payload['signature']).toMatchObject({
        webauthn: {authenticatorData: expect.any(String) as unknown},
      });
      expect(record.verifyLedger().ok).toBe(true);
    } finally {
      record.close();
    }
    const session = openProject(root, {actor: 'test'});
    try {
      expect((await session.engine.advance(run)).outcome).toBe('completed');
    } finally {
      session.close();
    }
    expect(
      (
        await ask('POST', '/api/answer', {
          cookie,
          body: assertion(key, challenge),
        })
      ).status
    ).toBe(409);
  });

  it('records nothing for a signature that does not hold', async () => {
    const key = passkey();
    const other = passkey();
    enrolled(key);
    waitingRun();
    const {cookie, challenge} = await open({kind: 'approve', name: 'phone'});

    for (const [body, said] of [
      [assertion(other, challenge), /does not verify/],
      [assertion(key, challengeFor('something else')), /another challenge/],
      [
        assertion(key, challenge, {origin: 'https://evil.example'}),
        /page at https:\/\/evil\.example/,
      ],
      [assertion(key, challenge, {rpId: 'evil.example'}), /another site/],
      [assertion(key, challenge, {flags: 0x01}), /without the device checking/],
    ] as const) {
      const answered = await ask('POST', '/api/answer', {cookie, body});
      expect(answered.status).toBe(400);
      expect(String(answered.json['error'])).toMatch(said);
    }

    expect(approvals()).toBe(0);
    expect(await server?.done).toMatchObject({kind: 'gave-up'});
  });

  it('records nothing when the record moved after the page was shown', async () => {
    const key = passkey();
    enrolled(key);
    const run = waitingRun();
    const {cookie, challenge} = await open({kind: 'approve', name: 'phone'});
    withEngine(engine =>
      engine.addEvidence({kind: 'note', summary: 'One more thing.'}, run)
    );

    const answered = await ask('POST', '/api/answer', {
      cookie,
      body: assertion(key, challenge),
    });

    expect(answered.status).toBe(409);
    expect(String(answered.json['error'])).toMatch(
      /changed after this page was shown/
    );
    expect(approvals()).toBe(0);
  });

  const starting = (task: DeviceTask): Promise<unknown> =>
    startDeviceServer({cwd: root, task, hosts: [host], port}).then(
      started => {
        server = started;
        return null;
      },
      (error: unknown) => error
    );

  it('does not start for a device that is not enrolled', async () => {
    waitingRun();

    const unenrolled = await starting({kind: 'approve', name: 'phone'});

    expect(isLilCaddieError(unenrolled, 'E_INVALID_INPUT')).toBe(true);
    expect(String(unenrolled)).toMatch(/No device named "phone" is enrolled/);
  });

  it('does not start for a run with questions waiting: a device signs one thing', async () => {
    enrolled(passkey());
    waitingRun();
    withEngine(engine =>
      engine.recordDecision({
        question: 'Drop the old table?',
        chosen: 'Yes',
        rationale: 'Unused.',
        reversibility: 'one-way',
        confidence: 0.9,
        options: [],
      })
    );
    const waiting = await starting({kind: 'approve', name: 'phone'});
    expect(isLilCaddieError(waiting, 'E_INVALID_INPUT')).toBe(true);
    expect(String(waiting)).toMatch(/question\(s\) waiting/);
  });

  it('sends the page the lines of the run’s residue, as `lilcaddie residue` prints them, and their total', async () => {
    // Arrange
    enrolled(passkey());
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
    try {
      session.engine.startRun('checked');
      session.engine.addEvidence({kind: 'tests', summary: 'They pass.'});
      await session.engine.advance();
    } finally {
      session.close();
    }

    // Act
    const {task} = await open({kind: 'approve', name: 'phone'});

    // Assert
    expect(task.status).toBe(200);
    expect(task.json['residue']).toEqual({
      entries: [
        'What this run rested on (1):',
        `- gate: "tested" passed, basis: reported (the agent's word)`,
      ],
      readable: true,
    });
    expect(approvals()).toBe(0);
  });

  it('sends the page the one line saying the run rested on nothing, and a total of 0, where its residue is empty', async () => {
    // Arrange
    enrolled(passkey());
    waitingRun();

    // Act
    const {task} = await open({kind: 'approve', name: 'phone'});

    // Assert
    expect(task.status).toBe(200);
    expect(task.json['residue']).toEqual({
      entries: [
        'The run rested on no exceptions, and on no reported or exit-code-only passes.',
      ],
      readable: true,
    });
    expect(approvals()).toBe(0);
  });

  it('sends the page a residue that could not be read as not readable, its lines saying why, and records nothing', async () => {
    // Arrange
    enrolled(passkey());
    const run = waitingRun();
    breakGlassUnreadable(run);

    // Act
    const {task} = await open({kind: 'approve', name: 'phone'});

    // Assert
    expect(task.status).toBe(200);
    const residue = shownResidueSchema.safeParse(task.json['residue']);
    expect(residue.success ? residue.data : null).toMatchObject({
      readable: false,
    });
    const lines = (residue.success ? residue.data.entries : []).flatMap(entry =>
      entry.split('\n')
    );
    expect(lines[0]).toBe(UNREADABLE_LINES[0]);
    expect(lines).toContain(UNREADABLE_LINES[1]);
    expect(approvals()).toBe(0);
  });

  it('refuses a signed answer for a run whose residue could not be read, saying why, and records nothing', async () => {
    // Arrange
    const key = passkey();
    enrolled(key);
    const run = waitingRun();
    breakGlassUnreadable(run);
    const {cookie, challenge} = await open({kind: 'approve', name: 'phone'});

    // Act
    const answered = await ask('POST', '/api/answer', {
      cookie,
      body: assertion(key, challenge),
      origin: `http://${host}`,
    });

    // Assert
    expect(answered.status).toBe(409);
    const error = String(answered.json['error']);
    expect(error).toContain(
      'The record of a break-glass made by event #1 cannot be read, so the residue of its run cannot be given whole.'
    );
    expect(error).toContain(UNREADABLE_LINES[1]);
    expect(approvals()).toBe(0);
    expect(withEngine(engine => engine.getRun(run).status)).toBe('active');
  });
});

describe('a run approved on the page in a linked checkout', () => {
  let clubhouse: http.Server;
  let received: string[];
  let warned: string[];
  let cookie: string;
  let key: Passkey;
  let run: RunId;

  // Before the page is closed: that waits for the record on its way.
  afterEach(() => {
    vi.useRealTimers();
    clubhouse.closeAllConnections();
    clubhouse.close();
  });

  /** Opens the page in a checkout linked to a stand-in server that does `onRecord` with each record it is sent. */
  async function openLinked(
    task: DeviceTask,
    onRecord: (response: http.ServerResponse) => void
  ): Promise<void> {
    received = [];
    warned = [];
    clubhouse = http.createServer((request, response) => {
      request.resume();
      request.on('end', () => {
        if (request.url === '/api/records') {
          received.push(request.url);
          onRecord(response);
          return;
        }
        response.writeHead(200, {'content-type': 'application/json'});
        response.end('{"checkout":"c1","repository":"shop"}');
      });
    });
    await new Promise<void>(resolve =>
      clubhouse.listen(0, '127.0.0.1', resolve)
    );
    key = passkey();
    enrolled(key);
    const session = openProject(root, {actor: 'test'});
    try {
      await session.engine.linkCheckout({
        server: `http://127.0.0.1:${(clubhouse.address() as AddressInfo).port}`,
        code: 'A'.repeat(22),
      });
      session.engine.setForwardLevel('results');
    } finally {
      session.close();
    }
    recordTrust(root);
    run = waitingRun();
    server = await startDeviceServer({
      cwd: root,
      task,
      hosts: [host],
      port,
      waitMs: 60_000,
      onWarning: warning => warned.push(warning),
    });
    const [address = ''] = server.openUrls;
    const opened = await ask('GET', address.slice(`http://${host}`.length));
    cookie = (opened.headers['set-cookie']?.[0] ?? '').split(';')[0] ?? '';
  }

  async function approve(): Promise<Answer> {
    const task = await ask('GET', '/api/task', {cookie});
    return ask('POST', '/api/answer', {
      cookie,
      body: assertion(key, String(task.json['challenge'])),
      origin: `http://${host}`,
    });
  }

  const takes = (response: http.ServerResponse): void => {
    response.writeHead(200, {'content-type': 'application/json'});
    response.end('{"mark":"signed"}');
  };
  const fails = (response: http.ServerResponse): void => {
    response.writeHead(503, {'content-type': 'application/json'});
    response.end('{}');
  };
  const saysNothing = (): void => undefined;

  it('has its record sent', async () => {
    // Arrange
    await openLinked({kind: 'approve', name: 'phone'}, takes);

    // Act
    const answered = await approve();

    // Assert
    expect(answered.json).toEqual({run, status: 'active'});
    expect(await server?.done).toMatchObject({kind: 'approved', run});
    expect(received).toEqual(['/api/records']);
    expect(warned).toEqual([]);
  });

  it('has its record sent by a page that stays open too', async () => {
    // Arrange
    await openLinked({kind: 'listen', name: 'phone', hours: 1}, takes);

    // Act
    const answered = await approve();

    // Assert
    expect(answered.json).toEqual({run, status: 'active', again: true});
    await server?.close();
    expect(await server?.done).toMatchObject({kind: 'listened', runs: [run]});
    expect(received).toEqual(['/api/records']);
  });

  it.each<DeviceTask>([
    {kind: 'approve', name: 'phone'},
    {kind: 'listen', name: 'phone', hours: 1},
  ])(
    'is approved all the same where the server fails, with a warning that its record waits: $kind',
    async task => {
      // Arrange
      await openLinked(task, fails);

      // Act
      const answered = await approve();

      // Assert
      expect(answered.status).toBe(200);
      await server?.close();
      await server?.done;
      expect(warned).toEqual([
        expect.stringContaining('1 record waits to be sent to Clubhouse.'),
      ]);
      expect(approvals()).toBe(1);
    }
  );

  it.each<[string, () => void]>([
    [
      'the page’s time runs out',
      () => {
        vi.advanceTimersByTime(60_000);
      },
    ],
    [
      'the page is closed',
      () => {
        void server?.close();
      },
    ],
  ])(
    'is said to be approved where %s while its record is being sent',
    async (_what, happens) => {
      // Arrange
      vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
      await openLinked({kind: 'approve', name: 'phone'}, saysNothing);
      const answered = await approve();

      // Act
      happens();

      // Assert
      expect(answered.json).toEqual({run, status: 'active'});
      expect(await server?.done).toEqual({
        kind: 'approved',
        name: 'phone',
        run,
        status: 'active',
      });
    }
  );

  it('approves twelve runs on a page that stays open and no more, also while the record of the last is being sent', async () => {
    // Arrange
    let last = false;
    await openLinked({kind: 'listen', name: 'phone', hours: 1}, response => {
      if (!last) takes(response);
    });
    const statuses: number[] = [];
    for (let count = 1; count <= 12; count++) {
      last = count === 12;
      statuses.push((await approve()).status);
      await vi.waitFor(() => {
        expect(received.length).toBeGreaterThanOrEqual(count);
      });
      const session = openProject(root, {actor: 'test'});
      try {
        await session.engine.advance();
        session.engine.resetCursor({});
      } finally {
        session.close();
      }
      waitingRun();
    }

    // Act
    const further = await approve();

    // Assert
    expect(statuses).toEqual(Array.from({length: 12}, () => 200));
    expect(further.status).not.toBe(200);
    expect(approvals()).toBe(12);
  });

  it('takes no second answer while the record of the first is being sent', async () => {
    // Arrange
    await openLinked({kind: 'approve', name: 'phone'}, saysNothing);
    const first = await approve();

    // Act
    const second = await approve();

    // Assert
    expect([first.status, second.status]).toEqual([200, 409]);
    expect(second.json['error']).toBe('This page has had its answer.');
    expect(approvals()).toBe(1);
  });
});

describe('a page that stays open', () => {
  const sign = async (
    key: Passkey,
    cookie: string
  ): Promise<{task: Answer; answered: Answer}> => {
    const task = await ask('GET', '/api/task', {cookie});
    const answered = await ask('POST', '/api/answer', {
      cookie,
      body: assertion(key, String(task.json['challenge'])),
      origin: `http://${host}`,
    });
    return {task, answered};
  };

  it('says there is nothing to approve when nothing waits, and offers nothing to sign', async () => {
    enrolled(passkey());

    const {task} = await open({kind: 'listen', name: 'phone'});

    expect(task.status).toBe(200);
    expect(task.json).toMatchObject({
      kind: 'idle',
      summary: {device: 'phone'},
    });
    expect(task.json['challenge']).toBeUndefined();
    expect(approvals()).toBe(0);
  });

  it('sends with the run that waits the lines of its residue, and their total', async () => {
    // Arrange
    enrolled(passkey());
    waitingRun();

    // Act
    const {task} = await open({kind: 'listen', name: 'phone'});

    // Assert
    expect(task.json).toMatchObject({kind: 'approve'});
    expect(task.json['residue']).toEqual({
      entries: [
        'The run rested on no exceptions, and on no reported or exit-code-only passes.',
      ],
      readable: true,
    });
    expect(approvals()).toBe(0);
  });

  it('approves the run that waits when the page is opened, and stays for the next', async () => {
    const key = passkey();
    enrolled(key);
    const approved: string[] = [];
    server = await startDeviceServer({
      cwd: root,
      task: {kind: 'listen', name: 'phone', hours: 2},
      hosts: [host],
      port,
      onApproved: run => approved.push(run),
    });
    const [address = ''] = server.openUrls;
    const opened = await ask('GET', address.slice(`http://${host}`.length));
    expect(opened.headers['set-cookie']?.[0]).toContain('Max-Age=7200');
    const cookie =
      (opened.headers['set-cookie']?.[0] ?? '').split(';')[0] ?? '';

    const first = waitingRun();
    const one = await sign(key, cookie);
    expect(one.task.json).toMatchObject({
      kind: 'approve',
      summary: {run: first, goal: 'Ship it'},
    });
    expect(one.answered.status).toBe(200);
    expect(one.answered.json).toEqual({
      run: first,
      status: 'active',
      again: true,
    });
    withEngine(engine => engine.getRun(first));
    const session = openProject(root, {actor: 'test'});
    try {
      expect((await session.engine.advance(first)).outcome).toBe('completed');
      session.engine.resetCursor({});
    } finally {
      session.close();
    }

    const second = waitingRun();
    const two = await sign(key, cookie);
    expect(two.task.json).toMatchObject({summary: {run: second}});
    expect(two.answered.status).toBe(200);

    expect(approved).toEqual([first, second]);
    expect(approvals()).toBe(2);
    await server.close();
    expect(await server.done).toEqual({
      kind: 'listened',
      name: 'phone',
      runs: [first, second],
      why: 'It was stopped.',
    });
  });

  it('signs one run for each opening: what was shown is spent once it is used', async () => {
    const key = passkey();
    enrolled(key);
    const run = waitingRun();
    const {cookie, challenge} = await open({kind: 'listen', name: 'phone'});
    const body = assertion(key, challenge);
    const origin = `http://${host}`;

    expect(
      (await ask('POST', '/api/answer', {cookie, body, origin})).status
    ).toBe(200);
    const again = await ask('POST', '/api/answer', {cookie, body, origin});

    expect(again.status).not.toBe(200);
    expect(approvals()).toBe(1);
    expect(withEngine(engine => engine.getRun(run).status)).toBe('active');
  });

  it('will not sign what it showed more than a few minutes ago', async () => {
    const key = passkey();
    enrolled(key);
    waitingRun();
    vi.stubEnv(ENV.now, '2026-11-30T10:00:00.000Z');
    const {cookie, challenge} = await open({kind: 'listen', name: 'phone'});
    vi.stubEnv(ENV.now, '2026-11-30T10:06:00.000Z');

    const late = await ask('POST', '/api/answer', {
      cookie,
      body: assertion(key, challenge),
      origin: `http://${host}`,
    });

    expect(late.status).toBe(409);
    expect(String(late.json['error'])).toMatch(/too old to sign/);
    expect(approvals()).toBe(0);
  });

  it('closes when its time is up, saying what it approved', async () => {
    enrolled(passkey());
    await open({kind: 'listen', name: 'phone', hours: 1}, 20);
    expect(await server?.done).toEqual({
      kind: 'listened',
      name: 'phone',
      runs: [],
      why: 'Its 1 hour(s) are up.',
    });
  });

  it('does not start for a device that is not enrolled, or for hours out of range', async () => {
    const start = (hours?: number) =>
      startDeviceServer({
        cwd: root,
        task: {kind: 'listen', name: 'phone', hours},
        hosts: [host],
        port,
      });
    await expect(start()).rejects.toMatchObject({code: 'E_INVALID_INPUT'});
    enrolled(passkey());
    await expect(start(0)).rejects.toMatchObject({code: 'E_INVALID_INPUT'});
    await expect(start(25)).rejects.toMatchObject({code: 'E_INVALID_INPUT'});
  });
});

describe('the device server', () => {
  it('answers only under its own name, only with its key, and takes nothing it was not started for', async () => {
    const {cookie} = await open({kind: 'enroll', name: 'phone'});

    expect((await ask('GET', '/', {host: 'evil.example'})).status).toBe(403);
    expect((await ask('GET', '/api/task')).status).toBe(401);
    expect((await ask('GET', '/?key=wrong')).status).toBe(403);
    expect((await ask('POST', '/api/answer', {body: {}})).status).toBe(401);
    expect(
      (
        await ask('POST', '/api/answer', {
          cookie,
          body: {},
          origin: 'https://evil.example',
        })
      ).status
    ).toBe(403);
    expect((await ask('PUT', '/api/answer', {cookie})).status).toBe(405);
    expect((await ask('POST', '/api/task', {cookie})).status).toBe(405);
    expect((await ask('GET', '/api/nothing', {cookie})).status).toBe(404);
    expect(
      (await ask('POST', '/api/answer', {cookie, raw: 'x'.repeat(40_000)}))
        .status
    ).toBe(413);
    for (const file of ['/', '/app.js', '/app.css']) {
      const served = await ask('GET', file);
      expect(served.status).toBe(200);
      expect(served.headers['content-security-policy']).toContain(
        "default-src 'none'"
      );
    }
  });

  it('gives up when nobody answers in time', async () => {
    await open({kind: 'enroll', name: 'phone'}, 30);

    expect(await server?.done).toEqual({
      kind: 'gave-up',
      why: 'Nobody answered in time. Nothing was recorded.',
    });
  });

  it('refuses to start without a name a passkey can be for, or for a device with no name', async () => {
    for (const options of [
      {hosts: [], task: {kind: 'enroll', name: 'phone'}},
      {hosts: ['https://box.example'], task: {kind: 'enroll', name: 'phone'}},
      {hosts: [host], task: {kind: 'enroll', name: 'My Phone'}},
    ] as const) {
      const error: unknown = await startDeviceServer({
        cwd: root,
        port,
        ...options,
      }).catch((thrown: unknown) => thrown);
      expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    }
  });
});

describe('a passkey’s signature', () => {
  it('holds for the text it was made over, and for no other', () => {
    const key = passkey();
    const device = {
      credentialId: key.credentialId,
      rpId: 'localhost',
      origin: 'http://localhost:4748',
    };
    host = 'localhost:4748';
    const enrolledKey = passkeyKeyOf(key.pem);
    expect(enrolledKey).not.toBeNull();
    if (enrolledKey === null) return;
    const {signature, ...fields} = assertion(key, challengeFor('approve r_1'));
    const webauthn = {
      authenticatorData: fields.authenticatorData,
      clientDataJSON: fields.clientDataJSON,
    };

    expect(
      assertionProblem(enrolledKey, device, 'approve r_1', signature, webauthn)
    ).toBeNull();
    expect(
      assertionProblem(enrolledKey, device, 'approve r_2', signature, webauthn)
    ).toBe('was made for another challenge');
    expect(
      assertionProblem(enrolledKey, device, 'approve r_1', 'AAAA', webauthn)
    ).toBe('does not verify');
    const ed = generateKeyPairSync('ed25519')
      .publicKey.export({type: 'spki', format: 'pem'})
      .toString();
    expect(passkeyKeyOf(ed)).toBeNull();
  });
});
