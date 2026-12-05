import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {newId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {type SandboxRequest} from './command.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-kept-'));
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, '.lilcaddie/loops/quick.json', {
    name: 'quick',
    phases: [{id: 'do'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

function sandbox(): {
  readonly asked: SandboxRequest[];
  readonly start: (request: SandboxRequest) => Promise<number>;
} {
  const asked: SandboxRequest[] = [];
  return {
    asked,
    start: request => {
      asked.push(request);
      return Promise.resolve(EXIT_OK);
    },
  };
}

const lilcaddie = (
  argv: readonly string[],
  there?: ReturnType<typeof sandbox>
) => runIn(root, argv, undefined, undefined, there?.start);

describe('--kept <run id>', () => {
  it('sends a person’s answer to the run’s own record, without the option, with the key, as one that may change where the run stands', async () => {
    const run = newId('run');
    const there = sandbox();

    const result = await lilcaddie(
      ['approve', '--kept', run, '--note', 'looks right'],
      there
    );

    expect(result.code).toBe(EXIT_OK);
    expect(there.asked).toEqual([
      {
        root: fs.realpathSync(root),
        image: undefined,
        argv: ['approve', '--note', 'looks right'],
        human: true,
        keys: true,
        kept: {run, settles: true},
      },
    ]);
  });

  it('takes the run id joined to the option, and keeps a decision’s id and its choice', async () => {
    const run = newId('run');
    const decision = newId('decision');
    const there = sandbox();

    await lilcaddie(
      ['approve', decision, `--kept=${run}`, '--option', '2'],
      there
    );

    expect(there.asked[0]).toMatchObject({
      argv: ['approve', decision, '--option', '2'],
      kept: {run, settles: true},
    });
  });

  it('reads a kept run without the key, as something that changes nothing', async () => {
    const run = newId('run');
    const there = sandbox();

    await lilcaddie(['status', '--kept', run], there);
    await lilcaddie(['brief', '--kept', run], there);

    expect(
      there.asked.map(({argv, keys, kept}) => ({argv, keys, kept}))
    ).toEqual([
      {argv: ['status'], keys: false, kept: {run, settles: false}},
      {argv: ['brief'], keys: false, kept: {run, settles: false}},
    ]);
  });

  it.each([['reject'], ['resume'], ['abort'], ['repin']])(
    'is taken by %s, which may change where the run stands',
    async command => {
      const run = newId('run');
      const there = sandbox();

      const result = await lilcaddie([command, '--kept', run], there);

      expect(result.code).toBe(EXIT_OK);
      expect(there.asked[0]).toMatchObject({
        argv: [command],
        kept: {run, settles: true},
      });
    }
  );

  it('opens nothing on this machine: the repository’s own record gets no run and no event', async () => {
    const there = sandbox();

    await lilcaddie(['abort', '--kept', newId('run')], there);

    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
  });

  it('refuses what is not a run id, and starts nothing', async () => {
    const there = sandbox();

    const result = await lilcaddie(
      ['approve', '--kept', 'the-last-one'],
      there
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/"the-last-one" is not a run id/);
    expect(result.err).toMatch(/lilcaddie sandbox kept/);
    expect(there.asked).toEqual([]);
  });

  it('refuses an agent’s answer before anything is started, and still lets it read', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const run = newId('run');
    const there = sandbox();

    const approved = await lilcaddie(['approve', '--kept', run], there);
    const aborted = await lilcaddie(['abort', '--kept', run], there);
    const read = await lilcaddie(['status', '--kept', run], there);

    expect(approved.code).toBe(EXIT_ERROR);
    expect(approved.err).toMatch(/answers a run, and that is for a person/);
    expect(aborted.code).toBe(EXIT_ERROR);
    expect(read.code).toBe(EXIT_OK);
    expect(there.asked).toEqual([
      expect.objectContaining({
        argv: ['status'],
        human: false,
        keys: false,
        kept: {run, settles: false},
      }),
    ]);
  });

  it('is refused inside the sandbox, where there is no container to start', async () => {
    standInSandbox();
    const there = sandbox();

    const result = await lilcaddie(['status', '--kept', newId('run')], there);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/reached from the person’s machine/);
    expect(there.asked).toEqual([]);
  });

  it('is not an option of a command that answers no run', async () => {
    const there = sandbox();

    const result = await lilcaddie(['advance', '--kept', newId('run')], there);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/kept/);
    expect(there.asked).toEqual([]);
  });
});

describe('lilcaddie run --kept', () => {
  it.each([
    [['--loop', 'quick', '--goal', 'Do it']],
    [['--from-queue']],
    [['--own-record']],
    [['--branch', 'sandbox/mine']],
    [['--committed-only']],
  ])(
    'refuses %j: the run has its loop, record and branch already',
    async more => {
      const result = await lilcaddie(['run', '--kept', newId('run'), ...more]);

      expect(result.code).toBe(EXIT_ERROR);
      expect(result.err).toMatch(/--kept drives on a run that already has/);
    }
  );

  it('refuses what is not a run id', async () => {
    const result = await lilcaddie(['run', '--kept', 'latest']);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/"latest" is not a run id/);
  });
});

describe('lilcaddie sandbox kept', () => {
  it('says so, and asks Docker nothing, where no run of this repository is kept', async () => {
    const result = await lilcaddie([
      'sandbox',
      'kept',
      '--docker',
      'no-such-docker',
    ]);

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/No run of this repository waits/);
  });

  it('answers an empty list as JSON', async () => {
    const result = await lilcaddie(['sandbox', 'kept', '--json']);

    expect(JSON.parse(result.out)).toMatchObject({kept: []});
  });
});
