import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, parseId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  thrownBy,
} from '@lilcaddie/testing';

import {
  CLAIM_TRAILER,
  MAX_RANGE_COMMITS,
  MAX_RUN_COMMITS,
  claimsIn,
  commitsSince,
  readRecord,
  recordRef,
  writeRecord,
} from './git_record.js';

allowLongTests();

const RUN = parseId('run', 'r_mf3k2a1b9c');
const OTHER_RUN = parseId('run', 'r_mf3k2a1b9d');

let root: string;

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

function commit(message: string): string {
  git('commit', '-q', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
}

function codeOf(error: unknown): string | undefined {
  return isLilCaddieError(error) ? error.code : undefined;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '';
}

beforeEach(() => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-git-record-'));
  git('init', '-q', '-b', 'main');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('the limits and names', () => {
  it('are the ones the specification gives', () => {
    // Act
    const named = {
      run: MAX_RUN_COMMITS,
      range: MAX_RANGE_COMMITS,
      trailer: CLAIM_TRAILER,
      ref: recordRef(RUN),
    };

    // Assert
    expect(named).toEqual({
      run: 500,
      range: 1000,
      trailer: 'LilCaddie-Run',
      ref: 'refs/lilcaddie/runs/r_mf3k2a1b9c',
    });
  });
});

describe('commitsSince', () => {
  it('lists the commits made after the starting commit, newest first', () => {
    // Arrange
    const start = commit('start');
    const first = commit('first');
    const second = commit('second');

    // Act
    const commits = commitsSince(root, start, 2);

    // Assert
    expect(commits).toEqual([second, first]);
  });

  it('lists none when nothing was committed since', () => {
    // Arrange
    const start = commit('start');

    // Act
    const commits = commitsSince(root, start, 2);

    // Assert
    expect(commits).toEqual([]);
  });

  it('refuses one commit past the limit, naming the limit', () => {
    // Arrange
    const start = commit('start');
    commit('first');
    commit('second');
    commit('third');

    // Act
    const error = thrownBy(() => commitsSince(root, start, 2));

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(messageOf(error)).toContain('more than 2 commits');
  });
});

describe('writeRecord and readRecord', () => {
  it('keeps a text under the run’s own ref and gives it back', () => {
    // Arrange
    commit('start');

    // Act
    const ref = writeRecord(root, RUN, '{"a":1}');

    // Assert
    expect(ref).toBe('refs/lilcaddie/runs/r_mf3k2a1b9c');
    expect(readRecord(root, RUN, 100)).toEqual({
      found: 'record',
      text: '{"a":1}',
    });
  });

  it('adds no file to any branch and moves no branch', () => {
    // Arrange
    const head = commit('start');

    // Act
    writeRecord(root, RUN, '{"a":1}');

    // Assert
    expect(git('rev-parse', 'HEAD')).toBe(head);
    expect(git('status', '--porcelain')).toBe('');
    expect(git('for-each-ref', '--format=%(refname)')).toBe(
      'refs/heads/main\nrefs/lilcaddie/runs/r_mf3k2a1b9c'
    );
  });

  it('replaces what was kept when written a second time', () => {
    // Arrange
    commit('start');
    writeRecord(root, RUN, 'first');

    // Act
    writeRecord(root, RUN, 'second');

    // Assert
    expect(readRecord(root, RUN, 100)).toEqual({
      found: 'record',
      text: 'second',
    });
  });

  it('answers missing for a run nothing was kept for', () => {
    // Arrange
    commit('start');
    writeRecord(root, RUN, 'kept');

    // Act
    const read = readRecord(root, OTHER_RUN, 100);

    // Assert
    expect(read).toEqual({found: 'missing'});
  });

  it('answers missing where the ref holds something that is not a text', () => {
    // Arrange
    const head = commit('start');
    git('update-ref', 'refs/lilcaddie/runs/r_mf3k2a1b9c', head);

    // Act
    const read = readRecord(root, RUN, 10_000);

    // Assert
    expect(read).toEqual({found: 'missing'});
  });

  it('gives a record exactly at the size limit', () => {
    // Arrange
    commit('start');
    writeRecord(root, RUN, '0123456789');

    // Act
    const read = readRecord(root, RUN, 10);

    // Assert
    expect(read).toEqual({found: 'record', text: '0123456789'});
  });

  it('answers too large one byte past the size limit', () => {
    // Arrange
    commit('start');
    writeRecord(root, RUN, '0123456789a');

    // Act
    const read = readRecord(root, RUN, 10);

    // Assert
    expect(read).toEqual({found: 'too-large'});
  });

  it('refuses a name that is not a run id, with nothing kept', () => {
    // Arrange
    commit('start');

    // Act
    const error = thrownBy(() => writeRecord(root, '../heads/main', 'text'));

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(git('for-each-ref', '--format=%(refname)')).toBe('refs/heads/main');
  });

  it('refuses to write from behind the sandbox’s runner, with nothing kept', () => {
    // Arrange
    commit('start');
    standInSandbox();
    vi.stubEnv(ENV.runner, 'http://127.0.0.1:9');

    // Act
    const error = thrownBy(() => writeRecord(root, RUN, 'text'));

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    vi.unstubAllEnvs();
    expect(git('for-each-ref', '--format=%(refname)')).toBe('refs/heads/main');
  });
});

describe('claimsIn', () => {
  it('gives each commit of the range with the runs its message claims, newest first', () => {
    // Arrange
    const base = commit('base');
    const claimed = commit(`Fix the thing\n\nLilCaddie-Run: ${RUN}`);
    const plain = commit('No claim here');

    // Act
    const commits = claimsIn(root, `${base}..HEAD`, 10);

    // Assert
    expect(commits).toEqual([
      {commit: plain, runs: []},
      {commit: claimed, runs: [RUN]},
    ]);
  });

  it('reads two claims in one message, in the order written', () => {
    // Arrange
    const base = commit('base');
    const both = commit(
      `Two runs\n\nLilCaddie-Run: ${OTHER_RUN}\nLilCaddie-Run: ${RUN}`
    );

    // Act
    const commits = claimsIn(root, `${base}..HEAD`, 10);

    // Assert
    expect(commits).toEqual([{commit: both, runs: [OTHER_RUN, RUN]}]);
  });

  it('takes the line only at the start of a line, and only with a run id', () => {
    // Arrange
    const base = commit('base');
    const none = commit(
      `Talks about it\n\nsee LilCaddie-Run: ${RUN} for more\nLilCaddie-Run: not-a-run`
    );

    // Act
    const commits = claimsIn(root, `${base}..HEAD`, 10);

    // Assert
    expect(commits).toEqual([{commit: none, runs: []}]);
  });

  it('reads a range exactly at the limit', () => {
    // Arrange
    const base = commit('base');
    const first = commit('first');
    const second = commit('second');

    // Act
    const commits = claimsIn(root, `${base}..HEAD`, 2);

    // Assert
    expect(commits.map(entry => entry.commit)).toEqual([second, first]);
  });

  it('refuses a range one commit past the limit, naming the limit', () => {
    // Arrange
    const base = commit('base');
    commit('first');
    commit('second');
    commit('third');

    // Act
    const error = thrownBy(() => claimsIn(root, `${base}..HEAD`, 2));

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(messageOf(error)).toContain('more than 2 commits');
  });

  it('refuses a range git cannot resolve', () => {
    // Arrange
    commit('base');

    // Act
    const error = thrownBy(() => claimsIn(root, 'no-such-branch..HEAD', 10));

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(messageOf(error)).toContain('"no-such-branch..HEAD"');
  });

  it('refuses a range that is an option to git, running nothing it names', () => {
    // Arrange
    commit('base');

    // Act
    const error = thrownBy(() => claimsIn(root, '--output=OWNED', 10));

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(fs.existsSync(path.join(root, 'OWNED'))).toBe(false);
  });
});
