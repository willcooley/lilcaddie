import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';

import {
  ENV,
  isLilCaddieError,
  setSandboxAgreementFolderForTests,
  type ErrorCode,
} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  fileContains,
  printEnv,
  sleepFor,
  stubHome,
  writeFixture,
  writeToFile,
  standInSandbox,
} from '@lilcaddie/testing';

import {
  MAX_DRIVE_ROUNDS,
  driveRun,
  judgeRun,
  type DriveAgent,
  type DriveOptions,
  type DriveRound,
  type DriveRoundContext,
  type DriveRoundResult,
} from './drive.js';
import {openProject, type OpenProject} from './project.js';
import {hostAgreementFolder, recordTrust} from './trust.js';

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
        ending: 'worked',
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

  it('sends the record of the run it starts, where the checkout is linked', async () => {
    // Arrange: a person agreed on the host, and the container is given that agreement.
    const received: string[] = [];
    const clubhouse = http.createServer((request, response) => {
      request.resume();
      request.on('end', () => {
        received.push(request.url ?? '');
        response.writeHead(200, {'content-type': 'application/json'});
        response.end('{"checkout":"c1","repository":"shop","mark":"signed"}');
      });
    });
    await new Promise<void>(resolve => {
      clubhouse.listen(0, '127.0.0.1', resolve);
    });
    clearLilCaddieEnv();
    const home = stubHome();
    onTestFinished(() => {
      clubhouse.closeAllConnections();
      clubhouse.close();
      setSandboxAgreementFolderForTests(null);
      fs.rmSync(home, {recursive: true, force: true});
    });
    const bound = clubhouse.address();
    const port = typeof bound === 'object' && bound !== null ? bound.port : 0;
    await session.engine.linkCheckout({
      server: `http://127.0.0.1:${port}`,
      code: 'A'.repeat(22),
    });
    session.engine.setForwardLevel('results');
    recordTrust(root);
    setSandboxAgreementFolderForTests(hostAgreementFolder(root));
    standInSandbox();
    received.length = 0;

    // Act: the round does none of the work, so the run stays in its first phase.
    const driven = await drive(exitWith(0), {rounds: 1});

    // Assert
    expect(driven).toMatchObject({status: 'active', phase: 'write'});
    expect(received).toEqual(['/api/records']);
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

const WORKED: DriveRoundResult = {
  ran: true,
  code: 0,
  timedOut: false,
  output: '',
};
const ERROR: DriveRoundResult = {
  ran: true,
  code: 3,
  timedOut: false,
  output: '',
};
const TIMED_OUT: DriveRoundResult = {
  ran: true,
  code: 124,
  timedOut: true,
  output: '',
};
const NOT_STARTED: DriveRoundResult = {
  ran: false,
  code: 1,
  timedOut: false,
  output: '',
};

type Step =
  | DriveRoundResult
  | ((context: DriveRoundContext) => Promise<DriveRoundResult>);

interface Scripted extends DriveAgent {
  calls: number;
}

function scripted(
  steps: readonly Step[],
  name: string | null = 'claude'
): Scripted {
  const agent: Scripted = {
    name,
    calls: 0,
    round: context => {
      const step = steps[Math.min(agent.calls, steps.length - 1)] ?? ERROR;
      agent.calls += 1;
      return typeof step === 'function' ? step(context) : Promise.resolve(step);
    },
  };
  return agent;
}

function untilStopped(context: DriveRoundContext): Promise<DriveRoundResult> {
  return new Promise(resolve => {
    context.signal.addEventListener('abort', () => {
      resolve({ran: true, code: 1, timedOut: false, output: ''});
    });
  });
}

const realWait = (ms: number): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

describe('how a round ended', () => {
  const driven = (agent: DriveAgent, options: Partial<DriveOptions> = {}) =>
    driveRun(session.engine, root, {
      agents: [agent],
      loop: 'notes',
      goal: 'Write the notes.',
      sleep: () => Promise.resolve(),
      ...options,
    });

  it.each([
    ['worked', WORKED],
    ['error', ERROR],
    ['timed-out', TIMED_OUT],
    ['not-started', NOT_STARTED],
  ] as const)(
    'is "%s" for a round that finished that way',
    async (ending, result) => {
      // Arrange
      const seen: DriveRound[] = [];
      const agent = scripted([result]);

      // Act
      await driven(agent, {rounds: 1, onRound: round => seen.push(round)});

      // Assert
      expect(
        seen.map(round => [round.round, round.agent, round.ending])
      ).toEqual([[1, 'claude', ending]]);
    }
  );

  it('is told for each round that did not work when the driving ends, and not for one that worked', async () => {
    // Arrange
    const agent = scripted([ERROR, WORKED, TIMED_OUT]);

    // Act
    const result = await driven(agent, {rounds: 3, retries: 5});

    // Assert
    expect(result.failures).toEqual([
      {round: 1, agent: 'claude', ending: 'error'},
      {round: 3, agent: 'claude', ending: 'timed-out'},
    ]);
  });

  it('judges no gates after a round that did not work', async () => {
    // Arrange
    writeFixture(root, 'notes.txt', 'done\n');
    const agent = scripted([ERROR]);

    // Act
    const result = await driven(agent, {rounds: 2, retries: 1});

    // Assert
    expect(session.engine.gateCounts(result.run).attempts).toBe(0);
    expect(result.phase).toBe('write');
  });
});

describe('a retry', () => {
  const sleeps: number[] = [];
  const driven = (
    agents: readonly DriveAgent[],
    options: Partial<DriveOptions> = {}
  ) => {
    sleeps.length = 0;
    return driveRun(session.engine, root, {
      agents,
      loop: 'notes',
      goal: 'Write the notes.',
      sleep: ms => {
        sleeps.push(ms);
        return Promise.resolve();
      },
      ...options,
    });
  };

  it('starts the same agent again after an error, a timeout and a stall, up to the retries set', async () => {
    // Arrange
    const agent = scripted([ERROR, TIMED_OUT, ERROR]);

    // Act
    const result = await driven([agent], {rounds: 10, retries: 2});

    // Assert
    expect(agent.calls).toBe(3);
    expect(result).toMatchObject({rounds: 3, end: 'command'});
  });

  it('waits 10 seconds, then twice as long each time, and never more than 300', async () => {
    // Arrange
    const agent = scripted([ERROR]);

    // Act
    await driven([agent], {rounds: 20, retries: 10});

    // Assert
    expect(sleeps).toEqual([
      10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000, 300_000,
      300_000, 300_000,
    ]);
    expect(agent.calls).toBe(11);
  });

  it('says so before each wait, with the agent, the ending and the seconds', async () => {
    // Arrange
    const told: unknown[] = [];
    const agent = scripted([ERROR, TIMED_OUT, ERROR]);

    // Act
    await driven([agent], {
      rounds: 10,
      retries: 2,
      onRetry: retry => told.push(retry),
    });

    // Assert
    expect(told).toEqual([
      {agent: 'claude', ending: 'error', attempt: 1, seconds: 10},
      {agent: 'claude', ending: 'timed-out', attempt: 2, seconds: 20},
    ]);
  });

  it('counts an agent’s failures from zero again after a round that worked', async () => {
    // Arrange
    const agent = scripted([
      ERROR,
      () => {
        writeFixture(root, 'notes.txt', 'done\n');
        return Promise.resolve(WORKED);
      },
      ERROR,
      ERROR,
    ]);

    // Act
    const result = await driven([agent], {rounds: 10, retries: 1});

    // Assert
    expect(sleeps).toEqual([10_000, 10_000]);
    expect(agent.calls).toBe(4);
    expect(result).toMatchObject({phase: 'review', end: 'command'});
  });

  it('is not made for an agent that could not be started', async () => {
    // Arrange
    const agent = scripted([NOT_STARTED]);

    // Act
    const result = await driven([agent], {rounds: 10, retries: 3});

    // Assert
    expect(agent.calls).toBe(1);
    expect(sleeps).toEqual([]);
    expect(result).toMatchObject({
      rounds: 1,
      end: 'command',
      failures: [{round: 1, agent: 'claude', ending: 'not-started'}],
    });
  });

  it('is not made where no retries are set: the agent is put aside after its first failure', async () => {
    // Arrange
    const first = scripted([ERROR], 'claude');
    const second = scripted([ERROR], 'codex');

    // Act
    const result = await driven([first, second], {rounds: 10});

    // Assert
    expect([first.calls, second.calls]).toEqual([1, 1]);
    expect(sleeps).toEqual([]);
    expect(result.failed).toEqual(['claude', 'codex']);
    expect(result.failures.map(failure => failure.ending)).toEqual([
      'error',
      'error',
    ]);
  });

  it('counts against the limit on rounds like any other round', async () => {
    // Arrange
    const agent = scripted([ERROR]);

    // Act
    const result = await driven([agent], {rounds: 2, retries: 5});

    // Assert
    expect(agent.calls).toBe(2);
    expect(result).toMatchObject({rounds: 2, end: 'rounds'});
  });

  it('hands on to the next agent once the first has failed more times in a row than the retries', async () => {
    // Arrange
    const first = scripted([ERROR], 'claude');
    const second = scripted([ERROR], 'codex');

    // Act
    await driven([first, second], {rounds: 10, retries: 1});

    // Assert
    expect([first.calls, second.calls]).toEqual([2, 2]);
  });

  it.each([-1, 11, 1.5])(
    'is refused for %s retries, naming the range, with no round started',
    async retries => {
      // Arrange
      const agent = scripted([WORKED]);
      let caught: unknown;

      // Act
      try {
        await driven([agent], {retries});
      } catch (error) {
        caught = error;
      }

      // Assert
      expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
      expect(isLilCaddieError(caught) ? caught.hint : '').toContain('0 to 10');
      expect([agent.calls, runsStarted()]).toEqual([0, 0]);
    }
  );
});

describe('a round that has gone quiet', () => {
  const START = '2026-01-01T00:00:00.000Z';
  const driven = (agent: DriveAgent, options: Partial<DriveOptions> = {}) =>
    driveRun(session.engine, root, {
      agents: [agent],
      loop: 'notes',
      goal: 'Write the notes.',
      rounds: 1,
      watchEveryMs: 5,
      sleep: () => Promise.resolve(),
      ...options,
    });

  beforeEach(() => {
    vi.stubEnv(ENV.now, START);
  });

  it('is stopped once nothing has been recorded for the stall time, and ends as "stalled"', async () => {
    // Arrange
    const seen: DriveRound[] = [];
    const agent = scripted([
      context => {
        vi.stubEnv(ENV.now, '2026-01-01T00:01:01.000Z');
        return untilStopped(context);
      },
    ]);

    // Act
    const result = await driven(agent, {
      stallMinutes: 1,
      onRound: round => seen.push(round),
    });

    // Assert
    expect(seen.map(round => round.ending)).toEqual(['stalled']);
    expect(result.failures).toEqual([
      {round: 1, agent: 'claude', ending: 'stalled'},
    ]);
  });

  it('is not stopped at one second short of the stall time', async () => {
    // Arrange
    let stopped: boolean | undefined;
    const agent = scripted([
      async context => {
        vi.stubEnv(ENV.now, '2026-01-01T00:00:59.000Z');
        await realWait(60);
        stopped = context.signal.aborted;
        return WORKED;
      },
    ]);

    // Act
    await driven(agent, {stallMinutes: 1});

    // Assert
    expect(stopped).toBe(false);
  });

  it('is not stopped while something was recorded within the stall time', async () => {
    // Arrange
    let stopped: boolean | undefined;
    const agent = scripted([
      async context => {
        vi.stubEnv(ENV.now, '2026-01-01T00:00:50.000Z');
        session.engine.recordActivity({
          source: 'cli',
          name: 'status',
          ok: true,
          durationMs: 1,
        });
        vi.stubEnv(ENV.now, '2026-01-01T00:01:40.000Z');
        await realWait(60);
        stopped = context.signal.aborted;
        return WORKED;
      },
    ]);

    // Act
    await driven(agent, {stallMinutes: 1});

    // Assert
    expect(stopped).toBe(false);
  });

  it('is never stopped for quiet where no stall time is set', async () => {
    // Arrange
    let stopped: boolean | undefined;
    const agent = scripted([
      async context => {
        vi.stubEnv(ENV.now, '2026-01-02T00:00:00.000Z');
        await realWait(60);
        stopped = context.signal.aborted;
        return WORKED;
      },
    ]);

    // Act
    await driven(agent);

    // Assert
    expect(stopped).toBe(false);
  });

  it('is not stopped, and the driving goes on, when the record cannot be read', async () => {
    // Arrange
    let stopped: boolean | undefined;
    const agent = scripted([
      async context => {
        const unreadable = vi
          .spyOn(session.engine, 'activity')
          .mockImplementation(() => {
            throw new Error('The record cannot be read.');
          });
        vi.stubEnv(ENV.now, '2026-01-01T00:05:00.000Z');
        await realWait(60);
        stopped = context.signal.aborted;
        unreadable.mockRestore();
        return WORKED;
      },
    ]);

    // Act
    const result = await driven(agent, {stallMinutes: 1});

    // Assert
    expect(stopped).toBe(false);
    expect(result.failures).toEqual([]);
  });

  it('is no longer watched once it has returned', async () => {
    // Arrange
    let signal: AbortSignal | undefined;
    const agent = scripted([
      context => {
        signal = context.signal;
        return Promise.resolve(WORKED);
      },
    ]);
    await driven(agent, {stallMinutes: 1});

    // Act
    vi.stubEnv(ENV.now, '2026-01-01T01:00:00.000Z');
    await realWait(60);

    // Assert
    expect(signal?.aborted).toBe(false);
  });

  it('stops a real command, which does nothing after it is stopped', async () => {
    // Arrange
    const seen: DriveRound[] = [];
    const command = `${sleepFor(4)} && ${writeToFile('late.txt', 'late')}`;
    setTimeout(() => {
      vi.stubEnv(ENV.now, '2026-01-01T00:01:01.000Z');
    }, 300);

    // Act
    await driveRun(session.engine, root, {
      command,
      loop: 'notes',
      rounds: 1,
      stallMinutes: 1,
      watchEveryMs: 50,
      onRound: round => seen.push(round),
    });
    await realWait(5_000);

    // Assert
    expect(seen.map(round => round.ending)).toEqual(['stalled']);
    expect(fs.existsSync(path.join(root, 'late.txt'))).toBe(false);
  });

  it.each([0, 241, 2.5])(
    'is refused for a stall time of %s minutes, naming the range, with no round started',
    async stallMinutes => {
      // Arrange
      const agent = scripted([WORKED]);
      let caught: unknown;

      // Act
      try {
        await driven(agent, {stallMinutes});
      } catch (error) {
        caught = error;
      }

      // Assert
      expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
      expect(isLilCaddieError(caught) ? caught.hint : '').toContain('1 to 240');
      expect([agent.calls, runsStarted()]).toEqual([0, 0]);
    }
  );

  it('is refused where the stall time is not shorter than the time a round may take', async () => {
    // Arrange
    const agent = scripted([WORKED]);
    let caught: unknown;

    // Act
    try {
      await driven(agent, {stallMinutes: 1, timeoutMs: 60_000});
    } catch (error) {
      caught = error;
    }

    // Assert
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
    expect(isLilCaddieError(caught) ? caught.message : '').toContain('shorter');
    expect([agent.calls, runsStarted()]).toEqual([0, 0]);
  });

  it('is accepted where the stall time is one millisecond shorter than a round’s time', async () => {
    // Arrange
    const seen: DriveRound[] = [];
    const agent = scripted([WORKED]);

    // Act
    await driven(agent, {
      stallMinutes: 1,
      timeoutMs: 60_001,
      onRound: round => seen.push(round),
    });

    // Assert
    expect(seen.map(round => round.ending)).toEqual(['worked']);
  });
});

describe('a run driven on where an approval is asked', () => {
  const git = (...args: string[]): void => {
    execFileSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.invalid',
        ...args,
      ],
      {cwd: root, stdio: 'ignore'}
    );
  };

  beforeEach(() => {
    writeFixture(root, '.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [
        {id: 'ship', gates: [{type: 'approval'}]},
        {
          id: 'after',
          gates: [{type: 'command', run: fileContains('after.txt', 'done')}],
        },
      ],
    });
    fs.writeFileSync(path.join(root, '.gitignore'), '.lilcaddie/state/\n');
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-q', '-m', 'first');
    session.close();
    session = openProject(root, {actor: 'test'});
  });

  const writesAfter = (): Promise<Awaited<ReturnType<typeof driveRun>>> =>
    driveRun(session.engine, root, {
      command: writeToFile('after.txt', 'done'),
      rounds: 1,
    });

  it('is judged before an agent is started, so that what the round writes cannot make an approval already given stale', async () => {
    session.engine.startRun('ship', {goal: 'Ship it'});
    await session.engine.advance();
    vi.stubEnv(ENV.sandboxHuman, '1');
    session.engine.approveRun();
    vi.stubEnv(ENV.sandboxHuman, undefined);

    const result = await writesAfter();

    expect(result).toMatchObject({
      status: 'completed',
      end: 'completed',
      rounds: 1,
    });
  });

  it('spends no attempt looking ahead where no approval has been given: the agent is started as before', async () => {
    const run = session.engine.startRun('ship', {goal: 'Ship it'});

    const result = await writesAfter();

    expect(result).toMatchObject({rounds: 1, phase: 'ship'});
    expect(fs.existsSync(path.join(root, 'after.txt'))).toBe(true);
    expect(session.engine.getRun(run.id).attempt).toBeLessThanOrEqual(1);
  });

  it('runs no gate of the phase before the round where no approval has been given', async () => {
    writeFixture(root, '.lilcaddie/loops/gated.json', {
      name: 'gated',
      phases: [
        {
          id: 'ship',
          gates: [
            {type: 'command', run: writeToFile('judged.txt', 'yes')},
            {type: 'approval'},
          ],
        },
      ],
    });
    git('add', '-A');
    git('commit', '-q', '-m', 'a loop with a gate beside its approval');
    session.close();
    session = openProject(root, {actor: 'test'});
    session.engine.startRun('gated', {goal: 'Ship it'});

    await driveRun(session.engine, root, {command: exitWith(1), rounds: 1});

    expect(fs.existsSync(path.join(root, 'judged.txt'))).toBe(false);
  });

  it('starts no agent at all where the approval was the last thing the run waited on', async () => {
    writeFixture(root, '.lilcaddie/loops/last.json', {
      name: 'last',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    git('add', '-A');
    git('commit', '-q', '-m', 'a loop that ends on an approval');
    session.close();
    session = openProject(root, {actor: 'test'});
    session.engine.startRun('last', {goal: 'Ship it'});
    await session.engine.advance();
    vi.stubEnv(ENV.sandboxHuman, '1');
    session.engine.approveRun();
    vi.stubEnv(ENV.sandboxHuman, undefined);

    const result = await writesAfter();

    expect(result).toMatchObject({status: 'completed', rounds: 0});
    expect(fs.existsSync(path.join(root, 'after.txt'))).toBe(false);
  });

  it('says of a run that has ended that it has, where it is asked to drive it on again', async () => {
    const first = await drive(exitWith(0), {rounds: 1});
    session.engine.abort();

    await expect(drive(exitWith(0), {loop: undefined})).rejects.toThrow(
      new RegExp(
        `run ${first.run} \\(.+\\) is aborted, and a run that has ended is not driven on`
      )
    );
    await expect(drive(exitWith(0), {loop: undefined})).rejects.toMatchObject({
      hint: 'Nothing is left of it to drive. To start another run, name a loop and what it is for: --loop <name> --goal <text>.',
    });
  });
});

describe('a run that ends while a round is going', () => {
  it('is not driven again after a round that failed: the driving stops, and says the run is over', async () => {
    // Arrange
    const agent = scripted([
      () => {
        session.engine.abort(undefined, 'Ended by a person meanwhile.');
        return Promise.resolve(ERROR);
      },
      WORKED,
    ]);
    const seen: DriveRound[] = [];

    // Act
    const result = await driveRun(session.engine, root, {
      agents: [agent],
      loop: 'notes',
      goal: 'Write the notes.',
      rounds: 5,
      retries: 3,
      sleep: () => Promise.resolve(),
      onRound: round => seen.push(round),
    });

    // Assert
    expect(agent.calls).toBe(1);
    expect(result).toMatchObject({
      status: 'aborted',
      end: 'stopped',
      rounds: 1,
    });
    expect(seen.map(round => round.status)).toEqual(['aborted']);
  });
});
