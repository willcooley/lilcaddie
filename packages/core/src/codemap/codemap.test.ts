import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {allowLongTests, thrownBy, writeFixture} from '@lilcaddie/testing';

import {
  codeMapBriefing,
  describeStatus,
  relevantMemories,
} from '../engine/describe.js';
import {Engine} from '../engine/engine.js';
import {parseLoop} from '../loop/definition.js';
import {CODE_LANGUAGES} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {canParse} from './extract.js';

allowLongTests();

let root: string;
let store: Store;
let engine: Engine;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-codemap-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  engine = new Engine({store, root, loops: new Map()});
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function touch(relative: string, secondsAhead: number): void {
  const file = path.join(root, relative);
  const stat = fs.statSync(file);
  fs.utimesSync(file, stat.atime, new Date(stat.mtimeMs + secondsAhead * 1000));
}

describe('refreshCodeMap', () => {
  it('indexes source files and skips everything else', async () => {
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    writeFixture(root, 'README.md', '# not source\n');
    writeFixture(root, 'node_modules/dep/index.js', 'function hidden() {}\n');
    writeFixture(root, '.lilcaddie/state/cache.js', 'function hidden() {}\n');

    const result = await engine.refreshCodeMap();

    expect(result).toMatchObject({files: 1, added: 1, changed: 0, removed: 0});
    expect(engine.searchSymbols({query: 'alpha'}).map(s => s.file)).toEqual([
      'src/a.ts',
    ]);
    expect(engine.searchSymbols({query: 'hidden'})).toEqual([]);
  });

  it('indexes the project’s own gates in .lilcaddie, which are code people write', async () => {
    writeFixture(
      root,
      '.lilcaddie/gates/coverage.js',
      'export function checkCoverage() {}\n'
    );

    await engine.refreshCodeMap();

    expect(
      engine.searchSymbols({query: 'checkCoverage'}).map(s => s.file)
    ).toEqual(['.lilcaddie/gates/coverage.js']);
  });

  it('does nothing, and writes no event, when no file changed', async () => {
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    await engine.refreshCodeMap();
    const before = engine.queryLedger({kind: 'index.refreshed'}).events.length;

    const second = await engine.refreshCodeMap();

    expect(second).toMatchObject({added: 0, changed: 0, unchanged: 1});
    expect(second.eventSeq).toBeNull();
    expect(engine.queryLedger({kind: 'index.refreshed'}).events).toHaveLength(
      before
    );
  });

  it('re-parses only the file whose content changed', async () => {
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    writeFixture(root, 'src/b.ts', 'export function beta() {}\n');
    await engine.refreshCodeMap();

    writeFixture(root, 'src/a.ts', 'export function renamed() {}\n');
    touch('src/a.ts', 5);
    const result = await engine.refreshCodeMap();

    expect(result).toMatchObject({changed: 1, added: 0, unchanged: 1});
    expect(engine.searchSymbols({query: 'alpha'})).toEqual([]);
    expect(engine.searchSymbols({query: 'renamed'})).toHaveLength(1);
    expect(engine.searchSymbols({query: 'beta'})).toHaveLength(1);
  });

  it('does not count a file as changed when only its modification time moved', async () => {
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    await engine.refreshCodeMap();

    touch('src/a.ts', 5);
    const touched = await engine.refreshCodeMap();
    const after = await engine.refreshCodeMap();

    expect(touched).toMatchObject({changed: 0, added: 0, unchanged: 1});
    expect(after.eventSeq).toBeNull();
    expect(engine.searchSymbols({query: 'alpha'})).toHaveLength(1);
  });

  it('forgets a deleted file and everything it defined', async () => {
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    writeFixture(root, 'src/b.ts', "import {alpha} from './a.js';\nalpha();\n");
    await engine.refreshCodeMap();
    expect(engine.fileOutline('src/a.ts').importedBy).toEqual(['src/b.ts']);

    fs.rmSync(path.join(root, 'src/b.ts'));
    const result = await engine.refreshCodeMap();

    expect(result).toMatchObject({files: 1, removed: 1});
    expect(engine.fileOutline('src/b.ts').file).toBeNull();
    expect(engine.fileOutline('src/a.ts').importedBy).toEqual([]);
    expect(engine.findReferences('alpha')).toEqual([]);
  });

  it('links an import written before the file it names existed', async () => {
    writeFixture(root, 'src/b.ts', "import {alpha} from './a.js';\n");
    await engine.refreshCodeMap();
    expect(engine.fileOutline('src/b.ts').imports[0]?.targetFile).toBeNull();

    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    await engine.refreshCodeMap();

    expect(engine.fileOutline('src/b.ts').imports[0]?.targetFile).toBe(
      'src/a.ts'
    );
  });

  it('with full, parses every file again', async () => {
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    await engine.refreshCodeMap();

    const result = await engine.refreshCodeMap({full: true});

    expect(result).toMatchObject({changed: 1, unchanged: 0});
  });

  it('records a file too large to parse, without symbols, and does not read it again', async () => {
    const filler = `// ${'x'.repeat(98)}\n`.repeat(10_500);
    writeFixture(root, 'src/huge.ts', `export function buried() {}\n${filler}`);

    const result = await engine.refreshCodeMap();
    const again = await engine.refreshCodeMap();

    expect(result).toMatchObject({files: 1, added: 1});
    expect(engine.fileOutline('src/huge.ts').file?.parsed).toBe(false);
    expect(engine.searchSymbols({query: 'buried'})).toEqual([]);
    expect(engine.codeMapStats().byLanguage).toEqual([
      {language: 'typescript', files: 1, unparsed: 1},
    ]);
    expect(again).toMatchObject({unchanged: 1, eventSeq: null});
  });

  it('every language it indexes can be parsed in this installation', async () => {
    writeFixture(root, 'app/Main.kt', 'class Main\n');

    const result = await engine.refreshCodeMap();

    expect(result.unavailable).toEqual([]);
    expect(CODE_LANGUAGES.filter(language => !canParse(language))).toEqual([]);
    expect(engine.searchSymbols({query: 'Main'}).map(s => s.file)).toEqual([
      'app/Main.kt',
    ]);
  });

  it('records one ledger event per refresh that changed something', async () => {
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    writeFixture(root, 'src/b.ts', 'export function beta() {}\n');

    const result = await engine.refreshCodeMap();

    const recorded = engine.queryLedger({kind: 'index.refreshed'}).events;
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.seq).toBe(result.eventSeq);
    expect(recorded[0]?.payload).toMatchObject({files: 2, added: 2});
    expect(engine.verifyLedger().ok).toBe(true);
  });
});

describe('refreshCodeMap in a git working tree', () => {
  function git(...args: string[]): void {
    execFileSync('git', args, {cwd: root, stdio: 'ignore'});
  }

  it('indexes tracked and untracked files, and leaves out what git ignores', async () => {
    git('init', '-q');
    writeFixture(root, '.gitignore', '.lilcaddie/state/\ngenerated/\n');
    writeFixture(root, 'src/tracked.ts', 'export function tracked() {}\n');
    git('add', 'src/tracked.ts');
    writeFixture(root, 'src/untracked.ts', 'export function untracked() {}\n');
    writeFixture(root, 'generated/out.ts', 'export function ignored() {}\n');
    writeFixture(root, 'build/kept.ts', 'export function kept() {}\n');

    const result = await engine.refreshCodeMap();

    expect(result.files).toBe(3);
    expect(engine.searchSymbols({query: 'tracked'}).map(s => s.name)).toEqual([
      'tracked',
      'untracked',
    ]);
    expect(engine.searchSymbols({query: 'kept'})).toHaveLength(1);
    expect(engine.searchSymbols({query: 'ignored'})).toEqual([]);
  });

  it('drops a tracked file that was deleted from disk but not yet from git', async () => {
    git('init', '-q');
    writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
    writeFixture(root, 'src/gone.ts', 'export function gone() {}\n');
    git('add', 'src/gone.ts');
    await engine.refreshCodeMap();

    fs.rmSync(path.join(root, 'src/gone.ts'));
    const result = await engine.refreshCodeMap();

    expect(result).toMatchObject({files: 0, removed: 1});
    expect(engine.searchSymbols({query: 'gone'})).toEqual([]);
  });
});

describe('import resolution', () => {
  it('resolves TypeScript relative imports, including .js for .ts and a directory index', async () => {
    writeFixture(root, 'src/store/index.ts', 'export const s = 1;\n');
    writeFixture(root, 'src/util.ts', 'export const u = 1;\n');
    writeFixture(
      root,
      'src/main.ts',
      [
        "import {u} from './util.js';",
        "import {s} from './store';",
        "import {z} from 'zod';",
        "import {gone} from './missing.js';",
      ].join('\n')
    );

    await engine.refreshCodeMap();

    expect(
      engine
        .fileOutline('src/main.ts')
        .imports.map(ref => [ref.target, ref.targetFile])
    ).toEqual([
      ['./util.js', 'src/util.ts'],
      ['./store', 'src/store/index.ts'],
      ['zod', null],
      ['./missing.js', null],
    ]);
  });

  it('resolves an import of another package in the same repository to its source', async () => {
    writeFixture(root, 'packages/shared/package.json', {
      name: '@acme/shared',
      main: './dist/index.js',
    });
    writeFixture(
      root,
      'packages/shared/src/index.ts',
      'export * from "./ids.js";\n'
    );
    writeFixture(root, 'packages/shared/src/ids.ts', 'export const id = 1;\n');
    writeFixture(root, 'packages/plain/package.json', {name: 'plain'});
    writeFixture(root, 'packages/plain/index.js', 'module.exports = 1;\n');
    writeFixture(root, 'packages/broken/package.json', '{not json');
    writeFixture(
      root,
      'apps/web/src/main.ts',
      [
        "import {id} from '@acme/shared';",
        "import {other} from '@acme/shared/ids';",
        "import plain from 'plain';",
        "import {z} from '@acme/elsewhere';",
      ].join('\n')
    );

    await engine.refreshCodeMap();

    expect(
      engine
        .fileOutline('apps/web/src/main.ts')
        .imports.map(ref => ref.targetFile)
    ).toEqual([
      'packages/shared/src/index.ts',
      'packages/shared/src/ids.ts',
      'packages/plain/index.js',
      null,
    ]);
    expect(
      engine.affectedBy('packages/shared/src/ids.ts').map(found => found.file)
    ).toEqual(['apps/web/src/main.ts', 'packages/shared/src/index.ts']);
  });

  it('does not resolve an import that climbs out of the repository', async () => {
    writeFixture(root, 'a.ts', "import {x} from '../../outside.js';\n");

    await engine.refreshCodeMap();

    expect(engine.fileOutline('a.ts').imports[0]?.targetFile).toBeNull();
  });

  it('resolves a Java import by package path, and a static import to its class', async () => {
    writeFixture(
      root,
      'src/main/java/com/acme/core/Money.java',
      'package com.acme.core;\npublic class Money {}\n'
    );
    writeFixture(
      root,
      'src/main/java/com/acme/core/Maths.java',
      'package com.acme.core;\npublic class Maths { static int round(int n) { return n; } }\n'
    );
    writeFixture(
      root,
      'src/main/java/com/acme/shop/Cart.java',
      [
        'package com.acme.shop;',
        'import com.acme.core.Money;',
        'import static com.acme.core.Maths.round;',
        'import java.util.List;',
        'public class Cart {}',
      ].join('\n')
    );

    await engine.refreshCodeMap();

    expect(
      engine
        .fileOutline('src/main/java/com/acme/shop/Cart.java')
        .imports.map(ref => ref.targetFile)
    ).toEqual([
      'src/main/java/com/acme/core/Money.java',
      'src/main/java/com/acme/core/Maths.java',
      null,
    ]);
  });

  it('resolves a Kotlin import of a class, in Kotlin or in Java', async () => {
    writeFixture(
      root,
      'src/main/kotlin/com/acme/core/Money.kt',
      'package com.acme.core\nclass Money\n'
    );
    writeFixture(
      root,
      'src/main/java/com/acme/legacy/Ledger.java',
      'package com.acme.legacy;\npublic class Ledger {}\n'
    );
    writeFixture(
      root,
      'src/main/kotlin/com/acme/shop/Cart.kt',
      [
        'package com.acme.shop',
        'import com.acme.core.Money',
        'import com.acme.legacy.Ledger as Book',
        'import kotlin.math.max',
        'class Cart',
      ].join('\n')
    );

    await engine.refreshCodeMap();

    expect(
      engine
        .fileOutline('src/main/kotlin/com/acme/shop/Cart.kt')
        .imports.map(ref => ref.targetFile)
    ).toEqual([
      'src/main/kotlin/com/acme/core/Money.kt',
      'src/main/java/com/acme/legacy/Ledger.java',
      null,
    ]);
  });

  it('resolves a Kotlin import by the package a file declares, not the folder it is in', async () => {
    writeFixture(
      root,
      'core/common/src/Dates.kt',
      'package org.acme.time\n\nclass LocalDate\n\nfun today(): LocalDate = LocalDate()\n'
    );
    writeFixture(
      root,
      'app/src/Main.kt',
      [
        'package org.acme.app',
        'import org.acme.time.LocalDate',
        'import org.acme.time.today',
        'import org.acme.time.Missing',
        'fun main() { today() }',
      ].join('\n')
    );

    await engine.refreshCodeMap();

    expect(
      engine.fileOutline('app/src/Main.kt').imports.map(ref => ref.targetFile)
    ).toEqual(['core/common/src/Dates.kt', 'core/common/src/Dates.kt', null]);
  });

  it('leaves a Kotlin import unresolved when an expect and its actual both declare it', async () => {
    writeFixture(
      root,
      'core/common/src/Clock.kt',
      'package org.acme.time\n\nexpect class Clock\n'
    );
    writeFixture(
      root,
      'core/jvm/src/Clock.kt',
      'package org.acme.time\n\nactual class Clock\n'
    );
    writeFixture(
      root,
      'app/src/Main.kt',
      'package org.acme.app\nimport org.acme.time.Clock\nfun main() { Clock() }\n'
    );

    await engine.refreshCodeMap();

    expect(
      engine.fileOutline('app/src/Main.kt').imports[0]?.targetFile
    ).toBeNull();
    expect(engine.affectedBy('core/jvm/src/Clock.kt')).toEqual([
      {file: 'app/src/Main.kt', distance: 1, via: 'name', detail: 'Clock'},
    ]);
  });

  it('leaves a Java import unresolved when two files could be the class', async () => {
    writeFixture(root, 'a/src/com/acme/Money.java', 'class Money {}\n');
    writeFixture(root, 'b/src/com/acme/Money.java', 'class Money {}\n');
    writeFixture(root, 'c/Use.java', 'import com.acme.Money;\nclass Use {}\n');

    await engine.refreshCodeMap();

    expect(engine.fileOutline('c/Use.java').imports[0]?.targetFile).toBeNull();
  });

  it('resolves Rust module declarations and crate, self and super paths', async () => {
    writeFixture(
      root,
      'src/lib.rs',
      'mod store;\nmod parser;\nuse crate::store::Store;\nuse std::fs;\n'
    );
    writeFixture(
      root,
      'src/store.rs',
      'mod disk;\nuse self::disk::Disk;\npub struct Store;\n'
    );
    writeFixture(
      root,
      'src/store/disk.rs',
      'use super::Store;\nuse super::super::parser::parse;\npub struct Disk;\n'
    );
    writeFixture(root, 'src/parser/mod.rs', 'pub fn parse() {}\n');

    await engine.refreshCodeMap();

    const targets = (file: string): Array<string | null> =>
      engine.fileOutline(file).imports.map(ref => ref.targetFile);
    expect(targets('src/lib.rs')).toEqual([
      'src/store.rs',
      'src/parser/mod.rs',
      'src/store.rs',
      null,
    ]);
    expect(targets('src/store.rs')).toEqual([
      'src/store/disk.rs',
      'src/store/disk.rs',
    ]);
    expect(targets('src/store/disk.rs')).toEqual([null, 'src/parser/mod.rs']);
  });

  it('resolves a Zig import of a file, and not one of a package', async () => {
    writeFixture(root, 'src/store.zig', 'pub fn helper() void {}\n');
    writeFixture(
      root,
      'src/main.zig',
      'const std = @import("std");\nconst store = @import("store.zig");\n'
    );

    await engine.refreshCodeMap();

    expect(
      engine.fileOutline('src/main.zig').imports.map(ref => ref.targetFile)
    ).toEqual([null, 'src/store.zig']);
    expect(engine.affectedBy('src/store.zig').map(found => found.file)).toEqual(
      ['src/main.zig']
    );
  });

  it('resolves Python imports of the project’s own modules, relative and absolute, and not an installed package', async () => {
    writeFixture(root, 'src/shop/__init__.py', '');
    writeFixture(root, 'src/shop/store.py', 'class Store:\n    pass\n');
    writeFixture(root, 'src/shop/core/__init__.py', 'LIMIT = 5\n');
    writeFixture(
      root,
      'src/shop/cart/models.py',
      [
        'import os',
        'from ..store import Store',
        'from .. import core',
        'from shop.core import LIMIT',
        'from ....outside import nothing',
      ].join('\n')
    );

    await engine.refreshCodeMap();

    expect(
      engine
        .fileOutline('src/shop/cart/models.py')
        .imports.map(ref => [ref.target, ref.targetFile])
    ).toEqual([
      ['os', null],
      ['..store', 'src/shop/store.py'],
      ['..', 'src/shop/__init__.py'],
      ['shop.core', 'src/shop/core/__init__.py'],
      ['....outside', null],
    ]);
    expect(
      engine.affectedBy('src/shop/store.py').map(found => found.file)
    ).toEqual(['src/shop/cart/models.py']);
  });

  it('indexes Go and leaves its imports unresolved: one names a package, not a file', async () => {
    writeFixture(root, 'store/store.go', 'package store\nfunc Open() {}\n');
    writeFixture(
      root,
      'main.go',
      'package main\nimport "example.com/shop/store"\nfunc main() { store.Open() }\n'
    );

    await engine.refreshCodeMap();

    expect(
      engine
        .fileOutline('main.go')
        .imports.map(ref => [ref.target, ref.targetFile])
    ).toEqual([['example.com/shop/store', null]]);
    expect(
      engine.searchSymbols({query: 'Open'}).map(found => found.file)
    ).toEqual(['store/store.go']);
  });

  it('resolves local HTML links and leaves URLs and fragments alone', async () => {
    writeFixture(root, 'site/app.js', 'function start() {}\n');
    writeFixture(root, 'site/about.html', '<p id="about"></p>\n');
    writeFixture(
      root,
      'site/index.html',
      [
        '<script src="app.js?v=2"></script>',
        '<a href="/site/about.html#team">About</a>',
        '<a href="https://example.com/app.js">Elsewhere</a>',
        '<a href="#top">Top</a>',
      ].join('\n')
    );

    await engine.refreshCodeMap();

    expect(
      engine.fileOutline('site/index.html').imports.map(ref => ref.targetFile)
    ).toEqual(['site/app.js', 'site/about.html', null, null]);
  });
});

describe('searchSymbols', () => {
  beforeEach(async () => {
    writeFixture(
      root,
      'src/a.ts',
      [
        'export class Store {}',
        'export class StoreError {}',
        'export function openStore() {}',
        'export function percent_100() {}',
      ].join('\n')
    );
    await engine.refreshCodeMap();
  });

  it('ranks an exact name first, then a prefix, then a substring, ignoring case', () => {
    expect(engine.searchSymbols({query: 'store'}).map(s => s.name)).toEqual([
      'Store',
      'StoreError',
      'openStore',
    ]);
  });

  it('filters by kind and honours the limit', () => {
    expect(
      engine.searchSymbols({query: 'store', kind: 'function'}).map(s => s.name)
    ).toEqual(['openStore']);
    expect(engine.searchSymbols({query: 'store', limit: 1})).toHaveLength(1);
  });

  it('treats % and _ in the query as the characters they are', () => {
    expect(engine.searchSymbols({query: '%'})).toEqual([]);
    expect(engine.searchSymbols({query: 't_1'}).map(s => s.name)).toEqual([
      'percent_100',
    ]);
    expect(engine.searchSymbols({query: 'tX1'})).toEqual([]);
  });

  it('refuses an empty query', () => {
    const error = thrownBy(() => engine.searchSymbols({query: '  '}));
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('affectedBy', () => {
  it('follows imports outward and stops at the requested depth', async () => {
    writeFixture(root, 'src/base.ts', 'export const base = 1;\n');
    writeFixture(root, 'src/mid.ts', "export * from './base.js';\n");
    writeFixture(root, 'src/top.ts', "import './mid.js';\n");
    writeFixture(root, 'src/apart.ts', 'export const apart = 1;\n');
    await engine.refreshCodeMap();

    expect(engine.affectedBy('src/base.ts')).toEqual([
      {file: 'src/mid.ts', distance: 1, via: 'import', detail: 'src/base.ts'},
      {file: 'src/top.ts', distance: 2, via: 'import', detail: 'src/mid.ts'},
    ]);
    expect(
      engine.affectedBy('src/base.ts', {depth: 1}).map(found => found.file)
    ).toEqual(['src/mid.ts']);
  });

  it('terminates on an import cycle', async () => {
    writeFixture(root, 'a.ts', "import './b.js';\n");
    writeFixture(root, 'b.ts', "import './a.js';\n");
    await engine.refreshCodeMap();

    expect(engine.affectedBy('a.ts', {depth: 10})).toEqual([
      {file: 'b.ts', distance: 1, via: 'import', detail: 'a.ts'},
    ]);
  });

  it('adds files that use a name with no import to follow, marked as a guess', async () => {
    writeFixture(root, 'shop/Money.java', 'package shop;\nclass Money {}\n');
    writeFixture(
      root,
      'shop/Cart.java',
      'package shop;\nclass Cart { Money total() { return new Money(); } }\n'
    );
    await engine.refreshCodeMap();

    expect(engine.affectedBy('shop/Money.java')).toEqual([
      {file: 'shop/Cart.java', distance: 1, via: 'name', detail: 'Money'},
    ]);
  });

  it('refuses a path outside the repository', () => {
    const error = thrownBy(() => engine.affectedBy('../elsewhere.ts'));
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('fileOutline', () => {
  it('accepts an absolute path and a Windows-style relative one', async () => {
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    await engine.refreshCodeMap();

    expect(engine.fileOutline(path.join(root, 'src', 'a.ts')).file?.path).toBe(
      'src/a.ts'
    );
    expect(engine.fileOutline('./src/a.ts').symbols.map(s => s.name)).toEqual([
      'alpha',
    ]);
  });

  it('returns an empty outline for a file that is not in the map', () => {
    expect(engine.fileOutline('src/nowhere.ts')).toEqual({
      file: null,
      symbols: [],
      imports: [],
      importedBy: [],
    });
  });
});

describe('codeMapStats', () => {
  it('counts files by language and says when the map last changed', async () => {
    expect(engine.codeMapStats()).toMatchObject({files: 0, refreshedAt: null});
    writeFixture(root, 'a.ts', 'export function alpha() { beta(); }\n');
    writeFixture(root, 'b.cs', 'class B {}\n');

    await engine.refreshCodeMap();

    const stats = engine.codeMapStats();
    expect(stats).toMatchObject({files: 2, symbols: 2, refs: 1});
    expect(stats.byLanguage).toEqual([
      {language: 'csharp', files: 1, unparsed: 0},
      {language: 'typescript', files: 1, unparsed: 0},
    ]);
    expect(stats.refreshedAt).not.toBeNull();
  });
});

describe('recallForPaths', () => {
  it('recalls memories whose path scope covers the file, by glob or by directory', () => {
    engine.writeMemory({
      content: 'Store opens are slow.',
      scope: 'path:src/store',
    });
    engine.writeMemory({
      content: 'Tests use a real store.',
      scope: 'path:**/*.test.ts',
    });
    engine.writeMemory({content: 'Repo-wide fact.', scope: 'repo'});

    expect(
      engine.recallForPaths(['src/store/store.ts']).map(m => m.content)
    ).toEqual(['Store opens are slow.']);
    expect(
      engine
        .recallForPaths([path.join(root, 'src', 'store', 'store.test.ts')])
        .map(m => m.content)
    ).toEqual(['Tests use a real store.', 'Store opens are slow.']);
    expect(engine.recallForPaths(['docs/README.md'])).toEqual([]);
  });

  it('leaves out a superseded memory', () => {
    engine.writeMemory({content: 'Old.', scope: 'path:src', key: 'note'});
    engine.writeMemory({content: 'New.', scope: 'path:src', key: 'note'});

    expect(engine.recallForPaths(['src/a.ts']).map(m => m.content)).toEqual([
      'New.',
    ]);
  });

  it('refuses a path outside the repository', () => {
    const error = thrownBy(() => engine.recallForPaths(['../../etc/passwd']));
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('memories for the files being changed', () => {
  function git(...args: string[]): void {
    execFileSync('git', args, {cwd: root, stdio: 'ignore'});
  }

  it('offers, with the status, what was learned about files that differ from the last commit', () => {
    git('init', '-q');
    writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
    writeFixture(root, 'src/store.ts', 'export const a = 1;\n');
    writeFixture(root, 'src/other.ts', 'export const b = 1;\n');
    git('add', '.');
    git(
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.com',
      'commit',
      '-q',
      '-m',
      'first'
    );
    engine.writeMemory({
      content: 'Store opens migrate.',
      scope: 'path:src/store.ts',
    });
    engine.writeMemory({
      content: 'Other is generated.',
      scope: 'path:src/other.ts',
    });
    expect(engine.recallForChangedFiles()).toEqual([]);

    writeFixture(root, 'src/store.ts', 'export const a = 2;\n');

    expect(engine.recallForChangedFiles().map(m => m.content)).toEqual([
      'Store opens migrate.',
    ]);
    expect(
      relevantMemories(engine, engine.status()).map(m => m.content)
    ).toEqual(['Store opens migrate.']);
    expect(
      describeStatus(engine.status(), relevantMemories(engine, engine.status()))
    ).toContain('(fact, path:src/store.ts) Store opens migrate.');
  });

  it('counts a staged file and a new untracked one as being changed', () => {
    git('init', '-q');
    writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
    engine.writeMemory({content: 'About src.', scope: 'path:src'});
    engine.writeMemory({content: 'About lib.', scope: 'path:lib'});
    writeFixture(root, 'src/new.ts', 'export const a = 1;\n');
    writeFixture(root, 'lib/staged.ts', 'export const b = 1;\n');
    git('add', 'lib/staged.ts');

    expect(
      engine
        .recallForChangedFiles()
        .map(m => m.content)
        .sort()
    ).toEqual(['About lib.', 'About src.']);
  });

  it('is empty, not an error, outside a git working tree', () => {
    engine.writeMemory({content: 'About src.', scope: 'path:src'});
    writeFixture(root, 'src/new.ts', 'export const a = 1;\n');

    expect(engine.recallForChangedFiles()).toEqual([]);
  });
});

describe('codeMapBriefing', () => {
  function git(...args: string[]): void {
    execFileSync('git', args, {cwd: root, stdio: 'ignore'});
  }

  function engineWithLoop(): Engine {
    return new Engine({
      store,
      root,
      loops: new Map([
        ['fix', parseLoop({name: 'fix', phases: [{id: 'work'}]}, 'test')],
      ]),
    });
  }

  it('says what depends on each file changed since the last commit', async () => {
    git('init', '-q');
    writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
    writeFixture(root, 'src/auth.ts', 'export const token = 1;\n');
    writeFixture(root, 'src/app.ts', "import {token} from './auth.js';\n");
    git('add', '.');
    git(
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.com',
      'commit',
      '-q',
      '-m',
      'first'
    );
    const withLoop = engineWithLoop();
    withLoop.startRun('fix', {goal: 'tidy up'});
    writeFixture(root, 'src/auth.ts', 'export const token = 2;\n');

    const briefing = await codeMapBriefing(withLoop, withLoop.status());

    expect(briefing.join('\n')).toContain(
      '- src/auth.ts — 1 file (map_affected lists them)'
    );
  });

  it('looks up words written as code or marked as names, and not ordinary words that happen to be names', async () => {
    writeFixture(
      root,
      'src/store.ts',
      [
        'export function record() {}',
        'export function openStore() {}',
        'export function close_all() {}',
        'export function retry() {}',
      ].join('\n')
    );
    const withLoop = engineWithLoop();
    withLoop.startRun('fix', {
      goal: 'Record what openStore does on a second call, then close_all and `retry`',
    });

    const briefing = (await codeMapBriefing(withLoop, withLoop.status())).join(
      '\n'
    );

    expect(briefing).toContain('function openStore — src/store.ts:2');
    expect(briefing).toContain('function close_all — src/store.ts:3');
    expect(briefing).toContain('function retry — src/store.ts:4');
    expect(briefing).not.toContain('function record');
  });

  it('says nothing without an active run, or when the map has nothing to add', async () => {
    writeFixture(root, 'src/auth.ts', 'export const token = 1;\n');
    const withLoop = engineWithLoop();
    expect(await codeMapBriefing(withLoop, withLoop.status())).toEqual([]);

    withLoop.startRun('fix', {goal: 'nothing in the tree is named here'});
    expect(await codeMapBriefing(withLoop, withLoop.status())).toEqual([]);
  });
});
