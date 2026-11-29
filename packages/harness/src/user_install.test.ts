/**
 * Installing for the person: the home directory's layouts, looprig's own
 * files in `~/.looprig`, and the launchers.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {parse as parseToml} from 'smol-toml';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {HARNESS_IDS, isLooprigError, sha256} from '@looprig/shared';
import {clearLooprigEnv, thrownBy, writeFixture} from '@looprig/testing';

import {hookConfig, mcpEntry} from './config.js';
import {hasLooprigHooks, installHooks, uninstallHooks} from './install.js';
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
/** The person's looprig directory inside it. */
let own: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-user-install-'));
  own = path.join(home, '.looprig');
  clearLooprigEnv();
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

/** What the lock records for each file copied into `~/.looprig`. */
function lockedFiles(): Record<string, string> {
  return z
    .object({files: z.record(z.string(), z.string())})
    .parse(JSON.parse(read('.looprig/shared.lock.json'))).files;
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
    ]);
  });

  it('says no user-scope shape has been run in its harness', () => {
    for (const harness of HARNESS_IDS) {
      expect(mcpEntry(harness, 'node', ARGS, 'user').verified).toBe(false);
    }
    expect(hookConfig('claude', 'looprig', {scope: 'user'})?.verified).toBe(
      false
    );
    // The repository's shapes are as they were.
    expect(mcpEntry('claude', 'node', ARGS).verified).toBe(true);
    expect(hookConfig('claude', 'looprig')?.verified).toBe(true);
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
    // The repository's file is another file: nothing was written there.
    expect(hasMcpEntry(home, 'claude', 'project')).toBe(false);
    expect(JSON.parse(read('.claude.json'))).toEqual({
      numStartups: 7,
      mcpServers: {
        other: {command: 'theirs'},
        looprig: {command: 'node', args: ARGS},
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
      mcp_servers: {looprig: {command: 'node'}},
    });

    expect(uninstallMcp(home, 'codex', 'user').change).toBe('kept');
    expect(read('.codex/config.toml')).toBe(before);
  });

  it('refuses a settings file it cannot read, and leaves it as it was', () => {
    write('.claude.json', '{ not json');
    const error = thrownBy(() =>
      installMcp(home, 'claude', 'node', ARGS, 'user')
    );
    expect(isLooprigError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(read('.claude.json')).toBe('{ not json');
  });

  it('refuses OpenCode’s commented settings in the home directory too', () => {
    write('.config/opencode/opencode.jsonc', '{ /* mine */ }');
    const error = thrownBy(() =>
      installMcp(home, 'opencode', 'node', ARGS, 'user')
    );
    expect(isLooprigError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(exists('.config/opencode/opencode.json')).toBe(false);
  });
});

describe('hooks in a harness’s own settings', () => {
  it('are merged beside a person’s own hooks, and removed alone', () => {
    write('.claude/settings.json', {
      model: 'opus',
      hooks: {Stop: [{hooks: [{type: 'command', command: 'echo mine'}]}]},
    });

    const installed = installHooks(home, 'claude', 'node "/l/looprig.js"', {
      scope: 'user',
    });

    expect(installed.verified).toBe(false);
    expect(hasLooprigHooks(home, 'claude')).toBe(true);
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
    write('.looprig/skills/review/SKILL.md', '# Review\n');
    write('.looprig/commands/ship.md', 'Ship $ARGUMENTS.\n');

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
    // The repository layout's folder is not used here.
    expect(exists('.opencode')).toBe(false);
    expect(
      syncHarnesses(home, {scope: 'user', sources: own, check: true}).inSync
    ).toBe(true);
  });

  it('never replaces a command a person already keeps there', () => {
    write('.looprig/commands/ship.md', 'Ship $ARGUMENTS.\n');
    write('.claude/commands/ship.md', 'mine\n');

    const error = thrownBy(() =>
      syncHarnesses(home, {scope: 'user', sources: own})
    );

    expect(isLooprigError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(read('.claude/commands/ship.md')).toBe('mine\n');
  });
});

describe('installSharedFiles', () => {
  it('copies looprig’s own commands and skill, and only those', () => {
    expect(userInstallPresent(own)).toBe(false);

    const first = installSharedFiles(own);

    expect(first.written).toContain('.looprig/commands/looprig-status.md');
    expect(first.written).toContain('.looprig/skills/looprig-help/SKILL.md');
    // Gates belong to a repository's loops; a flow's skills hold its values.
    expect(exists('.looprig/gates')).toBe(false);
    expect(first.written.some(file => /feature|bug/.test(file))).toBe(false);
    expect(userInstallPresent(own)).toBe(true);

    const again = installSharedFiles(own);
    expect(again.written).toEqual([]);
    expect(again.unchanged).toEqual(first.written);
  });

  it('brings its own earlier copy up to date, and refuses to replace a file a person changed', () => {
    installSharedFiles(own);
    const lock = lockedFiles();

    // As an earlier looprig would have left it: an old copy, recorded as such.
    write('.looprig/commands/looprig-status.md', 'old text\n');
    write('.looprig/shared.lock.json', {
      version: 1,
      files: {...lock, 'commands/looprig-status.md': sha256('old text\n')},
    });
    expect(installSharedFiles(own).written).toEqual([
      '.looprig/commands/looprig-status.md',
    ]);
    expect(read('.looprig/commands/looprig-status.md')).not.toBe('old text\n');

    // Changed by a person since: not looprig's to replace.
    write('.looprig/commands/looprig-status.md', 'mine\n');
    const error = thrownBy(() => installSharedFiles(own));
    expect(isLooprigError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(read('.looprig/commands/looprig-status.md')).toBe('mine\n');

    expect(installSharedFiles(own, {force: true}).written).toEqual([
      '.looprig/commands/looprig-status.md',
    ]);
  });

  it('takes out a file an earlier looprig copied under a name it no longer ships, unless it was changed', () => {
    installSharedFiles(own);
    // As an earlier looprig left it: two files under names since changed,
    // one of them edited by the person afterwards.
    write('.looprig/commands/loop-next.md', 'Continue.\n');
    write('.looprig/commands/loop-status.md', 'mine now\n');
    write('.looprig/shared.lock.json', {
      version: 1,
      files: {
        ...lockedFiles(),
        'commands/loop-next.md': sha256('Continue.\n'),
        'commands/loop-status.md': sha256('as shipped\n'),
      },
    });

    const result = installSharedFiles(own);

    expect(result.retired).toEqual(['.looprig/commands/loop-next.md']);
    expect(exists('.looprig/commands/loop-next.md')).toBe(false);
    expect(read('.looprig/commands/loop-status.md')).toBe('mine now\n');
    // Still recorded as looprig's, so uninstalling knows it.
    expect(lockedFiles()).toHaveProperty(['commands/loop-status.md']);
    expect(lockedFiles()).not.toHaveProperty(['commands/loop-next.md']);
  });

  it('is removed again, except what a person changed or added', () => {
    installSharedFiles(own);
    write('.looprig/commands/looprig-next.md', 'mine now\n');
    write('.looprig/commands/own.md', 'My own command.\n');

    const result = removeSharedFiles(own);

    expect(result.kept).toEqual(['.looprig/commands/looprig-next.md']);
    expect(result.removed).toContain('.looprig/commands/looprig-status.md');
    expect(exists('.looprig/commands/looprig-status.md')).toBe(false);
    expect(exists('.looprig/skills')).toBe(false);
    expect(read('.looprig/commands/own.md')).toBe('My own command.\n');
    expect(userInstallPresent(own)).toBe(false);
  });

  it('does not follow a lock entry that points outside ~/.looprig', () => {
    write('outside.md', 'not looprig’s\n');
    write('.looprig/shared.lock.json', {
      version: 1,
      files: {'../outside.md': 'anything'},
    });

    expect(removeSharedFiles(own).removed).toEqual([]);
    expect(read('outside.md')).toBe('not looprig’s\n');
  });
});

describe('writeLaunchers', () => {
  const programs = [
    {
      name: 'looprig',
      script: 'C:\\work\\loop rig\\apps\\cli\\dist\\looprig.js',
    },
    {name: 'looprig-mcp', script: '/opt/looprig/apps/mcp/dist/bin.js'},
  ];

  it('writes a launcher for each program that starts Node on its file', () => {
    const result = writeLaunchers(own, programs);

    expect(result.directory).toBe(path.join(home, '.looprig', 'bin'));
    expect(result.written).toContain('looprig');
    expect(result.written).toContain('looprig-mcp');
    // Forward slashes, quoted: a path with a space survives every shell.
    expect(read('.looprig/bin/looprig')).toBe(
      '#!/bin/sh\nexec node \'C:/work/loop rig/apps/cli/dist/looprig.js\' "$@"\n'
    );
    if (process.platform === 'win32') {
      expect(read('.looprig/bin/looprig.cmd')).toBe(
        '@echo off\r\nnode "C:/work/loop rig/apps/cli/dist/looprig.js" %*\r\n'
      );
    } else {
      expect(
        fs.statSync(path.join(home, '.looprig/bin/looprig')).mode & 0o111
      ).not.toBe(0);
    }
    expect(writeLaunchers(own, programs).written).toEqual([]);
  });

  it('rewrites a launcher when the program has moved', () => {
    writeLaunchers(own, programs);
    const moved = writeLaunchers(own, [
      {name: 'looprig', script: '/new/place/looprig.js'},
    ]);
    expect(moved.written).toContain('looprig');
    expect(read('.looprig/bin/looprig')).toContain('/new/place/looprig.js');
  });

  it('refuses a path it cannot quote, and writes nothing', () => {
    const error = thrownBy(() =>
      writeLaunchers(own, [{name: 'looprig', script: "/it's/looprig.js"}])
    );
    expect(isLooprigError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(exists('.looprig')).toBe(false);
  });

  it('says whether its folder is on the PATH', () => {
    const directory = path.join(home, '.looprig', 'bin');
    expect(
      isOnPath(directory, ['/usr/bin', directory].join(path.delimiter))
    ).toBe(true);
    expect(isOnPath(directory, '/usr/bin')).toBe(false);
    expect(isOnPath(directory, '')).toBe(false);
  });

  it('removes its launchers and leaves anything else in the folder', () => {
    writeLaunchers(own, programs);
    write('.looprig/bin/mine', 'echo mine\n');

    const removed = removeLaunchers(own, ['looprig', 'looprig-mcp']);

    expect(removed).toContain('looprig');
    expect(removed).toContain('looprig-mcp');
    expect(exists('.looprig/bin/looprig')).toBe(false);
    expect(read('.looprig/bin/mine')).toBe('echo mine\n');
  });
});
