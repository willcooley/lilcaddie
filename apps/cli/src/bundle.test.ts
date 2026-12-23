import {once} from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Worker} from 'node:worker_threads';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

allowLongTests();

const READER = 'dist/wide_reads_worker.js';
const packageDir = fileURLToPath(new URL('..', import.meta.url));

describe('the published command line', () => {
  let root: string;
  let home: string;

  beforeEach(() => {
    clearLilCaddieEnv();
    home = stubHome();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-bundle-'));
    writeFixture(root, '.lilcaddie/loops/idle.json', {
      name: 'idle',
      phases: [{id: 'only'}],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(root, {recursive: true, force: true});
    fs.rmSync(home, {recursive: true, force: true});
  });

  it('carries the thread that reads the checkouts for the dashboard', async () => {
    // Arrange
    const manifest = fs.readFileSync(
      path.join(packageDir, 'package.json'),
      'utf8'
    );
    const reader = new Worker(path.join(packageDir, READER));

    // Act
    reader.postMessage({id: 1, ask: {view: 'fleet', root}});
    let answers: unknown;
    try {
      answers = await once(reader, 'message');
    } finally {
      await reader.terminate();
    }

    // Assert
    expect(manifest).toContain(`"${READER}"`);
    expect(answers).toMatchObject([{id: 1, ok: true, view: {agents: []}}]);
  });
});
