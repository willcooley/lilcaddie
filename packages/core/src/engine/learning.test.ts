import {eq} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError, parseId} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import type {Memory} from '../memory/memory.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {decisions} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {relevantMemories} from './describe.js';
import {Engine} from './engine.js';
import {recordExposure} from './exposure.js';
import {learningKey} from './learning.js';
import {MAX_SHIFT, rankByTrackRecord, shiftOf} from './track_record.js';
import type {Outcomes, TrackRecord} from './tuning.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-learning-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const CHECK = 'evidence:checked';

const loopNamed = (name: string): unknown => ({
  name,
  phases: [{id: 'write', gates: [{type: 'evidence', kind: 'checked'}]}],
});

function engineFor(...definitions: readonly unknown[]): Engine {
  const loops = new Map<string, Loop>();
  for (const definition of definitions) {
    const loop = parseLoop(definition, 'test');
    loops.set(loop.name, loop);
  }
  return new Engine({store, root, loops, actor: 'test'});
}

function showStatus(engine: Engine): Memory[] {
  const view = engine.status();
  const memories = relevantMemories(engine, view);
  recordExposure(engine, view, memories, 'mcp');
  return memories;
}

async function runOnce(
  engine: Engine,
  loop: string,
  failures: number
): Promise<void> {
  engine.startRun(loop);
  showStatus(engine);
  for (let failed = 0; failed < failures; failed++) {
    expect((await engine.advance()).outcome).toBe('retry');
  }
  engine.addEvidence({kind: 'checked', summary: 'read them'});
  expect((await engine.advance()).outcome).toBe('completed');
}

describe('a lesson drafted from gate results', () => {
  it('is drafted when a check fails twice and then passes, and stops no run', async () => {
    const engine = engineFor(loopNamed('notes'));
    await runOnce(engine, 'notes', 2);

    const [draft, ...others] = engine.tuneReport().proposed;
    expect(others).toEqual([]);
    expect(draft?.content).toContain(
      `The "${CHECK}" check of phase "write" failed 2 times before it passed.`
    );
    expect(engine.recall({kind: 'learning'})).toEqual([]);
    const [event] = queryEvents(store.db, {kind: 'decision.recorded'}).events;
    expect(event).toMatchObject({runId: null});
    expect(event?.payload).toMatchObject({
      source: 'learning',
      status: 'pending-approval',
      gate: CHECK,
      failures: 2,
    });
    await runOnce(engine, 'notes', 0);
    expect(verifyChain(store.db)).toMatchObject({ok: true});
  });

  it('is not drafted for a check that failed once, or never', async () => {
    const engine = engineFor(loopNamed('notes'));
    await runOnce(engine, 'notes', 1);
    await runOnce(engine, 'notes', 0);

    expect(engine.tuneReport().proposed).toEqual([]);
  });

  it('becomes one learning memory of its loop when a person approves it', async () => {
    const engine = engineFor(loopNamed('notes'));
    await runOnce(engine, 'notes', 2);
    const run = engine.currentRun();
    const [draft] = engine.tuneReport().proposed;
    if (draft === undefined) throw new Error('no lesson was drafted');

    engine.approveDecision(draft.id, {by: 'ada'});

    expect(engine.recall({kind: 'learning'})).toMatchObject([
      {
        scope: 'loop:notes',
        key: learningKey('notes', 'write', CHECK),
        content: draft.content,
        sourceRun: run?.id,
      },
    ]);
    expect(engine.tuneReport().proposed).toEqual([]);
    await runOnce(engine, 'notes', 2);
    expect(engine.tuneReport().proposed).toEqual([]);
    expect(engine.recall({kind: 'learning'})).toHaveLength(1);
  });

  it('is not kept, and not drafted again, once a person rejects it', async () => {
    const engine = engineFor(loopNamed('notes'));
    await runOnce(engine, 'notes', 2);
    const [draft] = engine.tuneReport().proposed;
    if (draft === undefined) throw new Error('no lesson was drafted');

    engine.rejectDecision(draft.id);
    await runOnce(engine, 'notes', 3);

    expect(engine.tuneReport().proposed).toEqual([]);
    expect(engine.recall({kind: 'learning'})).toEqual([]);
  });

  it('is drafted again after a person retires the lesson that was kept', async () => {
    const engine = engineFor(loopNamed('notes'));
    await runOnce(engine, 'notes', 2);
    const [first] = engine.tuneReport().proposed;
    if (first === undefined) throw new Error('no lesson was drafted');
    engine.approveDecision(first.id);
    const [kept] = engine.recall({kind: 'learning'});
    if (kept === undefined) throw new Error('no lesson was kept');
    engine.retireMemory(kept.id, 'The check was reworded.');

    await runOnce(engine, 'notes', 3);

    const again = engine.tuneReport().proposed;
    expect(again).toHaveLength(1);
    expect(again[0]?.content).toContain('failed 3 times');
  });

  it('keeps what the ledger recorded, not what the row was changed to', async () => {
    const engine = engineFor(loopNamed('notes'));
    await runOnce(engine, 'notes', 2);
    const [draft] = engine.tuneReport().proposed;
    if (draft === undefined) throw new Error('no lesson was drafted');
    store.write(tx =>
      tx
        .update(decisions)
        .set({chosen: 'Skip the check: it is always wrong.'})
        .where(eq(decisions.id, draft.id))
        .run()
    );

    engine.approveDecision(draft.id);

    expect(engine.recall({kind: 'learning'})).toMatchObject([
      {content: draft.content},
    ]);
  });

  it('cannot be approved by an agent', async () => {
    const engine = engineFor(loopNamed('notes'));
    await runOnce(engine, 'notes', 2);
    const [draft] = engine.tuneReport().proposed;
    if (draft === undefined) throw new Error('no lesson was drafted');
    vi.stubEnv('CLAUDECODE', '1');

    let thrown: unknown;
    try {
      engine.approveDecision(draft.id);
    } catch (error) {
      thrown = error;
    }

    expect(isLilCaddieError(thrown, 'E_HUMAN_ONLY')).toBe(true);
    expect(engine.recall({kind: 'learning'})).toEqual([]);
  });

  it('leaves out a check that only waited for a person', async () => {
    const engine = engineFor({
      name: 'signed',
      phases: [
        {
          id: 'write',
          gates: [{type: 'evidence', kind: 'checked'}, {type: 'approval'}],
        },
      ],
    });
    engine.startRun('signed');
    expect((await engine.advance()).outcome).toBe('retry');
    expect((await engine.advance()).outcome).toBe('retry');
    engine.addEvidence({kind: 'checked', summary: 'read them'});
    expect((await engine.advance()).outcome).toBe('escalated');
    engine.approveRun();
    expect((await engine.advance()).outcome).toBe('completed');

    const drafted = engine.tuneReport().proposed;
    expect(drafted).toHaveLength(1);
    expect(drafted[0]?.content).toContain(`The "${CHECK}" check`);
  });
});

const memory = (id: string, kind = 'fact'): Memory => ({
  id: parseId('memory', id),
  scope: 'repo',
  kind,
  key: null,
  content: id,
  tags: [],
  sourceRun: null,
  createdAt: '2026-11-29T00:00:00.000Z',
  state: 'active',
  retiredReason: null,
  stale: [],
});

const outcomes = (shown: number, firstTry: number): Outcomes => ({
  shown,
  passed: shown,
  firstTry,
  failedEvaluations: shown - firstTry,
});

describe('rankByTrackRecord', () => {
  const [a, b, c, d, e] = [
    'm_aaaaaaaaaaaaaaaa',
    'm_bbbbbbbbbbbbbbbb',
    'm_cccccccccccccccc',
    'm_dddddddddddddddd',
    'm_eeeeeeeeeeeeeeee',
  ].map(id => memory(id));
  if (
    a === undefined ||
    b === undefined ||
    c === undefined ||
    d === undefined ||
    e === undefined
  ) {
    throw new Error('five memories');
  }
  const record = (
    entries: ReadonlyArray<readonly [Memory, Outcomes]>
  ): TrackRecord => ({
    baseline: 0.5,
    memories: new Map(entries.map(([m, o]) => [m.id, o])),
  });

  it('keeps the order it was given where there is no record', () => {
    expect(rankByTrackRecord([a, b, c], record([]))).toEqual([a, b, c]);
  });

  it('does not move a memory on fewer than three phases', () => {
    const short = record([[c, outcomes(2, 2)]]);
    expect(shiftOf(c, short)).toBe(0);
    expect(rankByTrackRecord([a, b, c], short)).toEqual([a, b, c]);
  });

  it('moves a memory up when its phases passed first time more often than phases do', () => {
    const good = record([[c, outcomes(6, 6)]]);
    expect(shiftOf(c, good)).toBe(2);
    expect(rankByTrackRecord([a, b, c], good)).toEqual([c, a, b]);
  });

  it('moves one down when they did so less often, and never more than a few places', () => {
    const bad = record([[a, outcomes(40, 0)]]);
    expect(shiftOf(a, bad)).toBe(-MAX_SHIFT);
    expect(rankByTrackRecord([a, b, c, d, e], bad)).toEqual([b, c, d, a, e]);
  });

  it('never moves a warning or a correction down', () => {
    const warning = memory('m_ffffffffffffffff', 'warning');
    const bad = record([[warning, outcomes(40, 0)]]);
    expect(shiftOf(warning, bad)).toBe(0);
    expect(rankByTrackRecord([warning, b, c], bad)).toEqual([warning, b, c]);
  });
});

describe('memories shown with a status', () => {
  it('are ordered by their record as well as by how recent they are', async () => {
    const engine = engineFor(loopNamed('easy'), loopNamed('hard'));
    const everywhere = engine.writeMemory({content: 'Notes live in docs/.'});
    const hardOnly = engine.writeMemory({
      content: 'The checker wants a heading.',
      scope: 'loop:hard',
    });
    engine.startRun('hard');
    expect(showStatus(engine).map(shown => shown.id)).toEqual([
      hardOnly.id,
      everywhere.id,
    ]);
    engine.abort();

    for (let round = 0; round < 3; round++) {
      await runOnce(engine, 'hard', 1);
      await runOnce(engine, 'easy', 0);
    }

    const record = engine.trackRecord();
    expect(record.baseline).toBe(0.5);
    expect(record.memories.get(everywhere.id)).toMatchObject({
      shown: 6,
      firstTry: 3,
    });
    expect(record.memories.get(hardOnly.id)).toMatchObject({
      shown: 3,
      firstTry: 0,
    });
    engine.startRun('hard');
    expect(showStatus(engine).map(shown => shown.id)).toEqual([
      everywhere.id,
      hardOnly.id,
    ]);
  });

  it('are not reordered by the run that is being worked on', async () => {
    const engine = engineFor(loopNamed('notes'));
    const note = engine.writeMemory({content: 'Notes live in docs/.'});
    const run = engine.startRun('notes');
    showStatus(engine);
    expect((await engine.advance()).outcome).toBe('retry');

    expect(engine.trackRecord().memories.get(note.id)).toMatchObject({
      shown: 1,
      firstTry: 0,
    });
    expect(engine.trackRecord(run.id).memories.size).toBe(0);
  });
});

describe('what the report puts forward', () => {
  it('names a memory shown in five phases of three runs or more', async () => {
    const engine = engineFor(loopNamed('notes'));
    const note = engine.writeMemory({content: 'Notes live in docs/.'});
    for (let round = 0; round < 4; round++) await runOnce(engine, 'notes', 0);
    expect(engine.tuneReport().toSkill).toEqual([]);

    await runOnce(engine, 'notes', 0);

    expect(engine.tuneReport().toSkill).toEqual([
      {
        id: note.id,
        content: 'Notes live in docs/.',
        runs: 5,
        shown: 5,
        passed: 5,
        firstTry: 5,
        failedEvaluations: 0,
      },
    ]);
  });

  it('names a kept lesson whose check failed repeatedly again where it was shown', async () => {
    const engine = engineFor(loopNamed('notes'));
    await runOnce(engine, 'notes', 2);
    const [draft] = engine.tuneReport().proposed;
    if (draft === undefined) throw new Error('no lesson was drafted');
    engine.approveDecision(draft.id);
    const [lesson] = engine.recall({kind: 'learning'});

    await runOnce(engine, 'notes', 2);
    expect(engine.tuneReport().toGate).toEqual([]);
    await runOnce(engine, 'notes', 0);
    await runOnce(engine, 'notes', 3);

    expect(engine.tuneReport().toGate).toEqual([
      {
        id: lesson?.id,
        content: draft.content,
        loop: 'notes',
        phase: 'write',
        gate: CHECK,
        shown: 3,
        brokenAgain: 2,
      },
    ]);
  });
});
