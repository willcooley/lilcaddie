import {describe, expect, it} from 'vitest';

import type {AppProfile} from '../profile/profile.js';
import {buildGraph, type Graph, type GraphInput} from './graph.js';
import {topicsOf, type Topic} from './topics.js';

const PROFILE: AppProfile = {
  version: 1,
  name: 'shop',
  packageManager: 'pnpm',
  packages: [
    {
      name: '@shop/api',
      dir: 'api',
      ecosystem: 'node',
      manifest: 'api/package.json',
      description: null,
      entries: ['api/dist/bin.js'],
      scripts: [],
    },
    {
      name: '@shop/store',
      dir: 'store',
      ecosystem: 'node',
      manifest: 'store/package.json',
      description: null,
      entries: [],
      scripts: [],
    },
  ],
  commands: [{purpose: 'test', run: 'pnpm run test', source: 'script'}],
  docs: [],
};

function shop(): Graph {
  return buildGraph({
    packages: PROFILE.packages,
    files: ['api/server.ts', 'store/db.ts', 'store/db.test.ts'].map(path => ({
      path,
      language: 'typescript',
      size: 10,
      sha256: path,
    })),
    imports: [
      {from: 'api/server.ts', to: 'store/db.ts'},
      {from: 'store/db.test.ts', to: 'store/db.ts'},
    ],
    unresolved: [{file: 'store/db.ts', target: 'better-sqlite3'}],
  });
}

function factsOn(topics: readonly Topic[], name: Topic['topic']): string {
  return (topics.find(one => one.topic === name)?.facts ?? []).join('\n');
}

describe('the topics of an application', () => {
  it('are always the same eight, in the same order', () => {
    // Arrange
    const graph = shop();

    // Act
    const topics = topicsOf({
      graph,
      profile: PROFILE,
      rules: {total: 0, broken: 0, met: 0, checked: false},
    });

    // Assert
    expect(topics.map(one => one.topic)).toEqual([
      'entry-points',
      'layers',
      'most-depended-on',
      'stored-data',
      'outside-services',
      'trust-boundaries',
      'tests',
      'rules',
    ]);
  });

  it('give what was measured about each', () => {
    // Arrange
    const graph = shop();

    // Act
    const topics = topicsOf({
      graph,
      profile: PROFILE,
      rules: {total: 12, broken: 2, met: 5, checked: true},
    });

    // Assert
    expect(factsOn(topics, 'entry-points')).toContain('api/dist/bin.js');
    expect(factsOn(topics, 'layers')).toBe(
      'Imports by test files are left out.\n1. @shop/api\n2. @shop/store'
    );
    expect(factsOn(topics, 'most-depended-on')).toContain(
      'store/db.ts: 2 files import it'
    );
    expect(factsOn(topics, 'stored-data')).toContain('better-sqlite3');
    expect(factsOn(topics, 'tests')).toContain('1 test file');
    expect(factsOn(topics, 'rules')).toContain(
      '12 rules: 2 broken, 5 met, 5 not checked'
    );
  });

  it('have no facts where nothing is known, rather than a guess', () => {
    // Arrange
    const graph = shop();

    // Act
    const topics = topicsOf({
      graph,
      profile: PROFILE,
      rules: {total: 0, broken: 0, met: 0, checked: false},
    });

    // Assert
    expect(topics.find(one => one.topic === 'trust-boundaries')).toEqual({
      topic: 'trust-boundaries',
      facts: [],
    });
  });
});

describe('the rules topic', () => {
  it.each([
    [
      {total: 109, broken: 0, met: 0, checked: false},
      ['109 rules, none checked yet'],
    ],
    [
      {total: 1, broken: 0, met: 0, checked: false},
      ['1 rule, none checked yet'],
    ],
    [
      {total: 109, broken: 2, met: 5, checked: true},
      ['109 rules: 2 broken, 5 met, 102 not checked'],
    ],
    [
      {total: 1, broken: 0, met: 0, checked: true},
      ['1 rule: 0 broken, 0 met, 1 not checked'],
    ],
    [{total: 0, broken: 0, met: 0, checked: true}, []],
  ])('for %j says %j', (rules, facts) => {
    // Arrange
    const graph = shop();

    // Act
    const topics = topicsOf({graph, profile: PROFILE, rules});

    // Assert
    expect(topics.find(one => one.topic === 'rules')).toEqual({
      topic: 'rules',
      facts,
    });
  });
});

describe('the layers topic', () => {
  const NO_RULES = {total: 0, broken: 0, met: 0, checked: false};

  function packagesOf(imports: GraphInput['imports']): Graph {
    return buildGraph({
      packages: ['a', 'b', 'c', 'd'].map(name => ({name, dir: name})),
      files: ['a/x.ts', 'b/x.ts', 'c/x.ts', 'd/x.ts'].map(path => ({
        path,
        language: 'typescript',
        size: 10,
        sha256: path,
      })),
      imports,
      unresolved: [],
    });
  }

  it('ends with the packages that have no connection', () => {
    // Arrange
    const graph = packagesOf([{from: 'a/x.ts', to: 'b/x.ts'}]);

    // Act
    const topics = topicsOf({graph, profile: null, rules: NO_RULES});

    // Assert
    expect(topics.find(one => one.topic === 'layers')?.facts).toEqual([
      'Imports by test files are left out.',
      '1. a',
      '2. b',
      'No connection found: c, d',
    ]);
  });

  it('names no unconnected package where every one is connected', () => {
    // Arrange
    const graph = packagesOf([
      {from: 'a/x.ts', to: 'b/x.ts'},
      {from: 'b/x.ts', to: 'c/x.ts'},
      {from: 'c/x.ts', to: 'd/x.ts'},
    ]);

    // Act
    const topics = topicsOf({graph, profile: null, rules: NO_RULES});

    // Assert
    expect(topics.find(one => one.topic === 'layers')?.facts).toEqual([
      'Imports by test files are left out.',
      '1. a',
      '2. b',
      '3. c',
      '4. d',
    ]);
  });

  it('does not call a Go package unconnected, whose imports are not followed', () => {
    // Arrange
    const graph = buildGraph({
      packages: [
        {name: 'web', dir: 'web'},
        {name: 'worker', dir: 'worker'},
      ],
      files: [
        {path: 'web/a.ts', language: 'typescript', size: 10, sha256: 'a'},
        {path: 'worker/main.go', language: 'go', size: 10, sha256: 'b'},
      ],
      imports: [],
      unresolved: [{file: 'worker/main.go', target: 'shop/store'}],
    });

    // Act
    const topics = topicsOf({
      graph,
      profile: null,
      rules: {total: 0, broken: 0, met: 0, checked: false},
    });

    // Assert
    expect(factsOn(topics, 'layers')).toBe(
      'No connection found: web\nNot judged: worker'
    );
  });

  it('says nothing of tests where there is no layer', () => {
    // Arrange
    const graph = packagesOf([]);

    // Act
    const topics = topicsOf({graph, profile: null, rules: NO_RULES});

    // Assert
    expect(topics.find(one => one.topic === 'layers')?.facts).toEqual([
      'No connection found: a, b, c, d',
    ]);
  });
});

describe('the layers of an application of one package', () => {
  it('are none, with no word of it being unconnected', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: [
        {path: 'src/a.ts', language: 'typescript', size: 10, sha256: 'a'},
      ],
      imports: [],
      unresolved: [],
    });

    // Act
    const topics = topicsOf({
      graph,
      profile: null,
      rules: {total: 0, broken: 0, met: 0, checked: false},
    });

    // Assert
    expect(topics.find(one => one.topic === 'layers')).toEqual({
      topic: 'layers',
      facts: [],
    });
  });
});

describe('the libraries of an application', () => {
  it('are known by the beginning of what is imported, those only a test imports left out', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: ['src/files.ts', 'src/orders.ts', 'src/orders.test.ts'].map(
        path => ({path, language: 'typescript', size: 10, sha256: path})
      ),
      imports: [],
      unresolved: [
        {file: 'src/files.ts', target: '@aws-sdk/client-s3'},
        {file: 'src/orders.ts', target: 'pg/lib/client'},
        {file: 'src/orders.ts', target: 'pgtyped'},
        {file: 'src/orders.test.ts', target: 'stripe'},
        {file: 'src/orders.test.ts', target: 'redis'},
      ],
    });

    // Act
    const topics = topicsOf({
      graph,
      profile: null,
      rules: {total: 0, broken: 0, met: 0, checked: false},
    });

    // Assert
    expect(factsOn(topics, 'stored-data')).toBe('pg: 1 file imports it');
    expect(factsOn(topics, 'outside-services')).toBe(
      '@aws-sdk: 1 file imports it'
    );
  });
});

describe('the order of the layers', () => {
  const NO_RULES = {total: 0, broken: 0, met: 0, checked: false};

  function layersOf(
    files: readonly string[],
    imports: ReadonlyArray<readonly [from: string, to: string]>
  ): readonly string[] | undefined {
    const graph = buildGraph({
      packages: [],
      files: files.map(path => ({
        path,
        language: 'typescript',
        size: 10,
        sha256: path,
      })),
      imports: imports.map(([from, to]) => ({from, to})),
      unresolved: [],
    });
    return topicsOf({graph, profile: null, rules: NO_RULES}).find(
      one => one.topic === 'layers'
    )?.facts;
  }

  it('puts packages that import each other in one place', () => {
    // Arrange
    const files = ['a/x.ts', 'b/x.ts', 'c/x.ts'];

    // Act
    const facts = layersOf(files, [
      ['a/x.ts', 'b/x.ts'],
      ['b/x.ts', 'a/x.ts'],
      ['b/x.ts', 'c/x.ts'],
    ]);

    // Assert
    expect(facts).toEqual([
      'Imports by test files are left out.',
      '1. a ↔ b',
      '2. c',
    ]);
  });

  it('puts a package below the lowest of those that import it', () => {
    // Arrange
    const files = ['b/x.ts', 'c/x.ts', 'z/x.ts'];

    // Act
    const facts = layersOf(files, [
      ['z/x.ts', 'b/x.ts'],
      ['z/x.ts', 'c/x.ts'],
      ['b/x.ts', 'c/x.ts'],
    ]);

    // Assert
    expect(facts).toEqual([
      'Imports by test files are left out.',
      '1. z',
      '2. b',
      '3. c',
    ]);
  });

  it('is not changed by what a test file imports', () => {
    // Arrange
    const files = ['a/x.ts', 'b/x.ts', 'b/x.test.ts'];

    // Act
    const facts = layersOf(files, [
      ['a/x.ts', 'b/x.ts'],
      ['b/x.test.ts', 'a/x.ts'],
    ]);

    // Assert
    expect(facts).toEqual([
      'Imports by test files are left out.',
      '1. a',
      '2. b',
    ]);
  });
});

describe('the files most depended on', () => {
  it('are 8 at most, by name where as many files import two of them', () => {
    // Arrange
    const imported = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(at => `src/f${at}.ts`);
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: ['src/main.ts', ...imported].map(path => ({
        path,
        language: 'typescript',
        size: 10,
        sha256: path,
      })),
      imports: imported.map(to => ({from: 'src/main.ts', to})),
      unresolved: [],
    });

    // Act
    const topics = topicsOf({
      graph,
      profile: null,
      rules: {total: 0, broken: 0, met: 0, checked: false},
    });

    // Assert
    expect(topics.find(one => one.topic === 'most-depended-on')?.facts).toEqual(
      [
        'src/f1.ts: 1 file imports it',
        'src/f2.ts: 1 file imports it',
        'src/f3.ts: 1 file imports it',
        'src/f4.ts: 1 file imports it',
        'src/f5.ts: 1 file imports it',
        'src/f6.ts: 1 file imports it',
        'src/f7.ts: 1 file imports it',
        'src/f8.ts: 1 file imports it',
      ]
    );
  });
});

describe('the packages without a connection, where an import was not followed', () => {
  const NO_RULES = {total: 0, broken: 0, met: 0, checked: false};

  function layersWith(target: string): readonly string[] | undefined {
    const graph = buildGraph({
      packages: ['core', 'docs', 'web'].map(name => ({
        name: `@acme/${name}`,
        dir: name,
      })),
      files: ['core/a.ts', 'docs/b.ts', 'web/c.ts'].map(path => ({
        path,
        language: 'typescript',
        size: 10,
        sha256: path,
      })),
      imports: [],
      unresolved: [{file: 'web/c.ts', target}],
      dependencies: ['zod'],
    });
    return topicsOf({graph, profile: null, rules: NO_RULES}).find(
      one => one.topic === 'layers'
    )?.facts;
  }

  it.each([
    [
      '@acme/core/db',
      ['No connection found: @acme/docs', 'Not judged: @acme/core, @acme/web'],
    ],
    ['@/core/a', ['Not judged: @acme/core, @acme/docs, @acme/web']],
    ['zod', ['No connection found: @acme/core, @acme/docs, @acme/web']],
  ])(
    'are not judged where it could connect them, on either end: %s, %j',
    (target, layers) => {
      // Arrange
      const imported = target;

      // Act
      const facts = layersWith(imported);

      // Assert
      expect(facts).toEqual(layers);
    }
  );
});

describe('the packages that are not judged', () => {
  it('are in order of their names, in whatever order they are listed', () => {
    // Arrange
    const graph = buildGraph({
      packages: ['b', 'c', 'a'].map(name => ({name, dir: name})),
      files: ['b/x.go', 'c/x.go', 'a/x.go'].map(path => ({
        path,
        language: 'go',
        size: 10,
        sha256: path,
      })),
      imports: [],
      unresolved: [],
    });

    // Act
    const topics = topicsOf({
      graph,
      profile: null,
      rules: {total: 0, broken: 0, met: 0, checked: false},
    });

    // Assert
    expect(factsOn(topics, 'layers')).toBe('Not judged: a, b, c');
  });
});

describe('packages that only a test connects', () => {
  const NO_RULES = {total: 0, broken: 0, met: 0, checked: false};

  function layersOf(
    imports: ReadonlyArray<readonly [from: string, to: string]>
  ): readonly string[] | undefined {
    const graph = buildGraph({
      packages: ['a', 'b', 'c'].map(name => ({name, dir: name})),
      files: ['a/x.ts', 'a/x.test.ts', 'b/x.ts', 'b/y.ts', 'c/x.ts'].map(
        path => ({path, language: 'typescript', size: 10, sha256: path})
      ),
      imports: imports.map(([from, to]) => ({from, to})),
      unresolved: [],
    });
    return topicsOf({graph, profile: null, rules: NO_RULES}).find(
      one => one.topic === 'layers'
    )?.facts;
  }

  it.each([
    [
      'no other connection',
      [['a/x.test.ts', 'b/x.ts']],
      [
        'Imports by test files are left out.',
        'No connection found outside tests: a, b, c',
      ],
    ],
    [
      'a connection between two others',
      [
        ['a/x.test.ts', 'b/x.ts'],
        ['b/x.ts', 'c/x.ts'],
      ],
      [
        'Imports by test files are left out.',
        '1. b',
        '2. c',
        'No connection found outside tests: a',
      ],
    ],
    [
      'a test that imports only from its own package',
      [['a/x.test.ts', 'a/x.ts']],
      ['No connection found: a, b, c'],
    ],
  ] as const)(
    'are said to have none outside tests, with the note that those are left out: %s',
    (_, imports, layers) => {
      // Arrange
      const made = imports;

      // Act
      const facts = layersOf(made);

      // Assert
      expect(facts).toEqual(layers);
    }
  );
});
