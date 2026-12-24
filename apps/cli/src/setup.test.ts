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

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-setup-'));
  clearLilCaddieEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);
const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');

function writeProject(): void {
  write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
}

describe('--version', () => {
  it('prints the version in the manifest', async () => {
    const result = await lilcaddie('--version');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('init', () => {
  it('leaves a project that validates, runs and reports', async () => {
    await lilcaddie('init');
    for (const kind of ['loop', 'orchestrator', 'artifact', 'config']) {
      expect(
        fs.existsSync(path.join(root, `.lilcaddie/schema/${kind}.schema.json`))
      ).toBe(true);
    }
    expect(read('.lilcaddie/loops/example.json')).toContain(
      '"$schema": "../schema/loop.schema.json"'
    );
    const valid = await lilcaddie('validate');
    expect(valid.code).toBe(EXIT_OK);
    expect(valid.out).toMatch(/Every definition is valid/);

    await lilcaddie('start', 'example');
    await lilcaddie('evidence', 'add', 'done', 'by hand');
    expect((await lilcaddie('advance')).out).toMatch(/^completed/);
    const [report] = fs.readdirSync(path.join(root, '.lilcaddie/reports'));
    expect(read(`.lilcaddie/reports/${report ?? ''}`)).toContain(
      '- done: by hand'
    );
    expect((await lilcaddie('artifact', 'verify')).code).toBe(EXIT_OK);
  });
});

describe('validate', () => {
  it('says which custom gate has no file, and exits "not yet"', async () => {
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'custom', name: 'ready'}]}],
    });
    const missing = await lilcaddie('validate');
    expect(missing.code).toBe(EXIT_NOT_YET);
    expect(missing.out).toMatch(
      /custom gate "ready" has no file\. Create \.lilcaddie\/gates\/ready\.mjs/
    );

    write(
      '.lilcaddie/gates/ready.mjs',
      'export default () => ({pass: true, message: "ok"});'
    );
    expect((await lilcaddie('validate')).code).toBe(EXIT_OK);
  });

  it('mentions a skill it cannot find without calling it an error', async () => {
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', skill: 'review'}],
    });
    const noted = await lilcaddie('validate');
    expect(noted.code).toBe(EXIT_OK);
    expect(noted.out).toMatch(/names the skill "review"/);
    write('.lilcaddie/skills/review/SKILL.md', '# Review\n');
    expect((await lilcaddie('validate')).out).not.toMatch(/names the skill/);
  });

  it('reports a broken definition as an error, naming the file', async () => {
    write('.lilcaddie/loops/work.json', '{ broken');
    const result = await lilcaddie('validate');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('.lilcaddie/loops/work.json');
  });
});

describe('schema', () => {
  it('prints one kind, and refuses a kind it does not have', async () => {
    const printed = await lilcaddie('schema', 'loop');
    expect(printed.code).toBe(EXIT_OK);
    expect(JSON.parse(printed.out)).toMatchObject({type: 'object'});
    const unknown = await lilcaddie('schema', 'banana');
    expect(unknown.code).toBe(EXIT_ERROR);
    expect(unknown.err).toMatch(/loop, orchestrator, artifact, config/);
  });

  it('--write puts all four into the project', async () => {
    writeProject();
    const result = await lilcaddie('schema', '--write');
    expect(result.code).toBe(EXIT_OK);
    expect(
      JSON.parse(read('.lilcaddie/schema/config.schema.json'))
    ).toMatchObject({type: 'object'});
    expect((await lilcaddie('validate')).code).toBe(EXIT_OK);
  });
});

describe('sync', () => {
  it('--check exits "not yet" until sync has run, then 0', async () => {
    writeProject();
    write('.lilcaddie/skills/review/SKILL.md', '# Review\n');
    const before = await lilcaddie('sync', '--check');
    expect(before.code).toBe(EXIT_NOT_YET);
    expect(before.out).toMatch(
      /✗ \.claude\/skills\/review\/SKILL\.md — missing/
    );

    const applied = await lilcaddie('sync');
    expect(applied.code).toBe(EXIT_OK);
    expect(applied.out).toMatch(
      /· \.agents\/skills\/review\/SKILL\.md — written/
    );
    expect((await lilcaddie('sync', '--check')).code).toBe(EXIT_OK);
    expect((await lilcaddie('sync')).out).toMatch(/Already in sync/);
  });

  it('a conflict is an error that names the file', async () => {
    writeProject();
    write('.lilcaddie/skills/review/SKILL.md', '# Review\n');
    write('.claude/skills/review/SKILL.md', 'mine\n');
    const result = await lilcaddie('sync');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('.claude/skills/review/SKILL.md (foreign)');
  });

  it('refuses a harness it does not know', async () => {
    writeProject();
    const result = await lilcaddie('sync', '--harness', 'vim');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Unknown harness "vim"/);
  });
});

describe('hooks install', () => {
  it('merges the hooks, and uninstall takes them out again', async () => {
    writeProject();
    const installed = await lilcaddie(
      'hooks',
      'install',
      'claude',
      '--project'
    );
    expect(installed.code).toBe(EXIT_OK);
    expect(installed.out).toMatch(
      /Added hooks to \.claude\/settings\.json: SessionStart, UserPromptSubmit, Stop, PreToolUse/
    );
    expect(read('.claude/settings.json')).toContain(
      'lilcaddie hook claude stop'
    );

    const removed = await lilcaddie(
      'hooks',
      'uninstall',
      'claude',
      '--project'
    );
    expect(removed.out).toMatch(/Removed hooks from \.claude\/settings\.json/);
    expect(read('.claude/settings.json')).not.toContain('lilcaddie hook');
  });

  it('is refused inside an agent process', async () => {
    writeProject();
    vi.stubEnv('CLAUDECODE', '1');
    const result = await lilcaddie('hooks', 'install', 'claude', '--project');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Refusing to install hooks/);
    expect(fs.existsSync(path.join(root, '.claude'))).toBe(false);
  });
});

describe('mcp config', () => {
  it('prints an entry for the harness', async () => {
    const result = await lilcaddie(
      'mcp',
      'config',
      'codex',
      '--command',
      'node',
      '--arg',
      'C:/x y/bin.js'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('[mcp_servers.lilcaddie]');
    expect(result.out).toContain('args = ["C:/x y/bin.js"]');
  });
});

describe('setup', () => {
  it('takes an empty repository to one an agent can run a loop in', async () => {
    const result = await lilcaddie(
      'setup',
      '--project',
      '--harness',
      'claude',
      '--harness',
      'gemini'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Created \.lilcaddie\/ with an example loop/);
    expect(result.out).toMatch(/Created agents\.toml/);
    expect(result.out).toMatch(/Claude Code: MCP server added in \.mcp\.json/);
    expect(result.out).toMatch(
      /Gemini CLI: MCP server added in \.gemini\/settings\.json/
    );
    expect(result.out).toMatch(/Not yet run in a real harness: Gemini CLI/);

    expect(read('agents.toml')).toContain('harnesses = ["claude", "gemini"]');
    expect(JSON.parse(read('.mcp.json'))).toMatchObject({
      mcpServers: {lilcaddie: {}},
    });
    expect(read('.claude/settings.json')).toContain('hook claude stop');
    expect(read('.claude/settings.json')).toContain('hook claude pre-search');
    expect(result.out).toMatch(/✓ Code map: \d+ added/);
    expect((await lilcaddie('validate')).code).toBe(EXIT_OK);
    expect((await lilcaddie('start', 'example')).code).toBe(EXIT_OK);
  });

  it('installs the same three flows as init, and names them (AC-4)', async () => {
    // Act
    const result = await lilcaddie('setup', '--project', '--harness', 'claude');

    // Assert
    expect(result.out).toContain(
      'with an example loop, and the `quick`, `feature` and `onboard` flows.'
    );
    expect(
      ['quick', 'feature', 'onboard'].map(flow =>
        fs.existsSync(path.join(root, `.lilcaddie/loops/${flow}.json`))
      )
    ).toEqual([true, true, true]);
  });

  it('ends on a next step that starts work with a goal and names no flow (AC-6)', async () => {
    // Act
    const result = await lilcaddie('setup', '--project', '--harness', 'claude');

    // Assert
    expect(result.out).toMatch(/\n {2}.* start --goal "<what to change>"/);
    expect(result.out).not.toContain('start example');
  });

  it('in a project that has no quick loop, says how to install it before saying to start with a goal', async () => {
    // Arrange: a project made before the quick flow came with setup.
    writeProject();

    // Act
    const result = await lilcaddie('setup', '--project', '--harness', 'claude');

    // Assert
    const next = result.out.slice(result.out.indexOf('\nNext:'));
    const install = next.indexOf('flow install quick');
    const start = next.indexOf('start --goal "<what to change>"');
    expect(result.code).toBe(EXIT_OK);
    expect(next).toContain('flow install quick');
    expect(start).toBeGreaterThan(install);
  });

  it('in a new project, where it installs the quick flow, does not say to install it', async () => {
    // Act
    const result = await lilcaddie('setup', '--project', '--harness', 'claude');

    // Assert
    const next = result.out.slice(result.out.indexOf('\nNext:'));
    expect(next).toContain('start --goal "<what to change>"');
    expect(next).not.toContain('flow install quick');
  });

  it('changes nothing the second time', async () => {
    await lilcaddie('setup', '--project', '--harness', 'claude');
    const before = [read('agents.toml'), read('.mcp.json')];
    const again = await lilcaddie('setup', '--project', '--project');
    expect(again.code).toBe(EXIT_OK);
    expect(again.out).toMatch(/Harnesses, from agents\.toml: claude/);
    expect(again.out).toMatch(/MCP server unchanged/);
    expect([read('agents.toml'), read('.mcp.json')]).toEqual(before);
  });

  it('--dry-run says what it would do and does none of it', async () => {
    const result = await lilcaddie(
      'setup',
      '--project',
      '--harness',
      'codex',
      '--dry-run'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/create \.lilcaddie\/ with an example loop/);
    expect(result.out).toMatch(/Codex CLI: add the lilcaddie MCP server/);
    expect(result.out).toMatch(/Nothing was changed/);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('finds the harness from what is in the repository', async () => {
    write('GEMINI.md', '# notes');
    vi.stubEnv('PATH', '');
    const result = await lilcaddie('setup', '--project', '--project');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/Gemini CLI — GEMINI\.md is in this repository/);
    expect(read('agents.toml')).toContain('harnesses = ["gemini"]');
  });

  it('asks which harness when it cannot tell', async () => {
    vi.stubEnv('PATH', '');
    const result = await lilcaddie('setup', '--project', '--project');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/No harness was named and none was found here/);
    expect(fs.existsSync(path.join(root, 'agents.toml'))).toBe(false);
  });

  it('--hooks installs hooks, skipping a harness that has no settings file', async () => {
    const result = await lilcaddie(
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
    const result = await lilcaddie(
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
    const result = await lilcaddie(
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
    const result = await lilcaddie('setup', '--project', '--harness', 'claude');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /hooks not installed, because this is running inside an agent/
    );
    expect(result.out).toMatch(/lilcaddie hooks install claude/);
    expect(fs.existsSync(path.join(root, '.claude/settings.json'))).toBe(false);
    expect(JSON.parse(read('.mcp.json'))).toMatchObject({
      mcpServers: {lilcaddie: {}},
    });
  });

  it('builds the code map, so the first question an agent asks has an answer', async () => {
    write('src/store.ts', 'export function openStore() {}\n');
    await lilcaddie('setup', '--project', '--harness', 'claude', '--no-hooks');

    const found = await lilcaddie('map', 'search', 'openStore');

    expect(found.out).toContain('function openStore — src/store.ts:1');
  });

  it('says after the code map what the map left out, as `index` does', async () => {
    // Arrange
    write('src/big.ts', `// ${'x'.repeat(1_000_000)}\n`);

    // Act
    const result = await lilcaddie(
      'setup',
      '--project',
      '--harness',
      'claude',
      '--no-hooks'
    );

    // Assert
    const lines = result.out.split('\n').filter(line => line !== '');
    const map = lines.findIndex(line => line.startsWith('✓ Code map: '));
    expect(map).toBeGreaterThan(-1);
    expect(lines[map + 1]).toBe(
      'Note: 1 source file of more than 1 MB was left unread, so what is defined and used there is missing here.'
    );
  });

  it('--hooks is refused inside an agent process', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await lilcaddie(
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
    const result = await lilcaddie(
      'setup',
      '--project',
      '--harness',
      'claude',
      '--harness',
      'gemini'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/1 command\(s\) from agents\.toml installed/);
    expect(read('.lilcaddie/commands/fix-issue.md')).toBe(
      'Fix issue $ARGUMENTS.\n'
    );
    expect(read('.claude/commands/fix-issue.md')).toBe(
      'Fix issue $ARGUMENTS.\n'
    );
    expect(read('.gemini/commands/fix-issue.toml')).toContain(
      'Fix issue {{args}}.'
    );
    expect(fs.existsSync(path.join(root, '.opencode'))).toBe(false);
  });
});

describe('commands install', () => {
  function declare(): void {
    writeProject();
    write('shared/commands/fix-issue.md', 'Fix issue $ARGUMENTS.\n');
    write(
      'agents.toml',
      'version = 1\n\n[lilcaddie]\nharnesses = ["claude"]\n\n[[commands]]\nname = "fix-issue"\nsource = "path:shared"\n'
    );
  }

  it('--check exits "not yet" until it has run, then 0', async () => {
    declare();
    const before = await lilcaddie('commands', 'install', '--check');
    expect(before.code).toBe(EXIT_NOT_YET);
    expect(before.out).toMatch(/✗ fix-issue — missing \(path:shared\)/);

    const installed = await lilcaddie('commands', 'install');
    expect(installed.code).toBe(EXIT_OK);
    expect(installed.out).toMatch(/· fix-issue — written \(path:shared\)/);
    expect(read('.claude/commands/fix-issue.md')).toBe(
      'Fix issue $ARGUMENTS.\n'
    );
    expect(fs.existsSync(path.join(root, '.gemini'))).toBe(false);

    expect((await lilcaddie('commands', 'install', '--check')).code).toBe(
      EXIT_OK
    );
    expect((await lilcaddie('commands', 'install')).out).toMatch(
      /Every command is already installed/
    );
  });

  it('--no-sync installs without writing the harness files', async () => {
    declare();
    await lilcaddie('commands', 'install', '--no-sync');
    expect(read('.lilcaddie/commands/fix-issue.md')).toBe(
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
    const result = await lilcaddie('commands', 'install');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /bad: github\.com\/stranger\/cmds matches no rule/
    );
  });

  it('says how to declare one when there is nothing to install', async () => {
    writeProject();
    expect((await lilcaddie('commands', 'install')).out).toMatch(
      /There is no agents\.toml here/
    );
    write('agents.toml', 'version = 1\n');
    expect((await lilcaddie('commands', 'install')).out).toMatch(
      /declares no commands/
    );
  });
});

describe('a repository nobody has agreed to yet', () => {
  const asShipped = (...argv: string[]) =>
    runIn(root, argv, undefined, undefined, undefined, false, true);
  const skillsOut = (): string => path.join(root, '.claude', 'skills');

  it('setup names `trust` first, and trust then writes the skills and commands out', async () => {
    const setup = await asShipped('setup', '--project', '--harness', 'claude');
    expect(setup.code).toBe(EXIT_OK);
    expect(setup.out).toMatch(
      /Next:\n {2}Before the rest, agree to what this repository’s loops and gates may run: .* trust/
    );
    expect(fs.existsSync(skillsOut())).toBe(false);

    const agreed = await asShipped('trust');
    expect(agreed.code).toBe(EXIT_OK);
    expect(agreed.out).toMatch(
      /\d+ skill\(s\) and \d+ command\(s\) of this repository written out for Claude Code/
    );
    expect(fs.readdirSync(skillsOut()).length).toBeGreaterThan(0);
    expect((await asShipped('sync', '--check')).code).toBe(EXIT_OK);
  });

  it('setup does not send a person to `trust` once they have agreed', async () => {
    await asShipped('setup', '--project', '--harness', 'claude');
    await asShipped('trust');
    const again = await asShipped('setup', '--project');
    expect(again.code).toBe(EXIT_OK);
    expect(again.out).not.toContain('Before the rest, agree');
  });

  it('trust writes nothing out where no agents.toml names a harness', async () => {
    await asShipped('init');
    const agreed = await asShipped('trust');
    expect(agreed.code).toBe(EXIT_OK);
    expect(agreed.out).not.toContain('written out');
    expect(fs.existsSync(path.join(root, '.claude'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.agents'))).toBe(false);
  });

  it('trust still agrees where a file of yours is in the way, and says what was not written', async () => {
    await asShipped('setup', '--project', '--harness', 'claude');
    const [skill = ''] = fs.readdirSync(
      path.join(root, '.lilcaddie', 'skills')
    );
    write(`.claude/skills/${skill}/SKILL.md`, 'mine\n');

    const agreed = await asShipped('trust');
    expect(agreed.code).toBe(EXIT_OK);
    expect(agreed.out).toContain('Agreed, for these files');
    expect(agreed.out).toMatch(
      /were not written out for the harnesses: sync would replace or remove 1 file/
    );
    expect(read(`.claude/skills/${skill}/SKILL.md`)).toBe('mine\n');
    expect((await asShipped('advance')).err).not.toContain('lilcaddie trust');
  });
});

describe('sync and agents.toml', () => {
  it('writes for the harnesses agents.toml names when none is asked for', async () => {
    writeProject();
    write('.lilcaddie/skills/review/SKILL.md', '# Review\n');
    write('agents.toml', 'version = 1\nagents = ["codex"]\n');
    await lilcaddie('sync');
    expect(read('.agents/skills/review/SKILL.md')).toBe('# Review\n');
    expect(fs.existsSync(path.join(root, '.claude'))).toBe(false);
  });
});

describe('update', () => {
  it('says to run setup where there is no project', async () => {
    const result = await lilcaddie('update');
    expect(result.code).toBe(EXIT_ERROR);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('straight after setup, finds everything current and changes nothing', async () => {
    // Setup leaves a scanner that is not installed out of a flow, and a flow
    // installed with a value of its own is not current, so the scanners are
    // put on the PATH here whatever machine this runs on.
    const bin = path.join(home, 'bin');
    fs.mkdirSync(bin, {recursive: true});
    for (const program of ['semgrep', 'trivy', 'gitleaks']) {
      fs.writeFileSync(path.join(bin, program), '');
    }
    vi.stubEnv('PATH', bin);
    await lilcaddie('setup', '--project', '--harness', 'claude');
    const before = [
      read('.mcp.json'),
      read('.claude/settings.json'),
      read('agents.toml'),
    ];

    const result = await lilcaddie('update');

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

  it('after a setup that left scanners out, finds those flows current and leaves the scanners out', async () => {
    // Arrange: no scanner is on the PATH.
    vi.stubEnv('PATH', '');
    await lilcaddie('setup', '--project', '--harness', 'claude');
    const before = read('.lilcaddie/loops/quick.json');

    // Act
    const result = await lilcaddie('update');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(
      '✓ Flow "quick" is current. It is installed without semgrep, trivy, gitleaks, and stays so.\n'
    );
    expect(result.out).toContain('✓ Flow "onboard" is current.\n');
    expect(read('.lilcaddie/loops/quick.json')).toEqual(before);
  });

  it('adds a file a flow gained to a copy installed without a scanner, keeping the scanner out', async () => {
    // Arrange: a copy without scanners, missing one of the flow’s skills.
    vi.stubEnv('PATH', '');
    await lilcaddie('setup', '--project', '--harness', 'claude');
    const skill = path.join(
      root,
      '.lilcaddie/skills/lilcaddie-quick-check/SKILL.md'
    );
    fs.rmSync(skill);
    const before = read('.lilcaddie/loops/quick.json');

    // Act
    const result = await lilcaddie('update');

    // Assert
    expect(result.out).toContain(
      '✓ Flow "quick": 1 new file(s) added. It is installed without semgrep, trivy, gitleaks, and stays so.\n'
    );
    expect(fs.existsSync(skill)).toBe(true);
    expect(read('.lilcaddie/loops/quick.json')).toEqual(before);
  });

  it('still leaves alone a flow that differs in more than the scanners left out', async () => {
    // Arrange
    vi.stubEnv('PATH', '');
    await lilcaddie('setup', '--project', '--harness', 'claude');
    const loop = path.join(root, '.lilcaddie/loops/quick.json');
    fs.writeFileSync(
      loop,
      `${fs.readFileSync(loop, 'utf8')}\n`.replace('"quick"', '"quick" ')
    );
    const before = fs.readFileSync(loop, 'utf8');

    // Act
    const result = await lilcaddie('update');

    // Assert
    expect(result.out).toMatch(
      /Flow "quick" differs from this lilcaddie's version, in files that may hold your changes or a value you set; left as it is\./
    );
    expect(fs.readFileSync(loop, 'utf8')).toBe(before);
  });

  it('rewrites an MCP entry and hooks left by an earlier lilcaddie, and adds a hook that is new', async () => {
    await lilcaddie('setup', '--project', '--harness', 'claude');
    write('.mcp.json', {
      mcpServers: {
        lilcaddie: {command: 'node', args: ['/old/place/mcp.js']},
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

    const result = await lilcaddie('update');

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
    await lilcaddie('setup', '--project', '--harness', 'claude', '--no-hooks');

    const result = await lilcaddie('update');

    expect(result.out).toMatch(/No lilcaddie hooks are installed here/);
    expect(fs.existsSync(path.join(root, '.claude/settings.json'))).toBe(false);
  });

  it('leaves a flow you edited alone, and says how to take the new version', async () => {
    await lilcaddie('setup', '--project', '--harness', 'claude', '--no-hooks');
    const skill = fs
      .readdirSync(path.join(root, '.lilcaddie/skills'))
      .find(name => name.startsWith('lilcaddie-feature-'));
    const file = `.lilcaddie/skills/${skill ?? ''}/SKILL.md`;
    write(file, 'ours\n');

    const result = await lilcaddie('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /Flow "feature" differs[\s\S]*lilcaddie flow install feature --force/
    );
    expect(read(file)).toBe('ours\n');
  });

  it('picks up source written since the map was last built', async () => {
    await lilcaddie('setup', '--project', '--harness', 'claude', '--no-hooks');
    write('src/late.ts', 'export class Latecomer {}\n');

    const result = await lilcaddie('update');

    expect(result.out).toMatch(/✓ Code map: 1 added/);
  });

  it('inside an agent, refreshes everything but the hooks', async () => {
    await lilcaddie('setup', '--project', '--harness', 'claude');
    const hooks = read('.claude/settings.json');
    vi.stubEnv('CLAUDECODE', '1');

    const result = await lilcaddie('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/hooks not installed, because this is running/);
    expect(read('.claude/settings.json')).toBe(hooks);
  });
});

describe('flow', () => {
  it('list names the six built-in flows and their variables', async () => {
    const result = await lilcaddie('flow', 'list');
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
    const result = await lilcaddie(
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
    expect(read('.lilcaddie/loops/bug.json')).toContain(
      '"command": "pnpm test"'
    );
    expect((await lilcaddie('validate')).code).toBe(EXIT_OK);
  });

  it('the status names a phase and a gate as the skills and results do', async () => {
    writeProject();
    await lilcaddie('flow', 'install', 'bug');
    const started = await lilcaddie('start', 'bug', '--goal', 'Totals are off');
    expect(started.out).toContain('phase 1/12: Bug report (`report`)');
    await lilcaddie('output', 'set', 'slug', 'totals');
    await lilcaddie('abort');
    const loop = read('.lilcaddie/loops/bug.json');
    expect(loop).toContain('"id": "trace:R:review>plan"');
  });

  it('install keeps your edits, says which files differ, and --force replaces them', async () => {
    writeProject();
    await lilcaddie('flow', 'install', 'security');
    write('.lilcaddie/skills/lilcaddie-security-scope/SKILL.md', 'ours\n');
    const refused = await lilcaddie('flow', 'install', 'security');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain(
      '.lilcaddie/skills/lilcaddie-security-scope/SKILL.md'
    );
    expect(read('.lilcaddie/skills/lilcaddie-security-scope/SKILL.md')).toBe(
      'ours\n'
    );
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
    expect(read('.lilcaddie/skills/lilcaddie-security-scope/SKILL.md')).toBe(
      'ours\n'
    );
    expect(
      (await lilcaddie('flow', 'install', 'security', '--force')).code
    ).toBe(EXIT_OK);
    expect(
      read('.lilcaddie/skills/lilcaddie-security-scope/SKILL.md')
    ).toContain('name: lilcaddie-security-scope');
  });

  it('install refuses a malformed --set and a flow that does not exist', async () => {
    writeProject();
    const bad = await lilcaddie('flow', 'install', 'bug', '--set', 'nonsense');
    expect(bad.code).toBe(EXIT_ERROR);
    expect(bad.err).toMatch(/--set takes key=value/);
    const missing = await lilcaddie('flow', 'install', 'nope');
    expect(missing.code).toBe(EXIT_ERROR);
    expect(missing.err).toMatch(/There is no flow "nope"/);
  });

  it('install says which tools are missing, and how to do without the scanners', async () => {
    writeProject();
    vi.stubEnv('PATH', '');
    const result = await lilcaddie('flow', 'install', 'bug');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /Not installed on this machine: .*semgrep \(sast_command\), trivy \(sca_command\), gitleaks \(secrets_command\)/
    );
    expect(result.out).toContain('lilcaddie does not install tools');
    expect(result.out).toContain(
      'lilcaddie flow install bug --force --no-scanners'
    );
  });

  it('--no-scanners clears every scanner command, and --set still wins', async () => {
    writeProject();
    vi.stubEnv('PATH', '');
    const result = await lilcaddie(
      'flow',
      'install',
      'bug',
      '--no-scanners',
      '--set',
      'secrets_command=echo ok'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).not.toMatch(/semgrep|trivy|gitleaks/);
    expect(result.out).toMatch(
      /Not installed on this machine: npm \(test_command\)/
    );
    expect(result.out).not.toContain('--no-scanners');
    expect(read('.lilcaddie/loops/bug.json')).toContain('"command": "echo ok"');
    expect((await lilcaddie('validate')).code).toBe(EXIT_OK);
  });

  it('init leaves out a scanner that is not on the machine: its command is empty in each flow (AC-8)', async () => {
    // Arrange
    vi.stubEnv('PATH', '');

    // Act
    const result = await lilcaddie('init');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    const quick = read('.lilcaddie/loops/quick.json');
    expect(quick.match(/"command": ""/g)).toHaveLength(3);
    for (const flow of ['quick', 'feature']) {
      const loop = read(`.lilcaddie/loops/${flow}.json`);
      expect(loop, flow).not.toContain('semgrep scan');
      expect(loop, flow).not.toContain('trivy fs');
      expect(loop, flow).not.toContain('gitleaks dir');
    }
  });

  it('init names each scanner it left out (AC-9), and the command that adds one later (AC-10)', async () => {
    // Arrange
    vi.stubEnv('PATH', '');

    // Act
    const result = await lilcaddie('init');

    // Assert
    expect(result.out).toMatch(
      /left out[^\n]*semgrep \(sast_command\), trivy \(sca_command\), gitleaks \(secrets_command\)/i
    );
    expect(result.out).toContain(
      'lilcaddie flow install quick --force --set sast_command='
    );
    expect(result.out).not.toMatch(
      /Not installed on this machine: [^\n]*semgrep/
    );
    expect(result.out).not.toContain('--no-scanners');
  });

  it('init’s command to add a scanner keeps the other scanners it left out empty', async () => {
    // Arrange
    vi.stubEnv('PATH', '');

    // Act
    const result = await lilcaddie('init');

    // Assert
    const printed = result.out
      .split('\n')
      .map(line => line.trim())
      .find(line =>
        line.startsWith(
          'lilcaddie flow install quick --force --set sast_command='
        )
      );
    expect(printed).toContain('--set sca_command=""');
    expect(printed).toContain('--set secrets_command=""');
    expect(printed).toBe(
      'lilcaddie flow install quick --force --set sast_command="semgrep scan --config p/default --error --metrics=off ." --set sca_command="" --set secrets_command=""'
    );
  });

  it('init’s command to add a scanner keeps the test command it read from the manifests', async () => {
    // Arrange: a manifest whose tests pnpm runs, so the command is not the default `npm test`.
    write('package.json', {
      name: 'app',
      packageManager: 'pnpm@10.0.0',
      scripts: {test: 'vitest run'},
    });
    vi.stubEnv('PATH', '');

    // Act
    const result = await lilcaddie('init');

    // Assert
    const printed = result.out
      .split('\n')
      .map(line => line.trim())
      .find(line =>
        line.startsWith(
          'lilcaddie flow install quick --force --set sast_command='
        )
      );
    expect(result.out).toContain('Its test gates run `pnpm run test`');
    expect(printed).toContain('--set test_command="pnpm run test"');
    expect(printed).toBe(
      'lilcaddie flow install quick --force --set sast_command="semgrep scan --config p/default --error --metrics=off ." --set test_command="pnpm run test" --set sca_command="" --set secrets_command=""'
    );
    expect(result.out).toContain(
      '\n  lilcaddie flow install feature --force --set sast_command="semgrep scan --config p/default --error --metrics=off ." --set test_command="pnpm run test" --set integration_command="pnpm run test" --set sca_command="" --set secrets_command=""\n'
    );
  });

  it('init’s command to change the test command keeps a scanner it left out empty', async () => {
    // Arrange
    vi.stubEnv('PATH', '');

    // Act
    const result = await lilcaddie('init');

    // Assert
    const printed = result.out
      .split('\n')
      .find(line =>
        line.includes('Change that with: lilcaddie flow install quick --force')
      );
    expect(printed).toContain('--set sast_command=""');
  });

  it('init prints the command that changes the test command for feature too, whole', async () => {
    // Arrange
    vi.stubEnv('PATH', '');

    // Act
    const result = await lilcaddie('init');

    // Assert
    expect(result.out).toContain(
      '\n  and for `feature`, which runs the same command: lilcaddie flow install feature --force --set test_command="<your command>" --set integration_command="<your command>" --set sast_command="" --set sca_command="" --set secrets_command=""\n'
    );
    expect(result.out).not.toContain('and for `onboard`');
  });

  it('init installs every scanner at its default where each is on the machine (AC-11)', async () => {
    // Arrange: a PATH that holds the three scanners and nothing else.
    const bin = path.join(home, 'bin');
    fs.mkdirSync(bin, {recursive: true});
    for (const program of ['semgrep', 'trivy', 'gitleaks']) {
      fs.writeFileSync(path.join(bin, program), '');
    }
    vi.stubEnv('PATH', bin);

    // Act
    const result = await lilcaddie('init');

    // Assert
    const quick = read('.lilcaddie/loops/quick.json');
    expect(quick).toContain(
      '"command": "semgrep scan --config p/default --error --metrics=off ."'
    );
    expect(quick).toContain(
      '"command": "trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress ."'
    );
    expect(quick).toContain('"command": "gitleaks dir ."');
    expect(result.out).not.toMatch(/left out/i);
  });

  it('new starts a flow of your own that validates', async () => {
    writeProject();
    const result = await lilcaddie('flow', 'new', 'house');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('Created .lilcaddie/loops/house.json');
    expect((await lilcaddie('validate')).code).toBe(EXIT_OK);
    expect((await lilcaddie('start', 'house')).code).toBe(EXIT_OK);
  });

  it('init installs the feature flow with the example', async () => {
    await lilcaddie('init');
    expect(
      fs.existsSync(path.join(root, '.lilcaddie/loops/feature.json'))
    ).toBe(true);
    expect(
      fs.existsSync(path.join(root, '.lilcaddie/gates/security-scan.mjs'))
    ).toBe(true);
    expect((await lilcaddie('loops')).out).toMatch(
      /^feature {2}\(idea → spec/m
    );
  });
});
