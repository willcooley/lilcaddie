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
