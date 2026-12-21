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

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {withoutDatabase} from './plugin_start.js';
import {lastingCli, selfCommandsFor, startedByPlugin} from './self.js';
import {runIn, type CliResult} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-plugin-'));
  clearLilCaddieEnv();
  vi.stubEnv('CLAUDE_PROJECT_DIR', undefined);
  vi.stubEnv('GEMINI_PROJECT_DIR', undefined);
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]): Promise<CliResult> => runIn(root, argv);

function fromPlugin(
  argv: readonly string[],
  stdin?: string
): Promise<CliResult> {
  return runIn(
    root,
    argv,
    stdin,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    true
  );
}

const inRoot = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));
const inHome = (relative: string): boolean =>
  fs.existsSync(path.join(home, relative));

const LOOP = {
  name: 'work',
  phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
};

describe('a lilcaddie the plugin started', () => {
  it('is known by the program that was run, not by what lies beside it', () => {
    expect(startedByPlugin(path.join('x', 'dist', 'lilcaddie-plugin.js'))).toBe(
      true
    );
    expect(startedByPlugin(path.join('x', 'dist', 'lilcaddie.js'))).toBe(false);
  });

  it('names its own entry for a person to run, and its launcher where the name has to last', () => {
    const dist = path.join(root, 'dist');
    writeFixture(dist, 'lilcaddie.js', '');
    writeFixture(dist, 'lilcaddie-mcp.js', '');
    const io = {
      cwd: root,
      out: () => undefined,
      err: () => undefined,
      fromPlugin: true,
    };

    expect(selfCommandsFor(io, dist).cli).toMatch(/lilcaddie-plugin\.js"$/);
    expect(selfCommandsFor({...io, fromPlugin: false}, dist).cli).toMatch(
      /lilcaddie\.js"$/
    );
    expect(lastingCli(io)).toMatch(/\.lilcaddie\/bin\/lilcaddie"$/);
  });
});

describe('setup from the plugin', () => {
  it('sets the repository up and adds nothing to Claude Code’s settings, there or in the home directory', async () => {
    const result = await fromPlugin(['setup']);

    expect(result.err).toBe('');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/the plugin gives it the MCP server/);
    expect(inRoot('.lilcaddie/loops')).toBe(true);
    expect(fs.readFileSync(path.join(root, 'agents.toml'), 'utf8')).toMatch(
      /harnesses = \["claude"\]/
    );
    expect(inRoot('.mcp.json')).toBe(false);
    expect(inRoot('.claude/settings.json')).toBe(false);
    expect(inHome('.claude.json')).toBe(false);
    expect(inHome('.claude')).toBe(false);
    expect(inHome('.lilcaddie/shared.lock.json')).toBe(false);
  });

  it('refuses what would connect Claude Code a second time, before it writes anything', async () => {
    const result = await fromPlugin(['setup', '--project']);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/would be there twice/);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('refuses a harness the plugin does not connect', async () => {
    const result = await fromPlugin(['setup', '--harness', 'codex']);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/connects Claude Code only/);
    expect(result.err).toMatch(/npm install -g lilcaddie/);
  });

  it('--dry-run names no change to a harness’s settings', async () => {
    const result = await fromPlugin(['setup', '--dry-run']);

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).not.toMatch(/add the lilcaddie MCP server/);
    expect(fs.readdirSync(root)).toEqual([]);
  });
});

describe('update from the plugin', () => {
  it('leaves an installation `lilcaddie install` made as it was', async () => {
    await lilcaddie('install', '--harness', 'claude');
    writeFixture(root, '.lilcaddie/loops/work.json', LOOP);
    const before = [
      fs.readFileSync(path.join(home, '.claude.json'), 'utf8'),
      fs.readFileSync(path.join(home, '.claude/settings.json'), 'utf8'),
    ];

    const result = await fromPlugin(['update', '--harness', 'claude']);

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/launchers were left as they are/);
    expect([
      fs.readFileSync(path.join(home, '.claude.json'), 'utf8'),
      fs.readFileSync(path.join(home, '.claude/settings.json'), 'utf8'),
    ]).toEqual(before);
    expect(inRoot('.mcp.json')).toBe(false);
  });
});

describe('a hook of the plugin', () => {
  const start = (): Promise<CliResult> =>
    fromPlugin(['hook', 'claude', 'session-start'], '{}');

  it('does its work where no settings hold lilcaddie’s hooks', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', LOOP);
    await lilcaddie('start', 'work', '--goal', 'try the plugin');

    const result = await start();

    expect(result.out).toContain('additionalContext');
    expect(result.out).not.toContain('connected twice');
  });

  it('stands aside where the person’s settings hold them, and says so as the session starts', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', LOOP);
    await lilcaddie('install', '--harness', 'claude');

    expect(JSON.parse((await start()).out)).toEqual({
      systemMessage: expect.stringContaining('connected twice') as unknown,
    });
    const stop = await fromPlugin(['hook', 'claude', 'stop'], '{}');
    expect(stop).toEqual({code: EXIT_OK, out: '', err: ''});
  });

  it('stands aside for the hooks of the repository the session is in', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', LOOP);
    await lilcaddie('hooks', 'install', 'claude', '--project');

    expect((await start()).out).toContain('connected twice');
  });

  it('says nothing in a repository that has no project', async () => {
    await lilcaddie('install', '--harness', 'claude');

    expect(await start()).toEqual({code: EXIT_OK, out: '', err: ''});
  });

  it('leaves hooks that are not the plugin’s to run as before', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', LOOP);
    await lilcaddie('start', 'work', '--goal', 'try the plugin');
    await lilcaddie('install', '--harness', 'claude');

    const result = await runIn(root, ['hook', 'claude', 'session-start'], '{}');

    expect(result.out).toContain('additionalContext');
  });
});

describe('doctor, with the plugin on', () => {
  beforeEach(() => {
    writeFixture(root, '.lilcaddie/loops/work.json', LOOP);
    writeFixture(home, '.claude/settings.json', {
      enabledPlugins: {'lilcaddie@lilcaddie': true},
    });
    fs.mkdirSync(path.join(root, '.claude'));
  });

  it('takes the plugin as the connection, and does not send the person to `install`', async () => {
    const result = await lilcaddie('doctor');

    expect(result.out).toMatch(/✓ claude: the lilcaddie plugin gives it/);
    expect(result.out).not.toMatch(/claude: lilcaddie's MCP server is not in/);
    expect(result.out).not.toMatch(/→ lilcaddie install$/m);
  });

  it('says when lilcaddie is in the settings as well, and how to keep the plugin only', async () => {
    const installed = await lilcaddie('install', '--harness', 'claude');
    expect(installed.out).toMatch(/the lilcaddie plugin is on there too/);

    const result = await lilcaddie('doctor');

    expect(result.out).toMatch(/lilcaddie is also in your own settings/);
    expect(result.out).toMatch(/lilcaddie uninstall --harness claude/);
  });

  it('names the command that mends a launcher whose version is gone', async () => {
    writeFixture(
      home,
      '.lilcaddie/bin/lilcaddie',
      `#!/bin/sh\nexec node '${root}/gone/lilcaddie-plugin.js' "$@"\n`
    );

    const result = await lilcaddie('doctor');

    expect(result.out).toMatch(/which is no longer there/);
    expect(result.out).toMatch(/\/lilcaddie:update in Claude Code/);
  });
});

describe('the plugin without its SQLite package', () => {
  it('tells the person as the session starts, and fails no other hook', () => {
    const start = withoutDatabase(
      ['hook', 'claude', 'session-start'],
      "Cannot find package 'better-sqlite3'\nRequire stack:"
    );

    expect(JSON.parse(start.out ?? '')).toEqual({
      systemMessage: expect.stringMatching(
        /Cannot find package 'better-sqlite3'\).*npm is on your PATH/
      ) as unknown,
    });
    expect(withoutDatabase(['hook', 'claude', 'stop'], 'x')).toEqual({code: 0});
  });

  it('fails a command, and says why', () => {
    const reply = withoutDatabase(['doctor'], 'x');

    expect(reply.code).toBe(1);
    expect(reply.err).toMatch(/better-sqlite3/);
  });
});
