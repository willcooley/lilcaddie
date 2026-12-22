import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {allowLongTests} from '@lilcaddie/testing';

import {
  advanceBranch,
  branchHead,
  copyRepository,
  isBranchName,
  runGit,
  takeBranch,
  type RepositoryCopy,
} from './git_copy.js';

allowLongTests();

let base: string;
let root: string;
let copyDir: string;

function gitIn(cwd: string, ...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

const write = (directory: string, file: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(directory, file)), {recursive: true});
  fs.writeFileSync(path.join(directory, file), text);
};

function thrown(work: () => unknown): unknown {
  try {
    work();
  } catch (error) {
    return error;
  }
  return undefined;
}

function commitInCopy(copy: RepositoryCopy, file: string, text: string): void {
  write(copy.directory, file, text);
  gitIn(copy.directory, 'add', '-A');
  gitIn(copy.directory, 'commit', '-q', '-m', `Change ${file}`);
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-git-copy-'));
  root = path.join(base, 'repository');
  copyDir = path.join(base, 'copies', 'one');
  fs.mkdirSync(root);
  gitIn(root, 'init', '-q', '-b', 'main');
  write(root, 'a.txt', 'a\n');
  write(root, '.gitignore', 'ignored/\n');
  gitIn(root, 'add', '-A');
  gitIn(root, 'commit', '-q', '-m', 'first');
});

afterEach(() => {
  fs.rmSync(base, {recursive: true, force: true});
});

describe('copyRepository', () => {
  it('copies what is committed, and none of the rest', () => {
    write(root, 'a.txt', 'a, changed and not committed\n');
    write(root, 'ignored/secret.env', 'KEY=1\n');
    gitIn(root, 'config', 'core.fsmonitor', 'echo ran > FSMONITOR_RAN; false');
    write(root, '.git/hooks/post-checkout', '#!/bin/sh\necho ran > HOOK_RAN\n');

    const copy = copyRepository(root, copyDir);

    expect(copy.base).toBe(gitIn(root, 'rev-parse', 'HEAD'));
    expect(copy.uncommitted).toBe(1);
    expect(fs.readFileSync(path.join(copyDir, 'a.txt'), 'utf8')).toBe('a\n');
    expect(fs.existsSync(path.join(copyDir, 'ignored'))).toBe(false);
    expect(fs.statSync(path.join(copyDir, '.git')).isDirectory()).toBe(true);
    expect(
      fs.readFileSync(path.join(copyDir, '.git', 'config'), 'utf8')
    ).not.toContain('fsmonitor');
    expect(
      fs.existsSync(path.join(copyDir, '.git', 'hooks', 'post-checkout'))
    ).toBe(false);
    for (const where of [root, copyDir]) {
      expect(fs.existsSync(path.join(where, 'FSMONITOR_RAN'))).toBe(false);
      expect(fs.existsSync(path.join(where, 'HOOK_RAN'))).toBe(false);
    }
  });

  it('gives the copy the name and email the repository commits under', () => {
    gitIn(root, 'config', 'user.name', 'Ada Example');
    gitIn(root, 'config', 'user.email', 'ada@example.invalid');

    const copy = copyRepository(root, copyDir);

    expect(copy.identified).toBe(true);
    const read = (key: string): string =>
      gitIn(
        root,
        'config',
        '--file',
        path.join(copyDir, '.git', 'config'),
        key
      );
    expect(read('user.name')).toBe('Ada Example');
    expect(read('user.email')).toBe('ada@example.invalid');
  });

  it('gives the copy no identity when the repository has only half of one', () => {
    for (const name of ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME']) {
      vi.stubEnv(name, base);
    }
    try {
      gitIn(root, 'config', 'user.name', 'Ada Example');
      const copy = copyRepository(root, copyDir);

      expect(copy.identified).toBe(false);
      expect(
        fs.readFileSync(path.join(copyDir, '.git', 'config'), 'utf8')
      ).not.toContain('Ada Example');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('brings the work not yet committed as one commit, and leaves the repository as it was', () => {
    write(root, 'a.txt', 'a, changed and not committed\n');
    write(root, 'new.txt', 'not yet added\n');
    write(root, 'staged.txt', 'added, not committed\n');
    gitIn(root, 'add', 'staged.txt');
    write(root, 'ignored/secret.env', 'KEY=1\n');
    write(root, '.lilcaddie/state/lilcaddie.db', 'record');
    const statusBefore = gitIn(root, 'status', '--porcelain');
    const head = gitIn(root, 'rev-parse', 'HEAD');

    const copy = copyRepository(root, copyDir, {changes: true});

    expect(copy).toMatchObject({base: head, carried: true, uncommitted: 3});
    expect(copy.start).not.toBe(head);
    expect(gitIn(copyDir, 'rev-parse', 'HEAD')).toBe(copy.start);
    expect(gitIn(copyDir, 'rev-parse', 'HEAD^')).toBe(head);
    for (const [file, text] of [
      ['a.txt', 'a, changed and not committed\n'],
      ['new.txt', 'not yet added\n'],
      ['staged.txt', 'added, not committed\n'],
    ] as const) {
      expect(fs.readFileSync(path.join(copyDir, file), 'utf8')).toBe(text);
    }
    expect(fs.existsSync(path.join(copyDir, 'ignored'))).toBe(false);
    expect(fs.existsSync(path.join(copyDir, '.lilcaddie'))).toBe(false);
    expect(gitIn(root, 'rev-parse', 'HEAD')).toBe(head);
    expect(gitIn(root, 'status', '--porcelain')).toBe(statusBefore);
    expect(gitIn(root, 'for-each-ref', 'refs/lilcaddie')).toBe('');
    expect(takeBranch(root, copy, 'sandbox/nothing')).toBeNull();
    commitInCopy(copy, 'b.txt', 'b\n');
    expect(takeBranch(root, copy, 'sandbox/work')).toMatchObject({
      commits: 1,
      files: ['b.txt'],
    });
  });

  it('brings the work along where git already ignores lilcaddie’s record', () => {
    write(root, '.gitignore', 'ignored/\n.lilcaddie/state\n');
    gitIn(root, 'commit', '-q', '-am', 'ignore the record');
    write(root, '.lilcaddie/state/lilcaddie.db', 'record');
    write(root, 'a.txt', 'changed\n');

    const copy = copyRepository(root, copyDir, {changes: true});

    expect(copy.carried).toBe(true);
    expect(fs.readFileSync(path.join(copyDir, 'a.txt'), 'utf8')).toBe(
      'changed\n'
    );
    expect(fs.existsSync(path.join(copyDir, '.lilcaddie'))).toBe(false);
  });

  it('carries nothing when nothing differs, and copies in the ignored files that are named', () => {
    write(root, 'ignored/secret.env', 'KEY=1\n');
    write(root, 'ignored/deep/module.js', 'export {};\n');

    const copy = copyRepository(root, copyDir, {
      changes: true,
      include: ['ignored'],
    });

    expect(copy).toMatchObject({carried: false, included: ['ignored']});
    expect(copy.start).toBe(copy.base);
    expect(
      fs.readFileSync(path.join(copyDir, 'ignored/secret.env'), 'utf8')
    ).toBe('KEY=1\n');
    expect(fs.existsSync(path.join(copyDir, 'ignored/deep/module.js'))).toBe(
      true
    );
    expect(gitIn(copyDir, 'status', '--porcelain')).toBe('');
  });

  it('refuses to copy in git’s own folder, a path outside, or one that is not there', () => {
    for (const include of [['.git'], ['.git/config'], ['..'], ['nowhere']]) {
      expect(thrown(() => copyRepository(root, copyDir, {include}))).toSatisfy(
        error => isLilCaddieError(error) && error.code === 'E_INVALID_INPUT'
      );
      expect(fs.existsSync(copyDir)).toBe(false);
    }
  });

  it('refuses what is not a repository with a commit, and a directory that exists', () => {
    const empty = path.join(base, 'empty');
    fs.mkdirSync(empty);
    gitIn(empty, 'init', '-q');
    fs.mkdirSync(path.join(base, 'taken'));

    for (const [from, to] of [
      [empty, copyDir],
      [base, copyDir],
      [root, path.join(base, 'taken')],
    ] as const) {
      const refused = thrown(() => copyRepository(from, to));
      expect(isLilCaddieError(refused, 'E_INVALID_INPUT'), from).toBe(true);
    }
    expect(fs.existsSync(copyDir)).toBe(false);
  });
});

describe('takeBranch', () => {
  it('brings the copy’s commits back as a branch, and changes nothing else', () => {
    const copy = copyRepository(root, copyDir);
    commitInCopy(copy, 'a.txt', 'a, by the agent\n');
    commitInCopy(copy, '.claude/settings.json', '{"hooks":{}}\n');
    const before = {
      head: gitIn(root, 'rev-parse', 'HEAD'),
      config: fs.readFileSync(path.join(root, '.git', 'config'), 'utf8'),
    };

    const taken = takeBranch(root, copy, 'sandbox/one');

    expect(taken).toEqual({
      branch: 'sandbox/one',
      head: gitIn(copyDir, 'rev-parse', 'HEAD'),
      commits: 2,
      files: ['.claude/settings.json', 'a.txt'],
      more: false,
    });
    expect(gitIn(root, 'rev-parse', 'sandbox/one')).toBe(taken?.head);
    expect(gitIn(root, 'rev-parse', 'HEAD')).toBe(before.head);
    expect(gitIn(root, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
    expect(fs.readFileSync(path.join(root, 'a.txt'), 'utf8')).toBe('a\n');
    expect(fs.existsSync(path.join(root, '.claude'))).toBe(false);
    expect(fs.readFileSync(path.join(root, '.git', 'config'), 'utf8')).toBe(
      before.config
    );
  });

  it('runs nothing the copy’s own git folder names', () => {
    const copy = copyRepository(root, copyDir);
    commitInCopy(copy, 'a.txt', 'a, by the agent\n');
    const ran = path.join(base, 'RAN').replaceAll('\\', '/');
    const run = `echo ran >> "${ran}"`;
    gitIn(copyDir, 'config', 'core.fsmonitor', `${run}; false`);
    gitIn(copyDir, 'config', 'uploadpack.packObjectsHook', run);
    gitIn(copyDir, 'config', 'core.alternateRefsCommand', run);
    gitIn(copyDir, 'config', 'core.sshCommand', run);
    for (const hook of [
      'pre-upload-pack',
      'post-upload-pack',
      'reference-transaction',
      'post-index-change',
      'pre-auto-gc',
    ]) {
      const file = path.join(copyDir, '.git', 'hooks', hook);
      fs.writeFileSync(file, `#!/bin/sh\n${run}\n`);
      fs.chmodSync(file, 0o755);
    }

    const taken = takeBranch(root, copy, 'sandbox/hostile');

    expect(taken?.commits).toBe(1);
    expect(fs.existsSync(ran)).toBe(false);
  });

  it('makes no branch when nothing was committed in the copy', () => {
    const copy = copyRepository(root, copyDir);
    write(copy.directory, 'a.txt', 'changed, never committed\n');

    expect(takeBranch(root, copy, 'sandbox/nothing')).toBeNull();
    expect(gitIn(root, 'branch', '--list', 'sandbox/*')).toBe('');
  });

  it('refuses a name that is a branch already, or is not one lilcaddie makes', () => {
    const copy = copyRepository(root, copyDir);
    commitInCopy(copy, 'a.txt', 'a, by the agent\n');

    for (const name of ['main', '--upload-pack=x', 'a..b', 'refs/../x', '']) {
      const refused = thrown(() => takeBranch(root, copy, name));
      expect(isLilCaddieError(refused, 'E_INVALID_INPUT'), name).toBe(true);
    }
    expect(gitIn(root, 'branch', '--list')).toBe('* main');
  });

  it('says so when the copy cannot be read, and makes no branch', () => {
    const copy = copyRepository(root, copyDir);
    fs.rmSync(path.join(copyDir, '.git'), {recursive: true, force: true});

    const refused = thrown(() => takeBranch(root, copy, 'sandbox/gone'));

    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(gitIn(root, 'branch', '--list')).toBe('* main');
  });
});

describe('runGit', () => {
  it('stops a command that outlasts the time it is given, and says it failed', () => {
    const waits = ['-c', 'alias.wait=!sleep 20', 'wait'];
    const began = performance.now();

    // Not in the test's repository: the sleep outlives the git that is stopped, and on Windows its folder cannot be removed meanwhile.
    const ran = runGit(os.tmpdir(), waits, [], {}, {timeoutMs: 500});

    expect(ran.ok).toBe(false);
    expect(performance.now() - began).toBeLessThan(15_000);
    expect(runGit(root, ['status'], [], {}, {timeoutMs: 30_000}).ok).toBe(true);
  });
});

describe('isBranchName', () => {
  it.each(['sandbox/2026-11-29T21-15-25Z', 'fix', 'a/b.c_d-e'])(
    'takes %s',
    name => {
      expect(isBranchName(name)).toBe(true);
    }
  );

  it.each([
    '',
    '-x',
    '.hidden',
    'a/.b',
    'a//b',
    'a/',
    'a.lock',
    'a.lock/b',
    'a..b',
    'a b',
    'a@{1}',
    'a:b',
    'a~1',
    'a^',
    'x'.repeat(101),
  ])('refuses %j', name => {
    expect(isBranchName(name)).toBe(false);
  });
});

describe('a branch for a run that is kept', () => {
  it('is made at the commit the copy started from where the run committed nothing', () => {
    const copy = copyRepository(root, copyDir);

    expect(takeBranch(root, copy, 'sandbox/kept')).toBeNull();
    const taken = takeBranch(root, copy, 'sandbox/kept', {always: true});

    expect(taken).toMatchObject({branch: 'sandbox/kept', commits: 0});
    expect(branchHead(root, 'sandbox/kept')).toBe(
      gitIn(root, 'rev-parse', 'HEAD')
    );
  });

  it('has no head where there is no such branch, or the name is not one', () => {
    expect(branchHead(root, 'sandbox/none')).toBeNull();
    expect(branchHead(root, '--upload-pack=x')).toBeNull();
    expect(branchHead(root, 'main')).toBe(gitIn(root, 'rev-parse', 'HEAD'));
  });
});

describe('advanceBranch', () => {
  function keptBranch(): string {
    const first = copyRepository(root, copyDir);
    commitInCopy(first, 'a.txt', 'a, by the agent\n');
    const taken = takeBranch(root, first, 'sandbox/kept');
    fs.rmSync(copyDir, {recursive: true, force: true});
    return taken?.head ?? '';
  }

  it('moves the branch forward to what a copy of it went on to commit, and touches nothing else', () => {
    const at = keptBranch();
    const copy = copyRepository(root, copyDir, {at});
    commitInCopy(copy, 'b.txt', 'b, after the approval\n');
    const head = gitIn(root, 'rev-parse', 'HEAD');

    const moved = advanceBranch(root, copy, 'sandbox/kept');

    expect(moved).toMatchObject({
      branch: 'sandbox/kept',
      commits: 1,
      files: ['b.txt'],
    });
    expect(branchHead(root, 'sandbox/kept')).toBe(
      gitIn(copyDir, 'rev-parse', 'HEAD')
    );
    expect(gitIn(root, 'rev-parse', 'HEAD')).toBe(head);
    expect(fs.existsSync(path.join(root, 'b.txt'))).toBe(false);
  });

  it('leaves the branch where it is when the copy committed nothing more', () => {
    const at = keptBranch();
    const copy = copyRepository(root, copyDir, {at});

    expect(advanceBranch(root, copy, 'sandbox/kept')).toBeNull();
    expect(branchHead(root, 'sandbox/kept')).toBe(at);
  });

  it('refuses a branch that moved while the copy was worked on, and leaves it as it is', () => {
    const at = keptBranch();
    const copy = copyRepository(root, copyDir, {at});
    commitInCopy(copy, 'b.txt', 'b, after the approval\n');
    gitIn(root, 'branch', '-f', 'sandbox/kept', 'main');

    const refused = thrown(() => advanceBranch(root, copy, 'sandbox/kept'));

    expect(isLilCaddieError(refused) ? refused.message : '').toMatch(
      /no longer at the commit the copy was made from/
    );
    expect(branchHead(root, 'sandbox/kept')).toBe(
      gitIn(root, 'rev-parse', 'main')
    );
  });

  it('refuses a branch that is not there', () => {
    const copy = copyRepository(root, copyDir);

    expect(
      isLilCaddieError(thrown(() => advanceBranch(root, copy, 'sandbox/none')))
    ).toBe(true);
  });
});

describe('a repository git cannot read the working tree of', () => {
  const breakIndex = (): void => {
    fs.writeFileSync(path.join(root, '.git', 'index'), 'not an index');
  };

  it('is not copied where work not yet committed was to be carried: nothing says what that work is', () => {
    write(root, 'a.txt', 'changed and not committed\n');
    breakIndex();

    const refused = thrown(() =>
      copyRepository(root, copyDir, {changes: true})
    );

    expect(isLilCaddieError(refused)).toBe(true);
    expect(String(refused)).toMatch(/could not say which files/);
    expect(fs.existsSync(copyDir)).toBe(false);
  });

  it('is still copied at its commit where only committed work was asked for', () => {
    breakIndex();

    const copy = copyRepository(root, copyDir, {changes: false});

    expect(copy.carried).toBe(false);
    expect(fs.readFileSync(path.join(copyDir, 'a.txt'), 'utf8')).toBe('a\n');
  });
});
