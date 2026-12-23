import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {
  HELD_FILE,
  NOTIFY_FILE,
  TEST_NOTICE_LINE,
  beat,
  examineNotifySetting,
  heldLine,
  isQuiet,
  noticeLine,
  noticeLink,
  notify,
  readNotifySetting,
  sendHeld,
  sendTestNotice,
  type RunNotice,
} from './notify.js';

let home: string;

const NOTICE: RunNotice = {
  event: 'waiting',
  project: 'shop',
  loop: 'change',
  run: 'r_1',
};

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-notify-'));
  clearLilCaddieEnv();
  vi.stubEnv('LILCADDIE_HOME', home);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  fs.rmSync(home, {recursive: true, force: true});
});

function setting(value: unknown): void {
  fs.writeFileSync(path.join(home, NOTIFY_FILE), JSON.stringify(value));
}

interface Call {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

function network(answer: () => Promise<Response>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({url, init});
    return answer();
  });
  return calls;
}

describe('where a notice may go', () => {
  it('is https anywhere, or http on this machine only', () => {
    // Arrange
    const addresses = [
      'https://ntfy.sh/my-topic',
      'http://127.0.0.1:8080/hook',
      'http://localhost/hook',
      'http://example.com/hook',
      'file:///etc/passwd',
      'not an address',
    ];

    // Act
    const problems = addresses.map(url => {
      setting({url});
      return examineNotifySetting().problem;
    });

    // Assert
    expect(problems).toEqual([
      null,
      null,
      null,
      'address',
      'address',
      'address',
    ]);
  });

  it('is read from the directory that is the person’s own, and is nothing when unusable', () => {
    expect(readNotifySetting()).toBeNull();

    setting({url: 'https://ntfy.sh/my-topic'});
    expect(readNotifySetting()).toEqual({
      url: 'https://ntfy.sh/my-topic',
      on: ['waiting', 'completed', 'failed', 'stalled', 'limit'],
    });

    setting({url: 'http://example.com/hook'});
    expect(readNotifySetting()).toBeNull();
    setting({url: 'https://ntfy.sh/my-topic', extra: true});
    expect(readNotifySetting()).toBeNull();
    fs.writeFileSync(path.join(home, NOTIFY_FILE), '{not json');
    expect(readNotifySetting()).toBeNull();
  });

  it('says why a file is not used, for whoever checks the setup', () => {
    expect(examineNotifySetting().problem).toBe('missing');
    fs.writeFileSync(path.join(home, NOTIFY_FILE), '{not json');
    expect(examineNotifySetting().problem).toBe('unreadable');
    setting({
      url: 'https://ntfy.sh/my-topic',
      quiet: {from: '25:00', to: '07:00'},
    });
    expect(examineNotifySetting().problem).toBe('invalid');
    setting({url: 'http://example.com/hook'});
    expect(examineNotifySetting().problem).toBe('address');
    setting({url: 'https://ntfy.sh/my-topic'});
    expect(examineNotifySetting().problem).toBeNull();
  });

  it('leaves out a heartbeat that would be asked for in the clear', () => {
    setting({
      url: 'https://ntfy.sh/my-topic',
      heartbeat: 'http://example.com/ping',
    });
    expect(readNotifySetting()?.heartbeat).toBeUndefined();
  });
});

describe('sending a notice', () => {
  it('posts one line that names the run and nothing of the work', async () => {
    setting({url: 'https://ntfy.sh/my-topic'});
    const calls = network(() => Promise.resolve(new Response('ok')));

    expect(await notify(NOTICE)).toBe(true);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://ntfy.sh/my-topic');
    expect(calls[0]?.init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      body: 'lilcaddie: shop is waiting on you (change, r_1).',
    });
    expect(noticeLine({...NOTICE, event: 'completed'})).toBe(
      'lilcaddie: shop finished a run (change, r_1).'
    );
  });

  it('ends with a link to the run when the person says where their viewer is', async () => {
    setting({
      url: 'https://ntfy.sh/my-topic',
      viewer: 'https://box.tailnet.ts.net/?key=never-sent#/runs',
    });
    const calls = network(() => Promise.resolve(new Response('ok')));

    expect(await notify(NOTICE)).toBe(true);

    const link = 'https://box.tailnet.ts.net/#/runs/r_1';
    expect(calls[0]?.init).toMatchObject({
      body: `lilcaddie: shop is waiting on you (change, r_1). ${link}`,
      headers: {click: link},
    });
  });

  it('links a notice that is about no run to what is waiting', async () => {
    setting({url: 'https://ntfy.sh/my-topic', viewer: 'https://box.ts.net/'});
    const calls = network(() => Promise.resolve(new Response('ok')));

    expect(
      await notify({
        event: 'limit',
        harness: 'claude',
        window: '5-hour',
        used: 83.4,
        resetsAt: '2026-11-30T18:00:00.000Z',
      })
    ).toBe(true);

    expect(calls[0]?.init).toMatchObject({
      body: 'lilcaddie: claude has used 83% of its 5-hour limit, which starts again at 2026-11-30T18:00:00.000Z. https://box.ts.net/#/inbox',
    });
  });

  it('leaves out a link that would be sent in the clear, and still sends the notice', async () => {
    setting({url: 'https://ntfy.sh/my-topic', viewer: 'http://box.lan:4747/'});
    const read = readNotifySetting();
    expect(read).not.toBeNull();
    if (read === null) return;
    expect(noticeLink(read)).toBeNull();
    const calls = network(() => Promise.resolve(new Response('ok')));

    expect(await notify(NOTICE)).toBe(true);

    expect(calls[0]?.init).toMatchObject({
      body: 'lilcaddie: shop is waiting on you (change, r_1).',
    });
  });

  it('sends nothing when nobody asked, or not for this kind', async () => {
    const calls = network(() => Promise.resolve(new Response('ok')));

    expect(await notify(NOTICE)).toBe(false);
    setting({url: 'https://ntfy.sh/my-topic', on: ['failed']});
    expect(await notify(NOTICE)).toBe(false);

    expect(calls).toEqual([]);
  });

  it('fails open: an address that refuses or cannot be reached is only not sent', async () => {
    setting({url: 'https://ntfy.sh/my-topic'});

    network(() => Promise.resolve(new Response('no', {status: 500})));
    expect(await notify(NOTICE)).toBe(false);

    network(() => Promise.reject(new Error('unreachable')));
    expect(await notify(NOTICE)).toBe(false);
  });
});

describe('quiet hours', () => {
  function clock(hours: number): void {
    vi.useFakeTimers({toFake: ['Date']});
    vi.setSystemTime(new Date(2026, 10, 30, hours, 0));
  }
  const QUIET = {
    url: 'https://ntfy.sh/my-topic',
    quiet: {from: '22:00', to: '07:00'},
  };

  it('run past midnight as they are meant', () => {
    setting(QUIET);
    const read = readNotifySetting();
    expect(read).not.toBeNull();
    if (read === null) return;
    const at = (hours: number): string =>
      new Date(2026, 10, 30, hours, 30).toISOString();
    expect(isQuiet(read, at(23))).toBe(true);
    expect(isQuiet(read, at(3))).toBe(true);
    expect(isQuiet(read, at(7))).toBe(false);
    expect(isQuiet(read, at(12))).toBe(false);
    expect(isQuiet({...read, quiet: {from: '09:00', to: '09:00'}}, at(9))).toBe(
      false
    );
  });

  it('hold a notice back, and send a count of what was held with the next one', async () => {
    setting(QUIET);
    const calls = network(() => Promise.resolve(new Response('ok')));

    clock(23);
    expect(await notify(NOTICE)).toBe(false);
    expect(await notify(NOTICE)).toBe(false);
    expect(await notify({...NOTICE, event: 'completed'})).toBe(false);
    expect(calls).toEqual([]);
    expect(await sendHeld()).toBe(false);

    clock(8);
    expect(await notify({...NOTICE, event: 'failed'})).toBe(true);

    expect(calls.map(call => call.init?.body)).toEqual([
      'lilcaddie: while it was quiet: 2 waiting on you, 1 finished.',
      'lilcaddie: shop has a run that did not finish (change, r_1).',
    ]);
    expect(fs.existsSync(path.join(home, HELD_FILE))).toBe(false);
    expect(await sendHeld()).toBe(false);
  });

  it('count kinds only, and say nothing when nothing was held', () => {
    expect(heldLine([])).toBeNull();
    expect(heldLine(['stalled', 'limit', 'stalled'])).toBe(
      'lilcaddie: while it was quiet: 2 stalled, 1 close to a usage limit.'
    );
  });

  it('do not hold a test notice, which a person at the keyboard asked for', async () => {
    setting({...QUIET, on: ['failed']});
    const calls = network(() => Promise.resolve(new Response('ok')));
    clock(23);
    const read = readNotifySetting();
    expect(read).not.toBeNull();
    if (read === null) return;

    expect(await sendTestNotice(read)).toBe(true);

    expect(calls[0]?.init).toMatchObject({body: TEST_NOTICE_LINE});
  });
});

describe('a heartbeat', () => {
  it('asks for the address the person gave, with nothing in the request', async () => {
    setting({
      url: 'https://ntfy.sh/my-topic',
      heartbeat: 'https://hc.example/ping/abc',
    });
    const calls = network(() => Promise.resolve(new Response('ok')));

    expect(await beat()).toBe(true);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://hc.example/ping/abc');
    expect(calls[0]?.init).toMatchObject({method: 'GET', redirect: 'error'});
    expect(calls[0]?.init?.body).toBeUndefined();
  });

  it('is not sent where none was given, and fails open', async () => {
    setting({url: 'https://ntfy.sh/my-topic'});
    const calls = network(() => Promise.resolve(new Response('ok')));
    expect(await beat()).toBe(false);
    expect(calls).toEqual([]);

    setting({
      url: 'https://ntfy.sh/my-topic',
      heartbeat: 'https://hc.example/ping/abc',
    });
    network(() => Promise.reject(new Error('unreachable')));
    expect(await beat()).toBe(false);
  });
});
