import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import {allowLongTests} from '@lilcaddie/testing';

import {CODE_LANGUAGES, type CodeLanguage} from '../store/schema.js';
import {canParse, loadExtractor, type Extractor} from './extract.js';
import {languageOf} from './languages.js';

allowLongTests();

let extractor: Extractor;

beforeAll(async () => {
  extractor = await loadExtractor(new Set(CODE_LANGUAGES));
});

afterAll(() => {
  extractor.close();
});

function symbolsOf(language: CodeLanguage, source: string): string[] {
  return (extractor.extract(language, source)?.symbols ?? []).map(
    symbol =>
      `${symbol.kind} ${symbol.container === null ? '' : `${symbol.container}.`}${symbol.name}`
  );
}

function refsOf(language: CodeLanguage, source: string): string[] {
  return (extractor.extract(language, source)?.refs ?? []).map(
    ref =>
      `${ref.relation} ${ref.fromSymbol === null ? '' : `${ref.fromSymbol}>`}${ref.target}`
  );
}

describe('languageOf', () => {
  it('reads the language from the extension, whatever its case', () => {
    expect(languageOf('src/a.ts')).toBe('typescript');
    expect(languageOf('src/A.TSX')).toBe('tsx');
    expect(languageOf('app/Main.kt')).toBe('kotlin');
    expect(languageOf('Program.cs')).toBe('csharp');
    expect(languageOf('src/lib.rs')).toBe('rust');
    expect(languageOf('src/main.zig')).toBe('zig');
    expect(languageOf('index.htm')).toBe('html');
    expect(languageOf('app/models.py')).toBe('python');
    expect(languageOf('stubs/models.pyi')).toBe('python');
    expect(languageOf('cmd/server/main.go')).toBe('go');
  });

  it('returns null for a file it does not index, including one with no extension', () => {
    expect(languageOf('README.md')).toBeNull();
    expect(languageOf('some.dir/Makefile')).toBeNull();
  });
});

describe('loadExtractor', () => {
  it('reports a language with no grammar as unavailable instead of failing the rest', () => {
    for (const language of CODE_LANGUAGES) {
      expect(extractor.unavailable.includes(language)).toBe(
        !canParse(language)
      );
    }
    expect(canParse('typescript')).toBe(true);
  });

  it('returns null, not an empty result, for a language it cannot parse', () => {
    for (const language of extractor.unavailable) {
      expect(extractor.extract(language, 'class A')).toBeNull();
    }
  });
});

describe('extract', () => {
  it('finds TypeScript definitions with their containers', () => {
    const source = [
      'export const LIMIT = 5;',
      'export interface Shape { area(): number }',
      'export type Id = string;',
      'export enum Colour { Red }',
      'export abstract class Base {}',
      'export class Circle extends Base implements Shape {',
      '  area(): number { return compute(this.r); }',
      '}',
      'export function compute(r: number) { return r; }',
      'export const twice = (n: number) => compute(n) * 2;',
    ].join('\n');
    expect(symbolsOf('typescript', source)).toEqual([
      'variable LIMIT',
      'interface Shape',
      'type Id',
      'enum Colour',
      'class Base',
      'class Circle',
      'method Circle.area',
      'function compute',
      'function twice',
    ]);
  });

  it('finds TypeScript imports, supertypes and calls, and where each call is made', () => {
    const source = [
      "import {open} from './store.js';",
      "export * from './types.js';",
      "const lazy = () => import('./lazy.js');",
      'class Circle extends Base implements Shape {',
      '  area() { return this.maths.square(open()); }',
      '}',
      'new Circle();',
    ].join('\n');
    expect(refsOf('typescript', source)).toEqual([
      'imports ./store.js',
      'imports ./types.js',
      'imports lazy>./lazy.js',
      'inherits Circle>Base',
      'inherits Circle>Shape',
      'calls area>square',
      'calls area>open',
      'calls Circle',
    ]);
  });

  it('parses JSX in a .tsx file', () => {
    expect(
      symbolsOf('tsx', 'export const App = () => <Main title="x" />;')
    ).toEqual(['function App']);
  });

  it('finds JavaScript classes, require() and inheritance, and does not list a required module as a definition', () => {
    const source = [
      "const fs = require('node:fs');",
      'class Reader extends Base { read() { return fs.readFileSync(p); } }',
      'function main() { new Reader().read(); }',
    ].join('\n');
    expect(symbolsOf('javascript', source)).toEqual([
      'class Reader',
      'method Reader.read',
      'function main',
    ]);
    expect(refsOf('javascript', source)).toEqual([
      'calls require',
      'imports node:fs',
      'inherits Reader>Base',
      'calls read>readFileSync',
      'calls main>Reader',
      'calls main>read',
    ]);
  });

  it('finds Java types, members, imports and supertypes', () => {
    const source = [
      'package com.acme.shop;',
      'import com.acme.core.Money;',
      'import static com.acme.core.Maths.round;',
      'public class Cart extends Basket<Item> implements Priced, Closeable {',
      '  public Cart() { super(); }',
      '  Money total() { return round(sum(items)); }',
      '  interface Listener {}',
      '  enum State { OPEN }',
      '}',
      'record Item(String name) {}',
    ].join('\n');
    expect(symbolsOf('java', source)).toEqual([
      'namespace com.acme.shop',
      'class Cart',
      'method Cart.Cart',
      'method Cart.total',
      'interface Cart.Listener',
      'enum Cart.State',
      'class Item',
    ]);
    expect(refsOf('java', source)).toEqual([
      'imports com.acme.core.Money',
      'imports com.acme.core.Maths.round',
      'inherits Cart>Basket',
      'inherits Cart>Priced',
      'inherits Cart>Closeable',
      'calls total>round',
      'calls total>sum',
    ]);
  });

  it('finds Kotlin types, members, imports and supertypes', () => {
    const source = [
      'package com.acme.shop',
      '',
      'import com.acme.core.Money',
      'import com.acme.core.Maths.round as roundIt',
      '',
      'const val LIMIT = 5',
      '',
      'interface Priced {',
      '    fun total(): Money',
      '}',
      '',
      'open class Cart(val items: List<Item>) : Basket<Item>(), Priced {',
      '    override fun total(): Money {',
      '        return roundIt(items.sum())',
      '    }',
      '}',
      '',
      'data class Item(val name: String)',
      'enum class State { OPEN, CLOSED }',
      'object Registry {',
      '    fun find(id: String) = lookup(id)',
      '}',
      'typealias Id = String',
      'fun main() {',
      '    Cart(listOf()).total()',
      '}',
    ].join('\n');
    expect(symbolsOf('kotlin', source)).toEqual([
      'namespace com.acme.shop',
      'variable LIMIT',
      'interface Priced',
      'method Priced.total',
      'class Cart',
      'method Cart.total',
      'class Item',
      'enum State',
      'class Registry',
      'method Registry.find',
      'type Id',
      'function main',
    ]);
    expect(refsOf('kotlin', source)).toEqual([
      'imports com.acme.core.Money',
      'imports com.acme.core.Maths.round',
      'inherits Cart>Basket',
      'inherits Cart>Priced',
      'calls total>roundIt',
      'calls total>sum',
      'calls find>lookup',
      'calls main>Cart',
      'calls main>listOf',
      'calls main>total',
    ]);
  });

  it('finds C# types, members, usings and base types', () => {
    const source = [
      'using System.Linq;',
      'namespace Acme.Shop {',
      '  public class Cart : Basket<Item>, IPriced {',
      '    public Cart() {}',
      '    decimal Total() { return Maths.Round(Sum(items)); }',
      '  }',
      '  public interface IPriced {}',
      '  public struct Money {}',
      '  public enum State { Open }',
      '  public record Item(string Name);',
      '}',
    ].join('\n');
    expect(symbolsOf('csharp', source)).toEqual([
      'namespace Acme.Shop',
      'class Acme.Shop.Cart',
      'method Cart.Cart',
      'method Cart.Total',
      'interface Acme.Shop.IPriced',
      'struct Acme.Shop.Money',
      'enum Acme.Shop.State',
      'class Acme.Shop.Item',
    ]);
    expect(refsOf('csharp', source)).toEqual([
      'imports System.Linq',
      'inherits Cart>Basket',
      'inherits Cart>IPriced',
      'calls Total>Round',
      'calls Total>Sum',
    ]);
  });

  it('finds Rust items, module declarations, uses and trait implementations', () => {
    const source = [
      'use crate::store::Store;',
      'mod parser;',
      'pub struct Cart { items: Vec<Item> }',
      'pub enum State { Open }',
      'pub trait Priced: Named { fn total(&self) -> u32; }',
      'impl Priced for Cart {',
      '  fn total(&self) -> u32 { round(self.sum()) }',
      '}',
      'pub fn round(n: u32) -> u32 { n }',
      'pub const LIMIT: u32 = 5;',
      'mod inner { pub fn helper() { log!("x"); } }',
    ].join('\n');
    expect(symbolsOf('rust', source)).toEqual([
      'module parser',
      'struct Cart',
      'enum State',
      'trait Priced',
      'function Priced.total',
      'function total',
      'function round',
      'variable LIMIT',
      'module inner',
      'function inner.helper',
    ]);
    expect(refsOf('rust', source)).toEqual([
      'imports crate::store::Store',
      'imports parser>parser',
      'inherits Priced>Named',
      'inherits Priced',
      'calls total>round',
      'calls total>sum',
      'calls helper>log',
    ]);
  });

  it.each([
    ['super::parse', 'self::parse'],
    ['super::*', 'self::*'],
    ['super::{parse, Kind}', 'self::{parse, Kind}'],
    ['super::super::lexer::next', 'super::lexer::next'],
    ['self::fixtures::ORDER', 'self::tests::fixtures::ORDER'],
    ['crate::lexer::next', 'crate::lexer::next'],
    ['std::fmt', 'std::fmt'],
  ])(
    'gives an import in a module of Rust inside the file as seen from the file: %s as %s',
    (written, seen) => {
      // Arrange
      const source = `mod tests {\n  use ${written};\n}\n`;

      // Act
      const refs = extractor.extract('rust', source)?.refs;

      // Assert
      expect(refs?.map(ref => ref.target)).toEqual([seen]);
    }
  );

  it.each([
    ['super::x', 'self::outer::x'],
    ['super::super::x', 'self::x'],
    ['super::super::super::x', 'super::x'],
    ['self::x', 'self::outer::inner::x'],
  ])(
    'counts each module of Rust that an import stands in: %s as %s',
    (written, seen) => {
      // Arrange
      const source = `mod outer {\n  mod inner {\n    fn f() { use ${written}; }\n  }\n}\n`;

      // Act
      const refs = extractor.extract('rust', source)?.refs;

      // Assert
      expect(refs?.map(ref => ref.target)).toEqual([seen]);
    }
  );

  it('leaves an import of Rust outside such a module as it is written', () => {
    // Arrange
    const source =
      'mod tests { fn f() {} }\nuse super::parse;\nuse self::disk::Disk;\n';

    // Act
    const refs = extractor.extract('rust', source)?.refs;

    // Assert
    expect(refs?.map(ref => ref.target)).toEqual([
      'super::parse',
      'self::disk::Disk',
    ]);
  });

  it('finds Python classes, methods, functions, module variables, imports and bases', () => {
    const source = [
      'import os',
      'import numpy as np',
      'from app.store import Store',
      'from . import sibling',
      'from ..core.models import Base',
      'LIMIT = 5',
      'class Cart(Base, mixins.Priced):',
      '    def total(self):',
      '        local = 1',
      '        return round_up(self.sum())',
      '    @property',
      '    def size(self):',
      '        return len(self.items)',
      'def round_up(value):',
      '    return int(value)',
    ].join('\n');
    expect(symbolsOf('python', source)).toEqual([
      'variable LIMIT',
      'class Cart',
      'method Cart.total',
      'method Cart.size',
      'function round_up',
    ]);
    expect(refsOf('python', source)).toEqual([
      'imports os',
      'imports numpy',
      'imports app.store',
      'imports .',
      'imports ..core.models',
      'inherits Cart>Base',
      'inherits Cart>Priced',
      'calls total>round_up',
      'calls total>sum',
      'calls size>len',
      'calls round_up>int',
    ]);
  });

  it('finds Go packages, functions, methods, types, package variables, imports and calls', () => {
    const source = [
      'package cart',
      'import (',
      '  "fmt"',
      '  store "example.com/shop/store"',
      ')',
      'const Limit = 5',
      'var total int',
      'type Cart struct { items []Item }',
      'type Priced interface { Total() int }',
      'type ID = string',
      'func (c *Cart) Total() int { return round(c.sum()) }',
      'func round(v int) int { local := v; fmt.Println(local); return v }',
    ].join('\n');
    expect(symbolsOf('go', source)).toEqual([
      'namespace cart',
      'variable Limit',
      'variable total',
      'struct Cart',
      'interface Priced',
      'type ID',
      'method Total',
      'function round',
    ]);
    expect(refsOf('go', source)).toEqual([
      'imports fmt',
      'imports example.com/shop/store',
      'calls Total>round',
      'calls Total>sum',
      'calls round>Println',
    ]);
  });

  it('finds Zig functions, container types, imports and calls, and does not list an import as a definition', () => {
    const source = [
      'const std = @import("std");',
      'const store = @import("store.zig");',
      'pub const LIMIT: Size = 5;',
      'pub const Cart = struct {',
      '    items: u32,',
      '    pub fn total(self: Cart) u32 { return round(self.sum()); }',
      '};',
      'const State = enum { open, closed };',
      'const Value = union(enum) { a: u32 };',
      'pub fn round(n: u32) u32 { return store.helper(n); }',
    ].join('\n');
    expect(symbolsOf('zig', source)).toEqual([
      'variable LIMIT',
      'struct Cart',
      'function Cart.total',
      'enum State',
      'struct Value',
      'function round',
    ]);
    expect(refsOf('zig', source)).toEqual([
      'imports std',
      'imports store.zig',
      'calls total>round',
      'calls total>sum',
      'calls round>helper',
    ]);
  });

  it('finds HTML ids, local and remote links, and the script inside a page', () => {
    const source = [
      '<html><head>',
      '<link href="site.css">',
      '<script src="https://cdn.example/x.js"></script>',
      '</head><body>',
      '<main id="content"></main>',
      '<script>',
      'function start() { render(); }',
      '</script>',
      '</body></html>',
    ].join('\n');
    const extraction = extractor.extract('html', source);
    expect(symbolsOf('html', source)).toEqual([
      'element content',
      'function start',
    ]);
    expect(refsOf('html', source)).toEqual([
      'imports site.css',
      'imports https://cdn.example/x.js',
      'calls start>render',
    ]);
    expect(
      extraction?.symbols.find(symbol => symbol.name === 'start')?.startLine
    ).toBe(7);
  });

  it('still extracts what it can from source with a syntax error', () => {
    expect(
      symbolsOf('typescript', 'export function ok() {}\nexport class {{{')
    ).toContain('function ok');
  });

  it('reports one-based line numbers', () => {
    const extraction = extractor.extract(
      'typescript',
      '\n\nexport function third() {\n  go();\n}\n'
    );
    expect(extraction?.symbols[0]).toMatchObject({startLine: 3, endLine: 5});
    expect(extraction?.refs[0]).toMatchObject({target: 'go', line: 4});
  });
});

describe('the imports of TypeScript and JavaScript', () => {
  it.each([
    ['typescript', "import j = require('./x');", ['imports ./x']],
    ['tsx', "import j = require('./x');", ['imports ./x']],
    ['typescript', 'await import(`./x`);', ['imports ./x']],
    ['tsx', 'await import(`./x`);', ['imports ./x']],
    ['javascript', 'await import(`./x`);', ['imports ./x']],
    ['typescript', 'await import(`./x/${name}`);', []],
    ['javascript', 'await import(`${name}`);', []],
    ...(['typescript', 'tsx', 'javascript'] as const).flatMap(
      language =>
        [
          [language, "new URL('./x.js', import.meta.url);", ['imports ./x.js']],
          [language, "vi.mock('./x');", ['imports ./x']],
          [language, "vi.doMock('./x', () => ({}));", ['imports ./x']],
          [language, "await vi.importActual('./x');", ['imports ./x']],
          [language, "jest.mock('./x');", ['imports ./x']],
          [language, "jest.requireActual('./x');", ['imports ./x']],
          [language, "mock.module('./x');", ['imports ./x']],
          [language, "await mock.module('./x', f);", ['imports ./x']],
          [language, "t.mock.module('./x', {});", ['imports ./x']],
          [language, "test.context.mock.module('./x');", ['imports ./x']],
          [language, "t.mocks.module('./x');", []],
          [language, '/// <reference path="./x.d.ts" />', ['imports ./x.d.ts']],
        ] as const
    ),
    ['typescript', 'vi.mock(`./x`);', ['imports ./x']],
    ['typescript', 'mock.module(`./x`);', ['imports ./x']],
    ['typescript', "await vi.importActual<object>('./x');", ['imports ./x']],
  ] as const)(
    'are read however their path is written, unless it is put together: %s, %s, %j',
    (language, source, imports) => {
      // Arrange
      const text = `${source}\n`;

      // Act
      const refs = refsOf(language, text);

      // Assert
      expect(refs.filter(ref => ref.startsWith('imports'))).toEqual(imports);
    }
  );

  it.each([
    [
      'after the line that names its program',
      '#!/usr/bin/env node\n/// <reference path="./x.d.ts" />\n',
      ['./x.d.ts'],
    ],
    [
      'after another comment',
      '// The entry.\n/// <reference path="./x.d.ts" />\n',
      ['./x.d.ts'],
    ],
    ['below code', 'const a = 1;\n/// <reference path="./x.d.ts" />\n', []],
  ])(
    'are read from a reference only above all code, as TypeScript does: %s',
    (_, source, imports) => {
      // Arrange
      const language = 'typescript';

      // Act
      const refs = extractor.extract(language, source)?.refs;

      // Assert
      expect(refs?.map(ref => ref.target)).toEqual(imports);
    }
  );

  it('are only those that name a file, beside calls and comments that look like them', () => {
    // Arrange
    const text = [
      '/// <reference types="node" />',
      '/// <reference path="./x.d.ts" />',
      "new URL('./base', base);",
      "new URL('./x.js', import.meta.url);",
      "jest.fn('./job');",
      "vi.stubEnv('./job', '1');",
      "other.mock('./job');",
      "other.module('./job');",
      "vi.module('./job');",
      "mock.mock('./job');",
      "new Worker('./job.js');",
      "new SharedWorker('./job.js');",
      "importScripts('./job.js');",
      "/** @type {import('./job').Job} */",
      "vi.mock('./y');",
      '',
    ].join('\n');

    // Act
    const refs = refsOf('typescript', text);

    // Assert
    expect(refs.filter(ref => ref.startsWith('imports')).sort()).toEqual([
      'imports ./x.d.ts',
      'imports ./x.js',
      'imports ./y',
    ]);
  });
});

describe('many reference comments in one file', () => {
  it('are all read in the time that ordinary comments take', () => {
    // Arrange
    const source = '/// <reference path="./a.ts" />\n'.repeat(2_000);
    const began = performance.now();

    // Act
    const refs = refsOf('typescript', source);

    // Assert
    expect(performance.now() - began).toBeLessThan(3_000);
    expect(refs).toEqual(Array.from({length: 2_000}, () => 'imports ./a.ts'));
  });

  it('are read only above all code', () => {
    // Arrange
    const reference = (file: string): string =>
      `/// <reference path="./${file}" />\n`;
    const source = `#!/usr/bin/env node\n// a note\n${reference('a.ts')}let x = 1;\n${reference('b.ts')}`;

    // Act
    const refs = refsOf('typescript', source);

    // Assert
    expect(refs).toEqual(['imports ./a.ts']);
  });
});

describe('a file that is stopped for taking too long', () => {
  it('leaves nothing of itself to the next one of its language', () => {
    // Arrange
    const stopped = extractor.extract('java', '-->'.repeat(300_000));

    // Act
    const symbols = symbolsOf('java', 'class Alpha { void m() {} }');

    // Assert
    expect(stopped).toBeNull();
    expect(symbols).toEqual(['class Alpha', 'method Alpha.m']);
  });

  it('is a page, too, whose script was stopped', () => {
    // Arrange
    const page = `<a href="b.html">b</a><script>${'{'.repeat(200_000)}</script>`;

    // Act
    const extraction = extractor.extract('html', page);

    // Assert
    expect(extraction).toBeNull();
  });
});

describe('a text that is nested very deeply', () => {
  const nested = (levels: number): string =>
    `function alpha() {}\nx = ${'{a:'.repeat(levels)}1${'}'.repeat(levels)};\n`;

  it.each(['javascript', 'typescript', 'tsx'] as const)(
    'is read up to 1,000 levels, and not handed to the parser past them: %s',
    language => {
      // Arrange
      const sources = [nested(1_000), nested(1_001)];

      // Act
      const extracted = sources.map(source =>
        extractor.extract(language, source)
      );

      // Assert
      expect(extracted.map(one => one?.symbols.map(({name}) => name))).toEqual([
        ['alpha'],
        undefined,
      ]);
      expect(extracted[1]).toBeNull();
    }
  );

  it.each(['(', '[', '{'])(
    'counts each bracket that is not closed, of any kind: %s',
    bracket => {
      // Arrange
      const mixed = `x = ${`{a:${bracket}`.repeat(501)}`;

      // Act
      const extraction = extractor.extract('typescript', mixed);

      // Assert
      expect(extraction).toBeNull();
    }
  );

  it('is not one of many brackets that are closed again', () => {
    // Arrange
    const source = `${'f([{}]);\n'.repeat(5_000)}function omega() {}\n`;

    // Act
    const symbols = symbolsOf('typescript', source);

    // Assert
    expect(symbols).toEqual(['function omega']);
  });

  it('leaves the parser able to read the next file', () => {
    // Arrange
    const refused = extractor.extract('javascript', nested(60_000));

    // Act
    const symbols = symbolsOf('javascript', 'function beta() {}\n');

    // Assert
    expect(refused).toBeNull();
    expect(symbols).toEqual(['function beta']);
  });

  it('is a page, too, whose script is nested so', () => {
    // Arrange
    const page = `<a href="b.html">b</a><script>${nested(60_000)}</script>`;

    // Act
    const extraction = extractor.extract('html', page);

    // Assert
    expect(extraction).toBeNull();
  });
});

describe('a rare space', () => {
  // The grammars of C# and Kotlin go over a run of these again from each one of it.
  it.each(['csharp', 'kotlin'] as const)(
    'holds nothing up however many there are: %s',
    language => {
      // Arrange
      const rare = ['\u0085', '\u2003', '\u2028', '\u205F', '\u3000'];
      const source = `class A {}\n${rare.map(one => one.repeat(30_000)).join('')}\nclass B {}\n`;
      const began = performance.now();

      // Act
      const symbols = symbolsOf(language, source);

      // Assert
      expect(performance.now() - began).toBeLessThan(3_000);
      expect(symbols).toEqual(['class A', 'class B']);
    }
  );

  it('stays in a name that holds one', () => {
    // Arrange
    const source = 'fun `a\u2003b`() {}\n';

    // Act
    const symbols = symbolsOf('kotlin', source);

    // Assert
    expect(symbols).toEqual(['function `a\u2003b`']);
  });
});
