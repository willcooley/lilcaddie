import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  lockedPackages,
  publishedManifest,
  shrinkwrap,
} from './published_package.js';

const LOCKFILE = `packages:

  base@1.2.0:
    resolution: {integrity: sha512-BASE==}

  '@scope/native@3.0.1':
    resolution: {integrity: sha512-NATIVE==}
`;

const MANIFEST = {
  name: 'app',
  version: '2.0.0',
  license: 'MIT',
  scripts: {build: 'make'},
  publishConfig: {directory: 'npm'},
  dependencies: {'@scope/native': 'catalog:'},
  devDependencies: {'@app/core': 'workspace:*'},
};

let root: string;

function installed(relative: string, manifest: object): void {
  const directory = path.join(root, relative);
  fs.mkdirSync(directory, {recursive: true});
  fs.writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify(manifest)
  );
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-published-'));
  installed('node_modules/@scope/native', {
    name: '@scope/native',
    version: '3.0.1',
    license: 'MIT',
    dependencies: {base: '^1.0.0'},
  });
  installed('node_modules/base', {name: 'base', version: '1.2.0'});
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

describe('lockedPackages', () => {
  it('finds a dependency and what it brings, with the hashes of the lockfile', () => {
    const locked = lockedPackages(root, ['@scope/native'], LOCKFILE);

    expect(
      locked.map(each => [each.name, each.version, each.integrity])
    ).toEqual([
      ['@scope/native', '3.0.1', 'sha512-NATIVE=='],
      ['base', '1.2.0', 'sha512-BASE=='],
    ]);
  });

  it('refuses a version the lockfile gives no hash for', () => {
    installed('node_modules/base', {name: 'base', version: '1.3.0'});

    expect(() => lockedPackages(root, ['base'], LOCKFILE)).toThrow(
      /no integrity for base@1\.3\.0/
    );
  });

  it('refuses a dependency that is not installed', () => {
    expect(() => lockedPackages(root, ['absent'], LOCKFILE)).toThrow(
      /absent is not installed/
    );
  });
});

describe('the published package', () => {
  it('names exact versions, and leaves out what only this repository uses', () => {
    const locked = lockedPackages(root, ['@scope/native'], LOCKFILE);

    expect(publishedManifest(MANIFEST, locked, ['dist'])).toEqual({
      name: 'app',
      version: '2.0.0',
      license: 'MIT',
      files: ['dist'],
      dependencies: {'@scope/native': '3.0.1'},
    });
  });

  it('has a lockfile that lists the same dependencies as its package.json', () => {
    const locked = lockedPackages(root, ['@scope/native'], LOCKFILE);
    const manifest = publishedManifest(MANIFEST, locked, ['dist']);

    expect(shrinkwrap(manifest, locked)).toMatchObject({
      name: 'app',
      version: '2.0.0',
      lockfileVersion: 3,
      packages: {
        '': {dependencies: manifest['dependencies']},
        'node_modules/@scope/native': {
          version: '3.0.1',
          resolved:
            'https://registry.npmjs.org/@scope/native/-/native-3.0.1.tgz',
          integrity: 'sha512-NATIVE==',
          dependencies: {base: '^1.0.0'},
        },
        'node_modules/base': {version: '1.2.0'},
      },
    });
  });

  it('has a lockfile that says which dependencies npm is not to compile, and says it of no other', () => {
    // Arrange
    installed('node_modules/@scope/native', {
      name: '@scope/native',
      version: '3.0.1',
      gypfile: false,
      dependencies: {base: '^1.0.0'},
    });
    const locked = lockedPackages(root, ['@scope/native'], LOCKFILE);

    // Act
    const {packages} = shrinkwrap({...MANIFEST}, locked);

    // Assert
    expect(packages).toMatchObject({
      'node_modules/@scope/native': {gypfile: false},
    });
    expect(packages).not.toHaveProperty(['node_modules/base', 'gypfile']);
  });
});
