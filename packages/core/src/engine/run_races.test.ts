import {eq, sql} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLilCaddieError, type RunId} from '@lilcaddie/shared';
import {clearLilCaddieEnv, exitWith} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import {appendEvent, queryEvents} from '../store/ledger.js';
import {
  decisions,
  evidence,
  gateResults,
  outputs,
  runs,
  type RunStatus,
} from '../store/schema.js';
import {openStore, type Store, type Tx} from '../store/store.js';
import {Engine} from './engine.js';

let root: string;
let store: Store;
let beforeNextWrite: (() => void) | null;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-race-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  beforeNextWrite = null;
  clearLilCaddieEnv();
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const twoPhases = {
  name: 'two-phases',
  phases: [
    {
      id: 'first',
      gates: [
        {type: 'evidence', kind: 'seen'},
        {
          type: 'evidence',
          kind: 'test-run',
          observed: true,
          commands: [exitWith(0)],
        },
      ],
      outputs: {note: {required: false}},
    },
    {id: 'second', gates: [{type: 'evidence', kind: 'seen'}]},
  ],
};

/**
 * An engine whose store runs `beforeNextWrite` once, just before the next
 * transaction opens: the moment another process could commit between an
 * operation reading the run and writing for it.
 */
function racingEngine(): Engine {
  const racing: Store = {
    db: store.db,
    file: store.file,
    close: () => {
      store.close();
    },
    write: <T>(fn: (tx: Tx) => T): T => {
      const hook = beforeNextWrite;
      beforeNextWrite = null;
      hook?.();
      return store.write(fn);
    },
  };
  return engineOn(racing);
}

/** Another process on the same store, for a move it makes synchronously. */
function otherEngine(): Engine {
  return engineOn(store);
}

function engineOn(on: Store): Engine {
  const loop: Loop = parseLoop(twoPhases, 'test');
  return new Engine({
    store: on,
    root,
    loops: new Map([[loop.name, loop]]),
    artifacts: new Map(),
    actor: 'test',
  });
}

/*
 * An advance judges its gates asynchronously, so it cannot be run inside the
 * synchronous gap these tests open. The two helpers below write the row an
 * advance would leave, without its events; every other move in this file is
 * made by a second engine, events and all.
 */

/** What another process's advance into the second phase leaves in the run's row. */
function anotherProcessAdvances(runId: RunId): void {
  store.db
    .update(runs)
    .set({
      iteration: sql`${runs.iteration} + 1`,
      phaseIndex: 1,
      phase: 'second',
    })
    .where(eq(runs.id, runId))
    .run();
}

/** What another process's failed advance leaves: the same phase, tried again. */
function anotherProcessRetries(runId: RunId): void {
  store.db
    .update(runs)
    .set({
      iteration: sql`${runs.iteration} + 1`,
      attempt: sql`${runs.attempt} + 1`,
    })
    .where(eq(runs.id, runId))
    .run();
}

/** What another process leaves when the run goes on to the second phase and is sent back: the first phase, entered again. */
function anotherProcessLeavesAndComesBack(runId: RunId): void {
  store.write(tx => {
    for (const [phase, index] of [
      ['second', 1],
      ['first', 0],
    ] as const) {
      appendEvent(tx, {
        runId,
        kind: 'phase.entered',
        actor: 'test',
        payload: {phase, index},
      });
    }
    tx.update(runs)
      .set({iteration: sql`${runs.iteration} + 2`})
      .where(eq(runs.id, runId))
      .run();
  });
}

/** What another process's advance leaves when it escalates the run. */
function anotherProcessEscalates(runId: RunId): void {
  store.db
    .update(runs)
    .set({iteration: sql`${runs.iteration} + 1`, status: 'escalated'})
    .where(eq(runs.id, runId))
    .run();
}

function codeOf(act: () => unknown): string | null {
  try {
    act();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : 'not a LilCaddieError';
  }
  return null;
}

const statusOf = (runId: RunId): RunStatus | undefined =>
  store.db
    .select({status: runs.status})
    .from(runs)
    .where(eq(runs.id, runId))
    .get()?.status;

describe('recording while another process advances the run', () => {
  it('refuses evidence for a phase the run has left, and records none', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      anotherProcessAdvances(run.id);
    };

    // Act
    const code = codeOf(() =>
      engine.addEvidence({kind: 'seen', summary: 'seen in the first phase'})
    );

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(
      store.db.select().from(evidence).where(eq(evidence.runId, run.id)).all()
    ).toEqual([]);
  });

  it('refuses an output for a phase the run has left, and records none', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      anotherProcessAdvances(run.id);
    };

    // Act
    const code = codeOf(() => {
      engine.setOutput('note', 'set in the first phase');
    });

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(
      store.db.select().from(outputs).where(eq(outputs.runId, run.id)).all()
    ).toEqual([]);
  });

  it('refuses a decision for a phase the run has left, and records none', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      anotherProcessAdvances(run.id);
    };

    // Act
    const code = codeOf(() =>
      engine.recordDecision({
        question: 'Which way?',
        chosen: 'left',
        rationale: 'It is shorter.',
        reversibility: 'two-way',
        confidence: 0.9,
      })
    );

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(
      store.db.select().from(decisions).where(eq(decisions.runId, run.id)).all()
    ).toEqual([]);
  });

  it('refuses evidence once the run has stopped being active', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      otherEngine().pause(run.id);
    };

    // Act
    const code = codeOf(() =>
      engine.addEvidence({kind: 'seen', summary: 'seen while it was paused'})
    );

    // Assert
    expect(code).toBe('E_CONCURRENT');
  });

  it('refuses an observation whose command ran while the run left its phase', async () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      anotherProcessAdvances(run.id);
    };

    // Act
    const observed = engine.observe({kind: 'test-run', command: exitWith(0)});

    // Assert
    await expect(observed).rejects.toMatchObject({code: 'E_CONCURRENT'});
    expect(
      store.db.select().from(evidence).where(eq(evidence.runId, run.id)).all()
    ).toEqual([]);
  });

  it('refuses evidence for a phase the run left and came back to, and records none', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      anotherProcessLeavesAndComesBack(run.id);
    };

    // Act
    const code = codeOf(() =>
      engine.addEvidence({kind: 'seen', summary: 'seen before it left'})
    );

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(
      store.db.select().from(evidence).where(eq(evidence.runId, run.id)).all()
    ).toEqual([]);
  });

  it('refuses an observation whose command ran while the run left its phase and came back', async () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      anotherProcessLeavesAndComesBack(run.id);
    };

    // Act
    const observed = engine.observe({kind: 'test-run', command: exitWith(0)});

    // Assert
    await expect(observed).rejects.toMatchObject({code: 'E_CONCURRENT'});
    expect(
      store.db.select().from(evidence).where(eq(evidence.runId, run.id)).all()
    ).toEqual([]);
  });

  it('still records when another process only retried the same phase', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      anotherProcessRetries(run.id);
    };

    // Act
    engine.addEvidence({kind: 'seen', summary: 'seen in the first phase'});

    // Assert
    expect(
      store.db
        .select({phase: evidence.phase})
        .from(evidence)
        .where(eq(evidence.runId, run.id))
        .all()
    ).toEqual([{phase: 'first'}]);
  });

  it('records as before when nothing moved the run', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');

    // Act
    engine.setOutput('note', 'set in the first phase');

    // Assert
    expect(
      store.db
        .select({phase: outputs.phase})
        .from(outputs)
        .where(eq(outputs.runId, run.id))
        .all()
    ).toEqual([{phase: 'first'}]);
  });
});

describe('checking gates while another process advances the run', () => {
  it('answers, but records nothing over the newer judgment', async () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      anotherProcessRetries(run.id);
    };

    // Act
    const results = await engine.checkGates(run.id);

    // Assert
    expect(results.map(result => result.pass)).toEqual([false, false]);
    expect(
      store.db
        .select()
        .from(gateResults)
        .where(eq(gateResults.runId, run.id))
        .all()
    ).toEqual([]);
  });

  it('records the results when nothing moved the run', async () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');

    // Act
    await engine.checkGates(run.id);

    // Assert
    expect(
      store.db
        .select({phase: gateResults.phase})
        .from(gateResults)
        .where(eq(gateResults.runId, run.id))
        .all()
    ).toEqual([{phase: 'first'}, {phase: 'first'}]);
  });
});

describe('a person acting on a run another process just changed', () => {
  it('does not pause a run that was aborted in between', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      otherEngine().abort(run.id);
    };

    // Act
    const code = codeOf(() => engine.pause());

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(statusOf(run.id)).toBe('aborted');
  });

  it('does not end a run a second time when two people abort it at once', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      otherEngine().abort(run.id, 'The first to press.');
    };

    // Act
    const code = codeOf(() => engine.abort(run.id, 'The second to press.'));

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(
      store.db
        .select({reason: runs.reason})
        .from(runs)
        .where(eq(runs.id, run.id))
        .get()
    ).toEqual({reason: 'The first to press.'});
  });

  it('does not resume a run that was aborted in between', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    engine.pause();
    beforeNextWrite = () => {
      otherEngine().abort(run.id);
    };

    // Act
    const code = codeOf(() => engine.resume());

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(statusOf(run.id)).toBe('aborted');
  });

  it('does not bring back by approval a run that was aborted in between', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    anotherProcessEscalates(run.id);
    beforeNextWrite = () => {
      otherEngine().abort(run.id);
    };

    // Act
    const code = codeOf(() => engine.approveRun(run.id, {by: 'a person'}));

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(statusOf(run.id)).toBe('aborted');
  });

  it('does not approve with the run a decision held after the person was shown what waits', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    beforeNextWrite = () => {
      otherEngine().recordDecision({
        question: 'Drop the old table?',
        chosen: 'yes',
        rationale: 'Nothing reads it.',
        reversibility: 'one-way',
        confidence: 0.9,
      });
    };

    // Act
    const code = codeOf(() =>
      engine.approveRun(run.id, {by: 'a person', decisions: []})
    );

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(
      store.db
        .select({status: decisions.status})
        .from(decisions)
        .where(eq(decisions.runId, run.id))
        .all()
    ).toEqual([{status: 'pending-approval'}]);
    expect(queryEvents(store.db, {kind: 'approval.granted'}).events).toEqual(
      []
    );
  });

  it('approves with the run the decisions the person was shown', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    const held = engine.recordDecision({
      question: 'Drop the old table?',
      chosen: 'yes',
      rationale: 'Nothing reads it.',
      reversibility: 'one-way',
      confidence: 0.9,
    });

    // Act
    engine.approveRun(run.id, {by: 'a person', decisions: [held.id]});

    // Assert
    expect(
      store.db
        .select({status: decisions.status})
        .from(decisions)
        .where(eq(decisions.runId, run.id))
        .all()
    ).toEqual([{status: 'approved'}]);
  });

  it('does not re-pin a run that was aborted in between', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    store.db.update(runs).set({pins: null}).where(eq(runs.id, run.id)).run();
    beforeNextWrite = () => {
      otherEngine().abort(run.id);
    };

    // Act
    const code = codeOf(() => engine.repin(run.id));

    // Assert
    expect(code).toBe('E_CONCURRENT');
    expect(queryEvents(store.db, {kind: 'run.repinned'}).events).toEqual([]);
  });

  it('still approves an escalated run nothing else touched', () => {
    // Arrange
    const engine = racingEngine();
    const run = engine.startRun('two-phases');
    anotherProcessEscalates(run.id);

    // Act
    engine.approveRun(run.id, {by: 'a person'});

    // Assert
    expect(statusOf(run.id)).toBe('active');
  });
});
