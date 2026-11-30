import {generateKeyPairSync} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, userDirectory} from '@looprig/shared';
import {
  allowLongTests,
  clearLooprigEnv,
  stubHome,
  writeFixture,
  standInSandbox,
} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-device-'));
  clearLooprigEnv();
  home = stubHome();
  writeFixture(root, '.looprig/loops/ship.json', {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);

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
    fs.readFileSync(path.join(root, '.looprig', 'approvers.json'), 'utf8')
  );

describe('looprig device', () => {
  it('enrolls a passkey that was made, once the person confirms it', async () => {
    passkeyWaiting('phone');

    const confirmed = await looprig('device', 'confirm', 'phone');

    expect(confirmed.code).toBe(EXIT_OK);
    expect(confirmed.out).toMatch(
      /Enrolled the device "phone" \(key [0-9a-f]{16}, for https:\/\/box\.tailnet\.ts\.net\)/
    );
    expect(confirmed.out).toMatch(/looprig trust/);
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
    const again = await looprig('device', 'confirm', 'phone');
    expect(again.code).toBe(EXIT_ERROR);
    expect(again.err).toMatch(/No passkey is waiting for "phone"/);
  });

  it('throws a waiting passkey away when asked, and enrolls nothing', async () => {
    passkeyWaiting('phone');

    const forgotten = await looprig('device', 'confirm', 'phone', '--forget');

    expect(forgotten.code).toBe(EXIT_OK);
    expect(forgotten.out).toMatch(/Threw away/);
    expect(fs.existsSync(path.join(root, '.looprig', 'approvers.json'))).toBe(
      false
    );
  });

  it('approves from a device only where the record is kept in the sandbox', async () => {
    const none = await looprig('device', 'approve');
    expect(none.code).toBe(EXIT_ERROR);
    expect(none.err).toMatch(/No device is enrolled in this project/);

    passkeyWaiting('phone');
    await looprig('device', 'confirm', 'phone');

    const here = await looprig('device', 'approve');
    expect(here.code).toBe(EXIT_ERROR);
    expect(here.err).toMatch(
      /a device approves only where this repository keeps its record in the sandbox/
    );
    expect(here.err).toMatch(/looprig sandbox on/);
  });

  it('keeps a page open only where the record is kept in the sandbox, and only for a time', async () => {
    const none = await looprig('device', 'listen');
    expect(none.code).toBe(EXIT_ERROR);
    expect(none.err).toMatch(/No device is enrolled in this project/);

    passkeyWaiting('phone');
    await looprig('device', 'confirm', 'phone');

    const long = await looprig('device', 'listen', '--hours', '25');
    expect(long.code).toBe(EXIT_ERROR);
    expect(long.err).toMatch(/--hours is at most 24/);

    const here = await looprig('device', 'listen');
    expect(here.code).toBe(EXIT_ERROR);
    expect(here.err).toMatch(
      /a device approves only where this repository keeps its record in the sandbox/
    );
  });

  it('hands the page to the looprig in the sandbox, with its hours and its names', async () => {
    passkeyWaiting('phone');
    await looprig('device', 'confirm', 'phone');
    writeFixture(root, '.looprig/sandbox.json', {state: 'volume'});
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
    const result = await looprig('device', 'listen');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Refusing to keep a page open/);
  });

  it('serves nothing in the sandbox when there is no run to approve', async () => {
    passkeyWaiting('phone');
    await looprig('device', 'confirm', 'phone');
    standInSandbox();
    vi.stubEnv(ENV.sandboxHuman, '1');

    const result = await looprig('device', 'approve', '--port', '4799');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/no current run/i);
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
    const result = await looprig(...argv);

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

    const result = await looprig(...argv);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/agent/i);
    expect(fs.existsSync(path.join(root, '.looprig', 'approvers.json'))).toBe(
      false
    );
  });
});
