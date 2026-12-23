import {describe, expect, it} from 'vitest';

import {adviceFor} from './advice.js';
import {buildGraph, type Graph, type GraphInput} from './graph.js';

const APP = {kind: 'app', name: ''} as const;
const NO_LINES: ReadonlyMap<string, number> = new Map();

function graphOf(
  files: readonly string[],
  imports: ReadonlyArray<readonly [from: string, to: string]>,
  more: Partial<GraphInput> = {}
): Graph {
  return buildGraph({
    packages: [{name: 'app', dir: '.'}],
    files: files.map(path => ({
      path,
      language: 'typescript',
      size: 10,
      sha256: path,
    })),
    imports: imports.map(([from, to]) => ({from, to})),
    unresolved: [],
    ...more,
  });
}

/** `importers` files that import one hub, in an application of `total` files. */
function hub(importers: number, total: number): Graph {
  const files = Array.from({length: total}, (_, index) => `src/f${index}.ts`);
  return graphOf(
    files,
    files.slice(1, importers + 1).map(from => [from, 'src/f0.ts'] as const)
  );
}

describe('advice on circles', () => {
  it('is given where modules import each other, naming them', () => {
    // Arrange
    const graph = graphOf(
      ['a/x.ts', 'b/y.ts'],
      [
        ['a/x.ts', 'b/y.ts'],
        ['b/y.ts', 'a/x.ts'],
      ]
    );

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.filter(one => one.check === 'circle')).toEqual([
      {
        check: 'circle',
        part: 'module:a',
        measured: '2 modules import each other: a, b.',
        action:
          'Break the circle: move what both need into a module that imports neither.',
        dependents: 1,
      },
    ]);
  });

  it('is found through a third module', () => {
    // Arrange
    const graph = graphOf(
      ['a/x.ts', 'b/y.ts', 'c/z.ts'],
      [
        ['a/x.ts', 'b/y.ts'],
        ['b/y.ts', 'c/z.ts'],
        ['c/z.ts', 'a/x.ts'],
      ]
    );

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(
      advice.filter(one => one.check === 'circle').map(one => one.measured)
    ).toEqual(['3 modules import each other: a, b, c.']);
  });

  it('is not given for a circle that only a test closes', () => {
    // Arrange
    const graph = graphOf(
      ['a/x.ts', 'a/x.test.ts', 'b/y.ts'],
      [
        ['b/y.ts', 'a/x.ts'],
        ['a/x.test.ts', 'b/y.ts'],
      ]
    );

    // Act
    const {clear} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(clear).toEqual(['circle', 'hub', 'long-file']);
  });
});

describe('advice on files too much depends on', () => {
  it('is given at 20 importing files of 99, which is more than 20%', () => {
    // Arrange
    const graph = hub(20, 99);

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.filter(one => one.check === 'hub')).toMatchObject([
      {
        part: 'file:src/f0.ts',
        measured: '20 of 99 source files import it.',
        dependents: 20,
      },
    ]);
  });

  it.each([
    ['19 importing files, however large the share', 19, 20],
    ['20 of 100, which is not more than 20%', 20, 100],
  ])('is not given at %s', (_, importers, total) => {
    // Arrange
    const graph = hub(importers, total);

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.filter(one => one.check === 'hub')).toEqual([]);
  });
});

describe('advice on long files', () => {
  it('is given at 801 lines', () => {
    // Arrange
    const graph = graphOf(['src/long.ts'], []);

    // Act
    const {advice} = adviceFor(graph, APP, new Map([['src/long.ts', 801]]));

    // Assert
    expect(advice.filter(one => one.check === 'long-file')).toMatchObject([
      {part: 'file:src/long.ts', measured: '801 lines.', dependents: 0},
    ]);
  });

  it('is not given at 800 lines', () => {
    // Arrange
    const graph = graphOf(['src/long.ts'], []);

    // Act
    const {advice} = adviceFor(graph, APP, new Map([['src/long.ts', 800]]));

    // Assert
    expect(advice.filter(one => one.check === 'long-file')).toEqual([]);
  });
});

describe('advice on modules without tests', () => {
  it('is given for the module no test file imports from, and not for the other', () => {
    // Arrange
    const graph = graphOf(
      ['a/x.ts', 'a/x.test.ts', 'b/y.ts'],
      [['a/x.test.ts', 'a/x.ts']]
    );

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.filter(one => one.check === 'untested')).toMatchObject([
      {
        part: 'module:b',
        measured: 'No file recognised as a test was found to import from it.',
      },
    ]);
  });

  it('is not given where the imports of the language could not be followed', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'app', dir: '.'}],
      files: [
        {path: 'shop/order.go', language: 'go', size: 10, sha256: '1'},
        {path: 'shop/order_test.go', language: 'go', size: 10, sha256: '2'},
      ],
      imports: [],
      unresolved: [{file: 'shop/order_test.go', target: 'acme/shop'}],
    });

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice).toEqual([]);
  });
});

describe('the advice on one part', () => {
  it('comes with what most files depend on first', () => {
    // Arrange
    const graph = graphOf(
      ['src/few.ts', 'src/many.ts', 'src/u1.ts', 'src/u2.ts'],
      [
        ['src/u1.ts', 'src/many.ts'],
        ['src/u2.ts', 'src/many.ts'],
        ['src/u1.ts', 'src/few.ts'],
      ]
    );
    const lines = new Map([
      ['src/few.ts', 900],
      ['src/many.ts', 900],
    ]);

    // Act
    const {advice} = adviceFor(graph, APP, lines);

    // Assert
    expect(
      advice.filter(one => one.check === 'long-file').map(one => one.part)
    ).toEqual(['file:src/many.ts', 'file:src/few.ts']);
  });

  it('is only on that part and what it holds', () => {
    // Arrange
    const graph = graphOf(['a/x.ts', 'b/y.ts'], []);
    const lines = new Map([
      ['a/x.ts', 900],
      ['b/y.ts', 900],
    ]);

    // Act
    const {advice} = adviceFor(graph, {kind: 'module', name: 'a'}, lines);

    // Assert
    expect(advice.map(one => one.part).sort()).toEqual([
      'file:a/x.ts',
      'module:a',
    ]);
  });

  it('names every check where none found anything', () => {
    // Arrange
    const graph = graphOf(
      ['a/x.ts', 'a/x.test.ts'],
      [['a/x.test.ts', 'a/x.ts']]
    );

    // Act
    const found = adviceFor(graph, APP, new Map([['a/x.ts', 10]]));

    // Assert
    expect(found).toEqual({
      advice: [],
      clear: ['circle', 'hub', 'long-file', 'untested'],
    });
  });
});

describe('a language whose imports are not followed', () => {
  const GO_AND_TYPESCRIPT: GraphInput = {
    packages: [{name: 'app', dir: '.'}],
    files: [
      {path: 'shop/order.go', language: 'go', size: 10, sha256: '1'},
      {path: 'web/a.ts', language: 'typescript', size: 10, sha256: '2'},
      {path: 'web/a.test.ts', language: 'typescript', size: 10, sha256: '3'},
    ],
    imports: [{from: 'web/a.test.ts', to: 'web/a.ts'}],
    unresolved: [{file: 'shop/order.go', target: 'acme/shop/pay'}],
  };

  it.each([
    [{kind: 'app', name: ''} as const],
    [{kind: 'module', name: 'shop'} as const],
  ])(
    'leaves circles and hubs unjudged for %j, which holds a file in it',
    part => {
      // Arrange
      const graph = buildGraph(GO_AND_TYPESCRIPT);

      // Act
      const found = adviceFor(graph, part, NO_LINES);

      // Assert
      expect(found).toEqual({advice: [], clear: ['long-file']});
    }
  );

  it('does not keep a part without such a file from being judged', () => {
    // Arrange
    const graph = buildGraph(GO_AND_TYPESCRIPT);

    // Act
    const found = adviceFor(graph, {kind: 'module', name: 'web'}, NO_LINES);

    // Assert
    expect(found.clear).toEqual(['circle', 'hub', 'long-file', 'untested']);
  });
});

describe('a language whose imports only lead outside the application', () => {
  it('leaves circles and hubs judged for a Python script that imports only json', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'app', dir: '.'}],
      files: [{path: 'tools/a.py', language: 'python', size: 10, sha256: '1'}],
      imports: [],
      unresolved: [{file: 'tools/a.py', target: 'json'}],
    });

    // Act
    const found = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(found.advice.map(one => [one.check, one.part])).toEqual([
      ['untested', 'module:tools'],
    ]);
    expect(found.clear).toEqual(['circle', 'hub', 'long-file']);
  });

  it('leaves every check judged for a page that loads a script from elsewhere', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'app', dir: '.'}],
      files: [
        {path: 'web/a.ts', language: 'typescript', size: 10, sha256: '1'},
        {path: 'web/a.test.ts', language: 'typescript', size: 10, sha256: '2'},
        {path: 'web/index.html', language: 'html', size: 10, sha256: '3'},
      ],
      imports: [{from: 'web/a.test.ts', to: 'web/a.ts'}],
      unresolved: [
        {file: 'web/index.html', target: 'https://cdn.example.com/a.js'},
      ],
    });

    // Act
    const found = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(found).toEqual({
      advice: [],
      clear: ['circle', 'hub', 'long-file', 'untested'],
    });
  });
});

describe('the checks named for a file', () => {
  it('are only those that can judge a file', () => {
    // Arrange
    const graph = graphOf(['a/x.ts'], []);

    // Act
    const found = adviceFor(graph, {kind: 'file', name: 'a/x.ts'}, NO_LINES);

    // Assert
    expect(found.clear).toEqual(['hub', 'long-file']);
  });
});

describe('advice on modules whose tests import nothing', () => {
  function sources(
    language: 'java' | 'kotlin' | 'rust',
    paths: readonly string[]
  ): Graph {
    return buildGraph({
      packages: [{name: 'app', dir: '.'}],
      files: paths.map(path => ({path, language, size: 10, sha256: path})),
      imports: [],
      unresolved: [],
    });
  }

  it.each([
    [
      'java',
      'src/main/java/com/x/order/Order.java',
      'src/test/java/com/x/order/OrderTest.java',
    ],
    [
      'kotlin',
      'src/main/kotlin/com/x/order/Order.kt',
      'src/test/kotlin/com/x/order/OrderTest.kt',
    ],
    ['java', 'order/Order.java', 'order/OrderTest.java'],
  ] as const)(
    'is not given in %s where a test stands in the same package: %s, %s',
    (language, source, test) => {
      // Arrange
      const graph = sources(language, [source, test]);

      // Act
      const found = adviceFor(graph, APP, NO_LINES);

      // Assert
      expect(found.advice).toEqual([]);
      expect(found.clear).toContain('untested');
    }
  );

  it('is given in Java where the only test stands in another package', () => {
    // Arrange
    const graph = sources('java', [
      'src/main/java/com/x/order/Order.java',
      'src/test/java/com/x/pay/PayTest.java',
    ]);

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.map(one => [one.check, one.part])).toEqual([
      ['untested', 'module:src/main/java/com/x/order'],
    ]);
  });

  it('is not given for Rust, whose tests stand in the file, nor is the check named as clear', () => {
    // Arrange
    const graph = sources('rust', ['src/order.rs']);

    // Act
    const found = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(found).toEqual({advice: [], clear: ['long-file']});
  });
});

describe('advice on a file that many import', () => {
  const ENTRY =
    "It is its package's entry file, so many files import it. Keep in it only what other packages use.";
  const ORDINARY =
    'Reduce what depends on it: split it, so that each file imports only what it uses.';

  it.each([
    ['packages/core/src/index.ts', 'typescript', ENTRY],
    ['packages/core/index.js', 'javascript', ENTRY],
    ['packages/core/src/lib.rs', 'rust', ENTRY],
    ['packages/core/src/mod.rs', 'rust', ENTRY],
    ['packages/core/__init__.py', 'python', ENTRY],
    ['packages/core/src/web/index.ts', 'typescript', ORDINARY],
    ['packages/core/src/errors.ts', 'typescript', ORDINARY],
    ['packages/core/src/index_of.ts', 'typescript', ORDINARY],
  ] as const)('%s (%s) says: %s', (hubFile, language, action) => {
    // Arrange
    const importers = Array.from(
      {length: 20},
      (_, index) => `packages/app/src/f${index}.ts`
    );
    const graph = buildGraph({
      packages: [
        {name: 'core', dir: 'packages/core'},
        {name: 'app', dir: 'packages/app'},
      ],
      files: [
        {path: hubFile, language, size: 10, sha256: 'hub'},
        ...importers.map(path => ({
          path,
          language: 'typescript' as const,
          size: 10,
          sha256: path,
        })),
      ],
      imports: importers.map(from => ({from, to: hubFile})),
      unresolved: [],
    });

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.filter(one => one.check === 'hub')).toEqual([
      {
        check: 'hub',
        part: `file:${hubFile}`,
        measured: '20 of 21 source files import it.',
        action,
        dependents: 20,
      },
    ]);
  });
});

describe('a Go part whose own files import nothing', () => {
  it('is not named as clear of circles and hubs, since what imports it cannot be known', () => {
    // Arrange
    const graph = graphOf([], [], {
      files: ['store/types.go', 'api/main.go'].map(path => ({
        path,
        language: 'go',
        size: 10,
        sha256: path,
      })),
      unresolved: [{file: 'api/main.go', target: 'shop/store'}],
    });

    // Act
    const {clear} = adviceFor(graph, {kind: 'module', name: 'store'}, NO_LINES);

    // Assert
    expect(clear).not.toContain('circle');
    expect(clear).not.toContain('hub');
    expect(clear).toContain('long-file');
  });
});

describe('advice on an index file in an application without packages', () => {
  it('does not call it the entry file of a package', () => {
    // Arrange
    const files = Array.from({length: 30}, (_, at) => `src/f${at}.ts`);
    const graph = graphOf(
      ['src/index.ts', ...files],
      files.map(from => [from, 'src/index.ts'] as const),
      {packages: []}
    );

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    const hubs = advice.filter(one => one.check === 'hub');
    expect(hubs.map(one => one.measured)).toEqual([
      '30 of 31 source files import it.',
    ]);
    expect(hubs[0]?.action).not.toContain('entry file');
  });
});

describe('advice on modules whose tests import what could not be followed', () => {
  /** Two packages, each with a module that no followed import of a test leads to. */
  function tested(target: string): Graph {
    return graphOf(
      ['api/orders/a.ts', 'api/tests/a.test.ts', 'store/db/b.ts'],
      [],
      {
        packages: [
          {name: 'api', dir: 'api'},
          {name: 'store', dir: 'store'},
        ],
        unresolved: [
          {file: 'api/tests/a.test.ts', target},
          {file: 'store/db/b.ts', target: 'zod'},
        ],
        dependencies: ['vitest', '@scope/kit', 'zod'],
        imports: [{from: 'api/orders/a.ts', to: 'store/db/b.ts'}],
      }
    );
  }

  it.each([
    ['@/orders/a', []],
    ['~/orders/a', []],
    ['#orders/a', []],
    ['orders/a', []],
    ['api/orders/a', ['module:store/db']],
  ])(
    'leaves every module it could lead to not judged, and any other judged: %s, %j',
    (target, advised) => {
      // Arrange
      const graph = tested(target);

      // Act
      const {advice, clear} = adviceFor(graph, APP, NO_LINES);

      // Assert
      expect(
        advice.filter(one => one.check === 'untested').map(one => one.part)
      ).toEqual(advised);
      expect(clear).not.toContain('untested');
    }
  );

  it.each(['api/orders/a', 'api', '../helpers/gone.js'])(
    'leaves the modules of that package not judged, and those of another judged: %s',
    target => {
      // Arrange
      const graph = tested(target);

      // Act
      const {advice, clear} = adviceFor(graph, APP, NO_LINES);

      // Assert
      expect(
        advice.filter(one => one.check === 'untested').map(one => one.part)
      ).toEqual(['module:store/db']);
      expect(clear).not.toContain('untested');
    }
  );

  it('does not name the check as clear for such a package alone', () => {
    // Arrange
    const graph = tested('@/orders/a');

    // Act
    const found = adviceFor(graph, {kind: 'package', name: 'api'}, NO_LINES);

    // Assert
    expect(found).toEqual({advice: [], clear: ['long-file']});
  });

  it.each(['vitest', '@scope/kit', './gone.js'])(
    'is still given where the import is of a library or relative: %s',
    target => {
      // Arrange
      const graph = tested(target);

      // Act
      const {advice} = adviceFor(graph, APP, NO_LINES);

      // Assert
      expect(
        advice.filter(one => one.check === 'untested').map(one => one.part)
      ).toEqual(['module:store/db', 'module:api/orders']);
    }
  );
});

describe('a language in which one file’s imports were followed and another’s lead outside', () => {
  it('is judged, so that a module without tests is still named', () => {
    // Arrange
    const graph = graphOf(
      ['a/x.ts', 'b/y.ts', 'b/z.ts'],
      [['b/z.ts', 'b/y.ts']],
      {unresolved: [{file: 'a/x.ts', target: 'zod'}]}
    );

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.map(one => [one.check, one.part])).toEqual([
      ['untested', 'module:a'],
      ['untested', 'module:b'],
    ]);
  });
});

describe('a circle that an import not followed may close', () => {
  /** `core` imports `web` by its path; `web` imports `target`. */
  function between(target: string): Graph {
    return graphOf(
      ['core/src/a.ts', 'web/src/b.ts'],
      [['core/src/a.ts', 'web/src/b.ts']],
      {
        packages: [
          {name: '@acme/core', dir: 'core'},
          {name: '@acme/web', dir: 'web'},
        ],
        unresolved: [{file: 'web/src/b.ts', target}],
        dependencies: ['zod'],
      }
    );
  }

  it.each([
    ['the application', APP],
    ['the package that is imported', {kind: 'package', name: 'core'} as const],
    ['the package that imports', {kind: 'package', name: 'web'} as const],
  ])('is not said to be absent from %s', (_, part) => {
    // Arrange
    const graph = between('@acme/core');

    // Act
    const {clear} = adviceFor(graph, part, NO_LINES);

    // Assert
    expect(clear).not.toContain('circle');
  });

  it('is said to be absent where that import is of a listed dependency', () => {
    // Arrange
    const graph = between('zod');

    // Act
    const {clear} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(clear).toEqual(['circle', 'hub', 'long-file']);
  });
});

describe('what was found beside imports that were not followed', () => {
  it('is still given: a circle and a file that many import', () => {
    // Arrange
    const users = Array.from({length: 20}, (_, at) => `b/f${at}.ts`);
    const graph = graphOf(
      ['a/x.ts', ...users],
      [...users.map(from => [from, 'a/x.ts'] as const), ['a/x.ts', 'b/f0.ts']],
      {unresolved: [{file: 'a/x.ts', target: '@/b/f1'}]}
    );

    // Act
    const found = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(
      found.advice
        .filter(one => one.check !== 'untested')
        .map(one => [one.check, one.measured])
        .sort()
    ).toEqual([
      ['circle', '2 modules import each other: a, b.'],
      ['hub', '20 of 21 source files import it.'],
    ]);
  });
});

describe('advice on modules without tests, where a file that is no test has an import not followed', () => {
  it('is still given', () => {
    // Arrange
    const graph = graphOf(
      ['a/x.ts', 'a/x.test.ts', 'b/y.ts'],
      [['a/x.test.ts', 'a/x.ts']],
      {
        unresolved: [
          {file: 'a/x.ts', target: '@/b/y'},
          {file: 'a/x.test.ts', target: 'vitest'},
        ],
        dependencies: ['vitest'],
      }
    );

    // Act
    const {advice, clear} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.map(one => [one.check, one.part])).toEqual([
      ['untested', 'module:b'],
    ]);
    expect(clear).toEqual(['long-file']);
  });
});

describe('advice on modules that hold nothing a test can import', () => {
  it.each([
    ['only pages', ['site/index.html', 'site/about.html'], 'html'],
    ['only configuration', ['site/vite.config.ts'], 'typescript'],
    ['only a build script', ['site/build.gradle.kts'], 'kotlin'],
  ] as const)(
    'is not given for %s, and does not keep the check from being clear',
    (_, paths, language) => {
      // Arrange
      const graph = graphOf([], [['web/a.test.ts', 'web/a.ts']], {
        files: [
          ...paths.map(path => ({path, language, size: 10, sha256: path})),
          ...['web/a.ts', 'web/a.test.ts'].map(path => ({
            path,
            language: 'typescript' as const,
            size: 10,
            sha256: path,
          })),
        ],
      });

      // Act
      const found = adviceFor(graph, APP, NO_LINES);

      // Assert
      expect(found).toEqual({
        advice: [],
        clear: ['circle', 'hub', 'long-file', 'untested'],
      });
    }
  );

  it('is given where source stands beside the configuration', () => {
    // Arrange
    const graph = graphOf(['site/vite.config.ts', 'site/a.ts'], []);

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.map(one => [one.check, one.part])).toEqual([
      ['untested', 'module:site'],
    ]);
  });
});

describe('advice on a Java package whose files stand in more than one module', () => {
  /** Files in Java that import nothing, each declaring the package it is given. */
  function declaring(files: Readonly<Record<string, string>>): Graph {
    return graphOf([], [], {
      files: Object.keys(files).map(path => ({
        path,
        language: 'java' as const,
        size: 10,
        sha256: path,
      })),
      declaredPackages: new Map(Object.entries(files)),
    });
  }

  it.each([
    ['one package', 'com.acme', ['hub', 'long-file']],
    ['a package each', 'com.acme.b', ['circle', 'hub', 'long-file']],
  ] as const)(
    'does not name circles as clear, since those modules can use each other with no import: %s',
    (_, other, clear) => {
      // Arrange
      const graph = declaring({'a/A.java': 'com.acme', 'b/B.java': other});

      // Act
      const found = adviceFor(graph, APP, NO_LINES);

      // Assert
      expect(found.clear).toEqual(clear);
    }
  );

  it('is still given on modules without tests, since a test in that package would show', () => {
    // Arrange
    const graph = declaring({'a/A.java': 'com.acme', 'b/B.java': 'com.acme'});

    // Act
    const {advice} = adviceFor(graph, APP, NO_LINES);

    // Assert
    expect(advice.map(one => [one.check, one.part])).toEqual([
      ['untested', 'module:a'],
      ['untested', 'module:b'],
    ]);
  });

  it.each([
    [20, ['circle', 'hub', 'long-file']],
    [21, ['circle', 'long-file']],
  ] as const)(
    'does not name hubs as clear where 20 files could use one with no import: of %i files, %j',
    (files, clear) => {
      // Arrange
      const graph = declaring(
        Object.fromEntries(
          Array.from({length: files}, (_, at) => [`a/F${at}.java`, 'com.acme'])
        )
      );

      // Act
      const found = adviceFor(graph, APP, NO_LINES);

      // Assert
      expect(found.clear).toEqual(clear);
    }
  );
});
