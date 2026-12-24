import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {eq} from 'drizzle-orm';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {indexedFiles} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {
  buildGraph,
  hiddenFrom,
  hiddenUses,
  isTestFile,
  levelOf,
  readGraph,
  type Graph,
  type GraphInput,
} from './graph.js';
import {parsePart} from './parts.js';

const API = {name: '@shop/api', dir: 'packages/api'};
const STORE = {name: '@shop/store', dir: 'packages/store'};

function file(path: string): GraphInput['files'][number] {
  return {path, language: 'typescript', size: 10, sha256: path};
}

/** Two packages: the routes of one read the database of the other. */
function shop(): Graph {
  return buildGraph({
    packages: [API, STORE],
    files: [
      'packages/api/src/server.ts',
      'packages/api/src/routes/orders.ts',
      'packages/api/src/routes/users.ts',
      'packages/store/src/db.ts',
      'packages/store/src/db.test.ts',
    ].map(file),
    imports: [
      {
        from: 'packages/api/src/server.ts',
        to: 'packages/api/src/routes/orders.ts',
      },
      {
        from: 'packages/api/src/server.ts',
        to: 'packages/api/src/routes/users.ts',
      },
      {
        from: 'packages/api/src/routes/orders.ts',
        to: 'packages/store/src/db.ts',
      },
      {
        from: 'packages/api/src/routes/users.ts',
        to: 'packages/store/src/db.ts',
      },
      {from: 'packages/store/src/db.test.ts', to: 'packages/store/src/db.ts'},
    ],
    unresolved: [],
  });
}

function open(graph: Graph, id: string): ReturnType<typeof levelOf> {
  const part = parsePart(id);
  if (part === null) throw new Error(`${id} is no id of a part`);
  return levelOf(graph, part);
}

/** One module of `count` files, where every file after the first imports the first. */
function star(count: number): Graph {
  const files = Array.from(
    {length: count},
    (_, index) => `src/f${String(index).padStart(3, '0')}.ts`
  );
  return buildGraph({
    packages: [{name: 'star', dir: '.'}],
    files: files.map(file),
    imports: files.slice(1).map(from => ({from, to: 'src/f000.ts'})),
    unresolved: [],
  });
}

describe('the application opened', () => {
  it('holds one part for each package, with what each depends on', () => {
    // Arrange
    const graph = shop();

    // Act
    const level = open(graph, 'app');

    // Assert
    expect(level?.parts).toEqual([
      {
        id: 'package:packages/api',
        kind: 'package',
        name: '@shop/api',
        files: 3,
        dependsOn: 1,
        dependedOnBy: 0,
        drawn: true,
        certain: true,
      },
      {
        id: 'package:packages/store',
        kind: 'package',
        name: '@shop/store',
        files: 2,
        dependsOn: 0,
        dependedOnBy: 1,
        drawn: true,
        certain: true,
      },
    ]);
  });

  it('connects the importing package to the imported one, counting the files that import', () => {
    // Arrange
    const graph = shop();

    // Act
    const level = open(graph, 'app');

    // Assert
    expect(level?.connections).toEqual([
      {from: 'package:packages/api', to: 'package:packages/store', files: 2},
    ]);
  });

  it('shows a package that holds no source files', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'config', dir: 'packages/config'}],
      files: [],
      imports: [],
      unresolved: [],
    });

    // Act
    const level = open(graph, 'app');

    // Assert
    expect(level?.parts.map(part => [part.id, part.files])).toEqual([
      ['package:packages/config', 0],
    ]);
  });

  it('holds one part for each top-level folder with source files where there are no packages', () => {
    // Arrange
    const graph = buildGraph({
      packages: [],
      files: ['src/a.py', 'src/deep/b.py', 'tools/c.py'].map(file),
      imports: [],
      unresolved: [],
    });

    // Act
    const level = open(graph, 'app');

    // Assert
    expect(level?.parts.map(part => [part.id, part.files])).toEqual([
      ['package:src', 2],
      ['package:tools', 1],
    ]);
  });
});

describe('a package opened', () => {
  it('holds its modules', () => {
    // Arrange
    const graph = shop();

    // Act
    const level = open(graph, 'package:packages/api');

    // Assert
    expect(level?.parts.map(part => [part.id, part.files])).toEqual([
      ['module:packages/api/src', 1],
      ['module:packages/api/src/routes', 2],
    ]);
  });

  it('shows the outside packages it is connected to apart from its modules', () => {
    // Arrange
    const graph = shop();

    // Act
    const level = open(graph, 'package:packages/api');

    // Assert
    expect(level?.outside.map(part => part.id)).toEqual([
      'package:packages/store',
    ]);
    expect(level?.connections).toEqual([
      {
        from: 'module:packages/api/src',
        to: 'module:packages/api/src/routes',
        files: 1,
      },
      {
        from: 'module:packages/api/src/routes',
        to: 'package:packages/store',
        files: 2,
      },
    ]);
  });
});

describe('a module opened', () => {
  it('holds its files, with the path that leads to it', () => {
    // Arrange
    const graph = shop();

    // Act
    const level = open(graph, 'module:packages/api/src/routes');

    // Assert
    expect(level?.parts.map(part => part.id)).toEqual([
      'file:packages/api/src/routes/orders.ts',
      'file:packages/api/src/routes/users.ts',
    ]);
    expect(level?.path.map(step => step.id)).toEqual([
      'app',
      'package:packages/api',
      'module:packages/api/src/routes',
    ]);
  });

  it('shows the outside modules it is connected to', () => {
    // Arrange
    const graph = shop();

    // Act
    const level = open(graph, 'module:packages/api/src/routes');

    // Assert
    expect(level?.outside.map(part => part.id)).toEqual([
      'module:packages/api/src',
      'module:packages/store/src',
    ]);
  });

  it('draws all of 40 files', () => {
    // Arrange
    const graph = star(40);

    // Act
    const level = open(graph, 'module:src');

    // Assert
    expect(level?.parts.filter(part => part.drawn)).toHaveLength(40);
    expect(level?.leftOut).toBe(0);
  });

  it('draws 40 of 41 files, leaving out the one with the fewest connections, and still lists it', () => {
    // Arrange
    const files = star(41);
    const lonely = buildGraph({
      packages: [{name: 'star', dir: '.'}],
      files: [...files.files.values()],
      imports: [...files.files.keys()]
        .filter(path => path !== 'src/f000.ts' && path !== 'src/f007.ts')
        .map(from => ({from, to: 'src/f000.ts'})),
      unresolved: [],
    });

    // Act
    const level = open(lonely, 'module:src');

    // Assert
    expect(level?.leftOut).toBe(1);
    expect(level?.parts).toHaveLength(41);
    expect(
      level?.parts.filter(part => !part.drawn).map(part => part.id)
    ).toEqual(['file:src/f007.ts']);
  });
});

describe('a feature opened', () => {
  it('holds the files that carry it, whatever package they are in', () => {
    // Arrange
    const feature = {
      slug: 'orders',
      name: 'Orders',
      files: ['packages/api/src/routes/orders.ts', 'packages/store/src/db.ts'],
    };

    // Act
    const level = levelOf(shop(), {kind: 'feature', name: 'orders'}, [feature]);

    // Assert
    expect(level?.parts.map(part => part.id)).toEqual([
      'file:packages/api/src/routes/orders.ts',
      'file:packages/store/src/db.ts',
    ]);
    expect(level?.connections).toEqual([
      {
        from: 'file:packages/api/src/routes/orders.ts',
        to: 'file:packages/store/src/db.ts',
        files: 1,
      },
    ]);
    expect(level?.path.map(step => step.name)).toEqual([
      'Application',
      'Orders',
    ]);
  });
});

describe('a part that does not exist', () => {
  it.each(['package:gone', 'module:gone', 'file:gone.ts', 'feature:gone'])(
    '%s opens nothing',
    id => {
      // Arrange
      const graph = shop();

      // Act
      const level = open(graph, id);

      // Assert
      expect(level).toBeNull();
    }
  );
});

describe('the files outside every package', () => {
  it('are in a part of their own, for the root of the repository', () => {
    // Arrange
    const graph = buildGraph({
      packages: [API],
      files: ['build.ts', 'packages/api/src/server.ts'].map(file),
      imports: [],
      unresolved: [],
    });

    // Act
    const level = open(graph, 'app');

    // Assert
    expect(level?.parts.map(part => [part.id, part.name, part.files])).toEqual([
      ['package:.', 'repository root', 1],
      ['package:packages/api', '@shop/api', 1],
    ]);
  });
});

describe('the 40 parts of a diagram', () => {
  it('count the outside ones too', () => {
    // Arrange
    const outside = Array.from(
      {length: 40},
      (_, index) => `p${String(index).padStart(2, '0')}`
    );
    const graph = buildGraph({
      packages: ['hub', ...outside].map(name => ({name, dir: name})),
      files: ['hub/x.ts', ...outside.map(name => `${name}/x.ts`)].map(file),
      imports: outside.map(name => ({from: 'hub/x.ts', to: `${name}/x.ts`})),
      unresolved: [],
    });

    // Act
    const level = open(graph, 'package:hub');

    // Assert
    expect(level?.leftOut).toBe(1);
    expect(level?.parts.map(part => part.drawn)).toEqual([true]);
    expect(level?.outside).toHaveLength(40);
    expect(level?.outside.filter(part => part.drawn)).toHaveLength(39);
  });
});

describe('a file of tests', () => {
  it.each([
    'src/order.test.ts',
    'src/order.tests.ts',
    'src/order_test.go',
    'src/order_test.py',
    'src/test_order.py',
    'src/conftest.py',
    'conftest.py',
    'shop/tests.py',
    'src/tests.rs',
    'src/OrderSpec.kt',
    'src/OrderSpec.java',
    'src/OrderIT.java',
    'src/OrderIT.kt',
    'src/Order2IT.java',
    'src/Order2IT.kt',
    'src/test/java/Helper.java',
    'e2e/buy.ts',
    'spec/buy.spec.ts',
    'packages/api/e2e/buy.ts',
    'test.js',
    'src/tests.ts',
    'src/order_test.ts',
    'src/order_test.js',
    'src/order_test.zig',
    'src/order-test.js',
    'src/order-spec.ts',
    'src/order.cy.ts',
    'src/TestOrder.java',
    'src/TestOrder.kt',
    'test/helper.ts',
    'tests/unit/helper.ts',
    'src/test/helper.ts',
    'src/tests/helper.py',
    'api/src/test/java/com/acme/Helper.java',
    'src/commands/test/run.test.ts',
    'src/commands/__tests__/run.ts',
    'specs/order.spec.ts',
  ])('is known by its name or its folder: %s', path => {
    // Arrange
    const expected = true;

    // Act
    const known = isTestFile(path);

    // Assert
    expect(known).toBe(expected);
  });

  it.each([
    'src/order.ts',
    'src/contests.py',
    'src/myconftest.py',
    'src/latest.rs',
    'src/Inspec.kt',
    'src/Habit.java',
    'src/AUDIT.java',
    'src/AUDIT.kt',
    'src/IT.java',
    'IT.kt',
    'inspec/buy.ts',
    'latest/buy.ts',
    'spec/buy.ts',
    'src/spec/parse.ts',
    'src/latest.js',
    'src/contest.ts',
    'src/contests.ts',
    'src/Testimonial.java',
    'src/Testimonial.kt',
    'src/commands/test/run.ts',
    'src/commands/tests/run.py',
    'packages/cli/src/commands/test/run.ts',
    'src/main/java/com/acme/test/Run.java',
    'specs/order.ts',
  ])('is not taken from a name that only looks like one: %s', path => {
    // Arrange
    const expected = false;

    // Act
    const known = isTestFile(path);

    // Assert
    expect(known).toBe(expected);
  });
});

describe('the indexed source', () => {
  let root: string;
  let store: Store;

  beforeEach(() => {
    clearLilCaddieEnv();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-graph-'));
    store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  });

  afterEach(() => {
    store.close();
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('is on the map without the gates that lilcaddie keeps beside it', async () => {
    // Arrange
    writeFixture(root, 'src/orders.ts', 'export {};\n');
    writeFixture(root, '.lilcaddie/gates/ok.mjs', 'export {};\n');
    await new Engine({store, root, loops: new Map()}).refreshCodeMap();

    // Act
    const graph = readGraph(store.db, []);

    // Assert
    expect([...(graph?.files.keys() ?? [])]).toEqual(['src/orders.ts']);
  });

  it.each([
    ['takes too long to read', 1_000_000, 'files that take too long to read'],
    ['is larger than 1 MB', 1_000_001, 'files of more than 1 MB'],
  ])(
    'names an indexed file that was not parsed by the reason: it %s',
    async (_, size, words) => {
      // Arrange
      writeFixture(root, 'src/a.ts', 'export {};\n');
      writeFixture(root, 'src/b.ts', 'export {};\n');
      await new Engine({store, root, loops: new Map()}).refreshCodeMap();
      store.write(tx => {
        tx.update(indexedFiles)
          .set({parsed: false, size})
          .where(eq(indexedFiles.path, 'src/a.ts'))
          .run();
      });

      // Act
      const graph = readGraph(store.db, []);

      // Assert
      expect(graph && hiddenFrom(graph, ['src/b.ts']).unread).toEqual([words]);
    }
  );

  it('is no map where it was never indexed', () => {
    // Arrange
    const {db} = store;

    // Act
    const graph = readGraph(db, []);

    // Assert
    expect(graph).toBeNull();
  });
});

describe('what the index or a feature names that is not there', () => {
  it('is no connection where an import leads to a file that is not indexed', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: [file('src/a.ts')],
      imports: [{from: 'src/a.ts', to: 'src/gone.ts'}],
      unresolved: [],
    });

    // Act
    const level = open(graph, 'file:src/a.ts');

    // Assert
    expect(level?.part.dependsOn).toBe(0);
    expect(level?.connections).toEqual([]);
  });

  it('is not among the files of a feature once a file is gone', () => {
    // Arrange
    const feature = {
      slug: 'orders',
      name: 'Orders',
      files: ['packages/store/src/db.ts', 'packages/store/src/gone.ts'],
    };

    // Act
    const level = levelOf(shop(), {kind: 'feature', name: 'orders'}, [feature]);

    // Assert
    expect(level?.part.files).toBe(1);
    expect(level?.parts.map(part => part.id)).toEqual([
      'file:packages/store/src/db.ts',
    ]);
  });
});

describe('two packages in one folder', () => {
  it('are one part with both names', () => {
    // Arrange
    const graph = buildGraph({
      packages: [
        {name: 'shop', dir: 'shop'},
        {name: 'shop-tools', dir: 'shop'},
      ],
      files: [file('shop/a.ts')],
      imports: [],
      unresolved: [],
    });

    // Act
    const level = open(graph, 'app');

    // Assert
    expect(level?.parts.map(part => [part.id, part.name])).toEqual([
      ['package:shop', 'shop, shop-tools'],
    ]);
  });
});

type Language = GraphInput['files'][number]['language'];

/** The files of an application by path, each with its language, and the imports in them. */
function graphOf(
  files: Readonly<Record<string, Language>>,
  unresolved: ReadonlyArray<readonly [file: string, target: string]>,
  more: Partial<GraphInput> = {}
): Graph {
  return buildGraph({
    packages: [],
    files: Object.entries(files).map(([path, language]) => ({
      path,
      language,
      size: 10,
      sha256: path,
    })),
    imports: [],
    unresolved: unresolved.map(([from, target]) => ({file: from, target})),
    ...more,
  });
}

const NOTHING = {imports: 0, languages: [], unread: []};
const ONE_IMPORT = {imports: 1, languages: [], unread: []};

describe('what could hide that something uses a TypeScript or JavaScript file', () => {
  const FILES = {
    'src/web/page.ts': 'typescript',
    'src/lib/db.ts': 'typescript',
  } as const;
  const DEPENDENCIES = ['zod', '@scope/kit', 'pg'];

  it.each([
    './gone.js',
    'node:fs',
    'node:test',
    'fs',
    'fs/promises',
    'zod',
    'zod/v4',
    '@scope/kit',
    '@scope/kit/deep/file',
    'pg/lib/client',
  ])(
    'is nothing where the import is relative, built into Node or of a listed dependency: %s',
    target => {
      // Arrange
      const graph = graphOf(FILES, [['src/web/page.ts', target]], {
        dependencies: DEPENDENCIES,
      });

      // Act
      const doubt = hiddenFrom(graph, ['src/lib/db.ts']);

      // Assert
      expect(doubt).toEqual(NOTHING);
    }
  );

  it.each([
    '@/lib/db',
    '~/lib/db',
    '#lib/db',
    '@orders/a',
    '$lib/db',
    'src/lib/db',
    'lib/db',
    'zodiac',
    '@scope/other',
    '@scope',
    'fsevents',
    '../api/gone.js',
  ])('is any other import: %s', target => {
    // Arrange
    const graph = graphOf(FILES, [['src/web/page.ts', target]], {
      dependencies: DEPENDENCIES,
    });

    // Act
    const doubt = hiddenFrom(graph, ['src/lib/db.ts']);

    // Assert
    expect(doubt).toEqual(ONE_IMPORT);
  });

  it('is a library too where no manifest is known to list it', () => {
    // Arrange
    const graph = graphOf(FILES, [['src/web/page.ts', 'zod']]);

    // Act
    const doubt = hiddenFrom(graph, ['src/lib/db.ts']);

    // Assert
    expect(doubt).toEqual(ONE_IMPORT);
  });

  it('is counted once for each import of each file', () => {
    // Arrange
    const graph = graphOf(
      {...FILES, 'src/web/other.tsx': 'tsx', 'src/web/old.js': 'javascript'},
      [
        ['src/web/page.ts', '@/lib/db'],
        ['src/web/page.ts', '@/lib/other'],
        ['src/web/other.tsx', '@/lib/db'],
        ['src/web/old.js', '@/lib/db'],
        ['src/web/old.js', './gone.js'],
      ]
    );

    // Act
    const doubt = hiddenFrom(graph, ['src/lib/db.ts']);

    // Assert
    expect(doubt).toEqual({imports: 4, languages: [], unread: []});
  });

  it.each([
    ['src/lib/db.tsx', 'tsx', 1],
    ['src/lib/db.js', 'javascript', 1],
    ['src/lib/db.py', 'python', 0],
    ['src/lib/Db.java', 'java', 0],
  ] as const)(
    'reaches the files such an import can lead to, and no others: %s (%s), %i',
    (path, language, imports) => {
      // Arrange
      const graph = graphOf({'src/page.ts': 'typescript', [path]: language}, [
        ['src/page.ts', '@/lib/db'],
      ]);

      // Act
      const doubt = hiddenFrom(graph, [path]);

      // Assert
      expect(doubt).toMatchObject({imports});
    }
  );
});

describe('an import that begins with the name of a package of the application', () => {
  /** `web` imports `target`; `core` and `core-utils` are packages beside it. */
  function workspace(target: string): Graph {
    return graphOf(
      {
        'packages/core/src/main.ts': 'typescript',
        'packages/core-utils/src/main.ts': 'typescript',
        'packages/web/src/page.ts': 'typescript',
      },
      [['packages/web/src/page.ts', target]],
      {
        packages: [
          {name: '@acme/core', dir: 'packages/core'},
          {name: '@acme/core-utils', dir: 'packages/core-utils'},
          {name: '@acme/web', dir: 'packages/web'},
        ],
        // A workspace lists its own packages as dependencies of each other.
        dependencies: ['@acme/core', '@acme/core-utils'],
      }
    );
  }

  it.each(['@acme/core', '@acme/core/db'])(
    'puts that package in doubt: %s',
    target => {
      // Arrange
      const graph = workspace(target);

      // Act
      const doubt = hiddenFrom(graph, ['packages/core/src/main.ts']);

      // Assert
      expect(doubt).toEqual(ONE_IMPORT);
    }
  );

  it.each(['packages/core-utils/src/main.ts', 'packages/web/src/page.ts'])(
    'leaves every other package without doubt: %s',
    other => {
      // Arrange
      const graph = workspace('@acme/core/db');

      // Act
      const doubt = hiddenFrom(graph, [other]);

      // Assert
      expect(doubt).toEqual(NOTHING);
    }
  );
});

describe('what could hide that something uses a Python file', () => {
  const FILES = {
    'backend/shop/api.py': 'python',
    'backend/shop/orders.py': 'python',
    'tools/stubs.pyi': 'python',
  } as const;

  it.each([
    ['json', 0],
    ['requests.adapters', 0],
    ['shops.carts', 0],
    ['shops.orders', 1],
    ['shop.orders', 1],
    ['shop', 1],
    ['numpy.orders', 1],
    ['.gone', 1],
    ['orders', 1],
    ['stubs', 1],
    ['.', 1],
  ])(
    'is a relative import, or one with a name in it that is a folder or a file anywhere: %s, %i',
    (target, imports) => {
      // Arrange
      const graph = graphOf(FILES, [['backend/shop/api.py', target]]);

      // Act
      const doubt = hiddenFrom(graph, ['backend/shop/orders.py']);

      // Assert
      expect(doubt).toEqual({imports, languages: [], unread: []});
    }
  );

  it.each([
    ['a file beside it', 'app/orders.py', 1],
    ['the package in a folder beside it', 'app/services/__init__.py', 1],
    ['no file elsewhere', 'tools/run.py', 0],
  ])(
    'is an import found to lead to an __init__.py, which may mean %s',
    (_, used, imports) => {
      // Arrange
      const graph = graphOf(
        {
          'app/__init__.py': 'python',
          'app/orders.py': 'python',
          'app/services/__init__.py': 'python',
          'tools/run.py': 'python',
          'tests/test_orders.py': 'python',
        },
        [],
        {imports: [{from: 'tests/test_orders.py', to: 'app/__init__.py'}]}
      );

      // Act
      const doubt = hiddenFrom(graph, [used]);

      // Assert
      expect(doubt).toEqual({imports, languages: [], unread: []});
    }
  );
});

describe('what could hide that something uses a Java or Kotlin module', () => {
  const ORDERS = 'src/main/java/com/acme/orders/Order.java';

  it.each([
    ['java.util.List', 0],
    ['javax.crypto.Cipher', 0],
    ['jdk.jfr.Event', 0],
    ['org.junit.jupiter.api.Test', 0],
    ['com.google.gson.Gson', 0],
    ['com.acme.orders', 1],
    ['com.acme.gone.Thing', 1],
    ['javafx.scene.Node', 0],
  ])(
    'is, in Java, an import whose first two names end a folder: %s, %i',
    (target, imports) => {
      // Arrange
      const api = 'src/main/java/com/acme/web/Api.java';
      const graph = graphOf({[ORDERS]: 'java', [api]: 'java'}, [[api, target]]);

      // Act
      const doubt = hiddenFrom(graph, [ORDERS]);

      // Assert
      expect(doubt).toEqual({imports, languages: [], unread: []});
    }
  );

  it.each([
    ['java.util.UUID', 0],
    ['javax.inject.Inject', 0],
    ['kotlin.math.max', 0],
    ['kotlinx.coroutines.launch', 0],
    ['android.os.Bundle', 0],
    ['androidx.room.Room', 0],
    ['b', 1],
    ['com.acme.orders.total', 1],
    ['org.elsewhere.Thing', 1],
  ])(
    'is, in Kotlin, any import that is not of the platform, whatever the folders: %s, %i',
    (target, imports) => {
      // Arrange
      const graph = graphOf({'src/b/B.kt': 'kotlin', 'src/c/C.kt': 'kotlin'}, [
        ['src/c/C.kt', target],
      ]);

      // Act
      const doubt = hiddenFrom(graph, ['src/b/B.kt']);

      // Assert
      expect(doubt).toEqual({imports, languages: [], unread: []});
    }
  );

  it('is an import in Java for a Kotlin file too, since each can use the other', () => {
    // Arrange
    const api = 'src/main/java/com/acme/web/Api.java';
    const order = 'src/main/kotlin/com/acme/orders/Order.kt';
    const graph = graphOf({[api]: 'java', [order]: 'kotlin'}, [
      [api, 'com.acme.orders'],
    ]);

    // Act
    const doubt = hiddenFrom(graph, [order]);

    // Assert
    expect(doubt).toEqual(ONE_IMPORT);
  });

  it.each(['java', 'kotlin'] as const)(
    'is, for one %s file, the files beside it, which use it with no import',
    language => {
      // Arrange
      const graph = graphOf(
        {'shop/Order': language, 'shop/Desk': language},
        []
      );

      // Act
      const doubt = hiddenFrom(graph, ['shop/Order']);

      // Assert
      expect(doubt).toEqual({imports: 0, languages: [language], unread: []});
    }
  );

  it.each(['java', 'kotlin'] as const)(
    'is nothing, for the whole of a %s package, in the files it holds',
    language => {
      // Arrange
      const graph = graphOf(
        {'shop/Order': language, 'shop/Desk': language},
        []
      );

      // Act
      const doubt = hiddenFrom(graph, ['shop/Order', 'shop/Desk']);

      // Assert
      expect(doubt).toEqual(NOTHING);
    }
  );
});

describe('a language in which use needs no import that can be followed', () => {
  const MIXED = {
    'shop/lib.rs': 'rust',
    'shop/Order.cs': 'csharp',
    'shop/order.go': 'go',
    'shop/order.ts': 'typescript',
  } as const;

  it.each([
    ['shop/lib.rs', ['rust']],
    ['shop/Order.cs', ['csharp']],
    ['shop/order.go', ['go']],
    ['shop/order.ts', []],
  ])(
    'hides what uses its own files, though none has an import: %s, %j',
    (path, languages) => {
      // Arrange
      const graph = graphOf(MIXED, []);

      // Act
      const doubt = hiddenFrom(graph, [path]);

      // Assert
      expect(doubt).toEqual({imports: 0, languages, unread: []});
    }
  );

  it('is named once, in order, with the others', () => {
    // Arrange
    const graph = graphOf({...MIXED, 'shop/main.rs': 'rust'}, []);

    // Act
    const doubt = hiddenFrom(graph, [...graph.files.keys()]);

    // Assert
    expect(doubt).toEqual({
      imports: 0,
      languages: ['csharp', 'go', 'rust'],
      unread: [],
    });
  });
});

describe('what could hide that something uses a file of Zig or a page', () => {
  it.each([
    ['zig', 'std', 0],
    ['zig', 'builtin', 0],
    ['zig', 'root', 0],
    ['zig', 'lib/tools', 1],
    ['zig', 'gone.zig', 1],
    ['html', 'https://cdn.example.com/a.js', 0],
    ['html', 'lib/gone.js', 0],
  ] as const)(
    'is, in %s, for an import of %s: %i',
    (language, target, imports) => {
      // Arrange
      const graph = graphOf({'lib/a': language, 'web/b': language}, [
        ['web/b', target],
      ]);

      // Act
      const doubt = hiddenFrom(graph, ['lib/a']);

      // Assert
      expect(doubt).toEqual({imports, languages: [], unread: []});
    }
  );
});

describe('what could hide a use from no file at all', () => {
  it('is nothing, as for a package without source files', () => {
    // Arrange
    const graph = graphOf({'src/a.ts': 'typescript'}, [['src/a.ts', '@/b']]);

    // Act
    const doubt = hiddenFrom(graph, []);

    // Assert
    expect(doubt).toEqual(NOTHING);
  });
});

describe('the counts of a part on a diagram', () => {
  const PACKAGES = ['core', 'docs', 'web'].map(name => ({
    name: `@acme/${name}`,
    dir: name,
  }));
  const FILES = {
    'core/a.ts': 'typescript',
    'docs/b.ts': 'typescript',
    'web/c.ts': 'typescript',
  } as const;

  it.each([
    ['zod', [true, true, true]],
    ['@acme/core/db', [false, true, false]],
    ['@/a', [false, false, false]],
  ])(
    'are certain where no import that leads into it or out of it is in doubt: %s, %j',
    (target, certain) => {
      // Arrange
      const graph = graphOf(FILES, [['web/c.ts', target]], {
        packages: PACKAGES,
        dependencies: ['zod'],
      });

      // Act
      const level = open(graph, 'app');

      // Assert
      expect(level?.parts.map(part => part.certain)).toEqual(certain);
    }
  );

  it('are never certain in a language in which use needs no import', () => {
    // Arrange
    const graph = graphOf(
      {...FILES, 'core/a.go': 'go', 'web/d.cs': 'csharp'},
      [],
      {packages: PACKAGES}
    );

    // Act
    const level = open(graph, 'app');

    // Assert
    expect(level?.parts.map(part => [part.name, part.certain])).toEqual([
      ['@acme/core', false],
      ['@acme/docs', true],
      ['@acme/web', false],
    ]);
  });

  it('are told of the open part and of the outside ones too', () => {
    // Arrange
    const graph = graphOf(FILES, [['web/c.ts', '@acme/core/db']], {
      packages: PACKAGES,
      imports: [{from: 'docs/b.ts', to: 'core/a.ts'}],
    });

    // Act
    const level = open(graph, 'package:docs');

    // Assert
    expect(level?.part.certain).toBe(true);
    expect(level?.outside.map(part => [part.name, part.certain])).toEqual([
      ['@acme/core', false],
    ]);
  });
});

describe('an import in Kotlin', () => {
  it('could lead to a Java file too, since each can use the other', () => {
    // Arrange
    const graph = graphOf({'src/c/C.kt': 'kotlin', 'src/b/B.java': 'java'}, [
      ['src/c/C.kt', 'b'],
    ]);

    // Act
    const doubt = hiddenFrom(graph, ['src/b/B.java']);

    // Assert
    expect(doubt).toEqual(ONE_IMPORT);
  });
});

describe('two packages of one name', () => {
  it('are both in doubt for an import that begins with that name', () => {
    // Arrange
    const graph = graphOf(
      {
        'a/x.ts': 'typescript',
        'b/x.ts': 'typescript',
        'web/page.ts': 'typescript',
      },
      [['web/page.ts', '@acme/core/db']],
      {
        packages: [
          {name: '@acme/core', dir: 'a'},
          {name: '@acme/core', dir: 'b'},
          {name: '@acme/web', dir: 'web'},
        ],
      }
    );

    // Act
    const doubts = ['a/x.ts', 'b/x.ts'].map(one => hiddenFrom(graph, [one]));

    // Assert
    expect(doubts).toMatchObject([{imports: 1}, {imports: 1}]);
  });
});

describe('an import in the only file it could lead to', () => {
  it('hides nothing, since no import leads to the file it stands in', () => {
    // Arrange
    const graph = graphOf({'src/a.ts': 'typescript'}, [['src/a.ts', '@/b']]);

    // Act
    const doubt = hiddenFrom(graph, ['src/a.ts']);

    // Assert
    expect(doubt).toMatchObject({imports: 0, languages: []});
  });
});

describe('a file whose language has no grammar in this installation', () => {
  it.each([
    ['csharp', 'C# files with no grammar'],
    ['python', 'Python files with no grammar'],
    ['tsx', 'TSX files with no grammar'],
  ] as const)(
    'is named among what is not read, with its language as people write it: %s',
    (language, words) => {
      // Arrange
      const graph = buildGraph({
        packages: [],
        files: ['src/a', 'src/b'].map(path => ({...file(path), language})),
        imports: [],
        unresolved: [],
        notRead: {
          unread: {},
          overLimit: 0,
          unparsed: [{path: 'src/a', why: 'no-grammar'}],
        },
      });

      // Act
      const doubt = hiddenFrom(graph, ['src/b']);

      // Assert
      expect(doubt.unread).toEqual([words]);
    }
  );
});

describe('a file that took too long to read', () => {
  it('is named among what is not read, and not as one that is too large', () => {
    // Arrange
    const graph = buildGraph({
      packages: [],
      files: ['src/a.ts', 'src/b.ts'].map(file),
      imports: [],
      unresolved: [],
      notRead: {
        unread: {},
        overLimit: 0,
        unparsed: [{path: 'src/a.ts', why: 'too-slow'}],
      },
    });

    // Act
    const doubt = hiddenFrom(graph, ['src/b.ts']);

    // Assert
    expect(doubt.unread).toEqual(['files that take too long to read']);
  });
});

describe('an import in Java where a file is not known to declare a package', () => {
  it.each([
    ['java.util.List', 'src/java/util/Note.java', 0],
    ['javax.money.Money', 'src/javax/money/Note.java', 0],
    ['jakarta.money.Money', 'src/jakarta/money/Note.java', 1],
    ['orders', 'src/orders/Order.java', 1],
    ['order', 'src/orders/Order.java', 0],
  ] as const)(
    'is held to the names of the platform and to those that end a folder: %s, for %s, %i',
    (target, path, imports) => {
      // Arrange
      const graph = graphOf({[path]: 'java', 'src/web/Api.java': 'java'}, [
        ['src/web/Api.java', target],
      ]);

      // Act
      const doubt = hiddenFrom(graph, [path]);

      // Assert
      expect(doubt).toEqual({imports, languages: [], unread: []});
    }
  );
});

describe('a page that names a file', () => {
  /** A page that names `target`, with a page and a script of one name elsewhere. */
  const naming = (target: string): Graph =>
    graphOf(
      {
        'web/index.html': 'html',
        'docs/index.html': 'html',
        'docs/app.html': 'html',
        'src/app.ts': 'typescript',
      },
      [['web/index.html', target]]
    );

  it.each([
    ['index.html', []],
    ['./index.html#top', []],
    ['../web/index.html', []],
    ['../old/index.html', []],
    ['/assets/app.js', ['src/app.ts']],
    ['/pages/app.html', []],
  ])(
    'puts in doubt the source that can have that name, and no other page: %s, %j',
    (target, expected) => {
      // Arrange
      const graph = naming(target);

      // Act
      const doubted = ['docs/index.html', 'docs/app.html', 'src/app.ts'].filter(
        one => hiddenFrom(graph, [one]).imports > 0
      );

      // Assert
      expect(doubted).toEqual(expected);
    }
  );
});

describe('a file whose imports are not known', () => {
  /** `unparsed` is too large to be read; `src/c.ts` imports nothing. */
  const holding = (unparsed: string, language: Language): Graph =>
    graphOf(
      {
        [unparsed]: language,
        'src/c.ts': 'typescript',
        'src/d.ts': 'typescript',
      },
      [],
      {
        notRead: {
          unread: {},
          overLimit: 0,
          unparsed: [{path: unparsed, why: 'too-large'}],
        },
      }
    );

  it('can be a page, which can use a script', () => {
    // Arrange
    const graph = holding('web/big.html', 'html');

    // Act
    const doubt = hiddenFrom(graph, ['src/c.ts']);

    // Assert
    expect(doubt).toEqual({
      imports: 0,
      languages: [],
      unread: ['files of more than 1 MB'],
    });
  });

  it.each([
    ['src/big.ts', ['files of more than 1 MB']],
    ['src/c.ts', []],
  ])(
    'hides what it uses itself, and not what another file uses: %s, %j',
    (file, unread) => {
      // Arrange
      const graph = holding('src/big.ts', 'typescript');

      // Act
      const doubt = hiddenUses(graph, [file]);

      // Assert
      expect(doubt).toEqual({imports: 0, languages: [], unread});
    }
  );
});

describe('the files of a very deep folder', () => {
  it('are put into a graph in no long time', () => {
    // Arrange
    const folder = Array.from({length: 800}, () => 'd').join('/');
    const files = Array.from({length: 2_500}, (_, index) =>
      file(`${folder}/f${index}.ts`)
    );
    const began = performance.now();

    // Act
    const graph = buildGraph({
      packages: [],
      files,
      imports: [],
      unresolved: [],
    });

    // Assert
    expect(performance.now() - began).toBeLessThan(2_000);
    expect(graph.files.size).toBe(2_500);
  });
});
