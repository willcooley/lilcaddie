import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {parse as parseToml} from 'smol-toml';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {HARNESS_IDS, isLooprigError} from '@looprig/shared';
import {thrownBy, writeFixture} from '@looprig/testing';

import {detectHarnesses, findProgram, programNames} from './detect.js';
import {installMcp} from './install_mcp.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-mcp-install-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');

const ARGS = ['C:/x y/apps/mcp/dist/bin.js'];

describe('installMcp', () => {
  it.each(HARNESS_IDS)(
    'creates %s’s configuration with a looprig entry, and is idempotent',
    harness => {
      const first = installMcp(root, harness, 'node', ARGS);
      expect(first.change).toBe('added');
      const text = read(first.file);
      expect(text).toContain('C:/x y/apps/mcp/dist/bin.js');
      expect(installMcp(root, harness, 'node', ARGS).change).toBe('unchanged');
      expect(read(first.file)).toBe(text);
    }
  );

  it('leaves alone an entry that names the same program by a path relative to the repository', () => {
    const portable = {
      mcpServers: {
        looprig: {command: 'node', args: ['apps/mcp/dist/bin.js']},
      },
    };
    write('.mcp.json', portable);
    const before = read('.mcp.json');

    const change = installMcp(root, 'claude', 'node', [
      path.join(root, 'apps', 'mcp', 'dist', 'bin.js'),
    ]);

    expect(change.change).toBe('unchanged');
    expect(read('.mcp.json')).toBe(before);
  });

  it('still rewrites an entry whose relative path is to another program', () => {
    write('.mcp.json', {
      mcpServers: {looprig: {command: 'node', args: ['old/place/bin.js']}},
    });

    const change = installMcp(root, 'claude', 'node', [
      path.join(root, 'apps', 'mcp', 'dist', 'bin.js'),
    ]);

    expect(change.change).toBe('updated');
    expect(read('.mcp.json')).toContain('apps');
    expect(read('.mcp.json')).not.toContain('old/place');
  });

  it('keeps Claude Code’s other servers, in the order they were written', () => {
    write('.mcp.json', {
      mcpServers: {zebra: {command: 'z'}, alpha: {command: 'a'}},
      other: true,
    });
    expect(installMcp(root, 'claude', 'node', ARGS).change).toBe('added');
    const text = read('.mcp.json');
    const after: unknown = JSON.parse(text);
    expect(after).toMatchObject({
      other: true,
      mcpServers: {
        zebra: {command: 'z'},
        looprig: {command: 'node', args: ARGS},
      },
    });
    // Keys appear in the file in the order they were written, ours last.
    const positions = ['mcpServers', 'zebra', 'alpha', 'looprig', 'other'].map(
      key => text.indexOf(`"${key}"`)
    );
    expect(positions).toEqual([...positions].sort((x, y) => x - y));
  });

  it('updates a looprig entry that points somewhere else', () => {
    write('.mcp.json', {mcpServers: {looprig: {command: 'old', args: []}}});
    expect(installMcp(root, 'claude', 'node', ARGS).change).toBe('updated');
    expect(read('.mcp.json')).not.toContain('"old"');
  });

  it('writes OpenCode’s entry in OpenCode’s shape', () => {
    installMcp(root, 'opencode', 'node', ARGS);
    expect(JSON.parse(read('opencode.json'))).toEqual({
      mcp: {
        looprig: {type: 'local', command: ['node', ...ARGS], enabled: true},
      },
    });
  });

  it('appends to Codex’s TOML, keeping the comments and settings in it', () => {
    const original =
      '# my codex settings\nmodel = "o"\n\n[mcp_servers.other]\ncommand = "x"\n';
    write('.codex/config.toml', original);
    expect(installMcp(root, 'codex', 'node', ARGS).change).toBe('added');
    const text = read('.codex/config.toml');
    expect(text.startsWith(original)).toBe(true);
    expect(parseToml(text)).toMatchObject({
      model: 'o',
      mcp_servers: {
        other: {command: 'x'},
        looprig: {command: 'node', args: ARGS},
      },
    });
  });

  it('leaves a different Codex entry alone instead of rewriting the TOML', () => {
    const original = '[mcp_servers.looprig]\ncommand = "mine"\nargs = []\n';
    write('.codex/config.toml', original);
    expect(installMcp(root, 'codex', 'node', ARGS).change).toBe('kept');
    expect(read('.codex/config.toml')).toBe(original);
  });

  it.each([
    ['not JSON', 'claude', '.mcp.json', '{ nope', /is not valid JSON/],
    ['an array', 'claude', '.mcp.json', '[]', /is not a table of settings/],
    [
      'servers that are not a table',
      'gemini',
      '.gemini/settings.json',
      '{"mcpServers": "none"}',
      /has "mcpServers" set to something that is not a table/,
    ],
    ['not TOML', 'codex', '.codex/config.toml', 'a = = 1', /is not valid TOML/],
  ] as const)(
    'leaves a file that is %s exactly as it was',
    (_label, harness, file, content, message) => {
      write(file, content);
      const error = thrownBy(() => installMcp(root, harness, 'node', ARGS));
      expect(isLooprigError(error, 'E_INVALID_INPUT')).toBe(true);
      expect(String(error)).toMatch(message);
      expect(read(file)).toBe(content);
    }
  );

  it('will not merge into OpenCode’s commented config', () => {
    write('opencode.jsonc', '{\n  // mine\n}\n');
    const error = thrownBy(() => installMcp(root, 'opencode', 'node', ARGS));
    expect(String(error)).toMatch(/opencode\.jsonc may hold comments/);
    expect(fs.existsSync(path.join(root, 'opencode.json'))).toBe(false);
  });
});

describe('detectHarnesses', () => {
  /** A directory to stand in for the PATH, holding the named programs. */
  function binWith(...names: string[]): string {
    const bin = path.join(root, 'bin');
    for (const name of names) write(path.join('bin', name), '');
    fs.mkdirSync(bin, {recursive: true});
    return bin;
  }

  it('finds nothing in an empty repository with an empty PATH', () => {
    expect(detectHarnesses(root, {searchPath: ''})).toEqual([]);
  });

  it('finds harnesses by what they leave in a repository', () => {
    write('CLAUDE.md', '# notes');
    fs.mkdirSync(path.join(root, '.gemini'));
    write('opencode.json', {});
    expect(detectHarnesses(root, {searchPath: ''})).toEqual([
      {harness: 'claude', because: 'CLAUDE.md is in this repository'},
      {harness: 'gemini', because: '.gemini is in this repository'},
      {harness: 'opencode', because: 'opencode.json is in this repository'},
    ]);
  });

  it('does not take AGENTS.md as a sign of any one harness', () => {
    write('AGENTS.md', '# shared');
    expect(detectHarnesses(root, {searchPath: ''})).toEqual([]);
  });

  /** What a harness's program file is called on this platform. */
  const programFile = (name: string): string =>
    process.platform === 'win32' ? `${name}.cmd` : name;

  it('finds a harness by its program on the PATH', () => {
    const bin = binWith(programFile('codex'));
    const found = detectHarnesses(root, {searchPath: bin});
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({harness: 'codex'});
    expect(found[0]?.because).toMatch(/codex is installed/);
  });

  it('searches every directory on the path, skipping empty entries', () => {
    const bin = binWith(programFile('gemini'));
    const searchPath = [path.join(root, 'nowhere'), '', bin].join(
      path.delimiter
    );
    expect(findProgram('gemini', {searchPath})?.toLowerCase()).toBe(
      path.join(bin, programFile('gemini')).toLowerCase()
    );
    expect(findProgram('claude', {searchPath})).toBeNull();
  });

  it('a folder named like the program is not the program', () => {
    fs.mkdirSync(path.join(root, 'bin', programFile('codex')), {
      recursive: true,
    });
    expect(
      findProgram('codex', {searchPath: path.join(root, 'bin')})
    ).toBeNull();
  });

  it('on Windows a program may have any extension Windows would run', () => {
    expect(programNames('claude', 'win32', '.EXE;.CMD')).toEqual([
      'claude',
      'claude.EXE',
      'claude.exe',
      'claude.CMD',
      'claude.cmd',
    ]);
    // With PATHEXT unset, the extensions Windows itself defaults to.
    expect(programNames('claude', 'win32', undefined)).toContain('claude.cmd');
  });

  it('elsewhere a program has exactly the name it is called by', () => {
    expect(programNames('claude', 'linux', '.EXE;.CMD')).toEqual(['claude']);
    expect(programNames('claude', 'darwin')).toEqual(['claude']);
  });
});
