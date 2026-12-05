import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, newId} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {
  SANDBOX_ENV_ALLOWED,
  keepSandboxBundle,
  sandboxBundleArgs,
  sandboxBundleDirectory,
  sandboxHasNoRun,
  sandboxRunArgs,
  sandboxRunOf,
  sandboxRunStateVolume,
  sandboxStateVolume,
  sandboxWaitingArgs,
} from './sandbox.js';
import {
  parseDockerUsage,
  sandboxClearPlan,
  sandboxUsage,
  type SandboxUsageInput,
} from './sandbox_disk.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-run-record-'));
  clearLilCaddieEnv();
  for (const name of SANDBOX_ENV_ALLOWED) vi.stubEnv(name, undefined);
  vi.stubEnv(ENV.home, path.join(root, 'home'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const TAG = '2026-12-05t13-11-38-718z';

function mounts(args: readonly string[]): string[] {
  return args.filter((_, index) => args[index - 1] === '--mount');
}

function measured(
  volumes: ReadonlyArray<Record<string, string>>
): SandboxUsageInput {
  return {
    docker: parseDockerUsage(JSON.stringify({Volumes: volumes})),
    networks: [],
    copies: [],
    logs: {bytes: 0, complete: true},
    root,
  };
}

describe('a record of a run’s own', () => {
  it('is a volume named for the repository and then for the run', () => {
    const volume = sandboxRunStateVolume(root, TAG);

    expect(volume).toBe(`${sandboxStateVolume(root)}-${TAG}`);
    expect(sandboxRunStateVolume(root, `w_abc123-${TAG}`)).not.toBe(volume);
  });

  it('refuses a tag that Docker would not take as part of a volume’s name', () => {
    for (const tag of ['', 'With-Capitals', '../up', 'a b', '-leading']) {
      expect(() => sandboxRunStateVolume(root, tag), tag).toThrow(
        /cannot name a run’s own record/
      );
    }
  });

  it('is what the run’s container mounts, in place of the repository’s record', () => {
    const copy = path.join(root, 'copy');

    const args = sandboxRunArgs({
      root: copy,
      command: ['true'],
      state: 'volume',
      recordOf: root,
      ownRecord: TAG,
    });

    expect(mounts(args)).toContain(
      `type=volume,source=${sandboxRunStateVolume(root, TAG)},target=/lilcaddie-state`
    );
    expect(args.join(' ')).not.toContain(`source=${sandboxStateVolume(root)},`);
  });

  it('is refused for a run that keeps its record in the repository', () => {
    expect(() =>
      sandboxRunArgs({
        root,
        command: ['true'],
        state: 'bind',
        ownRecord: TAG,
      })
    ).toThrow(/keeps its record in the repository/);
  });

  it('is the record the status and the bundle are read from afterwards, with no network and no key', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-secret-value');
    const run = newId('run');
    const of = {root: path.join(root, 'copy'), recordOf: root, ownRecord: TAG};
    const own = `source=${sandboxRunStateVolume(root, TAG)},`;

    const waiting = sandboxWaitingArgs(of);
    const bundle = sandboxBundleArgs(of, run);

    expect(waiting.join(' ')).toContain(own);
    expect(bundle.join(' ')).toContain(own);
    expect(bundle[bundle.indexOf('--network') + 1]).toBe('none');
    expect(bundle).not.toContain('ANTHROPIC_API_KEY');
    expect(bundle.at(-1)).toBe(run);
    expect(bundle.join(' ')).toContain('lilcaddie bundle export "$1"');
  });
});

describe('what is asked of a run’s record afterwards', () => {
  it('takes nothing from the run’s own options but which record: no terminal, no input, no key, no network', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-secret-value');
    const ofARun = {
      root: path.join(root, 'copy'),
      command: ['lilcaddie', 'drive'],
      state: 'volume',
      recordOf: root,
      ownRecord: TAG,
      interactive: true,
      terminal: true,
      network: 'bridge',
      env: ['ANTHROPIC_API_KEY'],
      detach: {name: 'left-running'},
    };

    for (const args of [
      sandboxWaitingArgs(ofARun),
      sandboxBundleArgs(ofARun, newId('run')),
    ]) {
      expect(args).not.toContain('--tty');
      expect(args).not.toContain('--interactive');
      expect(args).not.toContain('--detach');
      expect(args).not.toContain('ANTHROPIC_API_KEY');
      expect(args[args.indexOf('--network') + 1]).toBe('none');
      expect(args.join(' ')).toContain(
        `source=${sandboxRunStateVolume(root, TAG)},`
      );
    }
  });
});

describe('sandboxRunOf', () => {
  it('reads the run a record is on from the status printed there', () => {
    const id = newId('run');

    const run = sandboxRunOf(
      JSON.stringify({
        run: {id, loop: 'quick', status: 'escalated', reason: null},
        pendingDecisions: [],
      })
    );

    expect(run).toEqual({
      id,
      loop: 'quick',
      status: 'escalated',
      reason: null,
    });
  });

  it('is nothing for a record with no run, an id that is not a run’s, and text that is not a status', () => {
    const none = JSON.stringify({run: null, pendingDecisions: []});
    const forged = JSON.stringify({
      run: {
        id: '$(rm -rf /)',
        loop: 'quick',
        status: 'completed',
        reason: null,
      },
      pendingDecisions: [],
    });

    expect(sandboxRunOf(none)).toBeNull();
    expect(sandboxRunOf(forged)).toBeNull();
    expect(sandboxRunOf('not json')).toBeNull();
    expect(sandboxRunOf('{}')).toBeNull();
  });
});

describe('sandboxHasNoRun', () => {
  it('is true only of a status that says the record has no run', () => {
    const none = JSON.stringify({run: null, pendingDecisions: []});
    const one = JSON.stringify({
      run: {id: newId('run'), loop: 'quick', status: 'active', reason: null},
      pendingDecisions: [],
    });

    expect(sandboxHasNoRun(none)).toBe(true);
    expect(sandboxHasNoRun(one)).toBe(false);
    expect(sandboxHasNoRun('not json')).toBe(false);
    expect(sandboxHasNoRun('{}')).toBe(false);
    expect(sandboxHasNoRun('')).toBe(false);
  });
});

describe('keepSandboxBundle', () => {
  it('keeps a run’s bundle in the person’s own directory, named for the repository and the run', () => {
    const run = newId('run');

    const file = keepSandboxBundle(root, run, '{"format":"x"}\n');

    expect(path.dirname(file)).toBe(sandboxBundleDirectory());
    expect(path.basename(file)).toMatch(
      new RegExp(`^sandbox-[0-9a-f]{16}-${run}\\.json$`)
    );
    expect(fs.readFileSync(file, 'utf8')).toBe('{"format":"x"}\n');
  });

  it('keeps the newest fifty of a repository, and leaves another repository’s alone', () => {
    const other = keepSandboxBundle(path.join(root, 'other'), newId('run'), '');
    const first = keepSandboxBundle(root, newId('run'), '');
    fs.utimesSync(first, new Date(0), new Date(0));

    for (let kept = 0; kept < 50; kept++) {
      keepSandboxBundle(root, newId('run'), '');
    }

    expect(fs.existsSync(first)).toBe(false);
    expect(fs.existsSync(other)).toBe(true);
    expect(fs.readdirSync(sandboxBundleDirectory())).toHaveLength(51);
  });
});

describe('what a run’s own record takes on disk', () => {
  it('is listed apart from a repository’s record, with the time its run began', () => {
    const name = sandboxRunStateVolume(root, TAG);

    const items = sandboxUsage(
      measured([
        {Name: sandboxStateVolume(root), Size: '589.8kB', Links: '0'},
        {Name: name, Size: '262.1kB', Links: '0'},
      ])
    );

    expect(items.map(item => item.kind)).toEqual(['record', 'run-record']);
    expect(items[1]).toMatchObject({
      name,
      at: '2026-12-05T13:11:38.718Z',
      repository: sandboxStateVolume(root).slice('lilcaddie-state-'.length),
      inUse: false,
    });
  });

  it('is removed once it is old, and kept while it is new or a container uses it', () => {
    const old = sandboxRunStateVolume(root, TAG);
    const used = sandboxRunStateVolume(root, '2026-12-05t13-11-39-000z');
    const recent = sandboxRunStateVolume(root, '2026-12-07t09-00-00-000z');
    const input = measured([
      {Name: old, Size: '262.1kB', Links: '0'},
      {Name: used, Size: '262.1kB', Links: '1'},
      {Name: recent, Size: '262.1kB', Links: '0'},
      {Name: sandboxStateVolume(root), Size: '589.8kB', Links: '0'},
    ]);

    const plan = sandboxClearPlan(sandboxUsage(input), input.docker, {
      olderThanHours: 24,
      copies: false,
      buildCache: false,
      stateOf: null,
      now: '2026-12-07T10:00:00.000Z',
    });

    expect(plan.steps.map(step => step.action)).toEqual([
      {docker: ['volume', 'rm', old]},
    ]);
    const kept = plan.kept.join('\n');
    expect(kept).toContain(`${used}: a container is using it.`);
    expect(kept).toContain(`${recent}: `);
    expect(kept).toContain('--state-of <repository>');
  });
});
