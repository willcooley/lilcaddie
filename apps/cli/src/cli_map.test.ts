import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-map-'));
  clearLilCaddieEnv();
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
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

describe('the code map from the command line', () => {
  it('index reports what it found, and the second run finds nothing new', async () => {
    const first = await lilcaddie('index');
    expect(first.code).toBe(EXIT_OK);
    expect(first.out).toMatch(/^[1-9]\d* added, 0 changed, 0 removed/);
    expect(first.out).toContain('- typescript: 2 files');

    const second = await lilcaddie('index');
    expect(second.out).toMatch(
      /^0 added, 0 changed, 0 removed, [1-9]\d* unchanged/
    );
  });

  it('map search finds a definition without index being run first', async () => {
    const result = await lilcaddie('map', 'search', 'openstore');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('function openStore — src/store.ts:1');
  });

  it('map search rejects a kind that does not exist', async () => {
    const result = await lilcaddie('map', 'search', 'x', '--kind', 'gadget');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/--kind must be one of: class, /);
  });

  it('map file outlines a file and shows the memory attached to it', async () => {
    await lilcaddie(
      'memory',
      'add',
      'Opening the store migrates it.',
      '--scope',
      'path:src/store.ts',
      '--kind',
      'warning'
    );

    const result = await lilcaddie('map', 'file', 'src/store.ts');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('src/store.ts · typescript');
    expect(result.out).toContain('- L1-1 function openStore');
    expect(result.out).toContain('## Imported by\n\n- src/main.ts');
    expect(result.out).toContain('- (warning) Opening the store migrates it.');
  });

  it('map file says why a file is not in the map', async () => {
    const result = await lilcaddie('map', 'file', 'README.md');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/README\.md is not in the code map/);
  });

  it('map refs and map affected answer from the same map', async () => {
    const refs = await lilcaddie('map', 'refs', 'openStore');
    expect(refs.out).toContain('src/main.ts:2 calls (in main)');

    const affected = await lilcaddie('map', 'affected', 'src/store.ts');
    expect(affected.out).toContain(
      'src/main.ts — import, 1 hop (via src/store.ts)'
    );
  });

  it('refuses a path outside the project, with the reason', async () => {
    const result = await lilcaddie('map', 'affected', '../outside.ts');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/is not a file inside this repository/);
  });
});

describe('view', () => {
  it('serves the viewer, prints where, and stops when it has nothing to wait for', async () => {
    const result = await lilcaddie('view', '--no-open', '--port', '0');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /✓ lilcaddie viewer: http:\/\/127\.0\.0\.1:\d+\//
    );
    expect(result.out).toMatch(/Its buttons approve, reject, end a run/);
    expect(result.out).not.toMatch(/Read-only/);
  });

  it('has no buttons when asked for none, or when nobody is at a terminal', async () => {
    const asked = await lilcaddie(
      'view',
      '--no-open',
      '--port',
      '0',
      '--read-only'
    );
    const unattended = await runIn(
      root,
      ['view', '--no-open', '--port', '0'],
      undefined,
      undefined,
      undefined,
      true
    );
    const named = await lilcaddie(
      'view',
      '--no-open',
      '--port',
      '0',
      '--host',
      'box.example'
    );

    for (const result of [asked, unattended, named]) {
      expect(result.code).toBe(EXIT_OK);
      expect(result.out).toMatch(/Read-only/);
      expect(result.out).not.toMatch(/Its buttons/);
    }
  });

  it('refuses a port that is not a number', async () => {
    const result = await lilcaddie('view', '--no-open', '--port', 'eighty');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/--port must be a whole number/);
  });
});

describe('the architecture from the command line', () => {
  it('map part answers for the application where no part is named, without index being run first', async () => {
    // Arrange
    const argv = ['map', 'part'];

    // Act
    const result = await lilcaddie(...argv);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('package:src');
    expect(result.out).toContain('No explanation is written.');
    expect(result.out).toContain('lilcaddie map propose explanation app');
  });

  it('map part names the closest parts for one that does not exist', async () => {
    // Arrange
    const argv = ['map', 'part', 'package:sr'];

    // Act
    const result = await lilcaddie(...argv);

    // Assert
    expect(result.out).toContain(
      'There is no part "package:sr". The closest are:\n- package:src\n'
    );
  });

  it('map propose keeps a draft that map proposals shows with the command that approves it', async () => {
    // Arrange
    const proposed = await lilcaddie(
      'map',
      'propose',
      'explanation',
      'module:src',
      '--text',
      'It opens the store.'
    );

    // Act
    const waiting = await lilcaddie('map', 'proposals');

    // Assert
    expect(proposed.code).toBe(EXIT_OK);
    expect(waiting.out).toContain('explanation of module:src');
    expect(waiting.out).toContain('It opens the store.');
    expect(waiting.out).toMatch(/lilcaddie approve d_[a-z0-9]+/);
  });

  it('map propose refuses a kind that does not exist, keeping nothing', async () => {
    // Arrange
    const refused = await lilcaddie('map', 'propose', 'poem', '--text', 'x');

    // Act
    const waiting = await lilcaddie('map', 'proposals');

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain('explanation, feature, walkthrough, reading');
    expect(waiting.out).toBe('No proposal waits.');
  });

  it('map check is refused in a checkout nobody trusts, naming the command that trusts it', async () => {
    // Arrange
    const untrusted = true;

    // Act
    const result = await runIn(
      root,
      ['map', 'check'],
      undefined,
      undefined,
      undefined,
      undefined,
      untrusted
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('lilcaddie trust');
  });
});
