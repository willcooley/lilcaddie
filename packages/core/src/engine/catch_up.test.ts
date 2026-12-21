import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {TOKENS_ACTIVITY} from '../activity/session_records.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import type {GateRegistry} from '../loop/gates.js';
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

  it('names the issue a proposed piece came from, and does not say an agent proposed it', () => {
    // Arrange
    const person = engineAs('test');
    const linked = person.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: 'acme/app#12', seenHash: 'a'.repeat(64)}
    );

    // Act
    const brief = catchUp(person);

    // Assert
    expect(brief.needsYou).toEqual([
      {
        what: 'Work was proposed · from acme/app#12: Fix the login form',
        command: `lilcaddie work accept ${linked.id}`,
      },
    ]);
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

describe('what waits for a person, as one item', () => {
  const says: GateRegistry = {
    says: (_context, gate) => ({
      pass: false,
      message: String(gate.options['says']),
    }),
  };
  const saying = (id: string, text: string) => ({
    type: 'custom',
    name: 'says',
    id: `says:${id}`,
    options: {says: text},
  });

  function stopping(gates: readonly unknown[]): Engine {
    const loop = parseLoop(
      {
        name: 'strict',
        phases: [{id: 'check', gates, onFail: {retry: 0, then: 'escalate'}}],
      },
      'test'
    );
    return new Engine({
      store,
      root,
      loops: new Map<string, Loop>([[loop.name, loop]]),
      actor: 'test',
      gates: says,
    });
  }

  const held = (engine: Engine, options: readonly string[]) =>
    engine.recordDecision({
      question: 'Drop the legacy table?',
      chosen: 'yes',
      options: [...options],
      rationale: 'Unused since v2.',
      reversibility: 'one-way',
      confidence: 0.9,
    });

  it('shows a held decision with its reason, its recommendation, its options and a command for each choice', () => {
    // Arrange
    const engine = engineAs('test');
    engine.startRun('easy');
    const decision = held(engine, ['yes', 'no']);

    // Act
    const brief = catchUp(engine);

    // Assert
    expect(brief.needsYou).toEqual([
      {
        what: 'A question the agent will not settle alone: Drop the legacy table? It would choose "yes".',
        command: `lilcaddie approve ${decision.id}`,
        why: 'Unused since v2.',
        recommended: 'yes',
        options: ['yes', 'no'],
        moreOptions: 0,
        checks: [],
        choices: [
          {
            label: 'what it recommends',
            command: `lilcaddie approve ${decision.id}`,
          },
          {
            label: 'option 2',
            command: `lilcaddie approve ${decision.id} --option 2`,
          },
          {
            label: 'your own words',
            command: `lilcaddie approve ${decision.id} --choose "<your words>"`,
          },
          {label: 'reject', command: `lilcaddie reject ${decision.id}`},
        ],
      },
    ]);
  });

  it('shows six options whole, and the first six of seven with one more counted', () => {
    // Arrange
    const engine = engineAs('test');
    engine.startRun('easy');
    held(engine, ['yes', 'b', 'c', 'd', 'e', 'f']);
    held(engine, ['yes', 'b', 'c', 'd', 'e', 'f', 'g']);

    // Act
    const [six, seven] = catchUp(engine).needsYou;

    // Assert
    expect([six?.options, six?.moreOptions]).toEqual([
      ['yes', 'b', 'c', 'd', 'e', 'f'],
      0,
    ]);
    expect([seven?.options, seven?.moreOptions]).toEqual([
      ['yes', 'b', 'c', 'd', 'e', 'f'],
      1,
    ]);
  });

  it('puts no text an agent wrote into a command', () => {
    // Arrange
    const engine = engineAs('test');
    engine.startRun('easy');
    held(engine, [
      'yes',
      '"; touch pwned; echo "',
      '$(touch pwned)',
      '`touch pwned`',
    ]);

    // Act
    const [item] = catchUp(engine).needsYou;

    // Assert
    expect(
      item?.choices?.map(choice => choice.command).join('\n')
    ).not.toContain('pwned');
    expect(item?.choices).toHaveLength(6);
  });

  it('shows a stopped run with the checks that failed, what each said, and the commands that continue or end it', async () => {
    // Arrange
    const engine = stopping([
      saying('lint', 'Two files are not formatted.'),
      saying('tests', 'Three tests fail.'),
    ]);
    const run = engine.startRun('strict');
    await engine.advance();

    // Act
    const brief = catchUp(engine);

    // Assert
    expect(brief.needsYou).toMatchObject([
      {
        command: `lilcaddie approve ${run.id}`,
        checks: [
          {gate: 'says:lint', message: 'Two files are not formatted.'},
          {gate: 'says:tests', message: 'Three tests fail.'},
        ],
        choices: [
          {label: 'let it continue', command: `lilcaddie approve ${run.id}`},
          {label: 'end it', command: 'lilcaddie abort'},
        ],
      },
    ]);
  });

  it('shows three failing checks whole, and the first three of four', async () => {
    // Arrange
    const engine = stopping([
      saying('a', 'A failed.'),
      saying('b', 'B failed.'),
      saying('c', 'C failed.'),
      saying('d', 'D failed.'),
    ]);
    engine.startRun('strict');
    await engine.advance();

    // Act
    const [item] = catchUp(engine).needsYou;

    // Assert
    expect(item?.checks?.map(check => check.gate)).toEqual([
      'says:a',
      'says:b',
      'says:c',
    ]);
  });

  it('keeps a check’s message of 300 characters whole, and the first 300 of a longer one', async () => {
    // Arrange
    const engine = stopping([
      saying('exact', 'm'.repeat(300)),
      saying('long', `${'m'.repeat(300)}x`),
    ]);
    engine.startRun('strict');
    await engine.advance();

    // Act
    const [item] = catchUp(engine).needsYou;

    // Assert
    expect(item?.checks?.map(check => check.message)).toEqual([
      'm'.repeat(300),
      'm'.repeat(300),
    ]);
  });
});
