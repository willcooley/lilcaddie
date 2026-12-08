import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {findProjectRoot, resolveStoreFile} from '../project/locate.js';
import {postMessage, takeMessages} from '../project/message_log.js';
import {openRecord} from '../project/record.js';
import {openStore} from '../store/store.js';
import {DELIVERY_ACTIVITY, MAX_DELIVERED, takeUndelivered} from './delivery.js';
import {recordMessage} from './messages.js';
import {sessionAgentName} from './identity.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-delivery-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const send = (to: string, body: string) =>
  postMessage(root, {from: 'orchestrator', to, body}, 'test');

const take = (
  agent: string,
  session: string | null,
  via = 'post-tool',
  consecutiveLimit?: number
) =>
  takeMessages(root, {agent, session, via, consecutiveLimit}, 'test').map(
    message => message.body
  );

function deliveries(): number {
  const record = openRecord(root);
  try {
    return record.activity({name: DELIVERY_ACTIVITY, limit: 500}).length;
  } finally {
    record.close();
  }
}

describe('handing a session its messages', () => {
  it('hands over what was sent to its agent, once', () => {
    send('codex', 'one');
    send('claude', 'not for codex');
    send('codex', 'two');

    expect(take('codex', 's1')).toEqual(['one', 'two']);
    expect(take('codex', 's1')).toEqual([]);

    send('codex', 'three');
    expect(take('codex', 's1')).toEqual(['three']);
  });

  it('records a delivery only when something was handed over', () => {
    expect(take('codex', 's1')).toEqual([]);
    expect(deliveries()).toBe(0);

    send('codex', 'one');
    take('codex', 's1');
    take('codex', 's1');

    expect(deliveries()).toBe(1);
  });

  it('hands each message to one session of a name, the first that asks, so two do not both act on it', () => {
    send('codex', 'one');
    expect(take('codex', 's1')).toEqual(['one']);

    send('codex', 'two');
    expect(take('codex', 's2')).toEqual(['two']);
    expect(take('codex', 's1')).toEqual([]);

    send('codex', 'three');
    expect(take('codex', 's1')).toEqual(['three']);
    expect(take('codex', 's2')).toEqual([]);
  });

  it('starts a new session where the last one of that name got to', () => {
    send('codex', 'seen by the first session');
    take('codex', 's1');
    send('codex', 'arrived while nobody was there');

    expect(take('codex', 's2')).toEqual(['arrived while nobody was there']);
  });

  it('hands over a bounded number at a time, oldest first, and the rest next time', () => {
    for (let index = 0; index < MAX_DELIVERED + 2; index++) {
      send('codex', `message ${index}`);
    }

    const first = take('codex', 's1');
    const second = take('codex', 's1');

    expect(first).toHaveLength(MAX_DELIVERED);
    expect(first[0]).toBe('message 0');
    expect(second).toEqual([
      `message ${MAX_DELIVERED}`,
      `message ${MAX_DELIVERED + 1}`,
    ]);
  });

  it('stops delivering one way after that many in a row, until another way delivers', () => {
    send('codex', 'one');
    expect(take('codex', 's1', 'stop', 2)).toEqual(['one']);
    send('codex', 'two');
    expect(take('codex', 's1', 'stop', 2)).toEqual(['two']);
    send('codex', 'three');

    expect(take('codex', 's1', 'stop', 2)).toEqual([]);
    expect(take('codex', 's1', 'post-tool')).toEqual(['three']);

    send('codex', 'four');
    expect(take('codex', 's1', 'stop', 2)).toEqual(['four']);
  });

  it('finds where an agent got to however many deliveries to others came since', () => {
    send('codex', 'old');
    expect(take('codex', 'quiet')).toEqual(['old']);
    const store = openStore(resolveStoreFile(findProjectRoot(root)));
    try {
      store.write(tx => {
        for (let one = 0; one < 350; one++) {
          recordMessage(
            tx,
            {from: 'orchestrator', to: 'claude', body: `busy ${one}`},
            'test'
          );
          takeUndelivered(
            tx,
            {agent: 'claude', session: 'busy', via: 'post-tool'},
            'test'
          );
        }
      });
    } finally {
      store.close();
    }
    send('codex', 'new');

    expect(take('codex', 'quiet')).toEqual(['new']);
    expect(take('codex', 'another')).toEqual([]);
    expect(deliveries()).toBe(352);
  });
});

describe('sessionAgentName', () => {
  it('is the harness id, whether given it or an MCP client name that holds it', () => {
    expect(sessionAgentName('claude')).toBe('claude');
    expect(sessionAgentName('claude-code')).toBe('claude');
    expect(sessionAgentName('Codex MCP Client')).toBe('codex');
    expect(sessionAgentName('gemini-cli-mcp-client')).toBe('gemini');
  });

  it('makes a name of anything else', () => {
    expect(sessionAgentName('My Editor 2')).toBe('my-editor-2');
    expect(sessionAgentName('***')).toBe('agent');
  });

  it('is what LILCADDIE_AGENT says, when that is a name', () => {
    vi.stubEnv(ENV.agent, 'claude:reviewer');
    expect(sessionAgentName('claude')).toBe('claude:reviewer');

    vi.stubEnv(ENV.agent, 'Not A Name');
    expect(sessionAgentName('claude')).toBe('claude');
  });
});
