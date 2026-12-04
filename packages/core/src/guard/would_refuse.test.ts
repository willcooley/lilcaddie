import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {recordWouldRefuse} from './would_refuse.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-would-refuse-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function engine(): Engine {
  const loop = parseLoop({name: 'work', phases: [{id: 'do'}]}, 'test');
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    actor: 'hook:claude',
  });
}

function refusal(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

const at = (instant: string): void => {
  vi.stubEnv(ENV.now, instant);
};

const kept = (): number =>
  queryEvents(store.db, {kind: 'guard.would-refuse', limit: 200}).events.length;

describe('a would-be refusal', () => {
  it('is kept with its reason, tool, session, harness, run, phase and time', () => {
    // Arrange
    const guard = engine();
    const run = guard.startRun('work', {goal: 'Tidy'});

    // Act
    guard.recordWouldRefuse({
      reason: '"locked/a.ts" is protected during phase "do" of loop "work".',
      tool: 'Edit',
      session: 'session-a',
      harness: 'claude',
    });

    // Assert
    expect(guard.wouldRefusals().refusals).toMatchObject([
      {
        reason: '"locked/a.ts" is protected during phase "do" of loop "work".',
        cut: false,
        tool: 'Edit',
        session: 'session-a',
        harness: 'claude',
        runId: run.id,
        phase: 'do',
        createdAt: '2026-01-10T12:00:00.000Z',
      },
    ]);
  });

  it('is one ledger event of its own kind, told apart from every other record', () => {
    // Arrange
    const guard = engine();

    // Act
    guard.recordWouldRefuse({
      reason: 'Another agent reserved it.',
      tool: 'Write',
      session: null,
      harness: 'codex',
    });

    // Assert
    expect(kept()).toBe(1);
    expect(guard.activity()).toEqual([]);
  });

  it('is kept without a run or a phase where no run is live', () => {
    // Arrange
    const guard = engine();

    // Act
    guard.recordWouldRefuse({
      reason: 'Another agent reserved it.',
      tool: 'Write',
      session: null,
      harness: 'codex',
    });

    // Assert
    expect(guard.wouldRefusals().refusals).toMatchObject([
      {runId: null, phase: null, session: null},
    ]);
  });

  it('keeps a reason of exactly 2,000 characters whole', () => {
    // Arrange
    const guard = engine();
    const reason = 'r'.repeat(2_000);

    // Act
    guard.recordWouldRefuse({
      reason,
      tool: 'Edit',
      session: null,
      harness: 'claude',
    });

    // Assert
    expect(guard.wouldRefusals().refusals).toMatchObject([
      {reason, cut: false},
    ]);
  });

  it('keeps the first 2,000 characters of a longer reason and marks it as cut', () => {
    // Arrange
    const guard = engine();

    // Act
    guard.recordWouldRefuse({
      reason: `${'r'.repeat(2_000)}x`,
      tool: 'Edit',
      session: null,
      harness: 'claude',
    });

    // Assert
    expect(guard.wouldRefusals().refusals).toMatchObject([
      {reason: 'r'.repeat(2_000), cut: true},
    ]);
  });

  it('keeps a reason without the secret that was in it', () => {
    // Arrange
    const guard = engine();
    const secret = ['ghp', 'abcdefghijklmnopqrstuvwxyz0123456789'].join('_');

    // Act
    guard.recordWouldRefuse({
      reason: `The line carried ${secret} and was refused.`,
      tool: 'Bash',
      session: null,
      harness: 'claude',
    });

    // Assert
    const [row] = guard.wouldRefusals().refusals;
    expect(row?.reason).not.toContain(secret);
    expect(row?.reason).toContain('The line carried');
  });
});

describe('what a harness says of a would-be refusal', () => {
  it('keeps a tool name of exactly 120 characters whole, and the first 120 of a longer one', () => {
    // Arrange
    const guard = engine();

    // Act
    guard.recordWouldRefuse({
      reason: 'at the limit',
      tool: 'T'.repeat(120),
      session: null,
      harness: 'claude',
    });
    guard.recordWouldRefuse({
      reason: 'past the limit',
      tool: `${'T'.repeat(120)}x`,
      session: null,
      harness: 'claude',
    });

    // Assert
    expect(guard.wouldRefusals().refusals.map(row => row.tool)).toEqual([
      'T'.repeat(120),
      'T'.repeat(120),
    ]);
  });

  it('keeps a session id of exactly 200 characters whole, and the first 200 of a longer one', () => {
    // Arrange
    const guard = engine();

    // Act
    guard.recordWouldRefuse({
      reason: 'at the limit',
      tool: 'Edit',
      session: 's'.repeat(200),
      harness: 'claude',
    });
    guard.recordWouldRefuse({
      reason: 'past the limit',
      tool: 'Edit',
      session: `${'s'.repeat(200)}x`,
      harness: 'claude',
    });

    // Assert
    expect(guard.wouldRefusals().refusals.map(row => row.session)).toEqual([
      's'.repeat(200),
      's'.repeat(200),
    ]);
  });
});

describe('the list of would-be refusals', () => {
  it('is empty where none is kept', () => {
    // Arrange
    const guard = engine();

    // Act
    const listed = guard.wouldRefusals();

    // Assert
    expect(listed).toEqual({refusals: [], more: false});
  });

  it('is newest first', () => {
    // Arrange
    const guard = engine();
    at('2026-01-10T10:00:00.000Z');
    guard.recordWouldRefuse({
      reason: 'first',
      tool: 'Edit',
      session: null,
      harness: 'claude',
    });
    at('2026-01-10T11:00:00.000Z');
    guard.recordWouldRefuse({
      reason: 'second',
      tool: 'Edit',
      session: null,
      harness: 'claude',
    });
    at('2026-01-10T12:00:00.000Z');

    // Act
    const listed = guard.wouldRefusals();

    // Assert
    expect(listed.refusals.map(row => row.reason)).toEqual(['second', 'first']);
  });

  it('holds only those kept in the hours asked for', () => {
    // Arrange
    const guard = engine();
    at('2026-01-10T09:59:59.000Z');
    guard.recordWouldRefuse({
      reason: 'older',
      tool: 'Edit',
      session: null,
      harness: 'claude',
    });
    at('2026-01-10T10:00:01.000Z');
    guard.recordWouldRefuse({
      reason: 'newer',
      tool: 'Edit',
      session: null,
      harness: 'claude',
    });
    at('2026-01-10T12:00:00.000Z');

    // Act
    const listed = guard.wouldRefusals({hours: 2});

    // Assert
    expect(listed.refusals.map(row => row.reason)).toEqual(['newer']);
  });

  it('accepts 1 hour and 672 hours', () => {
    // Arrange
    const guard = engine();

    // Act
    const shortest = guard.wouldRefusals({hours: 1});
    const longest = guard.wouldRefusals({hours: 672});

    // Assert
    expect([shortest.refusals, longest.refusals]).toEqual([[], []]);
  });

  it.each([0, 673, 1.5])(
    'refuses %s hours, naming the range it accepts, and lists nothing',
    hours => {
      // Arrange
      const guard = engine();

      // Act
      const error = refusal(() => guard.wouldRefusals({hours}));

      // Assert
      expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
      expect(isLilCaddieError(error) ? error.hint : '').toContain('1 to 672');
    }
  );

  it('counts those kept after an instant, and all of them where there is none', () => {
    // Arrange
    const guard = engine();
    at('2026-01-10T10:00:00.000Z');
    guard.recordWouldRefuse({
      reason: 'before',
      tool: 'Edit',
      session: null,
      harness: 'claude',
    });
    at('2026-01-10T11:00:00.000Z');
    guard.recordWouldRefuse({
      reason: 'after',
      tool: 'Edit',
      session: null,
      harness: 'claude',
    });

    // Act
    const since = guard.wouldRefusalsSince('2026-01-10T10:30:00.000Z');
    const ever = guard.wouldRefusalsSince(null);

    // Assert
    expect([since, ever]).toEqual([1, 2]);
  });

  it('lists 500 whole and says there are no more', () => {
    // Arrange
    const guard = engine();
    store.write(tx => {
      for (let n = 1; n <= 500; n += 1) {
        recordWouldRefuse(
          tx,
          {
            reason: `refusal ${n}`,
            tool: 'Edit',
            session: null,
            harness: 'claude',
          },
          'hook:claude'
        );
      }
    });

    // Act
    const listed = guard.wouldRefusals();

    // Assert
    expect([listed.refusals.length, listed.more]).toEqual([500, false]);
  });

  it('lists the newest 500 of 501 and says there are more', () => {
    // Arrange
    const guard = engine();
    store.write(tx => {
      for (let n = 1; n <= 501; n += 1) {
        recordWouldRefuse(
          tx,
          {
            reason: `refusal ${n}`,
            tool: 'Edit',
            session: null,
            harness: 'claude',
          },
          'hook:claude'
        );
      }
    });

    // Act
    const listed = guard.wouldRefusals();

    // Assert
    expect([listed.refusals.length, listed.more]).toEqual([500, true]);
    expect(listed.refusals.at(0)?.reason).toBe('refusal 501');
    expect(listed.refusals.at(-1)?.reason).toBe('refusal 2');
  });
});
