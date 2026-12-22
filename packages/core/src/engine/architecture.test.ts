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
      {basis: 'measured', text: 'It depends on 0 packages.'},
      {basis: 'measured', text: '1 package depends on it.'},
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
