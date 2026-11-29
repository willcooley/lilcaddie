import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLooprigError, sha256} from '@looprig/shared';

import {parseLoop, type Loop} from '../loop/definition.js';
import {parseOrchestrator} from '../orchestrator/routes.js';
import {worktreeFingerprint} from '../orchestrator/worktree.js';
import {appendEvent, queryEvents, verifyChain} from '../store/ledger.js';
import {artifacts} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {
  allowLongTests,
  exitWith,
  sleepFor,
  writeFixture,
} from '@looprig/testing';
import {Engine} from './engine.js';

// Routes and fingerprints run shell commands and git.
allowLongTests();

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-routing-'));
  store = openStore(path.join(root, '.looprig', 'state', 'looprig.db'));
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function git(...args: string[]): void {
  execFileSync('git', args, {cwd: root, stdio: 'ignore'});
}

/** triage classifies; bugfix and feature pass straight through. */
const definitions = [
  {
    name: 'triage',
    phases: [{id: 'classify', outputs: {kind: {enum: ['bug', 'feature']}}}],
  },
  {name: 'bugfix', phases: [{id: 'fix'}]},
  {name: 'feature', phases: [{id: 'build'}]},
  {
    name: 'doomed',
    phases: [
      {
        id: 'try',
        gates: [{type: 'file', path: 'never-created.txt'}],
        onFail: {retry: 0, then: 'abort'},
      },
    ],
  },
  {name: 'count', phases: [{id: 'tick', outputs: {n: {type: 'number'}}}]},
];

const triageRoutes = [
  {id: 'triage', when: {not: {run: 'triage'}}, to: 'triage'},
  {
    id: 'bug',
    when: {
      all: [{output: 'triage.kind', equals: 'bug'}, {not: {run: 'bugfix'}}],
    },
    to: 'bugfix',
    reason: 'Triage classified this as a bug.',
  },
  {
    id: 'feature',
    when: {
      all: [
        {output: 'triage.kind', equals: 'feature'},
        {not: {run: 'feature'}},
      ],
    },
    to: 'feature',
  },
  {
    id: 'finished',
    when: {
      any: [
        {run: 'bugfix', status: 'completed'},
        {run: 'feature', status: 'completed'},
      ],
    },
    to: '$done',
  },
];

function engineWith(routes?: unknown, extra: Record<string, unknown> = {}) {
  const loops = new Map<string, Loop>();
  for (const definition of definitions) {
    const loop = parseLoop(definition, 'test');
    loops.set(loop.name, loop);
  }
  return new Engine({
    store,
    root,
    loops,
    actor: 'test',
    orchestrator:
      routes === undefined
        ? undefined
        : parseOrchestrator({routes, ...extra}, loops, 'test'),
  });
}

const eventCount = () => verifyChain(store.db).count;

describe('route', () => {
  it('does nothing without an orchestrator', async () => {
    const result = await engineWith().route();
    expect(result).toMatchObject({action: 'none', run: null});
  });

  it('routes triage → bugfix → done from recorded outputs alone', async () => {
    const engine = engineWith(triageRoutes);

    const first = await engine.route();
    expect(first).toMatchObject({
      action: 'start',
      to: 'triage',
      route: 'triage',
      run: {loop: 'triage', status: 'active'},
      cursor: {status: 'running', hops: 1, route: 'triage'},
      dryRun: false,
    });

    engine.setOutput('kind', 'bug');
    expect((await engine.advance()).outcome).toBe('completed');

    const second = await engine.route();
    expect(second).toMatchObject({
      action: 'start',
      to: 'bugfix',
      route: 'bug',
      reason: 'Triage classified this as a bug.',
      cursor: {hops: 2},
    });
    // The trace shows what each route saw, in order.
    expect(second.traces).toEqual([
      {
        route: 'triage',
        to: 'triage',
        matched: false,
        why: 'not(run triage completed ×1)',
      },
      {
        route: 'bug',
        to: 'bugfix',
        matched: true,
        why: 'all(output triage.kind="bug" & not(run bugfix never))',
      },
    ]);

    expect((await engine.advance()).outcome).toBe('completed');
    const third = await engine.route();
    expect(third).toMatchObject({
      action: 'done',
      route: 'finished',
      cursor: {status: 'done'},
    });

    // Done is terminal for the epoch: routing again changes nothing.
    const before = eventCount();
    expect(await engine.route()).toMatchObject({action: 'done', dryRun: true});
    expect(eventCount()).toBe(before);
  });

  it('takes the other branch when the output says so', async () => {
    const engine = engineWith(triageRoutes);
    await engine.route();
    engine.setOutput('kind', 'feature');
    await engine.advance();
    expect(await engine.route()).toMatchObject({
      action: 'start',
      to: 'feature',
    });
  });

  it('never routes while a run is live', async () => {
    const engine = engineWith(triageRoutes);
    const started = await engine.route();
    const before = eventCount();
    const again = await engine.route();
    expect(again).toMatchObject({action: 'stay', run: {id: started.run?.id}});
    expect(eventCount()).toBe(before);
  });

  it('records why the cursor moved, in the ledger', async () => {
    const engine = engineWith(triageRoutes);
    await engine.route();
    const moves = queryEvents(store.db, {kind: 'cursor.moved'}).events.filter(
      event => event.payload['via'] === 'route'
    );
    expect(moves).toHaveLength(1);
    expect(moves[0]?.payload).toMatchObject({
      route: 'triage',
      reason: 'Route "triage" matched.',
      traces: [{route: 'triage', matched: true}],
    });
    expect(String(moves[0]?.payload['fingerprint'])).toMatch(/^[0-9a-f]{16}$/);
  });

  it('a dry run explains the decision and changes nothing', async () => {
    const engine = engineWith(triageRoutes);
    engine.cursor();
    const before = eventCount();
    const preview = await engine.route({dryRun: true});
    expect(preview).toMatchObject({
      action: 'start',
      to: 'triage',
      route: 'triage',
      run: null,
      cursor: {status: 'idle', hops: 0},
      dryRun: true,
    });
    expect(eventCount()).toBe(before);
    expect(engine.currentRun()).toBeNull();
  });

  it("uses a route's goal for the run it starts", async () => {
    const engine = engineWith([
      {id: 'go', to: 'bugfix', goal: 'Fix the login crash'},
    ]);
    expect((await engine.route()).run?.goal).toBe('Fix the login crash');
  });
});

describe('halting', () => {
  it('halts when no route matches, and stays halted', async () => {
    const engine = engineWith([
      {id: 'only', when: {output: 'kind', equals: 'bug'}, to: 'bugfix'},
    ]);
    const halted = await engine.route();
    expect(halted).toMatchObject({
      action: 'halt',
      route: null,
      reason: 'No route matched the current state.',
      cursor: {status: 'halted'},
    });
    const before = eventCount();
    expect(await engine.route()).toMatchObject({action: 'halt', dryRun: true});
    expect(eventCount()).toBe(before);
  });

  it('halts instead of retaking a route from an unchanged state', async () => {
    // "doomed" fails without changing anything, and the route still matches.
    // Without this check the orchestrator would restart it until the hop
    // budget ran out.
    const engine = engineWith([{id: 'again', to: 'doomed'}]);
    expect(await engine.route()).toMatchObject({action: 'start'});
    expect((await engine.advance()).outcome).toBe('failed');

    const second = await engine.route();
    expect(second).toMatchObject({action: 'halt', route: 'again'});
    expect(second.reason).toMatch(
      /No progress: route "again" was already taken/
    );
    expect(engine.cursor()).toMatchObject({status: 'halted', hops: 1});
  });

  it('retakes a route once the working tree has changed', async () => {
    git('init', '-q');
    write('.gitignore', '.looprig/state/\n');
    const engine = engineWith([{id: 'again', to: 'doomed'}]);
    await engine.route();
    await engine.advance();

    write('src/attempt.ts', 'a different approach');
    expect(await engine.route()).toMatchObject({
      action: 'start',
      to: 'doomed',
      cursor: {hops: 2},
    });
  });

  it('halts when the hop budget is spent, even though state keeps changing', async () => {
    const engine = engineWith([{id: 'tick', to: 'count'}], {maxHops: 2});
    for (let n = 0; n < 2; n++) {
      expect((await engine.route()).action).toBe('start');
      engine.setOutput('n', n); // a new output each time: real progress
      expect((await engine.advance()).outcome).toBe('completed');
    }
    const third = await engine.route();
    expect(third).toMatchObject({action: 'halt', cursor: {hops: 2}});
    expect(third.reason).toMatch(/Hop budget exhausted \(2\/2\)/);
  });

  it('a route may send the cursor to $halt on purpose', async () => {
    const engine = engineWith([
      {id: 'stop', to: '$halt', reason: 'Needs a human decision.'},
    ]);
    expect(await engine.route()).toMatchObject({
      action: 'halt',
      route: 'stop',
      reason: 'Needs a human decision.',
    });
  });
});

describe('epochs', () => {
  it("a reset begins a new epoch that earlier outputs don't steer", async () => {
    const engine = engineWith(triageRoutes);
    await engine.route();
    engine.setOutput('kind', 'bug');
    await engine.advance();
    await engine.route();
    await engine.advance();
    await engine.route(); // done

    const reset = engine.resetCursor({goal: 'Next ticket'});
    expect(reset).toMatchObject({
      epoch: 2,
      status: 'idle',
      runId: null,
      route: null,
      hops: 0,
      goal: 'Next ticket',
    });
    expect(engine.currentRun()).toBeNull();

    // In epoch 2 there has been no triage, so routing starts over rather than
    // reusing epoch 1's "bug" classification.
    const next = await engine.route();
    expect(next).toMatchObject({action: 'start', to: 'triage'});
    expect(next.run).toMatchObject({cursorEpoch: 2, goal: 'Next ticket'});
  });

  it('refuses to reset while a run is live', async () => {
    const engine = engineWith(triageRoutes);
    await engine.route();
    let caught: unknown;
    try {
      engine.resetCursor();
    } catch (error) {
      caught = error;
    }
    expect(isLooprigError(caught, 'E_RUN_LIVE')).toBe(true);
    expect(engine.cursor().epoch).toBe(1);
  });

  it('resets a halted cursor so work can continue', async () => {
    const engine = engineWith([
      {id: 'only', when: {output: 'kind'}, to: 'bugfix'},
    ]);
    await engine.route();
    expect(engine.cursor().status).toBe('halted');
    expect(engine.resetCursor()).toMatchObject({status: 'idle', epoch: 2});
  });
});

describe('concurrency', () => {
  it('lets only one of two racing routes start a run', async () => {
    const a = engineWith(triageRoutes);
    const b = engineWith(triageRoutes);
    a.cursor();
    // Both choose against cursor version 0. The winner starts its run. The
    // loser then finds the route already taken from this state, tries to halt
    // the cursor instead, and is refused by the cursor's compare-and-swap —
    // so it changes nothing. (The stale-decision guard in beginRun is a
    // different defence; the next test is the one that needs it.)
    const settled = await Promise.allSettled([a.route(), b.route()]);
    const won = settled.filter(s => s.status === 'fulfilled');
    const lost = settled.filter(s => s.status === 'rejected');
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect(isLooprigError(lost[0]?.reason, 'E_CURSOR_CONFLICT')).toBe(true);
    // Exactly one run exists, and the cursor moved exactly once by routing.
    const started = queryEvents(store.db, {kind: 'run.started'}).events;
    expect(started).toHaveLength(1);
    expect(a.cursor()).toMatchObject({hops: 1, status: 'running'});
  });

  it('refuses to act on a routing decision made against a stale cursor', async () => {
    // A slow process is still evaluating its route (a gate command) while a
    // fast one starts a run AND finishes it. When the slow one resumes, no
    // run is live and its own route was never taken, so nothing else would
    // stop it from starting a second loop on a decision made before the
    // first loop ran. Only the version check in beginRun catches this.
    const slow = engineWith([
      {
        id: 'slow',
        when: {
          gate: {
            type: 'command',
            run: sleepFor(1),
          },
        },
        to: 'feature',
      },
    ]);
    const fast = engineWith([
      {id: 'fast', when: {not: {run: 'bugfix'}}, to: 'bugfix'},
      {id: 'end', to: '$halt'},
    ]);
    fast.cursor();

    const pending = slow.route(); // reads the cursor, then waits on its gate
    await fast.route();
    expect((await fast.advance()).outcome).toBe('completed');
    expect(fast.cursor().status).toBe('idle'); // nothing live to block on

    let caught: unknown;
    try {
      await pending;
    } catch (error) {
      caught = error;
    }
    expect(isLooprigError(caught, 'E_CURSOR_CONFLICT')).toBe(true);
    const started = queryEvents(store.db, {kind: 'run.started'}).events;
    expect(started.map(event => event.payload['loop'])).toEqual(['bugfix']);
  });
});

describe('conditions against the real repository and store', () => {
  it('routes on a file and on a command gate', async () => {
    const engine = engineWith([
      {id: 'has-adr', when: {file: 'docs/adr/*.md'}, to: 'feature'},
      {
        id: 'node-works',
        when: {gate: {type: 'command', run: exitWith(0)}},
        to: 'bugfix',
      },
    ]);
    // A dry run changes nothing, so it runs no command: the condition that
    // needs one is taken as not met, and the answer says so.
    const dry = await engine.route({dryRun: true});
    expect(dry).toMatchObject({action: 'halt', to: null});
    expect(dry.reason).toContain('A dry run runs no command: 1 condition(s)');
    write('docs/adr/0001-store.md', '# ADR');
    expect(await engine.route({dryRun: true})).toMatchObject({to: 'feature'});
    // Routing for real runs it.
    fs.rmSync(path.join(root, 'docs'), {recursive: true});
    expect(await engine.route()).toMatchObject({to: 'bugfix'});
  });

  it('routes on an artifact only while the file is unedited', async () => {
    const engine = engineWith([
      {id: 'start', when: {not: {run: 'bugfix'}}, to: 'bugfix'},
      {id: 'reported', when: {artifact: 'run-report'}, to: '$done'},
      {id: 'missing', to: '$halt', reason: 'The report is missing or edited.'},
    ]);
    const {run} = await engine.route();
    await engine.advance();
    // Record a render directly rather than through a template, so this test
    // stays about routing: event and projection in one transaction, exactly
    // as the renderer writes them.
    write('docs/report.md', 'report v1');
    store.write(tx => {
      const event = appendEvent(tx, {
        runId: run?.id ?? null,
        kind: 'artifact.rendered',
        actor: 'test',
        payload: {name: 'run-report', path: 'docs/report.md'},
      });
      tx.insert(artifacts)
        .values({
          runId: run?.id ?? null,
          name: 'run-report',
          path: 'docs/report.md',
          sha256: sha256('report v1'),
          templateSha256: 't',
          dataSha256: 'd',
          eventSeq: event.seq,
          createdAt: event.createdAt,
        })
        .run();
    });
    expect(await engine.route({dryRun: true})).toMatchObject({action: 'done'});
    write('docs/report.md', 'report v1, hand-edited');
    expect(await engine.route({dryRun: true})).toMatchObject({
      action: 'halt',
      route: 'missing',
    });
  });
});

describe('worktreeFingerprint', () => {
  it('is null outside a git repository: "cannot tell", not "unchanged"', () => {
    expect(worktreeFingerprint(root)).toBeNull();
  });

  it('works before the first commit and is stable when nothing changes', () => {
    git('init', '-q');
    write('a.txt', 'one');
    const first = worktreeFingerprint(root);
    expect(first).toMatch(/^[0-9a-f]{16}$/);
    expect(worktreeFingerprint(root)).toBe(first);
  });

  it('changes when an untracked, staged or tracked file changes', () => {
    git('init', '-q');
    write('a.txt', 'one');
    const untracked = worktreeFingerprint(root);
    write('a.txt', 'two');
    const edited = worktreeFingerprint(root);
    expect(edited).not.toBe(untracked);

    git('add', 'a.txt');
    const staged = worktreeFingerprint(root);
    write('a.txt', 'three');
    expect(worktreeFingerprint(root)).not.toBe(staged);

    write('b.txt', 'new file');
    const added = worktreeFingerprint(root);
    fs.rmSync(path.join(root, 'b.txt'));
    expect(worktreeFingerprint(root)).not.toBe(added);
  });

  it("ignores looprig's own state, which changes on every event", () => {
    git('init', '-q');
    write('a.txt', 'one');
    const before = worktreeFingerprint(root);
    write('.looprig/state/scratch.bin', 'store churn');
    expect(worktreeFingerprint(root)).toBe(before);
  });
});
