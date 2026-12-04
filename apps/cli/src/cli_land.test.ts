import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {recordTrust, type Landing} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {landingLines} from './commands/land.js';
import {runIn} from './testing/run.js';

allowLongTests();

const NO_BAD_FILE =
  process.platform === 'win32'
    ? 'if exist bad.txt exit 1'
    : 'test ! -e bad.txt';
const LANDING = 'landing/20260102-030405';

let root: string;
let home: string;

function git(...args: string[]): string {
  return execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
}

function branch(name: string, file: string): void {
  git('checkout', '-q', '-b', name, 'main');
  writeFixture(root, file, `${name}\n`);
  git('add', '.');
  git('commit', '-q', '-m', name);
  git('checkout', '-q', 'main');
}

const landingBranches = (): string =>
  git('branch', '--list', 'landing/*', '--format=%(refname:short)');

const land = (argv: readonly string[], unattended?: boolean) =>
  runIn(
    root,
    ['land', ...argv, '--onto', 'main', '--loop', 'change'],
    undefined,
    undefined,
    undefined,
    unattended
  );

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-land-'));
  clearLilCaddieEnv();
  home = stubHome();
  vi.stubEnv(ENV.now, '2026-01-02T03:04:05.000Z');
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'test');
  git('config', 'user.email', 'test@example.invalid');
  writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
  writeFixture(root, '.lilcaddie/loops/change.json', {
    name: 'change',
    phases: [
      {
        id: 'build',
        gates: [{id: 'clean', type: 'command', run: NO_BAD_FILE}],
      },
    ],
  });
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  recordTrust(root);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('lilcaddie land', () => {
  it('says the name of the landing branch and exits 0 when every candidate is landed', async () => {
    // Arrange
    branch('one', 'one.txt');
    branch('two', 'two.txt');

    // Act
    const result = await land(['one', 'two']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(LANDING);
    expect(result.out).toContain(`git merge --ff-only ${LANDING}`);
    expect(result.out).toMatch(/judged 2 combinations/);
    expect(landingBranches()).toBe(LANDING);
  });

  it('names a candidate left out with the gate that failed, and exits 1', async () => {
    // Arrange
    branch('one', 'one.txt');
    branch('bad', 'bad.txt');

    // Act
    const result = await land(['one', 'bad']);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(/bad: fails the gates \(clean\)/);
    expect(result.out).toMatch(/judged 4 combinations/);
    expect(landingBranches()).toBe(LANDING);
  });

  it('says there is no landing branch when nothing can be landed', async () => {
    // Arrange
    branch('bad', 'bad.txt');

    // Act
    const result = await land(['bad']);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(/No landing branch was made/);
    expect(landingBranches()).toBe('');
  });

  it('prints one versioned document for a script', async () => {
    // Arrange
    branch('one', 'one.txt');
    branch('bad', 'bad.txt');

    // Act
    const result = await land(['one', 'bad', '--json']);

    // Assert
    expect(JSON.parse(result.out) as unknown).toEqual({
      schema: 'lilcaddie.landing/1',
      outcome: 'some-landed',
      base: 'main',
      branch: LANDING,
      commit: git('rev-parse', `refs/heads/${LANDING}`),
      candidates: [
        {name: 'one', outcome: 'landed', failed: []},
        {name: 'bad', outcome: 'fails-gates', failed: ['clean']},
      ],
      failed: [],
      judged: 4,
      limit: 6,
      ms: 0,
    });
  });

  it('refuses where nobody is at a terminal, with nothing made', async () => {
    // Arrange
    branch('one', 'one.txt');

    // Act
    const result = await land(['one'], true);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/is for a person/);
    expect(landingBranches()).toBe('');
  });

  it('says so when the queue has no finished work with a branch', async () => {
    // Arrange
    branch('one', 'one.txt');

    // Act
    const result = await land(['--from-queue']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/No finished work has a branch to land/);
    expect(landingBranches()).toBe('');
  });

  it('says which candidate conflicts', async () => {
    // Arrange
    branch('one', 'shared.txt');
    branch('two', 'shared.txt');

    // Act
    const result = await land(['one', 'two']);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toContain('✓ one: landed');
    expect(result.out).toContain(
      '✗ two: conflicts with the base or a branch before it'
    );
  });

  it('says the base itself does not pass, and names --prepare', async () => {
    // Arrange
    writeFixture(root, 'bad.txt', 'x\n');
    git('add', '.');
    git('commit', '-q', '-m', 'a base that does not pass');
    branch('one', 'one.txt');

    // Act
    const result = await land(['one']);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toContain(
      'No landing branch was made: "main" itself does not pass (clean).'
    );
    expect(result.out).toContain('--prepare');
    expect(result.out).toContain('· one: not judged');
  });

  it('says each combination as it is judged, apart from the result', async () => {
    // Arrange
    branch('one', 'one.txt');
    branch('bad', 'bad.txt');

    // Act
    const result = await land(['one', 'bad']);

    // Assert
    expect(result.err.split('\n')).toEqual([
      'judged 1: main alone: passes',
      'judged 2: one + bad: does not pass',
      'judged 3: one: passes',
      'judged 4: one + bad: does not pass',
    ]);
  });

  it('prints only the document with --json', async () => {
    // Arrange
    branch('one', 'one.txt');

    // Act
    const result = await land(['one', '--json']);

    // Assert
    expect(result.err).toBe('');
  });

  it('lands the finished work in the queue that has a branch', async () => {
    // Arrange
    const added = await runIn(root, ['work', 'add', 'Add a file']);
    const id = /w_[a-z0-9]+/.exec(added.out)?.[0] ?? 'no id was printed';
    await runIn(root, ['work', 'done', id]);
    branch(`work/${id}`, 'done.txt');

    // Act
    const result = await land(['--from-queue']);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(`✓ work/${id}: landed`);
    expect(landingBranches()).toBe(LANDING);
  });

  it('refuses branches named together with --from-queue, with its usage', async () => {
    // Arrange
    branch('one', 'one.txt');

    // Act
    const result = await land(['one', '--from-queue']);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('one or the other');
    expect(result.err).toContain('usage: lilcaddie land');
    expect(landingBranches()).toBe('');
  });

  it('refuses when neither a branch nor --from-queue is given', async () => {
    // Arrange, Act
    const result = await land([]);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('one or the other');
    expect(landingBranches()).toBe('');
  });

  it('refuses without --onto, with its usage', async () => {
    // Arrange
    branch('one', 'one.txt');

    // Act
    const result = await runIn(root, ['land', 'one', '--loop', 'change']);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('--onto <base> --loop <loop>');
    expect(landingBranches()).toBe('');
  });
});

describe('what lilcaddie land prints', () => {
  it('says where the place it worked in is when it could not be removed', () => {
    // Arrange
    const landing: Landing = {
      outcome: 'landed',
      base: 'main',
      branch: LANDING,
      commit: 'c'.repeat(40),
      candidates: [{name: 'one', outcome: 'landed', failed: []}],
      failed: [],
      judged: 2,
      limit: 4,
      ms: 0,
      leftover: '/tmp/lilcaddie-landing-left',
    };

    // Act
    const lines = landingLines(landing);

    // Assert
    expect(lines).toContain(
      'The place the landing worked in could not be removed: delete /tmp/lilcaddie-landing-left, then run `git worktree prune`.'
    );
  });

  it('says nothing of that place when it was removed', () => {
    // Arrange
    const landing: Landing = {
      outcome: 'landed',
      base: 'main',
      branch: LANDING,
      commit: 'c'.repeat(40),
      candidates: [{name: 'one', outcome: 'landed', failed: []}],
      failed: [],
      judged: 2,
      limit: 4,
      ms: 0,
    };

    // Act
    const lines = landingLines(landing);

    // Assert
    expect(lines).toEqual([
      `landed: ${LANDING} holds one, and passes the gates.`,
      '  ✓ one: landed',
      'judged 2 combinations (at most 4) in 0s. "main" and every branch named are where they were.',
      `To take it, on main: git merge --ff-only ${LANDING}`,
    ]);
  });
});
