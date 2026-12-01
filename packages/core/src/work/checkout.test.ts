import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-checkout-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function engineAs(actor: string): Engine {
  const loop = parseLoop({name: 'work', phases: [{id: 'do'}]}, 'test');
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    actor,
  });
}

function refusal(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

const at = (time: string): void => {
  vi.stubEnv(ENV.now, `2026-01-01T${time}.000Z`);
};

const kinds = (): string[] =>
  queryEvents(store.db, {kind: 'checkout.*', limit: 200}).events.map(
    event => event.kind
  );

describe('the checkout claim', () => {
  it('is nobody’s until a session writes', () => {
    expect(engineAs('hook:claude').checkoutHolder()).toBeNull();
    expect(kinds()).toEqual([]);
  });

  it('goes to the first session to ask, and says until when', () => {
    const engine = engineAs('hook:claude');

    const answer = engine.claimCheckout('session-a', 'claude');

    expect(answer).toEqual({
      yours: true,
      holder: {
        session: 'session-a',
        harness: 'claude',
        claimedAt: '2026-01-01T00:00:00.000Z',
        renewedAt: '2026-01-01T00:00:00.000Z',
        expires: '2026-01-01T00:30:00.000Z',
      },
    });
    expect(engine.checkoutHolder()).toEqual(answer.holder);
    expect(kinds()).toEqual(['checkout.claimed']);
  });

  it('refuses a second session, names the holder and changes nothing', () => {
    const engine = engineAs('hook:claude');
    engine.claimCheckout('session-a', 'claude');

    at('00:10:00');
    const answer = engine.claimCheckout('session-b', 'codex');

    expect(answer.yours).toBe(false);
    expect(answer.holder).toMatchObject({
      session: 'session-a',
      harness: 'claude',
      expires: '2026-01-01T00:30:00.000Z',
    });
    expect(kinds()).toEqual(['checkout.claimed']);
  });

  it('records a burst of the holder’s writes once, not each', () => {
    const engine = engineAs('hook:claude');
    engine.claimCheckout('session-a', 'claude');

    at('00:01:00');
    engine.claimCheckout('session-a', 'claude');
    at('00:04:59');
    const answer = engine.claimCheckout('session-a', 'claude');

    expect(answer.holder.expires).toBe('2026-01-01T00:30:00.000Z');
    expect(kinds()).toEqual(['checkout.claimed']);
  });

  it('is kept by a holder that goes on writing', () => {
    const engine = engineAs('hook:claude');
    engine.claimCheckout('session-a', 'claude');

    at('00:20:00');
    const kept = engine.claimCheckout('session-a', 'claude');
    at('00:45:00');
    const second = engine.claimCheckout('session-b', 'claude');

    expect(kept.holder).toMatchObject({
      claimedAt: '2026-01-01T00:00:00.000Z',
      expires: '2026-01-01T00:50:00.000Z',
    });
    expect(second.yours).toBe(false);
    expect(kinds()).toEqual(['checkout.claimed', 'checkout.renewed']);
  });

  it('runs out when the holder writes nothing, and the next to ask takes it', () => {
    const engine = engineAs('hook:claude');
    engine.claimCheckout('session-a', 'claude');

    at('00:29:59');
    expect(engine.checkoutHolder()).not.toBeNull();
    at('00:30:00');
    expect(engine.checkoutHolder()).toBeNull();
    const answer = engine.claimCheckout('session-b', 'codex');

    expect(answer).toMatchObject({
      yours: true,
      holder: {session: 'session-b', harness: 'codex'},
    });
    expect(kinds()).toEqual([
      'checkout.claimed',
      'checkout.released',
      'checkout.claimed',
    ]);
    expect(engine.claimCheckout('session-a', 'claude').yours).toBe(false);
  });

  it('refuses a session with no name', () => {
    const error = refusal(() =>
      engineAs('hook:claude').claimCheckout('  ', 'claude')
    );

    expect(isLilCaddieError(error) && error.code).toBe('E_INVALID_INPUT');
    expect(kinds()).toEqual([]);
  });

  it('is ended by a person, with their reason, and is then the next writer’s', () => {
    engineAs('hook:claude').claimCheckout('session-a', 'claude');
    const person = engineAs('cli:chris');

    const held = person.releaseCheckout('That session was closed.');

    expect(held).toMatchObject({session: 'session-a'});
    expect(person.checkoutHolder()).toBeNull();
    const [, released] = queryEvents(store.db, {
      kind: 'checkout.*',
      limit: 10,
    }).events;
    expect(released).toMatchObject({
      kind: 'checkout.released',
      actor: 'cli:chris',
      payload: {session: 'session-a', note: 'That session was closed.'},
    });
    expect(
      engineAs('hook:codex').claimCheckout('session-b', 'codex').yours
    ).toBe(true);
  });

  it('says nobody held it when there is nothing to end', () => {
    const person = engineAs('cli:chris');

    expect(person.releaseCheckout()).toBeNull();
    expect(kinds()).toEqual([]);

    engineAs('hook:claude').claimCheckout('session-a', 'claude');
    at('01:00:00');
    expect(person.releaseCheckout()).toBeNull();
    expect(kinds()).toEqual(['checkout.claimed', 'checkout.released']);
  });

  it('is not an agent’s to end', () => {
    engineAs('hook:claude').claimCheckout('session-a', 'claude');
    vi.stubEnv('CLAUDECODE', '1');

    const error = refusal(() => engineAs('mcp:claude').releaseCheckout());

    expect(isLilCaddieError(error) && error.code).toBe('E_HUMAN_ONLY');
    expect(engineAs('mcp:claude').checkoutHolder()).not.toBeNull();
  });

  it('leaves a ledger whose chain still verifies', () => {
    const engine = engineAs('hook:claude');
    engine.claimCheckout('session-a', 'claude');
    at('00:10:00');
    engine.claimCheckout('session-a', 'claude');
    at('01:00:00');
    engine.claimCheckout('session-b', 'claude');

    expect(verifyChain(store.db).ok).toBe(true);
  });
});
