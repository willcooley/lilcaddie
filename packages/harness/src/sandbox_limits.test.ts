import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, stubHome} from '@lilcaddie/testing';

import {
  SANDBOX_EGRESS_HOSTS,
  SANDBOX_ENV_ALLOWED,
  SANDBOX_IMAGE,
  SANDBOX_DEBIAN_AT,
  SANDBOX_NETWORK,
  SANDBOX_NPM_VERSION,
  SANDBOX_RESOLVED_BEFORE,
  SANDBOX_RUN_LABEL,
  idleWatch,
  keepSandboxLog,
  readBuiltImage,
  recordBuiltImage,
  sandboxDockerfile,
  sandboxEgressHosts,
  sandboxEgressJoinArgs,
  sandboxEgressNetworkArgs,
  sandboxKeepsLog,
  sandboxWaiting,
  sandboxWaitingArgs,
  sandboxWaitingCommand,
  sandboxProxyArgs,
  sandboxRunArgs,
  sandboxWritableFolders,
} from './sandbox.js';

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-sandbox-limits-'));
  clearLilCaddieEnv();
  home = stubHome();
  for (const name of SANDBOX_ENV_ALLOWED) vi.stubEnv(name, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const USER = {uid: 1000, gid: 1000};
const args = (options: Partial<Parameters<typeof sandboxRunArgs>[0]> = {}) =>
  sandboxRunArgs({root, command: ['claude', '-p'], user: USER, ...options});

function valuesOf(list: readonly string[], flag: string): string[] {
  return list.flatMap((value, index) =>
    value === flag ? [list[index + 1] ?? ''] : []
  );
}

function refused(work: () => unknown): boolean {
  try {
    work();
  } catch (error) {
    return isLilCaddieError(error) && error.code === 'E_INVALID_INPUT';
  }
  return false;
}

const EGRESS = {network: 'lilcaddie-egress-t', proxy: 'lilcaddie-proxy-t'};
const ID = `sha256:${'ab'.repeat(32)}`;

describe('what the image is built from', () => {
  const dockerfile = sandboxDockerfile({
    harnesses: ['claude'],
    sqliteVersion: '13.2.0',
  });

  it('takes Debian’s packages from the archive as it stood on the pinned day, and from nowhere else', () => {
    const stamp = SANDBOX_DEBIAN_AT.replace(/[-:]|\.\d+/g, '');

    expect(stamp).toMatch(/^\d{8}T\d{6}Z$/);
    expect(dockerfile).toContain(
      `URIs: http://snapshot.debian.org/archive/debian/${stamp}`
    );
    expect(dockerfile).toContain(
      `URIs: http://snapshot.debian.org/archive/debian-security/${stamp}`
    );
    expect(dockerfile).toContain(
      'Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg'
    );
    expect(dockerfile.indexOf('rm -f /etc/apt/sources.list')).toBeLessThan(
      dockerfile.indexOf('apt-get install')
    );
    expect(dockerfile).not.toContain('deb.debian.org');
  });

  it('brings what the base image already holds up to that day, before anything is added', () => {
    expect(dockerfile.indexOf('apt-get upgrade -y')).toBeGreaterThan(
      dockerfile.indexOf('apt-get -o Acquire::Check-Valid-Until=false update')
    );
    expect(dockerfile.indexOf('apt-get upgrade -y')).toBeLessThan(
      dockerfile.indexOf('apt-get install')
    );
    expect(Date.parse(SANDBOX_DEBIAN_AT)).toBeGreaterThanOrEqual(
      Date.parse(SANDBOX_RESOLVED_BEFORE)
    );
  });

  it('replaces the npm its Node came with by one at a chosen version', () => {
    expect(SANDBOX_NPM_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(dockerfile).toContain(
      `npm install -g --ignore-scripts --no-audit --no-fund --before=${SANDBOX_RESOLVED_BEFORE} npm@${SANDBOX_NPM_VERSION} `
    );
    expect(
      sandboxDockerfile({harnesses: [], sqliteVersion: '13.2.0'})
    ).toContain(`npm@${SANDBOX_NPM_VERSION}`);
  });

  it('runs every npm install, and so every install script, as the unprivileged user', () => {
    const lines = dockerfile.split('\n');
    let user = 'root';
    const installedAs: string[] = [];
    for (const line of lines) {
      const switched = /^USER (\S+)$/.exec(line)?.[1];
      if (switched !== undefined) user = switched;
      if (
        !line.startsWith('#') &&
        line.includes('npm install ') &&
        !line.includes('--ignore-scripts')
      ) {
        installedAs.push(user);
      }
    }

    expect(installedAs).toEqual(['node', 'node']);
    expect(
      lines.filter(line => line.includes('--ignore-scripts'))
    ).toHaveLength(1);
    expect(dockerfile).toContain(
      'chown -R root:root /opt/harness /opt/lilcaddie'
    );
    expect(dockerfile).toContain('ENV PATH=/opt/harness/bin:$PATH');
  });
});

describe('the image a name stands for', () => {
  it('is remembered by its own identity when lilcaddie built it, and not otherwise', () => {
    expect(readBuiltImage(undefined)).toBeUndefined();

    recordBuiltImage(undefined, ID);
    recordBuiltImage('mine:v2', `sha256:${'cd'.repeat(32)}`);

    expect(readBuiltImage(undefined)?.id).toBe(ID);
    expect(readBuiltImage(SANDBOX_IMAGE)?.id).toBe(ID);
    expect(readBuiltImage('mine:v2')?.id).toBe(`sha256:${'cd'.repeat(32)}`);
    expect(readBuiltImage('other:v1')).toBeUndefined();
    expect(
      fs.existsSync(path.join(home, '.lilcaddie', 'sandbox-built.json'))
    ).toBe(true);
  });

  it('refuses an identity that is not one, and a record that cannot be read', () => {
    expect(
      refused(() => {
        recordBuiltImage(undefined, 'latest');
      })
    ).toBe(true);
    expect(readBuiltImage(undefined)).toBeUndefined();

    fs.mkdirSync(path.join(home, '.lilcaddie'), {recursive: true});
    fs.writeFileSync(
      path.join(home, '.lilcaddie', 'sandbox-built.json'),
      '{"images": {"lilcaddie-sandbox:local": {"id": "anything"}}}'
    );
    expect(refused(() => readBuiltImage(undefined))).toBe(true);
  });

  it('is an identity `docker run` takes in place of a name', () => {
    expect(args({image: ID}).at(-3)).toBe(ID);
  });
});

describe('a sandbox on the network "allow"', () => {
  it('is on a closed network, with the proxy as the only address it is given', () => {
    const list = args({network: 'allow', egress: EGRESS});

    expect(valuesOf(list, '--network')).toEqual([EGRESS.network]);
    const env = valuesOf(list, '--env');
    for (const name of [
      'HTTPS_PROXY',
      'https_proxy',
      'HTTP_PROXY',
      'ALL_PROXY',
    ]) {
      expect(env).toContain(`${name}=http://${EGRESS.proxy}:3128`);
    }
    expect(env).toContain('NODE_USE_ENV_PROXY=1');
    expect(list).not.toContain(SANDBOX_NETWORK);
    expect(list).not.toContain('--add-host');
  });

  it('is refused without a proxy, with one on another network, and for what needs this machine', () => {
    expect(refused(() => args({network: 'allow'}))).toBe(true);
    expect(refused(() => args({network: 'bridge', egress: EGRESS}))).toBe(true);
    expect(refused(() => args({egress: EGRESS}))).toBe(true);
    expect(
      refused(() =>
        args({
          network: 'allow',
          egress: EGRESS,
          command: ['lilcaddie-mcp'],
          runner: true,
        })
      )
    ).toBe(true);
    expect(
      refused(() =>
        args({
          network: 'allow',
          egress: {network: 'net --privileged', proxy: 'p'},
        })
      )
    ).toBe(true);
  });

  it('makes its network with no route out, and joins the proxy to it', () => {
    expect(sandboxEgressNetworkArgs(EGRESS)).toEqual([
      'network',
      'create',
      '--driver',
      'bridge',
      '--internal',
      '--label',
      'lilcaddie.sandbox=egress',
      EGRESS.network,
    ]);
    expect(sandboxEgressJoinArgs(EGRESS)).toEqual([
      'network',
      'connect',
      EGRESS.network,
      EGRESS.proxy,
    ]);
  });

  it('starts the proxy confined, with nothing of the host’s, allowing the usual hosts and those added', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-test');
    const list = sandboxProxyArgs({
      egress: EGRESS,
      image: undefined,
      hosts: ['Registry.NPMJS.org'],
    });

    expect(list.slice(0, 5)).toEqual([
      'run',
      '--detach',
      '--rm',
      '--name',
      EGRESS.proxy,
    ]);
    expect(valuesOf(list, '--network')).toEqual([SANDBOX_NETWORK]);
    expect(valuesOf(list, '--cap-drop')).toEqual(['ALL']);
    expect(list).toContain('--read-only');
    expect(list).toContain('--pull=never');
    expect(list).not.toContain('--mount');
    expect(valuesOf(list, '--env')).toEqual([`${ENV.sandbox}=1`]);
    const allowed = valuesOf(list, '--allow');
    expect(allowed).toEqual([...SANDBOX_EGRESS_HOSTS, 'registry.npmjs.org']);
    expect(list.slice(list.indexOf(SANDBOX_IMAGE))).toEqual([
      SANDBOX_IMAGE,
      'lilcaddie',
      'sandbox',
      'proxy',
      ...allowed.flatMap(host => ['--allow', host]),
    ]);
  });

  it('allows hosts by name only: not an address, an option, or a wildcard of its own making', () => {
    expect(sandboxEgressHosts(['.example.com'])).toContain('.example.com');
    for (const host of [
      '10.0.0.1',
      'localhost',
      '--privileged',
      '*.example.com',
      'example.com:22',
      'http://example.com',
      '',
    ]) {
      expect([host, refused(() => sandboxEgressHosts([host]))]).toEqual([
        host,
        true,
      ]);
    }
    expect(SANDBOX_EGRESS_HOSTS.join(' ')).not.toMatch(/npm|github|pypi/);
  });
});

describe('a repository mounted read-only', () => {
  it('can be written only in the folders named, which lie over it', () => {
    fs.mkdirSync(path.join(root, '.lilcaddie', 'reports'), {recursive: true});
    const list = args({
      repository: 'read',
      writable: ['.lilcaddie/reports'],
    });

    const mounts = valuesOf(list, '--mount');
    expect(mounts[0]).toBe(
      `type=bind,source=${root},target=/workspace,readonly`
    );
    expect(mounts[1]).toBe(
      `type=bind,source=${path.join(root, '.lilcaddie/reports')},target=/workspace/.lilcaddie/reports`
    );
  });

  it('is mounted as it is on the host unless asked', () => {
    expect(valuesOf(args(), '--mount')[0]).toBe(
      `type=bind,source=${root},target=/workspace`
    );
  });

  it('refuses a writable folder that is missing, outside, the root itself, or run by this machine', () => {
    fs.mkdirSync(path.join(root, '.lilcaddie', 'gates'), {recursive: true});
    fs.mkdirSync(path.join(root, 'docs'));
    for (const writable of [
      ['nowhere'],
      ['..'],
      ['.'],
      [''],
      ['.lilcaddie/gates'],
      [path.join(root, 'docs')],
    ]) {
      expect([
        writable,
        refused(() => args({repository: 'read', writable})),
      ]).toEqual([writable, true]);
    }
    expect(refused(() => args({writable: ['docs']}))).toBe(true);
  });

  it('finds the folders lilcaddie writes from where its artifacts go, and makes them', () => {
    const artifact = (name: string, output: unknown): void => {
      fs.mkdirSync(path.join(root, '.lilcaddie', 'artifacts'), {
        recursive: true,
      });
      fs.writeFileSync(
        path.join(root, '.lilcaddie', 'artifacts', `${name}.json`),
        JSON.stringify({output, template: `${name}.md`})
      );
    };
    expect(sandboxWritableFolders(root)).toEqual([]);

    artifact('report', '.lilcaddie/reports/{{run.id}}.md');
    artifact('adr', 'docs/adr/{{run.id}}-{{outputs.title}}.md');
    artifact('by-loop', 'docs/runs/{{run.loop}}/report.md');
    artifact('at-root', 'REPORT.md');
    artifact('outside', '../elsewhere/{{run.id}}.md');
    artifact('hook', '.claude/commands/{{run.id}}.md');
    artifact('gate', '.lilcaddie/gates/{{run.id}}.mjs');
    artifact('broken', 7);
    fs.writeFileSync(
      path.join(root, '.lilcaddie', 'artifacts', 'bad.json'),
      '{'
    );

    const folders = sandboxWritableFolders(root);

    expect(folders).toEqual(['.lilcaddie/reports', 'docs/adr', 'docs/runs']);
    for (const folder of folders) {
      expect(fs.statSync(path.join(root, folder)).isDirectory()).toBe(true);
    }
    expect(fs.existsSync(path.join(root, '.claude'))).toBe(false);
    expect(() => args({repository: 'read', writable: folders})).not.toThrow();
  });
});

describe('a run that is watched', () => {
  it('is named, labelled, and left for its output to be read when it exits', () => {
    const list = args({name: 'lilcaddie-run-t'});

    expect(valuesOf(list, '--name')).toEqual(['lilcaddie-run-t']);
    expect(valuesOf(list, '--label')).toEqual([SANDBOX_RUN_LABEL]);
    expect(list).not.toContain('--rm');
    expect(args()).toContain('--rm');
    expect(refused(() => args({name: 'a b'}))).toBe(true);
    expect(
      refused(() => args({name: 'lilcaddie-run-t', detach: {name: 'helper'}}))
    ).toBe(true);
  });

  it('is idle once it has used next to no processor for the whole limit', () => {
    const idle = idleWatch(60_000);

    expect(idle(0.2, 0)).toBe(false);
    expect(idle(0.0, 30_000)).toBe(false);
    expect(idle(0.4, 60_000)).toBe(true);
  });

  it('starts counting again whenever it works, or cannot be measured', () => {
    const idle = idleWatch(60_000);

    expect(idle(0, 0)).toBe(false);
    expect(idle(35.5, 30_000)).toBe(false);
    expect(idle(0, 60_000)).toBe(false);
    expect(idle(null, 90_000)).toBe(false);
    expect(idle(Number.NaN, 100_000)).toBe(false);
    expect(idle(0, 120_000)).toBe(false);
    expect(idle(0, 179_999)).toBe(false);
    expect(idle(0, 180_000)).toBe(true);
  });

  it('has what it printed kept in the person’s directory, the newest twenty to a repository', () => {
    const stampOf = (n: number): string =>
      `2026-11-30t00-00-${String(n).padStart(2, '0')}-000z`;
    const other = path.join(root, 'other');
    const kept = keepSandboxLog(other, stampOf(0), 'another repository');
    let last = '';
    for (let n = 0; n < 23; n++) {
      last = keepSandboxLog(root, stampOf(n), `run ${n}`);
    }

    expect(last.startsWith(path.join(home, '.lilcaddie', 'logs'))).toBe(true);
    expect(fs.readFileSync(last, 'utf8')).toBe('run 22');
    const logs = fs.readdirSync(path.dirname(last));
    expect(logs).toHaveLength(21);
    expect(fs.existsSync(kept)).toBe(true);
    expect(logs.some(name => name.endsWith(`${stampOf(2)}.log`))).toBe(false);
    expect(logs.some(name => name.endsWith(`${stampOf(3)}.log`))).toBe(true);
  });
});

describe('what a run printed', () => {
  it('is kept for a run nobody watched, and not for a session at a terminal', () => {
    expect(sandboxKeepsLog({})).toBe(true);
    expect(sandboxKeepsLog({terminal: false})).toBe(true);
    expect(sandboxKeepsLog({terminal: true})).toBe(false);
  });
});

describe('what waits on a person in the sandbox’s record', () => {
  const status = (run: unknown, decisions: readonly unknown[] = []): string =>
    JSON.stringify({schema: 'x', run, pendingDecisions: decisions});

  it('asks only where there is a record, so that looking makes none', () => {
    const [shell, flag, script] = sandboxWaitingCommand();
    expect([shell, flag]).toEqual(['sh', '-c']);
    expect(script).toBe(
      '[ -f "$LILCADDIE_DB" ] || exit 0\nexec lilcaddie status --json'
    );
  });

  it('names a run that stopped for a person, with why, on one line', () => {
    expect(
      sandboxWaiting(
        status({
          id: 'r_1',
          loop: 'careful',
          status: 'escalated',
          reason: 'needs human\napproval',
        })
      )
    ).toEqual([
      'run r_1 (careful) has stopped and waits for you: needs human ↵ approval',
    ]);
    expect(
      sandboxWaiting(
        status({id: 'r_2', loop: 'careful', status: 'paused', reason: null})
      )
    ).toEqual(['run r_2 (careful) is paused']);
  });

  it('counts decisions not yet approved, with or without a waiting run', () => {
    expect(
      sandboxWaiting(
        status({id: 'r_1', loop: 'l', status: 'active', reason: null}, [
          {id: 'd_1'},
          {id: 'd_2'},
        ])
      )
    ).toEqual(["2 decision(s) of the agent's wait for your approval"]);
  });

  it('says nothing for a run at work or ended, no record, or an answer that is not lilcaddie’s', () => {
    for (const printed of [
      status(null),
      status({id: 'r_1', loop: 'l', status: 'active', reason: null}),
      status({id: 'r_1', loop: 'l', status: 'completed', reason: null}),
      '',
      'not json',
      '{"run": {"id": 7}}',
      '[]',
    ]) {
      expect(sandboxWaiting(printed)).toEqual([]);
    }
  });

  it('cuts a reason that runs on', () => {
    const [line] = sandboxWaiting(
      status({
        id: 'r_1',
        loop: 'l',
        status: 'escalated',
        reason: 'x'.repeat(5000),
      })
    );
    expect(line?.length).toBeLessThan(400);
  });
});

describe('the container that asks the sandbox’s record what waits', () => {
  const asked = (): string =>
    sandboxWaitingArgs({
      root,
      user: USER,
      image: 'lilcaddie-sandbox:local',
    }).join(' ');

  it('reads the record in the sandbox’s volume, as the person, and ends with the question', () => {
    expect(asked()).toMatch(
      /type=volume,source=lilcaddie-state-[0-9a-f]{16},target=\/lilcaddie-state/
    );
    expect(asked()).toContain(`--env ${ENV.sandboxHuman}=1`);
    expect(
      asked().endsWith(
        `lilcaddie-sandbox:local ${sandboxWaitingCommand().join(' ')}`
      )
    ).toBe(true);
  });

  it('has no network, no home of the person’s and none of their keys', () => {
    expect(asked()).toContain('--network none');
    expect(asked()).not.toContain('lilcaddie-sandbox-home');
    expect(asked()).not.toMatch(/API_KEY|_TOKEN/);
  });
});
