import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {ZodError} from 'zod';

import {isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, thrownBy, writeFixture} from '@lilcaddie/testing';

import {
  postMessage,
  readMessages,
  recentMessages,
} from '../project/message_log.js';
import {openRecord} from '../project/record.js';
import {MAX_MESSAGE_CHARS, MESSAGE_EVENT} from './messages.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-messages-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

describe('agent messages', () => {
  it('records a message as one ledger event and returns its number', () => {
    const sent = postMessage(
      root,
      {from: 'orchestrator', to: 'codex', body: 'Review the parser.'},
      'test'
    );

    const record = openRecord(root);
    try {
      const page = record.queryLedger({kind: MESSAGE_EVENT});
      expect(page.events).toHaveLength(1);
      expect(page.events[0]?.seq).toBe(sent.seq);
      expect(page.events[0]?.actor).toBe('test');
      expect(sent.sentBy).toBe('test');
      expect(page.events[0]?.payload).toEqual({
        from: 'orchestrator',
        to: 'codex',
        body: 'Review the parser.',
      });
      expect(record.verifyLedger().ok).toBe(true);
    } finally {
      record.close();
    }
  });

  it('takes a secret out of a message before it is kept', () => {
    const token = ['gh', 'p_', 'a1B2'.repeat(9)].join('');

    const sent = postMessage(
      root,
      {from: 'orchestrator', to: 'codex', body: `Push with ${token}.`},
      'test'
    );

    expect(sent.body).toBe('Push with [redacted:github-token].');
    expect(JSON.stringify(recentMessages(root))).not.toContain(token);
  });

  it('reads messages oldest first, and on from the last one read', () => {
    const first = postMessage(
      root,
      {from: 'a', to: 'b', body: 'one', contextId: 'ctx-1'},
      'test'
    );
    const second = postMessage(
      root,
      {from: 'b', to: 'a', body: 'two', replyTo: first.seq},
      'test'
    );

    expect(readMessages(root).map(message => message.body)).toEqual([
      'one',
      'two',
    ]);
    expect(readMessages(root, {after: first.seq})).toEqual([second]);
    expect(readMessages(root, {after: second.seq})).toEqual([]);
  });

  it('reads the newest messages first, as many as asked for', () => {
    postMessage(root, {from: 'a', to: 'b', body: 'one'}, 'test');
    postMessage(root, {from: 'b', to: 'a', body: 'two'}, 'test');
    postMessage(root, {from: 'a', to: 'c', body: 'three'}, 'test');

    expect(recentMessages(root).map(message => message.body)).toEqual([
      'three',
      'two',
      'one',
    ]);
    expect(recentMessages(root, 2).map(message => message.body)).toEqual([
      'three',
      'two',
    ]);
  });

  it('narrows to the messages for one agent', () => {
    postMessage(root, {from: 'a', to: 'b', body: 'for b'}, 'test');
    postMessage(root, {from: 'a', to: 'c', body: 'for c'}, 'test');

    expect(readMessages(root, {to: 'c'}).map(message => message.body)).toEqual([
      'for c',
    ]);
  });

  it('refuses a message that is not one, and records nothing', () => {
    const tooLong = thrownBy(() =>
      postMessage(
        root,
        {from: 'a', to: 'b', body: 'x'.repeat(MAX_MESSAGE_CHARS + 1)},
        'test'
      )
    );
    const badName = thrownBy(() =>
      postMessage(root, {from: 'A B', to: 'b', body: 'hello'}, 'test')
    );

    expect(tooLong).toBeInstanceOf(ZodError);
    expect(badName).toBeInstanceOf(ZodError);
    expect(readMessages(root)).toEqual([]);
  });

  it('refuses an `after` that is not a whole number', () => {
    const refused = thrownBy(() => readMessages(root, {after: Number.NaN}));

    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
  });

  it('says there is no project when there is none', () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-none-'));
    try {
      const refused = thrownBy(() =>
        postMessage(elsewhere, {from: 'a', to: 'b', body: 'hello'}, 'test')
      );

      expect(isLilCaddieError(refused, 'E_NOT_INITIALIZED')).toBe(true);
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });
});
