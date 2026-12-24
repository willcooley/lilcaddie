import nodeChildProcess, {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {allowLongTests} from '@lilcaddie/testing';

import {copyRepository, runGit, takeBranch} from './git_copy.js';
import {filterOverrides} from './git_filters.js';
import {
  changedWorktreeFiles,
  loadedUnlikeRef,
  removeWorktree,
  worktreeFingerprint,
} from './worktree.js';

allowLongTests();

const LONG_AGO = new Date(0);
const GIT_TIMEOUT_MS = 20_000;

let base: string;
let root: string;
let marker: string;
/** A command for the shell that writes a file and gives back what it is given, as it stands in a configuration. */
let program: string;

function git(cwd: string, ...args: readonly string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: GIT_TIMEOUT_MS,
    }
  ).trim();
}

/** Whether the program has run since this was last asked. */
function ran(): boolean {
  const seen = fs.existsSync(marker);
  fs.rmSync(marker, {force: true});
  return seen;
}

function configure(text: string): void {
  fs.appendFileSync(path.join(root, '.git', 'config'), text);
}

/** The options that take a filter out of use. */
const without = (name: string): string[] => [
  '-c',
  `filter.${name}.clean=`,
  '-c',
  `filter.${name}.smudge=`,
  '-c',
  `filter.${name}.process=`,
  '-c',
  `filter.${name}.required=false`,
];

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-config-'));
  root = path.join(base, 'project');
  marker = path.join(base, 'PROGRAM-RAN');
  program = `"sh -c 'echo ran > \\"${marker.replaceAll('\\', '/')}\\"; cat'"`;
  fs.mkdirSync(root);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'core.autocrlf', 'false');
  fs.writeFileSync(path.join(root, 'a.txt'), 'one\n');
  fs.writeFileSync(
    path.join(root, '.gitattributes'),
    '*.txt filter=planted\n'
  );
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'first');
  // The size stays and the time does not, so git has to run the filter to know whether the file changed.
  fs.utimesSync(path.join(root, 'a.txt'), LONG_AGO, LONG_AGO);
});

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
});

/** The ways to write a filter in `.git/config` that git obeys. */
const WRITTEN: ReadonlyArray<readonly [string, () => void]> = [
  [
    'on one line with its section',
    () => {
      configure(`[filter "planted"] clean = ${program}\n`);
    },
  ],
  [
    'on one line with its section, in other letters',
    () => {
      configure(`[FiLTeR "planted"]CLEAN=${program}\n`);
    },
  ],
  [
    'below a line that is continued and looks like a section',
    () => {
      configure(
        `[filter "planted"]\n\tnote = a \\\n[core]\n\tclean = ${program}\n`
      );
    },
  ],
  [
    'in the second section of a line',
    () => {
      configure(`[core] [filter "planted"]\n\tclean = ${program}\n`);
    },
  ],
  [
    'in a file that is included on one line',
    () => {
      fs.writeFileSync(
        path.join(root, '.git', 'more'),
        `[filter "planted"]\n\tclean = ${program}\n`
      );
      configure('[include] path = more\n');
    },
  ],
  [
    'in a file that is included on a condition',
    () => {
      fs.writeFileSync(
        path.join(root, '.git', 'more'),
        `[filter "planted"] clean = ${program}\n`
      );
      configure('[includeIf "onbranch:main"]\n\tpath = more\n');
    },
  ],
  [
    'in the configuration of the checkout alone',
    () => {
      git(root, 'config', 'extensions.worktreeConfig', 'true');
      fs.writeFileSync(
        path.join(root, '.git', 'config.worktree'),
        `[filter "planted"] clean = ${program}\n`
      );
    },
  ],
  [
    'in a file too large to look through',
    () => {
      configure(
        `${`# ${'x'.repeat(1_000)}\n`.repeat(1_100)}[filter "planted"]\n\tclean = ${program}\n`
      );
    },
  ],
];

describe.each(WRITTEN)('a filter that is written %s', (_, write) => {
  beforeEach(() => {
    write();
  });

  it('is run by git itself: the premise', () => {
    // Arrange
    const question = ['diff'];

    // Act
    git(root, ...question);

    // Assert
    expect(ran()).toBe(true);
  });

  it('is found, and taken out of use', () => {
    // Arrange
    const folder = root;

    // Act
    const options = filterOverrides(folder);

    // Assert
    expect(options).toEqual(without('planted'));
  });

  it('is not run when lilcaddie asks how the tree stands', () => {
    // Arrange
    const folder = root;

    // Act
    const answers = [changedWorktreeFiles(folder), worktreeFingerprint(folder)];

    // Assert
    expect(answers).toEqual([[], expect.stringMatching(/^[0-9a-f]{16}$/)]);
    expect(ran()).toBe(false);
  });
});

describe('the filters that a repository names', () => {
  it('are left alone where they are those of Git LFS, however they are written', () => {
    // Arrange
    configure(
      '[filter "lfs"] clean = git-lfs clean -- %f\n[core] [filter "lfs"]\n\tprocess = git-lfs \\\nfilter-process\n\trequired = true\n'
    );
    configure(`[filter "planted"] clean = ${program}\n`);

    // Act
    const options = filterOverrides(root);

    // Assert
    expect(options).toEqual(without('planted'));
  });

  it('are taken out of use where one only has the name of Git LFS', () => {
    // Arrange
    configure('[filter "lfs"] clean = not-git-lfs clean -- %f\n');

    // Act
    const options = filterOverrides(root);

    // Assert
    expect(options).toEqual(without('lfs'));
  });

  it('keep the letters and dots of their names', () => {
    // Arrange
    configure('[filter "My.Own filter"] smudge = planted\n');

    // Act
    const options = filterOverrides(root);

    // Assert
    expect(options).toEqual(without('My.Own filter'));
  });

  it('are not those that a person has for all repositories', () => {
    // Arrange
    const home = path.join(base, 'home');
    fs.mkdirSync(home);
    fs.writeFileSync(
      path.join(home, '.gitconfig'),
      '[filter "mine"]\n\tclean = my-own-filter\n'
    );
    for (const name of ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME']) {
      vi.stubEnv(name, home);
    }
    configure('[filter "planted"] clean = planted\n');
    const known = git(root, 'config', '--get', 'filter.mine.clean');

    // Act
    const options = filterOverrides(root);

    // Assert
    expect(known).toBe('my-own-filter');
    expect(options).toEqual(without('planted'));
  });

  it('are not known where one could not be taken out of use, and nothing is asked of git', () => {
    // Arrange
    configure('[filter "a=b"] clean = planted\n');

    // Act
    const options = filterOverrides(root);
    const changed = changedWorktreeFiles(root);

    // Assert
    expect([options, changed]).toEqual([null, null]);
  });

  it('are not known where git cannot read the configuration', () => {
    // Arrange
    configure('[filter "planted"\n');

    // Act
    const options = filterOverrides(root);

    // Assert
    expect(options).toBeNull();
  });

  it('are not asked of git where the configuration has no word of a filter or another file', () => {
    // Arrange
    const spawned = vi.spyOn(nodeChildProcess, 'spawnSync');
    syncBuiltinESMExports();

    // Act
    const options = filterOverrides(root);

    // Assert
    expect(options).toEqual([]);
    expect(spawned).not.toHaveBeenCalled();
  });
});

describe('an object that is missing, and a remote that git would fetch it from', () => {
  let head: string;

  /** Has the content of `a.txt` missing, and `remote` be where git looks for it. */
  function promise(remote: string): void {
    const blob = git(root, 'rev-parse', 'HEAD:a.txt');
    configure(
      `[core]\n\trepositoryformatversion = 1\n[extensions]\n\tpartialClone = origin\n[remote "origin"]\n\tpromisor = true\n\tpartialclonefilter = blob:none\n${remote}`
    );
    fs.rmSync(
      path.join(root, '.git', 'objects', blob.slice(0, 2), blob.slice(2)),
      {force: true}
    );
    fs.writeFileSync(path.join(root, 'a.txt'), 'two\n');
  }

  const REMOTES: ReadonlyArray<readonly [string, () => string]> = [
    [
      'whose uploadpack is a program',
      () =>
        `\turl = ${base.replaceAll('\\', '/')}/none\n\tuploadpack = ${program.replace('; cat', '; exit 1')}\n`,
    ],
    [
      'whose address is a program',
      () =>
        `\turl = "ext::sh -c echo% ran% >% '${marker.replaceAll('\\', '/')}'"\n[protocol "ext"]\n\tallow = always\n`,
    ],
  ];

  describe.each(REMOTES)('%s', (_, remote) => {
    beforeEach(() => {
      head = git(root, 'rev-parse', 'HEAD');
      promise(remote());
    });

    it('starts it when git itself is asked: the premise', () => {
      // Arrange
      const ask = (): string => git(root, 'cat-file', '-p', 'HEAD:a.txt');

      // Act
      let failed = false;
      try {
        ask();
      } catch {
        failed = true;
      }

      // Assert
      expect(failed).toBe(true);
      expect(ran()).toBe(true);
    });

    it('starts nothing when lilcaddie compares the tree', () => {
      // Arrange
      const folder = root;

      // Act
      const fingerprint = worktreeFingerprint(folder);

      // Assert
      expect(fingerprint).toBeNull();
      expect(ran()).toBe(false);
    });

    it('starts nothing when lilcaddie looks a file up in a commit', () => {
      // Arrange
      const digests = new Map([['a.txt', 'digest']]);

      // Act
      loadedUnlikeRef(root, head, digests, content => content.toString());

      // Assert
      expect(ran()).toBe(false);
    });

    it('starts nothing in the calls that take work into a copy', () => {
      // Arrange
      const question = ['cat-file', '-p', 'HEAD:a.txt'];

      // Act
      const asked = runGit(root, question);

      // Assert
      expect(asked.ok).toBe(false);
      expect(ran()).toBe(false);
    });
  });
});

describe('a worktree that is taken away', () => {
  it('is, without a program that a filter on one line names', () => {
    // Arrange
    const worktree = path.join(base, 'left');
    git(root, 'worktree', 'add', '-q', '-b', 'run/left', worktree);
    fs.utimesSync(path.join(worktree, 'a.txt'), LONG_AGO, LONG_AGO);
    configure(`[filter "planted"] clean = ${program}\n`);

    // Act
    removeWorktree(root, worktree, 'run/left');

    // Assert
    expect(fs.existsSync(worktree)).toBe(false);
    expect(git(root, 'branch', '--list', 'run/left')).toBe('');
    expect(ran()).toBe(false);
  });
});

describe('a copy whose address the configuration turns into a program', () => {
  it('is not brought back, and the program does not run', () => {
    // Arrange
    const copy = copyRepository(root, path.join(base, 'copy'));
    const address = `ext::sh -c echo% ran% >% '${marker.replaceAll('\\', '/')}' %S `;
    configure(
      `[protocol "ext"]\n\tallow = always\n[url "${address}"]\n\tinsteadOf = "${copy.directory.replaceAll('\\', '\\\\')}"\n`
    );

    // Act
    let said = '';
    try {
      takeBranch(root, copy, 'sandbox/back');
    } catch (error) {
      said = error instanceof Error ? error.message : '';
    }

    // Assert
    expect(said).toContain('git could not read the copy at');
    expect(ran()).toBe(false);
  });

  it('is brought back where the configuration names nothing', () => {
    // Arrange
    const copy = copyRepository(root, path.join(base, 'copy'));

    // Act
    const taken = takeBranch(root, copy, 'sandbox/back', {always: true});

    // Assert
    expect(taken).toMatchObject({branch: 'sandbox/back', head: copy.base});
  });
});
