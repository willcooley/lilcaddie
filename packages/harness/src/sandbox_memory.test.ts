import {describe, expect, it} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy} from '@lilcaddie/testing';

import {sandboxNetworkOf, type SandboxUsageItem} from './sandbox_disk.js';
import {
  clearOutcomeWords,
  parseDockerMemoryTotal,
  parseDockerStats,
  sandboxStopPlan,
} from './sandbox_memory.js';

const TAG = '2026-12-03t21-54-45-824z';
const OTHER = '2026-12-04t23-30-00-000z';

function item(
  kind: SandboxUsageItem['kind'],
  name: string,
  inUse = true
): SandboxUsageItem {
  return {
    kind,
    name,
    bytes: 1000,
    at: null,
    note: '',
    repository: null,
    inUse,
    complete: true,
  };
}

const HERE: readonly SandboxUsageItem[] = [
  item('helper', 'lilcaddie-sandbox-aaaa'),
  item('run', `lilcaddie-run-${TAG}`),
  item('proxy', `lilcaddie-proxy-${TAG}`),
  item('network', `lilcaddie-egress-${TAG}`),
  item('run', `lilcaddie-run-${OTHER}`, false),
  item('network', `lilcaddie-egress-${OTHER}`),
  item('image', 'lilcaddie-sandbox:local'),
];

function removed(names: readonly string[]): string[] {
  return sandboxStopPlan(HERE, names).steps.map(step =>
    'docker' in step.action ? step.action.docker.join(' ') : 'a folder'
  );
}

describe('parseDockerStats', () => {
  it('reads what each running container uses, one object to a line', () => {
    const printed = [
      '{"Name":"lilcaddie-sandbox-aaaa","MemUsage":"35.5MiB / 7.6GiB","CPUPerc":"0.42%","PIDs":"11"}',
      '',
      '{"Name":"web","MemUsage":"1.2GiB / 2GiB","CPUPerc":"12.00%"}',
    ].join('\r\n');

    expect(parseDockerStats(printed)).toEqual([
      {
        name: 'lilcaddie-sandbox-aaaa',
        bytes: Math.round(35.5 * 1024 ** 2),
        limitBytes: Math.round(7.6 * 1024 ** 3),
        cpuPercent: 0.42,
      },
      {
        name: 'web',
        bytes: Math.round(1.2 * 1024 ** 3),
        limitBytes: 2 * 1024 ** 3,
        cpuPercent: 12,
      },
    ]);
  });

  it('reads no container from no output, and an unreadable figure as not known', () => {
    expect(parseDockerStats('')).toEqual([]);
    expect(
      parseDockerStats('{"Name":"x","MemUsage":"-- / --","CPUPerc":"--"}')
    ).toEqual([{name: 'x', bytes: null, limitBytes: null, cpuPercent: null}]);
  });

  it('refuses output that is not what Docker prints, saying how to see it', () => {
    for (const printed of ['Cannot connect to the Docker daemon', '{"Id":1}']) {
      const error = thrownBy(() => parseDockerStats(printed));
      expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
      expect(isLilCaddieError(error) && error.hint).toContain('docker stats');
    }
  });
});

describe('parseDockerMemoryTotal', () => {
  it('reads a count of bytes, and anything else as not known', () => {
    expect(parseDockerMemoryTotal('8232574976\n')).toBe(8232574976);
    expect(parseDockerMemoryTotal('0')).toBeNull();
    expect(parseDockerMemoryTotal('<no value>')).toBeNull();
    expect(parseDockerMemoryTotal('')).toBeNull();
  });
});

describe('sandboxNetworkOf', () => {
  it('names the closed network a run and its proxy share, and none for a helper', () => {
    expect(sandboxNetworkOf(`lilcaddie-run-${TAG}`)).toBe(
      `lilcaddie-egress-${TAG}`
    );
    expect(sandboxNetworkOf(`lilcaddie-proxy-${TAG}`)).toBe(
      `lilcaddie-egress-${TAG}`
    );
    expect(sandboxNetworkOf('lilcaddie-sandbox-aaaa')).toBeNull();
    expect(sandboxNetworkOf(`lilcaddie-egress-${TAG}`)).toBeNull();
  });
});

describe('sandboxStopPlan', () => {
  it('stops a helper and nothing else', () => {
    expect(removed(['lilcaddie-sandbox-aaaa'])).toEqual([
      'rm --force lilcaddie-sandbox-aaaa',
    ]);
  });

  it('takes a run’s proxy and its network with it, the run first', () => {
    expect(removed([`lilcaddie-run-${TAG}`])).toEqual([
      `rm --force lilcaddie-run-${TAG}`,
      `rm --force lilcaddie-proxy-${TAG}`,
      `network rm lilcaddie-egress-${TAG}`,
    ]);
  });

  it('leaves a network that a run which stays is still on', () => {
    expect(removed([`lilcaddie-proxy-${TAG}`])).toEqual([
      `rm --force lilcaddie-proxy-${TAG}`,
    ]);
  });

  it('says what stopping a running run costs, and that a helper comes back', () => {
    const plan = sandboxStopPlan(HERE, [
      `lilcaddie-run-${TAG}`,
      `lilcaddie-run-${OTHER}`,
      'lilcaddie-sandbox-aaaa',
    ]);
    const words = plan.steps.map(step => step.what);

    expect(words[0]).toContain('What it is doing ends');
    expect(words[1]).toContain('has ended');
    expect(words.at(-3)).toContain('starts it again');
  });

  it('touches only sandbox containers that are here, and says what it left', () => {
    const plan = sandboxStopPlan(HERE, [
      'someone-elses',
      'lilcaddie-sandbox:local',
      `lilcaddie-egress-${TAG}`,
      'lilcaddie-sandbox-aaaa',
      'lilcaddie-sandbox-aaaa',
    ]);

    expect(plan.steps).toHaveLength(1);
    expect(plan.kept).toEqual([
      'someone-elses: it is not a sandbox container on this machine now.',
      'lilcaddie-sandbox:local: it is not a sandbox container on this machine now.',
      `lilcaddie-egress-${TAG}: it is not a sandbox container on this machine now.`,
    ]);
  });
});

describe('clearOutcomeWords', () => {
  const step = (what: string, bytes: number | null) => ({
    what,
    bytes,
    action: {docker: ['rm', what]},
  });

  it('counts what went and what it freed, and gives the reason for what did not', () => {
    expect(
      clearOutcomeWords([
        {step: step('a', 1_500_000), problem: null},
        {step: step('b', null), problem: null},
        {step: step('c', 9_000_000), problem: 'in use'},
      ])
    ).toBe(
      'Removed 2 of 3, freeing about 1.50 MB of disk.\nNot removed: c: in use'
    );
  });

  it('claims nothing was freed when nothing went', () => {
    expect(clearOutcomeWords([{step: step('a', 5), problem: 'gone'}])).toBe(
      'Removed 0 of 1.\nNot removed: a: gone'
    );
  });
});
