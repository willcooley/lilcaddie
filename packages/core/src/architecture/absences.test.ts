import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {openStore, type Store} from '../store/store.js';
import {describeArchitecture} from './describe.js';
import type {ArchitectureView} from './view.js';

/** The files of a small application, by path. */
type Files = Readonly<Record<string, string>>;

let root: string;
let store: Store;
let engine: Engine;

beforeEach(() => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-absences-'));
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

const textsOf = (view: ArchitectureView): readonly string[] =>
  view.facts.map(one => one.text);

const layersOf = (view: ArchitectureView): readonly string[] =>
  (view.topics.find(one => one.topic === 'layers')?.statements ?? []).map(
    one => one.text
  );

const MAIN = 'src/main/java/com/acme';

/** 22 pages that all import one file by an alias. */
const PAGES: Files = Object.fromEntries(
  Array.from({length: 22}, (_, at) => [
    `src/pages/p${at + 1}.ts`,
    "import {db} from '@/lib/db';\nexport const p = db;\n",
  ])
);

const NEXT: Files = {
  'package.json': '{"name": "shop"}',
  'src/lib/db.ts': "import {u} from '@/users/u';\nexport const db = 1;\n",
  'src/users/u.ts': "import {db} from '@/lib/db';\nexport const u = 1;\n",
  'tests/db.test.ts': "import {db} from '@/lib/db';\ndb;\n",
  ...PAGES,
};

const TSCONFIG_PATHS: Files = {
  'package.json': '{"name": "shop"}',
  'tsconfig.json':
    '{"compilerOptions": {"paths": {"@orders/*": ["src/orders/*"], "$lib/*": ["src/lib/*"]}}}',
  'src/lib/c.ts': 'export const c = 1;\n',
  'src/orders/a.ts': 'export const a = 1;\n',
  'src/web/b.ts':
    "import {a} from '@orders/a';\nimport {c} from '$lib/c';\nexport const b = a + c;\n",
  'src/web/b.test.ts':
    "import {b} from './b';\nimport {a} from '@orders/a';\nb;\na;\n",
};

const NPM_WORKSPACE: Files = {
  'package.json':
    '{"name": "root", "private": true, "workspaces": ["packages/*"]}',
  'packages/core/package.json':
    '{"name": "@acme/core", "main": "lib/main.js", "exports": {".": "./lib/main.js", "./*": "./lib/*/index.js"}}',
  'packages/core/src/main.ts': 'export const a = 1;\n',
  'packages/core/src/database/index.ts': 'export const d = 1;\n',
  'packages/web/package.json':
    '{"name": "@acme/web", "dependencies": {"@acme/core": "*"}}',
  'packages/web/src/index.ts':
    "import {a} from '@acme/core';\nimport {d} from '@acme/core/database';\nexport const b = a + d;\n",
  'packages/web/src/index.test.ts':
    "import {b} from './index.js';\nimport {a} from '@acme/core';\nb;\na;\n",
};

const RUST_WORKSPACE: Files = {
  'Cargo.toml': '[workspace]\nmembers = ["core", "web"]\n',
  'core/Cargo.toml': '[package]\nname = "shop-core"\n',
  'core/src/lib.rs': 'pub fn a() {}\n',
  'web/Cargo.toml':
    '[package]\nname = "shop-web"\n[dependencies]\nshop-core = {path = "../core"}\n',
  'web/src/main.rs': 'use shop_core::a;\nmod view;\nfn main() { a(); }\n',
  'web/src/view.rs': 'pub fn v() {}\n',
};

const JAVA_WILDCARD: Files = {
  'pom.xml': '<project><artifactId>shop</artifactId></project>',
  [`${MAIN}/orders/Order.java`]:
    'package com.acme.orders;\npublic class Order {}\n',
  [`${MAIN}/orders/OrderService.java`]:
    'package com.acme.orders;\npublic class OrderService { Order o = new Order(); }\n',
  [`${MAIN}/web/Api.java`]:
    'package com.acme.web;\nimport com.acme.orders.*;\npublic class Api { OrderService s; }\n',
  'src/test/java/com/acme/it/OrdersCheckTest.java':
    'package com.acme.it;\nimport com.acme.orders.*;\nclass OrdersCheckTest {}\n',
};

const KOTLIN_WILDCARD: Files = {
  'build.gradle.kts': 'plugins {}\n',
  'src/main/kotlin/b/B.kt': 'package b\nclass B\nfun helper() = 1\n',
  'src/main/kotlin/c/C.kt': 'package c\nimport b.*\nclass C(val b: B)\n',
  'src/test/kotlin/it/BCheckTest.kt':
    'package it\nimport b.*\nclass BCheckTest\n',
};

const CSHARP: Files = {
  'src/Shop/Order.cs': 'namespace Shop;\npublic class Order {}\n',
  'src/Shop/Billing/Bill.cs':
    'namespace Shop.Billing;\npublic class Bill { Order o = new Order(); }\n',
  'tests/Shop.Tests/OrderTests.cs':
    'namespace Shop.Tests;\npublic class OrderTests { public void A() { new Order(); } }\n',
};

const GO: Files = {
  'go.mod': 'module acme.com/shop\n\ngo 1.22\n',
  'main.go':
    'package main\nimport "acme.com/shop/orders"\nfunc main() { orders.X() }\n',
  'orders/orders.go': 'package orders\nfunc X() {}\n',
  'orders/orders_test.go':
    'package orders\nimport "testing"\nfunc TestX(t *testing.T) { X() }\n',
};

const PYTHON_UNDER_BACKEND: Files = {
  'backend/pyproject.toml': '[project]\nname = "backend"\n',
  'backend/__init__.py': '',
  'backend/shop/api.py': 'from shop.orders import total\n',
  'backend/shop/orders.py': 'def total(): return 1\n',
  'backend/tests/test_orders.py':
    'from shop.orders import total\ndef test_t(): assert total() == 1\n',
};

const PYTHON_FROM_PACKAGE: Files = {
  'pyproject.toml': '[project]\nname = "shop"\n',
  'app/__init__.py': '',
  'app/api.py': 'from app import orders\nprint(orders.total())\n',
  'app/orders.py': 'def total(): return 1\n',
  'tests/test_orders.py':
    'from app import orders\ndef test_t(): assert orders.total() == 1\n',
};

interface Doubtful {
  readonly name: string;
  readonly files: Files;
  /** A part that others use only in ways the map does not follow. */
  readonly used: string;
  readonly doubt: Partial<ArchitectureView['doubt']>;
}

const DOUBTFUL: readonly Doubtful[] = [
  {
    name: 'a Next.js application with @/ throughout',
    files: NEXT,
    used: 'file:src/lib/db.ts',
    doubt: {imports: 25, languages: []},
  },
  {
    name: 'paths of tsconfig.json',
    files: TSCONFIG_PATHS,
    used: 'module:src/orders',
    doubt: {imports: 3, languages: []},
  },
  {
    name: 'an npm workspace whose entry is not src/index',
    files: NPM_WORKSPACE,
    used: 'package:packages/core',
    doubt: {imports: 3, languages: []},
  },
  {
    name: 'the crates of a Rust workspace',
    files: RUST_WORKSPACE,
    used: 'package:core',
    doubt: {languages: ['rust']},
  },
  {
    name: 'a Java wildcard',
    files: JAVA_WILDCARD,
    used: `module:${MAIN}/orders`,
    doubt: {imports: 2, languages: []},
  },
  {
    name: 'a Kotlin wildcard',
    files: KOTLIN_WILDCARD,
    used: 'module:src/main/kotlin/b',
    doubt: {imports: 2, languages: []},
  },
  {
    name: 'C# with no using',
    files: CSHARP,
    used: 'file:src/Shop/Order.cs',
    doubt: {imports: 0, languages: ['csharp']},
  },
  {
    name: 'Go',
    files: GO,
    used: 'module:orders',
    doubt: {languages: ['go']},
  },
  {
    name: 'Python in a folder of its own',
    files: PYTHON_UNDER_BACKEND,
    used: 'file:backend/shop/orders.py',
    doubt: {imports: 2, languages: []},
  },
];

describe('an application with uses the map cannot follow', () => {
  it.each(DOUBTFUL)(
    'names the checks it cannot judge, and calls none of them clear: $name',
    async ({files, doubt}) => {
      // Arrange
      await index(files);

      // Act
      const app = shown();

      // Assert
      expect(app.doubt).toMatchObject(doubt);
      expect(app.notJudged).toEqual(['circle', 'hub', 'untested']);
      expect(app.clear).toEqual(['long-file']);
      expect(app.advice).toEqual([]);
    }
  );

  it.each([
    ...DOUBTFUL,
    {
      name: 'from app import orders',
      files: PYTHON_FROM_PACKAGE,
      used: 'file:app/orders.py',
    },
  ])(
    'does not say that nothing imports a part that is used: $name',
    async ({files, used}) => {
      // Arrange
      await index(files);

      // Act
      const part = shown(used);

      // Assert
      const text = describeArchitecture(part);
      expect(textsOf(part).filter(one => /^No |^0 /.test(one))).toEqual([]);
      expect(part.clear).not.toContain('hub');
      expect(text).toContain('so connections may be missing.');
      expect(text).not.toMatch(
        /No (?:file|module|package|folder) here was found|\b0 (?:files|modules|packages|folders) depend|No file recognised as a test/
      );
    }
  );

  it.each([
    [
      'an npm workspace',
      NPM_WORKSPACE,
      'Not judged: @acme/core, @acme/web',
      '@acme',
    ],
    [
      'a Rust workspace',
      RUST_WORKSPACE,
      'Not judged: shop-core, shop-web',
      'shop-',
    ],
    ['C#, by its folders', CSHARP, 'Not judged: src, tests', 'src'],
  ])(
    'lists its packages as not judged and not as unconnected: %s',
    async (_, files, told, name) => {
      // Arrange
      await index(files);

      // Act
      const layers = layersOf(shown());

      // Assert
      expect(layers).toContain(told);
      expect(
        layers.filter(
          one => one.startsWith('No connection found') && one.includes(name)
        )
      ).toEqual([]);
    }
  );

  it('does not say that a package depends on nothing where its own imports were not followed', async () => {
    // Arrange
    await index(NPM_WORKSPACE);

    // Act
    const web = shown('package:packages/web');

    // Assert
    expect(textsOf(web)).toEqual([
      'It holds 2 files.',
      'No package here was found to import it.',
    ]);
    expect(web.outgoing).toBe(3);
    expect(describeArchitecture(web)).toContain(
      '- 3 of its own imports could not be followed, so it may use more than is shown.'
    );
  });

  it('does not say that a file is imported by none where another of its Java package can use it', async () => {
    // Arrange
    await index({
      [`${MAIN}/orders/Order.java`]:
        'package com.acme.orders;\npublic class Order {}\n',
      [`${MAIN}/orders/OrderService.java`]:
        'package com.acme.orders;\npublic class OrderService { Order o = new Order(); }\n',
    });

    // Act
    const order = shown(`file:${MAIN}/orders/Order.java`);

    // Assert
    expect(order.doubt).toEqual({imports: 0, languages: ['java'], unread: []});
    expect(textsOf(order).filter(one => /^No |^0 /.test(one))).toEqual([]);
  });

  it('does not say that a file depends on nothing where it can use another of its Java package', async () => {
    // Arrange
    await index(JAVA_WILDCARD);

    // Act
    const service = shown(`file:${MAIN}/orders/OrderService.java`);

    // Assert
    expect(textsOf(service)).toEqual([]);
  });

  it('lists a part with what was found as the least that depends on it', async () => {
    // Arrange
    await index({
      ...KOTLIN_WILDCARD,
      'src/main/kotlin/a/A.kt': 'package a\nimport b.B\nclass A(val b: B)\n',
    });

    // Act
    const text = describeArchitecture(shown('package:.'));

    // Assert
    const line = text
      .split('\n')
      .find(one => one.startsWith('- module:src/main/kotlin/b,'));
    expect(line).toBe(
      '- module:src/main/kotlin/b, 1 file, depends on at least 0, depended on by at least 1'
    );
  });
});

interface Sound {
  readonly name: string;
  readonly files: Files;
  /** A file that nothing imports, with what is said of it. */
  readonly unused: string;
  readonly facts: readonly string[];
  readonly advice: readonly string[];
  readonly clear: ArchitectureView['clear'];
}

const SOUND: readonly Sound[] = [
  {
    name: 'TypeScript with listed dependencies, built-ins of Node and relative imports',
    files: {
      'package.json':
        '{"name": "shop", "dependencies": {"zod": "4.0.0"}, "devDependencies": {"vitest": "4.0.0"}}',
      'src/app/start.ts': "import {main} from './main.js';\nmain();\n",
      'src/app/main.ts':
        "import * as fs from 'node:fs';\nimport * as path from 'path';\nimport {z} from 'zod';\nimport './gone.css';\nimport {db} from '../lib/db.js';\nexport const main = () => [fs, path, z, db];\n",
      'src/lib/db.ts': 'export const db = 1;\n',
      'tests/main.test.ts':
        "import {it} from 'vitest';\nimport {main} from '../src/app/main.js';\nimport {db} from '../src/lib/db.js';\nit('runs', () => [main, db]);\n",
    },
    unused: 'file:src/app/start.ts',
    facts: [
      'It was found to depend on 1 file.',
      'No file here was found to import it.',
    ],
    advice: [],
    clear: ['circle', 'hub', 'long-file', 'untested'],
  },
  {
    name: 'Python',
    files: {
      'pyproject.toml': '[project]\nname = "shop"\n',
      'shop/main.py':
        'import json\nimport requests\nfrom shop.orders import total\nprint(json, requests, total())\n',
      'shop/orders.py': 'def total(): return 1\n',
      'tests/test_orders.py':
        'import pytest\nfrom shop.orders import total\ndef test_t(): assert total() == 1\n',
    },
    unused: 'file:shop/main.py',
    facts: [
      'It was found to depend on 1 file.',
      'No file here was found to import it.',
    ],
    advice: [],
    clear: ['circle', 'hub', 'long-file', 'untested'],
  },
  {
    name: 'Java',
    files: {
      [`${MAIN}/orders/Order.java`]:
        'package com.acme.orders;\npublic class Order {}\n',
      [`${MAIN}/web/Api.java`]:
        'package com.acme.web;\nimport java.util.List;\nimport com.google.gson.Gson;\nimport com.acme.orders.Order;\npublic class Api { List<Order> all; Gson gson; }\n',
      [`${MAIN}/tool/Tool.java`]:
        'package com.acme.tool;\nimport javax.crypto.Cipher;\npublic class Tool { Cipher c; }\n',
      'src/test/java/com/acme/it/ApiTest.java':
        'package com.acme.it;\nimport org.junit.jupiter.api.Test;\nimport com.acme.orders.Order;\nimport com.acme.web.Api;\nclass ApiTest { Order o; Api a; }\n',
    },
    unused: `file:${MAIN}/tool/Tool.java`,
    facts: [
      'It was found to depend on 0 files.',
      'No file here was found to import it.',
    ],
    advice: [
      `module:${MAIN}/tool: No file recognised as a test was found to import from it.`,
    ],
    clear: ['circle', 'hub', 'long-file'],
  },
];

describe('an application whose imports are all followed or known to lead outside', () => {
  it.each(SOUND)(
    'has every check judged: $name',
    async ({files, advice, clear}) => {
      // Arrange
      await index(files);

      // Act
      const app = shown();

      // Assert
      expect(app.doubt).toEqual({imports: 0, languages: [], unread: []});
      expect(app.notJudged).toEqual([]);
      expect(app.clear).toEqual(clear);
      expect(app.advice.map(one => `${one.part}: ${one.measured}`)).toEqual(
        advice
      );
    }
  );

  it.each(SOUND)(
    'says that nothing imports a file, as measured: $name',
    async ({files, unused, facts}) => {
      // Arrange
      await index(files);

      // Act
      const part = shown(unused);

      // Assert
      expect(part.facts).toEqual(
        facts.map(text => ({basis: 'measured', text}))
      );
      expect(describeArchitecture(part)).not.toContain(
        'connections may be missing'
      );
    }
  );
});
