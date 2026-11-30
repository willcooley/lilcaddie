import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@looprig/shared';
import {
  allowLongTests,
  clearLooprigEnv,
  exitWith,
  fileContains,
  printThenExit,
  stubHome,
  writeFixture,
  writeToFile,
  standInSandbox,
} from '@looprig/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-drive-'));
  clearLooprigEnv();
  home = stubHome();
  writeFixture(root, '.looprig/loops/notes.json', {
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

const looprig = (...argv: string[]) => runIn(root, argv);

const runsStarted = async (): Promise<number> =>
  (await looprig('ledger', 'query', '--kind', 'run.started')).out.match(
    /run\.started/g
  )?.length ?? 0;

describe('looprig drive', () => {
  beforeEach(() => {
    standInSandbox();
  });

  it('starts a run, has the command do its work, judges it and says how it ended', async () => {
    const result = await looprig(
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
    const result = await looprig(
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
    const result = await looprig(
      'drive',
      '--loop',
      'notes',
      '--',
      printThenExit('not logged in', 1)
    );

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toMatch(/what it left was not judged/);
    expect(result.out).toMatch(/It last printed:\nnot logged in/);
    expect(result.out).toMatch(/looprig sandbox run -- <harness>/);
  });

  it('says a named harness has not been tried in a real sandbox', async () => {
    const result = await looprig(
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
    const result = await looprig('drive', '--loop', 'notes', '--rounds', '1');

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.err).not.toMatch(/has not been tried/);
    expect(result.out).toMatch(/Round 1: Claude Code /);
  });

  it.each([
    [['drive', '--harness', 'emacs'], /not a harness looprig drives/],
    [['drive', '--then', 'emacs'], /not a harness looprig drives/],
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
    const result = await looprig(...argv, '--loop', 'notes');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(said);
    expect(await runsStarted()).toBe(0);
  });

  it('is refused outside the sandbox, and starts no run', async () => {
    vi.stubEnv(ENV.sandbox, '');

    const result = await looprig('drive', '--loop', 'notes', '--', exitWith(0));

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/driven only inside the sandbox/);
    expect(result.err).toMatch(/looprig run/);
    expect(await runsStarted()).toBe(0);
  });
});

describe('looprig run', () => {
  const absent = ['--docker', 'looprig-no-such-container-program'];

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

    const result = await looprig('run', '--loop', 'notes', ...absent);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /Refusing to start an unattended run from inside an agent process/
    );
  });

  it('is refused inside the sandbox', async () => {
    standInSandbox();

    const result = await looprig('run', '--loop', 'notes', ...absent);

    expect(result.code).toBe(EXIT_ERROR);
  });

  it.each([
    [['run', '--harness', 'emacs'], /not a harness looprig drives/],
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
    [
      ['run', '--waits', '1', '--wait-minutes', '60', '--loop', 'notes'],
      /the wait would end the run/,
    ],
    [
      ['run', '--wait-minutes', '10', '--loop', 'notes'],
      /nothing waits without/,
    ],
  ])('refuses %j before anything is copied or started', async (argv, said) => {
    const result = await looprig(...argv, ...absent);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(said);
    expect(result.err).not.toMatch(/working on a copy/);
  });

  it('takes accepted work from the queue, and gives it back when its driving does not end in a completed run', async () => {
    const added = await looprig(
      'work',
      'add',
      'Tidy the notes',
      '--loop',
      'notes'
    );
    expect(added.code).toBe(EXIT_OK);

    const result = await looprig('run', '--from-queue', ...absent);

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
    expect((await looprig('work', 'list')).out).toMatch(/ready · notes/);
  });

  it('says so when nothing in the queue is ready, and starts nothing', async () => {
    const result = await looprig('run', '--from-queue', ...absent);

    expect(result.out).toMatch(/Nothing in the queue is ready/);
    expect(result.code).toBe(EXIT_NOT_YET);
  });

  it('says what it will drive, then goes to copy the repository as `sandbox run` does', async () => {
    const result = await looprig('run', '--loop', 'notes', ...absent);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /driving a new run of "notes" with Claude Code, for 10 round\(s\) at most/
    );
    expect(
      (await looprig('run', '--loop', 'notes', '--then', 'gemini', ...absent))
        .err
    ).toMatch(/with Claude Code, then Gemini CLI, for 10/);
    expect(result.err).toMatch(/nothing to copy/);
  });
});
