import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {parse as parseToml} from 'smol-toml';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {HARNESS_IDS, isLilCaddieError, sha256} from '@lilcaddie/shared';
import {clearLilCaddieEnv, thrownBy, writeFixture} from '@lilcaddie/testing';

import {hookConfig, mcpEntry} from './config.js';
import {hasLilCaddieHooks, installHooks, uninstallHooks} from './install.js';
import {hasMcpEntry, installMcp, uninstallMcp} from './install_mcp.js';
import {syncHarnesses} from './sync.js';
import {
  installSharedFiles,
  isOnPath,
  removeLaunchers,
  removeSharedFiles,
  userInstallPresent,
  writeLaunchers,
} from './user_install.js';

let home: string;
let own: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-user-install-'));
  own = path.join(home, '.lilcaddie');
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(home, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(home, relative), 'utf8');
const exists = (relative: string): boolean =>
  fs.existsSync(path.join(home, relative));

const ARGS = ['C:/x y/apps/mcp/dist/bin.js'];

function lockedFiles(): Record<string, string> {
  return z
    .object({files: z.record(z.string(), z.string())})
    .parse(JSON.parse(read('.lilcaddie/shared.lock.json'))).files;
}

describe('the MCP entry in a harness’s own settings', () => {
  it('goes where each harness keeps a person’s servers', () => {
    expect(
      HARNESS_IDS.map(harness => mcpEntry(harness, 'node', ARGS, 'user').file)
    ).toEqual([
      '.claude.json',
      '.codex/config.toml',
      '.gemini/settings.json',
      '.config/opencode/opencode.json',
      '.copilot/mcp-config.json',
    ]);
  });

  it('says no user-scope shape has been run in its harness', () => {
    for (const harness of HARNESS_IDS) {
      expect(mcpEntry(harness, 'node', ARGS, 'user').verified).toBe(false);
    }
    expect(hookConfig('claude', 'lilcaddie', {scope: 'user'})?.verified).toBe(
      false
    );
    expect(mcpEntry('claude', 'node', ARGS).verified).toBe(true);
    expect(hookConfig('claude', 'lilcaddie')?.verified).toBe(true);
  });

  it('is merged into a file that holds a person’s other settings, and taken out again', () => {
    write('.claude.json', {
      numStartups: 7,
      mcpServers: {other: {command: 'theirs'}},
      projects: {'/work/a': {allowedTools: []}},
    });

    expect(installMcp(home, 'claude', 'node', ARGS, 'user').change).toBe(
      'added'
    );

    expect(hasMcpEntry(home, 'claude', 'user')).toBe(true);
    expect(hasMcpEntry(home, 'claude', 'project')).toBe(false);
    expect(JSON.parse(read('.claude.json'))).toEqual({
      numStartups: 7,
      mcpServers: {
        other: {command: 'theirs'},
        lilcaddie: {command: 'node', args: ARGS},
      },
      projects: {'/work/a': {allowedTools: []}},
    });

    expect(uninstallMcp(home, 'claude', 'user').change).toBe('removed');
    expect(JSON.parse(read('.claude.json'))).toEqual({
      numStartups: 7,
      mcpServers: {other: {command: 'theirs'}},
      projects: {'/work/a': {allowedTools: []}},
    });
    expect(uninstallMcp(home, 'claude', 'user').change).toBe('absent');
  });

  it('leaves Codex’s TOML for a person to edit when taking the entry out', () => {
    write('.codex/config.toml', '# mine\nmodel = "o"\n');
    installMcp(home, 'codex', 'node', ARGS, 'user');
    const before = read('.codex/config.toml');
    expect(parseToml(before)).toMatchObject({
      mcp_servers: {lilcaddie: {command: 'node'}},
    });

    expect(uninstallMcp(home, 'codex', 'user').change).toBe('kept');
    expect(read('.codex/config.toml')).toBe(before);
  });

  it('refuses a settings file it cannot read, and leaves it as it was', () => {
    write('.claude.json', '{ not json');
    const error = thrownBy(() =>
      installMcp(home, 'claude', 'node', ARGS, 'user')
    );
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(read('.claude.json')).toBe('{ not json');
  });

  it('refuses OpenCode’s commented settings in the home directory too', () => {
    write('.config/opencode/opencode.jsonc', '{ /* mine */ }');
    const error = thrownBy(() =>
      installMcp(home, 'opencode', 'node', ARGS, 'user')
    );
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(exists('.config/opencode/opencode.json')).toBe(false);
  });
});

describe('hooks in a harness’s own settings', () => {
  it('are merged beside a person’s own hooks, and removed alone', () => {
    write('.claude/settings.json', {
      model: 'opus',
      hooks: {Stop: [{hooks: [{type: 'command', command: 'echo mine'}]}]},
    });

    const installed = installHooks(home, 'claude', 'node "/l/lilcaddie.js"', {
      scope: 'user',
    });

    expect(installed.verified).toBe(false);
    expect(hasLilCaddieHooks(home, 'claude')).toBe(true);
    expect(read('.claude/settings.json')).toContain('echo mine');

    uninstallHooks(home, 'claude');
    expect(JSON.parse(read('.claude/settings.json'))).toEqual({
      model: 'opus',
      hooks: {Stop: [{hooks: [{type: 'command', command: 'echo mine'}]}]},
    });
  });
});

describe('skills and commands written out in the home directory', () => {
  it('uses each harness’s own folders, OpenCode’s under ~/.config', () => {
    write('.lilcaddie/skills/review/SKILL.md', '# Review\n');
    write('.lilcaddie/commands/ship.md', 'Ship $ARGUMENTS.\n');

    const result = syncHarnesses(home, {scope: 'user', sources: own});

    expect(result.entries.map(entry => entry.path)).toEqual([
      '.agents/skills/review/SKILL.md',
      '.claude/commands/ship.md',
      '.claude/skills/review/SKILL.md',
      '.config/opencode/commands/ship.md',
      '.gemini/commands/ship.toml',
    ]);
    expect(read('.config/opencode/commands/ship.md')).toBe(
      'Ship $ARGUMENTS.\n'
    );
    expect(exists('.opencode')).toBe(false);
    expect(
      syncHarnesses(home, {scope: 'user', sources: own, check: true}).inSync
    ).toBe(true);
  });

  it('never replaces a command a person already keeps there', () => {
    write('.lilcaddie/commands/ship.md', 'Ship $ARGUMENTS.\n');
    write('.claude/commands/ship.md', 'mine\n');

    const error = thrownBy(() =>
      syncHarnesses(home, {scope: 'user', sources: own})
    );

    expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(read('.claude/commands/ship.md')).toBe('mine\n');
  });
});

describe('installSharedFiles', () => {
  it('copies lilcaddie’s own commands and skill, and only those', () => {
    expect(userInstallPresent(own)).toBe(false);

    const first = installSharedFiles(own);

    expect(first.written).toContain('.lilcaddie/commands/lilcaddie-status.md');
    expect(first.written).toContain(
      '.lilcaddie/skills/lilcaddie-help/SKILL.md'
    );
    expect(exists('.lilcaddie/gates')).toBe(false);
    expect(first.written.some(file => /feature|bug/.test(file))).toBe(false);
    expect(userInstallPresent(own)).toBe(true);

    const again = installSharedFiles(own);
    expect(again.written).toEqual([]);
    expect(again.unchanged).toEqual(first.written);
  });

  it('brings its own earlier copy up to date, and refuses to replace a file a person changed', () => {
    installSharedFiles(own);
    const lock = lockedFiles();

    write('.lilcaddie/commands/lilcaddie-status.md', 'old text\n');
    write('.lilcaddie/shared.lock.json', {
      version: 1,
      files: {...lock, 'commands/lilcaddie-status.md': sha256('old text\n')},
    });
    expect(installSharedFiles(own).written).toEqual([
      '.lilcaddie/commands/lilcaddie-status.md',
    ]);
    expect(read('.lilcaddie/commands/lilcaddie-status.md')).not.toBe(
      'old text\n'
    );

    write('.lilcaddie/commands/lilcaddie-status.md', 'mine\n');
    const error = thrownBy(() => installSharedFiles(own));
    expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(read('.lilcaddie/commands/lilcaddie-status.md')).toBe('mine\n');

    expect(installSharedFiles(own, {force: true}).written).toEqual([
      '.lilcaddie/commands/lilcaddie-status.md',
    ]);
  });

  it('takes out a file an earlier lilcaddie copied under a name it no longer ships, unless it was changed', () => {
    installSharedFiles(own);
    write('.lilcaddie/commands/loop-next.md', 'Continue.\n');
    write('.lilcaddie/commands/loop-status.md', 'mine now\n');
    write('.lilcaddie/shared.lock.json', {
      version: 1,
      files: {
        ...lockedFiles(),
        'commands/loop-next.md': sha256('Continue.\n'),
        'commands/loop-status.md': sha256('as shipped\n'),
      },
    });

    const result = installSharedFiles(own);

    expect(result.retired).toEqual(['.lilcaddie/commands/loop-next.md']);
    expect(exists('.lilcaddie/commands/loop-next.md')).toBe(false);
    expect(read('.lilcaddie/commands/loop-status.md')).toBe('mine now\n');
    expect(lockedFiles()).toHaveProperty(['commands/loop-status.md']);
    expect(lockedFiles()).not.toHaveProperty(['commands/loop-next.md']);
  });

  it('is removed again, except what a person changed or added', () => {
    installSharedFiles(own);
    write('.lilcaddie/commands/lilcaddie-next.md', 'mine now\n');
    write('.lilcaddie/commands/own.md', 'My own command.\n');

    const result = removeSharedFiles(own);

    expect(result.kept).toEqual(['.lilcaddie/commands/lilcaddie-next.md']);
    expect(result.removed).toContain('.lilcaddie/commands/lilcaddie-status.md');
    expect(exists('.lilcaddie/commands/lilcaddie-status.md')).toBe(false);
    expect(exists('.lilcaddie/skills')).toBe(false);
    expect(read('.lilcaddie/commands/own.md')).toBe('My own command.\n');
    expect(userInstallPresent(own)).toBe(false);
  });

  it('does not follow a lock entry that points outside ~/.lilcaddie', () => {
    write('outside.md', 'not lilcaddie’s\n');
    write('.lilcaddie/shared.lock.json', {
      version: 1,
      files: {'../outside.md': 'anything'},
    });

    expect(removeSharedFiles(own).removed).toEqual([]);
    expect(read('outside.md')).toBe('not lilcaddie’s\n');
  });
});

describe('writeLaunchers', () => {
  const programs = [
    {
      name: 'lilcaddie',
      script: 'C:\\work\\loop rig\\apps\\cli\\dist\\lilcaddie.js',
    },
    {name: 'lilcaddie-mcp', script: '/opt/lilcaddie/apps/mcp/dist/bin.js'},
  ];

  it('writes a launcher for each program that starts Node on its file', () => {
    const result = writeLaunchers(own, programs);

    expect(result.directory).toBe(path.join(home, '.lilcaddie', 'bin'));
    expect(result.written).toContain('lilcaddie');
    expect(result.written).toContain('lilcaddie-mcp');
    expect(read('.lilcaddie/bin/lilcaddie')).toBe(
      '#!/bin/sh\nexec node \'C:/work/loop rig/apps/cli/dist/lilcaddie.js\' "$@"\n'
    );
    if (process.platform === 'win32') {
      expect(read('.lilcaddie/bin/lilcaddie.cmd')).toBe(
        '@echo off\r\nnode "C:/work/loop rig/apps/cli/dist/lilcaddie.js" %*\r\n'
      );
    } else {
      expect(
        fs.statSync(path.join(home, '.lilcaddie/bin/lilcaddie')).mode & 0o111
      ).not.toBe(0);
    }
    expect(writeLaunchers(own, programs).written).toEqual([]);
  });

  it('rewrites a launcher when the program has moved', () => {
    writeLaunchers(own, programs);
    const moved = writeLaunchers(own, [
      {name: 'lilcaddie', script: '/new/place/lilcaddie.js'},
    ]);
    expect(moved.written).toContain('lilcaddie');
    expect(read('.lilcaddie/bin/lilcaddie')).toContain(
      '/new/place/lilcaddie.js'
    );
  });

  it('refuses a path it cannot quote, and writes nothing', () => {
    const error = thrownBy(() =>
      writeLaunchers(own, [{name: 'lilcaddie', script: "/it's/lilcaddie.js"}])
    );
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(exists('.lilcaddie')).toBe(false);
  });

  it('says whether its folder is on the PATH', () => {
    const directory = path.join(home, '.lilcaddie', 'bin');
    expect(
      isOnPath(directory, ['/usr/bin', directory].join(path.delimiter))
    ).toBe(true);
    expect(isOnPath(directory, '/usr/bin')).toBe(false);
    expect(isOnPath(directory, '')).toBe(false);
  });

  it('removes its launchers and leaves anything else in the folder', () => {
    writeLaunchers(own, programs);
    write('.lilcaddie/bin/mine', 'echo mine\n');

    const removed = removeLaunchers(own, ['lilcaddie', 'lilcaddie-mcp']);

    expect(removed).toContain('lilcaddie');
    expect(removed).toContain('lilcaddie-mcp');
    expect(exists('.lilcaddie/bin/lilcaddie')).toBe(false);
    expect(read('.lilcaddie/bin/mine')).toBe('echo mine\n');
  });
});
