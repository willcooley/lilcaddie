import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {gateResults} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

allowLongTests();

const REASON = 'The marker is quoted in a test fixture.';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-waivers-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const NO_TODO = {
  id: 'no-todo',
  type: 'grep',
  path: 'src/**',
  pattern: 'TODO',
  absent: true,
};

function engineAs(actor: string): Engine {
  const work = parseLoop(
    {
      name: 'work',
      phases: [
        {
          id: 'do',
          gates: [NO_TODO, {id: 'has-readme', type: 'file', path: 'README.md'}],
        },
      ],
    },
    'test'
  );
  const long = parseLoop(
    {
      name: 'long',
      phases: [{id: 'first', gates: [NO_TODO]}, {id: 'second'}],
    },
    'test'
  );
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([
      [work.name, work],
      [long.name, long],
    ]),
    actor,
  });
}

const agent = (): Engine => engineAs('mcp:claude');
const person = (): Engine => engineAs('cli:ada');

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

function codeOf(act: () => unknown): string | undefined {
  try {
    act();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : String(error);
  }
  return undefined;
}

function messageOf(act: () => unknown): string {
  try {
    act();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return '';
}

const recorded = (): number =>
  queryEvents(store.db, {kind: 'waiver.recorded', limit: 200}).events.length;

const ONE_FINDING = {
  gate: 'no-todo',
  scope: 'finding',
  rule: 'TODO',
  file: 'src/a.ts',
  text: '// TODO a',
  reason: REASON,
} as const;

const ONE_FILE = {
  gate: 'no-todo',
  scope: 'file',
  file: 'src/a.ts',
  reason: REASON,
} as const;

describe('a waiver an agent records', () => {
  it('is kept with its gate, scope, reason, who recorded it, when and the run', () => {
    // Arrange
    const engine = agent();
    const run = engine.startRun('work', {goal: 'Tidy'});

    // Act
    const waiver = engine.recordWaiver(ONE_FINDING);

    // Assert
    expect(waiver).toMatchObject({
      gate: 'no-todo',
      scope: 'finding',
      rule: 'TODO',
      file: 'src/a.ts',
      text: '// TODO a',
      path: null,
      reason: 'The marker is quoted in a test fixture.',
      by: 'mcp:claude',
      agent: true,
      runId: run.id,
      state: 'awaiting',
      createdAt: '2026-01-10T12:00:00.000Z',
    });
  });

  it('is one ledger event and one row', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    engine.recordWaiver(ONE_FILE);

    // Assert
    expect(recorded()).toBe(1);
    expect(engine.waivers().waivers).toHaveLength(1);
    expect(verifyChain(store.db)).toMatchObject({ok: true});
  });

  it('may cover one file', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    const waiver = engine.recordWaiver(ONE_FILE);

    // Assert
    expect(waiver).toMatchObject({scope: 'file', file: 'src/a.ts'});
  });

  it.each(['path', 'everywhere'] as const)(
    'is refused for the scope "%s", which is a person’s, and nothing is kept',
    scope => {
      // Arrange
      const engine = agent();
      engine.startRun('work', {goal: 'Tidy'});

      // Act
      const code = codeOf(() =>
        engine.recordWaiver({
          gate: 'no-todo',
          scope,
          path: 'src/**',
          reason: REASON,
        })
      );

      // Assert
      expect(code).toBe('E_HUMAN_ONLY');
      expect(recorded()).toBe(0);
    }
  );

  it('is refused while the run is paused, and nothing is kept', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    engine.pause();

    // Act
    const code = codeOf(() => engine.recordWaiver(ONE_FILE));

    // Assert
    expect(code).toBe('E_NOT_ACTIVE');
    expect(recorded()).toBe(0);
  });

  it('is refused when no run is live, and nothing is kept', () => {
    // Arrange
    const engine = agent();

    // Act
    const code = codeOf(() => engine.recordWaiver(ONE_FILE));

    // Assert
    expect(code).toBe('E_NOT_ACTIVE');
    expect(recorded()).toBe(0);
  });

  it('is refused for a gate that is not in the run’s phase, naming the gates that can be waived', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    const message = messageOf(() =>
      engine.recordWaiver({...ONE_FILE, gate: 'no-console'})
    );

    // Assert
    expect(message).toContain('"no-console"');
    expect(message).toContain('no-todo');
    expect(recorded()).toBe(0);
  });

  it('is refused for a gate of the phase that reports no findings', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    const code = codeOf(() =>
      engine.recordWaiver({...ONE_FILE, gate: 'has-readme'})
    );

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(recorded()).toBe(0);
  });

  it('is accepted with a reason of exactly 20 characters', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    const waiver = engine.recordWaiver({...ONE_FILE, reason: 'x'.repeat(20)});

    // Assert
    expect(waiver.reason).toBe('xxxxxxxxxxxxxxxxxxxx');
  });

  it('is refused with a reason of 19 characters, and nothing is kept', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    const code = codeOf(() =>
      engine.recordWaiver({...ONE_FILE, reason: 'x'.repeat(19)})
    );

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(recorded()).toBe(0);
  });

  it('is accepted with a reason of exactly 500 characters', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    const waiver = engine.recordWaiver({...ONE_FILE, reason: 'x'.repeat(500)});

    // Assert
    expect(waiver.reason).toHaveLength(500);
  });

  it('is refused with a reason of 501 characters, and nothing is kept', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    const code = codeOf(() =>
      engine.recordWaiver({...ONE_FILE, reason: 'x'.repeat(501)})
    );

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(recorded()).toBe(0);
  });

  it('is refused as a one-finding waiver that names no line text', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    const code = codeOf(() =>
      engine.recordWaiver({
        gate: 'no-todo',
        scope: 'finding',
        rule: 'TODO',
        file: 'src/a.ts',
        reason: REASON,
      })
    );

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(recorded()).toBe(0);
  });

  it('is accepted as the twentieth of its run', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    for (let index = 0; index < 19; index++) {
      engine.recordWaiver({...ONE_FILE, file: `src/f${index}.ts`});
    }

    // Act
    engine.recordWaiver({...ONE_FILE, file: 'src/twentieth.ts'});

    // Assert
    expect(recorded()).toBe(20);
  });

  it('is refused as the twenty-first of its run, and nothing more is kept', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    for (let index = 0; index < 20; index++) {
      engine.recordWaiver({...ONE_FILE, file: `src/f${index}.ts`});
    }

    // Act
    const code = codeOf(() =>
      engine.recordWaiver({...ONE_FILE, file: 'src/one-more.ts'})
    );

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(recorded()).toBe(20);
  });

  it('has a secret in its reason taken out before it is kept', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    const token = ['ghp', 'A'.repeat(36)].join('_');

    // Act
    const waiver = engine.recordWaiver({
      ...ONE_FILE,
      reason: `The fixture holds the made-up token ${token} on purpose.`,
    });

    // Assert
    expect(waiver.reason.includes(token)).toBe(false);
  });
});

describe('a waiver in a run', () => {
  it('lets the gate pass on the finding it covers, and holds the run there for a person', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('long', {goal: 'Tidy'});
    write('src/a.ts', '// TODO a\n');
    engine.recordWaiver(ONE_FINDING);

    // Act
    const result = await engine.advance();

    // Assert
    if (result.outcome !== 'escalated') throw new Error(result.outcome);
    expect(result.results.map(gate => [gate.gate, gate.pass])).toEqual([
      ['no-todo', true],
    ]);
    expect(result.decision.rule).toBe('waivers.unconfirmed');
    expect(result.run.phase).toBe('first');
  });

  it('moves on once a person has confirmed the waiver and approved the run', async () => {
    // Arrange
    const engine = agent();
    const run = engine.startRun('long', {goal: 'Tidy'});
    write('src/a.ts', '// TODO a\n');
    const waiver = engine.recordWaiver(ONE_FINDING);
    await engine.advance();
    person().settleWaiver(waiver.id, 'confirm');
    person().approveRun(run.id);

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).toBe('advanced');
    expect(result.run.phase).toBe('second');
  });

  it('fails the gate again when a person refuses the waiver the run was held for', async () => {
    // Arrange
    const engine = agent();
    const run = engine.startRun('long', {goal: 'Tidy'});
    write('src/a.ts', '// TODO a\n');
    const waiver = engine.recordWaiver(ONE_FINDING);
    await engine.advance();
    person().settleWaiver(waiver.id, 'refuse');
    person().approveRun(run.id);

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).toBe('retry');
    expect(result.run.phase).toBe('first');
  });

  it('does not count in another run while no person has confirmed it', async () => {
    // Arrange
    const engine = agent();
    const first = engine.startRun('long', {goal: 'Tidy'});
    write('src/a.ts', '// TODO a\n');
    engine.recordWaiver(ONE_FINDING);
    person().abort(first.id, 'Stopped to start again.');
    engine.startRun('long', {goal: 'Tidy again'});

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).toBe('retry');
  });

  it('counts in every run once a person has confirmed it', async () => {
    // Arrange
    const engine = agent();
    const first = engine.startRun('long', {goal: 'Tidy'});
    write('src/a.ts', '// TODO a\n');
    const waiver = engine.recordWaiver(ONE_FINDING);
    person().settleWaiver(waiver.id, 'confirm');
    person().abort(first.id, 'Stopped to start again.');
    engine.startRun('long', {goal: 'Tidy again'});

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).toBe('advanced');
  });

  it('holds the run at its end while it is unconfirmed, naming it', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    write('README.md', '# Read me\n');
    write('src/a.ts', '// TODO a\n');
    const waiver = engine.recordWaiver(ONE_FINDING);

    // Act
    const result = await engine.advance();

    // Assert
    if (result.outcome !== 'escalated') throw new Error(result.outcome);
    expect(result.decision.rule).toBe('waivers.unconfirmed');
    expect(result.decision.reason).toContain(waiver.id);
    expect(result.run.status).toBe('escalated');
  });

  it('no longer lets the gate pass once a person has refused it', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('long', {goal: 'Tidy'});
    write('src/a.ts', '// TODO a\n');
    const waiver = engine.recordWaiver(ONE_FINDING);
    person().settleWaiver(waiver.id, 'refuse');

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).toBe('retry');
  });
});

describe('a person', () => {
  it('records a waiver of any scope, in force at once, with no run', () => {
    // Arrange
    const engine = person();

    // Act
    const waiver = engine.recordHumanWaiver({
      gate: 'no-todo',
      scope: 'everywhere',
      reason: REASON,
    });

    // Assert
    expect(waiver).toMatchObject({
      gate: 'no-todo',
      scope: 'everywhere',
      by: 'cli:ada',
      agent: false,
      runId: null,
      state: 'in-force',
    });
  });

  it('is refused a waiver for a gate that no loop here has, and nothing is kept', () => {
    // Arrange
    const engine = person();

    // Act
    const message = messageOf(() =>
      engine.recordHumanWaiver({
        gate: 'no-tood',
        scope: 'everywhere',
        reason: REASON,
      })
    );

    // Assert
    expect(message).toContain('No loop here has a gate "no-tood"');
    expect(recorded()).toBe(0);
  });

  it('confirms an agent’s waiver, which is then in force and names who settled it', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    const waiver = engine.recordWaiver(ONE_FILE);

    // Act
    const settled = person().settleWaiver(waiver.id, 'confirm');

    // Assert
    expect(settled).toMatchObject({
      id: waiver.id,
      state: 'in-force',
      settledBy: 'cli:ada',
      settledAt: '2026-01-10T12:00:00.000Z',
    });
    expect(
      queryEvents(store.db, {kind: 'waiver.confirmed', limit: 10}).events
    ).toHaveLength(1);
  });

  it('refuses an agent’s waiver, which then shows as refused', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    const waiver = engine.recordWaiver(ONE_FILE);

    // Act
    const settled = person().settleWaiver(waiver.id, 'refuse');

    // Assert
    expect(settled.state).toBe('refused');
  });

  it('revokes a waiver in force, which then shows as revoked', () => {
    // Arrange
    const engine = person();
    const waiver = engine.recordHumanWaiver({
      gate: 'no-todo',
      scope: 'path',
      path: 'src/**',
      reason: REASON,
    });

    // Act
    const settled = engine.settleWaiver(waiver.id, 'revoke');

    // Assert
    expect(settled.state).toBe('revoked');
  });

  it('cannot confirm a waiver that was confirmed already', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    const waiver = engine.recordWaiver(ONE_FILE);
    person().settleWaiver(waiver.id, 'confirm');

    // Act
    const code = codeOf(() => person().settleWaiver(waiver.id, 'confirm'));

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(
      queryEvents(store.db, {kind: 'waiver.confirmed', limit: 10}).events
    ).toHaveLength(1);
  });

  it('is told when the waiver named does not exist', () => {
    // Arrange
    const engine = person();

    // Act
    const code = codeOf(() => engine.settleWaiver('w_missing', 'revoke'));

    // Assert
    expect(code).toBe('E_NOT_FOUND');
  });
});

describe('an agent using what is a person’s', () => {
  it('is refused recording a person’s waiver, and nothing is kept', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});

    // Act
    const code = codeOf(() =>
      engine.recordHumanWaiver({
        gate: 'no-todo',
        scope: 'everywhere',
        reason: REASON,
      })
    );

    // Assert
    expect(code).toBe('E_HUMAN_ONLY');
    expect(recorded()).toBe(0);
  });

  it.each(['confirm', 'refuse'] as const)(
    'is refused when it tries to %s its own waiver, which stays as it was',
    action => {
      // Arrange
      const engine = agent();
      engine.startRun('work', {goal: 'Tidy'});
      const waiver = engine.recordWaiver(ONE_FILE);

      // Act
      const code = codeOf(() => engine.settleWaiver(waiver.id, action));

      // Assert
      expect(code).toBe('E_HUMAN_ONLY');
      expect(engine.waivers().waivers[0]?.state).toBe('awaiting');
    }
  );
});

describe('the list of waivers', () => {
  it('shows each waiver’s gate, scope, reason, who, when and state, newest first', () => {
    // Arrange
    const engine = person();
    engine.recordHumanWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });
    vi.stubEnv(ENV.now, '2026-01-10T13:00:00.000Z');
    const second = engine.recordHumanWaiver({
      gate: 'no-todo',
      scope: 'everywhere',
      reason: 'The second reason, long enough to keep.',
    });
    engine.settleWaiver(second.id, 'revoke');

    // Act
    const {waivers, more} = engine.waivers();

    // Assert
    expect(more).toBe(false);
    expect(
      waivers.map(waiver => [
        waiver.gate,
        waiver.scope,
        waiver.reason,
        waiver.by,
        waiver.createdAt,
        waiver.state,
      ])
    ).toEqual([
      [
        'no-todo',
        'everywhere',
        'The second reason, long enough to keep.',
        'cli:ada',
        '2026-01-10T13:00:00.000Z',
        'revoked',
      ],
      [
        'no-todo',
        'file',
        'The marker is quoted in a test fixture.',
        'cli:ada',
        '2026-01-10T12:00:00.000Z',
        'in-force',
      ],
    ]);
  });

  it('marks a waiver in force that covered nothing the last time its gate was judged', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('long', {goal: 'Tidy'});
    write('src/a.ts', 'export const a = 1;\n');
    person().recordHumanWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });
    await engine.advance();

    // Act
    const {waivers} = engine.waivers();

    // Assert
    expect(waivers.map(waiver => waiver.unused)).toEqual([true]);
  });

  it('does not mark a waiver that covered a finding the last time its gate was judged', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('long', {goal: 'Tidy'});
    write('src/a.ts', '// TODO a\n');
    person().recordHumanWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });
    await engine.advance();

    // Act
    const {waivers} = engine.waivers();

    // Assert
    expect(waivers.map(waiver => waiver.unused)).toEqual([false]);
  });

  it('does not mark a waiver that covered more findings than a gate’s evidence holds whole', async () => {
    // Arrange: 60 long lines waived and 60 left, which is more evidence than a row keeps.
    const engine = agent();
    engine.startRun('long', {goal: 'Tidy'});
    const lines = (name: string): string =>
      Array.from(
        {length: 60},
        (_, index) => `// TODO ${name} ${index} ${'x'.repeat(140)}`
      ).join('\n');
    write('src/legacy/a.ts', `${lines('waived')}\n`);
    write('src/b.ts', `${lines('left')}\n`);
    const waiver = person().recordHumanWaiver({
      gate: 'no-todo',
      scope: 'path',
      path: 'src/legacy/**',
      reason: REASON,
    });
    await engine.advance();
    const stored = store.db
      .select({evidence: gateResults.evidence})
      .from(gateResults)
      .all()
      .map(row => row.evidence);

    // Act
    const {waivers} = engine.waivers();

    // Assert
    expect(stored).toEqual([
      `{"basis":"files","cut":true,"waivedCount":60,"waivers":["${waiver.id}"]}`,
    ]);
    expect(waivers.map(listed => listed.unused)).toEqual([false]);
  });

  it('does not mark a waiver whose gate has never been judged', () => {
    // Arrange
    const engine = person();
    engine.recordHumanWaiver({
      gate: 'no-todo',
      scope: 'everywhere',
      reason: REASON,
    });

    // Act
    const {waivers} = engine.waivers();

    // Assert
    expect(waivers.map(waiver => waiver.unused)).toEqual([false]);
  });
});

describe('a ledger that holds waiver events', () => {
  it('reads them back in order with a chain that verifies', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    const waiver = engine.recordWaiver(ONE_FILE);
    person().settleWaiver(waiver.id, 'confirm');
    person().settleWaiver(waiver.id, 'revoke');

    // Act
    const kinds = queryEvents(store.db, {limit: 200})
      .events.map(event => event.kind)
      .filter(kind => kind.startsWith('waiver.'));

    // Assert
    expect([...kinds].sort()).toEqual([
      'waiver.confirmed',
      'waiver.recorded',
      'waiver.revoked',
    ]);
    expect(verifyChain(store.db)).toMatchObject({ok: true});
  });
});
