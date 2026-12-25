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
  writeToFile,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from './project.js';
import {
  agreementProblem,
  commandRefusal,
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

/** Why the runner would refuse a loop's command, taken from the definitions as they are now. */
const loopRefusal = (): string | null =>
  commandRefusal('loop', root, readDefinitions(root).digest)?.problem ?? null;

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

describe('an agreement to run the commands of a repository', () => {
  const NOT_AGREED =
    'Nobody has yet agreed, on this machine, to run the commands of';
  let bare: string;

  beforeEach(() => {
    bare = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-bare-'));
    fs.mkdirSync(path.join(bare, '.lilcaddie'));
    writeFixture(bare, 'package.json', {
      name: 'shop',
      scripts: {lint: writeToFile('RAN', 'ran')},
    });
    writeFixture(
      bare,
      'AGENTS.md',
      '### D1 — Parse\n\n_Enforced by: **lint**._\n'
    );
    writeFixture(bare, 'src/orders.ts', 'export const orders = 1;\n');
  });

  afterEach(() => {
    for (const session of sessions.splice(0)) session.close();
    fs.rmSync(bare, {recursive: true, force: true});
  });

  const bareRan = (): boolean => fs.existsSync(path.join(bare, 'RAN'));

  function servedBare(): OpenProject {
    const opened = openProject(bare, {actor: 'mcp:test', requireTrust: true});
    sessions.push(opened);
    return opened;
  }

  it('is missing where nothing is defined and nobody agreed, though the definitions raise no question', () => {
    // Arrange
    const definitions = trustProblem(bare);

    // Act
    const problem = agreementProblem(bare);

    // Assert
    expect(definitions).toBeNull();
    expect(problem?.startsWith(`${NOT_AGREED} ${bare}`)).toBe(true);
  });

  it('holds where nothing is defined once a person has agreed', () => {
    // Arrange
    recordTrust(bare);

    // Act
    const problem = agreementProblem(bare);

    // Assert
    expect(problem).toBeNull();
  });

  it('is missing again once it is taken back', () => {
    // Arrange
    recordTrust(bare);
    forgetTrust(bare);

    // Act
    const problem = agreementProblem(bare);

    // Assert
    expect(problem).toContain(NOT_AGREED);
  });

  it('to one repository is none to another that also defines nothing', () => {
    // Arrange
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-other-'));
    try {
      fs.mkdirSync(path.join(other, '.lilcaddie'));
      recordTrust(other);

      // Act
      const problem = agreementProblem(bare);

      // Assert
      expect(problem).toContain(NOT_AGREED);
    } finally {
      fs.rmSync(other, {recursive: true, force: true});
    }
  });

  it('is missing where the record of what was agreed to cannot be read', () => {
    // Arrange
    recordTrust(bare);
    fs.writeFileSync(path.join(home, 'trusted.json'), '{not json');

    // Act
    const problem = agreementProblem(bare);

    // Assert
    expect(problem).toContain(NOT_AGREED);
  });

  it('is asked for anew once the repository defines something', () => {
    // Arrange
    recordTrust(bare);
    writeFixture(bare, '.lilcaddie/loops/build.json', {
      name: 'build',
      phases: [{id: 'work', gates: [{type: 'command', run: MARK}]}],
    });

    // Act
    const problem = agreementProblem(bare);

    // Assert
    expect(problem).toContain('has changed since a person agreed');
  });

  it('is asked about in the same words as the definitions, where there are any', () => {
    // Arrange
    const definitions = trustProblem(root);

    // Act
    const problem = agreementProblem(root);

    // Assert
    expect(definitions).toContain('Nobody has yet agreed');
    expect(problem).toBe(definitions);
  });

  it('to the definitions is enough where there are any', () => {
    // Arrange
    recordTrust(root);

    // Act
    const problem = agreementProblem(root);

    // Assert
    expect(problem).toBeNull();
  });

  describe('in a worktree of a repository that defines nothing', () => {
    let worktree: string;

    beforeEach(() => {
      const git = (...args: string[]): void => {
        execFileSync(
          'git',
          [
            '-c',
            'user.name=test',
            '-c',
            'user.email=test@example.invalid',
            ...args,
          ],
          {cwd: bare, stdio: 'ignore'}
        );
      };
      git('init', '-q', '-b', 'main');
      git('add', '.');
      git('commit', '-q', '-m', 'base');
      worktree = `${bare}-piece`;
      git('worktree', 'add', '-q', '-b', 'work/piece', worktree);
    });

    afterEach(() => {
      fs.rmSync(worktree, {recursive: true, force: true});
    });

    it('is missing while nobody agreed to the repository', () => {
      // Arrange
      const checkout = worktree;

      // Act
      const problem = agreementProblem(checkout);

      // Assert
      expect(problem).toContain(NOT_AGREED);
    });

    it('holds once a person agreed to the repository', () => {
      // Arrange
      recordTrust(bare);

      // Act
      const problem = agreementProblem(worktree);

      // Assert
      expect(problem).toBeNull();
    });
  });

  it('is what the rule check waits for, with nothing run or recorded before it', async () => {
    // Arrange
    const {engine} = servedBare();
    const before = engine.ledgerHead();

    // Act
    const code = await codeOf(() => engine.checkRules());

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(bareRan()).toBe(false);
    expect(engine.ledgerHead()).toBe(before);
    expect(engine.architectureOf().state).toBe('unindexed');
  });

  it('lets the rule check run, once given', async () => {
    // Arrange
    recordTrust(bare);
    const {engine} = servedBare();

    // Act
    const check = await engine.checkRules();

    // Assert
    expect(bareRan()).toBe(true);
    expect(check.met).toEqual(['D1']);
  });

  it('is not asked of the gates and routes of a repository that defines nothing', async () => {
    // Arrange
    const {engine} = servedBare();

    // Act
    const route = await engine.route();

    // Assert
    expect(route.action).toBe('none');
    expect(await codeOf(() => engine.advance())).toBe('E_NOT_FOUND');
    expect(await codeOf(() => engine.checkGates())).toBe('E_NOT_FOUND');
  });

  it('is asked of the rule check where the definitions were not agreed to', async () => {
    // Arrange
    writeFixture(root, 'package.json', {name: 'shop', scripts: {lint: MARK}});
    writeFixture(
      root,
      'AGENTS.md',
      '### D1 — Parse\n\n_Enforced by: **lint**._\n'
    );
    const {engine} = served();
    const before = engine.ledgerHead();

    // Act
    const code = await codeOf(() => engine.checkRules());

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(ran()).toBe(false);
    expect(engine.ledgerHead()).toBe(before);
  });
});

const AN_EARLIER_DAY = '2026-12-01T10:00:00.000Z';
const keyOf = (folder: string): string =>
  process.platform === 'win32'
    ? path.resolve(folder).toLowerCase()
    : path.resolve(folder);
const recordFile = (): string => path.join(home, 'trusted.json');

/** The record as lilcaddie wrote it before it also kept an agreement to the project's own commands. */
function recordAnOlderAgreement(folder: string): void {
  fs.writeFileSync(
    recordFile(),
    JSON.stringify({
      repositories: {
        [keyOf(folder)]: {
          digest: readDefinitions(folder).digest,
          at: AN_EARLIER_DAY,
        },
      },
    })
  );
}

/** The record as an older lilcaddie reads it: with any other key in it, it agrees to nothing. */
const olderRecordSchema = z.strictObject({
  repositories: z.record(
    z.string(),
    z.strictObject({digest: z.string(), at: z.string()})
  ),
});

const repositoriesKept = () =>
  olderRecordSchema.parse(JSON.parse(fs.readFileSync(recordFile(), 'utf8')))
    .repositories;

const commandsNotAgreed = (folder: string): string =>
  `Nobody has yet agreed, on this machine, to run the commands of ${folder}.`;

const withoutDefinitions = (): void => {
  fs.rmSync(path.join(root, '.lilcaddie'), {recursive: true, force: true});
};

describe('an agreement made before the rule check existed', () => {
  it('still lets the loops and gates run', () => {
    // Arrange
    recordAnOlderAgreement(root);

    // Act
    const problem = trustProblem(root);

    // Assert
    expect(problem).toBeNull();
  });

  it('is none to run the project’s own commands', () => {
    // Arrange
    recordAnOlderAgreement(root);

    // Act
    const problem = agreementProblem(root);

    // Assert
    expect(problem).toBe(commandsNotAgreed(root));
  });

  it('is none to run them where nothing is defined either', () => {
    // Arrange
    withoutDefinitions();
    recordAnOlderAgreement(root);

    // Act
    const problem = agreementProblem(root);

    // Assert
    expect(problem).toBe(commandsNotAgreed(root));
  });

  it('is told of a changed loop before it is told of the commands', () => {
    // Arrange
    recordAnOlderAgreement(root);
    writeFixture(root, '.lilcaddie/config.json', {policy: {retry: 9}});

    // Act
    const problem = agreementProblem(root);

    // Assert
    expect(problem).toBe(
      `What ${root} defines under .lilcaddie/ has changed since a person agreed to run it (on ${AN_EARLIER_DAY}).`
    );
  });

  it('covers the project’s own commands once a person agrees again', () => {
    // Arrange
    recordAnOlderAgreement(root);

    // Act
    recordTrust(root);

    // Assert
    expect(agreementProblem(root)).toBeNull();
    expect(trustProblem(root)).toBeNull();
  });

  it('refuses the rule check, with nothing run or recorded, while a gate still runs', async () => {
    // Arrange
    writeFixture(root, 'package.json', {
      name: 'shop',
      scripts: {lint: writeToFile('LINTED', 'yes')},
    });
    writeFixture(
      root,
      'AGENTS.md',
      '### D1 — Parse\n\n_Enforced by: **lint**._\n'
    );
    recordAnOlderAgreement(root);
    const {engine} = served();
    engine.startRun('build');
    const before = engine.ledgerHead();

    // Act
    const code = await codeOf(() => engine.checkRules());

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(fs.existsSync(path.join(root, 'LINTED'))).toBe(false);
    expect(engine.ledgerHead()).toBe(before);
    expect((await engine.advance()).outcome).toBe('completed');
    expect(ran()).toBe(true);
  });
});

describe('the record of an agreement to the project’s own commands', () => {
  it('is kept beside the one to the definitions, in the form an older lilcaddie reads', () => {
    // Arrange
    vi.stubEnv(ENV.now, AN_EARLIER_DAY);

    // Act
    const {digest} = recordTrust(root);

    // Assert
    expect(repositoriesKept()).toEqual({
      [keyOf(root)]: {digest, at: AN_EARLIER_DAY},
      [`commands:${keyOf(root)}`]: {
        digest: 'lint and typecheck',
        at: AN_EARLIER_DAY,
      },
    });
  });

  it('is taken back with the one to the definitions, and every other repository keeps both of its own', () => {
    // Arrange
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-other-'));
    try {
      recordTrust(other);
      recordTrust(root);

      // Act
      forgetTrust(root);

      // Assert
      expect(Object.keys(repositoriesKept()).sort()).toEqual(
        [keyOf(other), `commands:${keyOf(other)}`].sort()
      );
      expect(agreementProblem(root)).toContain('Nobody has yet agreed');
      expect(agreementProblem(other)).toBeNull();
    } finally {
      fs.rmSync(other, {recursive: true, force: true});
    }
  });

  it('goes on holding once the loops are deleted, for it does not rest on them', () => {
    // Arrange
    recordTrust(root);
    withoutDefinitions();

    // Act
    const problem = agreementProblem(root);

    // Assert
    expect(problem).toBeNull();
  });

  it('does not hold while a loop has changed since', () => {
    // Arrange
    vi.stubEnv(ENV.now, AN_EARLIER_DAY);
    recordTrust(root);
    writeFixture(root, '.lilcaddie/config.json', {policy: {retry: 9}});

    // Act
    const problem = agreementProblem(root);

    // Assert
    expect(problem).toBe(
      `What ${root} defines under .lilcaddie/ has changed since a person agreed to run it (on ${AN_EARLIER_DAY}).`
    );
  });
});

describe('a worktree of a repository whose agreement is older than the rule check', () => {
  let worktree: string;

  beforeEach(() => {
    const git = (...args: string[]): void => {
      execFileSync(
        'git',
        [
          '-c',
          'user.name=test',
          '-c',
          'user.email=test@example.invalid',
          ...args,
        ],
        {cwd: root, stdio: 'ignore'}
      );
    };
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    worktree = `${root}-piece`;
    git('worktree', 'add', '-q', '-b', 'work/piece', worktree);
    recordAnOlderAgreement(root);
  });

  afterEach(() => {
    fs.rmSync(worktree, {recursive: true, force: true});
  });

  it('is vouched for its loops, and not for its own commands', () => {
    // Arrange
    const definitions = trustProblem(worktree);

    // Act
    const problem = agreementProblem(worktree);

    // Assert
    expect(definitions).toBeNull();
    expect(problem).toBe(commandsNotAgreed(worktree));
  });

  it('is vouched for both once a person agrees to the repository again', () => {
    // Arrange
    recordTrust(root);

    // Act
    const problem = agreementProblem(worktree);

    // Assert
    expect(problem).toBeNull();
  });

  it('is vouched for its own commands however many other repositories were agreed to before', () => {
    // Arrange
    const others = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-others-'));
    try {
      forgetTrust(root);
      for (let at = 1; at <= 20; at++) {
        const other = path.join(others, `other-${at}`);
        writeFixture(other, '.lilcaddie/config.json', {policy: {retry: at}});
        recordTrust(other);
      }
      recordTrust(root);

      // Act
      const problem = agreementProblem(worktree);

      // Assert
      expect(problem).toBeNull();
    } finally {
      fs.rmSync(others, {recursive: true, force: true});
    }
  });
});

describe('what a command that a loop names waits for', () => {
  const noLoop = (): string =>
    `${root} defines no loop, so none of its loops names a command to run.`;

  it('is a loop: where nothing is defined there is none that names it', () => {
    // Arrange
    withoutDefinitions();

    // Act
    const problem = loopRefusal();

    // Assert
    expect(problem).toBe(noLoop());
  });

  it('is still a loop where a person agreed and the loops were deleted since', () => {
    // Arrange
    recordTrust(root);
    withoutDefinitions();

    // Act
    const problem = loopRefusal();

    // Assert
    expect(problem).toBe(noLoop());
  });

  it('is an agreement, where a loop is defined', () => {
    // Arrange
    const asked = trustProblem(root);

    // Act
    const problem = loopRefusal();

    // Assert
    expect(problem).toContain('Nobody has yet agreed');
    expect(problem).toBe(asked);
  });

  it('is an agreement to the loops as they are now', () => {
    // Arrange
    recordTrust(root);
    writeFixture(root, '.lilcaddie/config.json', {policy: {retry: 9}});

    // Act
    const problem = loopRefusal();

    // Assert
    expect(problem).toContain('has changed since a person agreed');
  });

  it('is there once a person agreed, before the rule check existed too', () => {
    // Arrange
    recordAnOlderAgreement(root);

    // Act
    const problem = loopRefusal();

    // Assert
    expect(problem).toBeNull();
  });
});

describe('an agreement to what a person was shown', () => {
  it('is not recorded where the definitions changed since, and neither is the one to the commands', async () => {
    // Arrange
    const shown = readDefinitions(root).digest;
    writeFixture(root, '.lilcaddie/config.json', {policy: {retry: 9}});

    // Act
    const code = await codeOf(() => recordTrust(root, shown));

    // Assert
    expect(code).toBe('E_DRIFT');
    expect(fs.existsSync(recordFile())).toBe(false);
  });

  it('leaves an earlier agreement as it was where the definitions changed since', async () => {
    // Arrange
    recordTrust(root);
    const before = fs.readFileSync(recordFile(), 'utf8');
    const shown = readDefinitions(root).digest;
    writeFixture(root, '.lilcaddie/config.json', {policy: {retry: 9}});

    // Act
    const code = await codeOf(() => recordTrust(root, shown));

    // Assert
    expect(code).toBe('E_DRIFT');
    expect(fs.readFileSync(recordFile(), 'utf8')).toBe(before);
  });

  it('is recorded, with the one to the commands, where they are as they were shown', () => {
    // Arrange
    vi.stubEnv(ENV.now, AN_EARLIER_DAY);
    const shown = readDefinitions(root).digest;

    // Act
    recordTrust(root, shown);

    // Assert
    expect(repositoriesKept()).toEqual({
      [keyOf(root)]: {digest: shown, at: AN_EARLIER_DAY},
      [`commands:${keyOf(root)}`]: {
        digest: 'lint and typecheck',
        at: AN_EARLIER_DAY,
      },
    });
  });
});

describe('a checkout that git ties to a repository a person agreed to', () => {
  let worktree: string;
  let claiming: string;

  beforeEach(() => {
    const git = (...args: string[]): void => {
      execFileSync(
        'git',
        [
          '-c',
          'user.name=test',
          '-c',
          'user.email=test@example.invalid',
          ...args,
        ],
        {cwd: root, stdio: 'ignore'}
      );
    };
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    worktree = `${root}-piece`;
    git('worktree', 'add', '-q', '-b', 'work/piece', worktree);
    claiming = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-claiming-'));
    fs.cpSync(
      path.join(root, '.lilcaddie'),
      path.join(claiming, '.lilcaddie'),
      {recursive: true}
    );
  });

  afterEach(() => {
    fs.rmSync(worktree, {recursive: true, force: true});
    fs.rmSync(claiming, {recursive: true, force: true});
  });

  it('is vouched for its loops though 21 other repositories with the same definitions were agreed to before', () => {
    // Arrange
    const others = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-others-'));
    try {
      for (let at = 1; at <= 21; at++) {
        const other = path.join(others, `other-${at}`);
        fs.cpSync(
          path.join(root, '.lilcaddie'),
          path.join(other, '.lilcaddie'),
          {recursive: true}
        );
        recordTrust(other);
      }
      recordTrust(root);

      // Act
      const problem = trustProblem(worktree);

      // Assert
      expect(problem).toBeNull();
    } finally {
      fs.rmSync(others, {recursive: true, force: true});
    }
  });

  it('is vouched for its loops where the person agreed to the repository by a link to it', () => {
    // Arrange
    const links = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-links-'));
    try {
      const link = path.join(links, 'app');
      fs.symlinkSync(root, link, 'junction');
      recordTrust(link);

      // Act
      const problem = trustProblem(worktree);

      // Assert
      expect(problem).toBeNull();
    } finally {
      fs.rmSync(links, {recursive: true, force: true});
    }
  });

  it('is vouched for its loops though another checkout, agreed to before the repository, is gone', () => {
    // Arrange
    const gone = `${root}-gone`;
    try {
      execFileSync('git', ['worktree', 'add', '-q', '--detach', gone], {
        cwd: root,
        stdio: 'ignore',
      });
      recordTrust(gone);
      recordTrust(root);
      fs.rmSync(gone, {recursive: true});

      // Act
      const problem = trustProblem(worktree);

      // Assert
      expect(problem).toBeNull();
    } finally {
      fs.rmSync(gone, {recursive: true, force: true});
    }
  });

  const POINTERS: ReadonlyArray<[string, () => string]> = [
    ['the repository', () => `gitdir: ${path.join(root, '.git')}`],
    [
      'the record of its real worktree',
      () => fs.readFileSync(path.join(worktree, '.git'), 'utf8'),
    ],
  ];

  it.each(POINTERS)(
    'is not vouched for its loops where it only points at %s',
    (_what, pointer) => {
      // Arrange
      recordTrust(root);
      fs.writeFileSync(path.join(claiming, '.git'), pointer());

      // Act
      const problem = trustProblem(claiming);

      // Assert
      expect(problem).toBe(
        `Nobody has yet agreed, on this machine, to run what ${claiming} defines under .lilcaddie/ (3 file(s): its loops name commands, and its gates are code).`
      );
    }
  );

  it.each(POINTERS)(
    'is not vouched for its own commands where it only points at %s',
    (_what, pointer) => {
      // Arrange
      recordTrust(root);
      fs.rmSync(path.join(claiming, '.lilcaddie'), {recursive: true});
      fs.writeFileSync(path.join(claiming, '.git'), pointer());

      // Act
      const problem = agreementProblem(claiming);

      // Assert
      expect(problem).toBe(commandsNotAgreed(claiming));
    }
  );
});

describe('a definition', () => {
  const GATE = 'export default () => ({pass: true, message: "Yes."});\n';
  const CHANGED = 'export default () => ({pass: true, message: "Other."});\n';

  it.each([
    ['loops', '.lilcaddie/loops/build.json'],
    ['gates', '.lilcaddie/gates/check.mjs'],
  ])(
    'in %s/ is asked about again once it changes, though a .git is beside it',
    (folder, file) => {
      // Arrange
      writeFixture(root, '.lilcaddie/gates/check.mjs', GATE);
      writeFixture(root, `.lilcaddie/${folder}/.git/HEAD`, 'ref: x');
      recordTrust(root);
      writeFixture(root, file, CHANGED);

      // Act
      const problem = trustProblem(root);

      // Assert
      expect(problem).toContain('has changed since a person agreed');
    }
  );

  it('in a folder that a link took the place of is run no more, whatever the link leads to', () => {
    // Arrange: the same gate, first in the repository, then behind a link to a folder elsewhere.
    const target = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-linked-'));
    try {
      writeFixture(root, '.lilcaddie/gates/check.mjs', GATE);
      recordTrust(root);
      writeFixture(target, 'check.mjs', GATE);
      const gates = path.join(root, '.lilcaddie/gates');
      fs.rmSync(gates, {recursive: true});
      fs.symlinkSync(target, gates, 'junction');

      // Act
      const problem = trustProblem(root);

      // Assert
      expect(problem).toContain(
        `.lilcaddie/gates in ${root} is a symbolic link: what a link leads to can change with nobody agreeing to it`
      );
    } finally {
      fs.rmSync(target, {recursive: true, force: true});
    }
  });

  it('named in other letters counts wherever it is opened by its own name', () => {
    // Arrange
    writeFixture(root, '.lilcaddie/Orchestrator.json', {routes: []});
    const opened = fs.existsSync(
      path.join(root, '.lilcaddie/orchestrator.json')
    );

    // Act
    const {files} = readDefinitions(root);

    // Assert
    expect(files).toEqual([
      '.lilcaddie/artifacts/note.json',
      '.lilcaddie/artifacts/note.md',
      '.lilcaddie/loops/build.json',
      ...(opened ? ['.lilcaddie/orchestrator.json'] : []),
    ]);
  });

  it('that is no loop lets no command of a loop run, though a person agreed to it', () => {
    // Arrange
    withoutDefinitions();
    writeFixture(root, '.lilcaddie/config.json', {policy: {retry: 9}});
    recordTrust(root);

    // Act
    const problem = loopRefusal();

    // Assert
    expect(problem).toContain(`${root} defines no loop`);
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

describe('a file of settings that is a link', () => {
  it
    .runIf(fileLinksCanBeMade())
    .each([
      'config.json',
      'orchestrator.json',
      'approvers.json',
      'origins.json',
      'clubhouse.json',
    ])('is named, and what it leads to is not read: %s', name => {
    // Arrange
    const outside = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lilcaddie-outside-')
    );
    try {
      writeFixture(outside, name, '{"held": "outside"}\n');
      const place = path.join(root, '.lilcaddie', name);
      fs.rmSync(place, {force: true});
      fs.symlinkSync(path.join(outside, name), place, 'file');

      // Act
      const read = readDefinitions(root);

      // Assert
      const file = `.lilcaddie/${name}`;
      expect(read.links).toEqual([file]);
      expect(read.files).toContain(file);
      expect(read.text(file)).toBeNull();
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});

describe('a linked folder of definitions that is named in other letters', () => {
  it.runIf(process.platform === 'win32')('is named once', () => {
    // Arrange
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-else-'));
    try {
      fs.mkdirSync(path.join(root, '.lilcaddie'), {recursive: true});
      fs.symlinkSync(
        elsewhere,
        path.join(root, '.lilcaddie/Skills'),
        'junction'
      );

      // Act
      const {links} = readDefinitions(root);

      // Assert
      expect(links).toEqual(['.lilcaddie/skills']);
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });
});

describe('a folder of definitions that is a link', () => {
  let outside: string;

  /** Puts a link in the place of a folder, to one elsewhere that holds a file and a further link. */
  function linkFolder(folder: string): void {
    writeFixture(outside, 'far/one.txt', 'one');
    writeFixture(outside, 'other/two.txt', 'two');
    fs.symlinkSync(
      path.join(outside, 'other'),
      path.join(outside, 'far/inner'),
      'junction'
    );
    const place = path.join(root, '.lilcaddie', folder);
    fs.rmSync(place, {recursive: true, force: true});
    fs.mkdirSync(path.dirname(place), {recursive: true});
    fs.symlinkSync(path.join(outside, 'far'), place, 'junction');
  }

  beforeEach(() => {
    outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-outside-'));
  });

  afterEach(() => {
    fs.rmSync(outside, {recursive: true, force: true});
  });

  it.each(['loops', 'gates', 'artifacts', 'skills', 'commands', 'gate-tests'])(
    'is named alone, and nothing it leads to is read: %s',
    folder => {
      // Arrange
      linkFolder(folder);

      // Act
      const read = readDefinitions(root);

      // Assert
      const place = `.lilcaddie/${folder}`;
      expect(read.links).toEqual([place]);
      expect(read.files.filter(file => file.startsWith(place))).toEqual([
        place,
      ]);
      expect(read.text(`${place}/one.txt`)).toBeNull();
    }
  );

  it('is agreed to by nobody where it is all that a repository defines', () => {
    // Arrange
    withoutDefinitions();
    linkFolder('skills');

    // Act
    const problem = trustProblem(root);

    // Assert
    expect(problem).toContain(
      '.lilcaddie/skills is a link, so nobody can have agreed to run what'
    );
  });
});
