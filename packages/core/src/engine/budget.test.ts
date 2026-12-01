import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {canonicalJson, isLilCaddieError, sha256} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {TOKENS_ACTIVITY} from '../activity/session_records.js';
import {tokensUsed} from '../activity/usage.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {DEFAULT_POLICY, decideAfterGates, type Policy} from '../loop/policy.js';
import {openProject} from '../project/project.js';
import {queryEvents} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-budget-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const NOTES = {
  name: 'notes',
  phases: [{id: 'write', gates: [{type: 'evidence', kind: 'checked'}]}],
};

function engineWith(options: {policy?: Policy; maxClaimed?: number}): Engine {
  const loop: Loop = parseLoop(NOTES, 'test');
  return new Engine({
    store,
    root,
    loops: new Map([[loop.name, loop]]),
    actor: 'test',
    ...options,
  });
}

function reading(engine: Engine, delta: number): void {
  engine.recordActivity({
    source: 'harness',
    name: TOKENS_ACTIVITY,
    args: {
      session: 's1',
      input: delta,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: delta,
      delta,
    },
    ok: true,
    durationMs: 0,
  });
}

describe('a token budget in the policy', () => {
  const budgeted = {...DEFAULT_POLICY, maxTokens: 1_000};

  it('is off unless the policy sets one', () => {
    expect(DEFAULT_POLICY.maxTokens).toBe(0);
    expect(
      decideAfterGates({
        allPass: false,
        pendingApprovals: 0,
        attempt: 1,
        iteration: 1,
        hasNextPhase: false,
        tokens: 5_000_000,
        policy: DEFAULT_POLICY,
      })
    ).toMatchObject({action: 'retry'});
  });

  it('escalates a failing phase once the run has used the budget', async () => {
    const engine = engineWith({policy: budgeted});
    engine.startRun('notes');
    reading(engine, 400);
    expect((await engine.advance()).outcome).toBe('retry');
    reading(engine, 600);

    const result = await engine.advance();

    expect(result).toMatchObject({
      outcome: 'escalated',
      decision: {rule: 'budget.maxTokens'},
    });
    expect('decision' in result ? result.decision.reason : '').toContain(
      '1000 of 1000'
    );
  });

  it('does not stop a run whose gates pass, however much it used', async () => {
    const engine = engineWith({policy: budgeted});
    engine.startRun('notes');
    reading(engine, 50_000);
    engine.addEvidence({kind: 'checked', summary: 'read them'});

    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('counts afresh once a person approves the run', async () => {
    const engine = engineWith({policy: budgeted});
    const run = engine.startRun('notes');
    reading(engine, 1_200);
    expect((await engine.advance()).outcome).toBe('escalated');

    engine.approveRun();

    const [approval] = queryEvents(store.db, {
      kind: 'approval.granted',
    }).events;
    expect(tokensUsed(store.db, run.id)).toBe(1_200);
    expect(tokensUsed(store.db, run.id, approval?.seq)).toBe(0);
    expect((await engine.advance()).outcome).toBe('retry');
  });

  it('counts only the readings of the run it is asked about', () => {
    const engine = engineWith({policy: budgeted});
    reading(engine, 70);
    const run = engine.startRun('notes');
    reading(engine, 30);

    expect(tokensUsed(store.db, run.id)).toBe(30);
  });

  it('leaves a live run pinned as it was where no budget is set', async () => {
    const before = engineWith({});
    before.startRun('notes');
    await before.advance();
    const [first] = queryEvents(store.db, {kind: 'gates.evaluated'}).events;

    const withBudget = engineWith({policy: budgeted});
    let thrown: unknown;
    try {
      await withBudget.advance();
    } catch (error) {
      thrown = error;
    }

    const asItWas = Object.fromEntries(
      Object.entries(DEFAULT_POLICY).filter(([key]) => key !== 'maxTokens')
    );
    expect(first?.payload).toMatchObject({
      pins: {
        policy: sha256(
          canonicalJson({policy: asItWas, invariants: {protect: []}})
        ).slice(0, 16),
      },
    });
    expect(isLilCaddieError(thrown, 'E_DRIFT')).toBe(true);
  });
});

describe('the limit on claimed work', () => {
  it('is the one the engine was given', () => {
    const engine = engineWith({maxClaimed: 1});
    const first = engine.addWork({goal: 'Write the notes.'});
    const second = engine.addWork({goal: 'Check the notes.'});
    engine.claimWork(first.id, 'here');

    let thrown: unknown;
    try {
      engine.claimWork(second.id, 'there');
    } catch (error) {
      thrown = error;
    }

    expect(isLilCaddieError(thrown, 'E_INVALID_INPUT')).toBe(true);
    expect(String(thrown)).toContain('1 is the most at once');
  });

  it('is read from config.json, with the budget', () => {
    writeFixture(root, '.lilcaddie/loops/notes.json', NOTES);
    writeFixture(root, '.lilcaddie/config.json', {
      policy: {maxTokens: 250_000},
      work: {maxClaimed: 2},
    });
    store.close();

    const session = openProject(root, {actor: 'test'});
    try {
      expect(session.project.maxClaimed).toBe(2);
      expect(session.project.policy.maxTokens).toBe(250_000);
    } finally {
      session.close();
      store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
    }
  });

  it('refuses a limit outside one to sixty-four', () => {
    writeFixture(root, '.lilcaddie/loops/notes.json', NOTES);
    writeFixture(root, '.lilcaddie/config.json', {work: {maxClaimed: 0}});

    let thrown: unknown;
    try {
      openProject(root, {actor: 'test'}).close();
    } catch (error) {
      thrown = error;
    }

    expect(isLilCaddieError(thrown, 'E_INVALID_DEFINITION')).toBe(true);
  });
});
