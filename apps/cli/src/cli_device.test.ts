import {createHash, generateKeyPairSync, sign} from 'node:crypto';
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

import {enrollDevice, openProject, parsePayload} from '@lilcaddie/core';
import {ENV, userDirectory} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
  standInSandbox,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK, runCli} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-device-'));
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, '.lilcaddie/loops/ship.json', {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

function passkeyWaiting(name: string): void {
  const {publicKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const file = path.join(userDirectory(), 'devices', `${name}.json`);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(
    file,
    JSON.stringify({
      name,
      publicKey: publicKey.export({type: 'spki', format: 'pem'}).toString(),
      device: {
        credentialId: 'Y3JlZGVudGlhbC0wMDAx',
        rpId: 'box.tailnet.ts.net',
        origin: 'https://box.tailnet.ts.net',
      },
    })
  );
}

const approvers = (): unknown =>
  JSON.parse(
    fs.readFileSync(path.join(root, '.lilcaddie', 'approvers.json'), 'utf8')
  );

describe('lilcaddie device', () => {
  it('enrolls a passkey that was made, once the person confirms it', async () => {
    passkeyWaiting('phone');

    const confirmed = await lilcaddie('device', 'confirm', 'phone');

    expect(confirmed.code).toBe(EXIT_OK);
    expect(confirmed.out).toMatch(
      /Enrolled the device "phone" \(key [0-9a-f]{16}, for https:\/\/box\.tailnet\.ts\.net\)/
    );
    expect(confirmed.out).toMatch(/lilcaddie trust/);
    expect(approvers()).toMatchObject({
      approvers: [
        {
          name: 'phone',
          device: {
            rpId: 'box.tailnet.ts.net',
            origin: 'https://box.tailnet.ts.net',
          },
        },
      ],
    });
    const again = await lilcaddie('device', 'confirm', 'phone');
    expect(again.code).toBe(EXIT_ERROR);
    expect(again.err).toMatch(/No passkey is waiting for "phone"/);
  });

  it('throws a waiting passkey away when asked, and enrolls nothing', async () => {
    passkeyWaiting('phone');

    const forgotten = await lilcaddie('device', 'confirm', 'phone', '--forget');

    expect(forgotten.code).toBe(EXIT_OK);
    expect(forgotten.out).toMatch(/Threw away/);
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'approvers.json'))).toBe(
      false
    );
  });

  it('approves from a device only where the record is kept in the sandbox', async () => {
    const none = await lilcaddie('device', 'approve');
    expect(none.code).toBe(EXIT_ERROR);
    expect(none.err).toMatch(/No device is enrolled in this project/);

    passkeyWaiting('phone');
    await lilcaddie('device', 'confirm', 'phone');

    const here = await lilcaddie('device', 'approve');
    expect(here.code).toBe(EXIT_ERROR);
    expect(here.err).toMatch(
      /a device approves only where this repository keeps its record in the sandbox/
    );
    expect(here.err).toMatch(/lilcaddie sandbox on/);
  });

  it('keeps a page open only where the record is kept in the sandbox, and only for a time', async () => {
    const none = await lilcaddie('device', 'listen');
    expect(none.code).toBe(EXIT_ERROR);
    expect(none.err).toMatch(/No device is enrolled in this project/);

    passkeyWaiting('phone');
    await lilcaddie('device', 'confirm', 'phone');

    const long = await lilcaddie('device', 'listen', '--hours', '25');
    expect(long.code).toBe(EXIT_ERROR);
    expect(long.err).toMatch(/--hours is at most 24/);

    const here = await lilcaddie('device', 'listen');
    expect(here.code).toBe(EXIT_ERROR);
    expect(here.err).toMatch(
      /a device approves only where this repository keeps its record in the sandbox/
    );
  });

  it('hands the page to the lilcaddie in the sandbox, with its hours and its names', async () => {
    passkeyWaiting('phone');
    await lilcaddie('device', 'confirm', 'phone');
    writeFixture(root, '.lilcaddie/sandbox.json', {state: 'volume'});
    const asked: Array<{argv: readonly string[]; human: boolean | undefined}> =
      [];

    const result = await runIn(
      root,
      ['device', 'listen', '--hours', '3', '--host', 'box.tailnet.ts.net'],
      undefined,
      undefined,
      request => {
        asked.push({argv: request.argv, human: request.human});
        return Promise.resolve(EXIT_OK);
      }
    );

    expect(result.err).toBe('');
    expect(result.code).toBe(EXIT_OK);
    expect(asked).toEqual([
      {
        argv: [
          'device',
          'listen',
          '--device',
          'phone',
          '--hours',
          '3',
          '--host',
          'box.tailnet.ts.net',
          '--port',
          '4748',
          '--listen',
          '0.0.0.0',
        ],
        human: true,
      },
    ]);
  });

  it('is refused inside an agent’s process', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await lilcaddie('device', 'listen');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Refusing to keep a page open/);
  });

  it('serves nothing in the sandbox when there is no run to approve', async () => {
    passkeyWaiting('phone');
    await lilcaddie('device', 'confirm', 'phone');
    standInSandbox();
    vi.stubEnv(ENV.sandboxHuman, '1');

    const result = await lilcaddie('device', 'approve', '--port', '4799');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/no current run/i);
  });

  it('says in the sandbox that the record of a run approved on the page waits, where it cannot be sent', async () => {
    // Arrange: the checkout is linked, and no agreement to its files was given to the sandbox.
    const clubhouse = http.createServer((request, response) => {
      request.resume();
      response.writeHead(200, {'content-type': 'application/json'});
      response.end('{"checkout":"c1","repository":"shop"}');
    });
    await new Promise<void>(resolve => {
      clubhouse.listen(0, '127.0.0.1', resolve);
    });
    onTestFinished(() => {
      clubhouse.closeAllConnections();
      clubhouse.close();
    });
    const bound = clubhouse.address();
    const served = typeof bound === 'object' && bound !== null ? bound.port : 0;
    const origin = 'http://localhost:4797';
    const credentialId = 'Y3JlZGVudGlhbC0wMDAx';
    const pair = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
    enrollDevice(path.join(root, '.lilcaddie'), {
      name: 'phone',
      publicKey: pair.publicKey
        .export({type: 'spki', format: 'pem'})
        .toString(),
      device: {credentialId, rpId: 'localhost', origin},
    });
    const session = openProject(root, {actor: 'test'});
    try {
      await session.engine.linkCheckout({
        server: `http://127.0.0.1:${served}`,
        code: 'A'.repeat(22),
      });
      session.engine.setForwardLevel('results');
      session.engine.startRun('ship', {goal: 'Ship it'});
    } finally {
      session.close();
    }
    standInSandbox();
    vi.stubEnv(ENV.sandboxHuman, '1');
    const out: string[] = [];
    const err: string[] = [];
    const ended = runCli(['device', 'approve', '--port', '4797'], {
      cwd: root,
      out: line => out.push(line),
      err: line => err.push(line),
      attended: true,
      trustsDefinitions: true,
    });
    const address = await vi.waitFor(() => {
      const found = /http:\/\/localhost:4797\/\S+/.exec(out.join('\n'))?.[0];
      if (found === undefined) throw new Error('No page is open yet.');
      return found;
    });
    const opened = await fetch(address, {redirect: 'manual'});
    const cookie = opened.headers.get('set-cookie')?.split(';')[0] ?? '';
    const shown = await fetch(`${origin}/api/task`, {headers: {cookie}});
    const challenge = String(parsePayload(await shown.text())['challenge']);
    const digest = (data: string | Buffer): Buffer =>
      createHash('sha256').update(data).digest();
    const authenticatorData = Buffer.concat([
      digest('localhost'),
      Buffer.from([0x05, 0, 0, 0, 1]),
    ]);
    const clientData = Buffer.from(
      JSON.stringify({type: 'webauthn.get', challenge, origin})
    );

    // Act
    const answered = await fetch(`${origin}/api/answer`, {
      method: 'POST',
      headers: {cookie, origin, 'content-type': 'application/json'},
      body: JSON.stringify({
        credentialId,
        authenticatorData: authenticatorData.toString('base64'),
        clientDataJSON: clientData.toString('base64'),
        signature: sign(
          'sha256',
          Buffer.concat([authenticatorData, digest(clientData)]),
          pair.privateKey
        ).toString('base64'),
      }),
    });

    // Assert
    expect(answered.status).toBe(200);
    expect(await ended).toBe(EXIT_OK);
    expect(out.join('\n')).toContain('from the device "phone"; it is active.');
    expect(err.join('\n')).toContain('1 record waits to be sent to Clubhouse.');
  });

  it.each([
    [['device', 'add', 'My Phone'], /not a name for a device/],
    [
      ['device', 'add', 'phone', '--host', 'https://box.example'],
      /none that will do was given/,
    ],
    [['device', 'add'], /a name for the device/],
    [['device', 'approve', 'not-a-run'], /is not a run id/],
    [['device', 'confirm'], /the name the device was added under/],
  ])('refuses %j and serves nothing', async (argv, said) => {
    const result = await lilcaddie(...argv);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(said);
  });

  it.each([
    [['device', 'add', 'phone']],
    [['device', 'confirm', 'phone']],
    [['device', 'approve']],
  ])('refuses %j from inside an agent’s process', async argv => {
    passkeyWaiting('phone');
    vi.stubEnv('CLAUDECODE', '1');

    const result = await lilcaddie(...argv);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/agent/i);
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'approvers.json'))).toBe(
      false
    );
  });
});
