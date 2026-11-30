/**
 * Installing looprig for the person, in every repository, and how `setup`,
 * `update`, `hooks` and `doctor` follow where it is installed.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLooprigEnv,
  stubHome,
  writeFixture,
} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// install and setup write out skills and commands, and setup builds the code map.
allowLongTests();

let root: string;
/** Stands in for the home directory: nothing here may touch the real one. */
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-install-'));
  clearLooprigEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Fails on Windows if any command left the store open.
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const readHome = (relative: string): string =>
  fs.readFileSync(path.join(home, relative), 'utf8');
const inRoot = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));
const inHome = (relative: string): boolean =>
  fs.existsSync(path.join(home, relative));

describe('install', () => {
  it('puts looprig in each harness’s own settings, and nothing in the folder it is run in', async () => {
    const result = await looprig(
      'install',
      '--harness',
      'claude',
      '--harness',
      'opencode'
    );

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/MCP server added in ~\/\.claude\.json/);
    expect(result.out).toMatch(
      /MCP server added in ~\/\.config\/opencode\/opencode\.json/
    );
    expect(result.out).toMatch(/hooks added to ~\/\.claude\/settings\.json/);
    expect(result.out).toMatch(/OpenCode: no hooks/);
    // No user-scope shape has been run in its harness, and install says so.
    expect(result.out).toMatch(
      /Not yet run in a real harness from your own settings: .*Claude Code/
    );

    expect(JSON.parse(readHome('.claude.json'))).toMatchObject({
      mcpServers: {looprig: {}},
    });
    expect(readHome('.claude/settings.json')).toContain('hook claude stop');
    expect(readHome('.claude/commands/looprig-status.md')).toContain(
      'loop_status'
    );
    expect(inHome('.claude/skills/looprig-help/SKILL.md')).toBe(true);
    expect(inHome('.config/opencode/commands/looprig-status.md')).toBe(true);
    // Only the skills every flow shares. A flow's own skills hold one
    // repository's values; they are not installed here.
    expect(fs.readdirSync(path.join(home, '.claude/skills')).sort()).toEqual([
      'looprig-help',
      'looprig-visual-review',
    ]);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('changes nothing the second time', async () => {
    await looprig('install', '--harness', 'claude');
    const before = [
      readHome('.claude.json'),
      readHome('.claude/settings.json'),
    ];

    const again = await looprig('install', '--harness', 'claude');

    expect(again.code).toBe(EXIT_OK);
    expect(again.out).toMatch(/MCP server unchanged in ~\/\.claude\.json/);
    expect(again.out).toMatch(/hooks already in ~\/\.claude\/settings\.json/);
    expect(again.out).toMatch(/commands and skill are current/);
    expect([
      readHome('.claude.json'),
      readHome('.claude/settings.json'),
    ]).toEqual(before);
  });

  it('keeps what a person’s settings already hold', async () => {
    writeFixture(home, '.claude.json', {
      numStartups: 3,
      mcpServers: {other: {command: 'theirs'}},
    });
    writeFixture(home, '.claude/settings.json', {model: 'opus'});

    await looprig('install', '--harness', 'claude');

    expect(JSON.parse(readHome('.claude.json'))).toMatchObject({
      numStartups: 3,
      mcpServers: {other: {command: 'theirs'}, looprig: {}},
    });
    expect(JSON.parse(readHome('.claude/settings.json'))).toMatchObject({
      model: 'opus',
    });
  });

  it('--dry-run says what it would do and does none of it', async () => {
    const result = await looprig('install', '--harness', 'codex', '--dry-run');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Codex CLI: add the looprig MCP server/);
    expect(result.out).toMatch(/Nothing was changed/);
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('finds the harnesses from what is in the home directory', async () => {
    fs.mkdirSync(path.join(home, '.gemini'));
    vi.stubEnv('PATH', '');
    const result = await looprig('install', '--no-hooks');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /Gemini CLI — \.gemini is in your home directory/
    );
    expect(inHome('.gemini/settings.json')).toBe(true);
    expect(inHome('.claude.json')).toBe(false);
  });

  it('asks which harness when it cannot tell', async () => {
    vi.stubEnv('PATH', '');
    const result = await looprig('install');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/none was found on this machine/);
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('inside an agent, does everything but the hooks, and says who installs them', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await looprig('install', '--harness', 'claude');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /hooks not installed, because this is running inside an agent/
    );
    expect(result.out).toMatch(/looprig hooks install claude$/m);
    expect(inHome('.claude/settings.json')).toBe(false);
    expect(inHome('.claude.json')).toBe(true);
  });

  it('refuses to replace a command a person keeps under the same name, before connecting anything', async () => {
    writeFixture(home, '.claude/commands/looprig-status.md', 'mine\n');

    const refused = await looprig('install', '--harness', 'claude');

    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain(
      '.claude/commands/looprig-status.md (foreign)'
    );
    expect(readHome('.claude/commands/looprig-status.md')).toBe('mine\n');
    expect(inHome('.claude.json')).toBe(false);

    const forced = await looprig('install', '--harness', 'claude', '--force');
    expect(forced.code).toBe(EXIT_OK);
    expect(readHome('.claude/commands/looprig-status.md')).not.toBe('mine\n');
  });

  it('--project installs into this repository, as setup --project does', async () => {
    const result = await looprig(
      'install',
      '--project',
      '--harness',
      'claude',
      '--no-hooks'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/MCP server added in \.mcp\.json/);
    expect(inRoot('.looprig/loops/example.json')).toBe(true);
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('refuses --user together with --project', async () => {
    const result = await looprig('install', '--user', '--project');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/cannot both be given/);
  });
});

describe('a repository below the home directory, once looprig is installed there', () => {
  it('is not taken for a project until it has a .looprig of its own', async () => {
    await looprig('install', '--harness', 'claude');
    const repository = path.join(home, 'work', 'repository');
    fs.mkdirSync(repository, {recursive: true});

    // The hook every session now runs does nothing here, and says nothing.
    const hook = await runIn(repository, ['hook', 'claude', 'stop'], '{}');
    expect(hook).toEqual({code: EXIT_OK, out: '', err: ''});
    const status = await runIn(repository, ['status']);
    expect(status.code).toBe(EXIT_ERROR);
    expect(status.err).toMatch(/No \.looprig directory found/);
    // And nothing made ~/.looprig into a record.
    expect(inHome('.looprig/state')).toBe(false);
  });
});

describe('setup, where looprig is installed for the person', () => {
  it('connects the harness in the person’s own settings and keeps the repository’s part in the repository', async () => {
    const result = await looprig('setup', '--harness', 'claude');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/MCP server added in ~\/\.claude\.json/);
    expect(result.out).toMatch(/hooks added to ~\/\.claude\/settings\.json/);
    expect(result.out).toMatch(/Created \.looprig\/ with an example loop/);

    // The repository's own: its project, and its flows' skills and commands.
    expect(read('agents.toml')).toContain('harnesses = ["claude"]');
    expect(inRoot('.claude/commands/looprig-feature.md')).toBe(true);
    // Nothing that names this machine was written into it.
    expect(inRoot('.mcp.json')).toBe(false);
    expect(inRoot('.claude/settings.json')).toBe(false);
    expect(inHome('.claude.json')).toBe(true);
    expect(result.out).toMatch(/nothing machine-specific was written into/);

    expect((await looprig('start', 'example')).code).toBe(EXIT_OK);
  });

  it('--project does not add a second set of hooks beside the person’s own, unless asked', async () => {
    await looprig('install', '--harness', 'claude');

    const result = await looprig('setup', '--project', '--harness', 'claude');

    expect(result.out).toMatch(
      /hooks are already in your own settings, which serve every repository/
    );
    expect(inRoot('.claude/settings.json')).toBe(false);
    expect(inRoot('.mcp.json')).toBe(true);

    const asked = await looprig(
      'setup',
      '--project',
      '--harness',
      'claude',
      '--hooks'
    );
    expect(asked.out).toMatch(/hooks added to \.claude\/settings\.json/);
  });

  it('says so when the repository’s own hooks would run beside the person’s', async () => {
    await looprig('setup', '--project', '--harness', 'claude');

    const result = await looprig('setup', '--harness', 'claude');

    expect(result.out).toMatch(
      /each would run twice here\. Take the repository’s out: looprig hooks uninstall claude --project/
    );
  });
});

describe('update, where looprig is installed for the person', () => {
  it('refreshes the person’s own entry and adds none to the repository', async () => {
    await looprig('setup', '--harness', 'claude');
    // As an older looprig, installed somewhere else, would have left it.
    writeFixture(home, '.claude.json', {
      mcpServers: {looprig: {command: 'node', args: ['/old/place/mcp.js']}},
    });

    const result = await looprig('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/MCP server updated in ~\/\.claude\.json/);
    expect(readHome('.claude.json')).not.toContain('/old/place');
    expect(result.out).toMatch(/hooks already in ~\/\.claude\/settings\.json/);
    expect(result.out).not.toMatch(/No looprig hooks are installed here/);
    expect(inRoot('.mcp.json')).toBe(false);
    expect(inRoot('.claude/settings.json')).toBe(false);
  });

  it('does not turn the person’s hooks on where install left them out', async () => {
    await looprig('setup', '--harness', 'claude', '--no-hooks');

    await looprig('update');

    expect(inHome('.claude/settings.json')).toBe(false);
  });
});

describe('uninstall', () => {
  it('takes out what install put in, and leaves the rest', async () => {
    writeFixture(home, '.claude.json', {
      mcpServers: {other: {command: 'theirs'}},
    });
    writeFixture(home, '.claude/settings.json', {model: 'opus'});
    writeFixture(home, '.claude/commands/mine.md', 'My own.\n');
    await looprig('setup', '--harness', 'claude');

    const result = await looprig('uninstall');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /hooks removed from ~\/\.claude\/settings\.json/
    );
    expect(result.out).toMatch(/MCP server removed from ~\/\.claude\.json/);
    expect(JSON.parse(readHome('.claude.json'))).toEqual({
      mcpServers: {other: {command: 'theirs'}},
    });
    expect(JSON.parse(readHome('.claude/settings.json'))).toEqual({
      model: 'opus',
    });
    expect(inHome('.claude/commands/looprig-status.md')).toBe(false);
    expect(inHome('.claude/skills/looprig-help')).toBe(false);
    expect(readHome('.claude/commands/mine.md')).toBe('My own.\n');
    // The repository keeps its project and its own commands.
    expect(inRoot('.looprig/loops/example.json')).toBe(true);
    expect(inRoot('.claude/commands/looprig-feature.md')).toBe(true);
  });

  it('for one harness, leaves the files the others still use', async () => {
    await looprig('install', '--harness', 'claude', '--harness', 'gemini');

    const result = await looprig('uninstall', '--harness', 'gemini');

    expect(result.out).toMatch(
      /MCP server removed from ~\/\.gemini\/settings\.json/
    );
    expect(readHome('.claude.json')).toContain('looprig');
    expect(inHome('.claude/commands/looprig-status.md')).toBe(true);
  });
});

describe('hooks install', () => {
  it('goes into the person’s own settings unless --project is given', async () => {
    const installed = await looprig('hooks', 'install', 'claude');
    expect(installed.code).toBe(EXIT_OK);
    expect(installed.out).toMatch(
      /Added hooks to ~\/\.claude\/settings\.json: SessionStart/
    );
    expect(installed.out).toMatch(/looprig hooks uninstall claude$/m);
    expect(readHome('.claude/settings.json')).toContain(
      'looprig hook claude stop'
    );
    expect(fs.readdirSync(root)).toEqual([]);

    const removed = await looprig('hooks', 'uninstall', 'claude');
    expect(removed.out).toMatch(
      /Removed hooks from ~\/\.claude\/settings\.json/
    );
    expect(readHome('.claude/settings.json')).not.toContain('looprig hook');
  });
});

describe('mcp config', () => {
  it('names the person’s own file, or the repository’s with --project', async () => {
    expect((await looprig('mcp', 'config', 'claude')).out).toMatch(
      /^Merge this into ~\/\.claude\.json:/
    );
    expect((await looprig('mcp', 'config', 'claude', '--project')).out).toMatch(
      /^Merge this into \.mcp\.json:/
    );
    expect((await looprig('mcp', 'config', 'opencode')).out).toMatch(
      /^Merge this into ~\/\.config\/opencode\/opencode\.json:/
    );
  });
});

describe('doctor', () => {
  it('counts a harness connected by the person’s own settings as connected', async () => {
    await looprig('setup', '--harness', 'claude');

    const result = await looprig('doctor');

    expect(result.out).toMatch(
      /✓ claude: looprig's MCP server is in ~\/\.claude\.json, for every repository\./
    );
    expect(result.out).toMatch(
      /✓ claude: looprig's hooks are installed, in your own settings\./
    );
  });

  it('says when hooks are installed twice', async () => {
    await looprig('setup', '--project', '--harness', 'claude');
    await looprig('install', '--harness', 'claude');

    const result = await looprig('doctor');

    expect(result.out).toMatch(/so each runs twice here/);
    expect(result.out).toMatch(/→ looprig hooks uninstall claude --project/);
  });

  it('names both places when a harness the repository uses is connected in neither', async () => {
    writeFixture(root, '.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'do'}],
    });
    writeFixture(root, 'CLAUDE.md', '# notes\n');

    const result = await looprig('doctor');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(
      /✗ claude: looprig's MCP server is not in ~\/\.claude\.json or \.mcp\.json/
    );
  });
});
