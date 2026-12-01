import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  fileContains,
  writeFixture,
  standInSandbox,
} from '@lilcaddie/testing';

import {
  MAX_DRIVE_AGENTS,
  driveRun,
  type DriveAgent,
  type DriveRound,
  type DriveRoundContext,
} from './drive.js';
import {openProject, type OpenProject} from './project.js';
import {openRecord} from './record.js';

allowLongTests();

let root: string;
let session: OpenProject;

function loop(review: Record<string, unknown>): void {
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
        ...review,
      },
    ],
  });
  session = openProject(root, {actor: 'test'});
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-drive-agents-'));
  clearLilCaddieEnv();
  standInSandbox();
});

afterEach(() => {
  session.close();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const started: Array<{name: string | null; marks: DriveRoundContext['marks']}> =
  [];

beforeEach(() => {
  started.length = 0;
});

function worker(name: string | null): DriveAgent {
  return {
    name,
    round: ({marks}) => {
      started.push({name, marks});
      const phase = openRecordPhase();
      fs.writeFileSync(
        path.join(root, phase === 'write' ? 'notes.txt' : 'review.txt'),
        phase === 'write' ? 'done' : 'read'
      );
      return Promise.resolve({ran: true, code: 0, timedOut: false, output: ''});
    },
  };
}

function openRecordPhase(): string | null {
  return session.engine.status().phase?.id ?? null;
}

function broken(name: string): DriveAgent {
  return {
    name,
    round: () => {
      started.push({name, marks: {}});
      return Promise.resolve({
        ran: true,
        code: 1,
        timedOut: false,
        output: 'usage limit reached',
      });
    },
  };
}

const drive = (agents: readonly DriveAgent[], rounds = 5) => {
  const seen: DriveRound[] = [];
  return driveRun(session.engine, root, {
    agents,
    loop: 'notes',
    goal: 'Write the notes.',
    rounds,
    onRound: round => seen.push(round),
  }).then(result => ({result, seen}));
};

function passes(): readonly unknown[] {
  const record = openRecord(root);
  try {
    return record
      .queryLedger({kind: 'phase.passed'})
      .events.map(event => event.payload);
  } finally {
    record.close();
  }
}

describe('a driving given more than one agent', () => {
  it('hands the run to the next agent when one ends with an error, and does not start that one again', async () => {
    loop({});

    const {result, seen} = await drive([broken('claude'), worker('codex')]);

    expect(result).toMatchObject({
      status: 'completed',
      end: 'completed',
      failed: ['claude'],
    });
    expect(started.map(start => start.name)).toEqual([
      'claude',
      'codex',
      'codex',
    ]);
    expect(seen[0]).toMatchObject({agent: 'claude', code: 1, phase: 'write'});
    expect(seen[2]).toMatchObject({agent: 'codex', status: 'completed'});
  });

  it('ends without judging when every agent has ended with an error', async () => {
    loop({});

    const {result} = await drive([broken('claude'), broken('codex')]);

    expect(result).toMatchObject({
      status: 'active',
      phase: 'write',
      rounds: 2,
      end: 'command',
      failed: ['claude', 'codex'],
      output: 'usage limit reached',
    });
    expect(session.engine.getRun(result.run).attempt).toBe(0);
  });

  it('waits and starts every agent again when it is asked to, as when a usage limit starts again', async () => {
    loop({});
    let limited = true;
    const real = worker('claude');
    const recovering: DriveAgent = {
      name: 'claude',
      round: context =>
        limited ? broken('claude').round(context) : real.round(context),
    };
    const waits: Array<readonly [number, number]> = [];
    const slept: number[] = [];

    const result = await driveRun(session.engine, root, {
      agents: [recovering],
      loop: 'notes',
      goal: 'Write the notes.',
      rounds: 5,
      waits: 2,
      waitMinutes: 45,
      onWait: (wait, minutes) => waits.push([wait, minutes]),
      sleep: ms => {
        slept.push(ms);
        limited = false;
        return Promise.resolve();
      },
    });

    expect(result).toMatchObject({
      status: 'completed',
      end: 'completed',
      failed: ['claude'],
      waited: 1,
    });
    expect(waits).toEqual([[1, 45]]);
    expect(slept).toEqual([45 * 60_000]);
  });

  it('waits no more often than it was asked to, and then ends unjudged', async () => {
    loop({});
    let sleeps = 0;

    const result = await driveRun(session.engine, root, {
      agents: [broken('claude')],
      loop: 'notes',
      goal: 'Write the notes.',
      rounds: 10,
      waits: 2,
      sleep: () => {
        sleeps += 1;
        return Promise.resolve();
      },
    });

    expect(result).toMatchObject({
      status: 'active',
      end: 'command',
      rounds: 3,
      waited: 2,
    });
    expect(sleeps).toBe(2);
    expect(session.engine.getRun(result.run).attempt).toBe(0);
  });

  it('refuses a number of waits or a length of wait that is out of range, before a run is started', async () => {
    loop({});
    const asked = (waits: number, waitMinutes?: number) =>
      driveRun(session.engine, root, {
        agents: [worker('claude')],
        loop: 'notes',
        waits,
        waitMinutes,
      });

    await expect(asked(-1)).rejects.toMatchObject({code: 'E_INVALID_INPUT'});
    await expect(asked(13)).rejects.toMatchObject({code: 'E_INVALID_INPUT'});
    await expect(asked(1, 0)).rejects.toMatchObject({code: 'E_INVALID_INPUT'});
    await expect(asked(1, 301)).rejects.toMatchObject({
      code: 'E_INVALID_INPUT',
    });
    expect(session.engine.currentRun()).toBeNull();
  });

  it('gives a phase to the agent it is for, under that agent’s name', async () => {
    loop({by: 'reviewer'});

    const {result, seen} = await drive([
      worker('claude'),
      worker('codex:reviewer'),
    ]);

    expect(result).toMatchObject({status: 'completed', end: 'completed'});
    expect(seen.map(round => [round.agent, round.status])).toEqual([
      ['claude', 'active'],
      ['codex:reviewer', 'completed'],
    ]);
    expect(started[1]?.marks).toMatchObject({
      [ENV.driver]: '1',
      [ENV.run]: result.run,
      [ENV.agent]: 'codex:reviewer',
    });
  });

  it('stops for a person when no agent given may do the phase', async () => {
    loop({by: 'reviewer'});

    const {result} = await drive([worker('claude')]);

    expect(result).toMatchObject({
      status: 'active',
      phase: 'review',
      rounds: 1,
      end: 'unstaffed',
      failed: [],
    });
    expect(started).toHaveLength(1);
  });

  it('keeps the agent that passed a phase from the one done apart from it', async () => {
    loop({apartFrom: ['write']});

    const alone = await drive([worker('claude')]);
    expect(alone.result).toMatchObject({phase: 'review', end: 'unstaffed'});
    expect(passes()).toEqual([{phase: 'write', agent: 'claude'}]);

    const seen: DriveRound[] = [];
    const again = await driveRun(session.engine, root, {
      agents: [worker('claude'), worker('codex')],
      onRound: round => seen.push(round),
    });
    expect(again).toMatchObject({status: 'completed', started: false});
    expect(seen.map(round => round.agent)).toEqual(['codex']);
  });

  it('gives a command with no name no phase that is someone’s', async () => {
    loop({by: 'reviewer'});

    const {result} = await drive([worker(null)]);

    expect(result).toMatchObject({phase: 'review', end: 'unstaffed'});
  });

  it('refuses more agents than eight, and none', async () => {
    loop({});
    for (const agents of [
      [],
      Array.from({length: MAX_DRIVE_AGENTS + 1}, (_, index) =>
        worker(`a${index}`)
      ),
    ]) {
      let thrown: unknown;
      try {
        await drive(agents);
      } catch (error) {
        thrown = error;
      }
      expect(isLilCaddieError(thrown, 'E_INVALID_INPUT')).toBe(true);
    }
    expect(session.engine.runs()).toHaveLength(0);
  });
});
