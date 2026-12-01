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

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {ciSummary} from './commands/ci.js';
import {runIn} from './testing/run.js';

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
