import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openRecord, recordTrust} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_NOT_YET} from './command.js';
import {runIn} from './testing/run.js';

allowLongTests();

const FAIL_WITH_3 = `node -e "process.exit(3)"`;

let base: string;
let root: string;
let home: string;

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

const lilcaddie = (...argv: string[]) => runIn(root, argv);

async function addWork(): Promise<string> {
  const added = await lilcaddie('work', 'add', 'Add CSV export');
  return /w_[a-z0-9]+/.exec(added.out)?.[0] ?? '';
}

/** One top-level field of a JSON document the command printed. */
function fieldOf(out: string, key: string): unknown {
  const parsed: unknown = JSON.parse(out);
  return typeof parsed === 'object' && parsed !== null
    ? new Map(Object.entries(parsed)).get(key)
    : undefined;
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-prepare-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
  vi.stubEnv(ENV.now, '2026-12-16T10:00:00.000Z');
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write', gates: [{type: 'evidence', kind: 'written'}]}],
  });
  writeFixture(root, '.lilcaddie/config.json', {
    worktree: {setup: [FAIL_WITH_3]},
  });
  writeFixture(root, '.gitignore', '.lilcaddie/\n');
  writeFixture(root, 'README.md', 'An app.\n');
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  recordTrust(root);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('lilcaddie work start where the preparation fails', () => {
  it('exits saying the work is not ready yet', async () => {
    // Arrange
    const id = await addWork();

    // Act
    const result = await lilcaddie('work', 'start', id);

    // Assert
    expect(result.code, result.err).toBe(EXIT_NOT_YET);
  });

  it('names the failed command and its exit code', async () => {
    // Arrange
    const id = await addWork();

    // Act
    const result = await lilcaddie('work', 'start', id);

    // Assert
    expect(result.out).toContain(
      `The checkout is not ready: \`${FAIL_WITH_3}\` exited with code 3.`
    );
  });

  it('gives the preparation in its JSON, without the command’s output', async () => {
    // Arrange
    const id = await addWork();

    // Act
    const result = await lilcaddie('work', 'start', id, '--json');

    // Assert
    expect(fieldOf(result.out, 'prepared')).toEqual({
      ready: false,
      commands: [{command: FAIL_WITH_3, code: 3, seconds: 0}],
      copied: [],
      notCopied: [],
      failed: {command: FAIL_WITH_3, code: 3},
      timedOut: false,
    });
  });
});

describe('lilcaddie start --worktree where the preparation fails', () => {
  it('starts no run, and exits saying it is not ready yet', async () => {
    // Act
    const result = await lilcaddie(
      'start',
      'notes',
      '--goal',
      'Write the notes',
      '--worktree',
      'second'
    );

    // Assert
    expect([result.code, result.out.includes('No run was started')]).toEqual([
      EXIT_NOT_YET,
      true,
    ]);
  });
});

describe('lilcaddie start --worktree where the repository says how to prepare', () => {
  it('records the preparation as done by the person who ran the command', async () => {
    // Arrange
    vi.stubEnv(ENV.user, 'chris');

    // Act
    await lilcaddie(
      'start',
      'notes',
      '--goal',
      'Write the notes',
      '--worktree',
      'second'
    );

    // Assert
    const record = openRecord(`${root}.second`);
    try {
      expect(
        record
          .queryLedger({kind: 'checkout.prepared'})
          .events.map(event => event.actor)
      ).toEqual(['cli:chris']);
    } finally {
      record.close();
    }
  });
});

describe('lilcaddie status --json in a checkout that is not ready', () => {
  it('names the failed command and its exit code', async () => {
    // Arrange
    const id = await addWork();
    await lilcaddie('work', 'start', id);

    // Act
    const status = await runIn(`${root}.${id}`, ['status', '--json']);

    // Assert
    expect(fieldOf(status.out, 'notReady')).toEqual({
      command: FAIL_WITH_3,
      code: 3,
      timedOut: false,
    });
  });
});
