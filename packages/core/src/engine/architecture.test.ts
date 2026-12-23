import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import type {ArchitectureView} from '../architecture/view.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

let root: string;
let store: Store;
let engine: Engine;

beforeEach(() => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-map-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  engine = new Engine({store, root, loops: new Map(), actor: 'mcp:claude'});
  writeFixture(root, 'package.json', {name: 'shop'});
  writeFixture(root, 'api/package.json', {name: '@shop/api'});
  writeFixture(root, 'store/package.json', {name: '@shop/store'});
  writeFixture(
    root,
    'api/server.ts',
    "import {open} from '../store/db.js';\nexport const secretSauce = open();\n"
  );
  writeFixture(root, 'store/db.ts', 'export function open() {}\n');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function shown(part?: string): ArchitectureView {
  const answer = engine.architectureOf(part);
  if (answer.state !== 'part') throw new Error(`answered ${answer.state}`);
  return answer;
}

describe('the architecture of an application', () => {
  it('names the command that indexes it where it was never indexed', () => {
    // Arrange
    const part = undefined;

    // Act
    const answer = engine.architectureOf(part);

    // Assert
    expect(answer).toEqual({state: 'unindexed', command: 'lilcaddie index'});
  });

  it('is the application where no part is named', async () => {
    // Arrange
    await engine.refreshCodeMap();

    // Act
    const answer = shown();

    // Assert
    expect(answer.application).toBe('shop');
    expect(answer.part.id).toBe('app');
    expect(answer.connections).toEqual([
      {from: 'package:api', to: 'package:store', files: 1},
    ]);
  });

  it('counts the files of a part, what it depends on and what depends on it, as measured', async () => {
    // Arrange
    await engine.refreshCodeMap();

    // Act
    const answer = shown('package:store');

    // Assert
    expect(answer.facts).toEqual([
      {basis: 'measured', text: 'It holds 1 file.'},
      {basis: 'measured', text: 'It was found to depend on 0 packages.'},
      {basis: 'measured', text: '1 package here was found to import it.'},
    ]);
  });

  it('names up to 5 of the closest parts where the one asked for does not exist', async () => {
    // Arrange
    await engine.refreshCodeMap();

    // Act
    const answer = engine.architectureOf('package:stor');

    // Assert
    expect(answer).toMatchObject({state: 'missing', asked: 'package:stor'});
    expect(answer.state === 'missing' ? answer.closest[0] : null).toBe(
      'package:store'
    );
  });

  it('holds no source text of the files', async () => {
    // Arrange
    await engine.refreshCodeMap();

    // Act
    const answer = shown('file:api/server.ts');

    // Assert
    expect(JSON.stringify(answer).includes('secretSauce')).toBe(false);
  });

  it('advises on a file by its length on disk', async () => {
    // Arrange
    writeFixture(root, 'store/db.ts', 'export {};\n'.repeat(801));
    await engine.refreshCodeMap();

    // Act
    const answer = shown('file:store/db.ts');

    // Assert
    expect(answer.advice).toMatchObject([
      {check: 'long-file', part: 'file:store/db.ts', measured: '801 lines.'},
    ]);
  });

  it('lists every rule with where it is written, not checked before any check has run', async () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', '# Rules\n\n- **R-1** Never cast.\n');
    await engine.refreshCodeMap();

    // Act
    const answer = shown();

    // Assert
    expect(answer.checkedAt).toBeNull();
    expect(answer.rules).toEqual([
      {
        id: 'R-1',
        title: 'Never cast.',
        file: 'AGENTS.md',
        line: 3,
        applies: true,
        state: 'not-checked',
        judgedBy: null,
        outdated: false,
        places: [],
        restates: [],
        reading: null,
      },
    ]);
  });

  it('gives every topic, one with nothing known holding no statement', async () => {
    // Arrange
    await engine.refreshCodeMap();

    // Act
    const answer = shown();

    // Assert
    expect(answer.topics).toHaveLength(8);
    expect(answer.topics.find(one => one.topic === 'trust-boundaries')).toEqual(
      {topic: 'trust-boundaries', statements: []}
    );
  });

  it('records nothing by being asked for', async () => {
    // Arrange
    await engine.refreshCodeMap();
    const before = engine.ledgerHead();

    // Act
    shown();

    // Assert
    expect(engine.ledgerHead()).toBe(before);
  });
});

describe('the length of a file that cannot be measured', () => {
  const LONG = 'export const unmeasured = 1;\n'.repeat(801);

  beforeEach(async () => {
    writeFixture(root, 'store/db.ts', LONG);
    await engine.refreshCodeMap();
  });

  it('is not told, nor taken for one that is short enough, where the file is gone', () => {
    // Arrange
    fs.rmSync(path.join(root, 'store/db.ts'));

    // Act
    const answer = shown('file:store/db.ts');

    // Assert
    expect(answer.advice.map(one => one.check)).not.toContain('long-file');
    expect(answer.clear).not.toContain('long-file');
  });

  it('is named as what the check for long files could not judge', () => {
    // Arrange
    fs.rmSync(path.join(root, 'store/db.ts'));

    // Act
    const answer = shown('file:store/db.ts');

    // Assert
    expect(answer.notJudged).toEqual(['long-file']);
  });

  it('is not read from outside the repository, where its folder became a link', () => {
    // Arrange
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-out-'));
    try {
      writeFixture(outside, 'db.ts', 'export const a = 1;\n'.repeat(900));
      fs.rmSync(path.join(root, 'store'), {recursive: true});
      fs.symlinkSync(outside, path.join(root, 'store'), 'junction');

      // Act
      const answer = shown('file:store/db.ts');

      // Assert
      expect(answer.advice.map(one => one.check)).not.toContain('long-file');
      expect(answer.clear).not.toContain('long-file');
    } finally {
      fs.rmSync(path.join(root, 'store'), {force: true, recursive: true});
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});

describe('the dependencies that the manifests list', () => {
  const MAX_MANIFEST_BYTES = 512_000;
  const NONE = {imports: 0, languages: [], unread: []};
  const ONE = {imports: 1, languages: [], unread: []};

  /** A manifest that lists zod, padded with spaces to a length in bytes. */
  const manifestOf = (bytes: number): string =>
    JSON.stringify({name: '@shop/api', dependencies: {zod: '4.0.0'}}).padEnd(
      bytes
    );

  beforeEach(() => {
    writeFixture(
      root,
      'api/server.ts',
      "import {z} from 'zod';\nimport {open} from '../store/db.js';\nexport const all = [z, open];\n"
    );
  });

  it.each([
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ])(
    'are known to come from outside where they are among its %s',
    async kind => {
      // Arrange
      writeFixture(root, 'api/package.json', {
        name: '@shop/api',
        [kind]: {zod: '4.0.0'},
      });
      await engine.refreshCodeMap();

      // Act
      const answer = shown();

      // Assert
      expect(answer.doubt).toEqual(NONE);
      expect(answer.notJudged).toEqual([]);
      expect(answer.clear).toEqual(['circle', 'hub', 'long-file']);
    }
  );

  it('are those of every package, the root included', async () => {
    // Arrange
    writeFixture(root, 'package.json', {
      name: 'shop',
      devDependencies: {zod: '4.0.0'},
    });
    await engine.refreshCodeMap();

    // Act
    const answer = shown();

    // Assert
    expect(answer.doubt).toEqual(NONE);
  });

  it('leave an import of anything else in doubt', async () => {
    // Arrange
    writeFixture(root, 'api/package.json', {
      name: '@shop/api',
      dependencies: {yup: '1.0.0'},
    });
    await engine.refreshCodeMap();

    // Act
    const answer = shown();

    // Assert
    expect(answer.doubt).toEqual(ONE);
    expect(answer.clear).toEqual(['long-file']);
  });

  it.each([
    ['is not JSON', '{ broken'],
    ['is JSON of another kind', '[]'],
    [
      'lists them as something that is no list of names',
      '{"name": "@shop/api", "dependencies": "zod"}',
    ],
    [
      'is one byte larger than what is read',
      manifestOf(MAX_MANIFEST_BYTES + 1),
    ],
  ])(
    'are none where a manifest %s, which leaves more in doubt',
    async (_, text) => {
      // Arrange
      writeFixture(root, 'api/package.json', manifestOf(100));
      await engine.refreshCodeMap();
      writeFixture(root, 'api/package.json', text);

      // Act
      const answer = shown();

      // Assert
      expect(answer.doubt).toEqual(ONE);
    }
  );

  it('are none where a manifest is gone, which leaves more in doubt', async () => {
    // Arrange
    writeFixture(root, 'api/package.json', manifestOf(100));
    await engine.refreshCodeMap();
    fs.rmSync(path.join(root, 'api/package.json'));

    // Act
    const answer = shown();

    // Assert
    expect(answer.doubt).toEqual(ONE);
  });

  it('are read from a manifest of 512,000 bytes', async () => {
    // Arrange
    writeFixture(root, 'api/package.json', manifestOf(MAX_MANIFEST_BYTES));
    await engine.refreshCodeMap();

    // Act
    const answer = shown();

    // Assert
    expect(answer.doubt).toEqual(NONE);
  });
});

describe('the length of a file of more than 1 MB', () => {
  it.each([
    ['25,000 lines in 1.35 MB', 25_000, 53, '25000 lines.'],
    ['just past 1 MB', 1_025, 1_023, '1025 lines.'],
  ])('is counted: %s', async (_, lines, width, measured) => {
    // Arrange
    const text = `${'/'.repeat(width)}\n`.repeat(lines);
    writeFixture(root, 'store/big.ts', text);
    await engine.refreshCodeMap();

    // Act
    const answer = shown('file:store/big.ts');

    // Assert
    expect(text.length).toBeGreaterThan(1024 * 1024);
    expect(answer.advice).toMatchObject([{check: 'long-file', measured}]);
    expect(answer.notJudged).not.toContain('long-file');
  });
});

describe('the length of a file that changed after it was indexed', () => {
  it('is not taken for the length of what was indexed, once that is back', async () => {
    // Arrange
    const indexed = 'export const back = 1;\n'.repeat(801);
    writeFixture(root, 'store/db.ts', indexed);
    await engine.refreshCodeMap();
    writeFixture(root, 'store/db.ts', 'export const other = 1;\n');
    const between = shown('file:store/db.ts');
    writeFixture(root, 'store/db.ts', indexed);

    // Act
    const answer = shown('file:store/db.ts');

    // Assert
    expect(between.advice).toEqual([]);
    expect(answer.advice).toMatchObject([
      {check: 'long-file', measured: '801 lines.'},
    ]);
  });
});

describe('a manifest whose folder became a link out of the repository', () => {
  it('is not read, which leaves more in doubt', async () => {
    // Arrange
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-out-'));
    try {
      writeFixture(
        root,
        'store/db.ts',
        "import {z} from 'zod';\nexport const open = z;\n"
      );
      writeFixture(root, 'api/package.json', {
        name: '@shop/api',
        dependencies: {zod: '4.0.0'},
      });
      await engine.refreshCodeMap();
      writeFixture(outside, 'package.json', {
        name: '@shop/api',
        dependencies: {zod: '4.0.0'},
      });
      fs.rmSync(path.join(root, 'api'), {recursive: true});
      fs.symlinkSync(outside, path.join(root, 'api'), 'junction');

      // Act
      const answer = shown();

      // Assert
      expect(answer.doubt).toMatchObject({imports: 1});
    } finally {
      fs.rmSync(path.join(root, 'api'), {force: true, recursive: true});
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});
