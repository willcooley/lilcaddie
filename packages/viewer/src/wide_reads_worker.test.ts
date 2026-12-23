import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type * as workerThreads from 'node:worker_threads';

import type * as core from '@lilcaddie/core';
import type {GitWorktree} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {addApplication} from './applications.js';

/** Stands in for the way between the thread and the viewer, so that the thread's own script runs here. */
const port = vi.hoisted(() => {
  const listeners: Array<(given: unknown) => void> = [];
  const answers: unknown[] = [];
  return {
    listeners,
    answers,
    on: (_type: string, listener: (given: unknown) => void): void => {
      listeners.push(listener);
    },
    postMessage: (answer: unknown): void => {
      answers.push(answer);
    },
  };
});
vi.mock('node:worker_threads', async importOriginal => ({
  ...(await importOriginal<typeof workerThreads>()),
  parentPort: port,
}));

/** Stands in for git: what it lists of a folder, and each time it was asked. */
const git = vi.hoisted(() => ({
  asked: new Array<{readonly folder: string; readonly timeoutMs: unknown}>(),
  list: (_folder: string): readonly GitWorktree[] | null => null,
}));
vi.mock('@lilcaddie/core', async importOriginal => ({
  ...(await importOriginal<typeof core>()),
  listGitWorktrees: (folder: string, timeoutMs?: number) => {
    git.asked.push({folder, timeoutMs});
    return git.list(folder);
  },
}));

await import('./wide_reads_worker.js');

allowLongTests();

const listedSchema = z.object({
  ok: z.literal(true),
  view: z.object({
    recorded: z.array(z.string()),
    unrecorded: z.array(z.string()),
  }),
});
const mainsSchema = z.object({
  ok: z.literal(true),
  view: z.object({mains: z.array(z.unknown())}),
});
const unansweredSchema = z.object({
  ok: z.literal(true),
  view: z.object({unanswered: z.array(z.string())}),
});

let base: string;
let shop: string;
let side: string;

beforeEach(() => {
  clearLilCaddieEnv();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-worker-'));
  vi.stubEnv(ENV.applications, path.join(base, 'home', 'applications.json'));
  shop = path.join(base, 'shop');
  side = path.join(base, 'shop.side');
  port.answers.length = 0;
  git.asked.length = 0;
  git.list = () => null;
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
});

/** Makes a folder a checkout with a record, as far as finding that record goes; gives the folder. */
function recordedAt(folder: string): string {
  writeFixture(folder, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
  writeFixture(folder, '.lilcaddie/state/lilcaddie.db', '');
  return folder;
}

/** What git says of one repository: its main checkout first, then those beside it. */
function treesOf(
  main: string,
  ...beside: readonly string[]
): readonly GitWorktree[] {
  return [main, ...beside].map((folder, index) => ({
    path: folder,
    head: null,
    branch: null,
    main: index === 0,
    locked: false,
    prunable: false,
  }));
}

/** Has the thread answer one ask, as it does for the viewer. */
function answerTo(ask: unknown): unknown {
  for (const listener of port.listeners) listener({id: 1, ask});
  return port.answers.at(-1);
}

const listFrom = (root: string): unknown => answerTo({view: 'checkouts', root});

describe('the checkouts listed to be watched', () => {
  it('are asked of git with 5 seconds for each application', () => {
    // Arrange
    recordedAt(shop);
    const blog = recordedAt(path.join(base, 'blog'));
    addApplication(blog);
    git.list = folder => treesOf(folder);

    // Act
    listFrom(shop);

    // Assert
    expect(git.asked).toEqual([
      {folder: shop, timeoutMs: 5_000},
      {folder: blog, timeoutMs: 5_000},
    ]);
  });

  it('are none that git would take off its list, though its folder has a record', () => {
    // Arrange
    recordedAt(shop);
    recordedAt(side);
    git.list = () =>
      treesOf(shop, side).map(tree => ({
        ...tree,
        prunable: tree.path === side,
      }));

    // Act
    const listed = listFrom(shop);

    // Assert
    expect(listedSchema.parse(listed).view).toEqual({
      recorded: [shop],
      unrecorded: [],
    });
  });

  it.each([
    ['the main one', (): readonly [string, string] => [shop, side]],
    ['another', (): readonly [string, string] => [side, shop]],
  ])(
    'are listed once where two of one repository are applications, the viewer started in %s',
    (_which, folders) => {
      // Arrange
      recordedAt(shop);
      recordedAt(side);
      const [started, other] = folders();
      addApplication(other);
      git.list = () => treesOf(shop, side);

      // Act
      const listed = listFrom(started);

      // Assert
      expect(git.asked.map(({folder}) => folder)).toEqual([started]);
      expect(listedSchema.parse(listed).view).toEqual({
        recorded: [shop, side],
        unrecorded: [],
      });
    }
  );

  it('have a folder outside git once, though the viewer was started in it and it is on the list', () => {
    // Arrange
    recordedAt(shop);
    addApplication(shop);

    // Act
    const listed = listFrom(shop);

    // Assert
    expect(listedSchema.parse(listed).view).toEqual({
      recorded: [shop],
      unrecorded: [],
    });
  });

  it.each([
    [51, 51],
    [1_000, 1_000],
    [1_001, 1_000],
  ])('are, of %i with a record, the first %i', (count, watched) => {
    // Arrange
    recordedAt(shop);
    const beside = Array.from({length: count - 1}, (_, index) =>
      recordedAt(path.join(base, `shop.${index}`))
    );
    git.list = () => treesOf(shop, ...beside);

    // Act
    const listed = listFrom(shop);

    // Assert
    expect(listedSchema.parse(listed).view.recorded).toEqual(
      [shop, ...beside].slice(0, watched)
    );
  });

  it.each([
    [51, 51],
    [1_000, 1_000],
    [1_001, 1_000],
  ])('are, of %i without a record, the first %i', (count, listedOf) => {
    // Arrange
    recordedAt(shop);
    const bare = Array.from({length: count}, (_, index) =>
      path.join(base, `shop.${index}`)
    );
    git.list = () => treesOf(shop, ...bare);

    // Act
    const listed = listFrom(shop);

    // Assert
    expect(listedSchema.parse(listed).view).toEqual({
      recorded: [shop],
      unrecorded: bare.slice(0, listedOf),
    });
  });

  it('are none of an application whose folder is gone, for which git is not asked', () => {
    // Arrange
    recordedAt(shop);
    const blog = recordedAt(path.join(base, 'blog'));
    addApplication(blog);
    fs.rmSync(blog, {recursive: true});
    git.list = folder => (folder === shop ? treesOf(shop) : null);

    // Act
    const listed = listFrom(shop);

    // Assert
    expect(git.asked.map(({folder}) => folder)).toEqual([shop]);
    expect(listedSchema.parse(listed).view).toEqual({
      recorded: [shop],
      unrecorded: [],
    });
  });

  it('leave room among the 50 for another application, where several applications are of one repository', () => {
    // Arrange: 30 checkouts of one repository, counted twice, would be 60.
    recordedAt(shop);
    const beside = Array.from({length: 29}, (_, index) =>
      recordedAt(path.join(base, `shop.${index}`))
    );
    const blog = recordedAt(path.join(base, 'blog'));
    addApplication(beside[0] ?? '');
    addApplication(blog);
    git.list = folder =>
      folder === blog ? treesOf(blog) : treesOf(shop, ...beside);

    // Act
    const listed = listFrom(shop);

    // Assert
    expect(listedSchema.parse(listed).view.recorded).toEqual([
      shop,
      ...beside,
      blog,
    ]);
  });
});

describe('the stamp of the worktrees of a repository', () => {
  const BEFORE = new Date('2026-01-10T12:00:00.000Z');
  const SINCE = new Date('2026-01-10T12:00:07.000Z');

  /** Git lists the two checkouts, and one is added while it does: its own folder of them changes. */
  function addedWhileListing(): void {
    const folder = path.join(shop, '.git', 'worktrees');
    fs.mkdirSync(path.join(folder, 'side'), {recursive: true});
    fs.utimesSync(folder, BEFORE, BEFORE);
    git.list = () => {
      fs.utimesSync(folder, SINCE, SINCE);
      return treesOf(shop, side);
    };
  }

  it('is the one from before git was asked, so that one added meanwhile is noticed', () => {
    // Arrange
    recordedAt(shop);
    recordedAt(side);
    addedWhileListing();

    // Act
    const listed = listFrom(shop);

    // Assert: 2026-01-10T12:00:00.000Z in milliseconds.
    expect(mainsSchema.parse(listed).view.mains).toEqual([
      {folder: shop, stamp: 1_768_046_400_000},
    ]);
  });

  it('is of the main checkout where the viewer was started in another', () => {
    // Arrange
    recordedAt(shop);
    recordedAt(side);
    addedWhileListing();
    const own = path.join(shop, '.git', 'worktrees', 'side');
    writeFixture(side, '.git', `gitdir: ${own.replaceAll('\\', '/')}\n`);

    // Act
    const listed = listFrom(side);

    // Assert
    expect(mainsSchema.parse(listed).view.mains).toEqual([
      {folder: shop, stamp: 1_768_046_400_000},
    ]);
  });

  it('is 0 where git keeps no folder of them, as for a repository with one checkout', () => {
    // Arrange
    recordedAt(shop);
    git.list = () => treesOf(shop);

    // Act
    const listed = listFrom(shop);

    // Assert
    expect(mainsSchema.parse(listed).view.mains).toEqual([
      {folder: shop, stamp: 0},
    ]);
  });
});

describe('a repository whose git gave no answer in time', () => {
  it('is named, and one that answered or is outside git is not', () => {
    // Arrange: a repository in git has a `.git`; `notes` has none, so git never lists it.
    recordedAt(shop);
    fs.mkdirSync(path.join(shop, '.git'));
    const blog = recordedAt(path.join(base, 'blog'));
    fs.mkdirSync(path.join(blog, '.git'));
    const notes = recordedAt(path.join(base, 'notes'));
    addApplication(blog);
    addApplication(notes);
    git.list = folder => (folder === blog ? treesOf(blog) : null);

    // Act
    const listed = listFrom(shop);

    // Assert
    expect(unansweredSchema.parse(listed).view.unanswered).toEqual([shop]);
    expect(listedSchema.parse(listed).view.recorded).toEqual(
      expect.arrayContaining([blog, notes])
    );
  });
});

describe('a refusal of the thread', () => {
  it('gives the words and the hint apart, so that the hint is shown once', () => {
    // Arrange
    recordedAt(shop);
    git.list = () => treesOf(shop);

    // Act
    const refused = answerTo({
      view: 'checkout',
      root: shop,
      checkout: 'aaaaaaaaaaaa',
    });

    // Assert
    expect(refused).toEqual({
      id: 1,
      ok: false,
      code: 'E_NOT_FOUND',
      message:
        'That checkout is not one of this repository’s, or has no lilcaddie record.',
      hint: 'Open the Work page and choose a checkout listed there.',
    });
  });
});

describe('the most checkouts that are watched', () => {
  it.each([
    ['the dashboard package’s own document', '../README.md'],
    ['the guide', '../../../docs/GUIDE.md'],
  ])('is named in %s', (_name, file) => {
    // Arrange
    const text = fs.readFileSync(new URL(file, import.meta.url), 'utf8');

    // Act
    const said = text
      .split(/\.\s|\n\s*\n|\|/)
      .map(sentence => sentence.replaceAll(/\s+/g, ' '))
      .filter(
        sentence =>
          /\b50\b/.test(sentence) &&
          /\bcheckouts\b/.test(sentence) &&
          /\bwatch/.test(sentence)
      );

    // Assert
    expect(said).not.toEqual([]);
  });
});
