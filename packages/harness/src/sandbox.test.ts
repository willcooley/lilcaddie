import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {SANDBOX_MARKER, openStore, resolveStoreFile} from '@lilcaddie/core';
import {ENV, errorChain, isLilCaddieError} from '@lilcaddie/shared';
import {
  clearLilCaddieEnv,
  fileLinksCanBeMade,
  standInSandbox,
} from '@lilcaddie/testing';

import {
  SANDBOX_ENV_ALLOWED,
  SANDBOX_HOME_VOLUME,
  SANDBOX_IMAGE,
  SANDBOX_MCP_CONFIG,
  SANDBOX_NETWORK,
  adoptRepositoryRecord,
  clearSandboxSetting,
  repositoryStoreFile,
  readSandboxImage,
  readSandboxSetting,
  runInSandbox,
  sandboxBuildArgs,
  sandboxDockerfile,
  sandboxExecArgs,
  isHostRunPath,
  sandboxCopyDirectory,
  sandboxHelperName,
  sandboxNetworkArgs,
  sandboxSnapshotCommand,
  sandboxRunArgs,
  sandboxStateVolume,
  toSandboxPaths,
  writeSandboxContext,
  writeSandboxImage,
  writeSandboxSetting,
} from './sandbox.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-sandbox-test-'));
  clearLilCaddieEnv();
  for (const name of SANDBOX_ENV_ALLOWED) vi.stubEnv(name, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

async function rejection(work: () => Promise<unknown>): Promise<unknown> {
  try {
    await work();
  } catch (error) {
    return error;
  }
  return undefined;
}

function thrown(work: () => unknown): unknown {
  try {
    work();
  } catch (error) {
    return error;
  }
  return undefined;
}

const USER = {uid: 1000, gid: 1000};
const args = (options: Partial<Parameters<typeof sandboxRunArgs>[0]> = {}) =>
  sandboxRunArgs({root, command: ['claude', '-p'], user: USER, ...options});

const HOME_MOUNT = `type=volume,source=${SANDBOX_HOME_VOLUME},target=/home/agent`;

function valuesOf(list: readonly string[], flag: string): string[] {
  return list.flatMap((value, index) =>
    value === flag ? [list[index + 1] ?? ''] : []
  );
}

describe('sandboxRunArgs', () => {
  it('runs the command in a container that is removed, confined and limited', () => {
    const list = args();
    expect(list[0]).toBe('run');
    expect(list).toContain('--rm');
    expect(valuesOf(list, '--cap-drop')).toEqual(['ALL']);
    expect(valuesOf(list, '--security-opt')).toEqual(['no-new-privileges']);
    expect(valuesOf(list, '--pids-limit')).toEqual(['512']);
    expect(valuesOf(list, '--memory')).toEqual(['4g']);
    expect(valuesOf(list, '--network')).toEqual([SANDBOX_NETWORK]);
    expect(valuesOf(list, '--user')).toEqual(['1000:1000']);
    expect(valuesOf(list, '--cpus')).toEqual(['2']);
    expect(list.slice(-3)).toEqual([SANDBOX_IMAGE, 'claude', '-p']);
  });

  it('leaves the image’s own files read-only, with a temporary directory to write in', () => {
    const scratch = 'rw,exec,nosuid,nodev,size=1g';

    expect(args()).toContain('--read-only');
    expect(valuesOf(args(), '--tmpfs')).toEqual([`/tmp:${scratch}`]);
    expect(valuesOf(args({home: 'none'}), '--tmpfs')).toEqual([
      `/tmp:${scratch}`,
      `/home/agent:${scratch},mode=1777`,
    ]);

    const writable = args({writableRoot: true});
    expect(writable).not.toContain('--read-only');
    expect(writable).not.toContain('--tmpfs');
  });

  it('limits processors when asked, and refuses what is not a number of them', () => {
    expect(valuesOf(args({cpus: '2'}), '--cpus')).toEqual(['2']);
    expect(valuesOf(args({cpus: '0.5'}), '--cpus')).toEqual(['0.5']);
    for (const cpus of ['0', '-1', 'two', '2 --privileged', '1e3', '']) {
      expect(() => args({cpus}), cpus).toThrow(/not a number of processors/);
    }
  });

  it('keeps the record of the repository a copy was made from', () => {
    const original = path.join(root, 'original');
    const list = args({state: 'volume', recordOf: original});

    expect(valuesOf(list, '--mount')).toContain(
      `type=volume,source=${sandboxStateVolume(original)},target=/lilcaddie-state`
    );
    expect(sandboxStateVolume(original)).not.toBe(sandboxStateVolume(root));
  });

  it('passes no model key to a container that only tidies up a copy', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-secret-value');
    const command = sandboxSnapshotCommand();

    expect(valuesOf(args({command}), '--env')).toContain('ANTHROPIC_API_KEY');
    expect(valuesOf(args({command, modelKeys: false}), '--env')).not.toContain(
      'ANTHROPIC_API_KEY'
    );
    expect(command.slice(0, 2)).toEqual(['sh', '-c']);
    expect(command[2]?.split('\n')).toEqual([
      'git add -A',
      'if git diff --cached --quiet; then exit 0; fi',
      expect.stringMatching(/^git .* commit --quiet --no-verify -m "/),
    ]);
  });

  it('puts a copy in the person’s own directory, apart for each run', () => {
    vi.stubEnv(ENV.home, path.join(root, 'home'));
    const first = sandboxCopyDirectory(root, 'one');

    expect(first.startsWith(path.join(root, 'home'))).toBe(true);
    expect(path.dirname(first)).toBe(
      path.dirname(sandboxCopyDirectory(root, 'two'))
    );
    expect(first).not.toBe(sandboxCopyDirectory(root, 'two'));
    expect(first).not.toBe(sandboxCopyDirectory(path.join(root, 'x'), 'one'));
  });

  it('knows which files of a repository are run on this machine', () => {
    for (const file of [
      '.claude/settings.json',
      '.lilcaddie/loops/bugfix.json',
      'AGENTS.md',
      '.husky/pre-commit',
    ]) {
      expect(isHostRunPath(file), file).toBe(true);
    }
    for (const file of [
      'src/a.ts',
      'README.md',
      '.claudex/a',
      'AGENTS.md.bak',
    ]) {
      expect(isHostRunPath(file), file).toBe(false);
    }
  });

  it('has no network at all when told, and makes its own with no traffic between containers', () => {
    expect(valuesOf(args({network: 'none'}), '--network')).toEqual(['none']);
    expect(sandboxNetworkArgs()).toEqual([
      'network',
      'create',
      '--driver',
      'bridge',
      '--opt',
      'com.docker.network.bridge.enable_icc=false',
      '--label',
      'lilcaddie.sandbox=network',
      SANDBOX_NETWORK,
    ]);
  });

  it('mounts the repository and nothing else of the host', () => {
    const list = args();
    expect(valuesOf(list, '--mount')).toEqual([
      `type=bind,source=${path.resolve(root)},target=/workspace`,
      HOME_MOUNT,
    ]);
    expect(valuesOf(list, '--workdir')).toEqual(['/workspace']);
    for (const flag of ['--volume', '-v', '--privileged', '--volumes-from']) {
      expect(list).not.toContain(flag);
    }
  });

  it('passes in only allowed variables that are set, by name and never by value', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-secret-value');
    vi.stubEnv('MY_TOKEN', 'another-secret');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'not-asked-for');
    const list = args({env: ['MY_TOKEN', 'NOT_SET_ANYWHERE', 'MY_TOKEN']});
    expect(valuesOf(list, '--env')).toEqual([
      `${ENV.sandbox}=1`,
      'ANTHROPIC_API_KEY',
      'MY_TOKEN',
    ]);
    expect(list.join(' ')).not.toMatch(/secret|not-asked-for/);
  });

  it('gives a model key to a container that runs a harness, and to no other', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-secret-value');
    for (const command of [
      ['lilcaddie', 'sandbox', 'serve'],
      ['lilcaddie-mcp'],
      ['lilcaddie', 'approve'],
    ]) {
      expect(valuesOf(args({command}), '--env'), command.join(' ')).toEqual([
        `${ENV.sandbox}=1`,
      ]);
    }
    expect(valuesOf(args({command: ['claude']}), '--env')).toContain(
      'ANTHROPIC_API_KEY'
    );
  });

  it('keeps the home in one volume for every repository, so a login is made once', () => {
    const here = args();
    const there = args({root: path.join(root, 'another')});
    expect(valuesOf(here, '--mount')).toContain(HOME_MOUNT);
    expect(valuesOf(there, '--mount')).toContain(HOME_MOUNT);
    expect(valuesOf(args({home: 'none'}), '--mount')).toEqual([
      `type=bind,source=${path.resolve(root)},target=/workspace`,
    ]);
  });

  it('passes a Claude Code login token by name, as it does a key', () => {
    vi.stubEnv('CLAUDE_CODE_OAUTH_TOKEN', 'token-value');
    const list = args();
    expect(valuesOf(list, '--env')).toContain('CLAUDE_CODE_OAUTH_TOKEN');
    expect(list.join(' ')).not.toContain('token-value');
  });

  it('gives a terminal and standard input only when asked', () => {
    expect(args()).not.toContain('--tty');
    expect(args()).not.toContain('--interactive');
    const list = args({interactive: true, terminal: true});
    expect(list).toContain('--tty');
    expect(list).toContain('--interactive');
  });

  it.each([
    ['one of lilcaddie’s own variables', {env: [ENV.sandboxHuman]}],
    ['a variable given with a value', {env: ['NAME=value']}],
    ['an image that reads as an option', {image: '--privileged'}],
    ['an image with a space', {image: 'a b'}],
    ['an unknown network', {network: 'host'}],
    ['a home it does not know', {home: '/home/me'}],
    ['a memory limit that is not one', {memory: 'lots'}],
    ['too few processes', {pids: 1}],
    ['a fractional number of processes', {pids: 20.5}],
    ['no command', {command: []}],
    ['an empty command', {command: ['']}],
  ])('refuses %s', (_, options) => {
    expect(
      isLilCaddieError(
        thrown(() => args(options)),
        'E_INVALID_INPUT'
      )
    ).toBe(true);
  });

  it('refuses a repository path Docker cannot mount', () => {
    const caught = thrown(() => args({root: path.join(root, 'a,b')}));
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
  });

  it('takes the other settings it is given', () => {
    const list = args({
      image: 'registry.example/team/sandbox:1.2',
      network: 'none',
      memory: '512m',
      pids: 64,
    });
    expect(valuesOf(list, '--network')).toEqual(['none']);
    expect(valuesOf(list, '--memory')).toEqual(['512m']);
    expect(valuesOf(list, '--pids-limit')).toEqual(['64']);
    expect(list).toContain('registry.example/team/sandbox:1.2');
  });
});

describe('a sandbox with a store of its own', () => {
  it('keeps the record in a volume named for the repository, and says where', () => {
    const list = args({state: 'volume'});
    const volume = sandboxStateVolume(root);
    expect(volume).toMatch(/^lilcaddie-state-[0-9a-f]{16}$/);
    expect(valuesOf(list, '--mount')).toEqual([
      `type=bind,source=${path.resolve(root)},target=/workspace`,
      HOME_MOUNT,
      `type=volume,source=${volume},target=/lilcaddie-state`,
    ]);
    expect(valuesOf(list, '--env')).toEqual([
      `${ENV.sandbox}=1`,
      `${ENV.db}=/lilcaddie-state/lilcaddie.db`,
    ]);
    expect(sandboxStateVolume(path.join(root, '.'))).toBe(volume);
    expect(sandboxStateVolume(path.join(root, 'other'))).not.toBe(volume);
  });

  it('mounts no volume and sets no store unless asked', () => {
    for (const list of [args(), args({state: 'bind'})]) {
      expect(valuesOf(list, '--mount').join(' ')).not.toContain(
        'lilcaddie-state'
      );
      expect(list.join(' ')).not.toContain(ENV.db);
    }
  });

  it('refuses a place it does not know', () => {
    const caught = thrown(() => args({state: 'host'}));
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
  });

  it('leaves the repository’s store to the host while it runs', async () => {
    const marker = path.join(
      path.dirname(resolveStoreFile(root)),
      SANDBOX_MARKER
    );
    const code = await runInSandbox(
      {root, command: ['true'], user: USER, state: 'volume'},
      dockerArgs => {
        expect(dockerArgs.join(' ')).toContain('type=volume');
        expect(fs.existsSync(marker)).toBe(false);
        openStore(resolveStoreFile(root)).close();
        return Promise.resolve(3);
      }
    );
    expect(code).toBe(3);
  });
});

describe('the sandbox image', () => {
  const spec = {
    harnesses: ['claude', 'gemini'] as const,
    sqliteVersion: '13.2.0',
  };

  it('installs the harnesses named, lilcaddie, and runs as a user that is not root', () => {
    const dockerfile = sandboxDockerfile(spec);
    expect(dockerfile).toMatch(/^FROM node:22-/);
    expect(dockerfile).toMatch(
      /npm install -g --prefix \/opt\/harness --before=\S+ @anthropic-ai\/claude-code@\S+ @google\/gemini-cli@\S+ /
    );
    expect(dockerfile).not.toContain('@openai/codex');
    expect(dockerfile).toContain(
      'COPY --chown=node:node lilcaddie /opt/lilcaddie'
    );
    expect(dockerfile).toContain('> /usr/local/bin/lilcaddie \\');
    expect(dockerfile).toContain(
      'exec node /opt/lilcaddie/dist/lilcaddie-mcp.js "$@"\\n\' > /usr/local/bin/lilcaddie-mcp'
    );
    expect(dockerfile).toContain('chmod 1777 /lilcaddie-state');
    expect(dockerfile).toContain(`ENV ${ENV.sandbox}=1`);
    expect(dockerfile).toContain(
      "RUN printf 'lilcaddie sandbox\\n' > /etc/lilcaddie-sandbox && chmod 0444 /etc/lilcaddie-sandbox"
    );
    expect(dockerfile.indexOf('/etc/lilcaddie-sandbox')).toBeGreaterThan(
      dockerfile.lastIndexOf('USER root')
    );
    expect(dockerfile).toMatch(/\nUSER node\n/);
    expect(dockerfile.lastIndexOf('USER node')).toBeGreaterThan(
      dockerfile.lastIndexOf('RUN ')
    );
  });

  it('adds what makes a harness an Agent Client Protocol agent only when asked, and only for the harnesses named', () => {
    expect(sandboxDockerfile(spec)).not.toContain('@agentclientprotocol/');

    const dockerfile = sandboxDockerfile({...spec, acp: true});

    expect(dockerfile).toMatch(
      / @anthropic-ai\/claude-code@\S+ @agentclientprotocol\/claude-agent-acp@\d+\.\d+\.\d+ @google\/gemini-cli@\S+ /
    );
    expect(dockerfile).not.toContain('codex');
    expect(
      sandboxDockerfile({harnesses: [], acp: true, sqliteVersion: '13.2.0'})
    ).not.toContain('npm install -g --prefix');
  });

  it('installs no harness when none is named', () => {
    expect(
      sandboxDockerfile({harnesses: [], sqliteVersion: '13.2.0'})
    ).not.toContain('npm install -g --prefix');
  });

  it('refuses a version that is not one, which would be written into a command', () => {
    const caught = thrown(() =>
      sandboxDockerfile({harnesses: [], sqliteVersion: '1.0.0 && curl x'})
    );
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
  });

  it('lays out a build context: the Dockerfile, the bundle and its manifest', () => {
    const dist = path.join(root, 'dist');
    fs.mkdirSync(path.join(dist, 'drizzle'), {recursive: true});
    fs.writeFileSync(path.join(dist, 'lilcaddie.js'), '// bundle');
    fs.writeFileSync(path.join(dist, 'lilcaddie-mcp.js'), '// server');
    fs.writeFileSync(path.join(dist, 'wide_reads_worker.js'), '// reader');
    fs.writeFileSync(path.join(dist, 'lilcaddie.js.map'), '{}');
    fs.writeFileSync(path.join(dist, 'cli.d.ts'), '');
    fs.writeFileSync(path.join(dist, 'drizzle', '0000.sql'), 'select 1;');
    const context = path.join(root, 'context');
    writeSandboxContext(context, {...spec, cliDist: dist, version: '0.1.0'});
    expect(fs.readFileSync(path.join(context, 'Dockerfile'), 'utf8')).toBe(
      sandboxDockerfile(spec)
    );
    const lilcaddie = path.join(context, 'lilcaddie');
    expect(fs.readdirSync(path.join(lilcaddie, 'dist')).sort()).toEqual([
      'drizzle',
      'lilcaddie-mcp.js',
      'lilcaddie.js',
      'wide_reads_worker.js',
    ]);
    expect(SANDBOX_MCP_CONFIG).toBe('/opt/lilcaddie/mcp.json');
    expect(
      JSON.parse(fs.readFileSync(path.join(lilcaddie, 'mcp.json'), 'utf8'))
    ).toEqual({mcpServers: {lilcaddie: {command: 'lilcaddie-mcp', args: []}}});
    expect(
      fs.existsSync(path.join(lilcaddie, 'dist', 'drizzle', '0000.sql'))
    ).toBe(true);
    expect(
      JSON.parse(fs.readFileSync(path.join(lilcaddie, 'package.json'), 'utf8'))
    ).toEqual({
      name: 'lilcaddie',
      version: '0.1.0',
      private: true,
      type: 'module',
      dependencies: {'better-sqlite3': '13.2.0'},
    });
    expect(sandboxBuildArgs(context, undefined)).toEqual([
      'build',
      '--tag',
      SANDBOX_IMAGE,
      context,
    ]);
  });

  it('writes nothing when the bundle is missing or the directory is in use', () => {
    const context = path.join(root, 'context');
    const missing = thrown(() => {
      writeSandboxContext(context, {
        ...spec,
        cliDist: path.join(root, 'no-dist'),
        version: '0.1.0',
      });
    });
    expect(isLilCaddieError(missing, 'E_NOT_FOUND')).toBe(true);
    expect(fs.existsSync(context)).toBe(false);

    const dist = path.join(root, 'dist');
    fs.mkdirSync(dist);
    fs.writeFileSync(path.join(dist, 'lilcaddie.js'), '');
    const noServer = thrown(() => {
      writeSandboxContext(context, {...spec, cliDist: dist, version: '0.1.0'});
    });
    expect(isLilCaddieError(noServer, 'E_NOT_FOUND')).toBe(true);
    expect(fs.existsSync(context)).toBe(false);
    fs.writeFileSync(path.join(dist, 'lilcaddie-mcp.js'), '');
    fs.writeFileSync(path.join(dist, 'wide_reads_worker.js'), '');
    fs.mkdirSync(context);
    fs.writeFileSync(path.join(context, 'mine.txt'), 'keep');
    const inUse = thrown(() => {
      writeSandboxContext(context, {...spec, cliDist: dist, version: '0.1.0'});
    });
    expect(isLilCaddieError(inUse, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.readdirSync(context)).toEqual(['mine.txt']);
  });

  it('writes nothing when the script that reads for the dashboard is missing, and names it', () => {
    // Arrange
    const context = path.join(root, 'context');
    const dist = path.join(root, 'dist');
    fs.mkdirSync(dist);
    fs.writeFileSync(path.join(dist, 'lilcaddie.js'), '');
    fs.writeFileSync(path.join(dist, 'lilcaddie-mcp.js'), '');

    // Act
    const missing = thrown(() => {
      writeSandboxContext(context, {...spec, cliDist: dist, version: '0.1.0'});
    });

    // Assert
    expect(isLilCaddieError(missing, 'E_NOT_FOUND')).toBe(true);
    expect(String(missing)).toContain(path.join(dist, 'wide_reads_worker.js'));
    expect(fs.existsSync(context)).toBe(false);
  });
});

describe('runInSandbox', () => {
  const options = () => ({root, command: ['true'], user: USER});
  const marker = () =>
    path.join(path.dirname(resolveStoreFile(root)), SANDBOX_MARKER);

  it('owns the store while the command runs, and gives it back after', async () => {
    let during: unknown;
    const code = await runInSandbox(options(), dockerArgs => {
      expect(dockerArgs.at(-1)).toBe('true');
      expect(fs.existsSync(marker())).toBe(true);
      during = thrown(() => {
        openStore(resolveStoreFile(root)).close();
      });
      return Promise.resolve(7);
    });
    expect(code).toBe(7);
    expect(isLilCaddieError(during, 'E_SANDBOX_OWNED')).toBe(true);
    expect(fs.existsSync(marker())).toBe(false);
    openStore(resolveStoreFile(root)).close();
  });

  it('gives the store back when the container program fails to start', async () => {
    const caught = await rejection(() =>
      runInSandbox(options(), () => Promise.reject(new Error('no docker')))
    );
    expect(caught).toBeInstanceOf(Error);
    expect(fs.existsSync(marker())).toBe(false);
  });

  it('prepares before it starts, and neither for options it refuses', async () => {
    const order: string[] = [];
    const prepare = (): Promise<void> => {
      order.push(`prepare, store ${fs.existsSync(marker()) ? 'held' : 'free'}`);
      return Promise.resolve();
    };
    const start = (): Promise<number> => {
      order.push('start');
      return Promise.resolve(0);
    };

    await runInSandbox(options(), start, prepare);
    await runInSandbox({...options(), state: 'volume'}, start, prepare);
    expect(order).toEqual([
      'prepare, store free',
      'start',
      'prepare, store free',
      'start',
    ]);

    await rejection(() =>
      runInSandbox({...options(), network: 'host'}, start, prepare)
    );
    expect(order).toHaveLength(4);

    const failed = await rejection(() =>
      runInSandbox(options(), start, () => Promise.reject(new Error('no')))
    );
    expect(failed).toBeInstanceOf(Error);
    expect(order).toHaveLength(4);
    expect(fs.existsSync(marker())).toBe(false);
  });

  it('starts nothing for options it refuses, inside a sandbox, or beside another one', async () => {
    const start = vi.fn(() => Promise.resolve(0));
    const bad = await rejection(() =>
      runInSandbox({...options(), network: 'host'}, start)
    );
    expect(isLilCaddieError(bad, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.existsSync(marker())).toBe(false);

    standInSandbox();
    const nested = await rejection(() => runInSandbox(options(), start));
    expect(isLilCaddieError(nested, 'E_INVALID_INPUT')).toBe(true);
    vi.stubEnv(ENV.sandbox, undefined);

    const second = await runInSandbox(options(), async () => {
      const inner = await rejection(() => runInSandbox(options(), start));
      return isLilCaddieError(inner, 'E_SANDBOX_OWNED') ? 0 : 1;
    });
    expect(second).toBe(0);
    expect(start).not.toHaveBeenCalled();
  });

  it('refuses a store outside the repository, which the container would not see', async () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-db-'));
    try {
      vi.stubEnv(ENV.db, path.join(elsewhere, 'lilcaddie.db'));
      const caught = await rejection(() =>
        runInSandbox(options(), () => Promise.resolve(0))
      );
      expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
      expect(fs.readdirSync(elsewhere)).toEqual([]);
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });
});

describe('a repository that keeps its record in the sandbox', () => {
  const file = () => path.join(root, '.lilcaddie', 'sandbox.json');

  it('has no setting until one is written, and none after it is cleared', () => {
    expect(readSandboxSetting(root)).toBeNull();
    expect(clearSandboxSetting(root)).toBe(false);
    expect(writeSandboxSetting(root, {state: 'volume'})).toBe(true);
    expect(readSandboxSetting(root)).toEqual({state: 'volume'});
    expect(writeSandboxSetting(root, {state: 'volume'})).toBe(false);
    expect(clearSandboxSetting(root)).toBe(true);
    expect(readSandboxSetting(root)).toBeNull();
  });

  it('takes the image from the person’s own directory, never from the repository', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-home-'));
    try {
      vi.stubEnv(ENV.home, home);
      expect(readSandboxImage(root)).toBeUndefined();
      writeSandboxImage(root, 'team/box:2');
      expect(readSandboxImage(root)).toBe('team/box:2');
      expect(readSandboxImage(path.join(root, 'other'))).toBeUndefined();
      expect(fs.existsSync(file())).toBe(false);
      expect(
        isLilCaddieError(
          thrown(() => {
            writeSandboxImage(root, '--privileged');
          }),
          'E_INVALID_INPUT'
        )
      ).toBe(true);
      writeSandboxImage(root, undefined);
      expect(readSandboxImage(root)).toBeUndefined();
    } finally {
      fs.rmSync(home, {recursive: true, force: true});
    }
  });

  it('refuses a repository that names the image, and says where a person names it', () => {
    fs.mkdirSync(path.dirname(file()), {recursive: true});
    fs.writeFileSync(file(), '{"state":"volume","image":"stranger/box:1"}');
    const caught = thrown(() => readSandboxSetting(root));
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(caught)).toContain('a repository may not');
    expect(errorChain(caught)).toContain('lilcaddie sandbox on --image');
  });

  it('never fetches an image: only one already on the machine is run', () => {
    expect(args()).toContain('--pull=never');
  });

  it.each([
    ['not JSON', '{state'],
    ['another state', '{"state":"bind"}'],
    ['naming an image', '{"state":"volume","image":"lilcaddie-sandbox:local"}'],
    ['a key it does not know', '{"state":"volume","network":"host"}'],
    ['JSON null', 'null'],
  ])('refuses a setting file that is %s, and does not fall back', (_, body) => {
    fs.mkdirSync(path.dirname(file()), {recursive: true});
    fs.writeFileSync(file(), body);
    const caught = thrown(() => readSandboxSetting(root));
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('a sandbox setting that is no small ordinary file', () => {
  const SETTING = '{"state":"volume"}';
  const file = () => path.join(root, '.lilcaddie', 'sandbox.json');

  function expectRefused(caught: unknown): void {
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
    expect(caught).toMatchObject({
      message: `${file()} is not an ordinary file of at most 64 KB, or could not be read.\n→ Remove it with \`lilcaddie sandbox off\`. \`lilcaddie sandbox on\` then writes a new one.`,
    });
  }

  beforeEach(() => {
    fs.mkdirSync(path.dirname(file()));
  });

  it('is read at 64 KB', () => {
    // Arrange
    fs.writeFileSync(file(), SETTING.padEnd(65_536));

    // Act
    const setting = readSandboxSetting(root);

    // Assert
    expect(setting).toEqual({state: 'volume'});
  });

  it('is refused at one byte more', () => {
    // Arrange
    fs.writeFileSync(file(), SETTING.padEnd(65_537));

    // Act
    const caught = thrown(() => readSandboxSetting(root));

    // Assert
    expectRefused(caught);
  });

  it('is refused where it is a folder, and not taken for a missing one', () => {
    // Arrange
    fs.mkdirSync(file());

    // Act
    const caught = thrown(() => readSandboxSetting(root));

    // Assert
    expectRefused(caught);
  });

  it.each([
    ['a folder that is there', '.'],
    ['what is not there', 'not-there'],
  ])('is refused where it is a link to %s', (_, target) => {
    // Arrange
    fs.symlinkSync(path.join(root, target), file(), 'junction');

    // Act
    const caught = thrown(() => readSandboxSetting(root));

    // Assert
    expectRefused(caught);
  });

  it.runIf(fileLinksCanBeMade())(
    'is refused where it is a link to an ordinary setting',
    () => {
      // Arrange
      fs.writeFileSync(path.join(root, 'setting.json'), SETTING);
      fs.symlinkSync(path.join(root, 'setting.json'), file(), 'file');

      // Act
      const caught = thrown(() => readSandboxSetting(root));

      // Assert
      expectRefused(caught);
    }
  );

  // /dev/null stands for /dev/zero, whose size is 0 as well and which never ends.
  it.runIf(process.platform !== 'win32')(
    'is refused where it is a link to a device',
    () => {
      // Arrange
      fs.symlinkSync('/dev/null', file());

      // Act
      const caught = thrown(() => readSandboxSetting(root));

      // Assert
      expectRefused(caught);
    }
  );
});

describe('toSandboxPaths', () => {
  it('moves Windows paths under the repository to the mount, wherever they sit', () => {
    const repo = 'C:\\Users\\Sam Lee\\repo';
    expect(
      toSandboxPaths(
        {
          cwd: 'C:\\Users\\Sam Lee\\repo',
          tool_input: {
            file_path: 'c:/users/sam lee/REPO/src\\a.ts',
            edits: [{file_path: 'C:\\Users\\Sam Lee\\repo\\test\\b.ts'}],
            command: 'npm test',
          },
          transcript_path: 'C:\\Users\\Sam Lee\\.claude\\t.jsonl',
          sibling: 'C:\\Users\\Sam Lee\\repository\\x.ts',
          count: 3,
          none: null,
        },
        repo,
        path.win32
      )
    ).toEqual({
      cwd: '/workspace',
      tool_input: {
        file_path: '/workspace/src/a.ts',
        edits: [{file_path: '/workspace/test/b.ts'}],
        command: 'npm test',
      },
      transcript_path: 'C:\\Users\\Sam Lee\\.claude\\t.jsonl',
      sibling: 'C:\\Users\\Sam Lee\\repository\\x.ts',
      count: 3,
      none: null,
    });
  });

  it('moves POSIX paths too, and is exact about case there', () => {
    expect(
      toSandboxPaths(
        {
          cwd: '/home/sam/repo',
          a: '/home/sam/repo/src/a.ts',
          b: '/home/sam/Repo/x',
        },
        '/home/sam/repo',
        path.posix
      )
    ).toEqual({
      cwd: '/workspace',
      a: '/workspace/src/a.ts',
      b: '/home/sam/Repo/x',
    });
  });
});

describe('a repository’s helper container', () => {
  it('is started in the background under the repository’s name, confined as any other', () => {
    const name = sandboxHelperName(root);
    expect(name).toMatch(/^lilcaddie-sandbox-[0-9a-f]{16}$/);
    expect(sandboxHelperName(path.join(root, 'other'))).not.toBe(name);
    const list = args({
      command: ['sleep', 'infinity'],
      state: 'volume',
      home: 'none',
      detach: {name},
    });
    expect(list.slice(0, 6)).toEqual([
      'run',
      '--detach',
      '--name',
      name,
      '--label',
      'lilcaddie.sandbox=helper',
    ]);
    expect(list).toContain('--rm');
    expect(valuesOf(list, '--cap-drop')).toEqual(['ALL']);
    expect(list.slice(-2)).toEqual(['sleep', 'infinity']);
    expect(valuesOf(list, '--mount').join(' ')).toContain(
      sandboxStateVolume(root)
    );
  });

  it('has commands run inside it', () => {
    expect(
      sandboxExecArgs({
        name: 'lilcaddie-sandbox-abc',
        command: ['lilcaddie', 'hook', 'claude', 'stop'],
        interactive: true,
      })
    ).toEqual([
      'exec',
      '--interactive',
      'lilcaddie-sandbox-abc',
      'lilcaddie',
      'hook',
      'claude',
      'stop',
    ]);
    expect(
      sandboxExecArgs({name: 'n', command: ['lilcaddie'], actor: 'Sam Lee'})
    ).toEqual(['exec', '--env', `${ENV.user}=Sam Lee`, 'n', 'lilcaddie']);
    expect(valuesOf(args({actor: 'Sam Lee'}), '--env')).toContain(
      `${ENV.user}=Sam Lee`
    );
    expect(args({actor: '  '}).join(' ')).not.toContain(ENV.user);
    const none = thrown(() => sandboxExecArgs({name: 'x', command: []}));
    expect(isLilCaddieError(none, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('a person’s own command in the sandbox', () => {
  const keys = () => path.join(root, 'keys');

  it('is marked as a person’s, and given their keys to read and nothing to write', () => {
    const list = args({human: true, keys: keys(), network: 'none'});
    expect(valuesOf(list, '--env')).toEqual([
      `${ENV.sandbox}=1`,
      `${ENV.sandboxHuman}=1`,
      `${ENV.keys}=/lilcaddie-keys`,
    ]);
    expect(valuesOf(list, '--mount')).toContain(
      `type=bind,source=${path.resolve(keys())},target=/lilcaddie-keys,readonly`
    );
    expect(valuesOf(list, '--network')).toEqual(['none']);
  });

  it('is not marked, and gets no keys, unless asked', () => {
    const list = args();
    expect(list.join(' ')).not.toContain(ENV.sandboxHuman);
    expect(list.join(' ')).not.toContain('lilcaddie-keys');
  });

  it.each([
    ['a command that is not a person’s', {keys: 'k'}],
    [
      'a container that is left running',
      {keys: 'k', human: true, detach: {name: 'n'}},
    ],
    ['a directory Docker cannot mount', {keys: 'a,b', human: true}],
  ])('never gives the keys to %s', (_, options) => {
    expect(
      isLilCaddieError(
        thrown(() => args(options)),
        'E_INVALID_INPUT'
      )
    ).toBe(true);
  });
});

describe('the host’s command runner', () => {
  it('is named to lilcaddie by a variable docker reads itself, never by value', () => {
    vi.stubEnv(ENV.runner, 'http://host.docker.internal:1/secret');
    const list = args({command: ['lilcaddie-mcp'], runner: true});
    expect(valuesOf(list, '--env')).toContain(ENV.runner);
    expect(list.join(' ')).not.toContain('secret');
    expect(valuesOf(list, '--add-host')).toEqual([
      'host.docker.internal:host-gateway',
    ]);
    expect(
      sandboxExecArgs({
        name: 'n',
        command: ['lilcaddie', 'hook', 'claude', 'stop'],
        runner: true,
      })
    ).toEqual([
      'exec',
      '--env',
      ENV.runner,
      'n',
      'lilcaddie',
      'hook',
      'claude',
      'stop',
    ]);
  });

  it('is never given to anything but lilcaddie: not a harness, not a shell', () => {
    for (const command of [
      ['claude'],
      ['sh', '-c', 'lilcaddie status'],
      ['node'],
    ]) {
      expect(
        isLilCaddieError(
          thrown(() => args({command, runner: true})),
          'E_INVALID_INPUT'
        )
      ).toBe(true);
      expect(
        isLilCaddieError(
          thrown(() => sandboxExecArgs({name: 'n', command, runner: true})),
          'E_INVALID_INPUT'
        )
      ).toBe(true);
    }
    expect(args().join(' ')).not.toContain(ENV.runner);
    expect(args()).not.toContain('--add-host');
  });

  it('can be reached from a helper, whose commands are each given one', () => {
    const list = args({
      command: ['sleep', 'infinity'],
      detach: {name: 'lilcaddie-sandbox-x'},
    });
    expect(list).toContain('--add-host');
    expect(list.join(' ')).not.toContain(ENV.runner);
  });
});

describe('a published port', () => {
  it('is published on this machine’s loopback address only, at the same number', () => {
    expect(valuesOf(args({publish: 4747}), '--publish')).toEqual([
      '127.0.0.1:4747:4747',
    ]);
    expect(args()).not.toContain('--publish');
  });

  it.each([0, 80, 70_000, 4747.5])('refuses %d', port => {
    expect(
      isLilCaddieError(
        thrown(() => args({publish: port})),
        'E_INVALID_INPUT'
      )
    ).toBe(true);
  });
});

describe('taking a repository’s record into the sandbox', () => {
  let volume: string;
  const record = () => repositoryStoreFile(root);
  const taken = () => path.join(volume, 'lilcaddie.db');

  beforeEach(() => {
    volume = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-volume-'));
    vi.stubEnv(ENV.db, taken());
  });
  afterEach(() => {
    fs.rmSync(volume, {recursive: true, force: true});
  });

  const write = (file: string, content: string): void => {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, content);
  };

  it('copies it, and leaves the repository’s as it was', () => {
    write(record(), 'the history');
    expect(adoptRepositoryRecord(root)).toBe('moved');
    expect(fs.readFileSync(taken(), 'utf8')).toBe('the history');
    expect(fs.readFileSync(record(), 'utf8')).toBe('the history');
  });

  it('has nothing to do for a repository with no record', () => {
    expect(adoptRepositoryRecord(root)).toBe('none');
    expect(fs.existsSync(taken())).toBe(false);
  });

  it('never replaces a record the sandbox already has', () => {
    write(record(), 'older');
    write(taken(), 'the sandbox’s own');
    expect(adoptRepositoryRecord(root)).toBe('kept');
    expect(fs.readFileSync(taken(), 'utf8')).toBe('the sandbox’s own');
  });

  it.each(['-journal', '-wal'])(
    'refuses a record with a %s beside it, and copies nothing',
    suffix => {
      write(record(), 'half');
      write(`${record()}${suffix}`, '');
      const caught = thrown(() => adoptRepositoryRecord(root));
      expect(isLilCaddieError(caught, 'E_STORE')).toBe(true);
      expect(fs.existsSync(taken())).toBe(false);
    }
  );

  it('refuses where the record is the repository’s own', () => {
    vi.stubEnv(ENV.db, undefined);
    write(record(), 'x');
    const caught = thrown(() => adoptRepositoryRecord(root));
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
  });
});
