import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, newId} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {sandboxRunStateVolume, sandboxStateVolume} from './sandbox.js';
import {
  parseDockerUsage,
  sandboxClearPlan,
  sandboxUsage,
} from './sandbox_disk.js';
import {
  forgetKeptRun,
  forgetKeptVolume,
  isKeptStatus,
  keptRun,
  keptRuns,
  keptVolumes,
  lockKeptRun,
  noteKeptRun,
  sandboxKeptDirectory,
  type KeptRun,
} from './sandbox_kept.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-kept-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.home, path.join(root, 'home'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const TAG = '2026-12-05t13-11-38-718z';

function aKeptRun(
  more: Partial<Omit<KeptRun, 'volume'>> = {}
): Omit<KeptRun, 'volume'> {
  return {
    run: newId('run'),
    loop: 'quick',
    status: 'escalated',
    reason: 'This phase needs human approval.',
    tag: TAG,
    branch: 'sandbox/one',
    work: null,
    at: '2026-12-05T13:12:00.000Z',
    ...more,
  };
}

function thrown(work: () => unknown): unknown {
  try {
    work();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('a run noted as kept', () => {
  it('is read back as it was noted, with its volume named from the repository and the tag', () => {
    const noted = aKeptRun({work: newId('work')});

    const file = noteKeptRun(root, noted);

    expect(path.dirname(file)).toBe(sandboxKeptDirectory());
    expect(keptRun(root, noted.run)).toEqual({
      ...noted,
      volume: sandboxRunStateVolume(root, TAG),
    });
    expect(keptRuns(root)).toHaveLength(1);
  });

  it('is listed oldest first, and only for its own repository', () => {
    const later = aKeptRun({at: '2026-12-05T15:00:00.000Z'});
    const earlier = aKeptRun({at: '2026-12-05T14:00:00.000Z'});
    noteKeptRun(root, later);
    noteKeptRun(root, earlier);
    noteKeptRun(path.join(root, 'other'), aKeptRun());

    expect(keptRuns(root).map(kept => kept.run)).toEqual([
      earlier.run,
      later.run,
    ]);
  });

  it('is noted again over the first note, with where it stands now', () => {
    const noted = aKeptRun();
    noteKeptRun(root, noted);

    noteKeptRun(root, {...noted, status: 'active', reason: null});

    expect(keptRuns(root)).toHaveLength(1);
    expect(keptRun(root, noted.run)).toMatchObject({
      status: 'active',
      reason: null,
    });
  });

  it('is forgotten, and asking for it then says where kept runs are listed', () => {
    const noted = aKeptRun();
    noteKeptRun(root, noted);

    forgetKeptRun(root, noted.run);

    expect(keptRuns(root)).toEqual([]);
    const refused = thrown(() => keptRun(root, noted.run));
    expect(isLilCaddieError(refused) ? refused.code : null).toBe('E_NOT_FOUND');
    expect(isLilCaddieError(refused) ? refused.hint : '').toContain(
      'lilcaddie sandbox kept'
    );
  });

  it('is forgotten by the name of its record, and another run’s note is left', () => {
    const gone = aKeptRun();
    const stays = aKeptRun({tag: '2026-12-05t13-11-39-000z'});
    noteKeptRun(root, gone);
    noteKeptRun(root, stays);

    forgetKeptVolume(sandboxRunStateVolume(root, TAG));

    expect(keptRuns(root).map(kept => kept.run)).toEqual([stays.run]);
    expect([...keptVolumes().values()]).toEqual([stays.run]);
  });

  it('is refused with a tag or a branch that could not have been lilcaddie’s', () => {
    expect(() => noteKeptRun(root, aKeptRun({tag: '../up'}))).toThrow(
      /cannot name a run’s own record/
    );
    expect(() =>
      noteKeptRun(root, aKeptRun({branch: '--upload-pack=x'}))
    ).toThrow(/not a name lilcaddie will give a branch/);
    expect(keptRuns(root)).toEqual([]);
  });
});

describe('a note that is not what lilcaddie wrote', () => {
  function forged(change: (note: Record<string, unknown>) => void): string {
    const noted = aKeptRun();
    const file = noteKeptRun(root, noted);
    const note: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof note !== 'object' || note === null) throw new Error('no note');
    const changed: Record<string, unknown> = {...note};
    change(changed);
    fs.writeFileSync(file, JSON.stringify(changed));
    return file;
  }

  it.each([
    ['names another run than its file does', {run: newId('run')}],
    ['names a run that is not a run id', {run: '$(rm -rf /)'}],
    ['names a branch git would take as an option', {branch: '--force'}],
    ['names a tag that leaves the volume’s name', {tag: 'a/../b'}],
    ['names work that is not a work id', {work: 'everything'}],
    ['carries a field lilcaddie does not write', {volume: 'lilcaddie-home'}],
    ['is of another format', {format: 'lilcaddie.kept/9'}],
  ])('is passed over when it %s', (_what, fields) => {
    forged(note => Object.assign(note, fields));

    expect(keptRuns(root)).toEqual([]);
    expect(keptVolumes().size).toBe(0);
  });

  it('is passed over when it is not JSON, or is larger than a note is', () => {
    fs.writeFileSync(
      forged(() => undefined),
      'not json'
    );
    expect(keptRuns(root)).toEqual([]);

    fs.writeFileSync(
      forged(() => undefined),
      JSON.stringify({pad: 'x'.repeat(20_000)})
    );
    expect(keptRuns(root)).toEqual([]);
  });
});

describe('isKeptStatus', () => {
  it('is true of a run that has not ended, and of no other', () => {
    expect(['active', 'escalated', 'paused'].map(isKeptStatus)).toEqual([
      true,
      true,
      true,
    ]);
    expect(['completed', 'failed', 'aborted', ''].map(isKeptStatus)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('the record a run waits on, when the sandbox is cleared', () => {
  const plan = (kept: boolean) => {
    const waiting = sandboxRunStateVolume(root, TAG);
    const ended = sandboxRunStateVolume(root, '2026-12-05t13-11-39-000z');
    const docker = parseDockerUsage(
      JSON.stringify({
        Volumes: [
          {Name: waiting, Size: '262.1kB', Links: '0'},
          {Name: ended, Size: '262.1kB', Links: '0'},
          {Name: sandboxStateVolume(root), Size: '589.8kB', Links: '0'},
        ],
      })
    );
    const noted = aKeptRun();
    noteKeptRun(root, noted);
    const items = sandboxUsage({
      docker,
      networks: [],
      copies: [],
      logs: {bytes: 0, complete: true},
      root,
    });
    return {
      waiting,
      ended,
      run: noted.run,
      plan: sandboxClearPlan(items, docker, {
        olderThanHours: 24,
        copies: false,
        buildCache: false,
        stateOf: null,
        now: '2026-12-07T10:00:00.000Z',
        waiting: keptVolumes(),
        kept,
      }),
    };
  };

  it('is kept however old it is, naming the run and how to read it, while another run’s old record goes', () => {
    const cleared = plan(false);

    expect(cleared.plan.steps.map(step => step.action)).toEqual([
      {docker: ['volume', 'rm', cleared.ended]},
    ]);
    expect(cleared.plan.kept.join('\n')).toContain(
      `${cleared.waiting}: run ${cleared.run} waits there for a person (lilcaddie status --kept ${cleared.run}`
    );
  });

  it('is removed with the rest once the person says so', () => {
    const cleared = plan(true);

    expect(cleared.plan.steps.map(step => step.action)).toEqual([
      {docker: ['volume', 'rm', cleared.waiting]},
      {docker: ['volume', 'rm', cleared.ended]},
    ]);
  });
});

describe('taking a kept run for one command at a time', () => {
  it('refuses a second taker while the first holds it, and lets one in once it is given back', () => {
    const kept = aKeptRun();
    noteKeptRun(root, kept);

    const release = lockKeptRun(root, kept.run);
    const second = thrown(() => lockKeptRun(root, kept.run));
    release();
    const again = lockKeptRun(root, kept.run);
    again();

    expect(isLilCaddieError(second, 'E_LEASED')).toBe(true);
    expect(String(second)).toContain(`process ${process.pid}`);
    expect(keptRuns(root).map(one => one.run)).toEqual([kept.run]);
  });

  it('takes over a lock left by a process that has ended', () => {
    const kept = aKeptRun();
    const file = noteKeptRun(root, kept);
    fs.writeFileSync(`${file}.lock`, '999999999\n');

    const release = lockKeptRun(root, kept.run);
    const held = fs.readFileSync(`${file}.lock`, 'utf8').trim();
    release();

    expect(held).toBe(String(process.pid));
    expect(fs.existsSync(`${file}.lock`)).toBe(false);
  });

  it('takes over a lock that names no process', () => {
    const kept = aKeptRun();
    const file = noteKeptRun(root, kept);
    fs.writeFileSync(`${file}.lock`, 'not a pid');

    const release = lockKeptRun(root, kept.run);
    release();

    expect(fs.existsSync(`${file}.lock`)).toBe(false);
  });
});

describe('writing a note of a kept run', () => {
  it('replaces the note whole, leaving no other file beside it', () => {
    const kept = aKeptRun();
    noteKeptRun(root, kept);
    const file = noteKeptRun(root, {...kept, status: 'active', reason: null});

    expect(fs.readdirSync(sandboxKeptDirectory())).toEqual([
      path.basename(file),
    ]);
    expect(keptRun(root, kept.run)).toMatchObject({status: 'active'});
  });
});
