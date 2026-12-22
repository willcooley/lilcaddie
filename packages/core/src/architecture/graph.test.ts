import {describe, expect, it} from 'vitest';

import {buildGraph, levelOf, type Graph, type GraphInput} from './graph.js';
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
      },
      {
        id: 'package:packages/store',
        kind: 'package',
        name: '@shop/store',
        files: 2,
        dependsOn: 0,
        dependedOnBy: 1,
        drawn: true,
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
