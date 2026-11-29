import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {SANDBOX_MARKER, openStore, resolveStoreFile} from '@looprig/core';
import {ENV, isLooprigError} from '@looprig/shared';
import {clearLooprigEnv} from '@looprig/testing';

import {
  SANDBOX_ENV_ALLOWED,
  SANDBOX_HOME_VOLUME,
  SANDBOX_IMAGE,
  SANDBOX_MCP_CONFIG,
  clearSandboxSetting,
  readSandboxSetting,
  runInSandbox,
  sandboxBuildArgs,
  sandboxDockerfile,
  sandboxRunArgs,
  sandboxStateVolume,
  toSandboxPaths,
  writeSandboxContext,
  writeSandboxSetting,
} from './sandbox.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-sandbox-test-'));
  clearLooprigEnv();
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

/** The values that follow each occurrence of `flag`. */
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
    expect(valuesOf(list, '--network')).toEqual(['bridge']);
    expect(valuesOf(list, '--user')).toEqual(['1000:1000']);
    // The image, then the command exactly as given, last.
    expect(list.slice(-3)).toEqual([SANDBOX_IMAGE, 'claude', '-p']);
  });

  it('mounts the repository and nothing else of the host', () => {
    const list = args();
    // One bind mount, the repository. The home is a volume: Docker's, not
    // a directory of the host's.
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

  it('keeps the home in one volume for every repository, so a login is made once', () => {
    const here = args();
    const there = args({root: path.join(root, 'another')});
    expect(valuesOf(here, '--mount')).toContain(HOME_MOUNT);
    expect(valuesOf(there, '--mount')).toContain(HOME_MOUNT);
    // `none`: a home that is gone when the container exits.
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
    ['one of looprig’s own variables', {env: [ENV.allowAgentApproval]}],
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
      isLooprigError(
        thrown(() => args(options)),
        'E_INVALID_INPUT'
      )
    ).toBe(true);
  });

  it('refuses a repository path Docker cannot mount', () => {
    const caught = thrown(() => args({root: path.join(root, 'a,b')}));
    expect(isLooprigError(caught, 'E_INVALID_INPUT')).toBe(true);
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
    expect(volume).toMatch(/^looprig-state-[0-9a-f]{16}$/);
    expect(valuesOf(list, '--mount')).toEqual([
      `type=bind,source=${path.resolve(root)},target=/workspace`,
      HOME_MOUNT,
      `type=volume,source=${volume},target=/looprig-state`,
    ]);
    expect(valuesOf(list, '--env')).toEqual([
      `${ENV.sandbox}=1`,
      `${ENV.db}=/looprig-state/looprig.db`,
    ]);
    // The same repository gets the same volume back; another gets its own.
    expect(sandboxStateVolume(path.join(root, '.'))).toBe(volume);
    expect(sandboxStateVolume(path.join(root, 'other'))).not.toBe(volume);
  });

  it('mounts no volume and sets no store unless asked', () => {
    for (const list of [args(), args({state: 'bind'})]) {
      expect(valuesOf(list, '--mount').join(' ')).not.toContain(
        'looprig-state'
      );
      expect(list.join(' ')).not.toContain(ENV.db);
    }
  });

  it('refuses a place it does not know', () => {
    const caught = thrown(() => args({state: 'host'}));
    expect(isLooprigError(caught, 'E_INVALID_INPUT')).toBe(true);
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

  it('installs the harnesses named, looprig, and runs as a user that is not root', () => {
    const dockerfile = sandboxDockerfile(spec);
    expect(dockerfile).toMatch(/^FROM node:22-/);
    expect(dockerfile).toContain(
      'npm install -g @anthropic-ai/claude-code @google/gemini-cli'
    );
    expect(dockerfile).not.toContain('@openai/codex');
    expect(dockerfile).toContain('COPY looprig /opt/looprig');
    // Both of looprig's programs are on the PATH.
    expect(dockerfile).toContain('> /usr/local/bin/looprig \\');
    expect(dockerfile).toContain(
      'exec node /opt/looprig/dist/looprig-mcp.js "$@"\\n\' > /usr/local/bin/looprig-mcp'
    );
    expect(dockerfile).toContain('chmod 1777 /looprig-state');
    expect(dockerfile).toContain(`ENV ${ENV.sandbox}=1`);
    expect(dockerfile).toMatch(/\nUSER node\n/);
    // The user is dropped only after everything that needs root.
    expect(dockerfile.indexOf('USER node')).toBeGreaterThan(
      dockerfile.lastIndexOf('RUN ')
    );
  });

  it('installs no harness when none is named', () => {
    expect(
      sandboxDockerfile({harnesses: [], sqliteVersion: '13.2.0'})
    ).not.toContain('npm install -g');
  });

  it('refuses a version that is not one, which would be written into a command', () => {
    const caught = thrown(() =>
      sandboxDockerfile({harnesses: [], sqliteVersion: '1.0.0 && curl x'})
    );
    expect(isLooprigError(caught, 'E_INVALID_INPUT')).toBe(true);
  });

  it('lays out a build context: the Dockerfile, the bundle and its manifest', () => {
    const dist = path.join(root, 'dist');
    fs.mkdirSync(path.join(dist, 'drizzle'), {recursive: true});
    fs.writeFileSync(path.join(dist, 'looprig.js'), '// bundle');
    fs.writeFileSync(path.join(dist, 'looprig-mcp.js'), '// server');
    fs.writeFileSync(path.join(dist, 'looprig.js.map'), '{}');
    fs.writeFileSync(path.join(dist, 'cli.d.ts'), '');
    fs.writeFileSync(path.join(dist, 'drizzle', '0000.sql'), 'select 1;');
    const context = path.join(root, 'context');
    writeSandboxContext(context, {...spec, cliDist: dist, version: '0.1.0'});
    expect(fs.readFileSync(path.join(context, 'Dockerfile'), 'utf8')).toBe(
      sandboxDockerfile(spec)
    );
    const looprig = path.join(context, 'looprig');
    expect(fs.readdirSync(path.join(looprig, 'dist')).sort()).toEqual([
      'drizzle',
      'looprig-mcp.js',
      'looprig.js',
    ]);
    // What a harness in the container is pointed at to reach looprig's tools.
    expect(SANDBOX_MCP_CONFIG).toBe('/opt/looprig/mcp.json');
    expect(
      JSON.parse(fs.readFileSync(path.join(looprig, 'mcp.json'), 'utf8'))
    ).toEqual({mcpServers: {looprig: {command: 'looprig-mcp', args: []}}});
    expect(
      fs.existsSync(path.join(looprig, 'dist', 'drizzle', '0000.sql'))
    ).toBe(true);
    expect(
      JSON.parse(fs.readFileSync(path.join(looprig, 'package.json'), 'utf8'))
    ).toEqual({
      name: 'looprig',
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
    expect(isLooprigError(missing, 'E_NOT_FOUND')).toBe(true);
    expect(fs.existsSync(context)).toBe(false);

    const dist = path.join(root, 'dist');
    fs.mkdirSync(dist);
    fs.writeFileSync(path.join(dist, 'looprig.js'), '');
    // The command line without the server is not enough for an image.
    const noServer = thrown(() => {
      writeSandboxContext(context, {...spec, cliDist: dist, version: '0.1.0'});
    });
    expect(isLooprigError(noServer, 'E_NOT_FOUND')).toBe(true);
    expect(fs.existsSync(context)).toBe(false);
    fs.writeFileSync(path.join(dist, 'looprig-mcp.js'), '');
    fs.mkdirSync(context);
    fs.writeFileSync(path.join(context, 'mine.txt'), 'keep');
    const inUse = thrown(() => {
      writeSandboxContext(context, {...spec, cliDist: dist, version: '0.1.0'});
    });
    expect(isLooprigError(inUse, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.readdirSync(context)).toEqual(['mine.txt']);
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
      // A looprig command on the host is refused meanwhile.
      during = thrown(() => {
        openStore(resolveStoreFile(root)).close();
      });
      return Promise.resolve(7);
    });
    expect(code).toBe(7);
    expect(isLooprigError(during, 'E_SANDBOX_OWNED')).toBe(true);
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

  it('starts nothing for options it refuses, inside a sandbox, or beside another one', async () => {
    const start = vi.fn(() => Promise.resolve(0));
    const bad = await rejection(() =>
      runInSandbox({...options(), network: 'host'}, start)
    );
    expect(isLooprigError(bad, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.existsSync(marker())).toBe(false);

    vi.stubEnv(ENV.sandbox, '1');
    const nested = await rejection(() => runInSandbox(options(), start));
    expect(isLooprigError(nested, 'E_INVALID_INPUT')).toBe(true);
    vi.stubEnv(ENV.sandbox, undefined);

    const second = await runInSandbox(options(), async () => {
      const inner = await rejection(() => runInSandbox(options(), start));
      return isLooprigError(inner, 'E_SANDBOX_OWNED') ? 0 : 1;
    });
    expect(second).toBe(0);
    expect(start).not.toHaveBeenCalled();
  });

  it('refuses a store outside the repository, which the container would not see', async () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-db-'));
    try {
      vi.stubEnv(ENV.db, path.join(elsewhere, 'looprig.db'));
      const caught = await rejection(() =>
        runInSandbox(options(), () => Promise.resolve(0))
      );
      expect(isLooprigError(caught, 'E_INVALID_INPUT')).toBe(true);
      expect(fs.readdirSync(elsewhere)).toEqual([]);
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });
});

describe('a repository that keeps its record in the sandbox', () => {
  const file = () => path.join(root, '.looprig', 'sandbox.json');

  it('has no setting until one is written, and none after it is cleared', () => {
    expect(readSandboxSetting(root)).toBeNull();
    expect(clearSandboxSetting(root)).toBe(false);
    expect(writeSandboxSetting(root, {state: 'volume'})).toBe(true);
    expect(readSandboxSetting(root)).toEqual({state: 'volume'});
    // Writing the same again changes nothing.
    expect(writeSandboxSetting(root, {state: 'volume'})).toBe(false);
    expect(
      writeSandboxSetting(root, {state: 'volume', image: 'team/box:2'})
    ).toBe(true);
    expect(readSandboxSetting(root)?.image).toBe('team/box:2');
    expect(clearSandboxSetting(root)).toBe(true);
    expect(readSandboxSetting(root)).toBeNull();
  });

  it.each([
    ['not JSON', '{state'],
    ['another state', '{"state":"bind"}'],
    [
      'an image that reads as an option',
      '{"state":"volume","image":"--privileged"}',
    ],
    ['a key it does not know', '{"state":"volume","network":"host"}'],
    ['JSON null', 'null'],
  ])('refuses a setting file that is %s, and does not fall back', (_, body) => {
    fs.mkdirSync(path.dirname(file()), {recursive: true});
    fs.writeFileSync(file(), body);
    const caught = thrown(() => readSandboxSetting(root));
    expect(isLooprigError(caught, 'E_INVALID_INPUT')).toBe(true);
  });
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
      // Outside the repository, and a folder that only starts the same.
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
