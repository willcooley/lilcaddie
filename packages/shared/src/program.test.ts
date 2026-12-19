import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  ENV,
  GITHUB_TOKEN_ENV,
  childEnv,
  inSandbox,
  setSandboxProbeForTests,
  withGitHubTokensWithheld,
} from './env.js';
import {resolveProgram} from './program.js';

const fileOf = (name: string): string =>
  process.platform === 'win32' ? `${name}.exe` : name;

let scratch: string;

function install(directory: string, name: string): string {
  const where = path.join(scratch, directory);
  fs.mkdirSync(where, {recursive: true});
  const file = path.join(where, fileOf(name));
  fs.writeFileSync(file, '', {mode: 0o755});
  return file;
}

beforeEach(() => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-program-'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(scratch, {recursive: true, force: true});
});

describe('resolveProgram', () => {
  it('finds a program on the PATH, and gives its absolute path', () => {
    const installed = install('tools', 'lilcaddie-probe');
    vi.stubEnv('PATH', path.join(scratch, 'tools'));
    expect(resolveProgram('lilcaddie-probe')).toBe(installed);
  });

  it('finds nothing for a name that is not on the PATH, and does not hand the name back', () => {
    vi.stubEnv('PATH', path.join(scratch, 'empty'));
    expect(resolveProgram('lilcaddie-probe')).toBeNull();
  });

  it('never takes a program from the repository, even when the PATH leads there', () => {
    const repository = path.join(scratch, 'repo');
    install(path.join('repo', 'node_modules', '.bin'), 'lilcaddie-probe');
    install('repo', 'lilcaddie-probe');
    const real = install('tools', 'lilcaddie-probe');
    vi.stubEnv(
      'PATH',
      [
        repository,
        path.join(repository, 'node_modules', '.bin'),
        path.join(scratch, 'tools'),
      ].join(path.delimiter)
    );
    expect(resolveProgram('lilcaddie-probe', repository)).toBe(real);
    vi.stubEnv('PATH', repository);
    expect(resolveProgram('lilcaddie-probe', repository)).toBeNull();
  });

  it('skips an entry of the PATH that is not absolute: it would mean the working directory', () => {
    install('tools', 'lilcaddie-probe');
    vi.stubEnv('PATH', ['.', 'tools', ''].join(path.delimiter));
    expect(resolveProgram('lilcaddie-probe')).toBeNull();
  });

  it('leaves alone a name that already says where the program is', () => {
    const named = path.join(scratch, 'tools', fileOf('lilcaddie-probe'));
    expect(resolveProgram(named)).toBe(named);
  });

  it('does not take a directory, or a file of another kind, for a program', () => {
    fs.mkdirSync(path.join(scratch, 'tools', fileOf('lilcaddie-probe')), {
      recursive: true,
    });
    vi.stubEnv('PATH', path.join(scratch, 'tools'));
    expect(resolveProgram('lilcaddie-probe')).toBeNull();
  });
});

describe('childEnv', () => {
  it('passes this process’s environment on, with what was set for the child', () => {
    vi.stubEnv('LILCADDIE_PROBE_VALUE', 'kept');
    const env = childEnv({[ENV.gate]: '1'});
    expect(env['LILCADDIE_PROBE_VALUE']).toBe('kept');
    expect(env[ENV.gate]).toBe('1');
  });

  it('does not pass on what is true of this process and not of its child', () => {
    vi.stubEnv(ENV.sandboxHuman, '1');
    vi.stubEnv(ENV.user, 'chris');
    vi.stubEnv(ENV.runner, 'http://127.0.0.1:1/secret');
    vi.stubEnv(ENV.helperToken, 'token');
    const env = childEnv();
    for (const name of [
      ENV.sandboxHuman,
      ENV.user,
      ENV.runner,
      ENV.helperToken,
    ]) {
      expect(env[name], name).toBeUndefined();
    }
    expect(childEnv({[ENV.runner]: 'given'})[ENV.runner]).toBe('given');
  });

  it('keeps every GitHub token from a child while they are withheld, and passes them on again after', async () => {
    // Arrange
    for (const name of GITHUB_TOKEN_ENV) vi.stubEnv(name, `value-of-${name}`);

    // Act
    const during = await withGitHubTokensWithheld(() =>
      Promise.resolve(childEnv())
    );
    const after = childEnv();

    // Assert
    for (const name of GITHUB_TOKEN_ENV) {
      expect(during[name], name).toBeUndefined();
      expect(after[name], name).toBe(`value-of-${name}`);
    }
    expect(Object.keys(during).map(name => name.toUpperCase())).not.toContain(
      ENV.ghToken
    );
  });

  it('passes the GitHub tokens on again when the work it withheld them for fails', async () => {
    // Arrange
    vi.stubEnv(ENV.ghToken, 'kept-for-gh');

    // Act
    const failing = withGitHubTokensWithheld(() =>
      Promise.reject(new Error('judging failed'))
    );

    // Assert
    await expect(failing).rejects.toThrow('judging failed');
    expect(childEnv()[ENV.ghToken]).toBe('kept-for-gh');
  });

  it('tells a Windows shell not to look for programs in the working directory', () => {
    expect(childEnv()['NoDefaultCurrentDirectoryInExePath']).toBe(
      process.platform === 'win32' ? '1' : undefined
    );
  });
});

describe('inSandbox', () => {
  afterEach(() => {
    setSandboxProbeForTests(null);
  });

  it('is not said by the variable alone, which any shell can set', () => {
    vi.stubEnv(ENV.sandbox, '1');
    expect(inSandbox()).toBe(false);
  });

  it('takes the variable and the image’s own marker together', () => {
    setSandboxProbeForTests(() => true);
    vi.stubEnv(ENV.sandbox, undefined);
    expect(inSandbox()).toBe(false);
    vi.stubEnv(ENV.sandbox, '1');
    expect(inSandbox()).toBe(true);
  });
});
