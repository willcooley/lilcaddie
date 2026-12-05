import * as fs from 'node:fs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  DOCKER_MEMORY_ARGS,
  DOCKER_NETWORKS_ARGS,
  DOCKER_STATS_ARGS,
  DOCKER_USAGE_ARGS,
} from '@lilcaddie/harness';
import {isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, stubHome} from '@lilcaddie/testing';
import type {SandboxAsk} from '@lilcaddie/viewer';

import {EXIT_ERROR, EXIT_OK} from './command.js';
import type {DockerEnded} from './commands/sandbox.js';
import {sandboxDesk} from './commands/sandbox_desk.js';

const OLD = '2020-01-01t00-00-00-000z';
const HELPER = 'lilcaddie-sandbox-aaaaaaaaaaaaaaaa';

let home: string;
let asked: string[];
let helperHere: boolean;
let refuses: string | null;

function container(name: string, role: string): Record<string, string> {
  return {
    Names: name,
    Labels: `lilcaddie.sandbox=${role}`,
    CreatedAt: '2020-01-01 00:00:01 +0000 UTC',
    State: 'running',
    Size: '16.4kB',
    Mounts: 'lilcaddie-state-aaaaaaaaaaaaaaaa',
  };
}

function answer(args: readonly string[]): DockerEnded {
  const line = args.join(' ');
  asked.push(line);
  const says = (out: string): DockerEnded => ({code: EXIT_OK, out, err: ''});
  if (refuses !== null && line.startsWith(refuses)) {
    return {code: EXIT_ERROR, out: '', err: 'the daemon is not running'};
  }
  if (line === DOCKER_USAGE_ARGS.join(' ')) {
    return says(
      JSON.stringify({
        Images: [
          {
            Repository: 'lilcaddie-sandbox',
            Tag: 'local',
            Size: '2.31GB',
            Containers: '1',
          },
        ],
        Containers: [
          ...(helperHere ? [container(HELPER, 'helper')] : []),
          container(`lilcaddie-run-${OLD}`, 'run'),
          {Names: 'web', Labels: 'app=web', Size: '9GB', State: 'running'},
        ],
        Volumes: [],
        BuildCache: [],
      })
    );
  }
  if (line === DOCKER_NETWORKS_ARGS.join(' ')) {
    return says(`lilcaddie-egress-${OLD}\n`);
  }
  if (line === DOCKER_STATS_ARGS.join(' ')) {
    return says(
      [
        `{"Name":"${HELPER}","MemUsage":"40MiB / 8GiB","CPUPerc":"0.50%"}`,
        `{"Name":"lilcaddie-run-${OLD}","MemUsage":"200MiB / 2GiB","CPUPerc":"30.00%"}`,
        '{"Name":"web","MemUsage":"1GiB / 8GiB","CPUPerc":"1.00%"}',
      ].join('\n')
    );
  }
  if (line === DOCKER_MEMORY_ARGS.join(' ')) return says('8589934592\n');
  if (line === `rm --force ${HELPER}`) helperHere = false;
  return says('');
}

function docker(args: readonly string[]): Promise<DockerEnded> {
  return Promise.resolve(answer(args));
}

function removals(): string[] {
  return asked.filter(
    line => line.startsWith('rm ') || line.startsWith('network rm')
  );
}

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  asked = [];
  helperHere = true;
  refuses = null;
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, {recursive: true, force: true});
});

describe('the sandbox desk the viewer is given', () => {
  it('joins each sandbox container to the memory it uses, and counts the others apart', async () => {
    const view = await sandboxDesk(null, docker).read();

    expect(
      view.containers.map(found => [
        found.name,
        found.kind,
        found.running,
        found.memoryBytes,
        found.cpuPercent,
        found.diskBytes,
      ])
    ).toEqual([
      [HELPER, 'helper', true, 40 * 1024 ** 2, 0.5, 16_400],
      [`lilcaddie-run-${OLD}`, 'run', true, 200 * 1024 ** 2, 30, 16_400],
    ]);
    expect(view.memory).toEqual({
      usedBytes: 240 * 1024 ** 2,
      totalBytes: 8 * 1024 ** 3,
      others: 1,
      othersBytes: 1024 ** 3,
    });
    expect(view.held.map(held => held.name)).toEqual([
      'lilcaddie-sandbox:local',
      `lilcaddie-egress-${OLD}`,
    ]);
    expect(view.diskBytes).toBe(2_310_000_000 + 2 * 16_400);
    expect(removals()).toEqual([]);
  });

  it('measures the disk once for looks that come close together, and memory each time', async () => {
    const desk = sandboxDesk(null, docker);

    await desk.read();
    await desk.read();

    const count = (args: readonly string[]): number =>
      asked.filter(line => line === args.join(' ')).length;
    expect(count(DOCKER_USAGE_ARGS)).toBe(1);
    expect(count(DOCKER_STATS_ARGS)).toBe(2);
  });

  it('fails, saying to start Docker, when Docker does not answer', async () => {
    refuses = 'system df';

    const error: unknown = await sandboxDesk(null, docker)
      .read()
      .catch((thrown: unknown) => thrown);

    expect(isLilCaddieError(error, 'E_NOT_FOUND')).toBe(true);
    expect(isLilCaddieError(error) && error.hint).toContain('Start Docker');
  });

  it('plans without removing, then removes exactly what it planned', async () => {
    const desk = sandboxDesk(null, docker);
    const ask: SandboxAsk = {action: 'stop', names: [HELPER]};

    const plan = await desk.plan(ask);

    expect(plan.steps.map(step => step.what)).toEqual([
      expect.stringContaining('starts it again'),
    ]);
    expect(removals()).toEqual([]);

    const said = await desk.act({ask, digest: plan.digest});

    expect(removals()).toEqual([`rm --force ${HELPER}`]);
    expect(said).toBe('Removed 1 of 1, freeing about 16.4 kB of disk.');
    expect((await desk.read()).containers.map(found => found.name)).toEqual([
      `lilcaddie-run-${OLD}`,
    ]);
  });

  it('removes nothing when what it would remove is no longer what was shown', async () => {
    const desk = sandboxDesk(null, docker);
    const ask: SandboxAsk = {action: 'stop', names: [HELPER]};
    const plan = await desk.plan(ask);
    helperHere = false;

    const error: unknown = await desk
      .act({ask, digest: plan.digest})
      .catch((thrown: unknown) => thrown);

    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(removals()).toEqual([]);
  });

  it('cleans up old runs with their networks, and never a helper or an image', async () => {
    const desk = sandboxDesk(null, docker);
    const ask: SandboxAsk = {
      action: 'clear',
      olderThanHours: 24,
      copies: true,
      buildCache: true,
    };

    const plan = await desk.plan(ask);
    await desk.act({ask, digest: plan.digest});

    expect(removals()).toEqual([
      `rm --force lilcaddie-run-${OLD}`,
      `network rm lilcaddie-egress-${OLD}`,
    ]);
    expect(plan.kept.join('\n')).toContain('Never removed by this command');
  });

  it('says which were not removed, and why, when Docker refuses one', async () => {
    const desk = sandboxDesk(null, docker);
    const ask: SandboxAsk = {action: 'stop', names: [HELPER]};
    const plan = await desk.plan(ask);
    refuses = 'rm --force';

    const said = await desk.act({ask, digest: plan.digest});

    expect(said).toContain('Removed 0 of 1.');
    expect(said).toContain('the daemon is not running');
  });
});
