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
  sleepFor,
  writeFixture,
  writeToFile,
  standInSandbox,
} from '@lilcaddie/testing';

import {
  MAX_DRIVE_ROUNDS,
  driveRun,
  judgeRun,
  type DriveOptions,
  type DriveRound,
} from './drive.js';
import {openProject, type OpenProject} from './project.js';

allowLongTests();

let root: string;
let session: OpenProject;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-drive-test-'));
  clearLilCaddieEnv();
  standInSandbox();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [
      {
        id: 'write',
        gates: [{type: 'command', run: fileContains('notes.txt', 'done')}],
      },
      {
        id: 'review',
        gates: [{type: 'command', run: fileContains('review.txt', 'read')}],
      },
    ],
  });
  session = openProject(root, {actor: 'test'});
});

afterEach(() => {
  session.close();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const drive = (command: string, options: Partial<DriveOptions> = {}) =>
  driveRun(session.engine, root, {
    command,
    loop: 'notes',
    goal: 'Write the notes.',
    ...options,
  });

async function codeOf(act: () => Promise<unknown>): Promise<ErrorCode | null> {
  try {
    await act();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : null;
  }
  return null;
}

const runsStarted = (): number => session.engine.runs().length;

describe('driveRun', () => {
  it('starts the command, judges the gates itself, and takes the run up again', async () => {
    const seen: DriveRound[] = [];
    const first = await drive(writeToFile('notes.txt', 'done'), {
      rounds: 1,
      onRound: round => seen.push(round),
    });

    expect(first).toMatchObject({
      loop: 'notes',
      started: true,
      status: 'active',
      phase: 'review',
      rounds: 1,
      end: 'rounds',
    });
    expect(seen).toEqual([
      {
        round: 1,
        agent: null,
        code: 0,
        timedOut: false,
        status: 'active',
        phase: 'review',
      },
    ]);

    const second = await drive(writeToFile('review.txt', 'read'), {
      loop: undefined,
    });

    expect(second).toMatchObject({
      run: first.run,
      started: false,
      status: 'completed',
      rounds: 1,
      end: 'completed',
    });
    expect(runsStarted()).toBe(1);
  });

  it('passes every phase whose work one round did', async () => {
    writeFixture(root, 'review.txt', 'read\n');

    const result = await drive(writeToFile('notes.txt', 'done'));

    expect(result).toMatchObject({status: 'completed', rounds: 1});
  });

  it('counts no attempt against a phase the command has not been started on', async () => {
    const result = await drive(writeToFile('notes.txt', 'done'), {rounds: 1});

    expect(result).toMatchObject({status: 'active', phase: 'review'});
    expect(session.engine.getRun(result.run).attempt).toBe(0);
  });

  it('counts none either when the command had its own phase judged and left it', async () => {
    const run = session.engine.startRun('notes', {goal: 'Write the notes.'});
    writeFixture(root, 'notes.txt', 'done\n');
    await session.engine.advance(run.id);

    const status = await judgeRun(session.engine, run.id, 0);

    expect(status).toBe('active');
    expect(session.engine.getRun(run.id)).toMatchObject({
      phaseIndex: 1,
      attempt: 0,
    });
  });

  it('still counts a failed attempt at the phase the command was started on', async () => {
    const run = session.engine.startRun('notes', {goal: 'Write the notes.'});

    await judgeRun(session.engine, run.id, 0);

    expect(session.engine.getRun(run.id)).toMatchObject({
      phaseIndex: 0,
      attempt: 1,
    });
  });

  it('says it is starting once, before the first round and not before a refusal', async () => {
    const told: string[] = [];
    const tell = {
      onStart: () => told.push('start'),
      onRound: (round: DriveRound) => told.push(`round ${round.round}`),
    };

    await codeOf(() => drive(exitWith(0), {rounds: 0, ...tell}));
    expect(told).toEqual([]);

    await drive(exitWith(0), {rounds: 2, ...tell});
    expect(told).toEqual(['start', 'round 1', 'round 2']);
  });

  it('starts the command again while the run is active, until the rounds are spent', async () => {
    const result = await drive(exitWith(0), {rounds: 2});

    expect(result).toMatchObject({
      status: 'active',
      phase: 'write',
      rounds: 2,
      end: 'rounds',
    });
    expect(session.engine.gateCounts(result.run).attempts).toBe(2);
  });

  it('marks the command as a driver’s, and names the run to it', async () => {
    const marked = await drive(printEnv(ENV.driver), {rounds: 1});
    expect(marked.output).toContain('1');

    const named = await drive(printEnv(ENV.run), {rounds: 1, loop: undefined});
    expect(named.output).toContain(marked.run);
  });

  it('stops without judging when the command ends with an error', async () => {
    writeFixture(root, 'notes.txt', 'done\n');

    const result = await drive(exitWith(3));

    expect(result).toMatchObject({
      status: 'active',
      phase: 'write',
      rounds: 1,
      end: 'command',
    });
    expect(session.engine.gateCounts(result.run).attempts).toBe(0);
  });

  it('stops without judging when a round runs out of time', async () => {
    const seen: DriveRound[] = [];

    const result = await drive(sleepFor(30), {
      timeoutMs: 200,
      onRound: round => seen.push(round),
    });

    expect(result).toMatchObject({rounds: 1, end: 'command'});
    expect(seen[0]?.timedOut).toBe(true);
  });

  it('stops when the run stops being active, and approves nothing', async () => {
    writeFixture(root, '.lilcaddie/config.json', {
      policy: {retry: 1, then: 'escalate'},
    });
    session.close();
    session = openProject(root, {actor: 'test'});

    const result = await drive(exitWith(0), {rounds: 5});

    expect(result).toMatchObject({status: 'escalated', end: 'stopped'});
    expect(result.rounds).toBeLessThan(5);
    expect(await codeOf(() => drive(exitWith(0), {loop: undefined}))).toBe(
      'E_INVALID_INPUT'
    );
  });

  it('refuses outside the sandbox, before a run is started', async () => {
    vi.stubEnv(ENV.sandbox, '');

    expect(await codeOf(() => drive(exitWith(0)))).toBe('E_INVALID_INPUT');
    expect(runsStarted()).toBe(0);
  });

  it('refuses inside a driven round and inside a gate’s command', async () => {
    vi.stubEnv(ENV.driver, '1');
    expect(await codeOf(() => drive(exitWith(0)))).toBe('E_INVALID_INPUT');

    vi.stubEnv(ENV.driver, '');
    vi.stubEnv(ENV.gate, '1');
    expect(await codeOf(() => drive(exitWith(0)))).toBe('E_INVALID_INPUT');
    expect(runsStarted()).toBe(0);
  });

  it('refuses where the sandbox sends its gates to the person’s machine', async () => {
    vi.stubEnv(ENV.runner, 'http://127.0.0.1:1');

    expect(await codeOf(() => drive(exitWith(0)))).toBe('E_INVALID_INPUT');
    expect(runsStarted()).toBe(0);
  });

  it('refuses rounds and a time out of range, and an empty command', async () => {
    expect(await codeOf(() => drive(exitWith(0), {rounds: 0}))).toBe(
      'E_INVALID_INPUT'
    );
    expect(
      await codeOf(() => drive(exitWith(0), {rounds: MAX_DRIVE_ROUNDS + 1}))
    ).toBe('E_INVALID_INPUT');
    expect(await codeOf(() => drive(exitWith(0), {timeoutMs: 0}))).toBe(
      'E_INVALID_INPUT'
    );
    expect(await codeOf(() => drive('  '))).toBe('E_INVALID_INPUT');
    expect(runsStarted()).toBe(0);
  });

  it('starts no second run while one is live, and drives none when none is active', async () => {
    expect(await codeOf(() => drive(exitWith(0), {loop: undefined}))).toBe(
      'E_INVALID_INPUT'
    );

    await drive(exitWith(0), {rounds: 1});
    expect(await codeOf(() => drive(exitWith(0)))).toBe('E_INVALID_INPUT');
    expect(runsStarted()).toBe(1);
  });

  it('refuses a loop the project does not have', async () => {
    expect(await codeOf(() => drive(exitWith(0), {loop: 'absent'}))).toBe(
      'E_NOT_FOUND'
    );
  });
});
