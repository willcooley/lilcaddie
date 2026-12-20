import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {parseLoop} from '../loop/definition.js';
import {openProject, type OpenProject} from '../project/project.js';
import {appendEvent, eventHash} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {parseBundle, type RunBundle} from './bundle.js';
import {Engine} from './engine.js';
import {createSigningKey, enrollApprover} from './signing.js';

allowLongTests();

let worktree: string;
let main: string;
const sessions: OpenProject[] = [];
const stores: Store[] = [];

const ENROLLED = '2026-03-01T10:00:00.000Z';
const AFTER = '2026-03-01T11:00:00.000Z';
const LOOP = {
  name: 'ship',
  phases: [
    {id: 'build', gates: [{type: 'evidence', kind: 'built'}]},
    {id: 'ship', gates: [{type: 'approval'}]},
  ],
};

beforeEach(() => {
  worktree = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-proof-wt-'));
  main = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-proof-main-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.keys, path.join(worktree, 'home-keys'));
  for (const root of [worktree, main]) {
    writeFixture(root, '.lilcaddie/loops/ship.json', LOOP);
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  for (const store of stores.splice(0)) store.close();
  fs.rmSync(worktree, {recursive: true, force: true});
  fs.rmSync(main, {recursive: true, force: true});
});

function open(root: string, actor = 'cli:chris'): OpenProject['engine'] {
  const session = openProject(root, {actor});
  sessions.push(session);
  return session.engine;
}

/** An engine whose store is in memory only, so it has no file and no folder of its own. */
function openInMemory(): Engine {
  const store = openStore(':memory:');
  stores.push(store);
  const loop = parseLoop(LOOP, 'test');
  return new Engine({
    store,
    root: worktree,
    loops: new Map([[loop.name, loop]]),
    actor: 'cli:chris',
  });
}

/** Where a checkout's key would land if it were written beside a store that has no folder. */
const keyInWorkingFolder = (): string =>
  path.join(process.cwd(), 'checkout.key');

/** A list of known checkouts that cannot be read as one, in the receiving project. */
function breakKnownCheckouts(): void {
  fs.writeFileSync(path.join(main, '.lilcaddie', 'origins.json'), '{not json');
}

function enrollInBoth(): void {
  const created = createSigningKey();
  vi.stubEnv(ENV.now, ENROLLED);
  for (const root of [worktree, main]) {
    enrollApprover(path.join(root, '.lilcaddie'), {
      name: 'chris',
      publicKey: created.publicKey,
    });
  }
  vi.stubEnv(ENV.now, AFTER);
}

async function completedRun(): Promise<{
  readonly engine: OpenProject['engine'];
  readonly runId: RunId;
  readonly bundle: RunBundle;
}> {
  const engine = open(worktree);
  const run = engine.startRun('ship', {goal: 'Ship the thing'});
  engine.addEvidence({kind: 'built', summary: 'Built it.'});
  await engine.advance();
  await engine.advance();
  engine.approveRun(undefined, {by: 'chris'});
  await engine.advance();
  return {engine, runId: run.id, bundle: engine.exportBundle(run.id)};
}

function refusedAsInput(action: () => unknown): boolean {
  return isLilCaddieError(thrownBy(action), 'E_INVALID_INPUT');
}

/** A bundle's text with one payload holding `depth` arrays inside each other. */
function nestedText(bundle: RunBundle, depth: number): string {
  const [first, ...rest] = bundle.events;
  const nested = `${'['.repeat(depth)}${']'.repeat(depth)}`;
  const withMark = {
    ...bundle,
    events: [{...first, payload: {deep: 'MARK'}}, ...rest],
  };
  return JSON.stringify(withMark).replace('"MARK"', nested);
}

/** The bundle with one more event after its last, hashed as the ledger hashes it: what someone holding the file can write. */
function withAppended(
  bundle: RunBundle,
  kind: string,
  payload: Readonly<Record<string, unknown>>
): RunBundle {
  const last = bundle.events.at(-1);
  if (last === undefined) throw new Error('expected a bundle with events');
  const seq = last.seq + 1;
  const hash = eventHash(last.hash, {
    seq,
    run_id: bundle.run.id,
    kind,
    actor: last.actor,
    payload,
    created_at: last.createdAt,
  });
  const appended = {
    seq,
    runId: bundle.run.id,
    kind,
    actor: last.actor,
    payload: {...payload},
    createdAt: last.createdAt,
    prevHash: last.hash,
    hash,
  };
  return {
    ...bundle,
    head: {seq, hash},
    events: [...bundle.events, appended],
  };
}

/** The bundle saying its run started `leadMs` before its first event: after it, where that is negative. */
function startedBefore(bundle: RunBundle, leadMs: number): RunBundle {
  const first = bundle.events[0];
  if (first === undefined) throw new Error('expected a bundle with events');
  const startedAt = new Date(Date.parse(first.createdAt) - leadMs);
  return {...bundle, run: {...bundle.run, startedAt: startedAt.toISOString()}};
}

const WAIVER_BY_A_PERSON = {
  id: 'w_mf3k2a1b9c',
  gate: 'no-todo',
  scope: 'everywhere',
  rule: null,
  file: null,
  text: null,
  path: null,
  reason: 'The marker is quoted in a test fixture.',
  agent: false,
  state: 'in-force',
} as const;

describe('what a verified bundle proves', () => {
  it('says only consistency was proved where no approver is enrolled', async () => {
    // Arrange
    const {bundle} = await completedRun();

    // Act
    const verdict = open(main).verifyBundle(bundle);

    // Assert
    expect(verdict).toMatchObject({
      ok: true,
      signed: 0,
      unsigned: 1,
      proved: 'consistency',
    });
  });

  it('says approvals were proved when an enrolled key signed each one', async () => {
    // Arrange
    enrollInBoth();
    const {bundle} = await completedRun();

    // Act
    const verdict = open(main).verifyBundle(bundle);

    // Assert
    expect(verdict).toMatchObject({
      ok: true,
      signed: 1,
      unsigned: 0,
      proved: 'approvals',
    });
  });

  it('refuses an unsigned approval when signatures are required, with no approver enrolled', async () => {
    // Arrange
    const {bundle} = await completedRun();

    // Act
    const verdict = open(main).verifyBundle(bundle, {requireSigned: true});

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.proved).toBeNull();
    expect(verdict.problems.join('\n')).toMatch(
      /approval\.granted\) is not signed/
    );
  });

  it('says nothing was proved where the bundle does not hold', async () => {
    // Arrange
    enrollInBoth();
    const {bundle} = await completedRun();
    const edited = {...bundle, run: {...bundle.run, goal: 'Another goal'}};

    // Act
    const verdict = open(main).verifyBundle(edited);

    // Assert
    expect(verdict).toMatchObject({
      ok: false,
      signed: 1,
      unsigned: 0,
      proved: null,
    });
  });
});

describe('a waiver in a bundle', () => {
  it('does not hold when a waiver recorded as a person’s is not signed, where an approver is enrolled', async () => {
    // Arrange
    enrollInBoth();
    const {bundle} = await completedRun();
    const forged = withAppended(bundle, 'waiver.recorded', WAIVER_BY_A_PERSON);

    // Act
    const verdict = open(main).verifyBundle(forged);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.proved).toBeNull();
    expect(verdict.problems.join('\n')).toMatch(
      /waiver\.recorded\) is not signed/
    );
  });

  it('does not hold when a waiver recorded as a person’s is not signed and signatures are required', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const forged = withAppended(bundle, 'waiver.recorded', WAIVER_BY_A_PERSON);

    // Act
    const verdict = open(main).verifyBundle(forged, {requireSigned: true});

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /waiver\.recorded\) is not signed/
    );
  });

  it('asks no signature of a waiver an agent recorded, where signatures are required', async () => {
    // Arrange
    enrollInBoth();
    const {bundle} = await completedRun();
    const withWaiver = withAppended(bundle, 'waiver.recorded', {
      ...WAIVER_BY_A_PERSON,
      scope: 'file',
      file: 'src/a.ts',
      agent: true,
      state: 'awaiting',
    });

    // Act
    const verdict = open(main).verifyBundle(withWaiver, {requireSigned: true});

    // Assert
    expect(verdict).toMatchObject({
      ok: true,
      problems: [],
      signed: 1,
      unsigned: 0,
      proved: 'approvals',
    });
  });

  it('proves approvals where an agent recorded a waiver and an enrolled person confirmed it and approved', async () => {
    // Arrange
    enrollInBoth();
    writeFixture(worktree, '.lilcaddie/loops/tidy.json', {
      name: 'tidy',
      phases: [
        {
          id: 'do',
          gates: [
            {
              id: 'no-todo',
              type: 'grep',
              path: 'src/**',
              pattern: 'TODO',
              absent: true,
            },
          ],
        },
        {id: 'ship', gates: [{type: 'approval'}]},
      ],
    });
    const person = open(worktree);
    const run = person.startRun('tidy', {goal: 'Tidy the thing'});
    const waiver = open(worktree, 'mcp:claude').recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: 'The marker is quoted in a test fixture.',
    });
    person.settleWaiver(waiver.id, 'confirm');
    await person.advance();
    await person.advance();
    person.approveRun(undefined, {by: 'chris'});
    await person.advance();
    const bundle = person.exportBundle(run.id);

    // Act
    const verdict = open(main).verifyBundle(bundle, {requireSigned: true});

    // Assert
    expect(bundle.events.map(event => event.kind)).toContain('waiver.recorded');
    expect(verdict).toMatchObject({
      ok: true,
      problems: [],
      completed: true,
      signed: 2,
      unsigned: 0,
      proved: 'approvals',
    });
  });
});

describe('an approval made after activity on its run', () => {
  it('still verifies as signed in the run’s bundle, which leaves the activity out', async () => {
    // Arrange
    enrollInBoth();
    const engine = open(worktree);
    const run = engine.startRun('ship', {goal: 'Ship the thing'});
    engine.addEvidence({kind: 'built', summary: 'Built it.'});
    await engine.advance();
    await engine.advance();
    engine.recordActivity({
      source: 'harness',
      name: 'Read',
      ok: true,
      durationMs: 0,
    });
    engine.approveRun(undefined, {by: 'chris'});
    await engine.advance();
    const bundle = engine.exportBundle(run.id);

    // Act
    const verdict = open(main).verifyBundle(bundle);

    // Assert
    const [activity] = engine.queryLedger({
      runId: run.id,
      kind: 'activity.recorded',
    }).events;
    const [approval] = engine.queryLedger({
      runId: run.id,
      kind: 'approval.granted',
    }).events;
    expect(approval?.prevHash).toBe(activity?.hash);
    expect(activity?.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(verdict).toMatchObject({
      ok: true,
      problems: [],
      signed: 1,
      unsigned: 0,
      proved: 'approvals',
    });
  });

  it('still stands where it was made, by the history it recorded, with no approver enrolled', async () => {
    // Arrange
    const engine = open(worktree);
    const run = engine.startRun('ship', {goal: 'Ship the thing'});
    engine.addEvidence({kind: 'built', summary: 'Built it.'});
    await engine.advance();
    await engine.advance();
    engine.recordActivity({
      source: 'harness',
      name: 'Read',
      ok: true,
      durationMs: 0,
    });
    engine.approveRun(undefined, {by: 'chris'});
    await engine.advance();
    const bundle = engine.exportBundle(run.id);

    // Act
    const verdict = open(main).verifyBundle(bundle);

    // Assert
    expect(verdict).toMatchObject({
      ok: true,
      problems: [],
      signed: 0,
      unsigned: 1,
      proved: 'consistency',
    });
  });
});

describe('an event left out of a bundle', () => {
  it('voids the approval that was signed after it', async () => {
    // Arrange
    enrollInBoth();
    const {bundle} = await completedRun();
    const firstGates = bundle.events.find(
      event => event.kind === 'gates.evaluated'
    );
    const cut: RunBundle = {
      ...bundle,
      events: bundle.events.filter(event => event !== firstGates),
    };

    // Act
    const verdict = open(main).verifyBundle(cut);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /an event before it is missing or changed/
    );
  });

  it('is noticed without any signature, by the history the approval recorded', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const evidence = bundle.events.find(
      event => event.kind === 'evidence.added'
    );
    const cut: RunBundle = {
      ...bundle,
      events: bundle.events.filter(event => event !== evidence),
    };

    // Act
    const verdict = open(main).verifyBundle(cut);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /an event before it is missing or changed/
    );
  });

  it('records a history on a person’s action on a run', async () => {
    // Arrange
    const {bundle} = await completedRun();

    // Act
    const approval = bundle.events.find(
      event => event.kind === 'approval.granted'
    );

    // Assert
    expect(approval?.payload['runHistory']).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('a hostile bundle', () => {
  it('is refused as input when a payload is nested far too deep', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const text = nestedText(bundle, 200_000);

    // Act
    const refused = refusedAsInput(() => parseBundle(text));

    // Assert
    expect(refused).toBe(true);
  });

  it('is read when its deepest value is 64 levels down', async () => {
    // Arrange: the bundle, its events, an event and its payload are 4 levels.
    const {bundle} = await completedRun();
    const text = nestedText(bundle, 60);

    // Act
    const parsed = parseBundle(text);

    // Assert
    expect(parsed.events).toHaveLength(bundle.events.length);
  });

  it('is refused as input when its deepest value is 65 levels down', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const text = nestedText(bundle, 61);

    // Act
    const refused = refusedAsInput(() => parseBundle(text));

    // Assert
    expect(refused).toBe(true);
  });

  it('is refused as input when a payload holds a __proto__ key', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const text = JSON.stringify(bundle).replace(
      '"payload":{',
      '"payload":{"__proto__":{"x":1},'
    );

    // Act
    const refused = refusedAsInput(() => parseBundle(text));

    // Assert
    expect(refused).toBe(true);
  });

  it('is refused as input when a payload holds a number too large to be one', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const text = JSON.stringify(bundle).replace(
      '"payload":{',
      '"payload":{"large":1e400,'
    );

    // Act
    const refused = refusedAsInput(() => parseBundle(text));

    // Assert
    expect(text).toContain('"large":1e400');
    expect(refused).toBe(true);
  });

  it('is refused as input at 33554433 bytes, nearly all of them three-byte characters', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const unpadded = JSON.stringify(bundle).replace(
      '"payload":{',
      '"payload":{"pad":"",'
    );
    const room = 33_554_433 - Buffer.byteLength(unpadded, 'utf8');
    const text =
      unpadded.replace(
        '"pad":""',
        `"pad":"${'€'.repeat(Math.floor(room / 3))}"`
      ) + ' '.repeat(room % 3);

    // Act
    const refused = refusedAsInput(() => parseBundle(text));

    // Assert
    expect(Buffer.byteLength(text, 'utf8')).toBe(33_554_433);
    expect(text.length).toBeLessThan(11_200_000);
    expect(refused).toBe(true);
  });

  it('is read at exactly 33554432 characters', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const text = JSON.stringify(bundle);
    const padded = text + ' '.repeat(33_554_432 - text.length);

    // Act
    const parsed = parseBundle(padded);

    // Assert
    expect(parsed.run.id).toBe(bundle.run.id);
  });

  it('is refused as input at 33554433 characters', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const text = JSON.stringify(bundle);
    const padded = text + ' '.repeat(33_554_433 - text.length);

    // Act
    const refused = refusedAsInput(() => parseBundle(padded));

    // Assert
    expect(refused).toBe(true);
  });
});

describe('a run’s description in a bundle', () => {
  it('does not hold when the goal was changed', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const edited = {...bundle, run: {...bundle.run, goal: 'Another goal'}};

    // Act
    const verdict = open(main).verifyBundle(edited);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /goal is not the one the run was started with/
    );
  });

  it('does not hold when the loop was changed', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const edited = {...bundle, run: {...bundle.run, loop: 'security'}};

    // Act
    const verdict = open(main).verifyBundle(edited);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /loop is not the one the run was started with/
    );
  });

  it('does not hold when the loop’s hash was changed', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const edited = {...bundle, run: {...bundle.run, loopHash: 'f'.repeat(64)}};

    // Act
    const verdict = open(main).verifyBundle(edited);

    // Assert
    expect(bundle.events[0]?.payload['hash']).toBe(bundle.run.loopHash);
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /loop hash is not the one the run was started with/
    );
  });

  it('does not hold when the run is said to start 1 ms after its first event', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const edited = startedBefore(bundle, -1);

    // Act
    const verdict = open(main).verifyBundle(edited);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems).toEqual([
      'The run’s start time is not that of its first event.',
    ]);
  });

  it('does not hold when the run is said to start 60001 ms before its first event', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const edited = startedBefore(bundle, 60_001);

    // Act
    const verdict = open(main).verifyBundle(edited);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems).toEqual([
      'The run’s start time is not that of its first event.',
    ]);
  });

  it('holds when the run is said to start exactly 60000 ms before its first event', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const edited = startedBefore(bundle, 60_000);

    // Act
    const verdict = open(main).verifyBundle(edited);

    // Assert
    expect(verdict).toMatchObject({ok: true, problems: []});
  });

  it('does not hold when the start time was changed', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const edited = {
      ...bundle,
      run: {...bundle.run, startedAt: '2020-01-01T00:00:00.000Z'},
    };

    // Act
    const verdict = open(main).verifyBundle(edited);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /start time is not that of its first event/
    );
  });

  it('does not hold when the head it names has the last event’s number and another hash', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const edited = {...bundle, head: {...bundle.head, hash: 'f'.repeat(64)}};

    // Act
    const verdict = open(main).verifyBundle(edited);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /head it names is not its last event/
    );
  });
});

describe('where a bundle came from', () => {
  it('is sealed by the checkout that exported it, which a stranger does not know', async () => {
    // Arrange
    const {engine, runId} = await completedRun();
    const sealed = engine.exportBundle(runId, {seal: true});

    // Act
    const verdict = open(main).verifyBundle(sealed);

    // Assert
    expect(verdict.ok).toBe(true);
    expect(verdict.origin).toEqual({
      checkout: engine.origin().checkout,
      known: null,
    });
  });

  it('is named once the checkout is enrolled', async () => {
    // Arrange
    const {engine, runId} = await completedRun();
    const sealed = engine.exportBundle(runId, {seal: true});
    const receiver = open(main);
    receiver.enrollOrigin('laptop', engine.origin().publicKey);

    // Act
    const verdict = receiver.verifyBundle(sealed, {requireOrigin: true});

    // Assert
    expect(verdict.ok).toBe(true);
    expect(verdict.origin).toEqual({
      checkout: engine.origin().checkout,
      known: 'laptop',
    });
  });

  it('is refused when a known checkout is required and the seal is a stranger’s', async () => {
    // Arrange
    const {engine, runId} = await completedRun();
    const sealed = engine.exportBundle(runId, {seal: true});

    // Act
    const verdict = open(main).verifyBundle(sealed, {requireOrigin: true});

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /sealed by a checkout this project does not know/
    );
  });

  it('is refused when a known checkout is required and there is no seal', async () => {
    // Arrange
    const {bundle} = await completedRun();

    // Act
    const verdict = open(main).verifyBundle(bundle, {requireOrigin: true});

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.origin).toBeNull();
    expect(verdict.problems.join('\n')).toMatch(/is not sealed/);
  });

  it('does not hold when an event was removed after it was sealed', async () => {
    // Arrange
    const {engine, runId} = await completedRun();
    const sealed = engine.exportBundle(runId, {seal: true});
    const last = sealed.events.at(-1);
    const cut: RunBundle = {
      ...sealed,
      run: {...sealed.run, status: 'active'},
      events: sealed.events.filter(event => event !== last),
    };

    // Act
    const verdict = open(main).verifyBundle(cut);

    // Assert
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(
      /was changed after it was sealed/
    );
  });

  it('keeps one key for a checkout from one export to the next', async () => {
    // Arrange
    const {engine, runId} = await completedRun();
    const first = engine.exportBundle(runId, {seal: true});

    // Act
    const second = engine.exportBundle(runId, {seal: true});

    // Assert
    expect(second.origin?.checkout).toBe(first.origin?.checkout);
    expect(first.origin?.checkout).toMatch(/^[0-9a-f]{16,64}$/);
  });

  it('refuses an agent that tries to enroll a checkout, and enrolls nothing', async () => {
    // Arrange
    const {engine} = await completedRun();
    const publicKey = engine.origin().publicKey;
    const receiver = open(main);
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const refused = thrownBy(() => receiver.enrollOrigin('laptop', publicKey));

    // Assert
    expect(isLilCaddieError(refused, 'E_HUMAN_ONLY')).toBe(true);
    expect(fs.existsSync(path.join(main, '.lilcaddie', 'origins.json'))).toBe(
      false
    );
  });
});

describe('a checkout whose store is not a file on disk', () => {
  it('is refused its own key as a store failure, and no key is written to the working folder', () => {
    // Arrange
    const engine = openInMemory();
    const before = fs.existsSync(keyInWorkingFolder());

    // Act
    const refused = thrownBy(() => engine.origin());

    // Assert
    expect(before).toBe(false);
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(fs.existsSync(keyInWorkingFolder())).toBe(false);
  });

  it('is refused a sealed export as a store failure, and no key is written to the working folder', () => {
    // Arrange
    const engine = openInMemory();
    const run = engine.startRun('ship', {goal: 'Ship the thing'});
    const before = fs.existsSync(keyInWorkingFolder());

    // Act
    const refused = thrownBy(() => engine.exportBundle(run.id, {seal: true}));

    // Assert
    expect(before).toBe(false);
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(fs.existsSync(keyInWorkingFolder())).toBe(false);
  });
});

describe('a list of known checkouts that cannot be read', () => {
  it('does not stop an unsealed bundle being verified where no checkout is asked for', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const receiver = open(main);
    breakKnownCheckouts();

    // Act
    const verdict = receiver.verifyBundle(bundle);

    // Assert
    expect(verdict.ok).toBe(true);
    expect(verdict.origin).toBeNull();
  });

  it('does not stop an unsealed bundle being taken in where no checkout is asked for', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const receiver = open(main);
    breakKnownCheckouts();

    // Act
    const verdict = receiver.importBundle(bundle);

    // Assert
    const imported = receiver.queryLedger({kind: 'run.imported'}).events;
    expect(verdict.ok).toBe(true);
    expect(imported.map(event => event.payload['run'])).toEqual([
      bundle.run.id,
    ]);
  });

  it('is refused as a definition when a known checkout is required', async () => {
    // Arrange
    const {bundle} = await completedRun();
    const receiver = open(main);
    breakKnownCheckouts();

    // Act
    const refused = thrownBy(() =>
      receiver.verifyBundle(bundle, {requireOrigin: true})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_DEFINITION')).toBe(true);
  });

  it('is refused as a definition when the bundle is sealed', async () => {
    // Arrange
    const {engine, runId} = await completedRun();
    const sealed = engine.exportBundle(runId, {seal: true});
    const receiver = open(main);
    breakKnownCheckouts();

    // Act
    const refused = thrownBy(() => receiver.verifyBundle(sealed));

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_DEFINITION')).toBe(true);
    expect(receiver.queryLedger({kind: 'run.imported'}).events).toEqual([]);
  });
});

describe('a run of more events than a bundle holds', () => {
  it('is exported at 20,000 events and refused at 20,001', () => {
    // Arrange
    const engine = openInMemory();
    const runId = engine.startRun('ship', {goal: 'A long run'}).id;
    const store = stores.at(-1);
    const held = engine.exportBundle(runId).events.length;
    const add = (count: number): void => {
      store?.write(tx => {
        for (let index = 0; index < count; index += 1) {
          appendEvent(tx, {
            runId,
            kind: 'evidence.added',
            actor: 'test',
            payload: {index},
          });
        }
      });
    };
    add(20_000 - held);
    const atLimit = engine.exportBundle(runId).events.length;
    add(1);

    // Act
    const refused = thrownBy(() => engine.exportBundle(runId));

    // Assert
    expect(atLimit).toBe(20_000);
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
  });
});
