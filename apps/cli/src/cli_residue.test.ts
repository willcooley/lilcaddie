import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {breakGlass, openProject, openStore} from '@lilcaddie/core';
import {ENV, parseId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn, type CliResult} from './testing/run.js';

// Each test runs whole lilcaddie commands.
allowLongTests();

const REASON = 'The marker is quoted in a test fixture.';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-residue-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
  // A run of this loop rests on nothing: its one gate is a person's approval.
  writeFixture(root, '.lilcaddie/loops/ship.json', {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  });
  // A run of this loop can pass its first gate only under a waiver.
  writeFixture(root, '.lilcaddie/loops/tidy.json', {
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
          {type: 'approval'},
        ],
      },
    ],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]): Promise<CliResult> => runIn(root, argv);

const asAgent = (): void => {
  vi.stubEnv('CLAUDECODE', '1');
};

interface Stored {
  /** How many approvals the record holds. */
  readonly approvals: number;
  /** The live run's id and status, or null where there is none. */
  readonly run: string | null;
  readonly status: string | null;
}

function stored(): Stored {
  const session = openProject(root);
  try {
    const {run} = session.engine.status();
    return {
      approvals: session.engine.queryLedger({kind: 'approval.granted'}).events
        .length,
      run: run?.id ?? null,
      status: run?.status ?? null,
    };
  } finally {
    session.close();
  }
}

/** A run that waits for approval having rested on nothing. */
async function waitingOnNothing(): Promise<void> {
  await lilcaddie('start', 'ship');
  await lilcaddie('advance');
}

/**
 * A run that waits for approval having passed a gate under a waiver: an agent
 * recorded it, a person confirmed it, and the gate was judged with it in force.
 * Gives the waiver's id.
 */
async function waitingOnAWaiver(): Promise<string> {
  writeFixture(root, 'src/a.ts', '// TODO: quoted in a fixture\n');
  await lilcaddie('start', 'tidy');
  const session = openProject(root, {actor: 'mcp:claude'});
  let id: string;
  try {
    id = session.engine.recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    }).id;
  } finally {
    session.close();
  }
  await lilcaddie('waiver', 'confirm', id);
  await lilcaddie('advance');
  return id;
}

const lineWith = (out: string, part: string): number =>
  out.split('\n').findIndex(line => line.includes(part));

/** The one line a run's residue gives the gate "tested" that passed on the agent's word. */
const TESTED_LINE = `- gate: "tested" passed, basis: reported (the agent's word)`;

/**
 * A run of its own that is not the current one: started beside it on another
 * cursor, it waits for approval having passed the gate "tested" on the
 * agent's word alone. Gives its id.
 */
async function waitingBesideTheCurrentRun(): Promise<string> {
  writeFixture(root, '.lilcaddie/loops/checked.json', {
    name: 'checked',
    phases: [
      {
        id: 'check',
        gates: [
          {id: 'tested', type: 'evidence', kind: 'tests'},
          {type: 'approval'},
        ],
      },
    ],
  });
  const session = openProject(root, {actor: 'test'});
  try {
    const run = session.engine.startRun('checked', {cursorId: 'beside'});
    session.engine.addEvidence({kind: 'tests', summary: 'They pass.'}, run.id);
    await session.engine.advance(run.id);
    return run.id;
  } finally {
    session.close();
  }
}

/**
 * Gives the run a break-glass row whose paths are not JSON, made by event #1:
 * its residue cannot then be read whole.
 */
function breakGlassUnreadable(run: string): void {
  const store = openStore(
    path.join(root, '.lilcaddie', 'state', 'lilcaddie.db')
  );
  try {
    store.write(tx => {
      tx.insert(breakGlass)
        .values({
          runId: parseId('run', run),
          reason: 'Unreadable on purpose.',
          by: 'ada',
          paths: 'not json',
          expiresAt: '2026-01-10T13:00:00.000Z',
          eventSeq: 1,
          createdAt: '2026-01-10T12:00:00.000Z',
        })
        .run();
    });
  } finally {
    store.close();
  }
}

/** The line that says why the residue of a run given an unreadable break-glass row could not be read. */
const UNREADABLE_LINE =
  "The run's residue could not be read: The record of a break-glass made by event #1 cannot be read, so the residue of its run cannot be given whole.";

/** The line after it, saying what to do. */
const UNREADABLE_HINT =
  'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.';

describe('lilcaddie approve, for a run', () => {
  it('prints the run’s residue, a waiver with its id and reason, before it records the approval', async () => {
    // Arrange
    const waiver = await waitingOnAWaiver();

    // Act
    const result = await lilcaddie('approve', '--by', 'chris');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    const said = lineWith(result.out, 'Approving run ');
    const named = lineWith(result.out, waiver);
    const approved = lineWith(result.out, 'Approved run ');
    expect(said).toBe(0);
    expect(named).toBeGreaterThan(said);
    expect(approved).toBeGreaterThan(named);
    expect(result.out.indexOf(REASON)).toBeGreaterThan(-1);
    expect(result.out.indexOf(REASON)).toBeLessThan(
      result.out.indexOf('Approved run ')
    );
    expect(stored().approvals).toBe(1);
  });

  it('prints one line saying the run rested on no exceptions and no reported or exit-code-only passes, where the residue is empty', async () => {
    // Arrange
    await waitingOnNothing();

    // Act
    const result = await lilcaddie('approve', '--by', 'chris');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    const lines = result.out.split('\n');
    expect(lines.filter(line => line.includes('no exceptions'))).toHaveLength(
      1
    );
    const said = lineWith(result.out, 'Approving run ');
    const none = lineWith(result.out, 'no exceptions');
    expect(said).toBe(0);
    expect(none).toBe(1);
    expect(lineWith(result.out, 'Approved run ')).toBe(2);
    expect(stored().approvals).toBe(1);
  });

  it('refuses an agent that asks to approve a run, as it does today, recording no approval', async () => {
    // Arrange
    await waitingOnNothing();
    const before = stored();
    asAgent();

    // Act
    const result = await lilcaddie('approve', '--by', 'chris');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain(
      'Refusing to approve a run from inside an agent process (CLAUDECODE is set)'
    );
    expect(result.out).not.toContain('Approved run ');
    expect(before.approvals).toBe(0);
    expect(stored()).toEqual(before);
  });

  it('prints the residue of the run it names, not the current run’s, before it records the approval', async () => {
    // Arrange
    const named = await waitingBesideTheCurrentRun();
    await waitingOnNothing();

    // Act
    const result = await lilcaddie('approve', named, '--by', 'chris');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    const lines = result.out.split('\n');
    const rested = lines.indexOf('What this run rested on (1):');
    expect(rested).toBe(1);
    expect(lines[rested + 1]).toBe(TESTED_LINE);
    expect(lineWith(result.out, `Approved run ${named}`)).toBe(rested + 2);
    expect(result.out).not.toContain('no exceptions');
  });

  it('prints the residue of the run it names, not the current run’s, and still refuses an agent, recording no approval', async () => {
    // Arrange
    const named = await waitingBesideTheCurrentRun();
    await waitingOnNothing();
    const before = stored();
    asAgent();

    // Act
    const result = await lilcaddie('approve', named, '--by', 'chris');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    const lines = result.out.split('\n');
    expect(lines).toContain('What this run rested on (1):');
    expect(lines).toContain(TESTED_LINE);
    expect(result.out).not.toContain('no exceptions');
    expect(result.err).toContain(
      'Refusing to approve a run from inside an agent process (CLAUDECODE is set)'
    );
    expect(before.approvals).toBe(0);
    expect(stored()).toEqual(before);
  });

  it('says the run’s residue could not be read, and still refuses an agent as human-only, recording no approval', async () => {
    // Arrange
    await waitingOnNothing();
    const before = stored();
    breakGlassUnreadable(before.run ?? '');
    asAgent();

    // Act
    const result = await lilcaddie('approve', '--by', 'chris');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(`${result.out}\n${result.err}`).toContain(
      "The run's residue could not be read:"
    );
    expect(result.err).toContain(
      'Refusing to approve a run from inside an agent process (CLAUDECODE is set)'
    );
    expect(result.out).not.toContain('Approved run ');
    expect(before.approvals).toBe(0);
    expect(stored()).toEqual(before);
  });

  it('refuses a person’s approval where the run’s residue could not be read, saying why, and records no approval', async () => {
    // Arrange
    await waitingOnNothing();
    const before = stored();
    breakGlassUnreadable(before.run ?? '');

    // Act
    const result = await lilcaddie('approve', '--by', 'chris');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    const said = `${result.out}\n${result.err}`.split('\n');
    expect(said).toContain(UNREADABLE_LINE);
    expect(said).toContain(UNREADABLE_HINT);
    expect(result.out).not.toContain('Approved run ');
    expect(result.err).not.toContain('from inside an agent process');
    expect(before).toEqual({
      approvals: 0,
      run: before.run,
      status: 'escalated',
    });
    expect(stored()).toEqual(before);
  });

  it('says why a person’s approval is refused once only, on stderr, where the run’s residue could not be read, recording no approval', async () => {
    // Arrange
    await waitingOnNothing();
    const before = stored();
    breakGlassUnreadable(before.run ?? '');

    // Act
    const result = await lilcaddie('approve', '--by', 'chris');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    const reason =
      'The record of a break-glass made by event #1 cannot be read';
    const all = `${result.out}\n${result.err}`.split('\n');
    expect(all.filter(line => line.includes(reason))).toEqual([
      UNREADABLE_LINE,
    ]);
    expect(all.filter(line => line === UNREADABLE_HINT)).toEqual([
      UNREADABLE_HINT,
    ]);
    expect(result.err.split('\n')).toContain(UNREADABLE_LINE);
    expect(result.err.split('\n')).toContain(UNREADABLE_HINT);
    expect(result.out).not.toContain(reason);
    expect(result.out).not.toContain('Approved run ');
    expect(stored()).toEqual(before);
  });
});

describe('lilcaddie residue', () => {
  it('says the run’s residue could not be read, with the same two lines approve gives, and fails, storing nothing', async () => {
    // Arrange
    await waitingOnNothing();
    const before = stored();
    breakGlassUnreadable(before.run ?? '');

    // Act
    const result = await lilcaddie('residue');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    const reason =
      'The record of a break-glass made by event #1 cannot be read';
    const all = `${result.out}\n${result.err}`.split('\n');
    expect(all.filter(line => line.includes(reason))).toEqual([
      UNREADABLE_LINE,
    ]);
    expect(all.filter(line => line === UNREADABLE_HINT)).toEqual([
      UNREADABLE_HINT,
    ]);
    expect(result.err.split('\n')).toContain(UNREADABLE_LINE);
    expect(result.err.split('\n')).toContain(UNREADABLE_HINT);
    expect(stored()).toEqual(before);
  });

  it('prints the residue of the live run, a waiver with its id and reason, without approving', async () => {
    // Arrange
    const waiver = await waitingOnAWaiver();
    const before = stored();

    // Act
    const result = await lilcaddie('residue');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(waiver);
    expect(result.out).toContain(REASON);
    expect(result.out).not.toContain('Approved run ');
    expect(before.approvals).toBe(0);
    expect(stored()).toEqual(before);
  });

  it('prints only the one line saying the run rested on no exceptions, where the residue is empty, without approving', async () => {
    // Arrange
    await waitingOnNothing();
    const before = stored();

    // Act
    const result = await lilcaddie('residue');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.split('\n')).toHaveLength(1);
    expect(result.out).toContain('no exceptions');
    expect(before.approvals).toBe(0);
    expect(stored()).toEqual(before);
  });

  it('prints the residue of a run named by its id, without approving', async () => {
    // Arrange
    const waiver = await waitingOnAWaiver();
    const before = stored();

    // Act
    const result = await lilcaddie('residue', before.run ?? '');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(waiver);
    expect(result.out).toContain(REASON);
    expect(stored()).toEqual(before);
  });

  it('prints the same residue the approval prompt prints', async () => {
    // Arrange
    const waiver = await waitingOnAWaiver();
    const alone = await lilcaddie('residue');

    // Act
    const approving = await lilcaddie('approve', '--by', 'chris');

    // Assert
    expect(alone.code).toBe(EXIT_OK);
    expect(alone.out).toContain(waiver);
    expect(approving.out).toContain(alone.out);
    expect(approving.out.indexOf(alone.out)).toBeLessThan(
      approving.out.indexOf('Approved run ')
    );
  });

  it('refuses a run id that is not one, storing nothing', async () => {
    // Arrange
    await waitingOnNothing();
    const before = stored();

    // Act
    const result = await lilcaddie('residue', 'the-current-one');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('is not a valid run id');
    expect(stored()).toEqual(before);
  });
});
