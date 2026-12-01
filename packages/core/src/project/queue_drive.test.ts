import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import type {Engine} from '../engine/engine.js';
import {openProject} from './project.js';
import {
  MAX_QUEUE_PIECES,
  driveQueue,
  queueBranch,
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
  finishes: (piece: QueuePiece) => boolean | Promise<boolean>,
  options: {pieces?: number; loop?: string} = {}
) {
  const taken: QueuePiece[] = [];
  const told: QueueResult[] = [];
  const result = await driveQueue({
    ...options,
    by: 'the driver',
    withEngine,
    drive: async piece => {
      taken.push(piece);
      return finishes(piece);
    },
    onResult: one => told.push(one),
  });
  return {result, taken, told};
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
});
