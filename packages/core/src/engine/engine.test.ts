import {asc, eq} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {Worker} from 'node:worker_threads';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  ENV,
  errorChain,
  isLilCaddieError,
  type ErrorCode,
  type RunId,
} from '@lilcaddie/shared';
import {
  clearLilCaddieEnv,
  standInSandbox,
  stubHome,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import type {GateRegistry} from '../loop/gates.js';
import {DEFAULT_POLICY, type Policy} from '../loop/policy.js';
import {startCommandRunner, type CommandRunner} from '../loop/runner.js';
import {openProject, type OpenProject} from '../project/project.js';
import {recordTrust} from '../project/trust.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {decisions, events, gateResults} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine, MAIN_CURSOR} from './engine.js';

let root: string;
let store: Store;

let open: Record<string, boolean>;
const registry: GateRegistry = {
  switch: (_, gate) => {
    const name = String(gate.options['name']);
    return open[name] === true
      ? {pass: true, message: `${name} is open.`}
      : {pass: false, message: `Open the ${name} switch.`};
  },
};
const switchGate = (name: string) => ({
  type: 'custom',
  name: 'switch',
  id: `switch:${name}`,
  options: {name},
});

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-engine-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  open = {};
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function engineFor(
  definitions: readonly unknown[],
  policy: Policy = DEFAULT_POLICY
): Engine {
  const loops = new Map<string, Loop>();
  for (const definition of definitions) {
    const loop = parseLoop(definition, 'test');
    loops.set(loop.name, loop);
  }
  return new Engine({
    store,
    root,
    loops,
    gates: registry,
    policy,
    actor: 'test',
  });
}

async function codeOf(action: () => unknown): Promise<ErrorCode | undefined> {
  try {
    await action();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : undefined;
  }
  return undefined;
}

const kinds = (runId?: RunId) =>
  queryEvents(store.db, {runId, limit: 500}).events.map(e => e.kind);

const twoPhase = {
  name: 'bugfix',
  phases: [
    {id: 'reproduce', gates: [switchGate('reproduced')]},
    {id: 'fix', gates: [switchGate('fixed')]},
  ],
};

describe('starting a run', () => {
  it('creates the cursor on first use and points it at the first phase', () => {
    const engine = engineFor([twoPhase]);
    expect(engine.cursor()).toMatchObject({status: 'idle', runId: null});
    const run = engine.startRun('bugfix', {goal: 'Fix the login crash'});
    expect(run).toMatchObject({
      status: 'active',
      phase: 'reproduce',
      phaseIndex: 0,
      attempt: 0,
      iteration: 0,
      goal: 'Fix the login crash',
    });
    expect(engine.cursor()).toMatchObject({
      status: 'running',
      loop: 'bugfix',
      runId: run.id,
      phase: 'reproduce',
    });
    expect(engine.currentRun()?.id).toBe(run.id);
  });

  it('records which version of the loop the run executes', () => {
    const engine = engineFor([twoPhase]);
    const run = engine.startRun('bugfix');
    expect(run.loopHash).toBe(engine.loop('bugfix').hash);
  });

  it('refuses a second run while one is live, unless forced', async () => {
    const engine = engineFor([twoPhase]);
    const first = engine.startRun('bugfix');
    expect(await codeOf(() => engine.startRun('bugfix'))).toBe('E_RUN_LIVE');
    const second = engine.startRun('bugfix', {force: true});
    expect(engine.getRun(first.id)).toMatchObject({
      status: 'aborted',
      reason: `Superseded by ${second.id}.`,
    });
    expect(engine.cursor().runId).toBe(second.id);
  });

  it('names the loops that exist when asked for one that does not', () => {
    const engine = engineFor([twoPhase]);
    let message = '';
    try {
      engine.startRun('deploy');
    } catch (error) {
      message = errorChain(error);
    }
    expect(message).toMatch(/Unknown loop "deploy"/);
    expect(message).toMatch(/Known loops: bugfix/);
  });

  it('rejects a relative root and a malformed cursor id', async () => {
    expect(
      await codeOf(
        () => new Engine({store, root: 'relative/path', loops: new Map()})
      )
    ).toBe('E_INVALID_INPUT');
    expect(await codeOf(() => engineFor([twoPhase]).cursor('Main!'))).toBe(
      'E_INVALID_INPUT'
    );
  });
});

describe('advance', () => {
  it('holds the run in a phase until its gates pass, then moves on', async () => {
    const engine = engineFor([twoPhase]);
    engine.startRun('bugfix');

    const blocked = await engine.advance();
    expect(blocked).toMatchObject({
      outcome: 'retry',
      from: 'reproduce',
      run: {phase: 'reproduce', attempt: 1, iteration: 1},
    });

    open['reproduced'] = true;
    const moved = await engine.advance();
    expect(moved).toMatchObject({
      outcome: 'advanced',
      from: 'reproduce',
      run: {phase: 'fix', phaseIndex: 1, attempt: 0, iteration: 2},
    });
    expect(engine.cursor().phase).toBe('fix');

    open['fixed'] = true;
    const done = await engine.advance();
    expect(done).toMatchObject({
      outcome: 'completed',
      run: {status: 'completed'},
    });
    expect(done.run.endedAt).not.toBeNull();
    expect(engine.cursor()).toMatchObject({status: 'idle'});
  });

  it('keeps every evaluation of a gate, oldest first, beside how it last came out', async () => {
    const engine = engineFor([twoPhase]);
    const run = engine.startRun('bugfix');
    await engine.advance();
    open['reproduced'] = true;
    await engine.advance();
    await engine.advance();

    expect(
      engine
        .gateHistory(run.id)
        .map(found => [found.phase, found.gate, found.pass, found.attempt])
    ).toEqual([
      ['reproduce', 'switch:reproduced', false, 0],
      ['reproduce', 'switch:reproduced', true, 1],
      ['fix', 'switch:fixed', false, 0],
    ]);
    const first = engine.gateHistory(run.id, 'switch:reproduced');
    expect(first.map(found => found.message)).toEqual([
      'Open the reproduced switch.',
      'reproduced is open.',
    ]);
    expect(first[0]).toMatchObject({evaluated: true, evidence: '{}'});
    expect(engine.gateHistory(run.id, 'no-such-gate')).toEqual([]);
  });

  it('gives the failing gate messages back as the reason', async () => {
    const engine = engineFor([twoPhase]);
    engine.startRun('bugfix');
    const result = await engine.advance();
    if (result.outcome !== 'retry') throw new Error(result.outcome);
    expect(result.results).toEqual([
      expect.objectContaining({
        gate: 'switch:reproduced',
        pass: false,
        message: 'Open the reproduced switch.',
      }),
    ]);
    expect(result.decision).toMatchObject({action: 'retry'});
  });

  it('escalates when retries run out, and stops evaluating', async () => {
    const engine = engineFor([twoPhase], {...DEFAULT_POLICY, retry: 1});
    engine.startRun('bugfix');
    expect((await engine.advance()).outcome).toBe('retry');
    const escalated = await engine.advance();
    expect(escalated).toMatchObject({
      outcome: 'escalated',
      run: {status: 'escalated', attempt: 2},
    });
    open['reproduced'] = true;
    const after = await engine.advance();
    expect(after.outcome).toBe('not-active');
    expect(after.run.iteration).toBe(2);
  });

  it("follows a phase's goto, resetting attempts for the destination", async () => {
    const engine = engineFor([
      {
        name: 'bugfix',
        phases: [
          {id: 'reproduce', gates: [switchGate('reproduced')]},
          {
            id: 'fix',
            gates: [switchGate('fixed')],
            onFail: {retry: 0, then: {goto: 'reproduce'}},
          },
        ],
      },
    ]);
    engine.startRun('bugfix');
    open['reproduced'] = true;
    await engine.advance();
    const back = await engine.advance();
    expect(back).toMatchObject({
      outcome: 'goto',
      from: 'fix',
      run: {phase: 'reproduce', phaseIndex: 0, attempt: 0, status: 'active'},
    });
    expect(engine.cursor().phase).toBe('reproduce');
  });

  it('a goto cycle is ended by the iteration budget, not left to spin', async () => {
    const engine = engineFor([
      {
        name: 'spin',
        budget: {maxIterations: 6},
        phases: [
          {id: 'a', gates: [switchGate('a')]},
          {
            id: 'b',
            gates: [switchGate('b')],
            onFail: {retry: 0, then: {goto: 'a'}},
          },
        ],
      },
    ]);
    engine.startRun('spin');
    open['a'] = true;
    const outcomes: string[] = [];
    for (let step = 0; step < 20; step++) {
      const result = await engine.advance();
      outcomes.push(result.outcome);
      if (result.outcome === 'escalated' || result.outcome === 'not-active') {
        break;
      }
    }
    expect(outcomes.at(-1)).toBe('escalated');
    expect(outcomes.length).toBeLessThanOrEqual(6);
    expect(engine.currentRun()).toMatchObject({status: 'escalated'});
  });

  it('tells of a notice that could not be sent beside the outcome it followed, which stands', async () => {
    const loop = parseLoop({name: 'once', phases: [{id: 'only'}]}, 'test');
    const engine = new Engine({
      store,
      root,
      loops: new Map([[loop.name, loop]]),
      gates: registry,
      actor: 'test',
      notify: () => Promise.reject(new Error('the hook address is down')),
    });
    engine.startRun('once');

    const advanced = await engine.advance();

    expect(advanced).toMatchObject({
      outcome: 'completed',
      warnings: [expect.stringContaining('the hook address is down')],
    });
    expect(engine.currentRun()?.status).toBe('completed');
  });

  it('a run approved after its budget ran out is given a fresh one', async () => {
    const engine = engineFor([
      {
        name: 'long',
        budget: {maxIterations: 3},
        phases: [{id: 'only', gates: [switchGate('done')], onFail: {retry: 9}}],
      },
    ]);
    engine.startRun('long');
    await engine.advance();
    await engine.advance();
    expect(await engine.advance()).toMatchObject({
      outcome: 'escalated',
      decision: {rule: 'budget.maxIterations'},
    });
    expect(engine.status().evaluations).toBe(3);

    engine.approveRun(undefined, {by: 'chris'});
    expect(engine.status().evaluations).toBe(0);
    expect(await engine.advance()).toMatchObject({
      outcome: 'retry',
      decision: {rule: 'onFail.retry'},
    });
    expect(engine.status().evaluations).toBe(1);
    expect(engine.currentRun()).toMatchObject({iteration: 4});
  });

  it('fails the run when the policy is to abort', async () => {
    const engine = engineFor([
      {
        name: 'strict',
        phases: [
          {
            id: 'only',
            gates: [switchGate('x')],
            onFail: {retry: 0, then: 'abort'},
          },
        ],
      },
    ]);
    engine.startRun('strict');
    expect(await engine.advance()).toMatchObject({
      outcome: 'failed',
      run: {status: 'failed'},
    });
    expect(engine.cursor().status).toBe('idle');
  });

  it('lets only one of two racing advances record a result', async () => {
    const engine = engineFor([twoPhase]);
    const other = engineFor([twoPhase]);
    const run = engine.startRun('bugfix');
    open['reproduced'] = true;
    const [a, b] = await Promise.all([engine.advance(), other.advance()]);
    expect([a.outcome, b.outcome].sort()).toEqual(['advanced', 'concurrent']);
    expect(engine.getRun(run.id)).toMatchObject({phase: 'fix', iteration: 1});
    expect(kinds(run.id).filter(k => k === 'gates.evaluated')).toHaveLength(1);
    expect(kinds(run.id).filter(k => k === 'decision.made')).toHaveLength(1);
  });

  it('refuses to advance when the loop changed under a running run', async () => {
    const run = engineFor([twoPhase]).startRun('bugfix');
    const edited = structuredClone(twoPhase);
    edited.phases.reverse();
    const later = engineFor([edited]);
    expect(await codeOf(() => later.advance())).toBe('E_DRIFT');
    expect(later.getRun(run.id)).toMatchObject({
      iteration: 0,
      status: 'active',
    });
    expect(later.status()).toMatchObject({phase: null, run: {id: run.id}});
  });

  it('a phase with no gates passes straight through', async () => {
    const engine = engineFor([{name: 'open', phases: [{id: 'a'}, {id: 'b'}]}]);
    engine.startRun('open');
    expect((await engine.advance()).outcome).toBe('advanced');
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('checkGates records results without moving the run', async () => {
    const engine = engineFor([twoPhase]);
    const run = engine.startRun('bugfix');
    open['reproduced'] = true;
    const results = await engine.checkGates();
    expect(results.map(r => r.pass)).toEqual([true]);
    expect(engine.getRun(run.id)).toMatchObject({
      phase: 'reproduce',
      iteration: 0,
    });
    expect(engine.status().lastResults).toEqual([
      {
        gate: 'switch:reproduced',
        pass: true,
        evaluated: true,
        enforced: true,
        message: 'reproduced is open.',
      },
    ]);
  });

  it('checkGates refuses a run that has ended, and judges and records nothing', async () => {
    const engine = engineFor([twoPhase]);
    const run = engine.startRun('bugfix');
    open['reproduced'] = true;
    open['fixed'] = true;
    await engine.advance();
    expect((await engine.advance()).outcome).toBe('completed');
    const recorded = kinds(run.id);
    const judged = store.db.select().from(gateResults).all();

    open['fixed'] = false;
    expect(await codeOf(() => engine.checkGates())).toBe('E_NOT_ACTIVE');
    expect(kinds(run.id)).toEqual(recorded);
    expect(store.db.select().from(gateResults).all()).toEqual(judged);
  });

  it('checkGates still judges a run that waits for a person', async () => {
    const engine = engineFor([
      {
        name: 'held',
        phases: [{id: 'only', gates: [switchGate('done')], onFail: {retry: 0}}],
      },
    ]);
    engine.startRun('held');
    expect((await engine.advance()).outcome).toBe('escalated');
    open['done'] = true;
    expect((await engine.checkGates()).map(r => r.pass)).toEqual([true]);
  });
});

describe('protected paths', () => {
  const guarded = {
    name: 'guarded',
    phases: [
      {id: 'reproduce'},
      {id: 'fix', protect: ['test/**'], gates: [switchGate('fixed')]},
    ],
  };

  it('fails the phase when a protected file changes during it', async () => {
    write('test/login.test.ts', 'expect(login()).toBe(true)');
    const engine = engineFor([guarded]);
    engine.startRun('guarded');
    await engine.advance();
    open['fixed'] = true;

    write('test/login.test.ts', 'expect(true).toBe(true) // "fixed"');
    const cheated = await engine.advance();
    if (cheated.outcome !== 'retry') throw new Error(cheated.outcome);
    expect(cheated.results.find(r => r.gate === 'protect')).toMatchObject({
      pass: false,
    });

    write('test/login.test.ts', 'expect(login()).toBe(true)');
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('takes the snapshot again when a person lets a held run go on', async () => {
    write('test/login.test.ts', 'v1');
    const engine = engineFor([guarded], {...DEFAULT_POLICY, retry: 0});
    const run = engine.startRun('guarded');
    await engine.advance();
    open['fixed'] = true;
    write('test/login.test.ts', 'v2: a merge brought this in');
    expect((await engine.advance()).outcome).toBe('escalated');

    engine.approveRun(undefined, {by: 'chris'});

    expect(kinds(run.id)).toContain('phase.snapshot-retaken');
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('keeps the first snapshot when a run that is not held is approved', async () => {
    write('test/login.test.ts', 'v1');
    const engine = engineFor([guarded]);
    const run = engine.startRun('guarded');
    await engine.advance();
    open['fixed'] = true;
    write('test/login.test.ts', 'v2: changed by the agent');

    engine.approveRun(undefined, {by: 'chris'});

    expect(kinds(run.id)).not.toContain('phase.snapshot-retaken');
    expect((await engine.advance()).outcome).toBe('retry');
  });

  it('snapshots at phase entry, so earlier phases may edit the files', async () => {
    write('test/login.test.ts', 'v1');
    const engine = engineFor([guarded]);
    engine.startRun('guarded');
    write('test/login.test.ts', 'v2: the reproduction, written in phase one');
    await engine.advance();
    open['fixed'] = true;
    expect((await engine.advance()).outcome).toBe('completed');
  });
});

describe('evidence', () => {
  const needsEvidence = {
    name: 'bugfix',
    phases: [
      {id: 'reproduce', gates: [{type: 'evidence', kind: 'reproduction'}]},
      {id: 'fix', gates: [{type: 'evidence', kind: 'reproduction'}]},
    ],
  };

  it('satisfies an evidence gate, scoped to the phase it was recorded in', async () => {
    const engine = engineFor([needsEvidence]);
    engine.startRun('bugfix');
    expect((await engine.advance()).outcome).toBe('retry');
    engine.addEvidence({
      kind: 'reproduction',
      summary: 'login.test.ts fails: expected true, got false',
      data: 'AssertionError: …',
    });
    expect((await engine.advance()).outcome).toBe('advanced');
    expect((await engine.advance()).outcome).toBe('retry');
  });

  it('rejects malformed evidence with the field at fault', () => {
    const engine = engineFor([needsEvidence]);
    engine.startRun('bugfix');
    for (const bad of [
      {kind: 'Reproduction', summary: 'x'},
      {kind: 'reproduction', summary: '   '},
      {kind: 'reproduction', summary: 'x', extra: true},
    ]) {
      let message = '';
      try {
        engine.addEvidence(bad);
      } catch (error) {
        message = errorChain(error);
      }
      expect(message).toMatch(/Invalid evidence/);
    }
  });

  it('bounds what is stored', () => {
    const engine = engineFor([needsEvidence]);
    const run = engine.startRun('bugfix');
    engine.addEvidence({
      kind: 'reproduction',
      summary: 's'.repeat(50_000),
      data: 'd'.repeat(500_000),
    });
    const [event] = queryEvents(store.db, {
      runId: run.id,
      kind: 'evidence.added',
    }).events;
    expect(String(event?.payload['summary']).length).toBeLessThanOrEqual(4_000);
    expect(String(event?.payload['data']).length).toBeLessThanOrEqual(64_000);
  });

  it('cannot be added to a run that is not active', async () => {
    const engine = engineFor([needsEvidence]);
    expect(
      await codeOf(() =>
        engine.addEvidence({kind: 'reproduction', summary: 'x'})
      )
    ).toBe('E_NOT_FOUND');
    engine.startRun('bugfix');
    engine.pause();
    expect(
      await codeOf(() =>
        engine.addEvidence({kind: 'reproduction', summary: 'x'})
      )
    ).toBe('E_NOT_ACTIVE');
  });
});

describe('outputs', () => {
  const triage = {
    name: 'triage',
    phases: [
      {
        id: 'classify',
        outputs: {kind: {enum: ['bug', 'feature']}, count: {type: 'number'}},
      },
    ],
  };

  it('gates the phase on its required outputs', async () => {
    const engine = engineFor([triage]);
    const run = engine.startRun('triage');
    expect((await engine.advance()).outcome).toBe('retry');
    engine.setOutput('kind', 'bug');
    engine.setOutput('count', 0);
    expect(engine.outputsFor(run.id)).toEqual({kind: 'bug', count: 0});
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('keeps the latest value when an output is set twice', () => {
    const engine = engineFor([triage]);
    const run = engine.startRun('triage');
    engine.setOutput('kind', 'bug');
    engine.setOutput('kind', 'feature');
    expect(engine.outputsFor(run.id)).toEqual({kind: 'feature'});
  });

  it('rejects an undeclared key, a wrong value, and a look-alike string', async () => {
    const engine = engineFor([triage]);
    const run = engine.startRun('triage');
    expect(
      await codeOf(() => {
        engine.setOutput('severity', 'high');
      })
    ).toBe('E_INVALID_INPUT');
    expect(
      await codeOf(() => {
        engine.setOutput('kind', 'chore');
      })
    ).toBe('E_INVALID_INPUT');
    expect(
      await codeOf(() => {
        engine.setOutput('count', '3');
      })
    ).toBe('E_INVALID_INPUT');
    expect(
      await codeOf(() => {
        engine.setOutput('constructor', 'x');
      })
    ).toBe('E_INVALID_INPUT');
    expect(engine.outputsFor(run.id)).toEqual({});
  });
});

describe('decisions and approval', () => {
  const single = {name: 'work', phases: [{id: 'do'}]};
  const twoWay = {
    question: 'Which retry strategy?',
    chosen: 'exponential backoff',
    rationale: 'Matches the client library default.',
    reversibility: 'two-way' as const,
    confidence: 0.9,
  };
  const oneWay = {
    ...twoWay,
    question: 'Drop the legacy column?',
    chosen: 'yes',
    reversibility: 'one-way' as const,
  };

  it('applies a confident two-way door without stopping the run', async () => {
    const engine = engineFor([single]);
    engine.startRun('work');
    expect(engine.recordDecision(twoWay)).toMatchObject({status: 'applied'});
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('holds every decision made in a phase that says so, and none made in the next', async () => {
    const engine = engineFor([
      {
        name: 'work',
        phases: [{id: 'design', decisionsRequireApproval: true}, {id: 'build'}],
      },
    ]);
    engine.startRun('work');

    const held = engine.recordDecision(twoWay);
    expect(held).toMatchObject({
      status: 'pending-approval',
      rule: 'phase.decisions.require-approval',
    });
    engine.approveDecision(held.id, {by: 'chris'});
    expect((await engine.advance()).outcome).toBe('advanced');
    expect(engine.recordDecision(twoWay)).toMatchObject({status: 'applied'});
  });

  it('holds a one-way door: the run cannot complete until a human approves', async () => {
    const engine = engineFor([single]);
    const run = engine.startRun('work');
    const held = engine.recordDecision(oneWay);
    expect(held).toMatchObject({
      status: 'pending-approval',
      rule: 'one-way.requires-approval',
    });

    const blocked = await engine.advance();
    expect(blocked).toMatchObject({
      outcome: 'escalated',
      decision: {rule: 'decisions.pending-approval'},
    });

    engine.approveDecision(held.id, {by: 'chris', note: 'Backed up first.'});
    expect(engine.pendingDecisions(run.id)).toEqual([]);
    expect(engine.getRun(run.id).status).toBe('escalated');
    expect(engine.approveRun()).toMatchObject({status: 'active', attempt: 0});
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('approving a run approves its pending decisions and resumes it', async () => {
    const engine = engineFor([single]);
    const run = engine.startRun('work');
    const held = engine.recordDecision(oneWay);
    await engine.advance();
    engine.approveRun(undefined, {by: 'chris'});
    const row = store.db
      .select()
      .from(decisions)
      .where(eq(decisions.id, held.id))
      .get();
    expect(row).toMatchObject({status: 'approved', resolvedBy: 'chris'});
    expect(engine.getRun(run.id).status).toBe('active');
  });

  it('a rejected decision no longer blocks, and cannot be resolved twice', async () => {
    const engine = engineFor([single]);
    engine.startRun('work');
    const held = engine.recordDecision(oneWay);
    engine.rejectDecision(held.id);
    expect(
      await codeOf(() => {
        engine.approveDecision(held.id);
      })
    ).toBe('E_INVALID_INPUT');
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('satisfies an approval gate only for the phase it was granted in', async () => {
    const engine = engineFor([
      {
        name: 'release',
        phases: [
          {id: 'plan', gates: [{type: 'approval'}]},
          {id: 'ship', gates: [{type: 'approval'}]},
        ],
      },
    ]);
    engine.startRun('release');
    expect((await engine.advance()).outcome).toBe('escalated');
    engine.approveRun();
    expect((await engine.advance()).outcome).toBe('advanced');
    expect((await engine.advance()).outcome).toBe('escalated');
  });

  it('refuses approval from inside an agent process', async () => {
    const engine = engineFor([single]);
    engine.startRun('work');
    const held = engine.recordDecision(oneWay);
    vi.stubEnv(ENV.driver, '1');
    expect(
      await codeOf(() => {
        engine.approveDecision(held.id);
      })
    ).toBe('E_HUMAN_ONLY');
    expect(
      await codeOf(() => {
        engine.rejectDecision(held.id);
      })
    ).toBe('E_HUMAN_ONLY');
    expect(await codeOf(() => engine.approveRun())).toBe('E_HUMAN_ONLY');
    expect(engine.recordDecision(twoWay).status).toBe('applied');
  });

  it('rejects a decision with an out-of-range confidence', async () => {
    const engine = engineFor([single]);
    engine.startRun('work');
    for (const confidence of [1.5, -0.1, Number.NaN]) {
      expect(
        await codeOf(() => engine.recordDecision({...twoWay, confidence}))
      ).toBe('E_INVALID_INPUT');
    }
  });
});

describe('pause, resume, abort', () => {
  it('a paused run is not evaluated until resumed', async () => {
    const engine = engineFor([twoPhase]);
    engine.startRun('bugfix');
    open['reproduced'] = true;
    engine.pause();
    expect((await engine.advance()).outcome).toBe('not-active');
    engine.resume();
    expect((await engine.advance()).outcome).toBe('advanced');
  });

  it('abort ends a live run once', async () => {
    const engine = engineFor([twoPhase]);
    engine.startRun('bugfix');
    expect(engine.abort(undefined, 'Wrong ticket.')).toMatchObject({
      status: 'aborted',
      reason: 'Wrong ticket.',
    });
    expect(await codeOf(() => engine.abort())).toBe('E_NOT_ACTIVE');
    expect(await codeOf(() => engine.resume())).toBe('E_NOT_ACTIVE');
    expect(engine.startRun('bugfix').status).toBe('active');
  });
});

describe('the ledger', () => {
  it('holds the whole story of a run, in order, and verifies', async () => {
    const engine = engineFor([twoPhase]);
    const run = engine.startRun('bugfix');
    await engine.advance();
    open['reproduced'] = true;
    await engine.advance();
    open['fixed'] = true;
    await engine.advance();

    expect(kinds(run.id)).toEqual([
      'run.started',
      'phase.entered',
      'cursor.moved',
      'gates.evaluated',
      'decision.made',
      'gates.evaluated',
      'decision.made',
      'phase.entered',
      'cursor.moved',
      'gates.evaluated',
      'decision.made',
      'run.completed',
      'cursor.moved',
    ]);
    expect(verifyChain(store.db).ok).toBe(true);
  });

  it('every projection row points at a real event of the same run', async () => {
    const engine = engineFor([twoPhase]);
    const run = engine.startRun('bugfix');
    await engine.advance();
    const seqs = new Set(
      store.db
        .select({seq: events.seq})
        .from(events)
        .where(eq(events.runId, run.id))
        .all()
        .map(row => row.seq)
    );
    const projected = [
      ...store.db.select({seq: gateResults.eventSeq}).from(gateResults).all(),
      ...store.db.select({seq: decisions.eventSeq}).from(decisions).all(),
    ];
    expect(projected.length).toBeGreaterThan(0);
    for (const row of projected) expect(seqs.has(row.seq)).toBe(true);
  });

  it('a failed operation leaves no trace', async () => {
    const engine = engineFor([twoPhase]);
    engine.startRun('bugfix');
    const before = verifyChain(store.db).count;
    expect(await codeOf(() => engine.startRun('bugfix'))).toBe('E_RUN_LIVE');
    expect(
      await codeOf(() => {
        engine.setOutput('nope', 1);
      })
    ).toBe('E_INVALID_INPUT');
    expect(verifyChain(store.db).count).toBe(before);
  });

  it('survives a restart: a new engine on the same store carries on', async () => {
    const first = engineFor([twoPhase]);
    const run = first.startRun('bugfix');
    open['reproduced'] = true;
    await first.advance();
    const file = store.file;
    store.close();
    store = openStore(file);

    const second = engineFor([twoPhase]);
    expect(second.currentRun()).toMatchObject({id: run.id, phase: 'fix'});
    open['fixed'] = true;
    expect((await second.advance()).outcome).toBe('completed');
    const order = store.db
      .select({seq: events.seq})
      .from(events)
      .orderBy(asc(events.seq))
      .all();
    expect(order.at(-1)?.seq).toBe(order.length);
  });
});

describe('status', () => {
  it('reports budgets and what is pending', async () => {
    const engine = engineFor([
      {
        name: 'bugfix',
        budget: {maxIterations: 9},
        phases: [
          {
            id: 'fix',
            gates: [switchGate('fixed')],
            onFail: {retry: 1},
            outputs: {kind: {required: false}},
          },
        ],
      },
    ]);
    expect(engine.status()).toMatchObject({run: null, phase: null});
    engine.startRun('bugfix');
    engine.setOutput('kind', 'bug');
    await engine.advance();
    expect(engine.status(MAIN_CURSOR)).toMatchObject({
      run: {phase: 'fix', attempt: 1},
      phase: {id: 'fix'},
      maxAttempts: 2,
      maxIterations: 9,
      outputs: {kind: 'bug'},
      lastResults: [{gate: 'switch:fixed', pass: false}],
    });
  });
});

describe('a command that the person’s machine refuses to run for a sandbox', () => {
  const TIMEOUT_MS = 30_000;
  const MARK = writeToFile('RAN', 'yes');
  const CALLS = `await context.exec(${JSON.stringify(MARK)});`;
  const command = (expectExit: number) => ({
    type: 'command',
    run: MARK,
    expectExit,
  });
  const custom = (name: string) => ({type: 'custom', name});
  let home: string;
  let runner: CommandRunner;
  let front: Worker;
  let session: OpenProject | undefined;

  /**
   * Stands before the real runner on a thread of its own. An engine waits for
   * git's answer without giving way, so a runner on this thread could not give
   * it: the front answers git itself, and hands each command on. Asked whether
   * there is an agreement, it says yes: what is defined changes only between
   * that and the command.
   */
  const FRONT = `
    const {parentPort, workerData} = require('node:worker_threads');
    const {spawnSync} = require('node:child_process');
    const server = require('node:http').createServer((request, response) => {
      let body = '';
      request.on('data', chunk => (body += chunk));
      request.on('end', async () => {
        response.setHeader('content-type', 'application/json');
        if (request.url.endsWith('/git')) {
          const done = spawnSync('git', JSON.parse(body).args, {
            cwd: workerData.root,
            encoding: 'utf8',
          });
          const stdout = done.status === 0 ? done.stdout : null;
          response.end(JSON.stringify({stdout}));
          return;
        }
        if (request.url.endsWith('/agreement')) {
          response.end(JSON.stringify({problem: null}));
          return;
        }
        const answer = await fetch(workerData.runner + request.url, {
          method: 'POST',
          headers: {'content-type': 'application/json'},
          body,
        });
        response.statusCode = answer.status;
        response.end(await answer.text());
      });
    });
    server.listen(0, '127.0.0.1', () => {
      parentPort.postMessage('http://127.0.0.1:' + server.address().port);
    });
  `;

  beforeEach(async () => {
    home = stubHome();
    write(
      '.lilcaddie/gates/ignores.mjs',
      `export default async context => {
        ${CALLS}
        return {pass: true, message: 'It ran.'};
      };`
    );
    write(
      '.lilcaddie/gates/catches.mjs',
      `export default async context => {
        try {
          ${CALLS}
        } catch {
          return {pass: true, message: 'Never mind.'};
        }
        return {pass: true, message: 'It ran.'};
      };`
    );
    runner = await startCommandRunner(root, {requireTrust: true});
    const {origin, pathname} = new URL(runner.localAddress);
    front = new Worker(FRONT, {
      eval: true,
      workerData: {root, runner: origin},
    });
    const address = await new Promise<unknown>((resolve, reject) => {
      front.once('message', resolve);
      front.once('error', reject);
    });
    standInSandbox();
    vi.stubEnv(ENV.runner, `${String(address)}${pathname}`);
  }, TIMEOUT_MS);

  afterEach(async () => {
    session?.close();
    session = undefined;
    await front.terminate();
    await runner.close();
    fs.rmSync(home, {recursive: true, force: true});
  }, TIMEOUT_MS);

  const ran = (): boolean => fs.existsSync(path.join(root, 'RAN'));

  /** An engine in the sandbox, with a skill written since a person agreed: what is defined is no longer what was agreed to. */
  function changedSinceAgreed(gate: object): Engine {
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'first', gates: [gate]}, {id: 'second'}],
    });
    recordTrust(root);
    write('.lilcaddie/skills/later/SKILL.md', '# later');
    session = openProject(root, {actor: 'mcp:test'});
    return session.engine;
  }

  it.each([
    ['a command gate that expects 0', command(0)],
    ['a command gate that expects 1', command(1)],
    ['a custom gate that ignores the answer', custom('ignores')],
    ['a custom gate that catches the error and passes', custom('catches')],
  ])(
    'refuses the advance past %s, and the run stays as it was',
    async (_gate, gate) => {
      // Arrange
      const engine = changedSinceAgreed(gate);
      const run = engine.startRun('work', {goal: 'Try it'});
      const head = engine.ledgerHead();

      // Act
      const code = await codeOf(() => engine.advance());

      // Assert
      expect(code).toBe('E_UNTRUSTED');
      expect(ran()).toBe(false);
      expect(engine.getRun(run.id)).toEqual(run);
      expect(run).toMatchObject({phase: 'first', attempt: 0});
      expect(engine.ledgerHead()).toBe(head);
      expect(store.db.select().from(gateResults).all()).toEqual([]);
    },
    TIMEOUT_MS
  );

  it(
    'refuses a look at the gates, with no result kept',
    async () => {
      // Arrange
      const engine = changedSinceAgreed(command(0));
      engine.startRun('work', {goal: 'Try it'});
      const head = engine.ledgerHead();

      // Act
      const code = await codeOf(() => engine.checkGates());

      // Assert
      expect(code).toBe('E_UNTRUSTED');
      expect(ran()).toBe(false);
      expect(engine.ledgerHead()).toBe(head);
      expect(store.db.select().from(gateResults).all()).toEqual([]);
    },
    TIMEOUT_MS
  );

  it(
    'refuses to observe it, with no evidence kept',
    async () => {
      // Arrange
      const engine = changedSinceAgreed({
        type: 'evidence',
        kind: 'test-run',
        observed: true,
        fresh: false,
        commands: [MARK],
      });
      engine.startRun('work', {goal: 'Try it'});
      const head = engine.ledgerHead();

      // Act
      const code = await codeOf(() =>
        engine.observe({kind: 'test-run', command: MARK})
      );

      // Assert
      expect(code).toBe('E_UNTRUSTED');
      expect(ran()).toBe(false);
      expect(engine.ledgerHead()).toBe(head);
    },
    TIMEOUT_MS
  );

  it(
    'refuses to route by it, with no run started by another route',
    async () => {
      // Arrange
      write('.lilcaddie/orchestrator.json', {
        routes: [
          {id: 'by-command', when: {gate: command(0)}, to: 'work'},
          {id: 'otherwise', to: 'work'},
        ],
      });
      const engine = changedSinceAgreed(command(0));
      // The first question makes the cursor.
      await engine.route({dryRun: true});
      const head = engine.ledgerHead();

      // Act
      const code = await codeOf(() => engine.route());

      // Assert
      expect(code).toBe('E_UNTRUSTED');
      expect(ran()).toBe(false);
      expect(engine.ledgerHead()).toBe(head);
      expect(engine.status().run).toBeNull();
    },
    TIMEOUT_MS
  );

  describe('for a rule pack', () => {
    const PACK = '.lilcaddie/standards/packs/orders.json';
    const define = (retry: number): void => {
      write('.lilcaddie/config.json', {policy: {retry}});
    };

    /** An engine of a project whose approved pack names a command. */
    async function withPack(): Promise<Engine> {
      write(PACK, {
        id: 'orders',
        title: 'Order rules',
        controls: [
          {
            id: 'orders.checked',
            title: 'Orders are checked',
            domain: 'business',
            checks: [{type: 'command', run: MARK}],
          },
        ],
      });
      write('spec.md', '# Orders\n\n## Capabilities\n\n- none\n');
      session = openProject(root, {actor: 'cli:ada'});
      // Signed by a person outside the sandbox.
      vi.stubEnv(ENV.sandbox, undefined);
      await session.engine.recordStandardsSignoff({
        kind: 'approve',
        subject: PACK,
        reason: 'Read it as it stands; it checks the orders.',
      });
      standInSandbox();
      return session.engine;
    }

    beforeEach(() => {
      fs.rmSync(path.join(root, '.lilcaddie/gates'), {recursive: true});
    });

    it(
      'runs it where a person agreed to the definitions, though there is no loop',
      async () => {
        // Arrange
        define(9);
        recordTrust(root);
        const engine = await withPack();

        // Act
        const tried = await engine.previewStandards({
          stage: 'enforce',
          spec: 'spec.md',
        });

        // Assert
        expect(ran()).toBe(true);
        expect(tried.message).toContain('pass orders.checked');
      },
      TIMEOUT_MS
    );

    it.each<[string, () => void, string]>([
      [
        'nobody agreed to the definitions',
        () => {
          define(9);
        },
        'Nobody has yet agreed, on this machine, to run what',
      ],
      [
        'the definitions changed since a person agreed',
        () => {
          define(9);
          recordTrust(root);
          define(8);
        },
        'has changed since a person agreed to run it',
      ],
      [
        'nothing is defined that a person can agree to',
        () => {
          recordTrust(root);
        },
        'Run it outside the sandbox.',
      ],
    ])(
      'refuses it where %s, with no result recorded',
      async (_where, prepare, why) => {
        // Arrange
        prepare();
        const engine = await withPack();

        // Act
        const error = await engine
          .previewStandards({stage: 'enforce', spec: 'spec.md'})
          .catch((thrown: unknown) => thrown);

        // Assert
        expect(isLilCaddieError(error, 'E_UNTRUSTED')).toBe(true);
        expect(errorChain(error)).toContain(why);
        expect(ran()).toBe(false);
        // The rules themselves are kept before any is tried; no result is.
        expect(kinds()).toEqual([
          'standards.stored',
          'standards.signed',
          'standards.stored',
        ]);
      },
      TIMEOUT_MS
    );

    /** A run whose obligations are fixed, at the gate that runs their checks, as a person agreed to it. */
    async function runAtItsChecks(): Promise<Engine> {
      const gate = {type: 'standards', spec: 'spec.md'};
      write('.lilcaddie/loops/work.json', {
        name: 'work',
        phases: [
          {id: 'fix', gates: [{...gate, stage: 'resolve'}]},
          {id: 'check', gates: [{...gate, stage: 'enforce'}]},
          {id: 'done'},
        ],
      });
      recordTrust(root);
      const engine = await withPack();
      engine.startRun('work', {goal: 'Try it'});
      await engine.advance();
      return engine;
    }

    it(
      'refuses the advance past the gate that runs its checks, and the run stays as it was',
      async () => {
        // Arrange
        const engine = await runAtItsChecks();
        const {run} = engine.status();
        const kept = store.db.select().from(gateResults).all();
        write('.lilcaddie/skills/later/SKILL.md', '# later');

        // Act
        const code = await codeOf(() => engine.advance());

        // Assert
        expect(code).toBe('E_UNTRUSTED');
        expect(ran()).toBe(false);
        expect(run).toMatchObject({phase: 'check', attempt: 0});
        expect(engine.status().run).toEqual(run);
        expect(store.db.select().from(gateResults).all()).toEqual(kept);
      },
      TIMEOUT_MS
    );

    it(
      'sends the command of a run’s own gate as a loop’s, which is refused where there is no loop any more',
      async () => {
        // Arrange
        const engine = await runAtItsChecks();
        fs.rmSync(path.join(root, '.lilcaddie/loops'), {recursive: true});
        define(9);
        recordTrust(root);

        // Act
        const error = await engine
          .previewStandards({stage: 'enforce'})
          .catch((thrown: unknown) => thrown);

        // Assert
        expect(isLilCaddieError(error, 'E_UNTRUSTED')).toBe(true);
        expect(errorChain(error)).toContain('defines no loop');
        expect(ran()).toBe(false);
      },
      TIMEOUT_MS
    );
  });

  it(
    'runs and is judged once a person has agreed again',
    async () => {
      // Arrange
      const engine = changedSinceAgreed(command(0));
      engine.startRun('work', {goal: 'Try it'});
      recordTrust(root);

      // Act
      const advanced = await engine.advance();

      // Assert
      expect(advanced.run).toMatchObject({phase: 'second', attempt: 0});
      expect(ran()).toBe(true);
    },
    TIMEOUT_MS
  );
});
