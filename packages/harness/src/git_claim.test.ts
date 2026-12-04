import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLilCaddieError, parseId} from '@lilcaddie/shared';
import {allowLongTests, clearLilCaddieEnv, thrownBy} from '@lilcaddie/testing';

import {addClaim, installClaimStep, uninstallClaimStep} from './git_claim.js';

allowLongTests();

const RUN = parseId('run', 'r_mf3k2a1b9c');
const APPENDS_LILCADDIE = `sh -c 'echo lilcaddie >> "$3"' sh`;
const OWN_HOOK = '#!/bin/sh\necho kept >> "$1"\n';
const MEGABYTE = 1024 * 1024;

let base: string;
let root: string;

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

const hook = (name = 'prepare-commit-msg'): string =>
  path.join(root, '.git', 'hooks', name);

function writeOwnHook(): void {
  fs.mkdirSync(path.dirname(hook()), {recursive: true});
  fs.writeFileSync(hook(), OWN_HOOK, {mode: 0o755});
}

function messageFile(text: string): string {
  const file = path.join(root, '.git', 'COMMIT_EDITMSG');
  fs.writeFileSync(file, text);
  return file;
}

const lastMessage = (): string => git('log', '-1', '--format=%B');

beforeEach(() => {
  clearLilCaddieEnv();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-claim-'));
  root = path.join(base, 'repository');
  fs.mkdirSync(root);
  git('init', '-q', '-b', 'main');
});

afterEach(() => {
  fs.rmSync(base, {recursive: true, force: true});
});

describe('addClaim', () => {
  it('adds one line naming the run to the message', () => {
    // Arrange
    const file = messageFile('Fix the thing\n');

    // Act
    const added = addClaim(root, file, RUN);

    // Assert
    expect(added).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe(
      'Fix the thing\n\nLilCaddie-Run: r_mf3k2a1b9c\n'
    );
  });

  it('leaves a message that already carries the line for that run as written', () => {
    // Arrange
    const file = messageFile('Fix the thing\n\nLilCaddie-Run: r_mf3k2a1b9c\n');

    // Act
    const added = addClaim(root, file, RUN);

    // Assert
    expect(added).toBe(false);
    expect(fs.readFileSync(file, 'utf8')).toBe(
      'Fix the thing\n\nLilCaddie-Run: r_mf3k2a1b9c\n'
    );
  });

  it('adds its line to a message that carries the line of another run', () => {
    // Arrange
    const file = messageFile('Fix the thing\n\nLilCaddie-Run: r_mf3k2a1b9d\n');

    // Act
    const added = addClaim(root, file, RUN);

    // Assert
    expect(added).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe(
      'Fix the thing\n\nLilCaddie-Run: r_mf3k2a1b9d\nLilCaddie-Run: r_mf3k2a1b9c\n'
    );
  });

  it('does nothing to a file outside the repository’s git folder', () => {
    // Arrange
    const outside = path.join(base, 'message.txt');
    fs.writeFileSync(outside, 'Fix the thing\n');

    // Act
    const added = addClaim(root, outside, RUN);

    // Assert
    expect(added).toBe(false);
    expect(fs.readFileSync(outside, 'utf8')).toBe('Fix the thing\n');
  });

  it('adds its line to a message of exactly a megabyte', () => {
    // Arrange
    const file = messageFile(`${'x'.repeat(MEGABYTE - 1)}\n`);

    // Act
    const added = addClaim(root, file, RUN);

    // Assert
    expect(added).toBe(true);
    expect(
      fs
        .readFileSync(file, 'utf8')
        .endsWith('x\n\nLilCaddie-Run: r_mf3k2a1b9c\n')
    ).toBe(true);
  });

  it('does nothing to a message one byte past a megabyte', () => {
    // Arrange
    const text = `${'x'.repeat(MEGABYTE)}\n`;
    const file = messageFile(text);

    // Act
    const added = addClaim(root, file, RUN);

    // Assert
    expect(added).toBe(false);
    expect(fs.readFileSync(file, 'utf8')).toBe(text);
  });

  it('does nothing where there is no such file', () => {
    // Act
    const added = addClaim(root, path.join(root, '.git', 'NO_SUCH_FILE'), RUN);

    // Assert
    expect(added).toBe(false);
  });
});

describe('installClaimStep', () => {
  it('writes a step that git runs for each commit, with the message file’s name', () => {
    // Arrange
    installClaimStep(root, APPENDS_LILCADDIE);

    // Act
    git('commit', '-q', '--allow-empty', '-m', 'Fix the thing');

    // Assert
    expect(lastMessage()).toBe('Fix the thing\nlilcaddie');
  });

  it('says where the step is and that nothing was there before', () => {
    // Act
    const installed = installClaimStep(root, APPENDS_LILCADDIE);

    // Assert
    expect({
      ...installed,
      hook: fs.realpathSync.native(installed.hook),
    }).toEqual({hook: fs.realpathSync.native(hook()), kept: false});
  });

  it('keeps a step that was already there, and runs it before its own', () => {
    // Arrange
    writeOwnHook();
    const installed = installClaimStep(root, APPENDS_LILCADDIE);

    // Act
    git('commit', '-q', '--allow-empty', '-m', 'Fix the thing');

    // Assert
    expect(installed.kept).toBe(true);
    expect(lastMessage()).toBe('Fix the thing\nkept\nlilcaddie');
  });

  it('lets the commit go ahead with its message as written when lilcaddie fails', () => {
    // Arrange
    installClaimStep(root, 'false');

    // Act
    git('commit', '-q', '--allow-empty', '-m', 'Fix the thing');

    // Assert
    expect(lastMessage()).toBe('Fix the thing');
  });

  it('lets the commit go ahead when lilcaddie cannot be found at all', () => {
    // Arrange
    installClaimStep(root, 'lilcaddie-no-such-program');

    // Act
    git('commit', '-q', '--allow-empty', '-m', 'Fix the thing');

    // Assert
    expect(lastMessage()).toBe('Fix the thing');
  });

  it('keeps the first step, not its own, when installed a second time', () => {
    // Arrange
    writeOwnHook();
    installClaimStep(root, APPENDS_LILCADDIE);

    // Act
    const again = installClaimStep(root, APPENDS_LILCADDIE);

    // Assert
    expect(again.kept).toBe(true);
    expect(
      fs.readFileSync(hook('prepare-commit-msg.before-lilcaddie'), 'utf8')
    ).toBe(OWN_HOOK);
  });

  it('refuses where a step that is not lilcaddie’s stands and another is already kept, changing neither', () => {
    // Arrange
    writeOwnHook();
    fs.writeFileSync(
      hook('prepare-commit-msg.before-lilcaddie'),
      '#!/bin/sh\necho older\n'
    );

    // Act
    const error = thrownBy(() => installClaimStep(root, APPENDS_LILCADDIE));

    // Assert
    expect(isLilCaddieError(error) ? error.code : undefined).toBe(
      'E_INVALID_INPUT'
    );
    expect(fs.readFileSync(hook(), 'utf8')).toBe(OWN_HOOK);
    expect(
      fs.readFileSync(hook('prepare-commit-msg.before-lilcaddie'), 'utf8')
    ).toBe('#!/bin/sh\necho older\n');
  });

  it('refuses a hooks folder that is not inside the git folder, with nothing written', () => {
    // Arrange
    fs.mkdirSync(path.join(root, '.husky'));
    git('config', 'core.hooksPath', '.husky');

    // Act
    const error = thrownBy(() => installClaimStep(root, APPENDS_LILCADDIE));

    // Assert
    expect(isLilCaddieError(error) ? error.code : undefined).toBe(
      'E_INVALID_INPUT'
    );
    expect(fs.readdirSync(path.join(root, '.husky'))).toEqual([]);
    expect(fs.existsSync(hook())).toBe(false);
  });

  it('refuses a folder that is not a git repository', () => {
    // Arrange
    const plain = path.join(base, 'plain');
    fs.mkdirSync(plain);

    // Act
    const error = thrownBy(() => installClaimStep(plain, APPENDS_LILCADDIE));

    // Assert
    expect(isLilCaddieError(error) ? error.code : undefined).toBe(
      'E_INVALID_INPUT'
    );
    expect(fs.readdirSync(plain)).toEqual([]);
  });
});

describe('uninstallClaimStep', () => {
  it('removes its step, so that a commit’s message is as written', () => {
    // Arrange
    installClaimStep(root, APPENDS_LILCADDIE);

    // Act
    const removed = uninstallClaimStep(root);

    // Assert
    git('commit', '-q', '--allow-empty', '-m', 'Fix the thing');
    expect(removed).toEqual({removed: true, restored: false});
    expect(fs.existsSync(hook())).toBe(false);
    expect(lastMessage()).toBe('Fix the thing');
  });

  it('puts the repository’s own step back as it was', () => {
    // Arrange
    writeOwnHook();
    installClaimStep(root, APPENDS_LILCADDIE);

    // Act
    const removed = uninstallClaimStep(root);

    // Assert
    expect(removed).toEqual({removed: true, restored: true});
    expect(fs.readFileSync(hook(), 'utf8')).toBe(OWN_HOOK);
    expect(fs.existsSync(hook('prepare-commit-msg.before-lilcaddie'))).toBe(
      false
    );
  });

  it('leaves a step that is not lilcaddie’s where it is', () => {
    // Arrange
    writeOwnHook();

    // Act
    const removed = uninstallClaimStep(root);

    // Assert
    expect(removed).toEqual({removed: false, restored: false});
    expect(fs.readFileSync(hook(), 'utf8')).toBe(OWN_HOOK);
  });
});
