import {execFileSync} from 'node:child_process';
import nodeFs, * as fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {eq} from 'drizzle-orm';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError, sha256} from '@lilcaddie/shared';
import {allowLongTests, thrownBy, writeFixture} from '@lilcaddie/testing';

import {
  codeMapBriefing,
  describeStatus,
  relevantMemories,
} from '../engine/describe.js';
import {Engine} from '../engine/engine.js';
import {parseLoop} from '../loop/definition.js';
import {appendEvent} from '../store/ledger.js';
import {
  CODE_LANGUAGES,
  codeRefs,
  codeSymbols,
  indexedFiles,
} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {packageFolders, type RefreshResult} from './codemap.js';
import {coverageNotes} from './describe.js';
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

  it('does not index what lilcaddie writes for editors in .lilcaddie/schema', async () => {
    // Arrange
    writeFixture(root, 'src/a.ts', 'export {};\n');
    writeFixture(
      root,
      '.lilcaddie/schema/loop.d.ts',
      'export declare function hidden(): void;\n'
    );

    // Act
    const result = await engine.refreshCodeMap();

    // Assert
    expect(result.files).toBe(1);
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

/** Writes the files, refreshes the map, and gives what each import of `from` leads to. */
async function linksOf(
  from: string,
  files: Readonly<Record<string, string>>
): Promise<ReadonlyArray<string | null>> {
  for (const [file, text] of Object.entries(files)) {
    writeFixture(root, file, text);
  }
  await engine.refreshCodeMap();
  return engine.fileOutline(from).imports.map(ref => ref.targetFile);
}

describe('the file a relative import in TypeScript or JavaScript leads to', () => {
  const EMPTY = 'export {};\n';

  it.each([
    ['./types', ['src/types.d.ts'], 'src/types.d.ts'],
    ['./types.mjs', ['src/types.d.mts'], 'src/types.d.mts'],
    ['./types.cjs', ['src/types.d.cts'], 'src/types.d.cts'],
    ['./types.mjs', ['src/types.d.mts', 'src/types.d.ts'], 'src/types.d.mts'],
    ['./types.cjs', ['src/types.d.cts', 'src/types.d.ts'], 'src/types.d.cts'],
    ['./types', ['src/types.d.ts', 'src/types.ts'], 'src/types.ts'],
    ['./job?worker', ['src/job.ts'], 'src/job.ts'],
    ['./job.js?worker&inline', ['src/job.ts'], 'src/job.ts'],
    ['./job#part', ['src/job.ts'], 'src/job.ts'],
    ['./Button', ['src/Button.ios.tsx'], null],
  ])('%s, beside %j, is %s', async (written, beside, expected) => {
    // Arrange
    const files = Object.fromEntries(beside.map(file => [file, EMPTY]));

    // Act
    const links = await linksOf('src/main.ts', {
      ...files,
      'src/main.ts': `import x from '${written}';\n`,
    });

    // Assert
    expect(links).toEqual([expected]);
  });

  it.each([
    ['./main.js', 'lib/main.js'],
    ['src/start', 'lib/src/start.js'],
  ])(
    'is, for a folder, what its package.json names as main: %s',
    async (main, expected) => {
      // Arrange
      const files = {
        'lib/package.json': JSON.stringify({main}),
        'lib/main.js': EMPTY,
        'lib/src/start.js': EMPTY,
      };

      // Act
      const links = await linksOf('web/a.js', {
        ...files,
        'web/a.js': "require('../lib');\n",
      });

      // Assert
      expect(links).toEqual([expected]);
    }
  );

  it.each(['./', '.'])(
    'is the index of a folder whose main names the folder itself: %j',
    async main => {
      // Arrange
      const files = {
        'lib/package.json': JSON.stringify({main}),
        'lib/index.js': EMPTY,
        'lib.js': EMPTY,
      };

      // Act
      const links = await linksOf('web/a.js', {
        ...files,
        'web/a.js': "require('../lib/');\n",
      });

      // Assert
      expect(links).toEqual(['lib/index.js']);
    }
  );

  it('is found where the import is written as require or in backticks', async () => {
    // Arrange
    const files = {'src/job.ts': EMPTY};

    // Act
    const links = await linksOf('src/main.ts', {
      ...files,
      'src/main.ts':
        "import j = require('./job');\nconst k = await import(`./job`);\nexport {j, k};\n",
    });

    // Assert
    expect(links).toEqual(['src/job.ts', 'src/job.ts']);
  });
});

describe('an import that leads to the file it stands in', () => {
  it('is no connection, so the file is not said to import itself', async () => {
    // Arrange
    writeFixture(root, 'src/a.ts', "import * as own from './a';\n");

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(engine.fileOutline('src/a.ts').importedBy).toEqual([]);
  });
});

describe('an import in Rust from a module that is written inside the file', () => {
  it.each([
    [
      'super is the file, not the one beside it',
      'use super::parse;',
      ['src/parse.rs'],
      null,
    ],
    [
      'super of super is the module that the file is in',
      'use super::super::lexer::next;',
      ['src/lexer.rs'],
      'src/lexer.rs',
    ],
    [
      'self is the module itself',
      'use self::fixtures::ORDER;',
      ['src/parser/tests/fixtures.rs', 'src/parser/fixtures.rs'],
      'src/parser/tests/fixtures.rs',
    ],
    [
      'crate is the crate',
      'use crate::lexer::next;',
      ['src/lexer.rs'],
      'src/lexer.rs',
    ],
    [
      'a module declared in it is, in the folder of that name',
      'mod helper;',
      ['src/parser/tests/helper.rs', 'src/parser/helper.rs'],
      'src/parser/tests/helper.rs',
    ],
  ])('leads where %s: %s', async (_, use, there, expected) => {
    // Arrange
    const files = Object.fromEntries(there.map(file => [file, '\n']));

    // Act
    const links = await linksOf('src/parser.rs', {
      ...files,
      'src/lib.rs': '\n',
      'src/parser.rs': `pub fn parse() {}\nmod tests {\n  ${use}\n}\n`,
    });

    // Assert
    expect(links).toEqual([expected]);
  });
});

describe('an import of a path in a package that says what it exports', () => {
  const KIT = {
    'packages/kit/package.json': JSON.stringify({
      name: 'kit',
      exports: {
        '.': './dist/index.js',
        './utils': './src/helpers/utils.js',
        './gone': './src/moved/gone.js',
      },
    }),
    'packages/kit/src/index.js': 'export {};\n',
    'packages/kit/src/utils.js': 'export {};\n',
    'packages/kit/src/helpers/utils.js': 'export {};\n',
    'packages/kit/src/gone.js': 'export {};\n',
    'packages/kit/src/other.js': 'export {};\n',
  };

  it.each([
    ['kit/utils', 'packages/kit/src/helpers/utils.js'],
    ['kit/gone', null],
    ['kit/other', null],
    ['kit', 'packages/kit/src/index.js'],
  ])(
    'leads to the file named there, and to none by a guess: %s, %s',
    async (written, expected) => {
      // Arrange
      const files = KIT;

      // Act
      const links = await linksOf('web/a.js', {
        ...files,
        'web/a.js': `import '${written}';\n`,
      });

      // Assert
      expect(links).toEqual([expected]);
    }
  );
});

describe('a module that a Python script imports by its name alone', () => {
  it.each([
    [['utils.py', 'svc/utils.py'], null],
    [['src/utils.py', 'svc/utils.py'], null],
    [['svc/utils.py'], 'svc/utils.py'],
    [['utils.py'], 'utils.py'],
  ])(
    'is none where it could be the one beside the script or another: %j, %s',
    async (modules, expected) => {
      // Arrange
      const files = Object.fromEntries(modules.map(file => [file, 'x = 1\n']));

      // Act
      const links = await linksOf('svc/main.py', {
        ...files,
        'svc/main.py': 'from utils import x\n',
      });

      // Assert
      expect(links).toEqual([expected]);
    }
  );
});

describe('the folders of the packages that were found', () => {
  it('are not known from a record made before they were kept, until the next refresh', async () => {
    // Arrange
    writeFixture(root, 'package.json', {name: 'shop'});
    writeFixture(root, 'website/package.json', {name: 'website'});
    writeFixture(root, 'packages/api/package.json', {name: 'api'});
    writeFixture(root, 'src/a.ts', 'export {};\n');
    await engine.refreshCodeMap();
    const [last] = engine.queryLedger({kind: 'index.refreshed'}).events;
    const older = Object.fromEntries(
      Object.entries(last?.payload ?? {}).filter(
        ([field]) => field !== 'packageFolders'
      )
    );
    store.write(tx =>
      appendEvent(tx, {actor: 'test', kind: 'index.refreshed', payload: older})
    );

    // Act
    const before = packageFolders(store.db);
    await engine.refreshCodeMap();
    const after = packageFolders(store.db);

    // Assert
    expect(before).toBeNull();
    expect(after).toEqual(['.', 'packages/api', 'website']);
  });
});

describe('a module that comes with Python', () => {
  it.each([
    ['logging', 'utils/logging.py', 'utils/foo.py', null],
    ['logging.handlers', 'svc/logging/handlers.py', 'svc/main.py', null],
    ['types', 'tools/types.py', 'tools/gen/run.py', null],
    ['types', 'src/types.py', 'main.py', null],
    ['time', 'backend/time.py', 'backend/api/main.py', null],
    ['time', 'time.py', 'main.py', null],
    ['logging', 'logging.py', 'main.py', null],
    ['.logging', 'utils/logging.py', 'utils/foo.py', 'utils/logging.py'],
    ['queue', 'queue.py', 'services/api/main.py', null],
    ['queue', 'queue.py', 'main.py', null],
    ['queue', 'queue.pyi', 'main.py', null],
    ['math', 'math.py', 'main.py', null],
    ['encodings', 'encodings/__init__.py', 'main.py', null],
    ['http.client', 'http/client.py', 'main.py', null],
    ['io', 'io.py', 'main.py', null],
    ['os', 'os.py', 'main.py', null],
    ['os.path', 'os/path.py', 'main.py', null],
    ['abc', 'abc.py', 'main.py', null],
  ])(
    'is taken for a file of its name only by a relative import, since which one Python loads is not known here: %s, with %s, in %s',
    async (module, file, importer, expected) => {
      // Arrange
      const files = {
        [file]: 'x = 1\n',
        [importer]: `from ${module} import x\n`,
      };

      // Act
      const links = await linksOf(importer, files);

      // Assert
      expect(links).toEqual([expected]);
    }
  );
});

describe('a module inside a package that has the name of one that comes with Python', () => {
  it.each(['__init__.py', '__init__.pyi', 'server.py'])(
    'is not taken for the file here, whatever the folder at the top holds: %s',
    async beside => {
      // Arrange
      const files = {
        [`http/${beside}`]: '',
        'http/client.py': 'x = 1\n',
        'main.py': 'from http.client import x\n',
      };

      // Act
      const links = await linksOf('main.py', files);

      // Assert
      expect(links).toEqual([null]);
    }
  );
});

describe('a package of Python', () => {
  it.each([
    ['is not the top of the application', '__init__.py', 'kit.py', 'kit.py'],
    [
      'is a folder with an __init__.pyi',
      'svc/__init__.pyi',
      'svc/kit.py',
      null,
    ],
    ['is a folder with an __init__.py', 'svc/__init__.py', 'svc/kit.py', null],
  ])(
    '%s, for a bare name that is looked for in it',
    async (_, marker, module, expected) => {
      // Arrange
      const files = {
        [marker]: '',
        [module]: 'x = 1\n',
        'svc/main.py': 'from kit import x\n',
      };

      // Act
      const links = await linksOf('svc/main.py', files);

      // Assert
      expect(links).toEqual([expected]);
    }
  );
});

describe('a path in a page that begins with a slash', () => {
  const WEB = {'packages/web/package.json': '{"name": "web"}'};

  it.each([
    ['its package', 'src/main.ts', ['packages/web/src/main.ts'], 0],
    [
      'the public folder of its package',
      'main.js',
      ['packages/web/public/main.js'],
      0,
    ],
    ['its own folder', 'main.js', ['packages/web/pages/main.js'], 0],
    [
      'none of two that fit',
      'main.js',
      ['packages/web/main.js', 'packages/web/public/main.js'],
      null,
    ],
    ['no file outside its package', 'main.js', ['main.js'], null],
  ])('is looked for in %s', async (_, written, scripts, found) => {
    // Arrange
    const files = Object.fromEntries(
      scripts.map(file => [file, 'export {};\n'])
    );

    // Act
    const links = await linksOf('packages/web/pages/index.html', {
      ...WEB,
      // The page is a file for the map to read, and no browser is given it.
      // nosemgrep: javascript.lang.security.audit.unknown-value-with-script-tag.unknown-value-with-script-tag
      ...files,
      'packages/web/pages/index.html': `<script src="/${written}"></script>\n`,
    });

    // Assert
    expect(links).toEqual([found === null ? null : scripts[found]]);
  });
});

describe('what a refresh says of the files it does not read', () => {
  const newest = (): unknown =>
    engine.queryLedger({kind: 'index.refreshed'}).events.at(-1)?.payload;

  it('is how many there are of each kind that can import source, and that none is past the limit', async () => {
    // Arrange
    writeFixture(root, 'src/a.ts', 'export {};\n');
    writeFixture(root, 'src/App.vue', '');
    writeFixture(root, 'src/Page.vue', '');
    writeFixture(root, 'docs/a.mdx', '');
    writeFixture(root, 'README.md', '');

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(newest()).toMatchObject({
      unread: {'.mdx': 1, '.vue': 2},
      overLimit: 0,
    });
  });

  it('is recorded where only such a file was added', async () => {
    // Arrange
    writeFixture(root, 'src/a.ts', 'export {};\n');
    await engine.refreshCodeMap();
    writeFixture(root, 'src/App.vue', '');

    // Act
    const refreshed = await engine.refreshCodeMap();

    // Assert
    expect(refreshed.eventSeq).not.toBeNull();
    expect(newest()).toMatchObject({unread: {'.vue': 1}});
  });

  it('is recorded where only such a file is gone', async () => {
    // Arrange
    writeFixture(root, 'src/a.ts', 'export {};\n');
    writeFixture(root, 'src/App.vue', '');
    await engine.refreshCodeMap();
    fs.rmSync(path.join(root, 'src/App.vue'));

    // Act
    const refreshed = await engine.refreshCodeMap();

    // Assert
    expect(refreshed.eventSeq).not.toBeNull();
    expect(newest()).toHaveProperty('unread', {});
  });

  it('is not one that git still lists and that is gone', async () => {
    // Arrange
    writeFixture(root, 'src/a.ts', 'export {};\n');
    writeFixture(root, 'src/App.vue', '');
    execFileSync('git', ['init', '-q'], {cwd: root, stdio: 'ignore'});
    execFileSync('git', ['add', 'src'], {cwd: root, stdio: 'ignore'});
    fs.rmSync(path.join(root, 'src/App.vue'));

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(newest()).toHaveProperty('unread', {});
  });

  it('is not recorded again while it stays the same', async () => {
    // Arrange
    writeFixture(root, 'src/a.ts', 'export {};\n');
    writeFixture(root, 'src/App.vue', '');
    await engine.refreshCodeMap();

    // Act
    const refreshed = await engine.refreshCodeMap();

    // Assert
    expect(refreshed.eventSeq).toBeNull();
  });

  it.each([
    [50_000, 0],
    [50_001, 1],
  ])(
    'counts those past the first 50,000: of %i, %i',
    async (listed, overLimit) => {
      // Arrange
      // Git lists what its index holds, so the files need not be on disk.
      const blob = 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391';
      writeFixture(root, 'a.ts', 'export {};\n');
      execFileSync('git', ['init', '-q'], {cwd: root, stdio: 'ignore'});
      execFileSync('git', ['update-index', '--index-info'], {
        cwd: root,
        input: Array.from(
          {length: listed - 1},
          (_, at) => `100644 ${blob}\tz/f${at}.ts\n`
        ).join(''),
      });

      // Act
      await engine.refreshCodeMap();

      // Assert
      expect(newest()).toMatchObject({files: 1, overLimit});
    }
  );
});

describe('the file that a package names under one key of its exports', () => {
  const U = './src/u.ts';
  const TYPES = './src/u.d.ts';

  it.each([
    ['the source, not its types', {types: TYPES, import: U}, [TYPES, U], U],
    [
      'the source, where the paths are nested',
      {import: {types: TYPES, default: U}},
      [TYPES, U],
      U,
    ],
    [
      'none, where it can be one source or another',
      {import: './src/b.ts', require: './src/a.ts'},
      ['./src/a.ts', './src/b.ts'],
      null,
    ],
    [
      'the second, where the first is not there',
      {import: './src/b.ts', require: './src/a.ts'},
      ['./src/a.ts'],
      './src/a.ts',
    ],
    [
      'none, where only its types are there',
      {types: TYPES, import: U},
      [TYPES],
      null,
    ],
    ['the source of built output', './dist/u.js', [U], U],
    [
      'the source of built output, not its types',
      {types: './dist/u.d.ts', import: './dist/u.js'},
      [TYPES, U],
      U,
    ],
  ])('is %s', async (_, exported, there, expected) => {
    // Arrange
    const inKit = (file: string) => `packages/kit/${file.slice(2)}`;
    const files = Object.fromEntries(
      there.map(file => [inKit(file), 'export {};\n'])
    );

    // Act
    const links = await linksOf('web/a.js', {
      ...files,
      'packages/kit/package.json': JSON.stringify({
        name: 'kit',
        exports: {'./utils': exported},
      }),
      'web/a.js': "import 'kit/utils';\n",
    });

    // Assert
    expect(links).toEqual([expected === null ? null : inKit(expected)]);
  });

  it.each([
    [10, 'packages/kit/src/u.ts'],
    [11, null],
  ])(
    'is looked for through 10 conditions inside each other, and no more: %i, %s',
    async (conditions, expected) => {
      // Arrange
      let exported: unknown = U;
      for (let at = 0; at < conditions; at += 1) exported = {node: exported};

      // Act
      const links = await linksOf('web/a.js', {
        'packages/kit/package.json': JSON.stringify({
          name: 'kit',
          exports: {'./u': exported},
        }),
        'packages/kit/src/u.ts': 'export {};\n',
        'web/a.js': "import 'kit/u';\n",
      });

      // Assert
      expect(links).toEqual([expected]);
    }
  );

  it('is the source, where git holds the built file too', async () => {
    // Arrange
    execFileSync('git', ['init', '-q'], {cwd: root, stdio: 'ignore'});

    // Act
    const links = await linksOf('web/a.js', {
      'packages/kit/package.json': JSON.stringify({
        name: 'kit',
        exports: {'./u': './dist/u.js'},
      }),
      'packages/kit/dist/u.js': 'export {};\n',
      'packages/kit/src/u.ts': 'export {};\n',
      'web/a.js': "import 'kit/u';\n",
    });

    // Assert
    expect(links).toEqual(['packages/kit/src/u.ts']);
  });

  it('is none where the key is a pattern', async () => {
    // Arrange
    const exported = {'./*': './src/*.ts'};

    // Act
    const links = await linksOf('web/a.js', {
      'packages/kit/package.json': JSON.stringify({
        name: 'kit',
        exports: exported,
      }),
      'packages/kit/src/u.ts': 'export {};\n',
      'web/a.js': "import 'kit/u';\n",
    });

    // Assert
    expect(links).toEqual([null]);
  });
});

describe('a file that an older extractor indexed', () => {
  // 4 did not read `import j = require()` or a path in backticks; 5 no path in `new URL`, a mock or a reference;
  // 6 no path in `mock.module`, and an import in a module inside a file of Rust as if it stood outside it;
  // 7 no path in the `mock.module` of a test's context, and a module that comes with Python as a file of its name;
  // 8 and 9 took such a module for a file at the top.
  it.each([0, 4, 5, 6, 7, 8, 9])(
    'is read again, though it did not change: %i',
    async old => {
      // Arrange
      writeFixture(root, 'src/job.ts', 'export {};\n');
      writeFixture(root, 'src/main.ts', "import './job';\n");
      await engine.refreshCodeMap();
      store.write(tx => {
        tx.delete(codeRefs).run();
        tx.update(indexedFiles).set({extractor: old}).run();
      });

      // Act
      await engine.refreshCodeMap();

      // Assert
      expect(
        engine.fileOutline('src/main.ts').imports.map(ref => ref.targetFile)
      ).toEqual(['src/job.ts']);
    }
  );
});

describe('a file that takes too long to read', () => {
  // Without a limit each takes from half a minute to hours.
  it.each([
    ['src/deep.ts', '{'.repeat(200_000)],
    ['web/deep.html', '<!--'.repeat(20_000)],
    ['src/Deep.java', '-->'.repeat(20_000)],
  ])(
    'is left unread, holds nothing else up, and is not tried again until it changes: %s',
    async (file, text) => {
      // Arrange
      writeFixture(root, file, text);
      writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
      const began = performance.now();

      // Act
      await engine.refreshCodeMap();
      const first = performance.now();
      const again = await engine.refreshCodeMap();
      const second = performance.now();

      // Assert
      expect(first - began).toBeLessThan(15_000);
      expect(second - first).toBeLessThan(2_000);
      expect(again).toMatchObject({files: 2, changed: 0, unchanged: 2});
      expect(engine.fileOutline(file).file?.parsed).toBe(false);
      expect(engine.searchSymbols({query: 'alpha'}).map(s => s.file)).toEqual([
        'src/a.ts',
      ]);
    }
  );

  /** Has the index hold a file as one that was stopped, though it is quickly read. */
  function holdAsStopped(file: string): void {
    const {size, mtimeMs} = fs.statSync(path.join(root, file));
    store.write(tx => {
      tx.update(indexedFiles)
        .set({parsed: false, sha256: sha256(`stopped:${size}:${mtimeMs}`)})
        .where(eq(indexedFiles.path, file))
        .run();
      tx.delete(codeSymbols).run();
    });
  }

  it.each([
    ['is not tried again by an ordinary refresh', false, []],
    ['is tried again by a full one', true, ['src/a.ts']],
  ])('%s', async (_, full, found) => {
    // Arrange
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    await engine.refreshCodeMap();
    holdAsStopped('src/a.ts');

    // Act
    await engine.refreshCodeMap({full});

    // Assert
    expect(engine.searchSymbols({query: 'alpha'}).map(s => s.file)).toEqual(
      found
    );
  });

  it('is counted, as one of more than 1 MB is, and named where an answer may miss something', async () => {
    // Arrange
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');
    await engine.refreshCodeMap();
    holdAsStopped('src/a.ts');
    writeFixture(root, 'src/big.ts', `// ${'x'.repeat(1_000_000)}\n`);

    // Act
    const first = await engine.refreshCodeMap();
    const second = await engine.refreshCodeMap();

    // Assert
    const notes = [
      '',
      'Note: 1 source file of more than 1 MB was left unread, so what is defined and used there is missing here.',
      'Note: 1 source file was left unread for taking too long or being nested too deeply, so what is defined and used there is missing here.',
    ];
    expect([first, second].map(coverageNotes)).toEqual([notes, notes]);
  });

  it('is counted no more once it is removed, or changes to one that is read', async () => {
    // Arrange
    const large = `// ${'x'.repeat(1_000_000)}\n`;
    for (const file of ['src/a.ts', 'src/b.ts']) {
      writeFixture(root, file, 'export {};\n');
    }
    await engine.refreshCodeMap();
    holdAsStopped('src/a.ts');
    writeFixture(root, 'src/c.ts', large);
    writeFixture(root, 'src/d.ts', large);
    const before = await engine.refreshCodeMap();

    // Act
    fs.rmSync(path.join(root, 'src/c.ts'));
    const without = await engine.refreshCodeMap();
    writeFixture(root, 'src/a.ts', 'export const a = 1;\n');
    writeFixture(root, 'src/d.ts', 'export const d = 1;\n');
    const mended = await engine.refreshCodeMap();

    // Assert
    expect([before, without, mended]).toMatchObject([
      {tooLarge: 2, stopped: 1},
      {tooLarge: 1, stopped: 1},
      {tooLarge: 0, stopped: 0},
    ]);
  });

  it('is named by the number of them where there are more', () => {
    // Arrange
    const refreshed = {
      files: 5,
      added: 0,
      changed: 0,
      removed: 0,
      unchanged: 5,
      unavailable: [],
      overLimit: 0,
      tooLarge: 2,
      stopped: 3,
      eventSeq: null,
    };

    // Act
    const notes = coverageNotes(refreshed);

    // Assert
    expect(notes).toEqual([
      '',
      'Note: 2 source files of more than 1 MB were left unread, so what is defined and used there is missing here.',
      'Note: 3 source files were left unread for taking too long or being nested too deeply, so what is defined and used there is missing here.',
    ]);
  });

  it('is named by the refresh that stopped it', async () => {
    // Arrange
    writeFixture(root, 'src/deep.ts', '{'.repeat(200_000));

    // Act
    const refreshed = await engine.refreshCodeMap();

    // Assert
    expect(coverageNotes(refreshed)).toEqual([
      '',
      'Note: 1 source file was left unread for taking too long or being nested too deeply, so what is defined and used there is missing here.',
    ]);
  });

  it('is read once it changes to one that does not', async () => {
    // Arrange
    writeFixture(root, 'src/a.ts', '{'.repeat(200_000));
    await engine.refreshCodeMap();
    writeFixture(root, 'src/a.ts', 'export function alpha() {}\n');

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(engine.searchSymbols({query: 'alpha'}).map(s => s.file)).toEqual([
      'src/a.ts',
    ]);
  });
});

describe('a file whose grammar was missing', () => {
  it('is read by the next refresh once the grammar is there', async () => {
    // Arrange
    writeFixture(root, 'src/A.kt', 'class Alpha\n');
    writeFixture(root, 'src/Big.kt', `// ${'x'.repeat(1_000_000)}\n`);
    writeFixture(root, 'src/b.ts', 'export {};\n');
    const exists = nodeFs.existsSync;
    const missing = vi
      .spyOn(nodeFs, 'existsSync')
      .mockImplementation(
        file => !String(file).endsWith('kotlin.wasm') && exists(file)
      );
    syncBuiltinESMExports();
    let without: RefreshResult;
    try {
      without = await engine.refreshCodeMap();
    } finally {
      missing.mockRestore();
      syncBuiltinESMExports();
    }

    // Act
    const there = await engine.refreshCodeMap();

    // Assert
    expect([without, there]).toMatchObject([
      {unavailable: ['kotlin'], tooLarge: 0},
      {unavailable: [], tooLarge: 1},
    ]);
    expect(engine.searchSymbols({query: 'Alpha'}).map(s => s.file)).toEqual([
      'src/A.kt',
    ]);
  });
});

describe('a connection that an older extractor made and this one does not', () => {
  it('is gone after a refresh, though no file changed', async () => {
    // Arrange
    writeFixture(root, 'main.py', 'import queue\n');
    writeFixture(root, 'queue.py', 'a = 1\n');
    await engine.refreshCodeMap();
    store.write(tx => {
      tx.update(codeRefs).set({targetFile: 'queue.py'}).run();
      tx.update(indexedFiles).set({extractor: 9}).run();
    });

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(
      engine.fileOutline('main.py').imports.map(ref => ref.targetFile)
    ).toEqual([null]);
  });
});

describe('an import whose meaning a manifest changes, though no source did', () => {
  const KIT = 'packages/kit/package.json';
  const kit = (exported: string): string =>
    JSON.stringify({name: 'kit', exports: {'./u': exported}});
  const SOURCE = {
    'package.json': '{"name": "root", "workspaces": ["packages/*"]}',
    'packages/kit/src/a.ts': 'export {};\n',
    'packages/kit/src/b.ts': 'export {};\n',
    'old/kit/src/a.ts': 'export {};\n',
    'packages/web/package.json': '{"name": "web"}',
    'packages/web/w.ts': "import 'kit/u';\n",
  };

  it('is not worked out again, and no event is written, while no manifest changes', async () => {
    // Arrange
    await linksOf('packages/web/w.ts', {...SOURCE, [KIT]: kit('./src/a.ts')});

    // Act
    const again = await engine.refreshCodeMap();

    // Assert
    expect(again.eventSeq).toBeNull();
    expect(engine.queryLedger({kind: 'index.refreshed'}).events).toHaveLength(
      1
    );
  });

  it.each([
    [
      'its package names another file',
      {[KIT]: kit('./src/a.ts')},
      {[KIT]: kit('./src/b.ts')},
      'packages/kit/src/b.ts',
    ],
    [
      'its package gets a manifest',
      {},
      {[KIT]: kit('./src/a.ts')},
      'packages/kit/src/a.ts',
    ],
    [
      'its package gets another name',
      {[KIT]: kit('./src/a.ts')},
      {[KIT]: '{"name": "kit-2"}'},
      null,
    ],
    [
      'the workspace gets other members',
      {
        'package.json': '{"name": "root", "workspaces": ["old/*"]}',
        [KIT]: kit('./src/a.ts'),
        'old/kit/package.json': kit('./src/a.ts'),
      },
      {'package.json': '{"name": "root", "workspaces": ["packages/*"]}'},
      'packages/kit/src/a.ts',
    ],
  ])(
    'leads where that manifest says once it is indexed again: %s',
    async (_, before, after, expected) => {
      // Arrange
      await linksOf('packages/web/w.ts', {...SOURCE, ...before});

      // Act
      const links = await linksOf('packages/web/w.ts', after);

      // Assert
      expect(links).toEqual([expected]);
    }
  );
});
