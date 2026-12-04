import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, type ErrorCode} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  fileContains,
  printEnv,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {CASE_FORMAT, parseCase, type FrozenCase} from '../engine/cases.js';
import {replayCase, type ReplayOptions} from './replay.js';

allowLongTests();

let root: string;

const CHECK = `command:${fileContains('notes.txt', 'done')}`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-replay-test-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [
      {
        id: 'write',
        gates: [{type: 'command', run: fileContains('notes.txt', 'done')}],
      },
    ],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function frozen(overrides: Record<string, unknown> = {}): FrozenCase {
  return parseCase(
    JSON.stringify({
      format: CASE_FORMAT,
      run: 'r_aaaaaaaaaaaaaaaa',
      loop: 'notes',
      loopHash: 'not-the-hash-it-has-now',
      goal: 'Write the notes.',
      commit: null,
      attempts: 3,
      phases: [
        {
          phase: 'write',
          evaluations: 3,
          gates: [{gate: CHECK, passes: 1, failures: 2}],
        },
      ],
      startedAt: '2026-11-29T00:00:00.000Z',
      endedAt: '2026-11-29T00:10:00.000Z',
      frozenAt: '2026-11-29T00:11:00.000Z',
      ...overrides,
    })
  );
}

const replay = (command: string, options: Partial<ReplayOptions> = {}) =>
  replayCase(root, frozen(), {command, anyTree: true, ...options});

async function codeOf(act: () => Promise<unknown>): Promise<ErrorCode | null> {
  try {
    await act();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : null;
  }
  return null;
}

describe('replayCase', () => {
  it('does the work again with the command, judges it, and sets the two side by side', async () => {
    const result = await replay(writeToFile('notes.txt', 'done'));

    expect(result).toMatchObject({
      case: 'r_aaaaaaaaaaaaaaaa',
      loop: 'notes',
      status: 'completed',
      rounds: 1,
      sameDefinition: false,
      sameTree: false,
      attempts: {before: 3, now: 1},
    });
    expect(result.gates).toEqual([
      {phase: 'write', gate: CHECK, before: 2, now: 0},
    ]);
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
  });

  it('replays in a project whose other loops render a report', async () => {
    writeFixture(root, '.lilcaddie/artifacts/summary.json', {
      output: 'summary.md',
      template: 'summary.md',
    });
    writeFixture(root, '.lilcaddie/artifacts/summary.md', 'Run {{run.id}}.');
    writeFixture(root, '.lilcaddie/loops/reported.json', {
      name: 'reported',
      phases: [
        {
          id: 'report',
          artifacts: ['summary'],
          gates: [{type: 'artifact', name: 'summary'}],
        },
      ],
    });

    const result = await replay(writeToFile('notes.txt', 'done'));

    expect(result.status).toBe('completed');
  });

  it('stops when its rounds are spent, and says how far the run got', async () => {
    const result = await replay(exitWith(0), {rounds: 2});

    expect(result).toMatchObject({
      status: 'active',
      rounds: 2,
      attempts: {before: 3, now: 2},
    });
    expect(result.gates).toEqual([
      {phase: 'write', gate: CHECK, before: 2, now: 2},
    ]);
  });

  it('starts the command as a driver would, with the replay’s record and not the project’s', async () => {
    const driver = await replay(printEnv(ENV.driver));
    const store = await replay(printEnv(ENV.db));

    expect(driver.output.trim()).toBe('1');
    expect(store.output).toContain('lilcaddie-replay-');
    expect(store.output).not.toContain(root);
  });

  it('refuses a tree that is not where the case began, unless told to use it', async () => {
    const refused = await codeOf(() =>
      replayCase(root, frozen({commit: 'a'.repeat(40)}), {
        command: exitWith(0),
      })
    );
    expect(refused).toBe('E_INVALID_INPUT');
    expect(
      await codeOf(() => replayCase(root, frozen(), {command: exitWith(0)}))
    ).toBe('E_INVALID_INPUT');
    expect(fs.existsSync(path.join(root, 'notes.txt'))).toBe(false);
  });

  it('refuses an agent, rounds out of range, and a loop the project has not got', async () => {
    expect(await codeOf(() => replay(exitWith(0), {rounds: 0}))).toBe(
      'E_INVALID_INPUT'
    );
    expect(await codeOf(() => replay(exitWith(0), {rounds: 21}))).toBe(
      'E_INVALID_INPUT'
    );
    expect(
      await codeOf(() =>
        replayCase(root, frozen({loop: 'gone'}), {
          command: exitWith(0),
          anyTree: true,
        })
      )
    ).toBe('E_NOT_FOUND');
    vi.stubEnv('CLAUDECODE', '1');
    expect(await codeOf(() => replay(exitWith(0)))).toBe('E_HUMAN_ONLY');
  });
});

describe('parseCase', () => {
  it('refuses what is not a case', () => {
    for (const text of [
      'not json',
      '{}',
      JSON.stringify({format: 'lilcaddie.case/9'}),
    ]) {
      expect(() => parseCase(text)).toThrow(/not (JSON|a case)/);
    }
  });
});
