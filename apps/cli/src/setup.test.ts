/**
 * The commands a developer uses to set a project up and extend it: version,
 * init, validate, schema, sync, and installing hooks.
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

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// setup and update each detect harnesses, install flows, build the code map and write settings: seconds of work a command.
allowLongTests();

let root: string;
/** Stands in for the home directory: nothing here may touch the real one. */
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-setup-'));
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
    const installed = await looprig('hooks', 'install', 'claude', '--project');
    expect(installed.code).toBe(EXIT_OK);
    expect(installed.out).toMatch(
      /Added hooks to \.claude\/settings\.json: SessionStart, UserPromptSubmit, Stop, PreToolUse/
    );
    expect(read('.claude/settings.json')).toContain('looprig hook claude stop');

    const removed = await looprig('hooks', 'uninstall', 'claude', '--project');
    expect(removed.out).toMatch(/Removed hooks from \.claude\/settings\.json/);
    expect(read('.claude/settings.json')).not.toContain('looprig hook');
  });

  it('is refused inside an agent process', async () => {
    writeProject();
    vi.stubEnv('CLAUDECODE', '1');
    const result = await looprig('hooks', 'install', 'claude', '--project');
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
      '--project',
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
    // Hooks come with it, including the one that answers searches from the map.
    expect(read('.claude/settings.json')).toContain('hook claude stop');
    expect(read('.claude/settings.json')).toContain('hook claude pre-search');
    expect(result.out).toMatch(/✓ Code map: \d+ added/);
    expect((await looprig('validate')).code).toBe(EXIT_OK);
    expect((await looprig('start', 'example')).code).toBe(EXIT_OK);
  });

  it('changes nothing the second time', async () => {
    await looprig('setup', '--project', '--harness', 'claude');
    const before = [read('agents.toml'), read('.mcp.json')];
    const again = await looprig('setup', '--project', '--project');
    expect(again.code).toBe(EXIT_OK);
    expect(again.out).toMatch(/Harnesses, from agents\.toml: claude/);
    expect(again.out).toMatch(/MCP server unchanged/);
    expect([read('agents.toml'), read('.mcp.json')]).toEqual(before);
  });

  it('--dry-run says what it would do and does none of it', async () => {
    const result = await looprig(
      'setup',
      '--project',
      '--harness',
      'codex',
      '--dry-run'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/create \.looprig\/ with an example loop/);
    expect(result.out).toMatch(/Codex CLI: add the looprig MCP server/);
    expect(result.out).toMatch(/Nothing was changed/);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('finds the harness from what is in the repository', async () => {
    write('GEMINI.md', '# notes');
    vi.stubEnv('PATH', '');
    const result = await looprig('setup', '--project', '--project');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Gemini CLI — GEMINI\.md is in this repository/);
    expect(read('agents.toml')).toContain('harnesses = ["gemini"]');
  });

  it('asks which harness when it cannot tell', async () => {
    vi.stubEnv('PATH', '');
    const result = await looprig('setup', '--project', '--project');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/No harness was named and none was found here/);
    expect(fs.existsSync(path.join(root, 'agents.toml'))).toBe(false);
  });

  it('--hooks installs hooks, skipping a harness that has no settings file', async () => {
    const result = await looprig(
      'setup',
      '--project',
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

  it('--no-hooks leaves hooks out and says what that costs', async () => {
    const result = await looprig(
      'setup',
      '--project',
      '--harness',
      'claude',
      '--no-hooks'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(fs.existsSync(path.join(root, '.claude/settings.json'))).toBe(false);
    expect(result.out).toMatch(/Hooks were left out/);
  });

  it('refuses --hooks together with --no-hooks', async () => {
    const result = await looprig(
      'setup',
      '--project',
      '--harness',
      'claude',
      '--hooks',
      '--no-hooks'
    );
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/cannot both be given/);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('inside an agent, does everything but the hooks, and says who installs them', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await looprig('setup', '--project', '--harness', 'claude');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /hooks not installed, because this is running inside an agent/
    );
    expect(result.out).toMatch(/looprig hooks install claude/);
    expect(fs.existsSync(path.join(root, '.claude/settings.json'))).toBe(false);
    expect(JSON.parse(read('.mcp.json'))).toMatchObject({
      mcpServers: {looprig: {}},
    });
  });

  it('builds the code map, so the first question an agent asks has an answer', async () => {
    write('src/store.ts', 'export function openStore() {}\n');
    await looprig('setup', '--project', '--harness', 'claude', '--no-hooks');

    const found = await looprig('map', 'search', 'openStore');

    expect(found.out).toContain('function openStore — src/store.ts:1');
  });

  it('--hooks is refused inside an agent process', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await looprig(
      'setup',
      '--project',
      '--harness',
      'claude',
      '--hooks'
    );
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
      '--project',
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

describe('update', () => {
  it('says to run setup where there is no project', async () => {
    const result = await looprig('update');
    expect(result.code).toBe(EXIT_ERROR);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('straight after setup, finds everything current and changes nothing', async () => {
    await looprig('setup', '--project', '--harness', 'claude');
    const before = [
      read('.mcp.json'),
      read('.claude/settings.json'),
      read('agents.toml'),
    ];

    const result = await looprig('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Claude Code: MCP server unchanged/);
    expect(result.out).toMatch(/Claude Code: hooks already in/);
    expect(result.out).toMatch(/Flow "feature" is current/);
    expect(result.out).toMatch(/✓ Code map: 0 added/);
    expect([
      read('.mcp.json'),
      read('.claude/settings.json'),
      read('agents.toml'),
    ]).toEqual(before);
  });

  it('rewrites an MCP entry and hooks left by an earlier looprig, and adds a hook that is new', async () => {
    await looprig('setup', '--project', '--harness', 'claude');
    // As an older looprig, installed somewhere else, would have left them.
    write('.mcp.json', {
      mcpServers: {
        looprig: {command: 'node', args: ['/old/place/mcp.js']},
        other: {command: 'theirs'},
      },
    });
    write('.claude/settings.json', {
      hooks: {
        Stop: [
          {
            hooks: [
              {
                type: 'command',
                command: 'node /old/place/cli.js hook claude stop',
              },
              {type: 'command', command: 'echo mine'},
            ],
          },
        ],
      },
    });

    const result = await looprig('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /Claude Code: MCP server updated in \.mcp\.json/
    );
    expect(read('.mcp.json')).not.toContain('/old/place');
    expect(read('.mcp.json')).toContain('"other"');
    const settings = read('.claude/settings.json');
    expect(settings).not.toContain('/old/place');
    expect(settings).toContain('echo mine');
    expect(settings).toContain('hook claude pre-search');
  });

  it('does not turn hooks on where setup left them out', async () => {
    await looprig('setup', '--project', '--harness', 'claude', '--no-hooks');

    const result = await looprig('update');

    expect(result.out).toMatch(/No looprig hooks are installed here/);
    expect(fs.existsSync(path.join(root, '.claude/settings.json'))).toBe(false);
  });

  it('leaves a flow you edited alone, and says how to take the new version', async () => {
    await looprig('setup', '--project', '--harness', 'claude', '--no-hooks');
    const skill = fs
      .readdirSync(path.join(root, '.looprig/skills'))
      .find(name => name.startsWith('looprig-feature-'));
    const file = `.looprig/skills/${skill ?? ''}/SKILL.md`;
    write(file, 'ours\n');

    const result = await looprig('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /Flow "feature" differs[\s\S]*looprig flow install feature --force/
    );
    expect(read(file)).toBe('ours\n');
  });

  it('picks up source written since the map was last built', async () => {
    await looprig('setup', '--project', '--harness', 'claude', '--no-hooks');
    write('src/late.ts', 'export class Latecomer {}\n');

    const result = await looprig('update');

    expect(result.out).toMatch(/✓ Code map: 1 added/);
  });

  it('inside an agent, refreshes everything but the hooks', async () => {
    await looprig('setup', '--project', '--harness', 'claude');
    const hooks = read('.claude/settings.json');
    vi.stubEnv('CLAUDECODE', '1');

    const result = await looprig('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/hooks not installed, because this is running/);
    expect(read('.claude/settings.json')).toBe(hooks);
  });
});

describe('flow', () => {
  it('list names the six built-in flows and their variables', async () => {
    const result = await looprig('flow', 'list');
    expect(result.code).toBe(EXIT_OK);
    for (const name of [
      'bug',
      'feature',
      'migration',
      'product-idea',
      'security',
      'tech-debt',
    ]) {
      expect(result.out).toMatch(new RegExp(`^${name}  `, 'm'));
    }
    expect(result.out).toContain('--set test_command=');
    expect(result.out).toContain('--set sast_command=');
  });

  it('install writes a flow that loads, with the values given', async () => {
    writeProject();
    const result = await looprig(
      'flow',
      'install',
      'bug',
      '--set',
      'test_command=pnpm test'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Installed flow "bug"/);
    expect(result.out).toMatch(/test_command = pnpm test/);
    expect(result.out).toMatch(/The project loads: 2 loop\(s\)/);
    expect(read('.looprig/loops/bug.json')).toContain('"command": "pnpm test"');
    expect((await looprig('validate')).code).toBe(EXIT_OK);
  });

  it('the status names a phase and a gate as the skills and results do', async () => {
    writeProject();
    await looprig('flow', 'install', 'bug');
    const started = await looprig('start', 'bug', '--goal', 'Totals are off');
    // Skills say "confirm the phase is `report`"; the title alone hid that.
    expect(started.out).toContain('phase 1/12: Bug report (`report`)');
    await looprig('output', 'set', 'slug', 'totals');
    await looprig('abort');
    // Two gates of one kind are told apart by the id their results carry.
    const loop = read('.looprig/loops/bug.json');
    expect(loop).toContain('"id": "trace:R:review>plan"');
  });

  it('install keeps your edits, says which files differ, and --force replaces them', async () => {
    writeProject();
    await looprig('flow', 'install', 'security');
    write('.looprig/skills/looprig-security-scope/SKILL.md', 'ours\n');
    const refused = await looprig('flow', 'install', 'security');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain(
      '.looprig/skills/looprig-security-scope/SKILL.md'
    );
    expect(read('.looprig/skills/looprig-security-scope/SKILL.md')).toBe(
      'ours\n'
    );
    // Not for an agent: replacing the gates that are here is how it would
    // give itself easier ones. Its shell has no terminal.
    const unattended = await runIn(
      root,
      ['flow', 'install', 'security', '--force'],
      undefined,
      undefined,
      undefined,
      true
    );
    expect(unattended.code).toBe(EXIT_ERROR);
    expect(unattended.err).toContain('only a person may do that');
    expect(read('.looprig/skills/looprig-security-scope/SKILL.md')).toBe(
      'ours\n'
    );
    expect((await looprig('flow', 'install', 'security', '--force')).code).toBe(
      EXIT_OK
    );
    expect(read('.looprig/skills/looprig-security-scope/SKILL.md')).toContain(
      'name: looprig-security-scope'
    );
  });

  it('install refuses a malformed --set and a flow that does not exist', async () => {
    writeProject();
    const bad = await looprig('flow', 'install', 'bug', '--set', 'nonsense');
    expect(bad.code).toBe(EXIT_ERROR);
    expect(bad.err).toMatch(/--set takes key=value/);
    const missing = await looprig('flow', 'install', 'nope');
    expect(missing.code).toBe(EXIT_ERROR);
    expect(missing.err).toMatch(/There is no flow "nope"/);
  });

  it('install says which tools are missing, and how to do without the scanners', async () => {
    writeProject();
    // An empty PATH: every program is missing, on any machine.
    vi.stubEnv('PATH', '');
    const result = await looprig('flow', 'install', 'bug');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /Not installed on this machine: .*semgrep \(sast_command\), trivy \(sca_command\), gitleaks \(secrets_command\)/
    );
    expect(result.out).toContain('looprig does not install tools');
    expect(result.out).toContain(
      'looprig flow install bug --force --no-scanners'
    );
  });

  it('--no-scanners clears every scanner command, and --set still wins', async () => {
    writeProject();
    vi.stubEnv('PATH', '');
    const result = await looprig(
      'flow',
      'install',
      'bug',
      '--no-scanners',
      '--set',
      'secrets_command=echo ok'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).not.toMatch(/semgrep|trivy|gitleaks/);
    // What is left missing is not a scanner, so the scanner advice is not given.
    expect(result.out).toMatch(
      /Not installed on this machine: npm \(test_command\)/
    );
    expect(result.out).not.toContain('--no-scanners');
    expect(read('.looprig/loops/bug.json')).toContain('"command": "echo ok"');
    expect((await looprig('validate')).code).toBe(EXIT_OK);
  });

  it('init says which of the default flow’s tools are missing', async () => {
    vi.stubEnv('PATH', '');
    const result = await looprig('init');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Not installed on this machine: .*semgrep/);
    expect(result.out).toContain(
      'looprig flow install feature --force --no-scanners'
    );
  });

  it('new starts a flow of your own that validates', async () => {
    writeProject();
    const result = await looprig('flow', 'new', 'house');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('Created .looprig/loops/house.json');
    expect((await looprig('validate')).code).toBe(EXIT_OK);
    expect((await looprig('start', 'house')).code).toBe(EXIT_OK);
  });

  it('init installs the feature flow with the example', async () => {
    await looprig('init');
    expect(fs.existsSync(path.join(root, '.looprig/loops/feature.json'))).toBe(
      true
    );
    expect(
      fs.existsSync(path.join(root, '.looprig/gates/security-scan.mjs'))
    ).toBe(true);
    expect((await looprig('loops')).out).toMatch(/^feature {2}\(idea → spec/m);
  });
});
