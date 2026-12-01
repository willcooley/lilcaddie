import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-hook-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (argv: string[], stdin?: string) => runIn(root, argv, stdin);

function writeProject(): void {
  const file = path.join(root, '.lilcaddie', 'loops', 'work.json');
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(
    file,
    JSON.stringify({
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
    })
  );
}

describe('lilcaddie hook', () => {
  it('prints the harness’s reply as one line of JSON and exits 0', async () => {
    writeProject();
    await lilcaddie(['start', 'work']);
    const result = await lilcaddie(
      ['hook', 'claude', 'stop'],
      JSON.stringify({cwd: root, hook_event_name: 'Stop'})
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.split('\n')).toHaveLength(1);
    expect(JSON.parse(result.out)).toMatchObject({decision: 'block'});
  });

  it('prints nothing when the hook has nothing to say', async () => {
    writeProject();
    const result = await lilcaddie(['hook', 'claude', 'stop'], '{}');
    expect(result).toEqual({code: EXIT_OK, out: '', err: ''});
  });

  it('works with no stdin at all', async () => {
    writeProject();
    expect((await lilcaddie(['hook', 'claude', 'session-start'])).code).toBe(
      EXIT_OK
    );
  });

  it.each([
    ['an unknown harness', ['hook', 'emacs', 'stop']],
    ['an unknown event', ['hook', 'claude', 'explode']],
    ['no arguments', ['hook']],
  ])(
    'exits 0 and says why for %s: a bad hook must not block the agent',
    async (_, argv) => {
      const result = await lilcaddie(argv, '{}');
      expect(result.code).toBe(EXIT_OK);
      expect(result.out).toBe('');
      expect(result.err).toMatch(/does not know\. It did nothing/);
    }
  );

  it('exits 0 even when the project is broken', async () => {
    writeProject();
    await lilcaddie(['start', 'work']);
    fs.writeFileSync(path.join(root, '.lilcaddie/loops/broken.json'), '{ nope');
    const result = await lilcaddie(['hook', 'claude', 'stop'], '{}');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toBe('');
    expect(result.err).toMatch(/lilcaddie hook stop did nothing/);
  });

  it('records the harness’s tool call, but not itself as a command', async () => {
    writeProject();
    await lilcaddie(
      ['hook', 'claude', 'post-tool'],
      JSON.stringify({
        cwd: root,
        tool_name: 'Bash',
        tool_input: {command: 'ls'},
      })
    );
    const activity = await lilcaddie(['activity']);
    expect(activity.out).toMatch(/ok {4}harness:Bash 0ms by harness:claude/);
    expect(activity.out).toContain('args: {"command":"ls"}');
    expect(activity.out).not.toMatch(/cli:hook/);
  });

  it('shows harness calls in the summary, separate from lilcaddie’s own', async () => {
    writeProject();
    const post = (name: string, event = 'post-tool') =>
      lilcaddie(
        ['hook', 'claude', event],
        JSON.stringify({cwd: root, tool_name: name})
      );
    await post('Bash');
    await post('Bash', 'post-tool-failure');
    await post('Edit');
    const summary = await lilcaddie(['activity', 'summary']);
    expect(summary.out).toMatch(/harness:Bash +2 calls +1 errors/);
    expect(summary.out).toMatch(/harness:Edit +1 calls +0 errors/);
    const failures = await lilcaddie([
      'activity',
      '--errors',
      '--source',
      'harness',
    ]);
    expect(failures.out).toMatch(/ERROR harness:Bash/);
  });
});

describe('lilcaddie hooks config', () => {
  it('prints settings for a harness and changes nothing', async () => {
    const result = await lilcaddie(['hooks', 'config', 'claude', '--project']);
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^Merge this into \.claude\/settings\.json:/);
    expect(result.out).toContain('"command": "lilcaddie hook claude stop"');
    expect(result.out).toMatch(/has been run in that harness/);
    const mine = await lilcaddie(['hooks', 'config', 'claude']);
    expect(mine.out).toMatch(/^Merge this into ~\/\.claude\/settings\.json:/);
    expect(mine.out).toMatch(/has not been run in that harness/);
    const untried = await lilcaddie(['hooks', 'config', 'gemini']);
    expect(untried.out).toMatch(/has not been run in that harness/);
    expect(result.out).toMatch(/changes nothing/);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('uses the command it is given', async () => {
    const result = await lilcaddie([
      'hooks',
      'config',
      'gemini',
      '--command',
      'node /opt/lilcaddie/bin.js',
    ]);
    expect(result.out).toContain(
      '"command": "node /opt/lilcaddie/bin.js hook gemini stop"'
    );
    expect(result.out).toContain('AfterAgent');
  });

  it('says plainly that OpenCode has no hook file', async () => {
    const result = await lilcaddie(['hooks', 'config', 'opencode']);
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/has no hook configuration file/);
    expect(result.out).toMatch(/MCP tools work there without hooks/);
  });

  it('prints the plugin OpenCode needs instead, for a person to read and save', async () => {
    const result = await lilcaddie([
      'hooks',
      'config',
      'opencode',
      '--command',
      'node /opt/lilcaddie.js',
    ]);
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('Save this as .opencode/plugin/lilcaddie.js');
    expect(result.out).toContain('const LILCADDIE = "node /opt/lilcaddie.js";');
    expect(result.out).toContain("'tool.execute.before'");
    expect(result.out).toContain('has never been run in OpenCode');
    expect(result.out).toContain('Nothing installs it for you');
  });

  it('rejects an unknown harness', async () => {
    const result = await lilcaddie(['hooks', 'config', 'emacs']);
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Unknown harness "emacs"/);
  });
});
