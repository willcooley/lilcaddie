import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// Each test indexes a source tree it has just written.
allowLongTests();

let root: string;

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-map-'));
  clearLooprigEnv();
  expect((await runIn(root, ['init'])).code).toBe(EXIT_OK);
  writeFixture(root, 'src/store.ts', 'export function openStore() {}\n');
  writeFixture(
    root,
    'src/main.ts',
    "import {openStore} from './store.js';\nexport function main() { openStore(); }\n"
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Fails on Windows if any command left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);

describe('the code map from the command line', () => {
  it('index reports what it found, and the second run finds nothing new', async () => {
    // `init` may install gates of its own, which are indexed too, so the
    // totals are not this test's to state; the two files it wrote are.
    const first = await looprig('index');
    expect(first.code).toBe(EXIT_OK);
    expect(first.out).toMatch(/^[1-9]\d* added, 0 changed, 0 removed/);
    expect(first.out).toContain('- typescript: 2 files');

    const second = await looprig('index');
    expect(second.out).toMatch(
      /^0 added, 0 changed, 0 removed, [1-9]\d* unchanged/
    );
  });

  it('map search finds a definition without index being run first', async () => {
    const result = await looprig('map', 'search', 'openstore');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('function openStore — src/store.ts:1');
  });

  it('map search rejects a kind that does not exist', async () => {
    const result = await looprig('map', 'search', 'x', '--kind', 'gadget');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/--kind must be one of: class, /);
  });

  it('map file outlines a file and shows the memory attached to it', async () => {
    await looprig(
      'memory',
      'add',
      'Opening the store migrates it.',
      '--scope',
      'path:src/store.ts',
      '--kind',
      'warning'
    );

    const result = await looprig('map', 'file', 'src/store.ts');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('src/store.ts · typescript');
    expect(result.out).toContain('- L1-1 function openStore');
    expect(result.out).toContain('## Imported by\n\n- src/main.ts');
    expect(result.out).toContain('- (warning) Opening the store migrates it.');
  });

  it('map file says why a file is not in the map', async () => {
    const result = await looprig('map', 'file', 'README.md');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/README\.md is not in the code map/);
  });

  it('map refs and map affected answer from the same map', async () => {
    const refs = await looprig('map', 'refs', 'openStore');
    expect(refs.out).toContain('src/main.ts:2 calls (in main)');

    const affected = await looprig('map', 'affected', 'src/store.ts');
    expect(affected.out).toContain(
      'src/main.ts — import, 1 hop (via src/store.ts)'
    );
  });

  it('refuses a path outside the project, with the reason', async () => {
    const result = await looprig('map', 'affected', '../outside.ts');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/is not a file inside this repository/);
  });
});

describe('view', () => {
  it('serves the viewer, prints where, and stops when it has nothing to wait for', async () => {
    const result = await looprig('view', '--no-open', '--port', '0');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/✓ looprig viewer: http:\/\/127\.0\.0\.1:\d+\//);
    expect(result.out).toMatch(/Read-only/);
  });

  it('refuses a port that is not a number', async () => {
    const result = await looprig('view', '--no-open', '--port', 'eighty');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/--port must be a whole number/);
  });
});
