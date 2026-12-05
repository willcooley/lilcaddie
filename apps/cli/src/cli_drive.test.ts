import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  fileContains,
  printThenExit,
  sleepFor,
  stubHome,
  writeFixture,
  writeToFile,
  standInSandbox,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {driveArgv} from './commands/drive.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-drive-'));
  clearLilCaddieEnv();
  home = stubHome();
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
  fs.rmSync(home, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

const runsStarted = async (): Promise<number> =>
  (await lilcaddie('ledger', 'query', '--kind', 'run.started')).out.match(
    /run\.started/g
  )?.length ?? 0;

describe('lilcaddie drive', () => {
  beforeEach(() => {
    standInSandbox();
  });

  it('starts a run, has the command do its work, judges it and says how it ended', async () => {
    const result = await lilcaddie(
      'drive',
      '--loop',
      'notes',
      '--goal',
      'Write the notes.',
      '--',
      writeToFile('notes.txt', 'done')
    );

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /Round 1: your command ended \(exit 0\)\. The run is completed\./
    );
    expect(result.out).toMatch(/Started and drove run r_\w+ for 1 round\(s\)/);
    expect(result.out).toMatch(/\(notes\) completed\./);
  });

  it('says the rounds were spent when the run is still active, and exits 2', async () => {
    const result = await lilcaddie(
      'drive',
      '--loop',
      'notes',
      '--rounds',
      '2',
      '--',
      exitWith(0)
    );

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toMatch(/Round 2: /);
    expect(result.out).toMatch(
      /still active, in phase "write": the rounds were spent/
    );
  });

  it('shows what the command printed when it ends with an error, and what to check', async () => {
    const result = await lilcaddie(
      'drive',
      '--loop',
      'notes',
      '--',
      printThenExit('not logged in', 1)
    );

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toMatch(/what it left was not judged/);
    expect(result.out).toMatch(/It last printed:\nnot logged in/);
    expect(result.out).toMatch(/lilcaddie sandbox run -- <harness>/);
  });

  it('says a named harness has not been tried in a real sandbox', async () => {
    const result = await lilcaddie(
      'drive',
      '--harness',
      'codex',
      '--loop',
      'notes',
      '--rounds',
      '1'
    );

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.err).toMatch(
      /Codex CLI is started here follows its documentation and has not been tried/
    );
    expect(result.out).toMatch(/Round 1: Codex CLI /);
  });

  it('says no such thing of Claude Code, which has been driven in one', async () => {
    const result = await lilcaddie('drive', '--loop', 'notes', '--rounds', '1');

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.err).not.toMatch(/has not been tried/);
    expect(result.out).toMatch(/Round 1: Claude Code /);
  });

  it.each([
    [['drive', '--harness', 'emacs'], /not a harness lilcaddie drives/],
    [['drive', '--then', 'emacs'], /not a harness lilcaddie drives/],
    [['drive', '--then', 'claude'], /Claude Code is named twice/],
    [['drive', '--then', 'codex', '--then', 'codex'], /named twice/],
    [['drive', '--then', 'codex', '--', 'sh'], /Leave one of them out/],
    [['drive', '--harness', 'claude', '--', 'sh'], /Give one of the two/],
    [['drive', '--goal', 'x', '--', 'sh'], /no run is started without --loop/],
    [['drive', '--rounds', 'many', '--', 'sh'], /--rounds/],
    [['drive', '--rounds', '51', '--', 'sh'], /not a number of rounds/],
    [
      ['drive', '--round-timeout-ms', '3600001', '--', 'sh'],
      /not a time one round may take/,
    ],
  ])('refuses %j before a run is started', async (argv, said) => {
    const result = await lilcaddie(...argv, '--loop', 'notes');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(said);
    expect(await runsStarted()).toBe(0);
  });

  it('is refused outside the sandbox, and starts no run', async () => {
    vi.stubEnv(ENV.sandbox, '');

    const result = await lilcaddie(
      'drive',
      '--loop',
      'notes',
      '--',
      exitWith(0)
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/driven only inside the sandbox/);
    expect(result.err).toMatch(/lilcaddie run/);
    expect(await runsStarted()).toBe(0);
  });
});

describe('lilcaddie run', () => {
  const absent = ['--docker', 'lilcaddie-no-such-container-program'];

  it('is a person’s to start: refused where nobody is at a terminal', async () => {
    const result = await runIn(
      root,
      ['run', '--loop', 'notes', ...absent],
      undefined,
      undefined,
      undefined,
      true
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/terminal/);
  });

  it('is refused inside an agent’s process, whatever the terminal', async () => {
    vi.stubEnv('CLAUDECODE', '1');

    const result = await lilcaddie('run', '--loop', 'notes', ...absent);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /Refusing to start an unattended run from inside an agent process/
    );
  });

  it('is refused inside the sandbox', async () => {
    standInSandbox();

    const result = await lilcaddie('run', '--loop', 'notes', ...absent);

    expect(result.code).toBe(EXIT_ERROR);
  });

  it.each([
    [['run', '--harness', 'emacs'], /not a harness lilcaddie drives/],
    [['run', '--then', 'claude', '--loop', 'notes'], /named twice/],
    [['run', '--rounds', '0'], /--rounds/],
    [['run', '--goal', 'x'], /no run is started without --loop/],
    [['run', '--branch', 'a b', '--loop', 'notes'], /will give a branch/],
    [
      ['run', '--allow-host', 'example.com', '--loop', 'notes'],
      /goes with --network allow/,
    ],
    [['run', '--in-place', '--loop', 'notes'], /in-place/],
    [['run', '--pieces', '2'], /goes with --from-queue/],
    [
      ['run', '--from-queue', '--loop', 'notes', '--goal', 'x'],
      /each piece has its own goal/,
    ],
    [['run', '--from-queue', '--branch', 'mine'], /a branch of its own/],
    [['run', '--from-queue', '--pieces', '13'], /not a number of pieces/],
    [['run', '--at-once', '2', '--loop', 'notes'], /--at-once says how many/],
    [
      ['run', '--from-queue', '--at-once', '5'],
      /not a number of pieces to drive at once/,
    ],
    [['run', '--own-record'], /an empty record has no active run to drive/],
    [
      ['run', '--waits', '1', '--wait-minutes', '60', '--loop', 'notes'],
      /the wait would end the run/,
    ],
    [
      ['run', '--wait-minutes', '10', '--loop', 'notes'],
      /nothing waits without/,
    ],
  ])('refuses %j before anything is copied or started', async (argv, said) => {
    const result = await lilcaddie(...argv, ...absent);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(said);
    expect(result.err).not.toMatch(/working on a copy/);
  });

  it('takes accepted work from the queue, and gives it back when its driving does not end in a completed run', async () => {
    const added = await lilcaddie(
      'work',
      'add',
      'Tidy the notes',
      '--loop',
      'notes'
    );
    expect(added.code).toBe(EXIT_OK);

    const result = await lilcaddie('run', '--from-queue', ...absent);

    expect(result.err).toMatch(
      /driving up to 3 piece\(s\) of accepted work from the queue with Claude Code/
    );
    expect(result.err).toMatch(
      /took w_[a-z0-9]+ from the queue \(notes\): Tidy/
    );
    expect(result.out).toMatch(/it is back in the queue/);
    expect(result.out).toMatch(
      /Drove 1 piece\(s\) from the queue: 0 completed/
    );
    expect(result.code).toBe(EXIT_NOT_YET);
    expect((await lilcaddie('work', 'list')).out).toMatch(/ready · notes/);
  });

  it('says so when nothing in the queue is ready, and starts nothing', async () => {
    const result = await lilcaddie('run', '--from-queue', ...absent);

    expect(result.out).toMatch(/Nothing in the queue is ready/);
    expect(result.code).toBe(EXIT_NOT_YET);
  });

  it('says what it will drive, then goes to copy the repository as `sandbox run` does', async () => {
    const result = await lilcaddie('run', '--loop', 'notes', ...absent);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /driving a new run of "notes" with Claude Code, for 10 round\(s\) at most/
    );
    expect(
      (await lilcaddie('run', '--loop', 'notes', '--then', 'gemini', ...absent))
        .err
    ).toMatch(/with Claude Code, then Gemini CLI, for 10/);
    expect(result.err).toMatch(/nothing to copy/);
  });
});

describe('lilcaddie drive, recovering', () => {
  beforeEach(() => {
    standInSandbox();
  });

  it('tries a failed round again after a wait, says so, and names each round that did not work', async () => {
    // Arrange: the project of beforeEach. The wait is 10 real seconds.

    // Act
    const result = await lilcaddie(
      'drive',
      '--loop',
      'notes',
      '--retries',
      '1',
      '--',
      exitWith(3)
    );

    // Assert
    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toContain(
      'Round 1 ended as error. Waiting 10 second(s), then starting it again (retry 1 of 1).'
    );
    expect(result.out).toMatch(/Round 2: /);
    expect(result.out).toContain(
      'Rounds that did not work: round 1 (error), round 2 (error).'
    );
  });

  it.each([
    [['--retries', '11'], '0 to 10'],
    [['--stall-minutes', '241'], '1 to 240'],
    [['--stall-minutes', '1', '--round-timeout-ms', '60000'], 'shorter'],
  ] as const)(
    'refuses %j, saying why, and starts no run',
    async (options, why) => {
      // Arrange: the project of beforeEach.

      // Act
      const result = await lilcaddie(
        'drive',
        '--loop',
        'notes',
        ...options,
        '--',
        exitWith(0)
      );

      // Assert
      expect(result.code).toBe(EXIT_ERROR);
      expect(result.err).toContain(why);
      expect(await runsStarted()).toBe(0);
    }
  );

  it('stops a round that has recorded nothing for the stall time, and says so', async () => {
    // Arrange: the clock is moved past the stall time while the command sleeps; the watch looks every 15 real seconds.
    vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
    setTimeout(() => {
      vi.stubEnv(ENV.now, '2026-01-01T00:01:01.000Z');
    }, 1_000);

    // Act
    const result = await lilcaddie(
      'drive',
      '--loop',
      'notes',
      '--stall-minutes',
      '1',
      '--',
      sleepFor(45)
    );

    // Assert
    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toContain(
      'was stopped: nothing was recorded for 1 minute(s).'
    );
    expect(result.out).toContain(
      'Rounds that did not work: round 1 (stalled).'
    );
  });

  it('passes retries and a stall time on to the driving inside the sandbox, and neither where none is set', () => {
    // Arrange
    const settings = {
      harnesses: [],
      via: 'cli',
      command: 'agent',
      loop: undefined,
      goal: undefined,
      rounds: 3,
      timeoutMs: undefined,
      waits: 0,
      waitMinutes: 30,
    } as const;

    // Act
    const set = driveArgv({...settings, retries: 2, stallMinutes: 5});
    const unset = driveArgv({...settings, retries: 0, stallMinutes: undefined});

    // Assert
    expect(set).toEqual([
      'lilcaddie',
      'drive',
      '--rounds',
      '3',
      '--retries',
      '2',
      '--stall-minutes',
      '5',
      '--',
      'agent',
    ]);
    expect(unset).toEqual([
      'lilcaddie',
      'drive',
      '--rounds',
      '3',
      '--',
      'agent',
    ]);
  });
});
