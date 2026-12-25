import {execFileSync} from 'node:child_process';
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
import {appendEvent} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {describeArchitecture} from './describe.js';
import type {ArchitectureView} from './view.js';

allowLongTests();

/** The files of a small application, by path. */
type Files = Readonly<Record<string, string>>;

let root: string;
let store: Store;
let engine: Engine;

beforeEach(() => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-doubt-'));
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

/** What is said of a part that states an absence. */
const absencesOf = (view: ArchitectureView): readonly string[] =>
  view.facts.map(one => one.text).filter(text => /^No |\b0 /.test(text));

const statementsOn = (topic: string): readonly string[] =>
  (shown().topics.find(one => one.topic === topic)?.statements ?? []).map(
    one => one.text
  );

const advisedOn = (view: ArchitectureView, check: string): readonly string[] =>
  view.advice.filter(one => one.check === check).map(one => one.part);

const SHOP = '{"name": "shop"}';
const A = 'export const a = 1;\n';

const NO_DOUBT = {imports: 0, languages: []};
const ONE_IMPORT = {imports: 1, languages: []};

describe('a relative import in TypeScript or JavaScript that leads to no file', () => {
  const NATIVE: Files = {
    'package.json': SHOP,
    'src/ui/Button.ios.tsx': A,
    'src/ui/parts/icon.ts': A,
    'src/lib/db.ts': A,
    'src/app/main.ts': "import {a} from '../ui/Button';\nexport const b = a;\n",
  };

  it.each([
    ['src/ui/Button.ios.tsx', ONE_IMPORT],
    ['src/ui/parts/icon.ts', ONE_IMPORT],
    ['src/lib/db.ts', NO_DOUBT],
  ])(
    'puts in doubt the files in the folder it names and below, and no others: %s',
    async (file, doubt) => {
      // Arrange
      await index(NATIVE);

      // Act
      const part = shown(`file:${file}`);

      // Assert
      expect(part.doubt).toMatchObject(doubt);
    }
  );

  it('keeps every check of the module it could lead to from being judged', async () => {
    // Arrange
    await index(NATIVE);

    // Act
    const part = shown('module:src/ui');

    // Assert
    expect(absencesOf(part)).toEqual(['It was found to depend on 0 modules.']);
    expect(part.notJudged).toEqual(['circle', 'hub']);
  });

  it.each([
    './gone.json',
    './gone.css',
    './gone.svg',
    './gone.png',
    './gone.wasm',
  ])('puts nothing in doubt where it names data or an asset: %s', async to => {
    // Arrange
    await index({
      'package.json': SHOP,
      'src/a.ts': `import x from '${to}';\nexport const a = x;\n`,
      'src/b.ts': A,
    });

    // Act
    const part = shown('file:src/b.ts');

    // Assert
    expect(part.doubt).toMatchObject(NO_DOUBT);
  });
});

describe('an import of a name that something here has', () => {
  it.each(['src/constants.ts', 'src/constants/one.ts'])(
    'is in doubt though Node has a module of that name: %s',
    async file => {
      // Arrange
      await index({
        'package.json': SHOP,
        [file]: A,
        'src/app/m.ts': "import {a} from 'constants';\nexport const b = a;\n",
      });

      // Act
      const part = shown(`file:${file}`);

      // Assert
      expect(part.doubt).toMatchObject(ONE_IMPORT);
    }
  );

  it('is in no doubt where it is written as a module of Node', async () => {
    // Arrange
    await index({
      'package.json': SHOP,
      'src/constants.ts': A,
      'src/app/m.ts': "import c from 'node:constants';\nexport const b = c;\n",
    });

    // Act
    const part = shown('file:src/constants.ts');

    // Assert
    expect(part.doubt).toMatchObject(NO_DOUBT);
  });

  it.each([
    ['file:./libs/db', ONE_IMPORT],
    ['link:./libs/db', ONE_IMPORT],
    ['portal:./libs/db', ONE_IMPORT],
    ['workspace:*', ONE_IMPORT],
    ['^4.0.0', NO_DOUBT],
    ['catalog:', NO_DOUBT],
  ])(
    'is in doubt where the manifest lists it from here, and not from a registry: %s',
    async (from, doubt) => {
      // Arrange
      await index({
        'package.json': `{"name": "shop", "dependencies": {"@app/db": "${from}"}}`,
        'libs/db/main.ts': A,
        'src/m.ts': "import {a} from '@app/db';\nexport const b = a;\n",
      });

      // Act
      const part = shown('file:libs/db/main.ts');

      // Assert
      expect(part.doubt).toMatchObject(doubt);
    }
  );

  it('is looked for among packages of Node alone, not one of Python with that name', async () => {
    // Arrange
    await index({
      'backend/pyproject.toml': '[project]\nname = "shop"\n',
      'backend/main.py': 'x = 1\n',
      'web/package.json': '{"name": "web"}',
      'web/src/shop/orders.ts': A,
      'web/src/a.ts': "import {a} from 'shop/orders';\nexport const b = a;\n",
    });

    // Act
    const part = shown('file:web/src/shop/orders.ts');

    // Assert
    expect(part.doubt).toMatchObject(ONE_IMPORT);
  });

  it('is in doubt where the package it names exports no such path', async () => {
    // Arrange
    await index({
      'package.json': SHOP,
      'packages/kit/package.json':
        '{"name": "kit", "exports": {"./utils": "./src/helpers/utils.js"}}',
      'packages/kit/src/helpers/utils.js': A,
      'packages/kit/src/other.js': A,
      'web/m.js': "import {a} from 'kit/other';\nexport const b = a;\n",
    });

    // Act
    const part = shown('file:packages/kit/src/other.js');

    // Assert
    expect(part.doubt).toMatchObject(ONE_IMPORT);
    expect(absencesOf(part)).toEqual(['It was found to depend on 0 files.']);
  });
});

describe('files that the index does not read, though they can import others', () => {
  const VUE =
    '<script setup lang="ts">\nimport {a} from \'./api/orders\';\n</script>\n';
  const WEB: Files = {
    'package.json': SHOP,
    'src/api/orders.ts': A,
    'src/App.vue': VUE,
  };

  it('keep anything from being called absent or clear, and are named', async () => {
    // Arrange
    await index(WEB);

    // Act
    const part = shown('module:src/api');

    // Assert
    expect(part.doubt).toEqual({
      imports: 0,
      languages: [],
      unread: ['Vue files'],
    });
    expect(part.facts.map(one => one.text)).toEqual(['It holds 1 file.']);
    expect(part.notJudged).toEqual(['circle', 'hub', 'untested']);
    expect(part.clear).toEqual(['long-file']);
    expect(part.advice).toEqual([]);
    expect(describeArchitecture(part)).toContain(
      '- Vue files are not read, so connections may be missing.'
    );
  });

  it('make the counts of a part the least there can be', async () => {
    // Arrange
    await index(WEB);

    // Act
    const text = describeArchitecture(shown('package:.'));

    // Assert
    expect(text.split('\n')).toContain(
      '- module:src/api, 1 file, depends on at least 0, depended on by at least 0'
    );
  });

  it.each([
    ['a.vue', 'src/a.ts', ['Vue files']],
    ['a.svelte', 'src/a.ts', ['Svelte files']],
    ['a.astro', 'src/a.js', ['Astro files']],
    ['a.mdx', 'src/a.tsx', ['MDX files']],
    ['a.ipynb', 'src/a.py', ['Jupyter notebooks']],
    ['a.groovy', 'src/A.java', ['Groovy files']],
    ['a.scala', 'src/A.kt', ['Scala files']],
    ['a.vue', 'src/a.py', []],
    ['a.ipynb', 'src/a.ts', []],
    ['a.groovy', 'src/a.ts', []],
    ['a.scala', 'src/a.py', []],
    ['a.md', 'src/a.ts', []],
  ])(
    'put in doubt only files of a language they can import: %s, %s, %j',
    async (unread, source, named) => {
      // Arrange
      await index({[`web/${unread}`]: '', [source]: ''});

      // Act
      const part = shown(`file:${source}`);

      // Assert
      expect(part.doubt).toEqual({imports: 0, languages: [], unread: named});
    }
  );

  it('are named together, in one order', async () => {
    // Arrange
    await index({
      'package.json': SHOP,
      'src/a.ts': A,
      'web/a.mdx': '',
      'web/a.astro': '',
      'web/a.svelte': '',
      'web/a.vue': '',
    });

    // Act
    const app = shown();

    // Assert
    expect(app.doubt).toMatchObject({
      unread: ['Vue files', 'Svelte files', 'Astro files', 'MDX files'],
    });
  });

  it('are named with those past the first 50,000, which can be of any language', async () => {
    // Arrange
    await index({'src/a.go': 'package a\n', 'src/b.py': ''});
    store.write(tx =>
      appendEvent(tx, {
        kind: 'index.refreshed',
        actor: 'cli:ada',
        payload: {
          files: 2,
          added: 0,
          changed: 0,
          removed: 0,
          restamped: 0,
          unread: {'.ipynb': 2},
          overLimit: 3,
        },
      })
    );

    // Act
    const parts = ['file:src/a.go', 'file:src/b.py'].map(one => shown(one));

    // Assert
    expect(parts.map(one => one.doubt)).toMatchObject([
      {unread: ['files past the first 50,000']},
      {unread: ['Jupyter notebooks', 'files past the first 50,000']},
    ]);
  });
});

describe('source in a folder that is named like built output', () => {
  const PASSED_OVER =
    'files in folders named like built output, such as bin and build';
  const IMPORTER = "import {a} from '../src/lib/db';\nexport const b = a;\n";
  const LIB: Files = {'package.json': SHOP, 'src/lib/db.ts': A};
  const DB = 'file:src/lib/db.ts';

  it.each([
    'bin/run.ts',
    'build/run.ts',
    'out/run.ts',
    'target/run.ts',
    'obj/run.ts',
    'coverage/run.ts',
    'packages/api/bin/commands/run.ts',
  ])(
    'keeps it from being said outside git that nothing imports a file: %s',
    async run => {
      // Arrange
      await index({...LIB, [run]: IMPORTER});

      // Act
      const part = shown(DB);

      // Assert
      expect(part.doubt).toEqual({
        imports: 0,
        languages: [],
        unread: [PASSED_OVER],
      });
      expect(absencesOf(part)).toEqual([]);
    }
  );

  it.each([
    'dist/run.js',
    'dist/bin/run.js',
    '.gradle/run.js',
    'zig-out/run.js',
    'bin/run.txt',
  ])(
    'is not looked for where only a tool writes, and is only source: %s',
    async run => {
      // Arrange
      await index({...LIB, [run]: IMPORTER});

      // Act
      const part = shown(DB);

      // Assert
      expect(part.doubt).toEqual({imports: 0, languages: [], unread: []});
    }
  );

  it.each([
    ['build/run.py', 'src/a.py', [PASSED_OVER]],
    ['build/run.py', 'src/a.ts', []],
    ['build/Run.kt', 'src/A.java', [PASSED_OVER]],
    ['build/run.js', 'src/a.tsx', [PASSED_OVER]],
    ['build/run.js', 'src/a.py', []],
    ['coverage/index.html', 'src/a.ts', [PASSED_OVER]],
    ['coverage/index.html', 'src/a.py', []],
  ])(
    'puts in doubt only files of a language it can import: %s, %s, %j',
    async (run, source, unread) => {
      // Arrange
      await index({[run]: '', [source]: ''});

      // Act
      const part = shown(`file:${source}`);

      // Assert
      expect(part.doubt).toEqual({imports: 0, languages: [], unread});
    }
  );

  it.each([
    '.lilcaddie/skills/shop/bin/run.mjs',
    '.lilcaddie/skills/shop/App.vue',
  ])(
    'is no doubt where it is one of the files lilcaddie works from, which the map leaves out: %s',
    async file => {
      // Arrange
      await index({...LIB, [file]: IMPORTER});

      // Act
      const part = shown(DB);

      // Assert
      expect(part.doubt).toEqual({imports: 0, languages: [], unread: []});
    }
  );

  it('is known once the source is indexed again, though nothing else changed', async () => {
    // Arrange
    await index(LIB);

    // Act
    await index({'build/run.ts': IMPORTER});

    // Assert
    expect(shown(DB).doubt).toMatchObject({unread: [PASSED_OVER]});
  });

  it('is in no doubt once it is gone', async () => {
    // Arrange
    await index({...LIB, 'build/run.ts': IMPORTER});
    fs.rmSync(path.join(root, 'build'), {recursive: true});

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(shown(DB).doubt).toEqual({imports: 0, languages: [], unread: []});
  });

  it('is read in git, and what git ignores is no doubt', async () => {
    // Arrange
    execFileSync('git', ['init', '-q'], {cwd: root, stdio: 'ignore'});

    // Act
    await index({
      ...LIB,
      '.gitignore': '/coverage/\n',
      'bin/run.ts': IMPORTER,
      'coverage/run.ts': IMPORTER,
    });

    // Assert
    const part = shown(DB);
    expect(part.doubt).toEqual({imports: 0, languages: [], unread: []});
    expect(part.connections.map(one => one.from)).toEqual(['file:bin/run.ts']);
  });
});

describe('a path into built output that is kept in git', () => {
  it('puts the source of its package in doubt, not only what is built', async () => {
    // Arrange
    execFileSync('git', ['init', '-q'], {cwd: root, stdio: 'ignore'});
    await index({
      'package.json': SHOP,
      'src/orders.ts': A,
      'dist/esm/other.js': A,
      'test/m.ts':
        "import {a} from '../dist/esm/orders.js';\nexport const b = a;\n",
    });

    // Act
    const part = shown('file:src/orders.ts');

    // Assert
    expect(part.doubt).toMatchObject(ONE_IMPORT);
  });
});

describe('a page that names a file from the top of its site', () => {
  it('has no connection where two files fit, and both are in doubt', async () => {
    // Arrange
    await index({
      'package.json': SHOP,
      'app.js': 'export const server = 1;\n',
      'public/index.html': '<script src="/app.js"></script>\n',
      'public/app.js': 'export const page = 1;\n',
    });

    // Act
    const parts = ['file:app.js', 'file:public/app.js'].map(one => shown(one));

    // Assert
    expect(parts.map(one => one.connections)).toEqual([[], []]);
    expect(parts.map(one => one.doubt)).toMatchObject([ONE_IMPORT, ONE_IMPORT]);
  });

  it.each([
    ['web/static/js/app.js', ONE_IMPORT],
    ['web/static/js/other.js', NO_DOUBT],
  ])(
    'puts in doubt the source files of that name where none is found: %s',
    async (file, doubt) => {
      // Arrange
      await index({
        'web/templates/index.html': '<script src="/assets/app.js"></script>\n',
        'web/static/js/app.js': A,
        'web/static/js/other.js': A,
      });

      // Act
      const part = shown(`file:${file}`);

      // Assert
      expect(part.doubt).toMatchObject(doubt);
    }
  );

  it('is not said to use nothing where the file it names was not found', async () => {
    // Arrange
    await index({
      'web/templates/index.html': '<script src="/assets/app.js"></script>\n',
      'web/static/js/app.js': A,
    });

    // Act
    const page = shown('file:web/templates/index.html');

    // Assert
    expect(page.outgoing).toBe(1);
    expect(page.facts.map(one => one.text)).toEqual([
      'No file here was found to import it.',
    ]);
  });
});

describe('a Java or Kotlin package that spans folders', () => {
  const JAVA = 'src/main/java/com/acme';
  const TWO_MODULES: Files = {
    'a/pom.xml': '<project><artifactId>a</artifactId></project>',
    'b/pom.xml': '<project><artifactId>b</artifactId></project>',
    [`a/${JAVA}/Orders.java`]: 'package com.acme;\npublic class Orders {}\n',
    [`b/${JAVA}/App.java`]:
      'package com.acme;\nclass App { Orders o = new Orders(); }\n',
  };

  it('leaves the modules it is in not judged, and not unconnected', async () => {
    // Arrange
    await index(TWO_MODULES);

    // Act
    const layers = statementsOn('layers');

    // Assert
    expect(layers).toEqual(['Not judged: a, b']);
  });

  it.each([
    ['java', TWO_MODULES, 'package:a'],
    [
      'kotlin',
      {
        'x/A.kt': 'package com.acme\nclass A\n',
        'y/B.kt': 'package com.acme\nclass B(val a: A)\n',
      },
      'module:x',
    ],
  ])(
    'can be used from the other folder with no import: %s',
    async (language, files, id) => {
      // Arrange
      await index(files);

      // Act
      const part = shown(id);

      // Assert
      expect(part.doubt).toMatchObject({imports: 0, languages: [language]});
      expect(absencesOf(part)).toEqual([]);
    }
  );

  it('is tested by a test that declares it, wherever that stands', async () => {
    // Arrange
    await index({
      'src/com/acme/Orders.java': 'package com.acme;\npublic class Orders {}\n',
      'test/com/acme/OrdersTest.java':
        'package com.acme;\nclass OrdersTest { Orders o = new Orders(); }\n',
    });

    // Act
    const app = shown();

    // Assert
    expect(advisedOn(app, 'untested')).toEqual([]);
    expect(app.clear).toContain('untested');
  });

  it('is found by the name it declares, not by the folder it is in', async () => {
    // Arrange
    await index({
      'a/Orders.java': 'package com.acme;\npublic class Orders {}\n',
      'b/App.java': 'package x;\nimport com.acme.*;\nclass App { Orders o; }\n',
    });

    // Act
    const part = shown('file:a/Orders.java');

    // Assert
    expect(part.doubt).toMatchObject(ONE_IMPORT);
  });

  it('of one word is found by it too', async () => {
    // Arrange
    await index({
      'src/orders/Order.java': 'package orders;\npublic class Order {}\n',
      'src/web/Api.java':
        'package web;\nimport orders.*;\nclass Api { Order o; }\n',
    });

    // Act
    const part = shown('file:src/orders/Order.java');

    // Assert
    expect(part.doubt).toMatchObject({imports: 1, languages: []});
  });
});

describe('an import that begins as the name of a platform', () => {
  it.each([
    [
      'kotlinx.clock',
      'clock/Clock.kt',
      'package kotlinx.clock\nclass Clock\n',
      'ser/S.kt',
      'package kotlinx.ser\nimport kotlinx.clock.*\nclass S(val c: Clock)\n',
    ],
    [
      'javax.money',
      'money/Money.java',
      'package javax.money;\npublic class Money {}\n',
      'pay/Pay.java',
      'package com.acme;\nimport javax.money.*;\nclass Pay { Money m; }\n',
    ],
  ])(
    'is in doubt where a file here declares that package: %s',
    async (_, owner, declared, user, used) => {
      // Arrange
      await index({[owner]: declared, [user]: used});

      // Act
      const part = shown(`file:${owner}`);

      // Assert
      expect(part.doubt).toMatchObject(ONE_IMPORT);
    }
  );

  it('is of the platform where only a folder here has that name', async () => {
    // Arrange
    await index({
      'src/javax/crypto/Note.java':
        'package com.acme.notes;\npublic class Note {}\n',
      'src/web/Api.java':
        'package com.acme.web;\nimport javax.crypto.Cipher;\nclass Api { Cipher c; }\n',
    });

    // Act
    const part = shown('file:src/javax/crypto/Note.java');

    // Assert
    expect(part.doubt).toMatchObject({imports: 0, languages: []});
  });
});

describe('an import in Python', () => {
  it.each(['utils.py', 'svc/utils.py'])(
    'that fits a file beside the script and one at the top leads to neither, and both are in doubt: %s',
    async file => {
      // Arrange
      await index({
        'utils.py': 'x = 1\n',
        'svc/main.py': 'from utils import y\n',
        'svc/utils.py': 'y = 1\n',
      });

      // Act
      const part = shown(`file:${file}`);

      // Assert
      expect(part.connections).toEqual([]);
      expect(part.doubt).toMatchObject(ONE_IMPORT);
    }
  );

  it.each([
    [
      'the repository is the package itself',
      {'__init__.py': '', 'orders.py': 'a = 1\n'},
      'orders.py',
    ],
    [
      'the package has another folder',
      {'src/__init__.py': '', 'src/orders.py': 'a = 1\n'},
      'src/orders.py',
    ],
  ])(
    'is in doubt where any part of its name is a module here: %s',
    async (_, files, orders) => {
      // Arrange
      await index({...files, 'tests/test_o.py': 'from acme.orders import a\n'});

      // Act
      const part = shown(`file:${orders}`);

      // Assert
      expect(part.doubt).toMatchObject(ONE_IMPORT);
    }
  );
});

describe('an import of a module that comes with Python', () => {
  const SHOP = {
    'shop/__init__.py': '',
    'shop/orders.py': 'a = 1\n',
    'pkg/__init__.py': '',
  };

  it.each([
    ['pkg/mock.py', 'from unittest.mock import patch\n'],
    ['pkg/config.py', 'from logging.config import dictConfig\n'],
    ['pkg/abc.py', 'from collections.abc import Mapping\n'],
  ])(
    'leaves nothing in doubt where only a later part of its name is one here: %s',
    async (file, text) => {
      // Arrange
      await index({...SHOP, [file]: 'a = 1\n', 'tests/test_a.py': text});

      // Act
      const app = shown();

      // Assert
      expect(app.doubt).toMatchObject(NO_DOUBT);
      expect(app.notJudged).toEqual([]);
    }
  );

  it.each([
    ['pkg/logging.py', 'import logging\n'],
    ['pkg/logging/handlers.py', 'import logging.handlers\n'],
    ['pkg/logging/x/y.py', 'import logging.x.y\n'],
  ])(
    'leaves in doubt what has its name, and nothing else: %s',
    async (file, text) => {
      // Arrange
      await index({...SHOP, [file]: 'a = 1\n', 'tests/test_a.py': text});

      // Act
      const doubts = [file, 'shop/orders.py'].map(
        one => shown(`file:${one}`).doubt
      );

      // Assert
      expect(doubts).toMatchObject([ONE_IMPORT, NO_DOUBT]);
    }
  );
});

describe('a module of Zig', () => {
  const ORDERS = 'pub fn x() void {}\ntest "x" { x(); }\n';

  it('that another imports by a name is in doubt', async () => {
    // Arrange
    await index({
      'src/main.zig':
        'const o = @import("orders");\npub fn main() void { o.x(); }\n',
      'lib/orders.zig': ORDERS,
    });

    // Act
    const part = shown('file:lib/orders.zig');

    // Assert
    expect(part.doubt).toMatchObject(ONE_IMPORT);
  });

  it('without a test file is not judged, since a test can stand in the source', async () => {
    // Arrange
    await index({'lib/orders.zig': ORDERS});

    // Act
    const app = shown();

    // Assert
    expect(advisedOn(app, 'untested')).toEqual([]);
    expect(app.notJudged).toEqual(['untested']);
  });

  it('that a test file imports is tested', async () => {
    // Arrange
    await index({
      'lib/orders.zig': ORDERS,
      'checks/orders_test.zig': 'const o = @import("../lib/orders.zig");\n',
    });

    // Act
    const app = shown();

    // Assert
    expect(app.clear).toEqual(['circle', 'hub', 'long-file', 'untested']);
  });
});

describe('the tests of an application', () => {
  it.each([
    ['test.js', 'lib/orders.js', "import './lib/orders.js';\n"],
    ['checks/a_test.ts', 'lib/orders.ts', "import '../lib/orders.ts';\n"],
    ['checks/a-test.js', 'lib/orders.js', "require('../lib/orders');\n"],
    ['cypress/a.cy.ts', 'lib/orders.ts', "import '../lib/orders';\n"],
    [
      'checks/TestOrders.java',
      'lib/Orders.java',
      'package it;\nimport lib.Orders;\nclass TestOrders { Orders o; }\n',
    ],
  ])('are known by the name %s', async (test, source, text) => {
    // Arrange
    await index({
      'package.json': SHOP,
      [test]: text,
      [source]: source.endsWith('.java')
        ? 'package lib;\npublic class Orders {}\n'
        : A,
    });

    // Act
    const app = shown();

    // Assert
    expect(advisedOn(app, 'untested')).toEqual([]);
    expect(app.clear).toContain('untested');
  });

  it('do not include source in a folder named spec', async () => {
    // Arrange
    await index({
      'package.json': SHOP,
      'src/spec/parse.ts':
        "import {a} from '../util/u';\nexport const b = a;\n",
      'src/util/u.ts': A,
    });

    // Act
    const app = shown();

    // Assert
    expect(app.advice.map(one => `${one.part}: ${one.measured}`)).toEqual([
      'module:src/util: No file recognised as a test was found to import from it.',
      'module:src/spec: No file recognised as a test was found to import from it.',
    ]);
  });
});

describe('the modules of a Rust crate', () => {
  it('make no circle by declaring a file, though the connection is shown', async () => {
    // Arrange
    await index({
      'src/lib.rs': 'mod config;\nmod orders;\n',
      'src/config.rs': 'pub fn c() {}\n',
      'src/orders/mod.rs': 'use crate::config;\n',
    });

    // Act
    const part = shown('package:src');

    // Assert
    expect(advisedOn(part, 'circle')).toEqual([]);
    expect(part.connections).toEqual([
      {from: 'module:src', to: 'module:src/orders', files: 1},
      {from: 'module:src/orders', to: 'module:src', files: 1},
    ]);
  });

  it('make one where they use each other', async () => {
    // Arrange
    await index({
      'src/lib.rs': 'mod config;\nmod orders;\n',
      'src/config.rs': 'use crate::orders;\npub fn c() {}\n',
      'src/orders/mod.rs': 'use crate::config;\n',
    });

    // Act
    const part = shown('package:src');

    // Assert
    expect(advisedOn(part, 'circle')).toEqual(['module:src']);
  });
});

describe('an import that has the name of a library', () => {
  const OWN: Files = {
    'src/redis/client.ts': A,
    'src/app/m.ts': "import {a} from 'redis/client';\nexport const b = a;\n",
  };

  it.each([
    ['a file here can carry it', SHOP, OWN, []],
    [
      'the manifest lists the library',
      '{"name": "shop", "dependencies": {"redis": "5.0.0"}}',
      OWN,
      ['redis: 1 file imports it'],
    ],
    [
      'nothing here has its name',
      SHOP,
      {
        'src/app/m.ts':
          "import {a} from 'redis/client';\nexport const b = a;\n",
      },
      ['redis: 1 file imports it'],
    ],
    [
      'a package here has it, whose folder has another',
      SHOP,
      {
        'packages/cache/package.json': '{"name": "redis"}',
        'packages/cache/lib/a.ts': A,
        'src/app/m.ts': "import {a} from 'redis';\nexport const b = a;\n",
      },
      [],
    ],
  ])('is told as %s', async (_, manifest, files, told) => {
    // Arrange
    await index({'package.json': manifest, ...files});

    // Act
    const stored = statementsOn('stored-data');

    // Assert
    expect(stored).toEqual(told);
  });
});

describe('a file that is indexed but too large to be read', () => {
  const LIMIT = 1_000_000;

  /** Source of exactly so many bytes, which imports the file beside it. */
  function sourceOf(bytes: number): string {
    const code = "import {b} from '../b/b';\nexport const a = b;\n//";
    return code + 'x'.repeat(bytes - code.length);
  }

  const withFile = (bytes: number): Files => ({
    'package.json': SHOP,
    'src/a/a.ts': sourceOf(bytes),
    'src/b/b.ts': 'export const b = 1;\n',
    'tools/run.py': 'x = 1\n',
  });

  it('keeps it from being said that nothing imports another', async () => {
    // Arrange
    await index(withFile(LIMIT + 1));

    // Act
    const part = shown('module:src/b');

    // Assert
    expect(part.doubt).toEqual({
      imports: 0,
      languages: [],
      unread: ['files of more than 1 MB'],
    });
    expect(part.facts.map(one => one.text)).not.toContain(
      'No module here was found to import it.'
    );
    expect(part.notJudged).toEqual(['circle', 'hub', 'untested']);
    expect(describeArchitecture(part)).toContain(
      '- files of more than 1 MB are not read, so connections may be missing.'
    );
  });

  it('is not said to depend on nothing itself', async () => {
    // Arrange
    await index(withFile(LIMIT + 1));

    // Act
    const parts = ['file:src/a/a.ts', 'module:src/a'].map(one => shown(one));

    // Assert
    expect(
      parts.flatMap(one => one.facts.map(({text}) => text)).join('\n')
    ).not.toContain('found to depend on 0');
    expect(parts.map(one => one.clear.includes('circle'))).toEqual([
      false,
      false,
    ]);
  });

  it('is listed with the least it can depend on', async () => {
    // Arrange
    await index(withFile(LIMIT + 1));

    // Act
    const text = describeArchitecture(shown('package:.'));

    // Assert
    expect(text).toMatch(/- module:src\/a, 1 file, depends on at least 0,/);
  });

  it('puts nothing in doubt in a language that cannot import it', async () => {
    // Arrange
    await index(withFile(LIMIT + 1));

    // Act
    const part = shown('file:tools/run.py');

    // Assert
    expect(part.doubt).toEqual({imports: 0, languages: [], unread: []});
  });

  it('is one of more than 1,000,000 bytes, and none of just as many', async () => {
    // Arrange
    await index(withFile(LIMIT));

    // Act
    const part = shown('module:src/b');

    // Assert
    expect(part.doubt).toEqual({imports: 0, languages: [], unread: []});
    expect(part.facts.map(one => one.text)).toContain(
      '1 module here was found to import it.'
    );
  });

  it('is named after the kinds not read, and before the files past the first 50,000', async () => {
    // Arrange
    await index({...withFile(LIMIT + 1), 'src/App.vue': ''});
    store.write(tx =>
      appendEvent(tx, {
        kind: 'index.refreshed',
        actor: 'cli:ada',
        payload: {
          files: 3,
          added: 0,
          changed: 0,
          removed: 0,
          restamped: 0,
          unread: {'.vue': 1},
          overLimit: 3,
        },
      })
    );

    // Act
    const part = shown('module:src/b');

    // Assert
    expect(part.doubt).toMatchObject({
      unread: [
        'Vue files',
        'files of more than 1 MB',
        'files past the first 50,000',
      ],
    });
  });
});

describe('an import of a path that the exports of a package do not settle', () => {
  it.each([
    ['a pattern', {'./*': './src/*.ts'}],
    ['a file that is not there', {'./u': './src/moved/u.ts'}],
    ['types alone', {'./u': {types: './src/u.d.ts'}}],
  ])('is in doubt for the files of that package: %s', async (_, exported) => {
    // Arrange
    await index({
      'package.json': SHOP,
      'packages/kit/package.json': JSON.stringify({
        name: 'kit',
        exports: exported,
      }),
      'packages/kit/src/u.ts': A,
      'packages/kit/src/u.d.ts': 'export declare const a: number;\n',
      'web/m.ts': "import {a} from 'kit/u';\nexport const b = a;\n",
    });

    // Act
    const part = shown('file:packages/kit/src/u.ts');

    // Assert
    expect(part.doubt).toMatchObject(ONE_IMPORT);
  });
});

describe('an index by an earlier version, which did not record what it did not read', () => {
  const EARLIER = 'files an earlier version of lilcaddie did not name';
  const MIXED: Files = {
    'package.json': SHOP,
    'src/lib/db.ts': A,
    'tools/run.py': 'x = 1\n',
    'src/orders/Order.java': 'package orders;\npublic class Order {}\n',
    'web/index.html': '<p id="a"></p>\n',
  };

  /** Records a refresh as such a version did. */
  function recordEarlier(): void {
    store.write(tx =>
      appendEvent(tx, {
        kind: 'index.refreshed',
        actor: 'cli:ada',
        payload: {files: 4, added: 4, changed: 0, removed: 0, restamped: 0},
      })
    );
  }

  it.each([
    'src/lib/db.ts',
    'tools/run.py',
    'src/orders/Order.java',
    'web/index.html',
  ])('puts every file in doubt, whatever its language: %s', async file => {
    // Arrange
    await index(MIXED);
    recordEarlier();

    // Act
    const part = shown(`file:${file}`);

    // Assert
    expect(part.doubt).toEqual({imports: 0, languages: [], unread: [EARLIER]});
    expect(absencesOf(part)).toEqual([]);
    expect(part.notJudged).toEqual(['hub']);
  });

  it('is told with the application', async () => {
    // Arrange
    await index(MIXED);
    recordEarlier();

    // Act
    const text = describeArchitecture(shown());

    // Assert
    expect(text).toContain(
      `- ${EARLIER} are not read, so connections may be missing.`
    );
  });

  it('is so no longer once the source is indexed again, though no file changed', async () => {
    // Arrange
    await index(MIXED);
    recordEarlier();

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(shown().doubt).toEqual({imports: 0, languages: [], unread: []});
  });
});

describe('a folder with the name of tests', () => {
  const RUN = "import {a} from '../lib/db';\nexport const b = a;\n";

  it.each([
    ['test/run.ts', []],
    ['packages/api/test/run.ts', []],
    ['packages/api/src/commands/test/run.ts', ['module:LIB', 'module:RUN']],
    ['packages/api/lib/commands/test/run.ts', ['module:LIB', 'module:RUN']],
  ])(
    'holds tests at the top and in a package, and elsewhere only those named so: %s, %j',
    async (run, advised) => {
      // Arrange
      const folder = path.posix.dirname(run);
      const lib = path.posix.join(folder, '../lib');
      await index({
        'package.json': SHOP,
        'packages/api/package.json': '{"name": "api"}',
        [run]: RUN,
        [`${lib}/db.ts`]: A,
      });

      // Act
      const app = shown();

      // Assert
      expect(advisedOn(app, 'untested')).toEqual(
        advised.map(one => one.replace('LIB', lib).replace('RUN', folder))
      );
    }
  );
});

describe('a file in a folder named specs, whose own name is not that of a test', () => {
  it.each([
    ['module:src/a', [], ['untested']],
    ['module:src/b', ['module:src/b'], []],
  ])(
    'keeps what it imports from being judged as untested, and nothing else: %s, %j, %j',
    async (id, advised, notJudged) => {
      // Arrange
      await index({
        'package.json': SHOP,
        'src/a/a.ts': A,
        'src/b/b.ts': A,
        'specs/a.ts': "import {a} from '../src/a/a';\nexport const b = a;\n",
      });

      // Act
      const part = shown(id);

      // Assert
      expect(advisedOn(part, 'untested')).toEqual(advised);
      expect(part.notJudged).toEqual(notJudged);
    }
  );
});
