import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError, type ErrorCode} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject} from './project.js';
import {readDefinitions, recordTrust} from './trust.js';
import {startWorkCheckout} from './work_checkout.js';

allowLongTests();

const WRITE_PREPARED = `node -e "require('fs').writeFileSync('prepared.txt','yes')"`;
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

/** Adds a piece of work as a person and gives back its id. */
function addWork(): string {
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    return session.engine.addWork({goal: 'Add CSV export'}).id;
  } finally {
    session.close();
  }
}

function statusOf(id: string): string | undefined {
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    return session.engine.listWork().find(item => item.id === id)?.status;
  } finally {
    session.close();
  }
}

async function codeOf(act: () => unknown): Promise<ErrorCode | null> {
  try {
    await act();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : null;
  }
  return null;
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-work-checkout-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write'}],
  });
  writeFixture(root, '.gitignore', '.lilcaddie/\n');
  writeFixture(root, 'README.md', 'An app.\n');
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('a piece of work started in a checkout of its own', () => {
  it('makes the checkout as before where the repository says nothing about preparing it', async () => {
    // Arrange
    const id = addWork();

    // Act
    const started = await startWorkCheckout(root, id, {actor: 'cli:chris'});

    // Assert
    expect(started.branch).toBe(`work/${id}`);
    expect(started.prepared).toBe(null);
  });

  it('gives the checkout the definitions the repository has, so that it keeps a record of its own', async () => {
    // Arrange
    const id = addWork();

    // Act
    const started = await startWorkCheckout(root, id, {actor: 'cli:chris'});

    // Assert
    expect(readDefinitions(started.path).digest).toBe(
      readDefinitions(root).digest
    );
  });

  it('runs the preparation commands in the work’s checkout', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [WRITE_PREPARED]},
    });
    recordTrust(root);
    const id = addWork();

    // Act
    const started = await startWorkCheckout(root, id, {actor: 'cli:chris'});

    // Assert
    expect(
      fs.readFileSync(path.join(started.path, 'prepared.txt'), 'utf8')
    ).toBe('yes');
  });

  it('keeps the checkout, its branch and the claim when a preparation command fails', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [FAIL_WITH_3]},
    });
    recordTrust(root);
    const id = addWork();

    // Act
    const started = await startWorkCheckout(root, id, {actor: 'cli:chris'});

    // Assert
    expect(started.prepared?.ready).toBe(false);
    expect(fs.existsSync(started.path)).toBe(true);
    expect(git('rev-parse', `work/${id}`)).toBe(git('rev-parse', 'main'));
    expect(statusOf(id)).toBe('claimed');
  });

  it('tells an agent in that checkout it is not ready, naming the failed command', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [FAIL_WITH_3]},
    });
    recordTrust(root);
    const started = await startWorkCheckout(root, addWork(), {
      actor: 'cli:chris',
    });

    // Act
    const there = openProject(started.path, {actor: 'test'});
    let notReady: unknown;
    try {
      notReady = there.engine.status().notReady;
    } finally {
      there.close();
    }

    // Assert
    expect(notReady).toEqual({command: FAIL_WITH_3, code: 3, timedOut: false});
  });

  it('is refused, claiming nothing and making no checkout, where the statement changed since a person agreed to it', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [WRITE_PREPARED]},
    });
    recordTrust(root);
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [FAIL_WITH_3]},
    });
    const id = addWork();

    // Act
    const code = await codeOf(() =>
      startWorkCheckout(root, id, {actor: 'cli:chris'})
    );

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(statusOf(id)).toBe('open');
    expect(fs.existsSync(`${root}.${id}`)).toBe(false);
  });

  it('releases the claim and takes the checkout and its branch away again when the checkout cannot be given the definitions', async () => {
    // Arrange
    const id = addWork();
    // The commit has a file where this checkout has the definitions folder,
    // so the new checkout cannot be given them.
    const kept = path.join(base, 'definitions');
    fs.renameSync(path.join(root, '.lilcaddie'), kept);
    fs.writeFileSync(path.join(root, '.lilcaddie'), 'a file\n');
    git('add', '-f', '.lilcaddie');
    git('commit', '-q', '-m', 'a file in the way');
    fs.rmSync(path.join(root, '.lilcaddie'));
    fs.renameSync(kept, path.join(root, '.lilcaddie'));

    // Act
    let refused: unknown = null;
    try {
      await startWorkCheckout(root, id, {actor: 'cli:chris'});
    } catch (error) {
      refused = error;
    }

    // Assert
    expect([
      isLilCaddieError(refused) ? refused.code : null,
      refused instanceof Error &&
        refused.message.includes(
          'Its claim was released, and its checkout and branch taken away.'
        ),
    ]).toEqual(['E_LILCADDIE', true]);
    expect(statusOf(id)).toBe('open');
    expect(fs.existsSync(`${root}.${id}`)).toBe(false);
    expect(git('branch', '--list', `work/${id}`)).toBe('');
  });
});
