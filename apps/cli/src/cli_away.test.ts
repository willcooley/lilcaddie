import {generateKeyPairSync} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {enrollDevice} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-away-'));
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-away-home-'));
  clearLilCaddieEnv();
  vi.stubEnv('LILCADDIE_HOME', home);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

function notifyFile(value: unknown): void {
  fs.writeFileSync(path.join(home, 'notify.json'), JSON.stringify(value));
}

function network(ok = true): Array<{url: string; body: unknown}> {
  const calls: Array<{url: string; body: unknown}> = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({url, body: init?.body});
    return Promise.resolve(new Response('', {status: ok ? 200 : 500}));
  });
  return calls;
}

/** A repository whose run waits for a person, with a device enrolled on a page at `origin`. */
function waitsWithDevice(origin: string): void {
  writeFixture(root, '.lilcaddie/loops/ship.json', {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  });
  enrollDevice(path.join(root, '.lilcaddie'), {
    name: 'phone',
    publicKey: generateKeyPairSync('ec', {namedCurve: 'P-256'})
      .publicKey.export({type: 'spki', format: 'pem'})
      .toString(),
    device: {
      credentialId: 'Y3JlZGVudGlhbC0wMDAx',
      rpId: new URL(origin).hostname,
      origin,
    },
  });
}

describe('doctor --away', () => {
  it('says a phone enrolled on the website’s page can answer from the chat, with no sandbox', async () => {
    // Arrange
    waitsWithDevice('https://willcooley.github.io');

    // Act
    const result = await lilcaddie('doctor', '--away');

    // Assert
    expect(result.out).toMatch(/✓ .*from phone.*lilcaddie device link/);
    expect(result.out).toMatch(/A run itself only in a git repository/);
    expect(result.out).not.toMatch(/waits for a terminal on this machine/);
  });

  it('does not say it of a device enrolled on a page this computer served', async () => {
    // Arrange
    waitsWithDevice('https://box.tailnet.ts.net');

    // Act
    const result = await lilcaddie('doctor', '--away');

    // Assert
    expect(result.out).toMatch(/waits for a terminal on this machine/);
    expect(result.out).not.toMatch(/lilcaddie device link/);
  });

  it('says how to enroll a phone where no device is enrolled', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });

    // Act
    const result = await lilcaddie('doctor', '--away');

    // Assert
    expect(result.out).toMatch(/lilcaddie device add phone --site/);
  });

  it('says what is missing for a person who has set nothing up, and counts none of it a problem', async () => {
    writeFixture(root, '.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });

    const result = await lilcaddie('doctor', '--away');

    expect(result.out).toMatch(/· No notices: nothing tells you/);
    expect(result.out).toMatch(/→ Write .*notify\.json/);
    expect(result.out).toMatch(/· The viewer makes a new key each time/);
    expect(result.out).toMatch(/· No usage limit has been read/);
    expect(result.out).toMatch(/waits for a terminal on this machine/);
    expect(result.out).toMatch(/does not keep this machine awake/);
    expect(result.out).toMatch(/Nothing needs fixing\./);
    expect(result.code).toBe(EXIT_OK);
  });

  it('is left out unless asked for', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    expect((await lilcaddie('doctor')).out).not.toMatch(/notices/i);
  });

  it('names the host notices go to and never the rest of the address', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    notifyFile({
      url: 'https://ntfy.sh/a-topic-only-i-know',
      viewer: 'https://box.tailnet.ts.net/',
      heartbeat: 'https://hc.example/ping/secret-id',
      quiet: {from: '22:00', to: '07:00'},
    });
    fs.writeFileSync(path.join(home, 'viewer.key'), `${'a'.repeat(64)}\n`);

    const result = await lilcaddie('doctor', '--away');

    expect(result.out).toMatch(/✓ Notices go to ntfy\.sh, for: waiting/);
    expect(result.out).toMatch(
      /✓ A notice links to the viewer at box\.tailnet/
    );
    expect(result.out).toMatch(/✓ A heartbeat goes to hc\.example/);
    expect(result.out).toMatch(/✓ Quiet from 22:00 to 07:00/);
    expect(result.out).toMatch(/✓ The viewer’s key is kept/);
    expect(result.out).not.toContain('a-topic-only-i-know');
    expect(result.out).not.toContain('secret-id');
  });

  it('counts a notify.json that cannot be used as a problem, since the person thinks they will be told', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    notifyFile({url: 'http://example.com/hook'});

    const result = await lilcaddie('doctor', '--away');

    expect(result.out).toMatch(/✗ .*notify\.json names an address/);
    expect(result.code).toBe(EXIT_ERROR);
  });
});

describe('notify test', () => {
  it('says there is nowhere to send where the person has set none', async () => {
    const calls = network();
    const result = await lilcaddie('notify', 'test');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(/Nothing was sent: there is no notify\.json/);
    expect(calls).toEqual([]);
  });

  it('sends a line that says only that it is a test, and whether it was taken', async () => {
    notifyFile({url: 'https://ntfy.sh/a-topic', on: ['failed']});
    const calls = network();

    const sent = await lilcaddie('notify', 'test');

    expect(sent.code).toBe(EXIT_OK);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toMatch(/^lilcaddie: a test notice\./);

    network(false);
    const refused = await lilcaddie('notify', 'test');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.out).toMatch(/did not take a test notice/);
  });
});

describe('away', () => {
  beforeEach(() => {
    writeFixture(root, '.lilcaddie/loops/notes.json', {
      name: 'notes',
      phases: [{id: 'write', gates: [{type: 'evidence', kind: 'done'}]}],
    });
  });

  it('says what it rests on, looks once where nothing can wait, and writes nothing into the repository', async () => {
    const result = await lilcaddie('away', '--no-view');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/· No notices: nothing tells you/);
    expect(result.out).toMatch(/✓ Keeping watch on /);
    expect(result.out).toMatch(/looked once and ended/);
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
  });

  it('tells of an active run that has not been heard from, and asks for the heartbeat', async () => {
    notifyFile({
      url: 'https://ntfy.sh/a-topic',
      heartbeat: 'https://hc.example/ping/abc',
      stalledAfterMinutes: 5,
    });
    vi.stubEnv(ENV.now, '2026-11-30T10:00:00.000Z');
    await lilcaddie('start', 'notes', '--goal', 'Write the notes');
    vi.stubEnv(ENV.now, '2026-11-30T10:30:00.000Z');
    const calls = network();

    const result = await lilcaddie('away', '--no-view');

    expect(result.out).toMatch(
      /has not been heard from for a while: a notice was sent/
    );
    expect(calls.map(call => call.url)).toEqual([
      'https://ntfy.sh/a-topic',
      'https://hc.example/ping/abc',
    ]);
    expect(calls[0]?.body).toMatch(
      /^lilcaddie: .* has an active run that nothing has been heard from for a while \(notes, r_/
    );
    expect(String(calls[0]?.body)).not.toContain('Write the notes');
  });
});
