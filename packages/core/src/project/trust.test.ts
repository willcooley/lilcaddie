import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import {z} from 'zod';

import {
  ENV,
  SANDBOX_AGREEMENT_FILE_NAME,
  errorChain,
  isLilCaddieError,
  setSandboxAgreementFolderForTests,
  type ErrorCode,
} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  fileLinksCanBeMade,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from './project.js';
import {
  forgetTrust,
  hostAgreementFolder,
  readDefinitions,
  recordTrust,
  sandboxTrustProblem,
  trustProblem,
} from './trust.js';

allowLongTests();

let root: string;
let home: string;
const sessions: OpenProject[] = [];

const MARK = 'echo ran> RAN';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-trust-'));
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-trust-home-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.home, home);
  writeFixture(root, '.lilcaddie/loops/build.json', {
    name: 'build',
    phases: [
      {
        id: 'work',
        artifacts: ['note'],
        gates: [{type: 'command', run: MARK}],
      },
    ],
  });
  writeFixture(root, '.lilcaddie/artifacts/note.json', {
    output: 'NOTE.md',
    template: 'note.md',
  });
  writeFixture(root, '.lilcaddie/artifacts/note.md', 'Run {{run.id}}.\n');
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

function served(): OpenProject {
  const opened = openProject(root, {actor: 'mcp:test', requireTrust: true});
  sessions.push(opened);
  return opened;
}

async function codeOf(work: () => unknown): Promise<ErrorCode | undefined> {
  try {
    await work();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : undefined;
  }
  return undefined;
}

const ran = (): boolean => fs.existsSync(path.join(root, 'RAN'));

describe('what a repository defines', () => {
  it('is not run for anyone until a person has agreed to it', async () => {
    expect(trustProblem(root)).toContain('Nobody has yet agreed');
    const {engine} = served();
    const run = engine.startRun('build');
    for (const attempt of [
      () => engine.advance(),
      () => engine.checkGates(),
      () => engine.observe({kind: 'test-run', command: MARK}),
      () => engine.renderArtifact('note'),
    ]) {
      expect(await codeOf(attempt)).toBe('E_UNTRUSTED');
    }
    expect(ran()).toBe(false);
    expect(fs.existsSync(path.join(root, 'NOTE.md'))).toBe(false);
    expect(engine.getRun(run.id).iteration).toBe(0);
    expect(engine.status().run?.id).toBe(run.id);
    expect((await engine.route({dryRun: true})).dryRun).toBe(true);
  });

  it('is run once a person has agreed, and asked about again when it changes', async () => {
    recordTrust(root);
    expect(trustProblem(root)).toBeNull();
    const {engine} = served();
    engine.startRun('build');
    expect((await engine.advance()).outcome).toBe('completed');
    expect(ran()).toBe(true);

    writeFixture(root, '.lilcaddie/loops/build.json', {
      name: 'build',
      phases: [{id: 'work', gates: [{type: 'command', run: exitWith(0)}]}],
    });
    expect(trustProblem(root)).toContain('has changed since a person agreed');
    const again = served().engine;
    again.startRun('build');
    expect(await codeOf(() => again.advance())).toBe('E_UNTRUSTED');
  });

  it('is not routed for real either: a route may run a command and start a loop', async () => {
    writeFixture(root, '.lilcaddie/orchestrator.json', {
      routes: [
        {id: 'go', when: {gate: {type: 'command', run: MARK}}, to: 'build'},
      ],
    });
    const {engine} = served();
    expect(await codeOf(() => engine.route())).toBe('E_UNTRUSTED');
    expect(ran()).toBe(false);
    expect((await engine.route({dryRun: true})).dryRun).toBe(true);
    expect(ran()).toBe(false);
  });

  it('counts the files that decide what is run, and no others', () => {
    const before = readDefinitions(root);
    expect(before.files).toEqual([
      '.lilcaddie/artifacts/note.json',
      '.lilcaddie/artifacts/note.md',
      '.lilcaddie/loops/build.json',
    ]);
    writeFixture(root, '.lilcaddie/state/note.txt', 'x');
    writeFixture(root, '.lilcaddie/reports/r_1.md', 'x');
    expect(readDefinitions(root).digest).toBe(before.digest);
    for (const [file, content] of [
      ['.lilcaddie/gates/extra.mjs', 'export default () => ({pass: true});\n'],
      ['.lilcaddie/skills/x/SKILL.md', '# x\n'],
      ['.lilcaddie/commands/x.md', 'Do x.\n'],
      ['.lilcaddie/config.json', {policy: {retry: 9}}],
      ['.lilcaddie/approvers.json', {approvers: []}],
      ['.lilcaddie/origins.json', {origins: []}],
      ['.lilcaddie/clubhouse.json', {level: 'results'}],
      ['.lilcaddie/orchestrator.json', {routes: [{id: 'go', to: 'build'}]}],
    ] as const) {
      const digest = readDefinitions(root).digest;
      writeFixture(root, file, content);
      expect(readDefinitions(root).digest, file).not.toBe(digest);
    }
    const digest = readDefinitions(root).digest;
    const template = path.join(root, '.lilcaddie/artifacts/note.md');
    fs.writeFileSync(template, 'Run {{run.id}}.\r\n');
    expect(readDefinitions(root).digest).toBe(digest);
  });

  it('is agreed to for one repository, in the person’s own directory', () => {
    recordTrust(root);
    expect(fs.existsSync(path.join(home, 'trusted.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'trusted.json'))).toBe(
      false
    );
    const elsewhere = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lilcaddie-other-')
    );
    try {
      fs.cpSync(
        path.join(root, '.lilcaddie'),
        path.join(elsewhere, '.lilcaddie'),
        {
          recursive: true,
        }
      );
      expect(trustProblem(elsewhere)).toContain('Nobody has yet agreed');
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
    fs.writeFileSync(path.join(home, 'trusted.json'), '{not json');
    expect(trustProblem(root)).toContain('Nobody has yet agreed');
  });

  it('asks nothing of a repository that defines nothing, or of code that made the definitions itself', async () => {
    const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-bare-'));
    try {
      fs.mkdirSync(path.join(bare, '.lilcaddie'));
      expect(trustProblem(bare)).toBeNull();
    } finally {
      fs.rmSync(bare, {recursive: true, force: true});
    }
    const opened = openProject(root, {actor: 'test'});
    sessions.push(opened);
    opened.engine.startRun('build');
    expect((await opened.engine.advance()).outcome).toBe('completed');
  });
});

describe('the record of what a person has agreed to', () => {
  it('is left as it is when it cannot be read, and nothing is agreed over it', async () => {
    const record = path.join(home, 'trusted.json');
    for (const unreadable of ['{not json', '{"repositories": []}']) {
      fs.writeFileSync(record, unreadable);

      expect(await codeOf(() => recordTrust(root)), unreadable).toBe('E_STORE');

      expect(fs.readFileSync(record, 'utf8')).toBe(unreadable);
      expect(trustProblem(root)).toContain('Nobody has yet agreed');
      expect(fs.readdirSync(home)).toEqual(['trusted.json']);
    }
  });

  it('keeps every other repository when one more is agreed to', () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-other-'));
    try {
      fs.cpSync(path.join(root, '.lilcaddie'), path.join(other, '.lilcaddie'), {
        recursive: true,
      });
      recordTrust(other);

      recordTrust(root);

      expect(trustProblem(other)).toBeNull();
      expect(trustProblem(root)).toBeNull();
      expect(fs.readdirSync(home).sort()).toEqual([
        'agreements',
        'trusted.json',
      ]);
    } finally {
      fs.rmSync(other, {recursive: true, force: true});
    }
  });

  it('is not written while another lilcaddie is changing it', async () => {
    recordTrust(root);
    const record = path.join(home, 'trusted.json');
    const before = fs.readFileSync(record, 'utf8');
    writeFixture(root, '.lilcaddie/config.json', {policy: {retry: 9}});
    fs.writeFileSync(`${record}.lock`, '');

    expect(await codeOf(() => recordTrust(root))).toBe('E_CONCURRENT');
    expect(await codeOf(() => forgetTrust(root))).toBe('E_CONCURRENT');

    expect(fs.readFileSync(record, 'utf8')).toBe(before);
    expect(fs.existsSync(`${record}.lock`)).toBe(true);
  });
});

describe('a worktree of a repository a person trusts', () => {
  const git = (cwd: string, ...args: string[]): void => {
    execFileSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.invalid',
        ...args,
      ],
      {cwd, stdio: 'ignore'}
    );
  };
  let worktree: string;

  beforeEach(() => {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'add', '.');
    git(root, 'commit', '-q', '-m', 'base');
    worktree = `${root}-piece`;
    git(root, 'worktree', 'add', '-q', '-b', 'work/piece', worktree);
  });

  afterEach(() => {
    fs.rmSync(worktree, {recursive: true, force: true});
  });

  it('is not asked about again while its definitions are the ones agreed to', () => {
    expect(trustProblem(worktree)).toContain('Nobody has yet agreed');

    recordTrust(root);

    expect(trustProblem(worktree)).toBeNull();
  });

  it('is asked about once any definition in it differs', () => {
    recordTrust(root);
    writeFixture(worktree, '.lilcaddie/loops/build.json', {
      name: 'build',
      phases: [{id: 'work', gates: [{type: 'command', run: 'echo other'}]}],
    });

    expect(trustProblem(worktree)).toContain('Nobody has yet agreed');
  });

  it('is vouched for by the trusted repository’s own git, not by its own say-so', () => {
    recordTrust(root);
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-copy-'));
    try {
      fs.cpSync(path.join(root, '.lilcaddie'), path.join(copy, '.lilcaddie'), {
        recursive: true,
      });
      git(copy, 'init', '-q', '-b', 'main');
      git(copy, 'add', '.');
      git(copy, 'commit', '-q', '-m', 'copied');

      expect(trustProblem(copy)).toContain('Nobody has yet agreed');
    } finally {
      fs.rmSync(copy, {recursive: true, force: true});
    }
  });

  it('is told in its sandbox containers that no agreement on the machine is to what it defines now, where no agreement to its repository is', () => {
    // Arrange: the main checkout agreed to; the worktree defines something else (a Clubhouse setting of its own), so
    // no agreement of the repository is to what it defines, and the host's reason is that nobody agreed to it yet.
    recordTrust(root);
    writeFixture(worktree, '.lilcaddie/clubhouse.json', {
      level: 'results',
      server: 'https://clubhouse.example',
    });
    setSandboxAgreementFolderForTests(hostAgreementFolder(worktree));
    onTestFinished(() => {
      setSandboxAgreementFolderForTests(null);
    });
    const onTheHost = trustProblem(worktree);

    // Act
    const inTheContainer = sandboxTrustProblem(worktree);

    // Assert: four files, the loop, the artifact and its template, and the Clubhouse setting.
    expect(onTheHost).toBe(
      `Nobody has yet agreed, on this machine, to run what ${worktree} defines under .lilcaddie/ (4 file(s): its loops name commands, and its gates are code).`
    );
    expect(inTheContainer).toBe(noAgreementInTheContainer(worktree, 4));
  });
});

/** The one reason a sandbox container gives where no agreement it is given is to what `root` defines now. */
const noAgreementInTheContainer = (root: string, files: number): string =>
  `No agreement on this machine is to what ${root} defines now under .lilcaddie/ (${files} file(s): its loops name commands, and its gates are code): nobody has yet agreed to run it, or it has changed since a person did.`;

describe('a checkout whose own agreement is out of date, in its sandbox containers', () => {
  const AGREED = '2026-03-01T11:00:00.000Z';

  /** The checkout with a Clubhouse setting, agreed to at AGREED, then its loop changed; its containers given the host's agreements. */
  function agreedThenChanged(): void {
    writeFixture(root, '.lilcaddie/clubhouse.json', {
      level: 'results',
      server: 'https://clubhouse.example',
    });
    vi.stubEnv(ENV.now, AGREED);
    recordTrust(root);
    writeFixture(root, '.lilcaddie/loops/build.json', {
      name: 'build',
      phases: [{id: 'work', gates: [{type: 'command', run: 'echo other'}]}],
    });
    setSandboxAgreementFolderForTests(hostAgreementFolder(root));
    onTestFinished(() => {
      setSandboxAgreementFolderForTests(null);
    });
  }

  it('is told that no agreement on the machine is to what it defines now, as nobody agreed or it changed since', () => {
    // Arrange
    agreedThenChanged();

    // Act
    const inTheContainer = sandboxTrustProblem(root);

    // Assert: four files, the loop, the artifact and its template, and the Clubhouse setting.
    expect(inTheContainer).toBe(noAgreementInTheContainer(root, 4));
  });

  it('is told on the host that what it defines changed since a person agreed, and when', () => {
    // Arrange
    agreedThenChanged();

    // Act
    const onTheHost = trustProblem(root);

    // Assert
    expect(onTheHost).toBe(
      `What ${root} defines under .lilcaddie/ has changed since a person agreed to run it (on ${AGREED}).`
    );
  });
});

describe('forgetting that a repository was agreed to', () => {
  it('takes the agreement back, so the repository is asked about again', () => {
    // Arrange
    recordTrust(root);

    // Act
    const forgotten = forgetTrust(root);

    // Assert
    expect(forgotten).toBe(true);
    expect(trustProblem(root)).toContain('Nobody has yet agreed');
  });

  it('leaves the agreement to every other repository as it was', () => {
    // Arrange
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-other-'));
    try {
      fs.cpSync(path.join(root, '.lilcaddie'), path.join(other, '.lilcaddie'), {
        recursive: true,
      });
      recordTrust(other);
      recordTrust(root);

      // Act
      forgetTrust(root);

      // Assert
      expect(trustProblem(other)).toBeNull();
    } finally {
      fs.rmSync(other, {recursive: true, force: true});
    }
  });

  it('does nothing, and writes no file, where nothing was ever agreed to', () => {
    // Arrange, Act
    const forgotten = forgetTrust(root);

    // Assert
    expect(forgotten).toBe(false);
    expect(fs.existsSync(path.join(home, 'trusted.json'))).toBe(false);
  });

  it('does nothing for a repository that was not agreed to, beside one that was', () => {
    // Arrange
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-other-'));
    try {
      recordTrust(root);
      const before = fs.readFileSync(path.join(home, 'trusted.json'), 'utf8');

      // Act
      const forgotten = forgetTrust(other);

      // Assert
      expect(forgotten).toBe(false);
      expect(fs.readFileSync(path.join(home, 'trusted.json'), 'utf8')).toBe(
        before
      );
    } finally {
      fs.rmSync(other, {recursive: true, force: true});
    }
  });
});

const agreementFileSchema = z.object({digest: z.string()});

/** The agreement files kept in the person's lilcaddie directory, with the digest each holds. */
function sandboxAgreements(): Array<{file: string; digest: string}> {
  return fs
    .readdirSync(home, {recursive: true, withFileTypes: true})
    .filter(
      entry => entry.isFile() && entry.name === SANDBOX_AGREEMENT_FILE_NAME
    )
    .map(entry => {
      const file = path.join(entry.parentPath, entry.name);
      const read = agreementFileSchema.parse(
        JSON.parse(fs.readFileSync(file, 'utf8'))
      );
      return {file, digest: read.digest};
    });
}

describe('the agreement the host gives its sandbox containers', () => {
  it('is written, for the repository agreed to, in a folder of its own in the person’s lilcaddie directory', () => {
    // Arrange
    const definitions = readDefinitions(root);

    // Act
    recordTrust(root);

    // Assert
    const kept = sandboxAgreements();
    expect(kept.map(({digest}) => digest)).toEqual([definitions.digest]);
    expect(fs.readdirSync(path.dirname(kept[0]?.file ?? home))).toEqual([
      SANDBOX_AGREEMENT_FILE_NAME,
    ]);
  });

  it('is kept apart for each repository, and taken away from the one whose agreement is withdrawn', () => {
    // Arrange
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-other-'));
    try {
      writeFixture(other, '.lilcaddie/loops/other.json', {
        name: 'other',
        phases: [{id: 'work', gates: [{type: 'evidence', kind: 'built'}]}],
      });
      recordTrust(other);
      recordTrust(root);

      // Act
      forgetTrust(root);

      // Assert
      expect(sandboxAgreements().map(({digest}) => digest)).toEqual([
        readDefinitions(other).digest,
      ]);
    } finally {
      fs.rmSync(other, {recursive: true, force: true});
    }
  });

  it('is written again with what is agreed to now when a person agrees again', () => {
    // Arrange
    recordTrust(root);
    writeFixture(root, '.lilcaddie/loops/other.json', {
      name: 'other',
      phases: [{id: 'work', gates: [{type: 'evidence', kind: 'built'}]}],
    });

    // Act
    recordTrust(root);

    // Assert
    expect(sandboxAgreements().map(({digest}) => digest)).toEqual([
      readDefinitions(root).digest,
    ]);
  });
});

describe('a Clubhouse setting that is a symbolic link', () => {
  it.runIf(fileLinksCanBeMade())(
    'is refused agreement, naming the file, and nothing is agreed to',
    () => {
      // Arrange
      const outside = fs.mkdtempSync(
        path.join(os.tmpdir(), 'lilcaddie-outside-')
      );
      try {
        fs.writeFileSync(
          path.join(outside, 'clubhouse.json'),
          '{"level": "results"}\n'
        );
        fs.symlinkSync(
          path.join(outside, 'clubhouse.json'),
          path.join(root, '.lilcaddie', 'clubhouse.json'),
          'file'
        );

        // Act
        const refused = thrownBy(() => recordTrust(root));

        // Assert
        expect(isLilCaddieError(refused)).toBe(true);
        expect(errorChain(refused)).toContain('clubhouse.json');
        expect(fs.existsSync(path.join(home, 'trusted.json'))).toBe(false);
        expect(sandboxAgreements()).toEqual([]);
      } finally {
        fs.rmSync(outside, {recursive: true, force: true});
      }
    }
  );
});

describe('a definition folder that is a link to a folder elsewhere', () => {
  it('is refused agreement, naming the folder, and nothing is agreed to', () => {
    // Arrange: the loops moved to a folder outside the repository, and a junction (a link to a folder) left in their place.
    const outside = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lilcaddie-outside-')
    );
    try {
      const loops = path.join(root, '.lilcaddie', 'loops');
      fs.cpSync(loops, outside, {recursive: true});
      fs.rmSync(loops, {recursive: true});
      fs.symlinkSync(outside, loops, 'junction');

      // Act
      const refused = thrownBy(() => recordTrust(root));

      // Assert
      expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
      expect(errorChain(refused)).toContain('.lilcaddie/loops');
      expect(fs.existsSync(path.join(home, 'trusted.json'))).toBe(false);
      expect(sandboxAgreements()).toEqual([]);
    } finally {
      // Removes the link alone; on Windows, Node takes one to a folder only when recursive.
      fs.rmSync(path.join(root, '.lilcaddie', 'loops'), {
        recursive: true,
        force: true,
      });
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});

/** Whether a folder can be made that this user may not search: not on Windows, and not as root, who may search any. */
const foldersCanBeShut = (): boolean =>
  process.platform !== 'win32' && process.getuid?.() !== 0;

describe('a Clubhouse setting that cannot be examined for a reason other than not being there', () => {
  it.runIf(foldersCanBeShut())(
    'is refused as a store failure, naming the file, with a hint, where the host gives its sandbox containers the agreement',
    () => {
      // Arrange: the folder the setting is in may not be searched, so whether the setting is there cannot be told (EACCES).
      writeFixture(root, '.lilcaddie/clubhouse.json', {
        level: 'results',
        server: 'https://clubhouse.example',
      });
      const folder = path.join(root, '.lilcaddie');
      fs.chmodSync(folder, 0o000);

      // Act
      let refused: unknown;
      try {
        refused = thrownBy(() => hostAgreementFolder(root));
      } finally {
        // Not in onTestFinished, which runs after afterEach has tried to delete the folder.
        fs.chmodSync(folder, 0o755);
      }

      // Assert
      expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
      expect(errorChain(refused)).toContain('clubhouse.json');
      expect((isLilCaddieError(refused) ? refused.hint : null) ?? '').toMatch(
        /\S/
      );
    }
  );
});

/** The most agreements to what a repository's checkouts define that its sandbox containers are given (`MAX_REPOSITORY_AGREEMENTS`). */
const REPOSITORY_AGREEMENTS = 20;

describe('the checkouts of one repository, each agreed to as it defines things, in its sandbox containers', () => {
  const git = (cwd: string, ...args: string[]): void => {
    execFileSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.invalid',
        ...args,
      ],
      {cwd, stdio: 'ignore'}
    );
  };
  let worktrees: string[];

  beforeEach(() => {
    worktrees = [];
    writeFixture(root, '.lilcaddie/clubhouse.json', {
      level: 'results',
      server: 'https://clubhouse.example',
    });
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'add', '.');
    git(root, 'commit', '-q', '-m', 'base');
  });

  afterEach(() => {
    setSandboxAgreementFolderForTests(null);
    for (const worktree of worktrees) {
      fs.rmSync(worktree, {recursive: true, force: true});
    }
  });

  /**
   * The main checkout and `count - 1` worktrees of it, each defining a gate of its own, so that no two define the
   * same; each agreed to in turn, a minute after the one before, the main checkout first.
   */
  function checkoutsAgreedInTurn(count: number): string[] {
    const checkouts = [root];
    for (let index = 1; index < count; index += 1) {
      const worktree = `${root}-piece-${index}`;
      worktrees.push(worktree);
      git(root, 'worktree', 'add', '-q', '-b', `work/piece-${index}`, worktree);
      writeFixture(worktree, '.lilcaddie/loops/build.json', {
        name: 'build',
        phases: [
          {id: 'work', gates: [{type: 'command', run: `echo ${index}`}]},
        ],
      });
      checkouts.push(worktree);
    }
    for (const [index, checkout] of checkouts.entries()) {
      vi.stubEnv(
        ENV.now,
        new Date(Date.UTC(2026, 2, 1, 11, index)).toISOString()
      );
      recordTrust(checkout);
    }
    return checkouts;
  }

  it(`may each run in a container, at ${REPOSITORY_AGREEMENTS} of them`, () => {
    // Arrange
    const checkouts = checkoutsAgreedInTurn(REPOSITORY_AGREEMENTS);
    setSandboxAgreementFolderForTests(hostAgreementFolder(root));

    // Act
    const inContainers = checkouts.map(checkout =>
      sandboxTrustProblem(checkout)
    );

    // Assert
    expect(checkouts.map(checkout => trustProblem(checkout))).toEqual(
      Array.from({length: REPOSITORY_AGREEMENTS}, () => null)
    );
    expect(inContainers).toEqual(
      Array.from({length: REPOSITORY_AGREEMENTS}, () => null)
    );
  });

  it(`may each run in a container but the one agreed to first, at ${REPOSITORY_AGREEMENTS + 1} of them, though the host agrees to all`, () => {
    // Arrange
    const checkouts = checkoutsAgreedInTurn(REPOSITORY_AGREEMENTS + 1);
    setSandboxAgreementFolderForTests(hostAgreementFolder(root));

    // Act
    const inContainers = checkouts.map(checkout =>
      sandboxTrustProblem(checkout)
    );

    // Assert
    expect(checkouts.map(checkout => trustProblem(checkout))).toEqual(
      Array.from({length: REPOSITORY_AGREEMENTS + 1}, () => null)
    );
    expect(inContainers.map(problem => problem === null)).toEqual([
      false,
      ...Array.from({length: REPOSITORY_AGREEMENTS}, () => true),
    ]);
  });
});
