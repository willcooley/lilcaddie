import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError, newId, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  writeFixture,
} from '@lilcaddie/testing';

import {
  parseArtifactTemplate,
  type ArtifactTemplate,
} from '../artifact/artifact.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents} from '../store/ledger.js';
import {artifacts, evidence} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

allowLongTests();

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-observe-tree-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

/** A repository with one commit, which leaves `*.log` out. */
function committedRepository(): void {
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  write('.gitignore', '.lilcaddie/state/\n*.log\n');
  write('src/app.ts', 'export const a = 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'start');
}

/** A command that writes each of these files at the root and exits 0, on any shell. */
function writing(files: readonly string[]): string {
  const names = files.map(file => `'${file}'`).join(',');
  return `node -e "for (const f of [${names}]) require('fs').writeFileSync(f, 'written by the command')"`;
}

/** `moved-00.txt`, `moved-01.txt`, …: names whose order is the same however they are sorted. */
function movedNames(count: number): string[] {
  return Array.from(
    {length: count},
    (_, index) => `moved-${String(index).padStart(2, '0')}.txt`
  );
}

/** An engine in a run of a loop whose one gate counts observed runs of these commands. */
function observing(commands: readonly string[]): Engine {
  const loop = parseLoop(
    {
      name: 'tested',
      phases: [
        {
          id: 'test',
          gates: [
            {type: 'evidence', kind: 'test-run', observed: true, commands},
          ],
        },
      ],
    },
    'test'
  );
  const engine = new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    actor: 'test',
  });
  engine.startRun('tested');
  return engine;
}

async function refusalOf(action: () => Promise<unknown>): Promise<unknown> {
  try {
    await action();
  } catch (error) {
    return error;
  }
  return undefined;
}

const messageOf = (error: unknown): string =>
  isLilCaddieError(error) ? error.message : '';

const hintOf = (error: unknown): string =>
  isLilCaddieError(error) ? (error.hint ?? '') : '';

const eventSeqs = (): number[] =>
  queryEvents(store.db, {limit: 500}).events.map(event => event.seq);

const evidenceEvents = (): number =>
  queryEvents(store.db, {limit: 500}).events.filter(
    event => event.kind === 'evidence.added'
  ).length;

const evidenceRows = () => store.db.select().from(evidence).all();

describe('observing a command while the tree stays the same', () => {
  it('stores one observed record bound to the tree when the tree is the same after the command as before it', async () => {
    // Arrange
    committedRepository();
    write('src/app.ts', 'export const a = 2;\n');
    const engine = observing([exitWith(0)]);

    // Act
    const seen = await engine.observe({kind: 'test-run', command: exitWith(0)});

    // Assert
    expect(seen.fingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(
      evidenceRows().map(row => ({
        source: row.source,
        kind: row.kind,
        command: row.command,
        exitCode: row.exitCode,
        fingerprint: row.fingerprint,
      }))
    ).toEqual([
      {
        source: 'observed',
        kind: 'test-run',
        command: 'exit 0',
        exitCode: 0,
        fingerprint: seen.fingerprint,
      },
    ]);
    expect(evidenceEvents()).toBe(1);
  });

  it('stores the observed record when the command writes only a file git ignores', async () => {
    // Arrange
    committedRepository();
    const command = writing(['scratch.log']);
    const engine = observing([command]);

    // Act
    const seen = await engine.observe({kind: 'test-run', command});

    // Assert
    expect(seen.exitCode).toBe(0);
    expect(fs.existsSync(path.join(root, 'scratch.log'))).toBe(true);
    expect(evidenceRows().map(row => [row.source, row.command])).toEqual([
      ['observed', command],
    ]);
    expect(evidenceEvents()).toBe(1);
  });
});

describe('observing a command while the work changes', () => {
  it('refuses, saying the work changed while the command ran, when a file git does not ignore appears during the command', async () => {
    // Arrange
    committedRepository();
    const command = writing(['notes.txt']);
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toContain('changed while');
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });

  it('refuses when a file git tracks is changed during the command', async () => {
    // Arrange
    committedRepository();
    const command = writing(['src/app.ts']);
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toContain('src/app.ts');
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });

  it('stores no observed record that an evidence gate counts when the observation is refused', async () => {
    // Arrange
    committedRepository();
    const command = writing(['notes.txt']);
    const engine = observing([command]);
    await refusalOf(() => engine.observe({kind: 'test-run', command}));

    // Act
    const [result] = await engine.checkGates();

    // Assert
    expect(result?.pass).toBe(false);
    expect(result?.message).toContain('Found 0 observed "test-run" run(s)');
    expect(evidenceRows()).toEqual([]);
  });

  it('names in the error the file that changed', async () => {
    // Arrange
    committedRepository();
    const command = writing(['notes.txt']);
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toContain('notes.txt');
    expect(messageOf(error)).not.toMatch(/\d+ more/);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });

  it('names all 10 files in the error when exactly 10 changed', async () => {
    // Arrange
    committedRepository();
    const files = movedNames(10);
    const command = writing(files);
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(files.filter(file => messageOf(error).includes(file))).toEqual([
      'moved-00.txt',
      'moved-01.txt',
      'moved-02.txt',
      'moved-03.txt',
      'moved-04.txt',
      'moved-05.txt',
      'moved-06.txt',
      'moved-07.txt',
      'moved-08.txt',
      'moved-09.txt',
    ]);
    expect(messageOf(error)).not.toMatch(/\d+ more/);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });

  it('names the first 10 files in the error, and says 1 more changed, when 11 changed', async () => {
    // Arrange
    committedRepository();
    const files = movedNames(11);
    const command = writing(files);
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(files.filter(file => messageOf(error).includes(file))).toEqual([
      'moved-00.txt',
      'moved-01.txt',
      'moved-02.txt',
      'moved-03.txt',
      'moved-04.txt',
      'moved-05.txt',
      'moved-06.txt',
      'moved-07.txt',
      'moved-08.txt',
      'moved-09.txt',
    ]);
    expect(messageOf(error)).toMatch(/\b1 more\b/);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });

  it('says in the hint to stop editing and observe the command again', async () => {
    // Arrange
    committedRepository();
    const command = writing(['notes.txt']);
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(hintOf(error)).toMatch(/stop editing/i);
    expect(hintOf(error)).toMatch(/observe .*again/i);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('observing a command no gate of the current phase names', () => {
  it('refuses as it does today, storing nothing', async () => {
    // Arrange
    committedRepository();
    const engine = observing([exitWith(0)]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command: writing(['notes.txt'])})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.existsSync(path.join(root, 'notes.txt'))).toBe(false);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('observing a command while the work changes, continued', () => {
  it('refuses when a file already changed before the command is changed again by it', async () => {
    // Arrange
    committedRepository();
    write('notes.txt', 'written before the command');
    const command = writing(['notes.txt']);
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toContain('notes.txt');
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });

  it('refuses, recording nothing, when the tree could be read before the command and cannot be read after it', async () => {
    // Arrange
    committedRepository();
    const command = `node -e "require('fs').renameSync('.git', '.git-away')"`;
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    fs.renameSync(path.join(root, '.git-away'), path.join(root, '.git'));
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('observing a command while only what git holds of the work changes', () => {
  /** Stages the file, whose content in the tree stays as it was. */
  const STAGE = 'git add src/app.ts';

  it('refuses, recording nothing, when the command stages a file it does not change', async () => {
    // Arrange
    committedRepository();
    write('src/app.ts', 'export const a = 2;\n');
    const engine = observing([STAGE]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command: STAGE})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });

  it('names in the refusal the file that was staged', async () => {
    // Arrange
    committedRepository();
    write('src/app.ts', 'export const a = 2;\n');
    const engine = observing([STAGE]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command: STAGE})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toContain('src/app.ts');
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('observing a command that puts back a file lilcaddie wrote', () => {
  /** Puts the report back as lilcaddie rendered and committed it. */
  const RESTORE = 'git checkout -- notes.md';

  it('records the observation: a file lilcaddie wrote is not the work changing', async () => {
    // Arrange
    committedRepository();
    const loop = parseLoop(
      {
        name: 'tested',
        phases: [
          {
            id: 'test',
            artifacts: ['notes'],
            gates: [
              {
                type: 'evidence',
                kind: 'test-run',
                observed: true,
                commands: [RESTORE],
              },
            ],
          },
        ],
      },
      'test'
    );
    const template = parseArtifactTemplate(
      {name: 'notes', output: 'notes.md', body: 'Notes on {{loop.name}}.\n'},
      'test'
    );
    const engine = new Engine({
      store,
      root,
      loops: new Map<string, Loop>([[loop.name, loop]]),
      artifacts: new Map<string, ArtifactTemplate>([[template.name, template]]),
      actor: 'test',
    });
    engine.startRun('tested');
    engine.renderArtifact('notes');
    git('add', 'notes.md');
    git('commit', '-q', '-m', 'notes');
    write('notes.md', 'Edited by hand.\n');

    // Act
    const seen = await engine.observe({kind: 'test-run', command: RESTORE});
    const judged = await engine.checkGates();

    // Assert
    expect(seen.exitCode).toBe(0);
    expect(fs.readFileSync(path.join(root, 'notes.md'), 'utf8')).toBe(
      'Notes on tested.\n'
    );
    expect(evidenceRows().map(row => [row.source, row.command])).toEqual([
      ['observed', RESTORE],
    ]);
    expect(evidenceEvents()).toBe(1);
    const counted = judged.find(result => result.type === 'evidence');
    expect(counted?.pass).toBe(true);
    expect(counted?.message).toBe(
      '1 observed "test-run" run(s) exited 0 on the working tree as it is now.'
    );
  });
});

/** The hint of a refusal of an observation whose command did not run on one unchanging tree. */
const OBSERVE_AGAIN =
  "Stop editing, wait for any other session writing here, then observe the command again. If the command itself writes files git does not ignore, ignore them, or ask the person who owns the loop file to name them in the gate's `writes`.";

/** The hint of a refusal of an observation after whose command git cannot be asked about the work. */
const GIT_UNREAD =
  'Check that git answers in this repository (`git status`), then observe the command again. If the command itself moves or removes the repository, it cannot be observed.';

/** An engine in a run whose phase renders `notes.md` and counts observed runs of these commands, with the notes rendered and committed. */
function observingWithNotes(commands: readonly string[]): Engine {
  const loop = parseLoop(
    {
      name: 'tested',
      phases: [
        {
          id: 'test',
          artifacts: ['notes'],
          gates: [
            {type: 'evidence', kind: 'test-run', observed: true, commands},
          ],
        },
      ],
    },
    'test'
  );
  const template = parseArtifactTemplate(
    {name: 'notes', output: 'notes.md', body: 'Notes on {{loop.name}}.\n'},
    'test'
  );
  const engine = new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    artifacts: new Map<string, ArtifactTemplate>([[template.name, template]]),
    actor: 'test',
  });
  engine.startRun('tested');
  engine.renderArtifact('notes');
  git('add', 'notes.md');
  git('commit', '-q', '-m', 'notes');
  return engine;
}

describe('observing a command that changes a file lilcaddie wrote', () => {
  it('refuses, naming the file, when the command edits a file lilcaddie wrote so that it no longer is as lilcaddie wrote it, recording nothing', async () => {
    // Arrange
    committedRepository();
    const command = writing(['notes.md']);
    const engine = observingWithNotes([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(fs.readFileSync(path.join(root, 'notes.md'), 'utf8')).toBe(
      'written by the command'
    );
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toBe(
      `notes.md changed while the command ran, so nothing was recorded: its result would stand for files it did not run on.\n→ ${OBSERVE_AGAIN}`
    );
    expect(hintOf(error)).toBe(OBSERVE_AGAIN);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('observing a command after which the work cannot be read', () => {
  it('refuses with the message and the hint that say the work could be read before the command and not after it', async () => {
    // Arrange
    committedRepository();
    const command = `node -e "require('fs').renameSync('.git', '.git-away')"`;
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    fs.renameSync(path.join(root, '.git-away'), path.join(root, '.git'));
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toBe(
      `The work could be read before the command ran and cannot be read after it, so nothing was recorded: its result could stand for files it did not run on.\n→ ${GIT_UNREAD}`
    );
    expect(hintOf(error)).toBe(GIT_UNREAD);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

/** How many files lilcaddie is recorded as having written, the most `observe` reads. */
const WRITTEN_READ = 500;

/** Characters in each name: 500 of them are more than Windows or macOS lets one command line carry. */
const LONG_NAME_CHARS = 5000;

/**
 * Characters in the first name: more than Linux lets one argument carry (128 KiB), whatever the stack limit. Linux
 * sizes a whole command line by the stack, up to 6 MB, so a runner with a large stack takes 500 names of 5000.
 */
const ONE_ARGUMENT_TOO_LONG = 140_000;

describe('observing a command when the fingerprint of the work cannot be taken', () => {
  it('refuses, recording nothing, when git cannot be asked for the fingerprint because the files lilcaddie wrote are too many to name to it', async () => {
    // Arrange
    committedRepository();
    const engine = observing([exitWith(0)]);
    const runId = engine.runs()[0]?.id;
    if (runId === undefined) throw new Error('expected a run');
    const lastSeq = eventSeqs().at(-1) ?? 0;
    store.write(tx => {
      for (let index = 0; index < WRITTEN_READ; index++) {
        tx.insert(artifacts)
          .values({
            runId,
            name: 'notes',
            path: `notes-${index}-${'x'.repeat(index === 0 ? ONE_ARGUMENT_TOO_LONG : LONG_NAME_CHARS)}.md`,
            sha256: 'f'.repeat(64),
            templateSha256: 'f'.repeat(64),
            dataSha256: 'f'.repeat(64),
            eventSeq: lastSeq,
            createdAt: '2026-01-10T12:00:00.000Z',
          })
          .run();
      }
    });
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command: exitWith(0)})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

/** The message of a refusal of an observation whose fingerprint could not be taken before the command, which is then not run. */
const FINGERPRINT_UNTAKEN =
  'The fingerprint of the work could not be taken from git before the command ran, so the command was not run and nothing was recorded: without it a result cannot be tied to the files it ran on.';

/** Its hint: the two causes, and what a person can do about each. */
const FINGERPRINT_UNTAKEN_HINT =
  'Either git was given more files than its command line holds (lilcaddie names to it each file it wrote for this run), or git could not answer. Check that git answers in this repository (`git status`), then observe the command again. If git answers and the refusal stays, this run has written too many files for a command to be observed: a person can abort it with `lilcaddie abort` and start a new one.';

describe('observing a command when the fingerprint of the work cannot be taken, in words (R-101)', () => {
  it('refuses with the message, and the hint that names its cause and what a person can do, recording nothing', async () => {
    // Arrange
    committedRepository();
    const engine = observing([exitWith(0)]);
    const runId = engine.runs()[0]?.id;
    if (runId === undefined) throw new Error('expected a run');
    const lastSeq = eventSeqs().at(-1) ?? 0;
    store.write(tx => {
      for (let index = 0; index < WRITTEN_READ; index++) {
        tx.insert(artifacts)
          .values({
            runId,
            name: 'notes',
            path: `notes-${index}-${'x'.repeat(index === 0 ? ONE_ARGUMENT_TOO_LONG : LONG_NAME_CHARS)}.md`,
            sha256: 'f'.repeat(64),
            templateSha256: 'f'.repeat(64),
            dataSha256: 'f'.repeat(64),
            eventSeq: lastSeq,
            createdAt: '2026-01-10T12:00:00.000Z',
          })
          .run();
      }
    });
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command: exitWith(0)})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toBe(
      `${FINGERPRINT_UNTAKEN}\n→ ${FINGERPRINT_UNTAKEN_HINT}`
    );
    expect(hintOf(error)).toBe(FINGERPRINT_UNTAKEN_HINT);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

/** Records `count` files with names too long for git's command line together (the first too long on its own), as written by lilcaddie for `runId`; none of them exists. */
function recordWritten(runId: RunId | null, count: number): void {
  const lastSeq = eventSeqs().at(-1) ?? 0;
  store.write(tx => {
    for (let index = 0; index < count; index++) {
      tx.insert(artifacts)
        .values({
          runId,
          name: 'notes',
          path: `notes-${index}-${'x'.repeat(index === 0 ? ONE_ARGUMENT_TOO_LONG : LONG_NAME_CHARS)}.md`,
          sha256: 'f'.repeat(64),
          templateSha256: 'f'.repeat(64),
          dataSha256: 'f'.repeat(64),
          eventSeq: lastSeq,
          createdAt: '2026-01-10T12:00:00.000Z',
        })
        .run();
    }
  });
}

describe('observing a command when the fingerprint of the work cannot be taken before it runs', () => {
  it('does not run the command, and refuses with the message that says the fingerprint could not be taken before it, recording nothing', async () => {
    // Arrange
    committedRepository();
    const command = writing(['ran.log']);
    const engine = observing([command]);
    const runId = engine.runs()[0]?.id;
    if (runId === undefined) throw new Error('expected a run');
    recordWritten(runId, WRITTEN_READ);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(fs.existsSync(path.join(root, 'ran.log'))).toBe(false);
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error).split('\n')[0]).toBe(FINGERPRINT_UNTAKEN);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

/** The message of a refusal of an observation whose fingerprint could be taken before the command and not after it. */
const FINGERPRINT_UNTAKEN_AFTER =
  'The fingerprint of the work could not be taken from git after the command ran, so nothing was recorded: without it the result cannot be tied to the files it ran on.';

/** Its hint: git did answer before the command, with the same files named, so only git failing can be why. */
const FINGERPRINT_UNTAKEN_AFTER_HINT =
  'Check that git answers in this repository (`git status`), then observe the command again.';

describe('observing a command when the fingerprint of the work can be taken before it runs and not after', () => {
  it('refuses with the message and a hint that names only git failing, recording nothing', async () => {
    // Arrange
    committedRepository();
    // The committed text of src/app.ts is a blob git holds; once it is gone, git can still list what changed but cannot show the change itself.
    const blob = execFileSync('git', ['rev-parse', 'HEAD:src/app.ts'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    const object = `.git/objects/${blob.slice(0, 2)}/${blob.slice(2)}`;
    write('src/app.ts', 'export const a = 2;\n');
    const command = `node -e "const fs = require('fs'); fs.chmodSync('${object}', 0o666); fs.rmSync('${object}')"`;
    const engine = observing([command]);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command})
    );

    // Assert
    expect(fs.existsSync(path.join(root, object))).toBe(false);
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toBe(
      `${FINGERPRINT_UNTAKEN_AFTER}\n→ ${FINGERPRINT_UNTAKEN_AFTER_HINT}`
    );
    expect(hintOf(error)).toBe(FINGERPRINT_UNTAKEN_AFTER_HINT);
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('observing a command in a repository where another run wrote files', () => {
  it('records the observation, bound to the tree, though the files another run wrote are more than git could be given', async () => {
    // Arrange
    committedRepository();
    const engine = observing([exitWith(0)]);
    recordWritten(newId('run'), WRITTEN_READ);

    // Act
    const seen = await engine.observe({kind: 'test-run', command: exitWith(0)});

    // Assert
    expect(seen.exitCode).toBe(0);
    expect(seen.fingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(
      evidenceRows().map(row => [row.source, row.command, row.fingerprint])
    ).toEqual([['observed', 'exit 0', seen.fingerprint]]);
    expect(evidenceEvents()).toBe(1);
  });
});

/** A command that writes a picture under `shots/` with new bytes each time, and exits 0, on any shell. */
const SHOOT =
  "node -e \"require('fs').mkdirSync('shots',{recursive:true});require('fs').writeFileSync('shots/page.png', String(Date.now()) + Math.random())\"";

/** An engine in a run whose one gate counts fresh observed runs of `command`, which writes `writes`. */
function observingWrites(command: string, writes: readonly string[]): Engine {
  const loop = parseLoop(
    {
      name: 'tested',
      phases: [
        {
          id: 'test',
          gates: [
            {
              type: 'evidence',
              kind: 'test-run',
              observed: true,
              fresh: true,
              commands: [command],
              writes,
            },
          ],
        },
      ],
    },
    'test'
  );
  const engine = new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    actor: 'test',
  });
  engine.startRun('tested');
  return engine;
}

describe('observing a command whose gate names the files it writes', () => {
  it('records the observation when the command writes new bytes into a file its gate names, each time it runs', async () => {
    // Arrange
    committedRepository();
    const engine = observingWrites(SHOOT, ['shots/*.png']);
    await engine.observe({kind: 'test-run', command: SHOOT});

    // Act
    const again = await engine.observe({kind: 'test-run', command: SHOOT});

    // Assert
    expect(again.exitCode).toBe(0);
    expect(evidenceRows().map(row => [row.source, row.command])).toEqual([
      ['observed', SHOOT],
      ['observed', SHOOT],
    ]);
  });

  it('refuses, naming the file, when the command also writes a file its gate does not name', async () => {
    // Arrange
    committedRepository();
    const engine = observingWrites(SHOOT, ['shots/*.jpg']);
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() =>
      engine.observe({kind: 'test-run', command: SHOOT})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(messageOf(error)).toContain('shots/page.png changed while');
    expect(evidenceRows()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });

  it('holds the observation to the files the command wrote: changing one afterwards makes it stale', async () => {
    // Arrange
    committedRepository();
    const engine = observingWrites(SHOOT, ['shots/*.png']);
    await engine.observe({kind: 'test-run', command: SHOOT});
    const freshly = (await engine.checkGates()).map(result => result.pass);
    write('shots/page.png', 'edited after the command');

    // Act
    const after = (await engine.checkGates()).map(result => result.pass);

    // Assert
    expect(freshly).toEqual([true]);
    expect(after).toEqual([false]);
  });
});
