import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import type {CodeLanguage} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import type {AdviceCheck} from './advice.js';
import type {ArchitectureView} from './view.js';

// The one rule behind this file: an import is settled where exactly one file here fits it, or where it is known to be
// from outside. Every other import gives no connection and puts in doubt each file it could mean. A language, or a way
// to write an import, that the map learns to read gets its rows here.

allowLongTests();

/** The files of a small application, by path. */
type Files = Readonly<Record<string, string>>;

let root: string;
let store: Store;
let engine: Engine;

beforeEach(() => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-forms-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  engine = new Engine({store, root, loops: new Map()});
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

async function index(files: Files): Promise<void> {
  for (const [file, text] of Object.entries(files)) {
    writeFixture(root, file, text);
  }
  await engine.refreshCodeMap();
}

function shown(part?: string): ArchitectureView {
  const answer = engine.architectureOf(part);
  if (answer.state !== 'part') throw new Error(`answered ${answer.state}`);
  return answer;
}

/** What the map says of one file, and which checks it does not judge for the module that file is in. */
interface Said {
  readonly isCalledUnused: boolean;
  readonly doubt: ArchitectureView['doubt'];
  readonly notJudged: readonly AdviceCheck[];
}

function saidOf(file: string): Said {
  const {facts, doubt} = shown(`file:${file}`);
  return {
    isCalledUnused: facts.some(
      one => one.text === 'No file here was found to import it.'
    ),
    doubt,
    notJudged: shown(`module:${path.posix.dirname(file)}`).notJudged,
  };
}

/** The files that a file was found to import. */
const usesOf = (file: string): readonly string[] =>
  shown(`file:${file}`)
    .connections.filter(one => one.from === `file:${file}`)
    .map(one => one.to.slice('file:'.length));

const NO_DOUBT = {imports: 0, languages: [], unread: []};
const USED: Said = {isCalledUnused: false, doubt: NO_DOUBT, notJudged: []};
const UNUSED: Said = {isCalledUnused: true, doubt: NO_DOUBT, notJudged: []};

const A = 'export const a = 1;\n';
const SHOP: Files = {'package.json': '{"name": "shop"}'};
const DB = 'src/lib/db.ts';
/** Importers are named as tests, so that one row shows all three checks: `untested` looks at the imports of tests alone. */
const M = 'src/app/m.test.ts';
const from = (written: string): string =>
  `import {a} from '${written}';\nexport const b = a;\n`;

const WORKSPACE: Files = {
  'package.json': '{"name": "root", "workspaces": ["packages/*"]}',
};
const W = 'packages/w/m.test.ts';

/** A workspace with a package `c` of this manifest and these files, which the package `w` imports as `written`. */
function withC(
  written: string,
  manifest: Readonly<Record<string, unknown>>,
  files: readonly string[]
): Files {
  return {
    ...WORKSPACE,
    'packages/c/package.json': JSON.stringify({name: 'c', ...manifest}),
    ...Object.fromEntries(files.map(file => [`packages/c/${file}`, A])),
    'packages/w/package.json': '{"name": "w", "dependencies": {"c": "*"}}',
    [W]: from(written),
  };
}

interface Unsettled {
  readonly form: string;
  readonly files: Files;
  readonly importer: string;
  /** The files the import could mean. */
  readonly could: readonly string[];
  /** What the importer is still found to import. */
  readonly uses?: readonly string[];
  /** What is in doubt of each, where that is not the one import alone. */
  readonly doubt?: {
    readonly imports: number;
    readonly languages: readonly CodeLanguage[];
  };
}

const ECMASCRIPT_UNSETTLED: readonly Unsettled[] = [
  {
    form: 'a relative path that no file has, beside one like it',
    files: {...SHOP, 'src/ui/Button.ios.tsx': A, [M]: from('../ui/Button')},
    importer: M,
    could: ['src/ui/Button.ios.tsx'],
  },
  {
    form: 'a relative path into a folder that is not there',
    files: {...SHOP, [DB]: A, [M]: from('../generated/client')},
    importer: M,
    could: [DB],
  },
  {
    form: 'a relative path into a folder that holds only data',
    files: {
      ...SHOP,
      [DB]: A,
      'src/generated/schema.json': '{}',
      [M]: from('../generated/client'),
    },
    importer: M,
    could: [DB],
  },
  {
    form: 'built output that has no source of that path',
    files: {
      ...SHOP,
      'src/orders.ts': A,
      'test/m.test.ts': from('../dist/esm/orders.js'),
    },
    importer: 'test/m.test.ts',
    could: ['src/orders.ts'],
  },
  {
    form: 'built output of another package that has no source of that path',
    files: {...withC('c', {}, ['src/u.ts']), [W]: from('../c/dist/esm/u.js')},
    importer: W,
    could: ['packages/c/src/u.ts'],
  },
  {
    form: 'a folder whose main is not there, beside an index',
    files: {
      ...SHOP,
      'src/lib/package.json': '{"main": "./gone.js"}',
      'src/lib/index.js': A,
      [M]: from('../lib'),
    },
    importer: M,
    could: ['src/lib/index.js'],
  },
  ...[
    '@/lib/db',
    '~/lib/db',
    '#lib/db',
    'lib/db',
    '/src/lib/db.ts',
    'file:///srv/shop/src/lib/db.ts',
    'zod',
  ].map(written => ({
    form: `a name that no manifest lists: ${written}`,
    files: {...SHOP, [DB]: A, [M]: from(written)},
    importer: M,
    could: [DB],
  })),
  {
    form: 'a package whose exports name a file that is not there, beside an index',
    files: withC('c', {exports: {'.': './lib/gone.js'}}, ['src/index.ts']),
    importer: W,
    could: ['packages/c/src/index.ts'],
  },
  {
    form: 'a package whose main is not there, beside an index',
    files: withC('c', {main: './lib/gone.js'}, ['src/index.ts']),
    importer: W,
    could: ['packages/c/src/index.ts'],
  },
  {
    form: 'a package whose exports have no entry for its name, beside an index',
    files: withC('c', {exports: {'./u': './src/u.ts'}}, [
      'src/index.ts',
      'src/u.ts',
    ]),
    importer: W,
    could: ['packages/c/src/index.ts', 'packages/c/src/u.ts'],
  },
  {
    form: 'a package whose exports lead to one file or another by condition',
    files: withC(
      'c',
      {exports: {'.': {browser: './src/b.ts', default: './src/n.ts'}}},
      ['src/b.ts', 'src/n.ts']
    ),
    importer: W,
    could: ['packages/c/src/b.ts', 'packages/c/src/n.ts'],
  },
  {
    form: 'a path in a package that leads to one file or another by condition',
    files: withC(
      'c/u',
      {exports: {'./u': {browser: './src/b.ts', default: './src/n.ts'}}},
      ['src/b.ts', 'src/n.ts']
    ),
    importer: W,
    could: ['packages/c/src/b.ts', 'packages/c/src/n.ts'],
  },
  {
    form: 'a path that a package keeps to itself',
    files: withC('c/u', {exports: {'.': './src/index.ts', './u': null}}, [
      'src/index.ts',
      'src/u.ts',
    ]),
    importer: W,
    could: ['packages/c/src/u.ts'],
  },
  {
    form: 'a package with two folders that could hold its index',
    files: withC('c', {}, ['src/index.ts', 'lib/index.js']),
    importer: W,
    could: ['packages/c/src/index.ts', 'packages/c/lib/index.js'],
  },
  {
    form: 'a package here that holds no source',
    files: {...withC('c', {}, []), 'packages/d/src/d.ts': A},
    importer: W,
    could: ['packages/d/src/d.ts'],
  },
  {
    form: 'the name of two packages of the workspace',
    files: {
      ...withC('c', {}, ['index.ts']),
      'packages/old/package.json': '{"name": "c"}',
      'packages/old/index.ts': A,
    },
    importer: W,
    could: ['packages/c/index.ts', 'packages/old/index.ts'],
  },
  {
    form: 'the name of two packages where no workspace is declared',
    files: {
      ...withC('c', {}, ['index.ts']),
      ...SHOP,
      'packages/w/package.json': '{"name": "w"}',
      'packages/old/package.json': '{"name": "c"}',
      'packages/old/index.ts': A,
    },
    importer: W,
    could: ['packages/c/index.ts', 'packages/old/index.ts'],
  },
  ...[
    "new Worker(new URL('../gone/job.ts', import.meta.url));\n",
    "vi.mock('../gone/job');\n",
    "mock.module('../gone/job');\n",
    "jest.requireActual('../gone/job');\n",
    '/// <reference path="../gone/job.d.ts" />\n',
  ].map(source => ({
    form: `a path that no file has, written as ${source.trim()}`,
    files: {...SHOP, [DB]: A, [M]: source},
    importer: M,
    could: [DB],
  })),
  ...['.mjs', '.cjs', '.mts', '.cts'].map(extension => ({
    form: `a path without an ending, for a file that ends in ${extension} beside a folder with an index`,
    files: {
      ...SHOP,
      [`src/lib/o${extension}`]: A,
      'src/lib/o/index.js': A,
      [M]: from('../lib/o'),
    },
    importer: M,
    could: [`src/lib/o${extension}`, 'src/lib/o/index.js'],
  })),
  ...["const {a} = require('../lib/o');\n", from('../lib/o')].map(source => ({
    form: `a path in JavaScript, for a file in TypeScript beside a folder with an index in JavaScript: ${source.trim()}`,
    files: {
      ...SHOP,
      'src/lib/o.ts': A,
      'src/lib/o/index.js': A,
      'src/app/m.test.js': source,
    },
    importer: 'src/app/m.test.js',
    could: ['src/lib/o.ts', 'src/lib/o/index.js'],
  })),
  ...[
    {manifest: {types: './src/api.ts'}, named: 'src/api.ts'},
    {manifest: {typings: './src/api.ts'}, named: 'src/api.ts'},
    {manifest: {module: './src/api.js'}, named: 'src/api.js'},
    {manifest: {module: './dist/api.mjs'}, named: 'src/api.ts'},
    {manifest: {types: './dist/api.d.ts'}, named: 'src/api.ts'},
  ].map(({manifest, named}) => ({
    form: `a package without main or exports, of which another field names a file beside its index: ${JSON.stringify(manifest)}`,
    files: withC('c', manifest, [named, 'src/index.ts']),
    importer: W,
    could: [`packages/c/${named}`, 'packages/c/src/index.ts'],
  })),
  ...['types', 'typings', 'module'].map(field => ({
    form: `a folder by its path, whose own package.json names a file beside its index in ${field}`,
    files: {
      ...SHOP,
      'src/lib/package.json': JSON.stringify({[field]: './api.js'}),
      'src/lib/api.js': A,
      'src/lib/index.js': A,
      [M]: from('../lib'),
    },
    importer: M,
    could: ['src/lib/api.js', 'src/lib/index.js'],
  })),
  {
    form: 'a path that leaves its package and enters no other, beside source at the root',
    files: {
      ...withC('c', {}, ['src/u.ts']),
      'scripts/run.ts': A,
      [W]: from('../../generated/client'),
    },
    importer: W,
    could: ['packages/c/src/u.ts', 'scripts/run.ts'],
  },
  {
    form: 'a module in TypeScript that has the ending of a stylesheet before its own',
    files: {...SHOP, 'src/lib/theme.css.ts': A, [M]: from('../gone/theme.css')},
    importer: M,
    could: ['src/lib/theme.css.ts'],
  },
  {
    form: 'a name that a package of Python has, whose folder holds JavaScript too',
    files: {
      'backend/pyproject.toml': '[project]\nname = "shop"\n',
      'backend/tool.js': A,
      'web/package.json': '{"name": "web"}',
      'web/src/shop/orders.ts': A,
      'web/m.test.ts': from('shop/orders'),
    },
    importer: 'web/m.test.ts',
    could: ['web/src/shop/orders.ts'],
  },
  {
    form: 'a package whose exports name a file without ./ before it, which Node refuses',
    files: withC('c', {exports: {'.': 'src/api.ts'}}, ['src/api.ts']),
    importer: W,
    could: ['packages/c/src/api.ts'],
  },
];

const PYTHON_UNSETTLED: readonly Unsettled[] = [
  {
    form: 'a module of Python under a folder that is not the top',
    files: {
      'backend/shop/orders.py': 'a = 1\n',
      'tests/test_m.py': 'from shop.orders import a\n',
    },
    importer: 'tests/test_m.py',
    could: ['backend/shop/orders.py'],
  },
  {
    form: 'a relative module of Python that is not there',
    files: {
      'shop/orders.py': 'a = 1\n',
      'shop/test_m.py': 'from .gone import a\n',
    },
    importer: 'shop/test_m.py',
    could: ['shop/orders.py'],
  },
  {
    form: 'a relative module of Python in a folder that is not there',
    files: {
      'shop/orders.py': 'a = 1\n',
      'shop/test_m.py': 'from .generated.client import a\n',
    },
    importer: 'shop/test_m.py',
    could: ['shop/orders.py'],
  },
  {
    form: 'a name in Python that fits a file beside the script and one at the top',
    files: {
      'lib/utils.py': 'a = 1\n',
      'src/utils.py': 'a = 1\n',
      'lib/test_m.py': 'from utils import a\n',
    },
    importer: 'lib/test_m.py',
    could: ['lib/utils.py', 'src/utils.py'],
  },
  {
    form: 'a name in Python that fits only a file beside it, in a package',
    files: {
      'svc/__init__.py': '',
      'svc/utils.py': 'a = 1\n',
      'svc/test_m.py': 'from utils import a\n',
    },
    importer: 'svc/test_m.py',
    could: ['svc/utils.py'],
  },
  {
    form: 'a name in Python that fits only a file of a package above it, and is one of its own too',
    files: {
      'app/__init__.py': '',
      'app/logging.py': 'a = 1\n',
      'app/api/__init__.py': '',
      'app/api/test_m.py': 'import logging\n',
    },
    importer: 'app/api/test_m.py',
    could: ['app/logging.py'],
  },
  {
    form: 'a module that comes with Python, where a file beside it has its name',
    files: {
      'utils/logging.py': 'a = 1\n',
      'utils/test_m.py': 'import logging\n',
    },
    importer: 'utils/test_m.py',
    could: ['utils/logging.py'],
  },
  {
    form: 'a module that comes with Python, where a folder at the top has its name and is no package',
    files: {
      'http/client.py': 'a = 1\n',
      'test_m.py': 'from http.client import a\n',
    },
    importer: 'test_m.py',
    could: ['http/client.py'],
  },
  {
    form: 'a module that comes with Python, where a file at the top has its name, from a folder below',
    files: {
      'queue.py': 'a = 1\n',
      'services/test_m.py': 'from queue import a\n',
    },
    importer: 'services/test_m.py',
    could: ['queue.py'],
  },
  {
    form: 'a module that comes with Python, where a file at the top has its name, from the top',
    files: {
      'queue.py': 'a = 1\n',
      'test_m.py': 'from queue import a\n',
    },
    importer: 'test_m.py',
    could: ['queue.py'],
  },
  {
    form: 'a module that some builds of Python hold in themselves, where a file has its name',
    files: {
      'math.py': 'a = 1\n',
      'test_m.py': 'from math import a\n',
    },
    importer: 'test_m.py',
    could: ['math.py'],
  },
  {
    form: 'a name in Python that fits only a file in src, where src is a package',
    files: {
      'src/__init__.py': '',
      'src/kit.py': 'a = 1\n',
      'tools/test_m.py': 'import kit\n',
    },
    importer: 'tools/test_m.py',
    could: ['src/kit.py'],
  },
  {
    form: 'a name taken from a package of Python, which may be another in it',
    files: {
      'shop/__init__.py': '',
      'shop/orders/__init__.py': '',
      'tests/test_m.py': 'from shop import orders\n',
    },
    importer: 'tests/test_m.py',
    could: ['shop/orders/__init__.py'],
    uses: ['shop/__init__.py'],
  },
  {
    form: 'a module of Python that the folder of an application has, and the top too',
    files: {
      'common/log.py': 'a = 1\n',
      'backend/common/log.py': 'a = 1\n',
      'backend/api/test_m.py': 'from common.log import a\n',
    },
    importer: 'backend/api/test_m.py',
    could: ['common/log.py', 'backend/common/log.py'],
  },
  {
    form: 'a module of Python that src at the top has, and src of an application too',
    files: {
      'src/common/log.py': 'a = 1\n',
      'backend/src/common/log.py': 'a = 1\n',
      'backend/tests/test_m.py': 'from common.log import a\n',
    },
    importer: 'backend/tests/test_m.py',
    could: ['src/common/log.py', 'backend/src/common/log.py'],
  },
];

const ORDER_JAVA = 'package com.acme.orders;\npublic class Order {}\n';

const JVM_UNSETTLED: readonly Unsettled[] = [
  {
    form: 'a wildcard of Java',
    files: {
      'orders/Order.java': ORDER_JAVA,
      'web/ApiTest.java':
        'package com.acme.web;\nimport com.acme.orders.*;\nclass ApiTest { Order o; }\n',
    },
    importer: 'web/ApiTest.java',
    could: ['orders/Order.java'],
  },
  {
    form: 'a class that is not in the package here that it names',
    files: {
      'orders/Order.java': ORDER_JAVA,
      'web/ApiTest.java':
        'package com.acme.web;\nimport com.acme.orders.Gone;\nclass ApiTest { Gone g; }\n',
    },
    importer: 'web/ApiTest.java',
    could: ['orders/Order.java'],
  },
  {
    form: 'a class that two files declare, one of them at the path it is written with',
    files: {
      'com/acme/orders/Order.java': ORDER_JAVA,
      'stubs/Orders.java': ORDER_JAVA,
      'web/ApiTest.java':
        'package com.acme.web;\nimport com.acme.orders.Order;\nclass ApiTest { Order o; }\n',
    },
    importer: 'web/ApiTest.java',
    could: ['com/acme/orders/Order.java', 'stubs/Orders.java'],
    // They declare one package in two folders, so each can also use the other with no import.
    doubt: {imports: 1, languages: ['java']},
  },
  {
    form: 'a wildcard of Kotlin, beside a function that has the name of its package',
    files: {
      'x/a.kt': 'package com.acme\nfun orders() {}\n',
      'y/b.kt': 'package com.acme.orders\nclass Order\n',
      'z/CTest.kt':
        'package z\nimport com.acme.orders.*\nclass CTest(val o: Order)\n',
    },
    importer: 'z/CTest.kt',
    could: ['y/b.kt'],
  },
  {
    form: 'a wildcard of Java, beside a function that has the name of its package',
    files: {
      'x/a.kt': 'package com.acme\nfun orders() {}\n',
      'y/Order.java': ORDER_JAVA,
      'web/ApiTest.java':
        'package com.acme.web;\nimport com.acme.orders.*;\nclass ApiTest { Order o; }\n',
    },
    importer: 'web/ApiTest.java',
    could: ['y/Order.java'],
  },
  {
    form: 'a wildcard of Kotlin, beside a file at that path that declares no package',
    files: {
      'com/acme/orders.kt': 'fun total() = 1\n',
      'z/CTest.kt': 'package z\nimport com.acme.orders.*\nclass CTest\n',
    },
    importer: 'z/CTest.kt',
    could: ['com/acme/orders.kt'],
  },
  {
    form: 'what most often is a library of Kotlin, beside a file of its name that declares no package',
    files: {
      'lib/okio.kt': 'fun total() = 1\n',
      'web/ApiTest.kt':
        'package com.acme.web\nimport okio.Buffer\nclass ApiTest\n',
    },
    importer: 'web/ApiTest.kt',
    could: ['lib/okio.kt'],
  },
];

const PAGE = 'web/index.test.html';

const HTML_UNSETTLED: readonly Unsettled[] = [
  {
    form: 'a path from the top of the site that fits two files',
    files: {
      ...SHOP,
      'app.js': A,
      'public/app.js': A,
      'index.test.html': '<script src="/app.js"></script>\n',
    },
    importer: 'index.test.html',
    could: ['app.js', 'public/app.js'],
  },
  {
    form: 'a path in a page to a script that stands elsewhere',
    files: {
      ...SHOP,
      'src/js/app.ts': A,
      [PAGE]: '<script src="/assets/app.js"></script>\n',
    },
    importer: PAGE,
    could: ['src/js/app.ts'],
  },
  {
    form: 'a script of a page whose name no file has, as the output of a bundler',
    files: {
      ...SHOP,
      'src/main.ts': A,
      [PAGE]: '<script src="/assets/bundle.js"></script>\n',
    },
    importer: PAGE,
    could: ['src/main.ts'],
  },
  {
    form: 'a script of a page that is not there, beside a link of the same name',
    files: {
      ...SHOP,
      'src/orders.ts': A,
      [PAGE]:
        '<a href="/orders">Orders</a>\n<script src="/assets/orders.js"></script>\n',
    },
    importer: PAGE,
    could: ['src/orders.ts'],
  },
  {
    form: 'a script of a page whose base leads to another site',
    files: {
      ...SHOP,
      'web/app.js': A,
      [PAGE]:
        '<base href="https://cdn.example.com/">\n<script src="app.js"></script>\n',
    },
    importer: PAGE,
    could: ['web/app.js'],
  },
  {
    form: 'a script from the top of the site, in a page whose base leads to another site',
    files: {
      ...SHOP,
      'web/app.js': A,
      [PAGE]:
        '<base href="https://cdn.example.com/">\n<script src="/app.js"></script>\n',
    },
    importer: PAGE,
    could: ['web/app.js'],
  },
  ...[
    {
      order: 'a script and then as a link',
      text: '<script src="/assets/orders.js"></script>\n<a href="/assets/orders.js">Source</a>\n',
    },
    {
      order: 'a link and then as a script',
      text: '<a href="/assets/orders.js">Source</a>\n<script src="/assets/orders.js"></script>\n',
    },
  ].map(({order, text}) => ({
    form: `one address that is not there, in a page as ${order}`,
    files: {...SHOP, 'src/orders.ts': A, [PAGE]: text},
    importer: PAGE,
    could: ['src/orders.ts'],
  })),
];

const OTHER_UNSETTLED: readonly Unsettled[] = [
  ...['orders', 'gone.zig', '../gone/orders.zig'].map(written => ({
    form: `a module of Zig by a name or a path that no file has: ${written}`,
    files: {
      'lib/orders.zig': 'pub fn x() void {}\n',
      'src/m_test.zig': `const o = @import("${written}");\n`,
    },
    importer: 'src/m_test.zig',
    could: ['lib/orders.zig'],
  })),
  {
    form: 'a package of Go',
    files: {
      'orders/orders.go': 'package orders\nfunc X() {}\n',
      'web/web_test.go': 'package web\nimport "acme.com/shop/orders"\n',
    },
    importer: 'web/web_test.go',
    could: ['orders/orders.go'],
    doubt: {imports: 0, languages: ['go']},
  },
  {
    form: 'a namespace of C#',
    files: {
      'src/Shop/Order.cs': 'namespace Shop;\npublic class Order {}\n',
      'checks/OrderTests.cs':
        'using Shop;\nnamespace Checks;\npublic class OrderTests {}\n',
    },
    importer: 'checks/OrderTests.cs',
    could: ['src/Shop/Order.cs'],
    doubt: {imports: 0, languages: ['csharp']},
  },
  {
    form: 'a crate of the same workspace in Rust',
    files: {
      'core/src/lib.rs': 'pub fn a() {}\n',
      'web/src/tests.rs': 'use shop_core::a;\n',
    },
    importer: 'web/src/tests.rs',
    could: ['core/src/lib.rs'],
    doubt: {imports: 0, languages: ['rust']},
  },
];

/** The rows of a table, each named by its form in full: a name taken from a field is cut short. */
const byForm = <T extends {readonly form: string}>(
  rows: readonly T[]
): ReadonlyArray<readonly [form: string, row: T]> =>
  rows.map(row => [row.form, row]);

describe('an import that is not settled', () => {
  it.each(
    byForm([
      ...ECMASCRIPT_UNSETTLED,
      ...PYTHON_UNSETTLED,
      ...JVM_UNSETTLED,
      ...HTML_UNSETTLED,
      ...OTHER_UNSETTLED,
    ])
  )(
    'connects nothing, and leaves what it could mean in doubt: %s',
    async (
      _,
      {files, importer, could, uses = [], doubt = {imports: 1, languages: []}}
    ) => {
      // Arrange
      await index(files);

      // Act
      const said = could.map(saidOf);

      // Assert
      expect(said).toEqual(
        could.map(() => ({
          isCalledUnused: false,
          doubt: {...doubt, unread: []},
          notJudged: ['circle', 'hub', 'untested'],
        }))
      );
      expect(usesOf(importer)).toEqual(uses);
    }
  );
});

interface Settled {
  readonly form: string;
  readonly files: Files;
  readonly importer: string;
  /** The one file it leads to. */
  readonly to: string;
}

const ECMASCRIPT_SETTLED: readonly Settled[] = [
  ...[
    {written: '../lib/db', to: DB},
    {written: '../lib/db.js', to: DB},
    {written: '../lib', to: 'src/lib/index.ts'},
  ].map(({written, to}) => ({
    form: `a relative path: ${written}`,
    files: {...SHOP, [to]: A, [M]: from(written)},
    importer: M,
    to,
  })),
  ...[
    {written: '../lib/o.js', other: 'src/lib/o.js', to: 'src/lib/o.ts'},
    {written: '../lib/o.js', other: 'src/lib/o.js', to: 'src/lib/o.tsx'},
    {written: '../lib/o.mjs', other: 'src/lib/o.ts', to: 'src/lib/o.mts'},
    {written: '../lib/o.jsx', other: 'src/lib/o.ts', to: 'src/lib/o.tsx'},
  ].map(({written, other, to}) => ({
    form: `a path in TypeScript that ends as its output does: ${written}, for ${to} beside ${other}`,
    files: {...SHOP, [other]: A, [to]: A, [M]: from(written)},
    importer: M,
    to,
  })),
  {
    form: 'a path in JavaScript to a file that TypeScript stands beside',
    files: {
      ...SHOP,
      'src/lib/o.ts': A,
      'src/lib/o.js': A,
      'src/app/m.test.js': from('../lib/o.js'),
    },
    importer: 'src/app/m.test.js',
    to: 'src/lib/o.js',
  },
  {
    form: 'built output that has its source here',
    files: {
      ...SHOP,
      'src/orders.ts': A,
      'test/m.test.js': from('../dist/orders.js'),
    },
    importer: 'test/m.test.js',
    to: 'src/orders.ts',
  },
  {
    form: 'built output of another package that has its source here',
    files: {...withC('c', {}, ['src/u.ts']), [W]: from('../c/build/u.js')},
    importer: W,
    to: 'packages/c/src/u.ts',
  },
  {
    form: 'a package by its main, with an index beside it',
    files: withC('c', {main: 'main.js'}, ['main.js', 'index.js']),
    importer: W,
    to: 'packages/c/main.js',
  },
  {
    form: 'a package by a main in built output, with an index beside it',
    files: withC('c', {main: './dist/api.js'}, ['src/api.ts', 'src/index.ts']),
    importer: W,
    to: 'packages/c/src/api.ts',
  },
  {
    form: 'a package by its exports and not by its main',
    files: withC('c', {main: './src/old.ts', exports: {'.': './src/api.ts'}}, [
      'src/api.ts',
      'src/old.ts',
      'src/index.ts',
    ]),
    importer: W,
    to: 'packages/c/src/api.ts',
  },
  {
    form: 'a package whose exports are one path',
    files: withC('c', {exports: './main.ts'}, ['main.ts', 'index.ts']),
    importer: W,
    to: 'packages/c/main.ts',
  },
  {
    form: 'a package whose exports are conditions alone',
    files: withC(
      'c',
      {exports: {types: './dist/api.d.ts', default: './dist/api.js'}},
      ['src/api.ts', 'src/index.ts']
    ),
    importer: W,
    to: 'packages/c/src/api.ts',
  },
  {
    form: 'a package whose conditions all lead to one source',
    files: withC(
      'c',
      {
        exports: {
          '.': {
            development: './src/api.ts',
            import: './dist/api.mjs',
            require: './dist/api.cjs',
          },
        },
      },
      ['src/api.ts', 'src/index.ts']
    ),
    importer: W,
    to: 'packages/c/src/api.ts',
  },
  {
    form: 'a package without main or exports, by its index',
    files: withC('c', {}, ['src/index.ts']),
    importer: W,
    to: 'packages/c/src/index.ts',
  },
  {
    form: 'a package without main or exports, by the index at its top, as Node does',
    files: withC('c', {}, ['index.js', 'src/index.ts']),
    importer: W,
    to: 'packages/c/index.js',
  },
  {
    form: 'a package of the workspace that a manifest lists by a version',
    files: {
      ...withC('c', {}, ['index.ts']),
      'packages/w/package.json':
        '{"name": "w", "dependencies": {"c": "^1.0.0"}}',
    },
    importer: W,
    to: 'packages/c/index.ts',
  },
  {
    form: 'the name of two packages, of which one is of the workspace',
    files: {
      ...withC('c', {}, ['index.ts']),
      'examples/c/package.json': '{"name": "c"}',
      'examples/c/index.ts': A,
    },
    importer: W,
    to: 'packages/c/index.ts',
  },
  {
    form: 'a package that imports itself by its name',
    files: {
      'package.json': '{"name": "shop", "exports": {".": "./src/lib/main.ts"}}',
      'src/lib/main.ts': A,
      'src/index.ts': A,
      'test/m.test.ts': from('shop'),
    },
    importer: 'test/m.test.ts',
    to: 'src/lib/main.ts',
  },
  ...[
    "new Worker(new URL('../lib/db.ts', import.meta.url));\n",
    "vi.mock('../lib/db');\n",
    "mock.module('../lib/db');\n",
    "jest.requireActual('../lib/db');\n",
  ].map(source => ({
    form: `a path written as ${source.trim()}`,
    files: {...SHOP, [DB]: A, [M]: source},
    importer: M,
    to: DB,
  })),
  {
    form: 'a path written as a reference',
    files: {
      ...SHOP,
      'src/lib/db.d.ts': 'declare const a: number;\n',
      [M]: '/// <reference path="../lib/db.d.ts" />\nexport const b = a;\n',
    },
    importer: M,
    to: 'src/lib/db.d.ts',
  },
  {
    form: 'a path without an ending, for a file that ends in .mjs and has no folder beside it',
    files: {...SHOP, 'src/lib/o.mjs': A, [M]: from('../lib/o')},
    importer: M,
    to: 'src/lib/o.mjs',
  },
  {
    form: 'a path in TypeScript, for a file in TypeScript beside a folder with an index',
    files: {
      ...SHOP,
      'src/lib/o.ts': A,
      'src/lib/o/index.js': A,
      [M]: from('../lib/o'),
    },
    importer: M,
    to: 'src/lib/o.ts',
  },
  {
    form: 'a path in JavaScript, for a file in TypeScript beside a folder with an index in TypeScript',
    files: {
      ...SHOP,
      'src/lib/o.ts': A,
      'src/lib/o/index.ts': A,
      'src/app/m.test.js': from('../lib/o'),
    },
    importer: 'src/app/m.test.js',
    to: 'src/lib/o.ts',
  },
  ...[
    {types: './dist/index.d.ts', module: './dist/index.mjs'},
    {types: './lib/gone.d.ts'},
  ].map(manifest => ({
    form: `a package without main or exports, of which no other field names a second file: ${JSON.stringify(manifest)}`,
    files: withC('c', manifest, ['src/index.ts']),
    importer: W,
    to: 'packages/c/src/index.ts',
  })),
  {
    form: 'a package without main or exports, whose types are those of its index',
    files: withC('c', {types: './index.d.ts'}, ['index.js', 'index.d.ts']),
    importer: W,
    to: 'packages/c/index.js',
  },
  {
    form: 'a package by its main, though its types name another file',
    files: withC('c', {main: './src/main.ts', types: './src/api.ts'}, [
      'src/main.ts',
      'src/api.ts',
      'src/index.ts',
    ]),
    importer: W,
    to: 'packages/c/src/main.ts',
  },
  {
    form: 'the package at the root of a workspace, beside one outside it with the same name',
    files: {
      'package.json': JSON.stringify({
        name: 'shop',
        workspaces: ['packages/*'],
        exports: {'.': './src/lib/main.ts'},
      }),
      'src/lib/main.ts': A,
      'examples/shop/package.json': '{"name": "shop"}',
      'examples/shop/index.ts': A,
      'test/m.test.ts': from('shop'),
    },
    importer: 'test/m.test.ts',
    to: 'src/lib/main.ts',
  },
  {
    form: 'a path into the built output of a package, whose source is here',
    files: withC('c/dist/u.js', {}, ['src/u.ts']),
    importer: W,
    to: 'packages/c/src/u.ts',
  },
  {
    form: 'a package by a main that names a folder, with an index at its top too',
    files: withC('c', {main: './lib'}, ['lib/index.js', 'index.js']),
    importer: W,
    to: 'packages/c/lib/index.js',
  },
  {
    form: 'a file whose name holds a #',
    files: {...SHOP, 'src/lib/c#.js': A, [M]: from('../lib/c#.js')},
    importer: M,
    to: 'src/lib/c#.js',
  },
];

const OTHER_SETTLED: readonly Settled[] = [
  {
    form: 'a module of Python, from the top',
    files: {
      'shop/orders.py': 'a = 1\n',
      'tests/test_m.py': 'from shop.orders import a\n',
    },
    importer: 'tests/test_m.py',
    to: 'shop/orders.py',
  },
  {
    form: 'a module of Python in the folder of its application',
    files: {
      'backend/common/log.py': 'a = 1\n',
      'backend/api/test_m.py': 'from common.log import a\n',
    },
    importer: 'backend/api/test_m.py',
    to: 'backend/common/log.py',
  },
  {
    form: 'a module of Python in src of its application, two folders up',
    files: {
      'services/shop/src/orders/total.py': 'a = 1\n',
      'services/shop/tests/unit/test_m.py': 'from orders.total import a\n',
    },
    importer: 'services/shop/tests/unit/test_m.py',
    to: 'services/shop/src/orders/total.py',
  },
  {
    form: 'a module of Python in src of the folder the script stands in',
    files: {
      'tools/src/kit.py': 'a = 1\n',
      'tools/test_m.py': 'from kit import a\n',
    },
    importer: 'tools/test_m.py',
    to: 'tools/src/kit.py',
  },
  {
    form: 'a relative module of Python',
    files: {
      'shop/orders.py': 'a = 1\n',
      'shop/test_m.py': 'from .orders import a\n',
    },
    importer: 'shop/test_m.py',
    to: 'shop/orders.py',
  },
  {
    form: 'a class of Java',
    files: {
      'orders/Order.java': ORDER_JAVA,
      'web/ApiTest.java':
        'package com.acme.web;\nimport com.acme.orders.Order;\nclass ApiTest { Order o; }\n',
    },
    importer: 'web/ApiTest.java',
    to: 'orders/Order.java',
  },
  {
    form: 'a function of Kotlin',
    files: {
      'orders/total.kt': 'package com.acme.orders\nfun total() = 1\n',
      'web/ApiTest.kt':
        'package com.acme.web\nimport com.acme.orders.total\nclass ApiTest\n',
    },
    importer: 'web/ApiTest.kt',
    to: 'orders/total.kt',
  },
  {
    form: 'a script beside a page',
    files: {
      ...SHOP,
      'web/app.js': A,
      [PAGE]: '<script src="app.js"></script>\n',
    },
    importer: PAGE,
    to: 'web/app.js',
  },
  {
    form: 'a script of a page with a base',
    files: {
      ...SHOP,
      'web/app.js': A,
      'web/static/app.js': A,
      [PAGE]: '<base href="static/">\n<script src="app.js"></script>\n',
    },
    importer: PAGE,
    to: 'web/static/app.js',
  },
  {
    form: 'a script of a page with two bases, of which the first counts',
    files: {
      ...SHOP,
      'web/static/app.js': A,
      'web/other/app.js': A,
      [PAGE]:
        '<base href="static/">\n<base href="other/">\n<script src="app.js"></script>\n',
    },
    importer: PAGE,
    to: 'web/static/app.js',
  },
  {
    form: 'a script of a page whose base is the top of its site',
    files: {
      ...SHOP,
      'web/app.js': A,
      [PAGE]: '<base href="/">\n<script src="app.js"></script>\n',
    },
    importer: PAGE,
    to: 'web/app.js',
  },
];

describe('an import that exactly one file here fits', () => {
  it.each(byForm([...ECMASCRIPT_SETTLED, ...OTHER_SETTLED]))(
    'is a connection to it, with nothing in doubt: %s',
    async (_, {files, importer, to}) => {
      // Arrange
      await index(files);

      // Act
      const said = saidOf(to);

      // Assert
      expect(said).toEqual(USED);
      expect(usesOf(importer)).toEqual([to]);
    }
  );

  it('is a connection to a file of Zig, whose tests alone stay not judged', async () => {
    // Arrange
    await index({
      'lib/orders.zig': 'pub fn x() void {}\n',
      'src/m.zig': 'const o = @import("../lib/orders.zig");\n',
    });

    // Act
    const said = saidOf('lib/orders.zig');

    // Assert
    expect(said).toEqual({...USED, notJudged: ['untested']});
    expect(usesOf('src/m.zig')).toEqual(['lib/orders.zig']);
  });
});

interface Outside {
  readonly form: string;
  readonly files: Files;
  readonly importer: string;
  /** A file that nothing imports, and that the import does not mean. */
  readonly bystander: string;
}

const LISTED: Files = {
  'package.json':
    '{"name": "shop", "dependencies": {"zod": "4.0.0", "@scope/kit": "^1.0.0", "react": "catalog:"}}',
};

const ECMASCRIPT_OUTSIDE: readonly Outside[] = [
  ...[
    'node:fs',
    'node:test',
    'fs',
    'fs/promises',
    'bun:test',
    'https://esm.sh/db@1.0.0',
    'data:text/javascript,export const a = 1',
    'virtual:db',
    'zod',
    'zod/v4',
    '@scope/kit',
    '@scope/kit/deep/file.js',
    'react/jsx-runtime',
    './theme.css',
    '../data/prices.json',
    './logo.svg?url',
    '../../../other/x.js',
  ].map(written => ({
    form: written,
    files: {...LISTED, [DB]: A, [M]: from(written)},
    importer: M,
    bystander: DB,
  })),
  {
    form: 'a listed dependency that a fixture has the name of',
    files: {
      ...LISTED,
      'test/fixtures/react/package.json': '{"name": "react"}',
      'test/fixtures/react/index.js': A,
      [DB]: A,
      [M]: from('react'),
    },
    importer: M,
    bystander: DB,
  },
  {
    form: 'a listed dependency that a folder outside the workspace has the name of',
    files: {
      ...WORKSPACE,
      'packages/w/package.json':
        '{"name": "w", "dependencies": {"react": "^19.0.0"}}',
      'examples/react/package.json': '{"name": "react"}',
      'examples/react/index.js': A,
      [W]: from('react'),
    },
    importer: W,
    bystander: 'examples/react/index.js',
  },
  {
    form: 'the stylesheet of a package here',
    files: withC('c/theme.css', {exports: {'./theme.css': './src/theme.css'}}, [
      'src/u.ts',
    ]),
    importer: W,
    bystander: 'packages/c/src/u.ts',
  },
  ...[
    '/// <reference types="node" />\n',
    "const url = new URL('../../package.json', import.meta.url);\n",
    "const url = new URL('https://example.com/lib/db');\n",
    "vi.stubEnv('NODE_ENV', 'test');\n",
  ].map(source => ({
    form: `what is no import of source: ${source.trim()}`,
    files: {...SHOP, [DB]: A, [M]: source},
    importer: M,
    bystander: DB,
  })),
  {
    form: 'the folder a file stands in, though that has an index',
    files: {
      ...SHOP,
      'tools/index.ts': A,
      'tools/copy.ts': "const here = new URL('.', import.meta.url);\n",
    },
    importer: 'tools/copy.ts',
    bystander: 'tools/index.ts',
  },
];

const OTHER_OUTSIDE: readonly Outside[] = [
  {
    form: 'a module that comes with Python, and an installed one',
    files: {
      'shop/orders.py': 'a = 1\n',
      'tests/test_m.py': 'import json\nimport requests.adapters\n',
    },
    importer: 'tests/test_m.py',
    bystander: 'shop/orders.py',
  },
  {
    form: 'a module that is part of the interpreter of Python, though a file has its name',
    files: {
      'backend/time.py': 'a = 1\n',
      'backend/api/test_m.py': 'import time\n',
    },
    importer: 'backend/api/test_m.py',
    bystander: 'backend/time.py',
  },
  {
    form: 'a module that is frozen into the interpreter of Python, though a file beside it has its name',
    files: {
      'os.py': 'a = 1\n',
      'test_m.py': 'import os\n',
    },
    importer: 'test_m.py',
    bystander: 'os.py',
  },
  {
    form: 'a module inside one that comes with Python, though a file has the last part of its name',
    files: {
      'shop/mock.py': 'a = 1\n',
      'tests/test_m.py': 'from unittest.mock import patch\n',
    },
    importer: 'tests/test_m.py',
    bystander: 'shop/mock.py',
  },
  {
    form: 'a class that comes with Java, and one of a library',
    files: {
      'orders/Order.java': ORDER_JAVA,
      'web/ApiTest.java':
        'package com.acme.web;\nimport java.util.List;\nimport org.junit.jupiter.api.Test;\nclass ApiTest {}\n',
    },
    importer: 'web/ApiTest.java',
    bystander: 'orders/Order.java',
  },
  {
    form: 'a class of a library whose copy here declares another package',
    files: {
      'shaded/org/json/Json.java':
        'package shaded.org.json;\npublic class Json {}\n',
      'web/ApiTest.java':
        'package com.acme.web;\nimport org.json.Json;\nclass ApiTest { Json j; }\n',
    },
    importer: 'web/ApiTest.java',
    bystander: 'shaded/org/json/Json.java',
  },
  {
    form: 'a library of Kotlin that a file here has the name of',
    files: {
      'orders/okio.kt': 'package com.acme.orders\nfun total() = 1\n',
      'web/ApiTest.kt':
        'package com.acme.web\nimport okio.Buffer\nclass ApiTest\n',
    },
    importer: 'web/ApiTest.kt',
    bystander: 'orders/okio.kt',
  },
  {
    form: 'a library of Kotlin, beside a build script that declares no package',
    files: {
      'build.gradle.kts': 'plugins {}\n',
      'orders/total.kt': 'package com.acme.orders\nfun total() = 1\n',
      'web/ApiTest.kt':
        'package com.acme.web\nimport okhttp3.Request\nclass ApiTest\n',
    },
    importer: 'web/ApiTest.kt',
    bystander: 'orders/total.kt',
  },
  {
    form: 'a link of a page to an address that no file has',
    files: {
      ...SHOP,
      'src/orders.ts': A,
      [PAGE]: '<a href="/orders">Orders</a>\n',
    },
    importer: PAGE,
    bystander: 'src/orders.ts',
  },
  {
    form: 'what a page loads from another site, an image, an address and a place in itself',
    files: {
      ...SHOP,
      'web/app.js': A,
      [PAGE]: [
        '<script src="https://cdn.example.com/app.js"></script>',
        '<img src="/logo.svg">',
        '<a href="mailto:app@example.com">Write</a>',
        '<a href="#app">Top</a>',
        '',
      ].join('\n'),
    },
    importer: PAGE,
    bystander: 'web/app.js',
  },
];

describe('an import that is known to be from outside', () => {
  it.each(byForm([...ECMASCRIPT_OUTSIDE, ...OTHER_OUTSIDE]))(
    'puts nothing in doubt: %s',
    async (_, {files, importer, bystander}) => {
      // Arrange
      await index(files);

      // Act
      const said = saidOf(bystander);

      // Assert
      expect(said).toEqual(UNUSED);
      expect(usesOf(importer)).toEqual([]);
    }
  );

  it('puts nothing in doubt where Zig imports a package that nothing here has the name of', async () => {
    // Arrange
    await index({
      'lib/orders.zig': 'pub fn x() void {}\n',
      'src/m.zig': 'const http = @import("httpz");\n',
    });

    // Act
    const said = saidOf('lib/orders.zig');

    // Assert
    expect(said).toEqual({...UNUSED, notJudged: ['untested']});
  });

  it('puts nothing in doubt where Zig imports what comes with it', async () => {
    // Arrange
    await index({
      'lib/orders.zig': 'pub fn x() void {}\n',
      'src/m.zig':
        'const std = @import("std");\nconst builtin = @import("builtin");\nconst root = @import("root");\n',
    });

    // Act
    const said = saidOf('lib/orders.zig');

    // Assert
    expect(said).toEqual({...UNUSED, notJudged: ['untested']});
  });
});

describe('an import of what comes with Zig', () => {
  it.each(['std', 'builtin', 'root'])(
    'puts nothing in doubt, though a file here has that name: %s',
    async name => {
      // Arrange
      await index({
        [`lib/${name}.zig`]: 'pub fn x() void {}\n',
        'src/m.zig': `const own = @import("${name}");\n`,
      });

      // Act
      const said = saidOf(`lib/${name}.zig`);

      // Assert
      expect(said).toEqual({...UNUSED, notJudged: ['untested']});
    }
  );
});

describe('an ordinary workspace in TypeScript', () => {
  const MONOREPO: Files = {
    'package.json': JSON.stringify({
      name: 'acme',
      private: true,
      devDependencies: {
        '@types/node': '^24.0.0',
        eslint: 'catalog:',
        typescript: 'catalog:',
        vitest: 'catalog:',
      },
    }),
    'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
    'eslint.config.js':
      "import {defineConfig} from 'eslint/config';\nexport default defineConfig([]);\n",
    'packages/tsconfig/package.json': '{"name": "@acme/tsconfig"}',
    'packages/tsconfig/base.json': '{}',

    'packages/core/package.json': JSON.stringify({
      name: '@acme/core',
      type: 'module',
      bin: {acme: './commands/acme.js'},
      exports: {
        '.': {types: './dist/index.d.ts', default: './dist/index.js'},
        './store': './dist/store/index.js',
        './package.json': './package.json',
      },
      dependencies: {zod: '^4.0.0'},
    }),
    'packages/core/commands/acme.js':
      "#!/usr/bin/env node\nimport '../dist/cli.js';\n",
    'packages/core/scripts/copy.mjs': [
      "import * as fs from 'node:fs';",
      "import {fileURLToPath} from 'node:url';",
      "const here = fileURLToPath(new URL('.', import.meta.url));",
      "const manifest = new URL('../package.json', import.meta.url);",
      'fs.copyFileSync(manifest, here);',
      '',
    ].join('\n'),
    'packages/core/src/index.ts': "export * from './orders.js';\n",
    'packages/core/src/cli.ts':
      "import path from 'path';\nimport {total} from './index.js';\nconsole.log(path.sep, total());\n",
    'packages/core/src/orders.ts':
      "import {z} from 'zod';\nimport {open} from './store/index.js';\nexport const total = () => [z, open];\n",
    'packages/core/src/orders.test.ts':
      "import {expect, it, vi} from 'vitest';\nimport {total} from './orders.js';\nvi.mock('./store/index.js');\nit('adds', () => { expect(total()).toEqual([]); });\n",
    'packages/core/src/store/index.ts':
      "import type {Stats} from 'node:fs';\nexport const open = (stats: Stats) => stats;\n",
    'packages/core/test/cli.test.ts':
      "import {it} from 'vitest';\nimport {total} from '../dist/index.js';\nit('runs', total);\n",

    'packages/ui/package.json': JSON.stringify({
      name: '@acme/ui',
      main: './dist/index.js',
      types: './dist/index.d.ts',
      peerDependencies: {react: '>=19'},
    }),
    'packages/ui/src/index.ts': "export {Button} from './button/Button';\n",
    'packages/ui/src/theme.css': 'body {}\n',
    'packages/ui/src/button/Button.tsx':
      "import * as React from 'react';\nimport './button.css';\nexport const Button = () => <b>{React.version}</b>;\n",
    'packages/ui/src/button/button.css': 'b {}\n',
    'packages/ui/src/button/Button.test.tsx':
      "import {it} from 'vitest';\nimport {Button} from './Button';\nit('renders', () => { Button(); });\n",

    'apps/web/package.json': JSON.stringify({
      name: '@acme/web',
      dependencies: {
        '@acme/core': 'workspace:*',
        '@acme/ui': 'workspace:*',
        react: '^19.0.0',
        'react-dom': '^19.0.0',
      },
      devDependencies: {vite: '^7.0.0'},
    }),
    'apps/web/index.html':
      '<link rel="icon" href="/favicon.svg">\n<script type="module" src="/src/main.tsx"></script>\n',
    'apps/web/vite.config.ts':
      "import {defineConfig} from 'vite';\nexport default defineConfig({});\n",
    'apps/web/src/vite-env.d.ts': '/// <reference types="vite/client" />\n',
    'apps/web/src/main.tsx': [
      "import {createRoot} from 'react-dom/client';",
      "import '@acme/ui/src/theme.css';",
      "import logo from './logo.svg?url';",
      "import {App} from './App';",
      "new Worker(new URL('./job.ts', import.meta.url));",
      'createRoot(document.body).render(<App logo={logo} />);',
      '',
    ].join('\n'),
    'apps/web/src/job.ts':
      "import {open} from '@acme/core/store';\nexport const job = open;\n",
    'apps/web/src/App.tsx':
      "import {total} from '@acme/core';\nimport {Button} from '@acme/ui';\nexport const App = () => <Button>{total()}</Button>;\n",
    'apps/web/src/App.test.tsx':
      "import {it} from 'vitest';\nimport {App} from './App';\nit('shows', () => { App(); });\n",
  };

  it('has every import settled and every check judged', async () => {
    // Arrange
    await index(MONOREPO);

    // Act
    const app = shown();

    // Assert
    expect(app.doubt).toEqual(NO_DOUBT);
    expect(app.notJudged).toEqual([]);
    expect(app.connections).toEqual([
      {from: 'package:apps/web', to: 'package:packages/core', files: 2},
      {from: 'package:apps/web', to: 'package:packages/ui', files: 1},
    ]);
  });

  it('has no file in doubt', async () => {
    // Arrange
    await index(MONOREPO);
    const files = Object.keys(MONOREPO).filter(file =>
      /\.(?:[jt]sx?|mjs|html)$/.test(file)
    );

    // Act
    const doubted = files.filter(file => {
      const {doubt, outgoing} = shown(`file:${file}`);
      return doubt.imports > 0 || outgoing > 0;
    });

    // Assert
    expect(files).toHaveLength(19);
    expect(doubted).toEqual([]);
  });

  it('has nothing called unused that its commands, its pages or its packages use', async () => {
    // Arrange
    await index(MONOREPO);

    // Act
    const unused = [
      'packages/core/src/cli.ts',
      'packages/core/src/index.ts',
      'packages/core/src/store/index.ts',
      'packages/ui/src/index.ts',
      'apps/web/src/main.tsx',
      'apps/web/src/job.ts',
    ].filter(file => saidOf(file).isCalledUnused);

    // Assert
    expect(unused).toEqual([]);
  });
});
