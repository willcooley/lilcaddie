import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {TOKENS_ACTIVITY} from '../activity/session_records.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {DEFAULT_POLICY} from '../loop/policy.js';
import type {Notice} from '../project/notify.js';
import {openStore, type Store} from '../store/store.js';
import {BRIEF_ACTIVITY, catchUp} from './catch_up.js';
import {Engine} from './engine.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-brief-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const LOOPS = new Map<string, Loop>(
  [
    {name: 'easy', phases: [{id: 'do'}]},
    {
      name: 'checked',
      phases: [{id: 'write', gates: [{type: 'evidence', kind: 'checked'}]}],
    },
  ].map(raw => {
    const loop = parseLoop(raw, 'test');
    return [loop.name, loop];
  })
);

function engineAs(actor: string, sent?: Notice[]): Engine {
  return new Engine({
    store,
    root,
    loops: LOOPS,
    actor,
    policy: {...DEFAULT_POLICY, maxTokens: 1_000},
    ...(sent === undefined
      ? {}
      : {
          notify: notice => {
            sent.push(notice);
            return Promise.resolve(true);
          },
        }),
  });
}

function asked(engine: Engine): void {
  engine.recordActivity({
    source: 'cli',
    name: BRIEF_ACTIVITY,
    args: [],
    ok: true,
    durationMs: 0,
  });
}

function spend(engine: Engine): void {
  engine.recordActivity({
    source: 'harness',
    name: TOKENS_ACTIVITY,
    args: {
      session: 's1',
      input: 1_000,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: 1_000,
      delta: 1_000,
    },
    ok: true,
    durationMs: 0,
  });
}

describe('catching up', () => {
  it('finds nothing in a repository where nothing has happened', () => {
    expect(catchUp(engineAs('test'))).toEqual({
      needsYou: [],
      running: null,
      ended: [],
      endedMore: 0,
      ready: 0,
      since: null,
    });
  });

  it('names a run that ended once, then not again after a brief was asked for', async () => {
    const engine = engineAs('test');
    const run = engine.startRun('easy', {goal: 'Tidy the notes'});
    await engine.advance();

    expect(catchUp(engine)).toMatchObject({
      running: null,
      ended: [{id: run.id, status: 'completed', goal: 'Tidy the notes'}],
      since: null,
    });

    asked(engine);
    const later = catchUp(engine);
    expect(later.ended).toEqual([]);
    expect(later.since).not.toBeNull();
  });

  it('says what waits on a person, with the command that answers it', async () => {
    const person = engineAs('test');
    const proposed = engineAs('mcp:claude').addWork({goal: 'Ship it'});
    person.addWork({goal: 'A piece anyone may take'});
    const run = person.startRun('checked');
    spend(person);
    await person.advance();

    const brief = catchUp(person);

    expect(brief.running).toMatchObject({id: run.id, status: 'escalated'});
    expect(brief.ready).toBe(1);
    expect(brief.needsYou.map(item => item.command)).toEqual([
      `lilcaddie approve ${run.id}`,
      `lilcaddie work accept ${proposed.id}`,
    ]);
    expect(brief.needsYou[1]?.what).toBe('An agent proposed work: Ship it');
  });
});

describe('a notice', () => {
  it('is sent when a run completes and when it stops for a person, and says nothing of the goal', async () => {
    const sent: Notice[] = [];
    const engine = engineAs('test', sent);
    const done = engine.startRun('easy', {goal: 'A private goal'});
    await engine.advance();
    const stuck = engine.startRun('checked', {goal: 'Another private goal'});
    spend(engine);
    await engine.advance();

    const project = path.basename(root);
    expect(sent).toEqual([
      {event: 'completed', project, loop: 'easy', run: done.id},
      {event: 'waiting', project, loop: 'checked', run: stuck.id},
    ]);
  });

  it('is not sent for a phase that is only tried again', async () => {
    const sent: Notice[] = [];
    const engine = engineAs('test', sent);
    engine.startRun('checked');

    expect((await engine.advance()).outcome).toBe('retry');
    expect(sent).toEqual([]);
  });
});
