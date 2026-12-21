import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  printThenExit,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK, runCli} from './cli.js';
import {ciStatus, ciSummary} from './commands/ci.js';
import {failed, fakeGitHub, type FakeGitHub} from './testing/gh.js';
import {runIn, type CliResult} from './testing/run.js';

allowLongTests();

let root: string;

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function writeProject(command: string): void {
  write('.lilcaddie/loops/change.json', {
    name: 'change',
    phases: [
      {
        id: 'build',
        gates: [
          {type: 'command', run: command},
          {type: 'file', path: 'src/*.txt'},
          {type: 'evidence', kind: 'reviewed'},
        ],
      },
      {
        id: 'ship',
        gates: [
          {type: 'command', run: command},
          {type: 'grep', path: 'src/**', pattern: 'FIXME', absent: true},
          {type: 'approval'},
        ],
      },
    ],
  });
  write('src/a.txt', 'fine\n');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  git('checkout', '-q', '-b', 'change');
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-ci-'));
  clearLilCaddieEnv();
  git('init', '-q', '-b', 'main');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const ci = (...argv: string[]) =>
  runIn(
    root,
    ['ci', '--loop', 'change', '--base', 'main', ...argv],
    undefined,
    undefined,
    undefined,
    true,
    true
  );

const parsed = (out: string): unknown => JSON.parse(out) as unknown;

describe('lilcaddie ci', () => {
  it('passes a change whose repository-only gates pass, running each once', async () => {
    writeProject(printThenExit('tests ran', 0));
    write('src/b.txt', 'more\n');

    const result = await ci('--trust-base', '--json');

    expect(result.code).toBe(EXIT_OK);
    expect(parsed(result.out)).toMatchObject({
      schema: 'lilcaddie.ci/1',
      outcome: 'judged',
      pass: true,
      gates: [
        {type: 'command', pass: true, phases: ['build', 'ship']},
        {type: 'file', pass: true, phases: ['build']},
        {type: 'grep', pass: true, phases: ['ship']},
      ],
      unjudged: [
        {phase: 'build', type: 'evidence'},
        {phase: 'ship', type: 'approval'},
      ],
    });
  });

  it('fails with exit code 2 when a gate fails, and says which', async () => {
    writeProject(exitWith(0));
    write('src/b.txt', 'FIXME later\n');

    const result = await ci('--trust-base');

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toMatch(/✗ .*FIXME/);
    expect(result.out).toMatch(/failed: a gate of "change"/);
  });

  it('runs nothing when the change alters what would judge it', async () => {
    const marker = path.join(root, 'ran.txt');
    writeProject(exitWith(1));
    write('.lilcaddie/loops/change.json', {
      name: 'change',
      phases: [
        {
          id: 'build',
          gates: [{type: 'command', run: `${printThenExit('x', 0)} > ran.txt`}],
        },
      ],
    });

    const result = await ci('--trust-base', '--json');

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(parsed(result.out)).toMatchObject({
      outcome: 'definitions-changed',
      pass: false,
      changed: ['.lilcaddie/loops/change.json'],
    });
    expect(fs.existsSync(marker)).toBe(false);
  });

  it('counts a new, uncommitted custom gate as a change to what judges', async () => {
    writeProject(exitWith(0));
    write(
      '.lilcaddie/gates/extra.mjs',
      'export default () => ({pass: true});\n'
    );

    const result = await ci('--trust-base', '--json');

    expect(parsed(result.out)).toMatchObject({
      outcome: 'definitions-changed',
      changed: ['.lilcaddie/gates/extra.mjs'],
    });
  });

  it('refuses a base it cannot compare with, and never calls that a pass', async () => {
    writeProject(exitWith(0));

    const missing = await runIn(
      root,
      ['ci', '--loop', 'change', '--base', 'origin/nowhere', '--trust-base'],
      undefined,
      undefined,
      undefined,
      true,
      true
    );
    expect(missing.code).toBe(EXIT_ERROR);
    expect(missing.err).toMatch(/could not be compared with "origin\/nowhere"/);

    const option = await runIn(
      root,
      ['ci', '--loop', 'change', '--base', '--output=x', '--trust-base'],
      undefined,
      undefined,
      undefined,
      true,
      true
    );
    expect(option.code).toBe(EXIT_ERROR);
    expect(fs.existsSync(path.join(root, 'x'))).toBe(false);
  });

  it('without --trust-base, runs nothing where no person has agreed', async () => {
    const marker = path.join(root, 'ran.txt');
    writeProject(`${printThenExit('x', 0)} > ran.txt`);

    const result = await ci();

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Nothing was run\. Nobody has yet agreed/);
    expect(result.err).toMatch(/--trust-base/);
    expect(fs.existsSync(marker)).toBe(false);
  });

  it('refuses inside an agent process, with or without --trust-base', async () => {
    const marker = path.join(root, 'ran.txt');
    writeProject(`${printThenExit('x', 0)} > ran.txt`);
    vi.stubEnv('CLAUDECODE', '1');

    const result = await ci('--trust-base');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/from inside an agent process/);
    expect(fs.existsSync(marker)).toBe(false);
  });

  it('gives the commands the gates run no GitHub token, though the job holds one', async () => {
    // Arrange
    writeProject(
      'node -e "process.exit(process.env.GH_TOKEN || process.env.GITHUB_TOKEN ? 3 : 0)"'
    );
    vi.stubEnv('GH_TOKEN', 'token-for-gh-only');
    vi.stubEnv('GITHUB_TOKEN', 'token-for-gh-only');

    // Act
    const result = await ci('--trust-base');

    // Assert
    expect(result.code).toBe(EXIT_OK);
  });

  it('starts no record: a CI checkout is left without a store', async () => {
    writeProject(exitWith(0));

    await ci('--trust-base');

    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
  });

  it('refuses a loop with nothing to judge from the repository', async () => {
    write('.lilcaddie/loops/change.json', {
      name: 'change',
      phases: [{id: 'only', gates: [{type: 'approval'}]}],
    });
    git('add', '.');
    git('commit', '-q', '-m', 'base');

    const result = await ci('--trust-base');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /no gate that can be judged from the repository/
    );
  });

  it('appends a summary a browser can render without running what a gate printed', async () => {
    const hostile = '```\n<img src=x onerror=alert(1)> [link](http://evil)';
    const summary = ciSummary({
      outcome: 'judged',
      loop: 'change',
      base: 'main',
      pass: false,
      judged: [
        {
          phases: ['build'],
          result: {
            gate: 'command:npm test | `x`',
            type: 'command',
            pass: false,
            evaluated: true,
            enforced: true,
            message: hostile,
            evidence: {},
          },
        },
      ],
      unjudged: [],
    });

    expect(summary).toContain(`\`\`\`\`text\n${hostile}\n\`\`\`\``);
    expect(summary).toContain(
      '| `command:npm test    x ` | `build` | failed |'
    );

    writeProject(exitWith(0));
    const file = path.join(root, 'summary.md');
    fs.writeFileSync(file, 'earlier step\n');
    await ci('--trust-base', '--summary', file);
    const written = fs.readFileSync(file, 'utf8');
    expect(written.startsWith('earlier step\n')).toBe(true);
    expect(written).toMatch(/## lilcaddie: `change` passed/);
  });
});

const PASSED_GATE = {
  gate: 'command:npm test',
  type: 'command',
  pass: true,
  evaluated: true,
  enforced: true,
  message: 'It passed.',
  evidence: {},
} as const;

const FAILED_GATE = {
  ...PASSED_GATE,
  gate: 'grep:FIXME',
  type: 'grep',
  pass: false,
  message: 'FIXME was found.',
} as const;

const UNJUDGED_GATE = {
  ...PASSED_GATE,
  gate: 'command:scan',
  pass: false,
  evaluated: false,
  message: 'The scanner is not installed.',
} as const;

const JUDGED = {
  outcome: 'judged',
  loop: 'change',
  base: 'main',
  unjudged: [],
} as const;

describe('the status of a CI judging', () => {
  it('is success for a judging in which every gate passed (AC-12)', () => {
    // Arrange
    const verdict = {
      ...JUDGED,
      pass: true,
      judged: [
        {phases: ['build'], result: PASSED_GATE},
        {phases: ['ship'], result: {...PASSED_GATE, gate: 'file:src/*.txt'}},
      ],
    };

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.state).toBe('success');
  });

  it('is failure for a judging in which a gate failed (AC-13)', () => {
    // Arrange
    const verdict = {
      ...JUDGED,
      pass: false,
      judged: [
        {phases: ['build'], result: PASSED_GATE},
        {phases: ['ship'], result: FAILED_GATE},
      ],
    };

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.state).toBe('failure');
  });

  it('is failure where one gate failed and another could not be judged (AC-13)', () => {
    // Arrange
    const verdict = {
      ...JUDGED,
      pass: false,
      judged: [
        {phases: ['build'], result: UNJUDGED_GATE},
        {phases: ['ship'], result: FAILED_GATE},
      ],
    };

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.state).toBe('failure');
  });

  it('is error where a gate could not be judged and none failed (AC-14)', () => {
    // Arrange
    const verdict = {
      ...JUDGED,
      pass: false,
      judged: [
        {phases: ['build'], result: PASSED_GATE},
        {phases: ['ship'], result: UNJUDGED_GATE},
      ],
    };

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.state).toBe('error');
  });

  it('is error for a change that alters what would judge it (AC-14)', () => {
    // Arrange
    const verdict = {
      outcome: 'definitions-changed',
      loop: 'change',
      base: 'main',
      changed: ['.lilcaddie/loops/change.json'],
    } as const;

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.state).toBe('error');
  });

  it('is error, never success, for a judging that did not pass though no gate judged failed (AC-12)', () => {
    // Arrange
    const verdict = {
      ...JUDGED,
      pass: false,
      judged: [{phases: ['build'], result: PASSED_GATE}],
    };

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.state).toBe('error');
  });

  it.each([
    [
      'every gate passed',
      {
        ...JUDGED,
        pass: true,
        judged: [{phases: ['build'], result: PASSED_GATE}],
      },
      'Every repository-only gate of "change" passed.',
    ],
    [
      'two gates failed',
      {
        ...JUDGED,
        pass: false,
        judged: [
          {phases: ['build'], result: FAILED_GATE},
          {phases: ['ship'], result: {...FAILED_GATE, gate: 'grep:TODO'}},
          {phases: ['ship'], result: UNJUDGED_GATE},
        ],
      },
      '2 gate(s) of "change" failed.',
    ],
    [
      'a gate could not be judged',
      {
        ...JUDGED,
        pass: false,
        judged: [{phases: ['build'], result: UNJUDGED_GATE}],
      },
      '"change" could not be judged in full.',
    ],
    [
      'the change alters what would judge it',
      {
        outcome: 'definitions-changed',
        loop: 'change',
        base: 'main',
        changed: ['.lilcaddie/loops/change.json'],
      } as const,
      'Not judged: it changes what judges "change". A person reviews it and merges it.',
    ],
  ])('says in its description that %s', (_what, verdict, description) => {
    // Arrange: the verdict of this row.

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.description).toBe(description);
  });

  it('replaces a loop name with the shape of a secret by a marker in its description (AC-18)', () => {
    // Arrange
    const token = ['ghp', 'A'.repeat(36)].join('_');
    const verdict = {
      ...JUDGED,
      loop: token,
      pass: false,
      judged: [{phases: ['build'], result: FAILED_GATE}],
    };

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.description).toBe(
      '1 gate(s) of "[redacted:github-token]" failed.'
    );
  });

  it('leaves no part of a secret-shaped loop name that is longer than the 60 characters it keeps of a name (AC-18)', () => {
    // Arrange
    const token = ['ghp', 'A'.repeat(36)].join('_');
    const verdict = {
      ...JUDGED,
      loop: `${'x'.repeat(39)}-${token}`,
      pass: false,
      judged: [{phases: ['build'], result: FAILED_GATE}],
    };

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.description).toBe(
      `1 gate(s) of "${'x'.repeat(39)}-[redacted:github-tok" failed.`
    );
  });

  it('describes itself in at most 140 characters, whatever the loop is called', () => {
    // Arrange
    const verdict = {
      ...JUDGED,
      loop: 'a-loop-with-a-long-name-'.repeat(20),
      pass: false,
      judged: [{phases: ['build'], result: FAILED_GATE}],
    };

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.description.length <= 140).toBe(true);
    expect(status.description.length > 0).toBe(true);
  });

  it('keeps in full, whatever the loop is called, that a person merges a change to what judges it', () => {
    // Arrange
    const verdict = {
      outcome: 'definitions-changed',
      loop: 'a-loop-with-a-long-name-'.repeat(20),
      base: 'main',
      changed: ['.lilcaddie/loops/change.json'],
    } as const;

    // Act
    const status = ciStatus(verdict);

    // Assert
    expect(status.description.length <= 140).toBe(true);
    expect(
      status.description.endsWith('A person reviews it and merges it.')
    ).toBe(true);
  });
});

describe('lilcaddie ci --status', () => {
  /** Runs `lilcaddie ci` as a CI job does, with the stand-in for `gh` in place of the program. */
  async function ciWith(
    github: FakeGitHub,
    ...argv: string[]
  ): Promise<CliResult> {
    const out: string[] = [];
    const err: string[] = [];
    const code = await runCli(
      ['ci', '--loop', 'change', '--base', 'main', ...argv],
      {
        cwd: root,
        out: line => out.push(line),
        err: line => err.push(line),
        attended: false,
        trustsDefinitions: false,
        gh: github.run,
      }
    );
    return {code, out: out.join('\n'), err: err.join('\n')};
  }

  function head(): string {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
  }

  it('sets one status, success, under the name lilcaddie/gates on the commit the job judged (AC-11, AC-12)', async () => {
    // Arrange
    writeProject(exitWith(0));
    write('src/b.txt', 'more\n');
    git('add', '.');
    git('commit', '-q', '-m', 'change');
    const github = fakeGitHub();

    // Act
    const result = await ciWith(github, '--trust-base', '--status');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(
      github.statuses.map(status => [
        status.commit,
        status.context,
        status.state,
      ])
    ).toEqual([[head(), 'lilcaddie/gates', 'success']]);
    expect(github.comments).toEqual([]);
  });

  it('sets the status to failure when a gate fails, and still exits 2 (AC-13)', async () => {
    // Arrange
    writeProject(exitWith(0));
    write('src/b.txt', 'FIXME later\n');
    git('add', '.');
    git('commit', '-q', '-m', 'change');
    const github = fakeGitHub();

    // Act
    const result = await ciWith(github, '--trust-base', '--status');

    // Assert
    expect(result.code).toBe(EXIT_NOT_YET);
    expect(
      github.statuses.map(status => [
        status.commit,
        status.context,
        status.state,
      ])
    ).toEqual([[head(), 'lilcaddie/gates', 'failure']]);
  });

  it('sets the status to error for a change that could not be judged (AC-14)', async () => {
    // Arrange
    writeProject(exitWith(0));
    write('.lilcaddie/loops/change.json', {
      name: 'change',
      phases: [{id: 'build', gates: [{type: 'command', run: exitWith(0)}]}],
    });
    git('add', '.');
    git('commit', '-q', '-m', 'change');
    const github = fakeGitHub();

    // Act
    const result = await ciWith(github, '--trust-base', '--status');

    // Assert
    expect(result.code).toBe(EXIT_NOT_YET);
    expect(
      github.statuses.map(status => [
        status.commit,
        status.context,
        status.state,
      ])
    ).toEqual([[head(), 'lilcaddie/gates', 'error']]);
  });

  it('is named in the command’s usage', async () => {
    // Arrange
    const github = fakeGitHub();

    // Act
    const result = await ciWith(github, '--help');

    // Assert
    expect(result.out).toContain(
      'lilcaddie ci --loop <loop> --base <ref> [--trust-base] [--summary <file>] [--status]'
    );
  });

  it('sends nothing to GitHub when a status is not asked for (AC-17)', async () => {
    // Arrange
    writeProject(exitWith(0));
    const github = fakeGitHub();
    await ciWith(github, '--trust-base', '--status');
    if (github.statuses.length !== 1) throw new Error('No status was set.');
    const before = github.calls.length;

    // Act
    const result = await ciWith(github, '--trust-base');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(github.calls).toHaveLength(before);
    expect(github.statuses).toHaveLength(1);
  });

  it('refuses an agent’s process that asks for a status, and sends nothing (AC-26)', async () => {
    // Arrange
    writeProject(exitWith(0));
    const github = fakeGitHub();
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const result = await ciWith(github, '--trust-base', '--status');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/from inside an agent process/);
    expect(github.calls).toEqual([]);
  });

  it('sets no status for a judging that could not start', async () => {
    // Arrange
    writeProject(exitWith(0));
    const github = fakeGitHub();

    // Act
    const result = await ciWith(github, '--status');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Nothing was run\. Nobody has yet agreed/);
    expect(github.calls).toEqual([]);
  });

  it('refuses to set a status in a checkout with no commit, runs nothing and sends nothing', async () => {
    // Arrange
    writeProject(exitWith(0));
    fs.rmSync(path.join(root, '.git'), {recursive: true, force: true});
    const github = fakeGitHub();

    // Act
    const result = await ciWith(github, '--trust-base', '--status');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain(
      'This checkout has no commit to set a status on.'
    );
    expect(result.out).toBe('');
    expect(github.calls).toEqual([]);
  });

  it('leaves another loop’s failed status in place when this loop passes, saying so, and exits 0', async () => {
    // Arrange
    writeProject(exitWith(0));
    const github = fakeGitHub({
      statuses: [
        {
          commit: head(),
          context: 'lilcaddie/gates',
          state: 'failure',
          description: '1 gate(s) of "security" failed.',
        },
      ],
    });

    // Act
    const result = await ciWith(github, '--trust-base', '--status');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(github.writes()).toEqual([]);
    expect(result.err).toContain('stays failure');
  });

  it('replaces its own loop’s failed status when the loop now passes', async () => {
    // Arrange
    writeProject(exitWith(0));
    const github = fakeGitHub({
      statuses: [
        {
          commit: head(),
          context: 'lilcaddie/gates',
          state: 'failure',
          description: '1 gate(s) of "change" failed.',
        },
      ],
    });

    // Act
    const result = await ciWith(github, '--trust-base', '--status');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(github.statuses.map(status => status.state)).toEqual(['success']);
  });

  it('replaces another loop’s success with this loop’s failure', async () => {
    // Arrange
    writeProject(exitWith(0));
    write('src/b.txt', 'FIXME later\n');
    git('add', '.');
    git('commit', '-q', '-m', 'change');
    const github = fakeGitHub({
      statuses: [
        {
          commit: head(),
          context: 'lilcaddie/gates',
          state: 'success',
          description: 'Every repository-only gate of "security" passed.',
        },
      ],
    });

    // Act
    const result = await ciWith(github, '--trust-base', '--status');

    // Assert
    expect(result.code).toBe(EXIT_NOT_YET);
    expect(github.statuses.map(status => status.state)).toEqual(['failure']);
  });

  it('prints the verdict, then says what failed and exits 1 where GitHub refuses the status, though every gate passed (AC-20)', async () => {
    // Arrange
    writeProject(exitWith(0));
    const github = fakeGitHub({
      answer: () =>
        failed(1, 'gh: Resource not accessible by integration (HTTP 403)'),
    });

    // Act
    const result = await ciWith(github, '--trust-base', '--status');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(/passed: every repository-only gate/);
    expect(result.err).toContain(
      'Resource not accessible by integration (HTTP 403)'
    );
    expect(github.statuses).toEqual([]);
  });
});
