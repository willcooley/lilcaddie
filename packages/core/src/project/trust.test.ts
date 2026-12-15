import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, type ErrorCode} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from './project.js';
import {
  forgetTrust,
  readDefinitions,
  recordTrust,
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
      expect(fs.readdirSync(home)).toEqual(['trusted.json']);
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
