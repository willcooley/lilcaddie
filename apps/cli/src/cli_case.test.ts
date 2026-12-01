import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  fileContains,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

const HAS_NOTES = fileContains('notes.txt', 'done');

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-case-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write', gates: [{type: 'command', run: HAS_NOTES}]}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

async function frozenRun(): Promise<string> {
  const started = await lilcaddie(
    'start',
    'notes',
    '--goal',
    'Write the notes.'
  );
  const run = /r_[a-z0-9]+/.exec(started.out)?.[0] ?? '';
  expect((await lilcaddie('advance')).code).toBe(EXIT_NOT_YET);
  writeFixture(root, 'notes.txt', 'done\n');
  expect((await lilcaddie('advance')).code).toBe(EXIT_OK);
  expect((await lilcaddie('case', 'freeze', run)).code).toBe(EXIT_OK);
  fs.rmSync(path.join(root, 'notes.txt'));
  return run;
}

const runsStarted = async (): Promise<number> =>
  (await lilcaddie('ledger', 'query', '--kind', 'run.started')).out
    .split('\n')
    .filter(line => line.includes('run.started')).length;

describe('case replay', () => {
  it('does the work again with the command and sets the gates side by side', async () => {
    const run = await frozenRun();

    const replay = await lilcaddie(
      'case',
      'replay',
      run,
      '--any-tree',
      '--',
      writeToFile('notes.txt', 'done')
    );

    expect(replay.code).toBe(EXIT_OK);
    expect(replay.out).toContain(
      `Replayed run ${run} (notes) in 1 round(s) of the command. The replay completed.`
    );
    expect(replay.out).toContain(
      'Gate evaluations: 2 the first time, 1 this time.'
    );
    expect(replay.out).toContain(
      `write / command:${HAS_NOTES}: failed 1 the first time, failed 0 this time`
    );
    expect(replay.out).toContain('The loop is defined as it was');
    expect(replay.out).toContain('One replay is one sample');
    expect(await runsStarted()).toBe(1);
  });

  it('exits 2 and says how far it got when the command does not do the work', async () => {
    const run = await frozenRun();

    const replay = await lilcaddie(
      'case',
      'replay',
      `.lilcaddie/cases/${run}.json`,
      '--any-tree',
      '--rounds',
      '2',
      '--json',
      '--',
      exitWith(0)
    );

    expect(replay.code).toBe(EXIT_NOT_YET);
    expect(JSON.parse(replay.out)).toMatchObject({
      schema: 'lilcaddie.replay/1',
      case: run,
      status: 'active',
      completed: false,
      rounds: 2,
      attempts: {before: 2, now: 2},
    });
  });

  it('refuses a tree that is not where the case began, and says how to make one', async () => {
    const run = await frozenRun();

    const replay = await lilcaddie('case', 'replay', run, '--', exitWith(0));

    expect(replay.code).toBe(EXIT_ERROR);
    expect(replay.err).toContain('The case records no commit');
    expect(replay.err).toContain('--any-tree');
  });

  it('refuses an agent, a missing command and a file that is not a case', async () => {
    const run = await frozenRun();
    const missing = await lilcaddie('case', 'replay', run, '--any-tree');
    expect(missing.code).toBe(EXIT_ERROR);
    expect(missing.err).toContain('Missing the command that does the work');

    writeFixture(root, 'junk.json', {format: 'something else'});
    const junk = await lilcaddie('case', 'replay', 'junk.json', '--', 'x');
    expect(junk.code).toBe(EXIT_ERROR);
    expect(junk.err).toContain('That file is not a case');

    vi.stubEnv('CLAUDECODE', '1');
    const agent = await lilcaddie(
      'case',
      'replay',
      run,
      '--any-tree',
      '--',
      exitWith(0)
    );
    expect(agent.code).toBe(EXIT_ERROR);
    expect(agent.err).toContain(
      'Refusing to replay a case from inside an agent process'
    );
  });
});
