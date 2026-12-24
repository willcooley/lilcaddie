import {execFileSync} from 'node:child_process';
import nodeFs, * as fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  fileLinksCanBeMade,
  writeFixture,
} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {openStore, type Store} from '../store/store.js';
import {packageFolders} from './codemap.js';
import {coverageNotes} from './describe.js';

allowLongTests();

const EMPTY = 'export {};\n';

let base: string;
let root: string;
let store: Store;
let engine: Engine;

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-limits-'));
  root = path.join(base, 'project');
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  engine = new Engine({store, root, loops: new Map()});
});

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  store.close();
  fs.rmSync(base, {recursive: true, force: true});
});

function write(files: Readonly<Record<string, unknown>>): void {
  for (const [file, content] of Object.entries(files)) {
    writeFixture(root, file, content);
  }
}

const linksOf = (file: string): Array<string | null> =>
  engine.fileOutline(file).imports.map(ref => ref.targetFile);

const isGrammar = (file: unknown): boolean => String(file).endsWith('.wasm');

/** Has the grammar of JavaScript be missing until the function it gives is called. */
function withoutJavascript(): () => void {
  const exists = nodeFs.existsSync;
  const missing = vi
    .spyOn(nodeFs, 'existsSync')
    .mockImplementation(
      file =>
        !String(file).endsWith('tree-sitter-javascript.wasm') && exists(file)
    );
  syncBuiltinESMExports();
  return () => {
    missing.mockRestore();
    syncBuiltinESMExports();
  };
}

describe('a manifest that a link takes out of the project', () => {
  const git = (...args: readonly string[]): void => {
    execFileSync('git', [...args], {cwd: root, stdio: 'ignore'});
  };
  const KIT = {name: 'kit', exports: {'./u': './src/u.ts'}};

  /** Replaces `packages/kit`, which git goes on listing, with a link to `target`. */
  function linkKitTo(target: string): void {
    git('init', '-q');
    git('add', '.');
    fs.rmSync(path.join(root, 'packages/kit'), {recursive: true});
    fs.symlinkSync(target, path.join(root, 'packages/kit'), 'junction');
  }

  it('is passed over, as if it were not there', async () => {
    // Arrange
    write({
      '.gitignore': '.lilcaddie/\n',
      'packages/kit/package.json': KIT,
      'packages/kit/src/u.ts': EMPTY,
      'web/a.ts': "import 'kit/u';\n",
      'web/package.json': {name: 'web'},
    });
    const outside = path.join(base, 'outside');
    writeFixture(outside, 'package.json', KIT);
    writeFixture(outside, 'src/u.ts', EMPTY);
    linkKitTo(outside);

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(linksOf('web/a.ts')).toEqual([null]);
    expect(packageFolders(store.db)).toEqual(['web']);
  });

  it('is read where the link stays in the project', async () => {
    // Arrange
    write({
      '.gitignore': '.lilcaddie/\nshared/\n',
      'packages/kit/package.json': KIT,
      'packages/kit/src/u.ts': EMPTY,
      'shared/kit/package.json': KIT,
      'shared/kit/src/u.ts': EMPTY,
      'web/a.ts': "import 'kit/u';\n",
    });
    linkKitTo(path.join(root, 'shared/kit'));

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(linksOf('web/a.ts')).toEqual(['packages/kit/src/u.ts']);
  });

  it.runIf(fileLinksCanBeMade())(
    'says nothing of the workspace where it is pnpm-workspace.yaml',
    async () => {
      // Arrange
      write({
        '.gitignore': '.lilcaddie/\n',
        'packages/kit/package.json': KIT,
        'packages/kit/src/u.ts': EMPTY,
        'old/kit/package.json': KIT,
        'old/kit/src/u.ts': EMPTY,
        'web/a.ts': "import 'kit/u';\n",
      });
      writeFixture(base, 'workspace.yaml', 'packages:\n  - packages/*\n');
      fs.symlinkSync(
        path.join(base, 'workspace.yaml'),
        path.join(root, 'pnpm-workspace.yaml'),
        'file'
      );
      git('init', '-q');

      // Act
      await engine.refreshCodeMap();

      // Assert
      expect(linksOf('web/a.ts')).toEqual([null]);
    }
  );
});

describe('whether a language can be read', () => {
  it('is asked of the disk as often for 200 files as for 2', async () => {
    // Arrange
    const asked = vi.spyOn(nodeFs, 'existsSync');
    syncBuiltinESMExports();
    const refreshed = async (from: number, to: number): Promise<number> => {
      for (let at = from; at < to; at++) write({[`src/f${at}.ts`]: EMPTY});
      asked.mockClear();
      await engine.refreshCodeMap();
      return asked.mock.calls.filter(([file]) => isGrammar(file)).length;
    };
    const forTwo = await refreshed(0, 2);

    // Act
    const forMany = await refreshed(2, 200);

    // Assert
    expect(forTwo).toBeGreaterThan(0);
    expect(forMany).toBe(forTwo);
  });
});

describe('the imports of one changed file', () => {
  const RUST_IMPORTS = `use crate::${'a::'.repeat(60)}b;\n`.repeat(5_000);

  /** Indexes `files`, adds one that imports, and gives how long the refresh for it took. */
  async function timeFor(
    files: Readonly<Record<string, unknown>>,
    importing: string,
    text: string
  ): Promise<number> {
    write(files);
    await engine.refreshCodeMap();
    write({[importing]: text});
    const began = performance.now();
    await engine.refreshCodeMap();
    const took = performance.now() - began;
    fs.appendFileSync('C:/Temp/claude/s/131422046007/scratchpad/t15/took.txt', `${importing} ${Math.round(took)}\n`);
    return took;
  }

  const numbered = (
    count: number,
    one: (at: number) => readonly [string, unknown]
  ): Record<string, unknown> =>
    Object.fromEntries(Array.from({length: count}, (_, at) => one(at)));

  it('are followed in time that the size of the exports of their package does not multiply', async () => {
    // Arrange
    const exported = numbered(6_000, at => [`./k${at}`, './src/u.ts']);
    const files = {
      'kit/package.json': {name: 'kit', exports: exported},
      'kit/src/u.ts': EMPTY,
    };
    const imports = Array.from(
      {length: 3_000},
      (_, at) => `import 'kit/k${at}';\n`
    );

    // Act
    const took = await timeFor(files, 'web/a.ts', imports.join(''));

    // Assert
    expect(took).toBeLessThan(2_000);
    expect(new Set(linksOf('web/a.ts'))).toEqual(new Set(['kit/src/u.ts']));
  });

  it('are followed in time that the packages of one name do not multiply', async () => {
    // Arrange
    const patterns = Array.from({length: 40}, (_, at) => `**/none${at}/**/x`);
    const files = {
      'package.json': {name: 'root', workspaces: [...patterns, 'p/f7']},
      ...numbered(500, at => [`p/f${at}/package.json`, {name: 'kit'}]),
      'p/f7/index.ts': EMPTY,
      'p/f8/index.ts': EMPTY,
    };

    // Act
    const took = await timeFor(files, 'web/a.ts', "import 'kit';\n".repeat(1_000));

    // Assert
    expect(took).toBeLessThan(2_000);
    expect(new Set(linksOf('web/a.ts'))).toEqual(new Set(['p/f7/index.ts']));
  });

  it.each([
    [
      'have one name',
      numbered(2_500, at => [`j/d${at}/Same.java`, 'class Other {}\n']),
      'import Same.Same.Same;\n',
    ],
    [
      'declare one name',
      numbered(4_000, at => [
        `j/F${at}.java`,
        'package shop;\nclass Same {}\n',
      ]),
      'import shop.Same;\n',
    ],
  ])(
    'are followed in time that the files of Java that %s do not multiply',
    async (_, files, line) => {
      // Arrange
      const text = line.repeat(15_000);

      // Act
      const took = await timeFor(files, 'web/A.java', text);

      // Assert
      expect(took).toBeLessThan(2_500);
      expect(new Set(linksOf('web/A.java'))).toEqual(new Set([null]));
    }
  );

  it.each([
    [
      'Rust',
      {
        'src/lib.rs': '\n',
        'src/a.rs': '\n',
        [`src/${'d/'.repeat(30)}c.rs`]: RUST_IMPORTS,
      },
      `src/${'d/'.repeat(30)}b.rs`,
      RUST_IMPORTS,
      'src/a.rs',
    ],
    [
      'Python',
      {[`${'d/'.repeat(50)}m/n.py`]: '\n'},
      `${'d/'.repeat(50)}b.py`,
      'import m.n\n'.repeat(18_000),
      `${'d/'.repeat(50)}m/n.py`,
    ],
  ])(
    'are followed in time that a long path does not multiply: %s',
    async (_, files, importing, text, expected) => {
      // Arrange
      const before = files;

      // Act
      const took = await timeFor(before, importing, text);

      // Assert
      expect(took).toBeLessThan(2_000);
      expect(new Set(linksOf(importing))).toEqual(new Set([expected]));
    }
  );
});

describe('one target that means different files', () => {
  it('is followed for each file by the dependencies its own manifests list', async () => {
    // Arrange
    write({
      'a/package.json': {name: 'a', dependencies: {kit: '^1.0.0'}},
      'a/x.ts': "import 'kit';\n",
      'b/package.json': {name: 'b'},
      'b/x.ts': "import 'kit';\n",
      'c/package.json': {name: 'c', dependencies: {kit: '^1.0.0'}},
      'c/x.ts': "import 'kit';\n",
      'kit/package.json': {name: 'kit'},
      'kit/index.ts': EMPTY,
    });

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(['a/x.ts', 'b/x.ts', 'c/x.ts'].map(linksOf)).toEqual([
      [null],
      ['kit/index.ts'],
      [null],
    ]);
  });

  it('is followed for a file of Java and one of Kotlin by the rules of each', async () => {
    // Arrange
    write({
      'a/One.java': 'import shop.cart;\nclass One {}\n',
      'b/Two.kt': 'import shop.cart\nclass Two\n',
      'c/Three.java': 'import shop.cart;\nclass Three {}\n',
      'lib/cart.kt': 'package shop\nclass cart\n',
      'lib/Item.kt': 'package shop.cart\nclass Item\n',
    });

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(['a/One.java', 'b/Two.kt', 'c/Three.java'].map(linksOf)).toEqual([
      [null],
      ['lib/cart.kt'],
      [null],
    ]);
  });

  it('is followed for each file of Rust from the folder of its own module', async () => {
    // Arrange
    write({
      'src/lib.rs': '\n',
      'src/a.rs': 'use self::part::x;\n',
      'src/b.rs': 'use self::part::x;\n',
      'src/a/part.rs': '\n',
      'src/b/part.rs': '\n',
    });

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(['src/a.rs', 'src/b.rs'].map(linksOf)).toEqual([
      ['src/a/part.rs'],
      ['src/b/part.rs'],
    ]);
  });
});

describe('a page whose scripts could not be read', () => {
  it('is read again by the first refresh that has their grammar, and by none before or after', async () => {
    // Arrange
    write({
      'web/index.html': '<script>function alpha() {}</script>\n',
      'web/plain.html': '<p id="top">Nothing to run</p>\n',
    });
    const restore = withoutJavascript();
    const without = await engine.refreshCodeMap();
    const still = await engine.refreshCodeMap();
    restore();

    // Act
    const there = await engine.refreshCodeMap();
    const settled = await engine.refreshCodeMap();

    // Assert
    expect([without, still, there, settled]).toMatchObject([
      {added: 2, changed: 0, unchanged: 0},
      {added: 0, changed: 0, unchanged: 2, eventSeq: null},
      {added: 0, changed: 1, unchanged: 1},
      {added: 0, changed: 0, unchanged: 2, eventSeq: null},
    ]);
    expect(engine.searchSymbols({query: 'alpha'}).map(s => s.file)).toEqual([
      'web/index.html',
    ]);
  });
});

describe('a file that a refresh tried to read and could not', () => {
  /** Has reading the files of these names fail, as it does for one that another program holds. */
  function lock(...names: readonly string[]): void {
    const read = nodeFs.readFileSync as (...args: unknown[]) => unknown;
    vi.spyOn(nodeFs, 'readFileSync').mockImplementation(((
      ...args: unknown[]
    ): unknown => {
      if (names.includes(path.basename(String(args[0])))) {
        throw Object.assign(new Error('locked'), {code: 'EBUSY'});
      }
      return read(...args);
    }) as never);
    syncBuiltinESMExports();
  }

  it.each([
    [['b.ts'], 1, '1 source file could not be read'],
    [['b.ts', 'c.ts'], 2, '2 source files could not be read'],
  ])(
    'is counted and named, and is not unchanged: %j',
    async (names, failed, said) => {
      // Arrange
      write({'src/a.ts': EMPTY});
      await engine.refreshCodeMap();
      write(Object.fromEntries(names.map(name => [`src/${name}`, EMPTY])));
      lock(...names);

      // Act
      const refreshed = await engine.refreshCodeMap();

      // Assert
      expect(refreshed).toMatchObject({added: 0, unchanged: 1, failed});
      expect(coverageNotes(refreshed)).toEqual([
        '',
        `Note: ${said}, so what is defined and used there is missing here.`,
      ]);
    }
  );

  it('is counted beside one that is read by the same refresh', async () => {
    // Arrange
    write({'src/a.ts': EMPTY, 'src/b.ts': EMPTY});
    lock('b.ts');

    // Act
    const refreshed = await engine.refreshCodeMap();

    // Assert
    expect(refreshed).toMatchObject({
      files: 1,
      added: 1,
      unchanged: 0,
      failed: 1,
    });
  });

  it('is not spoken of where there is none', async () => {
    // Arrange
    write({'src/a.ts': EMPTY});

    // Act
    const refreshed = await engine.refreshCodeMap();

    // Assert
    expect(Object.keys(refreshed)).not.toContain('failed');
    expect(coverageNotes(refreshed)).toEqual([]);
  });
});
