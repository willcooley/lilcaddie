import {describe, expect, it} from 'vitest';

import type {AgentMessage} from '../agent/messages.js';

import {ALL_TOPICS, Bus} from './bus.js';

const message = (seq: number, to: string): AgentMessage => ({
  seq,
  from: 'sender',
  to,
  body: `message ${seq}`,
  createdAt: '2026-01-01T00:00:00.000Z',
  sentBy: 'test',
});

describe('Bus', () => {
  it('hands a message to the listeners of the name it is for, before publish returns', () => {
    const bus = new Bus();
    const received: number[] = [];
    bus.subscribe('codex', sent => received.push(sent.seq));
    bus.subscribe('claude', sent => received.push(-sent.seq));

    const delivered = bus.publish(message(1, 'codex'));

    expect(received).toEqual([1]);
    expect(delivered).toBe(1);
  });

  it('hands every message to a listener of all topics', () => {
    const bus = new Bus();
    const received: string[] = [];
    bus.subscribe(ALL_TOPICS, sent => received.push(sent.to));

    bus.publish(message(1, 'codex'));
    bus.publish(message(2, 'claude'));

    expect(received).toEqual(['codex', 'claude']);
  });

  it('stops handing messages to a listener that unsubscribed', () => {
    const bus = new Bus();
    const received: number[] = [];
    const unsubscribe = bus.subscribe('codex', sent => received.push(sent.seq));

    bus.publish(message(1, 'codex'));
    unsubscribe();
    unsubscribe();
    const delivered = bus.publish(message(2, 'codex'));

    expect(received).toEqual([1]);
    expect(delivered).toBe(0);
    expect(bus.size).toBe(0);
  });

  it('drops a listener that throws and still reaches the others', () => {
    const bus = new Bus();
    const received: number[] = [];
    bus.subscribe('codex', () => {
      throw new Error('broken subscriber');
    });
    bus.subscribe('codex', sent => received.push(sent.seq));

    const first = bus.publish(message(1, 'codex'));
    const second = bus.publish(message(2, 'codex'));

    expect(received).toEqual([1, 2]);
    expect(first).toBe(1);
    expect(second).toBe(1);
    expect(bus.size).toBe(1);
  });
});
