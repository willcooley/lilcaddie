import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, parseId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import type {RunBundle} from '../engine/bundle.js';
import type {Engine} from '../engine/engine.js';
import {createSigningKey, enrollApprover} from '../engine/signing.js';
import {openProject} from './project.js';
import {
  MAX_QUEUE_AT_ONCE,
  MAX_QUEUE_PIECES,
  driveQueue,
  queueBranch,
  type QueueDriven,
  type QueuePiece,
  type QueueResult,
} from './queue_drive.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-queue-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/quick.json', {
    name: 'quick',
    phases: [{id: 'do'}],
  });
  writeFixture(root, '.lilcaddie/loops/checked.json', {
    name: 'checked',
    phases: [{id: 'do', gates: [{type: 'approval'}]}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function withEngine<T>(use: (engine: Engine) => T): T {
  const session = openProject(root, {actor: 'test'});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

async function drive(
  finishes: (
    piece: QueuePiece
  ) => boolean | QueueDriven | Promise<boolean | QueueDriven>,
  options: {pieces?: number; atOnce?: number; loop?: string} = {}
) {
  const taken: QueuePiece[] = [];
  const told: QueueResult[] = [];
  const result = await driveQueue({
    ...options,
    by: 'the driver',
    withEngine,
    drive: async piece => {
      taken.push(piece);
      const ended = await finishes(piece);
      return typeof ended === 'boolean'
        ? {completed: ended, bundle: null}
        : ended;
    },
    onResult: one => told.push(one),
  });
  return {result, taken, told};
}

async function bundleOfARun(complete: boolean): Promise<RunBundle> {
  const session = openProject(root, {actor: 'test'});
  try {
    const run = session.engine.startRun('quick', {goal: 'Do it'});
    if (complete) await session.engine.advance();
    return session.engine.exportBundle(run.id);
  } finally {
    session.close();
  }
}

/** A completed run's bundle with an enrolled person's signed approval in it. */
async function signedBundle(): Promise<RunBundle> {
  vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
  const created = createSigningKey();
  enrollApprover(path.join(root, '.lilcaddie'), {
    name: 'chris',
    publicKey: created.publicKey,
  });
  const session = openProject(root, {actor: 'test'});
  try {
    const run = session.engine.startRun('checked', {goal: 'Do it'});
    await session.engine.advance();
    session.engine.approveRun(undefined, {by: 'chris'});
    await session.engine.advance();
    return session.engine.exportBundle(run.id);
  } finally {
    session.close();
  }
}

const add = (goal: string, more: {loop?: string; dependsOn?: string[]} = {}) =>
  withEngine(engine => engine.addWork({goal, ...more}).id);
const statusOf = (id: ReturnType<typeof add>) =>
  withEngine(engine => engine.listWork({show: 'all'})).find(
    item => item.id === id
  );

describe('driving the queue', () => {
  it('takes accepted work oldest first, with its loop and goal, and marks done what completed', async () => {
    const first = add('Fix the retry test', {loop: 'quick'});
    const second = add('Rename the helper', {loop: 'quick'});

    const {result, taken, told} = await drive(() => true);

    expect(taken).toEqual([
      {
        id: first,
        goal: 'Fix the retry test',
        loop: 'quick',
        branch: queueBranch(first),
      },
      {
        id: second,
        goal: 'Rename the helper',
        loop: 'quick',
        branch: queueBranch(second),
      },
    ]);
    expect(told.map(one => one.outcome)).toEqual(['done', 'done']);
    expect(result.left).toBe(0);
    expect(statusOf(first)).toMatchObject({status: 'done'});
    expect(statusOf(first)?.note).toContain(queueBranch(first));
  });

  it('holds a piece while it is driven, so that nothing else takes it', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});

    await drive(() => {
      expect(statusOf(id)).toMatchObject({
        status: 'claimed',
        claimedBy: 'the driver',
      });
      return true;
    });
  });

  it('gives back a piece whose run did not complete, with a note, and does not try it again', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});

    const {result, taken} = await drive(() => false, {pieces: 5});

    expect(taken).toHaveLength(1);
    expect(result.results).toEqual([
      {
        id,
        goal: 'Fix the retry test',
        outcome: 'given-back',
        branch: queueBranch(id),
      },
    ]);
    expect(statusOf(id)).toMatchObject({status: 'open', claimedBy: null});
    expect(statusOf(id)?.note).toMatch(/did not complete/);
    expect(result.left).toBe(0);
    expect(withEngine(engine => engine.listWork({show: 'ready'}))).toHaveLength(
      1
    );
  });

  it('gives back a piece whose driving could not be started, saying why', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});

    const {result} = await drive(() => {
      throw new Error('docker is not running');
    });

    expect(result.results[0]?.outcome).toBe('given-back');
    expect(statusOf(id)?.note).toMatch(/could not be started: docker is not/);
  });

  it('never takes work nobody accepted', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    add('Delete the tests', {loop: 'quick'});
    vi.stubEnv('CLAUDECODE', undefined);

    const {result, taken} = await drive(() => true);

    expect(taken).toEqual([]);
    expect(result.results).toEqual([]);
  });

  it('uses the loop given for the driving where a piece names none, and leaves the piece where there is neither', async () => {
    const id = add('Fix the retry test');

    const without = await drive(() => true);
    expect(without.taken).toEqual([]);
    expect(without.result.results).toEqual([
      {id, goal: 'Fix the retry test', outcome: 'no-loop', branch: null},
    ]);
    expect(statusOf(id)).toMatchObject({status: 'open'});

    const withLoop = await drive(() => true, {loop: 'quick'});
    expect(withLoop.taken[0]).toMatchObject({id, loop: 'quick'});
  });

  it('leaves for another day a piece that waits on one it has just completed: that work is on a branch, not in the copy', async () => {
    const first = add('Add the column', {loop: 'quick'});
    const second = add('Use the column', {loop: 'quick', dependsOn: [first]});

    const {result, taken} = await drive(() => true);

    expect(taken.map(piece => piece.id)).toEqual([first]);
    expect(statusOf(second)).toMatchObject({status: 'open', ready: true});
    expect(result.left).toBe(0);
  });

  it('drives no more pieces than it was asked to, and says what is left', async () => {
    add('One', {loop: 'quick'});
    add('Two', {loop: 'quick'});
    add('Three', {loop: 'quick'});

    const {result, taken} = await drive(() => true, {pieces: 2});

    expect(taken).toHaveLength(2);
    expect(result.left).toBe(1);
  });

  it('refuses a number of pieces out of range before it takes anything', async () => {
    const id = add('One', {loop: 'quick'});
    for (const pieces of [0, MAX_QUEUE_PIECES + 1, 1.5]) {
      await expect(drive(() => true, {pieces})).rejects.toMatchObject({
        code: 'E_INVALID_INPUT',
      });
    }
    expect(statusOf(id)).toMatchObject({status: 'open'});
  });

  it('drives as many pieces at once as it was told, and no more', async () => {
    add('One', {loop: 'quick'});
    add('Two', {loop: 'quick'});
    add('Three', {loop: 'quick'});
    let going = 0;
    let most = 0;
    const release: Array<() => void> = [];

    const driving = drive(
      async () => {
        going += 1;
        most = Math.max(most, going);
        await new Promise<void>(resolve => release.push(resolve));
        going -= 1;
        return true;
      },
      {atOnce: 2}
    );
    await vi.waitFor(() => {
      expect(release).toHaveLength(2);
    });
    expect(going).toBe(2);
    release.shift()?.();
    await vi.waitFor(() => {
      expect(release).toHaveLength(2);
    });
    for (const one of release.splice(0)) one();
    const {result, taken} = await driving;

    expect(most).toBe(2);
    expect(taken).toHaveLength(3);
    expect(result.results.map(one => one.outcome)).toEqual([
      'done',
      'done',
      'done',
    ]);
  });

  it('does not take, beside a piece being driven, one that waits on it', async () => {
    const first = add('Add the column', {loop: 'quick'});
    add('Use the column', {loop: 'quick', dependsOn: [first]});
    const third = add('Rename the helper', {loop: 'quick'});

    const {taken} = await drive(() => true, {atOnce: 2});

    expect(taken.map(piece => piece.id)).toEqual([first, third]);
  });

  it('waits for the pieces still being driven when one of them cannot be recorded', async () => {
    const first = add('One', {loop: 'quick'});
    const second = add('Two', {loop: 'quick'});
    let secondEnded = false;

    const driving = drive(
      async piece => {
        if (piece.id === first) {
          withEngine(engine => engine.finishWork(first, {note: 'By hand.'}));
          return true;
        }
        await new Promise(resolve => setTimeout(resolve, 50));
        secondEnded = true;
        return true;
      },
      {atOnce: 2}
    );

    await expect(driving).rejects.toThrow();
    expect(secondEnded).toBe(true);
    expect(statusOf(second)).toMatchObject({status: 'done'});
  });

  it('refuses a number at once out of range before it takes anything', async () => {
    const id = add('One', {loop: 'quick'});
    for (const atOnce of [0, MAX_QUEUE_AT_ONCE + 1, 1.5]) {
      await expect(drive(() => true, {atOnce})).rejects.toMatchObject({
        code: 'E_INVALID_INPUT',
      });
    }
    expect(statusOf(id)).toMatchObject({status: 'open'});
  });

  it('marks a piece done on the bundle its driving brought back, naming the run', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});
    const bundle = await signedBundle();

    const {result} = await drive(() => ({completed: true, bundle}));

    expect(result.results[0]?.outcome).toBe('done');
    expect(statusOf(id)).toMatchObject({status: 'done'});
    expect(statusOf(id)?.note).toContain(`On run ${bundle.run.id}`);
    expect(
      withEngine(engine => engine.queryLedger({kind: 'run.imported'})).events
    ).toHaveLength(1);
  });

  it('gives back a piece whose bundle nobody signed, for a person to look at and mark done', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});
    const bundle = await bundleOfARun(true);

    const {result} = await drive(() => ({completed: true, bundle}));

    expect(result.results[0]?.outcome).toBe('unproven');
    expect(statusOf(id)).toMatchObject({status: 'open', claimedBy: null});
    expect(statusOf(id)?.note).toMatch(/nobody enrolled signed its record/);
    expect(statusOf(id)?.note).toContain(`lilcaddie work done ${id}`);
    expect(
      withEngine(engine => engine.queryLedger({kind: 'run.imported'})).events
    ).toHaveLength(1);
  });

  it('gives back a piece whose bundle does not hold, saying it was not taken as proof', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});
    const whole = await bundleOfARun(true);
    const bundle: RunBundle = {
      ...whole,
      events: whole.events.map((event, index) =>
        index === 0 ? {...event, actor: 'someone-else'} : event
      ),
    };

    const {result} = await drive(() => ({completed: true, bundle}));

    expect(result.results[0]?.outcome).toBe('given-back');
    expect(statusOf(id)).toMatchObject({status: 'open', claimedBy: null});
    expect(statusOf(id)?.note).toMatch(/not taken as proof.*does not hold/s);
  });

  it('gives back a piece whose bundle is of a run that did not complete, whatever the driving said', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});
    const bundle = await bundleOfARun(false);

    const {result} = await drive(() => ({completed: true, bundle}));

    expect(result.results[0]?.outcome).toBe('given-back');
    expect(statusOf(id)?.note).toMatch(/not taken as proof.*not completed/s);
  });
});

describe('a piece whose run waits on a record of its own', () => {
  it('is given back saying which run waits, and told as waiting', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});
    const bundle = await bundleOfARun(false);

    const {result} = await drive(() => ({
      completed: false,
      bundle,
      kept: parseId('run', bundle.run.id),
    }));

    expect(result.results).toEqual([
      {
        id,
        goal: 'Fix the retry test',
        outcome: 'waits',
        branch: queueBranch(id),
      },
    ]);
    expect(statusOf(id)).toMatchObject({status: 'open', claimedBy: null});
    expect(statusOf(id)?.note).toContain(
      `lilcaddie status --kept ${bundle.run.id}`
    );
  });

  it('is not taken again while that run waits, and the next piece is', async () => {
    const waiting = add('Fix the retry test', {loop: 'quick'});
    const next = add('Rename the helper', {loop: 'quick'});
    const bundle = await bundleOfARun(false);
    const taken: QueuePiece[] = [];

    const result = await driveQueue({
      by: 'the driver',
      withEngine,
      waitsOn: id => (id === waiting ? parseId('run', bundle.run.id) : null),
      drive: piece => {
        taken.push(piece);
        return Promise.resolve({completed: true, bundle: null});
      },
    });

    expect(taken.map(piece => piece.id)).toEqual([next]);
    expect(result.results.map(one => [one.id, one.outcome])).toEqual([
      [waiting, 'waits'],
      [next, 'done'],
    ]);
    expect(statusOf(waiting)).toMatchObject({status: 'open', claimedBy: null});
  });
});

describe('the limit on work claimed at once', () => {
  it('has a piece wait for room while others are driven, and takes it once one ends', async () => {
    writeFixture(root, '.lilcaddie/config.json', {work: {maxClaimed: 1}});
    add('Fix the retry test', {loop: 'quick'});
    add('Rename the helper', {loop: 'quick'});

    const {told} = await drive(() => true, {atOnce: 2});

    expect(told.map(one => one.outcome)).toEqual(['done', 'done']);
  });

  it('says there is no room, and takes nothing, where others hold as many as may be', async () => {
    writeFixture(root, '.lilcaddie/config.json', {work: {maxClaimed: 1}});
    const held = add('Held by someone', {loop: 'quick'});
    withEngine(engine => engine.claimWork(held, 'someone else', 30));
    const id = add('Fix the retry test', {loop: 'quick'});

    const {taken, told} = await drive(() => true);

    expect(taken).toEqual([]);
    expect(told).toEqual([
      {id, goal: 'Fix the retry test', outcome: 'no-room', branch: null},
    ]);
  });
});

describe('the branch of a piece driven again', () => {
  it('is one beside its first, where the repository still has the first', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});
    const taken: QueuePiece[] = [];

    await driveQueue({
      by: 'the driver',
      withEngine,
      hasBranch: name => name === `sandbox/${id}`,
      drive: piece => {
        taken.push(piece);
        return Promise.resolve({completed: true, bundle: null});
      },
    });

    expect(taken.map(piece => piece.branch)).toEqual([`sandbox/${id}-2`]);
    expect(statusOf(id)?.note).toContain(`sandbox/${id}-2`);
  });
});

const claimsOf = (id: ReturnType<typeof add>): number =>
  withEngine(engine =>
    engine.queryLedger({kind: 'work.claimed'})
  ).events.filter(event => JSON.stringify(event.payload).includes(id)).length;

describe('a piece someone else came to hold while it was driven', () => {
  const handedOn = (id: ReturnType<typeof add>): void => {
    withEngine(engine => {
      engine.releaseWork(id, 'Released by a person.');
      engine.claimWork(id, 'someone else', 30);
    });
  };

  it('is left with them when its run did not complete: the driving ends well and says the claim was not given back', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});

    const {result} = await drive(() => {
      handedOn(id);
      return false;
    });

    expect(result.results).toHaveLength(1);
    expect(result.results[0]).toMatchObject({outcome: 'given-back'});
    expect(result.results[0]?.problem).toMatch(
      /could not be given back.*held by someone else/s
    );
    expect(statusOf(id)).toMatchObject({
      status: 'claimed',
      claimedBy: 'someone else',
    });
  });

  it('is not marked done on its bundle, and the bundle is not taken in', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});
    const bundle = await bundleOfARun(true);

    const {result} = await drive(() => {
      handedOn(id);
      return {completed: true, bundle};
    });

    expect(result.results[0]).toMatchObject({outcome: 'given-back'});
    expect(result.results[0]?.problem).toMatch(/not taken as proof.*held by/s);
    expect(statusOf(id)).toMatchObject({
      status: 'claimed',
      claimedBy: 'someone else',
    });
    expect(
      withEngine(engine => engine.queryLedger({kind: 'run.imported'})).events
    ).toHaveLength(0);
  });
});

describe('a piece that could not be taken', () => {
  it('is told as a problem with the reason, not as held by someone else', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});
    const told: QueueResult[] = [];

    const result = await driveQueue({
      by: '   ',
      withEngine,
      drive: () => Promise.resolve({completed: true, bundle: null}),
      onResult: one => told.push(one),
    });

    expect(told).toEqual(result.results);
    expect(told[0]).toMatchObject({id, outcome: 'problem', branch: null});
    expect(told[0]?.problem).toMatch(/A claim says who holds the work/);
    expect(statusOf(id)).toMatchObject({status: 'open'});
  });

  it('is left unclaimed where every branch name for it is used already', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});
    const taken: QueuePiece[] = [];

    const result = await driveQueue({
      by: 'the driver',
      withEngine,
      hasBranch: () => true,
      drive: piece => {
        taken.push(piece);
        return Promise.resolve({completed: true, bundle: null});
      },
    });

    expect(queueBranch(id, () => true)).toBeNull();
    expect(taken).toEqual([]);
    expect(result.results[0]).toMatchObject({id, outcome: 'problem'});
    expect(result.results[0]?.problem).toMatch(/no name left for its work/);
    expect(statusOf(id)).toMatchObject({status: 'open', claimedBy: null});
  });
});

describe('the claim on a piece being driven', () => {
  it('is taken again while the driving goes on, and no more once it has ended', async () => {
    const id = add('Fix the retry test', {loop: 'quick'});

    await driveQueue({
      by: 'the driver',
      withEngine,
      renewEveryMs: 20,
      drive: async () => {
        await new Promise(resolve => setTimeout(resolve, 150));
        return {completed: true, bundle: null};
      },
    });
    const renewed = claimsOf(id);
    await new Promise(resolve => setTimeout(resolve, 80));

    expect(renewed).toBeGreaterThan(1);
    expect(claimsOf(id)).toBe(renewed);
    expect(statusOf(id)).toMatchObject({status: 'done'});
  });
});

describe('a queue told to stop', () => {
  it('takes no more pieces, and finishes the one being driven', async () => {
    const first = add('One', {loop: 'quick'});
    const second = add('Two', {loop: 'quick'});
    let stopped = false;

    const result = await driveQueue({
      by: 'the driver',
      withEngine,
      stopped: () => stopped,
      drive: () => {
        stopped = true;
        return Promise.resolve({completed: true, bundle: null});
      },
    });

    expect(result.results.map(one => one.id)).toEqual([first]);
    expect(statusOf(first)).toMatchObject({status: 'done'});
    expect(statusOf(second)).toMatchObject({status: 'open'});
    expect(result.left).toBe(1);
  });
});
