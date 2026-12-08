import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';
import {keepRunLease} from './run_sessions.js';

let root: string;
let store: Store;
let engine: Engine;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-run-sessions-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  const loop = parseLoop({name: 'work', phases: [{id: 'do'}]}, 'test');
  engine = new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    actor: 'test',
  });
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const joins = (): number =>
  queryEvents(store.db, {kind: 'run.session-joined', limit: 50}).events.length;

describe('a session that works on a run', () => {
  it('joins the live run once: one event, however often it works on it', () => {
    // Arrange
    const run = engine.startRun('work');

    // Act
    const first = engine.joinLiveRun({session: 'session-a', harness: 'claude'});
    const again = engine.joinLiveRun({session: 'session-a', harness: 'claude'});

    // Assert
    expect(first).toBe(run.id);
    expect(again).toBeNull();
    expect(joins()).toBe(1);
    expect(verifyChain(store.db).ok).toBe(true);
  });

  it('joins nothing where no run is live, or the session has no name', () => {
    // Arrange
    const before = engine.joinLiveRun({
      session: 'session-a',
      harness: 'claude',
    });
    engine.startRun('work');

    // Act
    const unnamed = engine.joinLiveRun({session: '   ', harness: 'claude'});

    // Assert
    expect(before).toBeNull();
    expect(unnamed).toBeNull();
    expect(joins()).toBe(0);
  });
});

describe('the lease on a run', () => {
  it('lasts for a phase: the session that works on the next one takes it', async () => {
    // Arrange
    const loop = parseLoop(
      {name: 'two', phases: [{id: 'first'}, {id: 'second'}]},
      'test'
    );
    const two = new Engine({
      store,
      root,
      loops: new Map<string, Loop>([[loop.name, loop]]),
      actor: 'test',
    });
    const run = two.startRun('two');
    const works = (session: string): boolean =>
      store.write(tx =>
        keepRunLease(tx, {session, harness: 'claude', works: true}, 'test')
      );

    // Act
    const first = works('session-a');
    const blocked = works('session-b');
    const held = two.runLeaseHolder(run.id)?.session;
    await two.advance(run.id);
    const freed = two.runLeaseHolder(run.id);
    const next = works('session-b');

    // Assert
    expect([first, blocked, held]).toEqual([true, false, 'session-a']);
    expect(freed).toBeNull();
    expect(next).toBe(true);
    expect(two.runLeaseHolder(run.id)?.session).toBe('session-b');
    expect(verifyChain(store.db).ok).toBe(true);
  });

  it('is not taken by a session that only looked, nor on a run that is not active', () => {
    // Arrange
    const run = engine.startRun('work');
    const heard = (works: boolean): boolean =>
      store.write(tx =>
        keepRunLease(
          tx,
          {session: 'session-a', harness: 'claude', works},
          'test'
        )
      );

    // Act
    const looked = heard(false);
    engine.pause(run.id);
    const paused = heard(true);

    // Assert
    expect([looked, paused]).toEqual([false, false]);
    expect(engine.runLeaseHolder(run.id)).toBeNull();
  });
});

describe('how a session stands to a run', () => {
  it('is "nobody" until a session has joined, then "joined" for it and "others" for the rest', () => {
    // Arrange
    const run = engine.startRun('work');

    // Act
    const before = engine.runSessionStanding(run.id, 'session-a');
    engine.joinLiveRun({session: 'session-a', harness: 'claude'});

    // Assert
    expect(before).toBe('nobody');
    expect(engine.runSessionStanding(run.id, 'session-a')).toBe('joined');
    expect(engine.runSessionStanding(run.id, ' session-a ')).toBe('joined');
    expect(engine.runSessionStanding(run.id, 'session-b')).toBe('others');
  });

  it('is kept for each run apart: a session of one run has not joined the next', () => {
    // Arrange
    engine.startRun('work');
    engine.joinLiveRun({session: 'session-a', harness: 'claude'});
    engine.abort();
    const next = engine.startRun('work');

    // Act
    const standing = engine.runSessionStanding(next.id, 'session-a');

    // Assert
    expect(standing).toBe('nobody');
  });
});
