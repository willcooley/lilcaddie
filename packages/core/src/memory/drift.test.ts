import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {eq} from 'drizzle-orm';

import type {MemoryId} from '@lilcaddie/shared';
import {allowLongTests, writeFixture} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {isGitQuestion} from '../orchestrator/worktree.js';
import {ledgerHead} from '../engine/history.js';
import {codeSymbols, indexedFiles, memories} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {
  MAX_DRIFTED_NOTES,
  MAX_GONE_SHOWN,
  namedIn,
  noteDrift,
  type DriftReport,
} from './drift.js';

allowLongTests();

const REPO = 'repo';

describe('namedIn, a long run of punctuation', () => {
  it('is read in time that does not grow with the square of its length', () => {
    const long = `${'!'.repeat(100_000)}x`;
    const began = performance.now();
    namedIn(REPO, long);
    expect(performance.now() - began).toBeLessThan(2_000);
  });
});

describe('namedIn, a path in the text', () => {
  it('takes a path with forward slashes', () => {
    // Arrange
    const text = 'The guard lives in packages/core/src/guard/guard.ts today.';

    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.paths).toEqual(['packages/core/src/guard/guard.ts']);
  });

  it('takes a path between backticks, and one at the end of a sentence without its full stop', () => {
    // Arrange
    const text = 'See `docs/GUIDE.md` and then apps/cli/src/cli.ts.';

    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.paths).toEqual(['docs/GUIDE.md', 'apps/cli/src/cli.ts']);
  });

  it('takes a path without the line number written after it', () => {
    // Arrange
    const text =
      'It throws at packages/core/src/store/store.ts:42, every time.';

    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.paths).toEqual(['packages/core/src/store/store.ts']);
  });

  it('takes a folder, and a path that begins with a dot', () => {
    // Arrange
    const text =
      'Gates are copied into .lilcaddie/gates/ from packages/harness.';

    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.paths).toEqual(['.lilcaddie/gates', 'packages/harness']);
  });

  it('names a path once however often the text holds it', () => {
    // Arrange
    const text = 'src/a.ts imports src/b.ts, and src/a.ts is imported by none.';

    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.paths).toEqual(['src/a.ts', 'src/b.ts']);
  });

  it.each([
    ['a wildcard', 'Tests are src/**/*.test.ts and nothing else.'],
    ['a wildcard in one part', 'Every packages/*/package.json has it.'],
    ['two dots', 'It reads ../other/secret.txt by mistake.'],
    ['two dots inside', 'It reads src/../../other/secret.txt by mistake.'],
    ['a leading slash', 'The socket is /var/run/docker.sock on Linux.'],
    ['a home folder', 'Settings are in ~/.claude/settings.json for a user.'],
    ['a drive letter', 'It was at C:/Users/ada/project/src/a.ts once.'],
    ['a web address', 'Read https://example.com/docs/guide.md first.'],
    ['a web address without a scheme', 'Read www.example.com/docs/a.ts.'],
  ])('leaves out a path with %s', (_what, text) => {
    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.paths).toEqual([]);
    expect(named.files).toEqual([]);
  });
});

describe('namedIn, the file a note is tied to', () => {
  it('takes the file of a path scope', () => {
    // Act
    const named = namedIn('path:packages/harness/src/hooks.ts', 'A fact.');

    // Assert
    expect(named.tied).toBe('packages/harness/src/hooks.ts');
  });

  it('takes a file at the root, which has no folder', () => {
    // Act
    const named = namedIn('path:mise.toml', 'A fact.');

    // Assert
    expect(named.tied).toBe('mise.toml');
  });

  it.each([
    ['a scope of many files', 'path:packages/core/src/**'],
    ['a scope with a question mark', 'path:src/a?.ts'],
    ['a scope that leaves the repository', 'path:../other/a.ts'],
    ['the whole repository', 'repo'],
    ['a loop', 'loop:feature'],
  ])('takes no file from %s', (_what, scope) => {
    // Act
    const named = namedIn(scope, 'A fact.');

    // Assert
    expect(named.tied).toBeNull();
  });
});

describe('namedIn, a file name without a folder', () => {
  it('takes a name that ends in an extension the code map reads', () => {
    // Arrange
    const text = 'engine.ts guards it; see also `lib.cjs` and Main.java.';

    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.files).toEqual(['engine.ts', 'lib.cjs', 'Main.java']);
  });

  it('takes no name with an extension the code map does not read', () => {
    // Arrange
    const text = 'Edit package.json, MEMORY.md and `config.yaml` by hand.';

    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.files).toEqual([]);
    expect(named.symbols).toEqual([]);
  });

  it.each(['Node.js', 'node.js', 'Next.js', 'Vue.js', 'D3.js', 'Three.js'])(
    'does not take the product %s for a file',
    product => {
      // Act
      const named = namedIn(REPO, `It needs ${product} 22 or newer.`);

      // Assert
      expect(named.files).toEqual([]);
    }
  );

  it('does not name the last part of a path a second time', () => {
    // Act
    const named = namedIn(REPO, 'Look at packages/core/src/index.ts first.');

    // Assert
    expect(named.files).toEqual([]);
  });
});

describe('namedIn, a symbol', () => {
  it('takes a single name between backticks that looks like a name from code', () => {
    // Arrange
    const text =
      'Use `writeMemory`, `ProjectRecord`, `as_of` and `refresh()` here.';

    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.symbols).toEqual([
      {name: 'writeMemory', owner: null},
      {name: 'ProjectRecord', owner: null},
      {name: 'as_of', owner: null},
      {name: 'refresh', owner: null},
    ]);
  });

  it.each([
    ['a plain word', '`replaces`'],
    ['a word with one capital, at its start', '`Engine`'],
    ['a name in capitals', '`E_NOT_FOUND`'],
    ['a name of two characters', '`aB`'],
    ['a name with a space', '`pnpm verify`'],
    ['a name with a hyphen', '`check-ignore`'],
    ['a name with a slash', '`and/orElse`'],
    ['a call with something in it', '`writeMemory(tx)`'],
    ['a name outside backticks', 'writeMemory'],
    ['a name in double quotes', '"writeMemory"'],
  ])('takes no symbol from %s', (_what, written) => {
    // Act
    const named = namedIn(REPO, `It is ${written} that matters.`);

    // Assert
    expect(named.symbols).toEqual([]);
  });

  it('takes the last part of a dotted name, with the first as its owner', () => {
    // Arrange
    const text = 'Call `Engine.advance` or `record.noteDrift()` for that.';

    // Act
    const named = namedIn(REPO, text);

    // Assert
    expect(named.symbols).toEqual([
      {name: 'advance', owner: 'Engine'},
      {name: 'noteDrift', owner: 'record'},
    ]);
  });

  it('takes a file name between backticks as a file, never as a dotted name', () => {
    // Act
    const named = namedIn(REPO, 'Flows come from `lib.cjs` only.');

    // Assert
    expect(named.symbols).toEqual([]);
    expect(named.files).toEqual(['lib.cjs']);
  });

  it('takes no symbol from a dotted name of three parts or a part of two characters', () => {
    // Act
    const named = namedIn(REPO, 'Not `a.b.c`, `fs.rm` or `engine.ts`.');

    // Assert
    expect(named.symbols).toEqual([]);
  });

  it('names a symbol once however often the text holds it', () => {
    // Act
    const named = namedIn(REPO, '`denyTool` here, `denyTool` there.');

    // Assert
    expect(named.symbols).toEqual([{name: 'denyTool', owner: null}]);
  });
});

describe('namedIn, text made to be slow or to deceive', () => {
  it('finishes at once on 2,000 characters of slashes, dots and backticks', () => {
    // Arrange
    const text = `${'a/'.repeat(400)}${'`a.'.repeat(300)}${'/.'.repeat(150)}`;
    const started = performance.now();

    // Act
    namedIn(REPO, text.slice(0, 2_000));

    // Assert
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('takes nothing from a note that names nothing', () => {
    // Act
    const named = namedIn(REPO, 'Prefer small changes; ask before a release.');

    // Assert
    expect(named).toEqual({tied: null, paths: [], files: [], symbols: []});
  });
});

let root: string;
let store: Store;
let engine: Engine;

function begin(): void {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-drift-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  engine = new Engine({store, root, loops: new Map()});
}

function end(): void {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
}

function git(...args: string[]): void {
  execFileSync('git', args, {cwd: root, stdio: 'ignore'});
}

function note(content: string, more: {scope?: string; key?: string} = {}) {
  return engine.writeMemory({content, ...more}).id as MemoryId;
}

/** What each reported note names that is gone, by the note's text. */
function gone(report: DriftReport): Record<string, string[]> {
  return Object.fromEntries(
    report.drifted.map(drifted => [
      drifted.content,
      drifted.gone.map(thing => `${thing.what} ${thing.name}`),
    ])
  );
}

describe('noteDrift, with a code map', () => {
  beforeEach(async () => {
    begin();
    writeFixture(
      root,
      'src/store.ts',
      'export function openThing() {}\nexport class Keeper {\n  hold() {}\n}\n'
    );
    writeFixture(root, 'src/deep/util.ts', 'export const as_of = 1;\n');
    writeFixture(root, 'docs/GUIDE.md', '# Guide\n');
    await engine.refreshCodeMap();
  });

  afterEach(end);

  it('reports nothing when every file exists and every symbol is defined', () => {
    // Arrange
    note('`openThing` in src/store.ts opens it; see docs/GUIDE.md.');
    note('util.ts holds `as_of`, and `Keeper.hold` keeps it.');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(report).toEqual({
      checked: 2,
      drifted: [],
      driftedTotal: 0,
      map: 'current',
      mapBehind: 0,
    });
  });

  it('reports a path with a folder that is not on disk', () => {
    // Arrange
    const id = note('The old store was src/legacy/store.ts.', {key: 'old'});

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(report.drifted).toEqual([
      {
        id,
        key: 'old',
        content: 'The old store was src/legacy/store.ts.',
        gone: [{what: 'path', name: 'src/legacy/store.ts'}],
        goneTotal: 1,
      },
    ]);
    expect(report.driftedTotal).toBe(1);
  });

  it('reports a path whose folder exists at the root, and not one whose first part does not', () => {
    // Arrange
    note('See docs/OLD.md, flows/shared/gates/lib/sarif.mjs and and/or.');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(gone(report)).toEqual({
      'See docs/OLD.md, flows/shared/gates/lib/sarif.mjs and and/or.': [
        'path docs/OLD.md',
      ],
    });
  });

  it('reports the file a note is tied to when it is gone, whatever its first part', () => {
    // Arrange
    note('A fact about a file.', {scope: 'path:gone/away.ts'});
    note('A fact about a file that is there.', {scope: 'path:src/store.ts'});

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(gone(report)).toEqual({
      'A fact about a file.': ['path gone/away.ts'],
    });
  });

  it('reports a file name without a folder that no mapped file has', () => {
    // Arrange
    note('engine.ts guards it, and util.ts helps.');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(gone(report)).toEqual({
      'engine.ts guards it, and util.ts helps.': ['file engine.ts'],
    });
  });

  it('reports a symbol the code map does not define, by its exact name', () => {
    // Arrange
    note('`closeThing` ends it, `openthing` is not its name, `openThing` is.');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(gone(report)).toEqual({
      '`closeThing` ends it, `openthing` is not its name, `openThing` is.': [
        'symbol closeThing',
      ],
    });
  });

  it('reports the last part of a dotted name only when the map defines the first', () => {
    // Arrange
    note(
      '`Keeper.release` is gone; `console.log` and `process.env` are not ours.'
    );

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(gone(report)).toEqual({
      '`Keeper.release` is gone; `console.log` and `process.env` are not ours.':
        ['symbol Keeper.release'],
    });
  });

  it('reports a note once, with everything it names that is gone', () => {
    // Arrange
    note('src/gone.ts held `lostThing`; older.ts held it before.');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(report.driftedTotal).toBe(1);
    expect(gone(report)).toEqual({
      'src/gone.ts held `lostThing`; older.ts held it before.': [
        'path src/gone.ts',
        'file older.ts',
        'symbol lostThing',
      ],
    });
  });

  it('names the first 5 of 7 things gone and says there are 7', () => {
    // Arrange
    note(
      'Gone: src/g1.ts src/g2.ts src/g3.ts src/g4.ts src/g5.ts src/g6.ts src/g7.ts'
    );

    // Act
    const [drifted] = noteDrift(store.db, root).drifted;

    // Assert
    expect(MAX_GONE_SHOWN).toBe(5);
    expect(drifted?.gone.map(thing => thing.name)).toEqual([
      'src/g1.ts',
      'src/g2.ts',
      'src/g3.ts',
      'src/g4.ts',
      'src/g5.ts',
    ]);
    expect(drifted?.goneTotal).toBe(7);
  });

  it('names all of exactly 5 things gone', () => {
    // Arrange
    note('Gone: src/g1.ts src/g2.ts src/g3.ts src/g4.ts src/g5.ts');

    // Act
    const [drifted] = noteDrift(store.db, root).drifted;

    // Assert
    expect(drifted?.gone).toHaveLength(5);
    expect(drifted?.goneTotal).toBe(5);
  });

  it('gives the first 20 of 21 drifted notes, oldest first, and says there are 21', () => {
    // Arrange
    for (let index = 1; index <= 21; index++)
      note(`Note ${index}: src/n${index}.ts`);
    note('A note that is fine: src/store.ts');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(MAX_DRIFTED_NOTES).toBe(20);
    expect(report.checked).toBe(22);
    expect(report.driftedTotal).toBe(21);
    expect(report.drifted).toHaveLength(20);
    expect(report.drifted[0]?.content).toBe('Note 1: src/n1.ts');
    expect(report.drifted[19]?.content).toBe('Note 20: src/n20.ts');
  });

  it('gives all of exactly 20 drifted notes', () => {
    // Arrange
    for (let index = 1; index <= 20; index++)
      note(`Note ${index}: src/n${index}.ts`);

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(report.drifted).toHaveLength(20);
    expect(report.driftedTotal).toBe(20);
  });

  it('does not check a note that was retired or replaced', () => {
    // Arrange
    const retired = note('Retired: src/r.ts');
    const replaced = note('Replaced: src/s.ts');
    const kept = note('Kept: src/k.ts');
    store.db
      .update(memories)
      .set({retiredAt: '2026-01-02T03:04:05.000Z', retiredReason: 'Wrong.'})
      .where(eq(memories.id, retired))
      .run();
    store.db
      .update(memories)
      .set({supersededBy: kept})
      .where(eq(memories.id, replaced))
      .run();

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(report.checked).toBe(1);
    expect(gone(report)).toEqual({'Kept: src/k.ts': ['path src/k.ts']});
  });

  it('says there were no notes to check', () => {
    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(report).toEqual({
      checked: 0,
      drifted: [],
      driftedTotal: 0,
      map: 'current',
      mapBehind: 0,
    });
  });

  it('writes no event, no row and no file', () => {
    // Arrange
    note('Gone: src/legacy.ts and `lostThing`.');
    const head = ledgerHead(store.db);
    const rows = store.db.select().from(memories).all();
    const mapped = store.db.select().from(indexedFiles).all();
    const files = fs.readdirSync(root, {recursive: true}).sort();

    // Act
    noteDrift(store.db, root);

    // Assert
    expect(ledgerHead(store.db)).toBe(head);
    expect(store.db.select().from(memories).all()).toEqual(rows);
    expect(store.db.select().from(indexedFiles).all()).toEqual(mapped);
    expect(fs.readdirSync(root, {recursive: true}).sort()).toEqual(files);
  });

  it('says the map is behind when a mapped file changed on disk, and by how many', () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'src/store.ts'), 'export {};\n');
    fs.rmSync(path.join(root, 'src/deep/util.ts'));

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(report.map).toBe('behind');
    expect(report.mapBehind).toBe(2);
  });

  it('does not stat a path outside the repository that a scope names', () => {
    // Arrange
    const outside = path.join(root, '..', `outside-${path.basename(root)}.ts`);
    fs.writeFileSync(outside, 'x\n');
    try {
      note('A fact.', {scope: `path:../outside-${path.basename(root)}.ts`});

      // Act
      const report = noteDrift(store.db, root);

      // Assert
      expect(report.drifted).toEqual([]);
    } finally {
      fs.rmSync(outside, {force: true});
    }
  });
});

describe('noteDrift, ignored paths', () => {
  beforeEach(begin);
  afterEach(end);

  it('does not report a missing path the repository’s ignore rules leave out', async () => {
    // Arrange
    git('init', '-q');
    writeFixture(root, '.gitignore', 'dist/\n*.log\n');
    writeFixture(root, 'apps/cli/src/cli.ts', 'export function run() {}\n');
    await engine.refreshCodeMap();
    note('Run apps/cli/dist/lilcaddie.js; logs go to apps/cli/run.log.');
    note('The source was apps/cli/src/old.ts.');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(gone(report)).toEqual({
      'The source was apps/cli/src/old.ts.': ['path apps/cli/src/old.ts'],
    });
  });

  it('reports every missing path where there is no git repository', async () => {
    // Arrange
    writeFixture(root, '.gitignore', 'dist/\n');
    writeFixture(root, 'apps/cli/src/cli.ts', 'export function run() {}\n');
    await engine.refreshCodeMap();
    note('Run apps/cli/dist/lilcaddie.js.');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(gone(report)).toEqual({
      'Run apps/cli/dist/lilcaddie.js.': ['path apps/cli/dist/lilcaddie.js'],
    });
  });

  it('asks git about a path that begins with a hyphen as a path, not an option', async () => {
    // Arrange
    git('init', '-q');
    writeFixture(root, 'src/a.ts', 'export function run() {}\n');
    await engine.refreshCodeMap();
    note('A fact.', {scope: 'path:--no-index'});
    note('Another: src/-v.ts');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(gone(report)).toEqual({
      'A fact.': ['path --no-index'],
      'Another: src/-v.ts': ['path src/-v.ts'],
    });
  });
});

describe('the questions git may be asked', () => {
  it('include which paths are ignored', () => {
    expect(isGitQuestion(['check-ignore', '-z', '--', 'a/b'])).toBe(true);
  });

  it.each([
    [['status']],
    [['config', '--get', 'user.name']],
    [['clean', '-fdx']],
    [['check-attr', '-a', '--', 'a']],
    [['ls-files', '--exec-path=/tmp']],
  ])('still refuse %j', args => {
    expect(isGitQuestion(args)).toBe(false);
  });
});

describe('noteDrift, without a code map', () => {
  beforeEach(begin);
  afterEach(end);

  it('checks paths with a folder only, and says there is no map', () => {
    // Arrange
    writeFixture(root, 'src/store.ts', 'export function openThing() {}\n');
    note('src/gone.ts held `lostThing`; older.ts held it before.');
    note('src/store.ts holds `openThing`, and engine.ts too.');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(report.map).toBe('none');
    expect(report.checked).toBe(2);
    expect(gone(report)).toEqual({
      'src/gone.ts held `lostThing`; older.ts held it before.': [
        'path src/gone.ts',
      ],
    });
  });
});

describe('noteDrift, at size', () => {
  beforeEach(begin);
  afterEach(end);

  it('checks 1,000 notes of 2,000 characters against 10,000 symbols within 2 seconds', async () => {
    // Arrange
    git('init', '-q');
    writeFixture(root, 'src/big.ts', 'export function seed() {}\n');
    await engine.refreshCodeMap();
    const SYMBOLS = 10_000;
    for (let start = 0; start < SYMBOLS; start += 500) {
      store.db
        .insert(codeSymbols)
        .values(
          Array.from({length: 500}, (_, index) => ({
            file: 'src/big.ts',
            name: `madeUp_${start + index}`,
            kind: 'function' as const,
            container: null,
            startLine: 1,
            endLine: 1,
          }))
        )
        .run();
    }
    const filler = 'This sentence fills a note to its largest size. ';
    const NOTES = 1_000;
    for (let start = 0; start < NOTES; start += 100) {
      store.db
        .insert(memories)
        .values(
          Array.from({length: 100}, (_, index) => {
            const n = start + index;
            const names = `\`madeUp_${n}\` \`lostName_${n}\` src/big.ts src/gone${n}.ts util${n}.ts `;
            return {
              id: `m_size${String(n).padStart(6, '0')}` as MemoryId,
              scope: 'repo',
              kind: 'fact',
              key: null,
              content: (names + filler.repeat(50)).slice(0, 2_000),
              tags: '[]',
              sourceRun: null,
              files: null,
              supersededBy: null,
              retiredAt: null,
              retiredReason: null,
              eventSeq: n + 1,
              createdAt: '2026-01-02T03:04:05.000Z',
            };
          })
        )
        .run();
    }
    // The time this process spent working, not the time on the clock: the
    // suites run side by side, and a busy machine stretched the clock to 3.6 s
    // with nothing slower in the code. It leaves out the one git question,
    // which is a process of its own.
    const started = process.cpuUsage();

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    const used = process.cpuUsage(started);
    const took = (used.user + used.system) / 1_000;
    expect(report.checked).toBe(NOTES);
    expect(report.driftedTotal).toBe(NOTES);
    expect(report.drifted[0]?.gone).toEqual([
      {what: 'path', name: 'src/gone0.ts'},
      {what: 'file', name: 'util0.ts'},
      {what: 'symbol', name: 'lostName_0'},
    ]);
    expect(took).toBeLessThan(2_000);
  });
});

describe('namedIn, a path that is shortened', () => {
  it('leaves out a path with a part made only of dots', () => {
    // Act
    const named = namedIn(REPO, 'It is src/.../a.ts, or src/..../b.ts.');

    // Assert
    expect(named.paths).toEqual([]);
    expect(named.files).toEqual([]);
  });
});

describe('noteDrift, a dotted name whose owner’s members the map does not hold', () => {
  beforeEach(async () => {
    begin();
    writeFixture(
      root,
      'src/shapes.ts',
      [
        'export interface Shape {',
        '  size: number;',
        '}',
        'export const options = {root: 1};',
        'export class Keeper {',
        '  hold() {}',
        '}',
        '',
      ].join('\n')
    );
    await engine.refreshCodeMap();
  });

  afterEach(end);

  it('does not report a field of an interface or a property of a variable', () => {
    // Arrange
    note('`Shape.size` and `options.root` are read; `Shape.gone` too.');

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(report.checked).toBe(1);
    expect(report.drifted).toEqual([]);
  });

  it('still reports a missing member of a class, whose members the map holds', () => {
    // Arrange
    note(
      '`Shape.size` is read, `Keeper.hold` holds, `Keeper.release` is gone.'
    );

    // Act
    const report = noteDrift(store.db, root);

    // Assert
    expect(gone(report)).toEqual({
      '`Shape.size` is read, `Keeper.hold` holds, `Keeper.release` is gone.': [
        'symbol Keeper.release',
      ],
    });
  });
});
