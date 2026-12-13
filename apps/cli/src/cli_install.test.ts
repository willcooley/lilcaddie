import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {addToUserPath, setPathRegistryForTests} from '@lilcaddie/harness';
import {toPosix} from '@lilcaddie/shared';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-install-'));
  clearLilCaddieEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const readHome = (relative: string): string =>
  fs.readFileSync(path.join(home, relative), 'utf8');
const inRoot = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));
const inHome = (relative: string): boolean =>
  fs.existsSync(path.join(home, relative));

describe('install', () => {
  it('puts lilcaddie in each harness’s own settings, and nothing in the folder it is run in', async () => {
    const result = await lilcaddie(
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
    expect(result.out).toMatch(
      /Not yet run in a real harness from your own settings: .*Claude Code/
    );

    expect(JSON.parse(readHome('.claude.json'))).toMatchObject({
      mcpServers: {lilcaddie: {}},
    });
    expect(readHome('.claude/settings.json')).toContain('hook claude stop');
    expect(readHome('.claude/commands/lilcaddie-status.md')).toContain(
      'loop_status'
    );
    expect(inHome('.claude/skills/lilcaddie-help/SKILL.md')).toBe(true);
    expect(inHome('.config/opencode/commands/lilcaddie-status.md')).toBe(true);
    expect(fs.readdirSync(path.join(home, '.claude/skills')).sort()).toEqual([
      'lilcaddie-help',
      'lilcaddie-visual-review',
    ]);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('changes nothing the second time', async () => {
    await lilcaddie('install', '--harness', 'claude');
    const before = [
      readHome('.claude.json'),
      readHome('.claude/settings.json'),
    ];

    const again = await lilcaddie('install', '--harness', 'claude');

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

    await lilcaddie('install', '--harness', 'claude');

    expect(JSON.parse(readHome('.claude.json'))).toMatchObject({
      numStartups: 3,
      mcpServers: {other: {command: 'theirs'}, lilcaddie: {}},
    });
    expect(JSON.parse(readHome('.claude/settings.json'))).toMatchObject({
      model: 'opus',
    });
  });

  it('--dry-run says what it would do and does none of it', async () => {
    const result = await lilcaddie(
      'install',
      '--harness',
      'codex',
      '--dry-run'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Codex CLI: add the lilcaddie MCP server/);
    expect(result.out).toMatch(/Nothing was changed/);
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('finds the harnesses from what is in the home directory', async () => {
    fs.mkdirSync(path.join(home, '.gemini'));
    vi.stubEnv('PATH', '');
    const result = await lilcaddie('install', '--no-hooks');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /Gemini CLI — \.gemini is in your home directory/
    );
    expect(inHome('.gemini/settings.json')).toBe(true);
    expect(inHome('.claude.json')).toBe(false);
  });

  it('asks which harness when it cannot tell', async () => {
    vi.stubEnv('PATH', '');
    const result = await lilcaddie('install');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/none was found on this machine/);
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('inside an agent, does everything but the hooks, and says who installs them', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await lilcaddie('install', '--harness', 'claude');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /hooks not installed, because this is running inside an agent/
    );
    expect(result.out).toMatch(/lilcaddie hooks install claude$/m);
    expect(inHome('.claude/settings.json')).toBe(false);
    expect(inHome('.claude.json')).toBe(true);
  });

  it('refuses to replace a command a person keeps under the same name, before connecting anything', async () => {
    writeFixture(home, '.claude/commands/lilcaddie-status.md', 'mine\n');

    const refused = await lilcaddie('install', '--harness', 'claude');

    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain(
      '.claude/commands/lilcaddie-status.md (foreign)'
    );
    expect(readHome('.claude/commands/lilcaddie-status.md')).toBe('mine\n');
    expect(inHome('.claude.json')).toBe(false);

    const forced = await lilcaddie('install', '--harness', 'claude', '--force');
    expect(forced.code).toBe(EXIT_OK);
    expect(readHome('.claude/commands/lilcaddie-status.md')).not.toBe('mine\n');
  });

  it('--project installs into this repository, as setup --project does', async () => {
    const result = await lilcaddie(
      'install',
      '--project',
      '--harness',
      'claude',
      '--no-hooks'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/MCP server added in \.mcp\.json/);
    expect(inRoot('.lilcaddie/loops/example.json')).toBe(true);
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('refuses --user together with --project', async () => {
    const result = await lilcaddie('install', '--user', '--project');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/cannot both be given/);
  });
});

describe('install --add-to-path', () => {
  const bin = (): string => toPosix(path.join(home, '.lilcaddie', 'bin'));

  it('--dry-run says where the folder would be added, and adds nothing', async () => {
    vi.stubEnv('SHELL', '/bin/zsh');
    const result = await lilcaddie(
      'install',
      '--harness',
      'claude',
      '--add-to-path',
      '--dry-run'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /· add .*\/\.lilcaddie\/bin to (your own PATH, in the registry|~\/\.zshrc)/
    );
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('is refused inside an agent process, before anything is installed', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await lilcaddie(
      'install',
      '--harness',
      'claude',
      '--add-to-path'
    );
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Refusing to change your PATH/);
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('is refused together with --project, which writes no launchers', async () => {
    const result = await lilcaddie('install', '--project', '--add-to-path');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/--add-to-path goes with an install for you/);
    expect(fs.readdirSync(root)).toEqual([]);
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('adds nothing where there are no launchers for the folder to hold', async () => {
    const result = await lilcaddie(
      'install',
      '--harness',
      'claude',
      '--add-to-path'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/No launchers written/);
    expect(result.out).toMatch(/Nothing was added to your PATH/);
    expect(inHome('.lilcaddie/path.json')).toBe(false);
  });

  it('is undone by uninstall, which takes out the folder install added', async () => {
    let held = 'C:/Tools';
    setPathRegistryForTests({
      read: () => held,
      write: value => {
        held = value;
      },
    });
    vi.stubEnv('SHELL', '/bin/zsh');
    try {
      await lilcaddie('install', '--harness', 'claude');
      addToUserPath(path.join(home, '.lilcaddie'), bin());

      const result = await lilcaddie('uninstall');

      expect(result.code).toBe(EXIT_OK);
      expect(result.out).toMatch(
        /✓ .*\/\.lilcaddie\/bin taken off (your own PATH, in the registry|~\/\.zshrc)\./
      );
      expect(held).toBe('C:/Tools');
      expect(inHome('.lilcaddie/path.json')).toBe(false);
    } finally {
      setPathRegistryForTests(null);
    }
  });

  it('where the folder is not on the PATH, doctor names the flag that puts it there', async () => {
    vi.stubEnv('PATH', home);

    const result = await lilcaddie('doctor');
    expect(result.out).toMatch(/→ lilcaddie install --add-to-path/);
  });
});

describe('a repository below the home directory, once lilcaddie is installed there', () => {
  it('is not taken for a project until it has a .lilcaddie of its own', async () => {
    await lilcaddie('install', '--harness', 'claude');
    const repository = path.join(home, 'work', 'repository');
    fs.mkdirSync(repository, {recursive: true});

    const hook = await runIn(repository, ['hook', 'claude', 'stop'], '{}');
    expect(hook).toEqual({code: EXIT_OK, out: '', err: ''});
    const status = await runIn(repository, ['status']);
    expect(status.code).toBe(EXIT_ERROR);
    expect(status.err).toMatch(/No \.lilcaddie directory found/);
    expect(inHome('.lilcaddie/state')).toBe(false);
  });
});

describe('setup, where lilcaddie is installed for the person', () => {
  it('connects the harness in the person’s own settings and keeps the repository’s part in the repository', async () => {
    const result = await lilcaddie('setup', '--harness', 'claude');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/MCP server added in ~\/\.claude\.json/);
    expect(result.out).toMatch(/hooks added to ~\/\.claude\/settings\.json/);
    expect(result.out).toMatch(/Created \.lilcaddie\/ with an example loop/);

    expect(read('agents.toml')).toContain('harnesses = ["claude"]');
    expect(inRoot('.claude/commands/lilcaddie-feature.md')).toBe(true);
    expect(inRoot('.mcp.json')).toBe(false);
    expect(inRoot('.claude/settings.json')).toBe(false);
    expect(inHome('.claude.json')).toBe(true);
    expect(result.out).toMatch(/nothing machine-specific was written into/);

    expect((await lilcaddie('start', 'example')).code).toBe(EXIT_OK);
  });

  it('--project does not add a second set of hooks beside the person’s own, unless asked', async () => {
    await lilcaddie('install', '--harness', 'claude');

    const result = await lilcaddie('setup', '--project', '--harness', 'claude');

    expect(result.out).toMatch(
      /hooks are already in your own settings, which serve every repository/
    );
    expect(inRoot('.claude/settings.json')).toBe(false);
    expect(inRoot('.mcp.json')).toBe(true);

    const asked = await lilcaddie(
      'setup',
      '--project',
      '--harness',
      'claude',
      '--hooks'
    );
    expect(asked.out).toMatch(/hooks added to \.claude\/settings\.json/);
  });

  it('says so when the repository’s own hooks would run beside the person’s', async () => {
    await lilcaddie('setup', '--project', '--harness', 'claude');

    const result = await lilcaddie('setup', '--harness', 'claude');

    expect(result.out).toMatch(
      /each would run twice here\. Take the repository’s out: lilcaddie hooks uninstall claude --project/
    );
  });
});

describe('update, where lilcaddie is installed for the person', () => {
  it('refreshes the person’s own entry and adds none to the repository', async () => {
    await lilcaddie('setup', '--harness', 'claude');
    writeFixture(home, '.claude.json', {
      mcpServers: {lilcaddie: {command: 'node', args: ['/old/place/mcp.js']}},
    });

    const result = await lilcaddie('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/MCP server updated in ~\/\.claude\.json/);
    expect(readHome('.claude.json')).not.toContain('/old/place');
    expect(result.out).toMatch(/hooks already in ~\/\.claude\/settings\.json/);
    expect(result.out).not.toMatch(/No lilcaddie hooks are installed here/);
    expect(inRoot('.mcp.json')).toBe(false);
    expect(inRoot('.claude/settings.json')).toBe(false);
  });

  it('does not turn the person’s hooks on where install left them out', async () => {
    await lilcaddie('setup', '--harness', 'claude', '--no-hooks');

    await lilcaddie('update');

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
    await lilcaddie('setup', '--harness', 'claude');

    const result = await lilcaddie('uninstall');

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
    expect(inHome('.claude/commands/lilcaddie-status.md')).toBe(false);
    expect(inHome('.claude/skills/lilcaddie-help')).toBe(false);
    expect(readHome('.claude/commands/mine.md')).toBe('My own.\n');
    expect(inRoot('.lilcaddie/loops/example.json')).toBe(true);
    expect(inRoot('.claude/commands/lilcaddie-feature.md')).toBe(true);
  });

  it('for one harness, leaves the files the others still use', async () => {
    await lilcaddie('install', '--harness', 'claude', '--harness', 'gemini');

    const result = await lilcaddie('uninstall', '--harness', 'gemini');

    expect(result.out).toMatch(
      /MCP server removed from ~\/\.gemini\/settings\.json/
    );
    expect(readHome('.claude.json')).toContain('lilcaddie');
    expect(inHome('.claude/commands/lilcaddie-status.md')).toBe(true);
  });
});

describe('hooks install', () => {
  it('goes into the person’s own settings unless --project is given', async () => {
    const installed = await lilcaddie('hooks', 'install', 'claude');
    expect(installed.code).toBe(EXIT_OK);
    expect(installed.out).toMatch(
      /Added hooks to ~\/\.claude\/settings\.json: SessionStart/
    );
    expect(installed.out).toMatch(/lilcaddie hooks uninstall claude$/m);
    expect(readHome('.claude/settings.json')).toContain(
      'lilcaddie hook claude stop'
    );
    expect(fs.readdirSync(root)).toEqual([]);

    const removed = await lilcaddie('hooks', 'uninstall', 'claude');
    expect(removed.out).toMatch(
      /Removed hooks from ~\/\.claude\/settings\.json/
    );
    expect(readHome('.claude/settings.json')).not.toContain('lilcaddie hook');
  });
});

describe('mcp config', () => {
  it('names the person’s own file, or the repository’s with --project', async () => {
    expect((await lilcaddie('mcp', 'config', 'claude')).out).toMatch(
      /^Merge this into ~\/\.claude\.json:/
    );
    expect(
      (await lilcaddie('mcp', 'config', 'claude', '--project')).out
    ).toMatch(/^Merge this into \.mcp\.json:/);
    expect((await lilcaddie('mcp', 'config', 'opencode')).out).toMatch(
      /^Merge this into ~\/\.config\/opencode\/opencode\.json:/
    );
  });
});

function lilcaddieOnPath(): void {
  writeFixture(home, 'bin/lilcaddie', '');
  writeFixture(home, 'bin/lilcaddie.cmd', '');
  vi.stubEnv('PATH', path.join(home, 'bin'));
}

describe('doctor', () => {
  it('counts a harness connected by the person’s own settings as connected', async () => {
    await lilcaddie('setup', '--harness', 'claude');
    lilcaddieOnPath();

    const result = await lilcaddie('doctor');

    expect(result.out).toMatch(
      /✓ claude: lilcaddie's MCP server is in ~\/\.claude\.json, for every repository\./
    );
    expect(result.out).toMatch(
      /✓ claude: lilcaddie's hooks are installed, in your own settings\./
    );
  });

  it('says when hooks are installed twice', async () => {
    await lilcaddie('setup', '--project', '--harness', 'claude');
    await lilcaddie('install', '--harness', 'claude');
    lilcaddieOnPath();

    const result = await lilcaddie('doctor');

    expect(result.out).toMatch(/so each runs twice here/);
    expect(result.out).toMatch(/→ lilcaddie hooks uninstall claude --project/);
  });

  it('names both places when a harness the repository uses is connected in neither', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do'}],
    });
    writeFixture(root, 'CLAUDE.md', '# notes\n');

    const result = await lilcaddie('doctor');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(
      /✗ claude: lilcaddie's MCP server is not in ~\/\.claude\.json or \.mcp\.json/
    );
  });
});
