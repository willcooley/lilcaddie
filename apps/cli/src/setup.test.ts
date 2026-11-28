/**
 * The commands a developer uses to set a project up and extend it: version,
 * init, validate, schema, sync, and installing hooks.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {clearLooprigEnv, writeFixture} from '@looprig/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-setup-'));
  clearLooprigEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Fails on Windows if any command left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);
const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');

function writeProject(): void {
  write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
}

describe('--version', () => {
  it('prints the version in the manifest', async () => {
    const result = await looprig('--version');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('init', () => {
  it('leaves a project that validates, runs and reports', async () => {
    await looprig('init');
    for (const kind of ['loop', 'orchestrator', 'artifact', 'config']) {
      expect(
        fs.existsSync(path.join(root, `.looprig/schema/${kind}.schema.json`))
      ).toBe(true);
    }
    // The example names its schema, so an editor checks it from the start.
    expect(read('.looprig/loops/example.json')).toContain(
      '"$schema": "../schema/loop.schema.json"'
    );
    const valid = await looprig('validate');
    expect(valid.code).toBe(EXIT_OK);
    expect(valid.out).toMatch(/Every definition is valid/);

    await looprig('start', 'example');
    await looprig('evidence', 'add', 'done', 'by hand');
    expect((await looprig('advance')).out).toMatch(/^completed/);
    const [report] = fs.readdirSync(path.join(root, '.looprig/reports'));
    expect(read(`.looprig/reports/${report ?? ''}`)).toContain(
      '- done: by hand'
    );
    expect((await looprig('artifact', 'verify')).code).toBe(EXIT_OK);
  });
});

describe('validate', () => {
  it('says which custom gate has no file, and exits "not yet"', async () => {
    write('.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'custom', name: 'ready'}]}],
    });
    const missing = await looprig('validate');
    expect(missing.code).toBe(EXIT_NOT_YET);
    expect(missing.out).toMatch(
      /custom gate "ready" has no file\. Create \.looprig\/gates\/ready\.mjs/
    );

    write(
      '.looprig/gates/ready.mjs',
      'export default () => ({pass: true, message: "ok"});'
    );
    expect((await looprig('validate')).code).toBe(EXIT_OK);
  });

  it('mentions a skill it cannot find without calling it an error', async () => {
    write('.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', skill: 'review'}],
    });
    const noted = await looprig('validate');
    expect(noted.code).toBe(EXIT_OK);
    expect(noted.out).toMatch(/names the skill "review"/);
    write('.looprig/skills/review/SKILL.md', '# Review\n');
    expect((await looprig('validate')).out).not.toMatch(/names the skill/);
  });

  it('reports a broken definition as an error, naming the file', async () => {
    write('.looprig/loops/work.json', '{ broken');
    const result = await looprig('validate');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('.looprig/loops/work.json');
  });
});

describe('schema', () => {
  it('prints one kind, and refuses a kind it does not have', async () => {
    const printed = await looprig('schema', 'loop');
    expect(printed.code).toBe(EXIT_OK);
    expect(JSON.parse(printed.out)).toMatchObject({type: 'object'});
    const unknown = await looprig('schema', 'banana');
    expect(unknown.code).toBe(EXIT_ERROR);
    expect(unknown.err).toMatch(/loop, orchestrator, artifact, config/);
  });

  it('--write puts all four into the project', async () => {
    writeProject();
    const result = await looprig('schema', '--write');
    expect(result.code).toBe(EXIT_OK);
    expect(
      JSON.parse(read('.looprig/schema/config.schema.json'))
    ).toMatchObject({type: 'object'});
    // The schemas folder is not mistaken for definitions.
    expect((await looprig('validate')).code).toBe(EXIT_OK);
  });
});

describe('sync', () => {
  it('--check exits "not yet" until sync has run, then 0', async () => {
    writeProject();
    write('.looprig/skills/review/SKILL.md', '# Review\n');
    const before = await looprig('sync', '--check');
    expect(before.code).toBe(EXIT_NOT_YET);
    expect(before.out).toMatch(
      /✗ \.claude\/skills\/review\/SKILL\.md — missing/
    );

    const applied = await looprig('sync');
    expect(applied.code).toBe(EXIT_OK);
    expect(applied.out).toMatch(
      /· \.agents\/skills\/review\/SKILL\.md — written/
    );
    expect((await looprig('sync', '--check')).code).toBe(EXIT_OK);
    expect((await looprig('sync')).out).toMatch(/Already in sync/);
  });

  it('a conflict is an error that names the file', async () => {
    writeProject();
    write('.looprig/skills/review/SKILL.md', '# Review\n');
    write('.claude/skills/review/SKILL.md', 'mine\n');
    const result = await looprig('sync');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('.claude/skills/review/SKILL.md (foreign)');
  });

  it('refuses a harness it does not know', async () => {
    writeProject();
    const result = await looprig('sync', '--harness', 'vim');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Unknown harness "vim"/);
  });
});

describe('hooks install', () => {
  it('merges the hooks, and uninstall takes them out again', async () => {
    writeProject();
    const installed = await looprig('hooks', 'install', 'claude');
    expect(installed.code).toBe(EXIT_OK);
    expect(installed.out).toMatch(
      /Added hooks to \.claude\/settings\.json: SessionStart, Stop, PreToolUse/
    );
    expect(read('.claude/settings.json')).toContain('looprig hook claude stop');

    const removed = await looprig('hooks', 'uninstall', 'claude');
    expect(removed.out).toMatch(/Removed hooks from \.claude\/settings\.json/);
    expect(read('.claude/settings.json')).not.toContain('looprig hook');
  });

  it('is refused inside an agent process', async () => {
    writeProject();
    vi.stubEnv('CLAUDECODE', '1');
    const result = await looprig('hooks', 'install', 'claude');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Refusing to install hooks/);
    expect(fs.existsSync(path.join(root, '.claude'))).toBe(false);
  });
});

describe('mcp config', () => {
  it('prints an entry for the harness', async () => {
    const result = await looprig(
      'mcp',
      'config',
      'codex',
      '--command',
      'node',
      '--arg',
      'C:/x y/bin.js'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('[mcp_servers.looprig]');
    expect(result.out).toContain('args = ["C:/x y/bin.js"]');
  });
});

describe('setup', () => {
  it('takes an empty repository to one an agent can run a loop in', async () => {
    const result = await looprig(
      'setup',
      '--harness',
      'claude',
      '--harness',
      'gemini'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Created \.looprig\/ with an example loop/);
    expect(result.out).toMatch(/Created agents\.toml/);
    expect(result.out).toMatch(/Claude Code: MCP server added in \.mcp\.json/);
    expect(result.out).toMatch(
      /Gemini CLI: MCP server added in \.gemini\/settings\.json/
    );
    // Only Claude Code's shape has been run in its harness, and setup says so.
    expect(result.out).toMatch(/Not yet run in a real harness: Gemini CLI/);

    expect(read('agents.toml')).toContain('harnesses = ["claude", "gemini"]');
    expect(JSON.parse(read('.mcp.json'))).toMatchObject({
      mcpServers: {looprig: {}},
    });
    // No hooks unless asked.
    expect(fs.existsSync(path.join(root, '.claude/settings.json'))).toBe(false);
    expect((await looprig('validate')).code).toBe(EXIT_OK);
    expect((await looprig('start', 'example')).code).toBe(EXIT_OK);
  });

  it('changes nothing the second time', async () => {
    await looprig('setup', '--harness', 'claude');
    const before = [read('agents.toml'), read('.mcp.json')];
    const again = await looprig('setup');
    expect(again.code).toBe(EXIT_OK);
    expect(again.out).toMatch(/Harnesses, from agents\.toml: claude/);
    expect(again.out).toMatch(/MCP server unchanged/);
    expect([read('agents.toml'), read('.mcp.json')]).toEqual(before);
  });

  it('--dry-run says what it would do and does none of it', async () => {
    const result = await looprig('setup', '--harness', 'codex', '--dry-run');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/create \.looprig\/ with an example loop/);
    expect(result.out).toMatch(/Codex CLI: add the looprig MCP server/);
    expect(result.out).toMatch(/Nothing was changed/);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('finds the harness from what is in the repository', async () => {
    write('GEMINI.md', '# notes');
    vi.stubEnv('PATH', '');
    const result = await looprig('setup');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Gemini CLI — GEMINI\.md is in this repository/);
    expect(read('agents.toml')).toContain('harnesses = ["gemini"]');
  });

  it('asks which harness when it cannot tell', async () => {
    vi.stubEnv('PATH', '');
    const result = await looprig('setup');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/No harness was named and none was found here/);
    expect(fs.existsSync(path.join(root, 'agents.toml'))).toBe(false);
  });

  it('--hooks installs hooks, skipping a harness that has no settings file', async () => {
    const result = await looprig(
      'setup',
      '--harness',
      'claude',
      '--harness',
      'opencode',
      '--hooks'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /Claude Code: hooks added to \.claude\/settings\.json/
    );
    expect(result.out).toMatch(/OpenCode: no hooks/);
    expect(read('.claude/settings.json')).toContain('hook claude stop');
  });

  it('--hooks is refused inside an agent process', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await looprig('setup', '--harness', 'claude', '--hooks');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Refusing to install hooks/);
  });

  it('installs declared commands and writes them out for the chosen harnesses', async () => {
    write('shared/commands/fix-issue.md', 'Fix issue $ARGUMENTS.\n');
    write(
      'agents.toml',
      'version = 1\n\n[[commands]]\nname = "fix-issue"\nsource = "path:shared"\n'
    );
    const result = await looprig(
      'setup',
      '--harness',
      'claude',
      '--harness',
      'gemini'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/1 command\(s\) from agents\.toml installed/);
    expect(read('.looprig/commands/fix-issue.md')).toBe(
      'Fix issue $ARGUMENTS.\n'
    );
    expect(read('.claude/commands/fix-issue.md')).toBe(
      'Fix issue $ARGUMENTS.\n'
    );
    expect(read('.gemini/commands/fix-issue.toml')).toContain(
      'Fix issue {{args}}.'
    );
    // OpenCode was not chosen, so nothing was written for it.
    expect(fs.existsSync(path.join(root, '.opencode'))).toBe(false);
  });
});

describe('commands install', () => {
  function declare(): void {
    writeProject();
    write('shared/commands/fix-issue.md', 'Fix issue $ARGUMENTS.\n');
    write(
      'agents.toml',
      'version = 1\n\n[looprig]\nharnesses = ["claude"]\n\n[[commands]]\nname = "fix-issue"\nsource = "path:shared"\n'
    );
  }

  it('--check exits "not yet" until it has run, then 0', async () => {
    declare();
    const before = await looprig('commands', 'install', '--check');
    expect(before.code).toBe(EXIT_NOT_YET);
    expect(before.out).toMatch(/✗ fix-issue — missing \(path:shared\)/);

    const installed = await looprig('commands', 'install');
    expect(installed.code).toBe(EXIT_OK);
    expect(installed.out).toMatch(/· fix-issue — written \(path:shared\)/);
    // Written out only for the harness agents.toml names.
    expect(read('.claude/commands/fix-issue.md')).toBe(
      'Fix issue $ARGUMENTS.\n'
    );
    expect(fs.existsSync(path.join(root, '.gemini'))).toBe(false);

    expect((await looprig('commands', 'install', '--check')).code).toBe(
      EXIT_OK
    );
    expect((await looprig('commands', 'install')).out).toMatch(
      /Every command is already installed/
    );
  });

  it('--no-sync installs without writing the harness files', async () => {
    declare();
    await looprig('commands', 'install', '--no-sync');
    expect(read('.looprig/commands/fix-issue.md')).toBe(
      'Fix issue $ARGUMENTS.\n'
    );
    expect(fs.existsSync(path.join(root, '.claude'))).toBe(false);
  });

  it('refuses an untrusted source as an error that names it', async () => {
    writeProject();
    write(
      'agents.toml',
      '[trust]\ngithub_orgs = ["myorg"]\n\n[[commands]]\nname = "bad"\nsource = "stranger/cmds"\n'
    );
    const result = await looprig('commands', 'install');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /bad: github\.com\/stranger\/cmds matches no rule/
    );
  });

  it('says how to declare one when there is nothing to install', async () => {
    writeProject();
    expect((await looprig('commands', 'install')).out).toMatch(
      /There is no agents\.toml here/
    );
    write('agents.toml', 'version = 1\n');
    expect((await looprig('commands', 'install')).out).toMatch(
      /declares no commands/
    );
  });
});

describe('sync and agents.toml', () => {
  it('writes for the harnesses agents.toml names when none is asked for', async () => {
    writeProject();
    write('.looprig/skills/review/SKILL.md', '# Review\n');
    write('agents.toml', 'version = 1\nagents = ["codex"]\n');
    await looprig('sync');
    expect(read('.agents/skills/review/SKILL.md')).toBe('# Review\n');
    expect(fs.existsSync(path.join(root, '.claude'))).toBe(false);
  });
});
