import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, type ErrorCode} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {
  describePrepared,
  prepareCheckout,
  runPreparation,
  type Prepared,
} from './prepare.js';
import {openRecord} from './record.js';
import {recordTrust} from './trust.js';
import {copyDefinitions} from './tune.js';

allowLongTests();

const MIB = 1_048_576;
const WRITE_PREPARED = `node -e "require('fs').writeFileSync('prepared.txt','yes')"`;
const FAIL_WITH_3 = `node -e "process.exit(3)"`;
const APPEND_1 = `node -e "require('fs').appendFileSync('order.txt','1')"`;
const APPEND_2 = `node -e "require('fs').appendFileSync('order.txt','2')"`;
const EXIT_124 = `node -e "process.exit(124)"`;
const WAIT_40_SECONDS = `node -e "setTimeout(()=>{},40000)"`;
const WAIT_30_SECONDS = `node -e "setTimeout(()=>{},30000)"`;

let base: string;
let root: string;
let checkout: string;
let home: string;

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

/** Writes the statement, agrees to it, and makes the checkout it prepares. */
function stated(worktree: Record<string, unknown>): void {
  writeFixture(root, '.lilcaddie/config.json', {worktree});
  recordTrust(root);
  git('worktree', 'add', '-q', '-b', 'run/checkout', checkout);
  copyDefinitions(root, checkout);
}

function recorded(): ReadonlyArray<Readonly<Record<string, unknown>>> {
  const record = openRecord(checkout);
  try {
    return record
      .queryLedger({kind: 'checkout.prepared'})
      .events.map(event => event.payload);
  } finally {
    record.close();
  }
}

function everythingRecorded(): string {
  const record = openRecord(checkout);
  try {
    return JSON.stringify(record.queryLedger({limit: 500}).events);
  } finally {
    record.close();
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
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-prepare-'));
  root = path.join(base, 'app');
  checkout = path.join(base, 'app.checkout');
  clearLilCaddieEnv();
  home = stubHome();
  vi.stubEnv(ENV.now, '2026-12-16T10:00:00.000Z');
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write'}],
  });
  writeFixture(
    root,
    '.gitignore',
    '.lilcaddie/\n.env.local\n.env.other\ncache/\nbig.bin\nbigger.bin\n'
  );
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

describe('preparing a checkout the repository says nothing about', () => {
  it('does nothing and records nothing', async () => {
    // Arrange
    git('worktree', 'add', '-q', '-b', 'run/checkout', checkout);
    copyDefinitions(root, checkout);

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared).toBe(null);
    expect(recorded()).toEqual([]);
  });
});

describe('preparing a checkout with commands', () => {
  it('runs the commands in the new checkout', async () => {
    // Arrange
    stated({setup: [WRITE_PREPARED]});

    // Act
    await prepareCheckout(root, checkout);

    // Assert
    expect(fs.readFileSync(path.join(checkout, 'prepared.txt'), 'utf8')).toBe(
      'yes'
    );
  });

  it('runs them one at a time in the order stated', async () => {
    // Arrange
    stated({setup: [APPEND_1, APPEND_2]});

    // Act
    await prepareCheckout(root, checkout);

    // Assert
    expect(fs.readFileSync(path.join(checkout, 'order.txt'), 'utf8')).toBe(
      '12'
    );
  });

  it('says each command with the seconds it took', async () => {
    // Arrange
    stated({setup: [APPEND_1, APPEND_2]});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.commands).toEqual([
      {command: APPEND_1, code: 0, seconds: 0},
      {command: APPEND_2, code: 0, seconds: 0},
    ]);
  });

  it('records the checkout as ready, with each command, its exit code and its seconds', async () => {
    // Arrange
    stated({setup: [WRITE_PREPARED]});

    // Act
    await prepareCheckout(root, checkout);

    // Assert
    expect(recorded()).toEqual([
      {
        ready: true,
        commands: [{command: WRITE_PREPARED, code: 0, seconds: 0}],
        copied: [],
        notCopied: [],
        failed: null,
        timedOut: false,
      },
    ]);
  });

  it('runs no later command after one exits with a code other than 0', async () => {
    // Arrange
    stated({setup: [FAIL_WITH_3, WRITE_PREPARED]});

    // Act
    await prepareCheckout(root, checkout);

    // Assert
    expect(fs.existsSync(path.join(checkout, 'prepared.txt'))).toBe(false);
  });

  it('records the checkout as not ready, with the failed command and its exit code', async () => {
    // Arrange
    stated({setup: [APPEND_1, FAIL_WITH_3, APPEND_2]});

    // Act
    await prepareCheckout(root, checkout);

    // Assert
    expect(recorded()).toEqual([
      {
        ready: false,
        commands: [
          {command: APPEND_1, code: 0, seconds: 0},
          {command: FAIL_WITH_3, code: 3, seconds: 0},
        ],
        copied: [],
        notCopied: [],
        failed: {command: FAIL_WITH_3, code: 3},
        timedOut: false,
      },
    ]);
  });

  it('keeps the last 20 lines of a failed command’s output for the person', async () => {
    // Arrange
    const noisy = `node -e "for(let i=1;i<=25;i++)console.log('line '+i);process.exit(1)"`;
    stated({setup: [noisy]});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.lastLines).toEqual(
      Array.from({length: 20}, (_, i) => `line ${i + 6}`)
    );
  });

  it('writes none of a command’s output into the record', async () => {
    // Arrange
    // The command builds the words from two parts, so they are only ever in its output.
    const talking = `node -e "console.log('OUTPUT-NOT-'+'FOR-THE-RECORD');process.exit(1)"`;
    stated({setup: [talking]});

    // Act
    await prepareCheckout(root, checkout);

    // Assert
    expect(everythingRecorded()).not.toContain('OUTPUT-NOT-FOR-THE-RECORD');
  });

  it('stops a command that runs past the limit and records the checkout as not ready, timed out', async () => {
    // Arrange
    const waiting = `node -e "setTimeout(()=>{},120000)"`;
    stated({setup: [waiting], minutes: 1});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect([
      prepared?.ready,
      prepared?.timedOut,
      prepared?.failed?.command,
    ]).toEqual([false, true, waiting]);
    expect(recorded().map(payload => payload['timedOut'])).toEqual([true]);
  }, 120_000);

  it('gives all the commands one limit together, stopping a later command when the earlier ones used most of it', async () => {
    // Arrange
    vi.stubEnv(ENV.now, '');
    stated({setup: [WAIT_40_SECONDS, WAIT_30_SECONDS], minutes: 1});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect([
      prepared?.ready,
      prepared?.timedOut,
      prepared?.failed?.command,
      prepared?.commands[0]?.code,
    ]).toEqual([false, true, WAIT_30_SECONDS, 0]);
    expect(prepared?.commands[0]?.seconds).toBeGreaterThanOrEqual(40);
    expect(prepared?.commands[0]?.seconds).toBeLessThan(50);
  }, 150_000);

  it('does not call a command that exits 124 by itself timed out', async () => {
    // Arrange
    stated({setup: [EXIT_124]});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect([prepared?.failed, prepared?.timedOut]).toEqual([
      {command: EXIT_124, code: 124},
      false,
    ]);
  });
});

describe('copying the files the statement names', () => {
  it('copies a named ignored file to the same path before any command runs', async () => {
    // Arrange
    writeFixture(root, '.env.local', 'TOKEN=kept-out-of-the-record\n');
    const needsTheFile = `node -e "process.exit(require('fs').existsSync('.env.local')?0:5)"`;
    stated({setup: [needsTheFile], copy: ['.env.local']});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(fs.readFileSync(path.join(checkout, '.env.local'), 'utf8')).toBe(
      'TOKEN=kept-out-of-the-record\n'
    );
    expect(prepared?.ready).toBe(true);
  });

  it('records the path of each file copied', async () => {
    // Arrange
    writeFixture(root, '.env.local', 'A=1\n');
    stated({copy: ['.env.local']});

    // Act
    await prepareCheckout(root, checkout);

    // Assert
    expect(recorded().map(payload => payload['copied'])).toEqual([
      ['.env.local'],
    ]);
  });

  it('writes none of a copied file’s contents into the record', async () => {
    // Arrange
    writeFixture(root, '.env.local', 'TOKEN=kept-out-of-the-record\n');
    stated({copy: ['.env.local']});

    // Act
    await prepareCheckout(root, checkout);

    // Assert
    expect(everythingRecorded()).not.toContain('kept-out-of-the-record');
  });

  it('names a missing file as not copied, and still copies the others and runs the commands', async () => {
    // Arrange
    writeFixture(root, '.env.other', 'B=2\n');
    stated({setup: [WRITE_PREPARED], copy: ['.env.local', '.env.other']});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.notCopied).toEqual([{path: '.env.local', why: 'missing'}]);
    expect(prepared?.copied).toEqual(['.env.other']);
    expect(fs.existsSync(path.join(checkout, 'prepared.txt'))).toBe(true);
  });

  it('does not copy a folder, naming it as not copied', async () => {
    // Arrange
    writeFixture(root, 'cache/one.txt', '1\n');
    stated({copy: ['cache']});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.notCopied).toEqual([{path: 'cache', why: 'folder'}]);
    expect(fs.existsSync(path.join(checkout, 'cache'))).toBe(false);
  });

  it('does not copy a link, naming it as not copied', async () => {
    // Arrange
    writeFixture(root, 'elsewhere/one.txt', '1\n');
    fs.symlinkSync(
      path.join(root, 'elsewhere'),
      path.join(root, 'cache'),
      'junction'
    );
    stated({copy: ['cache']});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.notCopied).toEqual([{path: 'cache', why: 'link'}]);
    expect(fs.existsSync(path.join(checkout, 'cache'))).toBe(false);
  });

  it('does not copy a file under a linked folder, naming it as not copied', async () => {
    // Arrange
    writeFixture(base, 'outside/secret.txt', 'not the repository’s\n');
    fs.symlinkSync(
      path.join(base, 'outside'),
      path.join(root, 'linked'),
      'junction'
    );
    fs.appendFileSync(path.join(root, '.gitignore'), 'linked/\n');
    stated({copy: ['linked/secret.txt']});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.notCopied).toEqual([
      {path: 'linked/secret.txt', why: 'link'},
    ]);
    expect(fs.existsSync(path.join(checkout, 'linked', 'secret.txt'))).toBe(
      false
    );
  });

  it('does not copy a file git does not ignore, naming it as not copied', async () => {
    // Arrange
    writeFixture(root, 'notes.txt', 'mine\n');
    stated({copy: ['notes.txt']});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.notCopied).toEqual([{path: 'notes.txt', why: 'tracked'}]);
    expect(fs.existsSync(path.join(checkout, 'notes.txt'))).toBe(false);
  });

  it('copies an ignored file whose name git would print in quotes', async () => {
    // Arrange
    fs.appendFileSync(path.join(root, '.gitignore'), '*.env\n');
    writeFixture(root, 'señales.env', 'A=1\n');
    stated({copy: ['señales.env']});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect([prepared?.copied, prepared?.notCopied]).toEqual([
      ['señales.env'],
      [],
    ]);
  });

  it('copies an ignored file named with this machine’s own separator', async () => {
    // Arrange
    writeFixture(root, 'cache/local.txt', '1\n');
    const named = ['cache', 'local.txt'].join(path.sep);
    stated({copy: [named]});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.copied).toEqual([named]);
    expect(fs.existsSync(path.join(checkout, 'cache', 'local.txt'))).toBe(true);
  });

  it('names a file that cannot be written into the checkout as not copied, and still copies the others and runs the commands', async () => {
    // Arrange
    writeFixture(root, 'cache/one.txt', '1\n');
    writeFixture(root, '.env.other', 'B=2\n');
    stated({setup: [WRITE_PREPARED], copy: ['cache/one.txt', '.env.other']});
    // A file where the folder would go: nothing can be written under it.
    writeFixture(checkout, 'cache', 'not a folder\n');

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.notCopied).toEqual([
      {path: 'cache/one.txt', why: 'failed'},
    ]);
    expect(prepared?.copied).toEqual(['.env.other']);
    expect(fs.existsSync(path.join(checkout, 'prepared.txt'))).toBe(true);
  });

  it('copies a file of exactly 1 MiB', async () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'big.bin'), Buffer.alloc(MIB));
    stated({copy: ['big.bin']});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.copied).toEqual(['big.bin']);
    expect(fs.statSync(path.join(checkout, 'big.bin')).size).toBe(MIB);
  });

  it('does not copy a file one byte larger than 1 MiB, naming it as not copied', async () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'bigger.bin'), Buffer.alloc(MIB + 1));
    stated({copy: ['bigger.bin']});

    // Act
    const prepared = await prepareCheckout(root, checkout);

    // Assert
    expect(prepared?.notCopied).toEqual([
      {path: 'bigger.bin', why: 'too-large'},
    ]);
    expect(fs.existsSync(path.join(checkout, 'bigger.bin'))).toBe(false);
  });
});

describe('who may prepare a checkout', () => {
  it('is refused from inside the sandbox, running no command', async () => {
    // Arrange
    stated({setup: [WRITE_PREPARED]});
    standInSandbox();
    vi.stubEnv(ENV.runner, 'http://127.0.0.1:9');

    // Act
    const code = await codeOf(() => prepareCheckout(root, checkout));

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(fs.existsSync(path.join(checkout, 'prepared.txt'))).toBe(false);
  });

  it('is refused where the record is kept somewhere other than the checkout, running no command and writing nothing there', async () => {
    // Arrange
    stated({setup: [WRITE_PREPARED]});
    const elsewhere = path.join(base, 'elsewhere.db');
    vi.stubEnv(ENV.db, elsewhere);

    // Act
    const code = await codeOf(() => prepareCheckout(root, checkout));

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect([
      fs.existsSync(path.join(checkout, 'prepared.txt')),
      fs.existsSync(elsewhere),
    ]).toEqual([false, false]);
  });

  it('runs nothing of a statement changed since a person agreed to it', async () => {
    // Arrange
    stated({setup: [WRITE_PREPARED]});
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [WRITE_PREPARED, APPEND_1]},
    });

    // Act
    const code = await codeOf(() => prepareCheckout(root, checkout));

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(fs.existsSync(path.join(checkout, 'prepared.txt'))).toBe(false);
  });
});

describe('the commands of a preparation', () => {
  it('are not told where this process keeps its record', async () => {
    // Arrange
    vi.stubEnv(ENV.db, path.join(base, 'elsewhere.db'));
    const failsWhenTold = `node -e "process.exit(process.env.${ENV.db}?7:0)"`;

    // Act
    const ran = await runPreparation(root, {
      setup: [failsWhenTold],
      copy: [],
      minutes: 1,
    });

    // Assert
    expect(ran.commands).toEqual([
      {command: failsWhenTold, code: 0, seconds: 0},
    ]);
  });
});

const READY: Prepared = {
  ready: true,
  commands: [
    {command: 'pnpm install', code: 0, seconds: 12},
    {command: 'pnpm build', code: 0, seconds: 0},
  ],
  copied: ['.env.local'],
  notCopied: [],
  failed: null,
  timedOut: false,
  lastLines: [],
};

const FAILED: Prepared = {
  ready: false,
  commands: [{command: 'pnpm build', code: 3, seconds: 4}],
  copied: [],
  notCopied: [],
  failed: {command: 'pnpm build', code: 3},
  timedOut: false,
  lastLines: ['error one', 'error two'],
};

describe('saying what preparing a checkout did', () => {
  it('names each command with the seconds it took', () => {
    // Act
    const lines = describePrepared(READY, true);

    // Assert
    expect(lines).toEqual([
      'Ran `pnpm install` (12s)',
      'Ran `pnpm build` (0s)',
    ]);
  });

  it('names each file not copied, and why', () => {
    // Arrange
    const prepared: Prepared = {
      ...READY,
      commands: [],
      notCopied: [
        {path: '.env.missing', why: 'missing'},
        {path: 'cache', why: 'folder'},
        {path: 'linked', why: 'link'},
        {path: 'README.md', why: 'tracked'},
        {path: 'big.bin', why: 'too-large'},
        {path: 'locked.env', why: 'failed'},
      ],
    };

    // Act
    const lines = describePrepared(prepared, true);

    // Assert
    expect(lines).toEqual([
      'Did not copy .env.missing: it is not there.',
      'Did not copy cache: it is a folder.',
      'Did not copy linked: it is a link.',
      'Did not copy README.md: git does not ignore it.',
      'Did not copy big.bin: it is larger than 1 MiB.',
      'Did not copy locked.env: it could not be read, or could not be written there.',
    ]);
  });

  it('names the failed command and its exit code, then its last lines, for a person', () => {
    // Act
    const lines = describePrepared(FAILED, true);

    // Assert
    expect(lines).toEqual([
      'Failed `pnpm build` (4s)',
      'The checkout is not ready: `pnpm build` exited with code 3.',
      'Its last lines:',
      '  error one',
      '  error two',
    ]);
  });

  it('leaves the output out for an agent', () => {
    // Act
    const lines = describePrepared(FAILED, false);

    // Assert
    expect(lines).toEqual([
      'Failed `pnpm build` (4s)',
      'The checkout is not ready: `pnpm build` exited with code 3.',
    ]);
  });

  it('says a command that ran past the limit timed out', () => {
    // Arrange
    const prepared: Prepared = {...FAILED, timedOut: true, lastLines: []};

    // Act
    const lines = describePrepared(prepared, true);

    // Assert
    expect(lines).toEqual([
      'Failed `pnpm build` (4s)',
      'The checkout is not ready: `pnpm build` timed out.',
    ]);
  });
});
