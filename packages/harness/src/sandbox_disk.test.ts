import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, stubHome, thrownBy} from '@lilcaddie/testing';

import {
  SANDBOX_HOME_VOLUME,
  sandboxCopiesDirectory,
  sandboxStateVolume,
} from './sandbox.js';
import {
  parseDockerSize,
  parseDockerTime,
  parseDockerUsage,
  parseSandboxStamp,
  readSandboxCopies,
  runClearPlan,
  sandboxClearPlan,
  sandboxUsage,
  sandboxUsageTotal,
  shownBytes,
  type ClearOptions,
  type SandboxUsageInput,
} from './sandbox_disk.js';

let home: string;
let root: string;

const NOW = '2026-12-05T00:00:00.000Z';
const OLD_TAG = '2026-12-03t21-54-45-824z';
const NEW_TAG = '2026-12-04t23-30-00-000z';

function printed(usage: Record<string, unknown>): string {
  return JSON.stringify(usage);
}

function container(
  name: string,
  role: string,
  createdAt: string,
  record: string
): Record<string, string> {
  return {
    Names: name,
    Labels: `desktop.docker.io/ports.scheme=v2,lilcaddie.sandbox=${role}`,
    CreatedAt: createdAt,
    State: 'running',
    Size: '16.4kB',
    Mounts: `${record},/run/desktop/mnt/host/c/copies`,
  };
}

function asMeasured(): SandboxUsageInput {
  return {
    docker: parseDockerUsage(
      printed({
        Images: [
          {
            Repository: 'lilcaddie-sandbox',
            Tag: 'local',
            Size: '2.31GB',
            CreatedAt: '2026-12-03 18:27:04 -0500 EST',
            Containers: '0',
          },
          {Repository: 'node', Tag: '22-bookworm', Size: '1.64GB'},
        ],
        Containers: [
          container(
            `lilcaddie-run-${OLD_TAG}`,
            'run',
            '2026-12-03 16:54:46 -0500 EST',
            'lilcaddie-state-aaaaaaaaaaaaaaaa'
          ),
          container(
            `lilcaddie-proxy-${OLD_TAG}`,
            'egress',
            '2026-12-03 16:54:45 -0500 EST',
            ''
          ),
          container(
            `lilcaddie-run-${NEW_TAG}`,
            'run',
            '2026-12-04 18:30:01 -0500 EST',
            'lilcaddie-state-bbbbbbbbbbbbbbbb'
          ),
          container(
            'lilcaddie-sandbox-aaaaaaaaaaaaaaaa',
            'helper',
            '2026-12-01 10:00:00 -0500 EST',
            'lilcaddie-state-aaaaaaaaaaaaaaaa'
          ),
          {Names: 'someone-elses', Labels: 'app=web', Size: '9GB'},
        ],
        Volumes: [
          {Name: SANDBOX_HOME_VOLUME, Size: '38.26MB', Links: '2'},
          {
            Name: 'lilcaddie-state-aaaaaaaaaaaaaaaa',
            Size: '557.1kB',
            Links: '1',
          },
          {Name: sandboxStateVolume(root), Size: '589.8kB', Links: '0'},
          {Name: 'postgres-data', Size: '4GB', Links: '1'},
        ],
        BuildCache: [
          {
            Size: '1.19GB',
            InUse: 'false',
            LastUsedAt: '2026-11-30 14:49:06.840402654 +0000 UTC',
          },
          {
            Size: '558MB',
            InUse: 'false',
            LastUsedAt: '2026-12-04 23:00:00.5 +0000 UTC',
          },
          {
            Size: '114MB',
            InUse: 'true',
            LastUsedAt: '2026-11-29 14:49:06.8 +0000 UTC',
          },
        ],
      })
    ),
    networks: [`lilcaddie-egress-${OLD_TAG}`, `lilcaddie-egress-${NEW_TAG}`],
    copies: [
      {
        name: 'aaaaaaaaaaaaaaaa-2026-12-03T21-54-44-550Z',
        directory: path.join(
          sandboxCopiesDirectory(),
          'aaaaaaaaaaaaaaaa-2026-12-03T21-54-44-550Z'
        ),
        bytes: 606_000,
        complete: true,
      },
      {
        name: 'bbbbbbbbbbbbbbbb-2026-12-01T10-00-00-000Z',
        directory: path.join(
          sandboxCopiesDirectory(),
          'bbbbbbbbbbbbbbbb-2026-12-01T10-00-00-000Z'
        ),
        bytes: 1_000_000,
        complete: true,
      },
    ],
    logs: {bytes: 79_300, complete: true},
    root,
  };
}

function plan(options: Partial<ClearOptions> = {}): {
  readonly removed: string[];
  readonly kept: string;
  readonly frees: number;
} {
  const measured = asMeasured();
  const made = sandboxClearPlan(sandboxUsage(measured), measured.docker, {
    olderThanHours: 24,
    copies: false,
    buildCache: false,
    stateOf: null,
    now: NOW,
    ...options,
  });
  return {
    removed: made.steps.map(step =>
      'docker' in step.action
        ? step.action.docker.join(' ')
        : path.basename(step.action.directory)
    ),
    kept: made.kept.join('\n'),
    frees: made.steps.reduce((sum, step) => sum + (step.bytes ?? 0), 0),
  };
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-sandbox-disk-'));
  clearLilCaddieEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('reading what Docker prints', () => {
  it('reads sizes in Docker’s decimal and binary units, and nothing else', () => {
    expect(parseDockerSize('0B')).toBe(0);
    expect(parseDockerSize('16.4kB')).toBe(16_400);
    expect(parseDockerSize('2.31GB')).toBe(2_310_000_000);
    expect(parseDockerSize('16.4kB (virtual 1.63GB)')).toBe(16_400);
    expect(parseDockerSize('256MiB')).toBe(268_435_456);
    expect(parseDockerSize('N/A')).toBeNull();
    expect(parseDockerSize(12)).toBeNull();
  });

  it('reads Docker’s two ways of printing a time as one instant', () => {
    expect(parseDockerTime('2026-12-03 16:55:40 -0500 EST')).toBe(
      '2026-12-03T21:55:40.000Z'
    );
    expect(parseDockerTime('2026-11-29 14:49:06.840402654 +0000 UTC')).toBe(
      '2026-11-29T14:49:06.840Z'
    );
    expect(parseDockerTime('4 days ago')).toBeNull();
  });

  it('reads the time a run began from the stamp in its names', () => {
    expect(parseSandboxStamp('lilcaddie-egress-2026-12-03t21-54-45-824z')).toBe(
      '2026-12-03T21:54:45.824Z'
    );
    expect(parseSandboxStamp('e5aa9dcd12b67f4d-2026-12-03T21-54-44-550Z')).toBe(
      '2026-12-03T21:54:44.550Z'
    );
    expect(parseSandboxStamp('lilcaddie-egress-check')).toBeNull();
  });

  it('refuses an answer that is not JSON, saying what to run to see it', () => {
    const error = thrownBy(() => parseDockerUsage('Cannot connect to Docker'));

    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : '').toContain(
      'docker system df'
    );
  });

  it('refuses JSON of another shape', () => {
    expect(
      isLilCaddieError(
        thrownBy(() => parseDockerUsage('{"Images": "many"}')),
        'E_INVALID_INPUT'
      )
    ).toBe(true);
  });

  it('takes a part Docker left out as empty', () => {
    expect(parseDockerUsage('{"Images": null}')).toEqual({
      images: [],
      containers: [],
      volumes: [],
      buildCache: [],
    });
  });

  it('shows a size in the unit a person reads', () => {
    expect(shownBytes(0)).toBe('0 B');
    expect(shownBytes(16_400)).toBe('16.4 kB');
    expect(shownBytes(2_310_000_000)).toBe('2.31 GB');
    expect(shownBytes(24_370_000_000)).toBe('24.4 GB');
    expect(shownBytes(null)).toBe('size not known');
  });
});

describe('sandboxUsage', () => {
  it('lists what is the sandbox’s and leaves out what is someone else’s', () => {
    const names = sandboxUsage(asMeasured()).map(item => item.name);

    expect(names).toContain('lilcaddie-sandbox:local');
    expect(names).toContain(SANDBOX_HOME_VOLUME);
    expect(names).toContain(`lilcaddie-run-${OLD_TAG}`);
    expect(names).toContain(`lilcaddie-egress-${OLD_TAG}`);
    expect(names).not.toContain('node:22-bookworm');
    expect(names).not.toContain('someone-elses');
    expect(names).not.toContain('postgres-data');
  });

  it('says which record is this repository’s', () => {
    const records = sandboxUsage(asMeasured()).filter(
      item => item.kind === 'record'
    );

    expect(records.map(item => item.note)).toEqual([
      'a repository’s record',
      'this repository’s record',
    ]);
  });

  it('adds the build cache up and marks the sum as approximate', () => {
    const cache = sandboxUsage(asMeasured()).find(
      item => item.kind === 'build-cache'
    );

    expect(cache?.bytes).toBe(1_862_000_000);
    expect(cache?.complete).toBe(false);
  });

  it('adds everything up', () => {
    expect(sandboxUsageTotal(sandboxUsage(asMeasured()))).toBe(
      2_310_000_000 +
        1_862_000_000 +
        38_260_000 +
        557_100 +
        589_800 +
        4 * 16_400 +
        606_000 +
        1_000_000 +
        79_300
    );
  });
});

describe('sandboxClearPlan', () => {
  it('removes a run older than a day with its proxy and its network, and leaves a newer run whole', () => {
    const made = plan();

    expect(made.removed).toEqual([
      `rm --force lilcaddie-run-${OLD_TAG}`,
      `rm --force lilcaddie-proxy-${OLD_TAG}`,
      `network rm lilcaddie-egress-${OLD_TAG}`,
    ]);
    expect(made.kept).toContain(`lilcaddie-run-${NEW_TAG}`);
    expect(made.kept).toContain(`lilcaddie-egress-${NEW_TAG}`);
    expect(made.frees).toBe(2 * 16_400);
  });

  it('never removes the login, a record, an image or a helper container, and says so', () => {
    const made = plan({copies: true, buildCache: true});

    expect(made.removed.join('\n')).not.toMatch(
      /lilcaddie-sandbox-home|lilcaddie-state-|lilcaddie-sandbox-aaaa|image/
    );
    expect(made.kept).toContain(`${SANDBOX_HOME_VOLUME}:`);
    expect(made.kept).toContain('--state-of <repository>');
    expect(made.kept).toContain('lilcaddie-sandbox:local');
    expect(made.kept).toContain('lilcaddie-sandbox-aaaaaaaaaaaaaaaa');
  });

  it('keeps every copy unless asked, saying it may hold work', () => {
    const made = plan();

    expect(made.removed.join('\n')).not.toContain('2026-12-03T21-54-44-550Z');
    expect(made.kept).toContain('may hold work that was not brought back');
  });

  it('with --copies removes an old copy, but not one whose repository still has a run', () => {
    const made = plan({copies: true});

    expect(made.removed).toContain('aaaaaaaaaaaaaaaa-2026-12-03T21-54-44-550Z');
    expect(made.removed).not.toContain(
      'bbbbbbbbbbbbbbbb-2026-12-01T10-00-00-000Z'
    );
    expect(made.kept).toContain('a run of that repository stays');
  });

  it('keeps the build cache unless asked, and then counts only what is idle and old', () => {
    expect(plan().kept).toContain('--build-cache removes');

    const made = plan({buildCache: true});

    expect(made.removed).toContain('builder prune --force --filter until=24h');
    expect(made.frees).toBe(2 * 16_400 + 1_190_000_000);
  });

  it('removes a repository’s record only when that repository is named and nothing uses it', () => {
    const named = plan({stateOf: root});
    expect(named.removed).toContain(`volume rm ${sandboxStateVolume(root)}`);
    expect(named.removed.join('\n')).not.toContain(
      'lilcaddie-state-aaaaaaaaaaaaaaaa'
    );

    const unknown = plan({stateOf: path.join(root, 'elsewhere')});
    expect(unknown.removed.join('\n')).not.toContain('volume rm');
    expect(unknown.kept).toContain('has no record in the sandbox');
  });

  it('keeps a named record a container is using, and says how to free it', () => {
    const measured = asMeasured();
    const items = sandboxUsage(measured).map(item =>
      item.name === sandboxStateVolume(root) ? {...item, inUse: true} : item
    );

    const made = sandboxClearPlan(items, measured.docker, {
      olderThanHours: 24,
      copies: false,
      buildCache: false,
      stateOf: root,
      now: NOW,
    });

    expect(made.steps.map(step => step.what).join('\n')).not.toContain(
      sandboxStateVolume(root)
    );
    expect(made.kept.join('\n')).toContain('lilcaddie sandbox stop');
  });

  it('removes nothing that is younger than the hours given', () => {
    expect(plan({olderThanHours: 72, copies: true}).removed).toEqual([]);
  });

  it('refuses hours that are not a whole number of at least one', () => {
    for (const hours of [0, 1.5, -3, Number.NaN]) {
      expect(
        isLilCaddieError(
          thrownBy(() => plan({olderThanHours: hours})),
          'E_INVALID_INPUT'
        )
      ).toBe(true);
    }
  });
});

describe('runClearPlan', () => {
  it('removes a copy’s folder, and goes on after a step Docker refuses, reporting it', async () => {
    const copy = path.join(
      sandboxCopiesDirectory(),
      'aaaa-2026-12-03T21-54-44-550Z'
    );
    fs.mkdirSync(path.join(copy, 'src'), {recursive: true});
    fs.writeFileSync(path.join(copy, 'src', 'a.txt'), 'work');
    const asked: string[] = [];

    const outcomes = await runClearPlan(
      {
        steps: [
          {
            what: 'a run',
            bytes: 1,
            action: {docker: ['rm', '--force', 'gone']},
          },
          {what: 'a copy', bytes: 4, action: {directory: copy}},
        ],
        kept: [],
      },
      args => {
        asked.push(args.join(' '));
        return Promise.resolve({code: 1, err: 'No such container: gone\n'});
      }
    );

    expect(asked).toEqual(['rm --force gone']);
    expect(outcomes.map(outcome => outcome.problem)).toEqual([
      'No such container: gone',
      null,
    ]);
    expect(fs.existsSync(copy)).toBe(false);
  });

  it('refuses to remove a folder that is not directly under the copies folder', async () => {
    fs.writeFileSync(path.join(root, 'keep.txt'), 'mine');

    const outcomes = await runClearPlan(
      {
        steps: [{what: 'not a copy', bytes: 0, action: {directory: root}}],
        kept: [],
      },
      () => Promise.resolve({code: 0, err: ''})
    );

    expect(outcomes[0]?.problem).toContain('not a folder directly under');
    expect(fs.existsSync(path.join(root, 'keep.txt'))).toBe(true);
  });

  it('reports a Docker that cannot be started as that step’s problem', async () => {
    const outcomes = await runClearPlan(
      {
        steps: [{what: 'a run', bytes: 1, action: {docker: ['rm', 'x']}}],
        kept: [],
      },
      () => Promise.reject(new Error('spawn docker ENOENT'))
    );

    expect(outcomes[0]?.problem).toContain('ENOENT');
  });
});

describe('readSandboxCopies', () => {
  it('is empty where no run on a copy was ever made', () => {
    expect(readSandboxCopies()).toEqual([]);
  });

  it('measures each kept copy by the files in it', () => {
    const copy = path.join(
      sandboxCopiesDirectory(),
      'aaaa-2026-12-03T21-54-44-550Z'
    );
    fs.mkdirSync(path.join(copy, 'src'), {recursive: true});
    fs.writeFileSync(path.join(copy, 'src', 'a.txt'), '12345');
    fs.writeFileSync(path.join(copy, 'b.txt'), '123');

    expect(readSandboxCopies()).toEqual([
      {
        name: 'aaaa-2026-12-03T21-54-44-550Z',
        directory: copy,
        bytes: 8,
        complete: true,
      },
    ]);
  });
});
