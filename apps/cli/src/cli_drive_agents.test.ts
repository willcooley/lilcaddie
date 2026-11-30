import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLooprigEnv,
  fileContains,
  stubHome,
  writeFixture,
  standInSandbox,
} from '@looprig/testing';

import {EXIT_ERROR, EXIT_NOT_YET} from './cli.js';
import {driveArgv, driveSettings, drivenBy} from './commands/drive.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-drive-agents-'));
  clearLooprigEnv();
  home = stubHome();
  standInSandbox();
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

const settingsOf = (
  values: Record<string, string | string[]>,
  positionals: string[] = []
) => driveSettings({values, positionals});

describe('looprig drive with more than one harness', () => {
  it('reads harnesses in the order given, each under its name, and passes them on', () => {
    const settings = settingsOf({
      harness: ['claude', 'codex:reviewer'],
      via: 'acp',
      loop: 'notes',
    });

    expect(settings.harnesses).toEqual([
      {id: 'claude', name: 'claude'},
      {id: 'codex', name: 'codex:reviewer'},
    ]);
    expect(settings.via).toBe('acp');
    expect(drivenBy(settings)).toBe(
      'Claude Code, then Codex CLI as codex:reviewer (over the Agent Client Protocol)'
    );
    expect(driveArgv(settings)).toEqual([
      'looprig',
      'drive',
      '--harness',
      'claude',
      '--harness',
      'codex:reviewer',
      '--via',
      'acp',
      '--loop',
      'notes',
      '--rounds',
      '10',
    ]);
  });

  it('drives Claude Code by its command line when nothing is said', () => {
    const settings = settingsOf({});

    expect(settings.harnesses).toEqual([{id: 'claude', name: 'claude'}]);
    expect(settings.via).toBe('cli');
    expect(driveArgv(settings)).not.toContain('--via');
  });

  it.each([
    [['drive', '--harness', 'codex:Reviewer'], /not a harness looprig drives/],
    [['drive', '--harness', 'emacs:reviewer'], /not a harness looprig drives/],
    [
      ['drive', '--harness', 'codex', '--harness', 'codex'],
      /given twice.*codex:builder, codex:reviewer/,
    ],
    [['drive', '--via', 'telepathy'], /one of cli, acp/],
    [['drive', '--via', 'acp', '--', 'sh'], /Give one of the two/],
  ])('refuses %j before a run is started', async (argv, said) => {
    const result = await looprig(...argv, '--loop', 'notes');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(said);
    expect(
      (await looprig('ledger', 'query', '--kind', 'run.started')).out
    ).not.toMatch(/run\.started/);
  });

  it('hands the run from a harness whose round fails to the next, and ends when none is left', async () => {
    const result = await looprig(
      'drive',
      '--harness',
      'codex',
      '--harness',
      'gemini:reviewer',
      '--loop',
      'notes'
    );

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toMatch(/Round 1: Codex CLI ended/);
    expect(result.out).toMatch(/Round 2: Gemini CLI as gemini:reviewer ended/);
    expect(result.out).not.toMatch(/Round 3/);
    expect(result.out).toMatch(/what it left was not judged/);
    expect(result.err).toMatch(
      /Codex CLI and Gemini CLI are started here follows their documentation/
    );
  });

  it('drives over the Agent Client Protocol, and says what happened when the agent’s program is not here', async () => {
    const result = await looprig(
      'drive',
      '--harness',
      'codex',
      '--via',
      'acp',
      '--loop',
      'notes',
      '--round-timeout-ms',
      '20000'
    );

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.err).toMatch(
      /Codex CLI is started here, over the Agent Client Protocol, follows its documentation/
    );
    expect(result.out).toMatch(/Round 1: Codex CLI ended \(exit 1\)/);
    expect(result.out).toMatch(/what it left was not judged/);
    expect(result.out).toMatch(/codex-acp could not be started/);
  });
});
