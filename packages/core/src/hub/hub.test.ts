import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {
  clearLilCaddieEnv,
  fileLinksCanBeMade,
  writeFixture,
} from '@lilcaddie/testing';

import type {AgentMessage} from '../agent/messages.js';
import {readMessages} from '../project/message_log.js';
import {openRecord} from '../project/record.js';
import {
  hubHealth,
  sendMessage,
  subscribeMessages,
  type Subscription,
} from './client.js';
import {hubEndpoint, readHubInfo, writeHubInfo} from './endpoint.js';
import {MAX_REFUSALS_RECORDED} from './refusals.js';
import {startHub, type Hub} from './server.js';
import {HUB_PATHS} from './wire.js';

const ARRIVAL_TIMEOUT_MS = 5_000;

let root: string;
let hub: Hub | undefined;
let subscriptions: Subscription[];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hub-'));
  clearLilCaddieEnv();
  subscriptions = [];
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(async () => {
  for (const subscription of subscriptions) subscription.close();
  await hub?.close();
  hub = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

async function start(): Promise<Hub> {
  hub = await startHub({cwd: root});
  return hub;
}

async function listen(
  to: string,
  after?: number
): Promise<{
  readonly received: AgentMessage[];
  arrived(count: number): Promise<void>;
  readonly subscription: Subscription;
}> {
  const received: AgentMessage[] = [];
  let check: () => void = () => undefined;
  const subscription = await subscribeMessages(root, {
    to,
    after,
    onMessage: message => {
      received.push(message);
      check();
    },
  });
  subscriptions.push(subscription);
  return {
    received,
    subscription,
    arrived: count =>
      new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(
            new Error(
              `Expected ${count} messages, got ${received.length} in ${ARRIVAL_TIMEOUT_MS} ms.`
            )
          );
        }, ARRIVAL_TIMEOUT_MS);
        check = () => {
          if (received.length < count) return;
          clearTimeout(timer);
          resolve();
        };
        check();
      }),
  };
}

const send = (to: string, body: string, from = 'orchestrator') =>
  sendMessage(root, {from, to, body}, 'test');

describe('the hub', () => {
  it('records a message and hands it to a subscriber of its name at once', async () => {
    await start();
    const codex = await listen('codex');

    const sent = await send('codex', 'Review the parser.');
    await codex.arrived(1);

    expect(sent.delivered).toBe(1);
    expect(codex.received).toEqual([sent.message]);
    expect(readMessages(root)).toEqual([sent.message]);
  });

  it('reaches only the subscribers of that name, and those of every name', async () => {
    await start();
    const codex = await listen('codex');
    const claude = await listen('claude');
    const everything = await listen('*');

    const sent = await send('codex', 'For codex.');
    const other = await send('claude', 'For claude.');
    await everything.arrived(2);
    await codex.arrived(1);
    await claude.arrived(1);

    expect(sent.delivered).toBe(2);
    expect(codex.received.map(message => message.body)).toEqual(['For codex.']);
    expect(claude.received.map(message => message.body)).toEqual([
      'For claude.',
    ]);
    expect(everything.received).toEqual([sent.message, other.message]);
  });

  it('sends what a listener missed, in order, then what is new, none of it twice', async () => {
    await start();
    const first = await send('codex', 'one');
    const second = await send('codex', 'two');
    await send('claude', 'not for codex');

    const codex = await listen('codex', 0);
    const third = await send('codex', 'three');
    await codex.arrived(3);

    expect(first.delivered).toBe(0);
    expect(codex.received).toEqual([
      first.message,
      second.message,
      third.message,
    ]);
  });

  it('resumes after the last message a listener saw', async () => {
    await start();
    const first = await send('codex', 'one');
    const second = await send('codex', 'two');

    const codex = await listen('codex', first.message.seq);
    await codex.arrived(1);

    expect(codex.received).toEqual([second.message]);
  });

  it('sends nothing from before to a listener that did not ask for it', async () => {
    await start();
    await send('codex', 'earlier');

    const codex = await listen('codex');
    const later = await send('codex', 'later');
    await codex.arrived(1);

    expect(codex.received).toEqual([later.message]);
  });

  it('says how it is doing, and stops being found once it is closed', async () => {
    const started = await start();
    await listen('codex');

    const health = await hubHealth(root);
    expect(health?.pid).toBe(process.pid);
    expect(health?.subscribers).toBe(1);
    expect(readHubInfo(root)?.endpoint).toBe(started.endpoint);

    await started.close();

    expect(readHubInfo(root)).toBeNull();
    expect(await hubHealth(root)).toBeNull();
  });

  it('ends a listener’s stream when it closes', async () => {
    const started = await start();
    const codex = await listen('codex');

    await started.close();

    await expect(codex.subscription.closed).resolves.toBeUndefined();
  });

  it('refuses a second hub for the same project, and the first carries on', async () => {
    await start();

    const refused: unknown = await startHub({cwd: root}).catch(
      (error: unknown) => error
    );

    expect(isLilCaddieError(refused, 'E_CONCURRENT')).toBe(true);
    expect((await send('codex', 'still here')).delivered).toBe(0);
    expect(await hubHealth(root)).not.toBeNull();
  });

  it('answers nothing to a request without its token', async () => {
    const started = await start();

    const status = await new Promise<number>((resolve, reject) => {
      const request = http.request(
        {
          socketPath: started.endpoint,
          path: HUB_PATHS.health,
          headers: {authorization: 'Bearer not-the-token'},
        },
        response => {
          response.resume();
          resolve(response.statusCode ?? 0);
        }
      );
      request.on('error', reject);
      request.end();
    });

    expect(status).toBe(401);
  });

  it('records which interface sent a message, as it would without a hub', async () => {
    await start();

    const sent = await sendMessage(
      root,
      {from: 'codex', to: 'claude', body: 'hello'},
      'mcp:codex-cli'
    );

    expect(sent.message.sentBy).toBe('mcp:codex-cli');
    expect(readMessages(root)[0]?.sentBy).toBe('mcp:codex-cli');
  });

  it('records a sender that does not name itself as unnamed', async () => {
    const started = await start();
    const token = readHubInfo(root)?.token ?? '';

    await new Promise<void>((resolve, reject) => {
      const request = http.request(
        {
          socketPath: started.endpoint,
          method: 'POST',
          path: HUB_PATHS.messages,
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
          },
        },
        response => {
          response.resume();
          response.on('end', resolve);
        }
      );
      request.on('error', reject);
      request.end(JSON.stringify({from: 'codex', to: 'claude', body: 'hi'}));
    });

    expect(readMessages(root)[0]?.sentBy).toBe('hub:unnamed');
  });

  it('refuses a message that is not one, and records nothing', async () => {
    await start();

    const refused: unknown = await sendMessage(
      root,
      {from: 'Not A Name', to: 'codex', body: 'hello'},
      'test'
    ).catch((error: unknown) => error);

    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(readMessages(root)).toEqual([]);
  });

  it('refuses a subscription to something that is not a name', async () => {
    await start();

    const refused: unknown = await subscribeMessages(root, {
      to: 'Not A Name',
      onMessage: () => undefined,
    }).catch((error: unknown) => error);

    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('without a hub', () => {
  it('still records a message, and says nobody was told', async () => {
    const sent = await send('codex', 'Nobody is listening.');

    expect(sent.delivered).toBeNull();
    expect(readMessages(root)).toEqual([sent.message]);
  });

  it('treats a note with nothing behind it as no hub', async () => {
    const started = await start();
    const left = readHubInfo(root);
    await started.close();
    hub = undefined;
    expect(left).not.toBeNull();
    if (left !== null) writeHubInfo(root, left);

    expect(await hubHealth(root)).toBeNull();
    expect((await send('codex', 'hello')).delivered).toBeNull();
  });

  it('treats a note that names somewhere else to listen as no hub, and sends its token nowhere', async () => {
    const started = await start();
    const left = readHubInfo(root);
    expect(left).not.toBeNull();
    if (left === null) return;
    writeHubInfo(root, {...left, endpoint: `${left.endpoint}-other`});

    expect(readHubInfo(root)).toBeNull();
    expect(await hubHealth(root)).toBeNull();
    const sent = await send('codex', 'hello');
    expect(sent.delivered).toBeNull();
    expect(readMessages(root)).toEqual([sent.message]);
    await started.close();
    hub = undefined;
  });

  it('records a call that came without its token, and only so many of them', async () => {
    await start();
    const left = readHubInfo(root);
    if (left === null) throw new Error('The hub left no note.');
    writeHubInfo(root, {...left, token: 'not-the-token'});
    for (let call = 0; call < MAX_REFUSALS_RECORDED + 5; call += 1) {
      expect(await hubHealth(root)).toBeNull();
    }
    writeHubInfo(root, left);

    const record = openRecord(root);
    try {
      const refusals = record
        .activity({limit: 200})
        .filter(row => row.name === 'hub:refused');
      expect(refusals).toHaveLength(MAX_REFUSALS_RECORDED);
      expect(refusals.every(row => !row.ok)).toBe(true);
    } finally {
      record.close();
    }
  });

  it('says to start one when asked to listen', async () => {
    const refused: unknown = await subscribeMessages(root, {
      to: 'codex',
      onMessage: () => undefined,
    }).catch((error: unknown) => error);

    expect(isLilCaddieError(refused, 'E_NOT_ACTIVE')).toBe(true);
  });

  it('starts after a hub that left its note behind', async () => {
    const started = await start();
    const left = readHubInfo(root);
    await started.close();
    if (left !== null) writeHubInfo(root, left);

    const codex = await (async () => {
      await start();
      return listen('codex');
    })();
    const sent = await send('codex', 'after a restart');
    await codex.arrived(1);

    expect(sent.delivered).toBe(1);
  });
});

describe('the note a hub leaves', () => {
  const NOTE = '.lilcaddie/state/hub.json';
  const MAX_NOTE_BYTES = 65_536;
  const info = () => ({
    pid: 1234,
    endpoint: hubEndpoint(root),
    token: 'not-a-real-token',
    startedAt: '2026-12-24T10:00:00.000Z',
  });

  it('is read up to 64 KB', () => {
    // Arrange
    writeFixture(root, NOTE, JSON.stringify(info()).padEnd(MAX_NOTE_BYTES));

    // Act
    const read = readHubInfo(root);

    // Assert
    expect(read).toEqual(info());
  });

  it('counts as none where it is larger than 64 KB', () => {
    // Arrange
    writeFixture(root, NOTE, JSON.stringify(info()).padEnd(MAX_NOTE_BYTES + 1));

    // Act
    const read = readHubInfo(root);

    // Assert
    expect(read).toBeNull();
  });

  it('counts as none where a folder stands in its place', () => {
    // Arrange
    fs.mkdirSync(path.join(root, NOTE), {recursive: true});

    // Act
    const read = readHubInfo(root);

    // Assert
    expect(read).toBeNull();
  });

  it.runIf(fileLinksCanBeMade())('counts as none where it is a link', () => {
    // Arrange
    writeFixture(root, 'elsewhere.json', info());
    fs.mkdirSync(path.join(root, '.lilcaddie/state'), {recursive: true});
    fs.symlinkSync(
      path.join(root, 'elsewhere.json'),
      path.join(root, NOTE),
      'file'
    );

    // Act
    const read = readHubInfo(root);

    // Assert
    expect(read).toBeNull();
  });
});
