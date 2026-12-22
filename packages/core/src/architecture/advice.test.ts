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
      {part: 'module:b', measured: 'No test file imports from it.'},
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
