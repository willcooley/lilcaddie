import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {hookConfig} from '@lilcaddie/harness';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  plantRepository,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-doctor-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

describe('doctor', () => {
  it('says there is no project, and how to make one', async () => {
    const result = await lilcaddie('doctor');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(/✗ There is no lilcaddie project here/);
    expect(result.out).toMatch(/→ lilcaddie setup/);
    expect(result.out).toMatch(/1 thing\(s\) to fix/);
  });

  it('finds nothing to fix in a project whose gates run nothing that is missing', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    const result = await lilcaddie('doctor');
    expect(result.out).toMatch(/✓ Definitions are valid: 1 loop\(s\)/);
    expect(result.out).toMatch(/· Nothing has been run here yet/);
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
    expect(result.out).not.toMatch(/^✗/m);
    expect(result.out).toMatch(/Nothing needs fixing\./);
    expect(result.code).toBe(EXIT_OK);
  });

  it('says why git is not started in a folder laid out as a repository, and does not say to make one', async () => {
    const {folder} = plantRepository(root);
    writeFixture(folder, '.lilcaddie/config.json', '{}');
    const result = await runIn(folder, ['doctor']);
    expect(result.out).toContain('laid out as a git repository');
    expect(result.out).not.toContain('git init');
  });

  it('says an approval is unsigned where a loop waits for one and no approver is enrolled', async () => {
    writeFixture(root, '.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    const result = await lilcaddie('doctor');
    expect(result.out).toMatch(
      /· The "ship" loop waits for a person's approval, and no approver is enrolled/
    );
    expect(result.out).toMatch(
      /→ lilcaddie key init, then lilcaddie key enroll/
    );
    expect(result.code).toBe(EXIT_OK);
  });

  it('names a program a gate runs that is not installed, wherever in the gate it is', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [
        {
          id: 'do',
          gates: [
            {type: 'command', run: 'no-such-program-a1 --check'},
            {
              type: 'custom',
              name: 'scan',
              options: {tools: [{command: 'no-such-program-b2 scan .'}]},
            },
          ],
        },
      ],
    });
    writeFixture(
      root,
      '.lilcaddie/gates/scan.mjs',
      'export default () => ({pass: true, message: ""});\n'
    );
    const result = await lilcaddie('doctor');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(/✗ `no-such-program-a1` is not installed/);
    expect(result.out).toMatch(/✗ `no-such-program-b2` is not installed/);
    expect(result.out).toMatch(/gate of the "work" loop runs it/);
    expect(result.out).toMatch(/2 thing\(s\) to fix/);
  });

  it('reports an invalid definition, and a custom gate with no file, as things to fix', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'custom', name: 'missing'}]}],
    });
    const missing = await lilcaddie('doctor');
    expect(missing.out).toMatch(/custom gate "missing" has no file/);
    expect(missing.code).toBe(EXIT_ERROR);

    fs.writeFileSync(
      path.join(root, '.lilcaddie/loops/work.json'),
      '{ "name": '
    );
    const broken = await lilcaddie('doctor');
    expect(broken.code).toBe(EXIT_ERROR);
    expect(broken.out).toMatch(/✗ A definition is invalid/);
    expect(broken.out).toMatch(/→ lilcaddie validate/);
  });

  it('says hooks that call lilcaddie by name cannot run where it is not on the PATH', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    writeFixture(root, '.claude/settings.json', {
      hooks: {
        Stop: [
          {hooks: [{type: 'command', command: 'lilcaddie hook claude stop'}]},
        ],
      },
    });
    vi.stubEnv('PATH', root);
    vi.stubEnv(ENV.userHome, path.join(root, 'home'));

    const result = await lilcaddie('doctor');

    expect(result.out).toMatch(
      /✗ claude: lilcaddie's hooks are in \.claude\/settings\.json and call `lilcaddie` by name, which is not on your PATH\. None of them runs/
    );
    expect(result.out).toMatch(/→ lilcaddie hooks install claude --project/);
    expect(result.code).toBe(EXIT_ERROR);
  });

  it('finds nothing wrong with hooks that run lilcaddie by its path', async () => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    writeFixture(
      root,
      '.claude/settings.json',
      hookConfig('claude', 'node "/opt/lilcaddie.js"')?.content
    );
    vi.stubEnv('PATH', root);
    vi.stubEnv(ENV.userHome, path.join(root, 'home'));

    const result = await lilcaddie('doctor');

    expect(result.out).toMatch(/✓ claude: lilcaddie's hooks are installed\./);
  });

  it('says which hooks an older version left out or gave too few tools, and how to renew them', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    const hook = (name: string): object => ({
      type: 'command',
      command: `node "/opt/lilcaddie.js" hook claude ${name}`,
    });
    writeFixture(root, '.claude/settings.json', {
      hooks: {
        SessionStart: [{hooks: [hook('session-start')]}],
        UserPromptSubmit: [{hooks: [hook('prompt')]}],
        Stop: [{hooks: [hook('stop')]}],
        PreToolUse: [
          {matcher: 'Edit|Write|Bash', hooks: [hook('pre-tool')]},
          {matcher: 'Grep|Glob', hooks: [hook('pre-search')]},
        ],
      },
    });
    vi.stubEnv('PATH', root);
    vi.stubEnv(ENV.userHome, path.join(root, 'home'));

    // Act
    const result = await lilcaddie('doctor');

    // Assert
    expect(result.out).toMatch(
      /✗ claude: lilcaddie's hooks in \.claude\/settings\.json are from an older version: PreToolUse \(pre-tool\) hears fewer tools than it should, PostToolUse \(post-tool\) is missing\./
    );
    expect(result.out).toMatch(/→ lilcaddie hooks install claude --project/);
    expect(result.code).toBe(EXIT_ERROR);
  });
});

describe('statusline', () => {
  it('keeps the limits it is told and prints them, and prints its name when told none', async () => {
    vi.stubEnv(ENV.home, path.join(root, 'home'));
    vi.stubEnv(ENV.now, '2026-11-30T10:00:00.000Z');
    const input = JSON.stringify({
      rate_limits: {
        five_hour: {
          used_percentage: 41.5,
          resets_at: Date.parse('2026-11-30T14:00:00.000Z') / 1000,
        },
      },
    });

    const told = await runIn(root, ['statusline'], input);
    const untold = await runIn(root, ['statusline'], '{}');

    expect(told).toMatchObject({code: EXIT_OK, out: 'lilcaddie · 5h 42% used'});
    expect(untold).toMatchObject({code: EXIT_OK, out: 'lilcaddie'});
    expect(
      fs.readFileSync(path.join(root, 'home', 'limits.jsonl'), 'utf8')
    ).toMatch(/"window":"five_hour","used":41\.5/);
  });

  it('is installed by a person, and refused where nobody is at a terminal', async () => {
    vi.stubEnv(ENV.userHome, path.join(root, 'home'));

    const refused = await runIn(
      root,
      ['statusline', 'install'],
      undefined,
      undefined,
      undefined,
      true
    );
    expect(refused.code).toBe(EXIT_ERROR);
    expect(fs.existsSync(path.join(root, 'home', '.claude'))).toBe(false);

    const done = await lilcaddie(
      'statusline',
      'install',
      '--command',
      'lilcaddie'
    );
    expect(done.out).toMatch(
      /Added lilcaddie's status line to ~\/\.claude\/settings\.json\./
    );
    expect(
      JSON.parse(
        fs.readFileSync(
          path.join(root, 'home', '.claude', 'settings.json'),
          'utf8'
        )
      )
    ).toEqual({statusLine: {type: 'command', command: 'lilcaddie statusline'}});
  });
});

describe('help', () => {
  it('opens with where to start, groups the commands, and keeps plumbing to one line', async () => {
    const {out, code} = await lilcaddie('help');
    expect(code).toBe(EXIT_OK);
    expect(out).toMatch(/^Start here:$/m);
    expect(out).toMatch(/^Run a loop:$/m);
    expect(out).toMatch(
      /^ {2}doctor +Check this repository is set up to work/m
    );
    expect(out).toMatch(
      /^ {2}init +Create \.lilcaddie\/ here, with an example loop\.$/m
    );
    expect(out).not.toMatch(/--no-context-files/);
    expect(out).toMatch(
      /^Run by a harness or by lilcaddie itself, not by you: .*\bhook\b/m
    );
    expect(out).not.toMatch(/^ {2}hook /m);
  });
});

describe('doctor and the guard mode', () => {
  it('says the guard refuses nothing in monitor mode, and how to have it refuse again', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do'}],
    });
    writeFixture(root, '.lilcaddie/config.json', {guard: {mode: 'monitor'}});

    // Act
    const result = await lilcaddie('doctor');

    // Assert
    expect(result.out).toContain(
      '· The guard refuses nothing: guard.mode is "monitor", so an agent’s write to a protected or reserved file goes through and is only recorded.'
    );
    expect(result.out).toContain(
      '→ lilcaddie guard  (lists what would have been refused; set "guard": {"mode": "enforce"} in .lilcaddie/config.json to refuse again)'
    );
    expect(result.code).toBe(EXIT_OK);
  });

  it('says nothing of the guard in enforce mode, and gives a script the mode', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do'}],
    });

    // Act
    const result = await lilcaddie('doctor');
    const json: unknown = JSON.parse((await lilcaddie('doctor', '--json')).out);

    // Assert
    expect(result.out).not.toContain('guard');
    expect(json).toMatchObject({guardMode: 'enforce'});
  });
});
