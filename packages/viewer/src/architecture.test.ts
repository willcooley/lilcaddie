import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubFetchHeaders,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {API, architectureSchema, type ArchitectureAnswer} from './api.js';
import {startViewer, type Viewer} from './server.js';

allowLongTests();

let root: string;
let home: string;
let viewer: Viewer | undefined;

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-viewer-map-'));
  writeFixture(root, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
  writeFixture(root, 'package.json', {
    name: 'shop',
    scripts: {lint: 'node lint.mjs'},
  });
  writeFixture(
    root,
    'lint.mjs',
    "import {writeFileSync} from 'node:fs';\nwriteFileSync('ran.txt', 'yes');\n"
  );
  writeFixture(root, 'src/orders.ts', 'export const secretSauce = 1;\n');
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await viewer?.close();
  viewer = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

async function index(): Promise<void> {
  const project = openProject(root, {actor: 'test'});
  try {
    await project.engine.refreshCodeMap();
  } finally {
    project.close();
  }
}

function asAgent(part: string): ArchitectureAnswer {
  const project = openProject(root, {actor: 'mcp:claude'});
  try {
    return project.engine.architectureOf(part);
  } finally {
    project.close();
  }
}

async function start(): Promise<Viewer> {
  viewer = await startViewer({
    cwd: root,
    port: 0,
    assetsDir: path.join(root, 'page'),
  });
  return viewer;
}

async function startWithKey(): Promise<Viewer> {
  const started = await start();
  stubFetchHeaders({authorization: `Bearer ${started.key}`});
  return started;
}

function addressOf(at: Viewer, part: string): string {
  return `${at.url.replace(/\/$/, '')}${API.architecture}?part=${encodeURIComponent(part)}`;
}

async function answered(response: Response): Promise<ArchitectureAnswer> {
  expect(response.status).toBe(200);
  return architectureSchema.parse(await response.json());
}

describe('the map from the dashboard’s server', () => {
  it('is refused without the access key, with no map data in the answer', async () => {
    // Arrange
    await index();
    const at = await start();

    // Act
    const response = await fetch(addressOf(at, 'module:src'));

    // Assert
    expect(response.status).toBe(401);
    expect((await response.text()).includes('orders')).toBe(false);
  });

  it('gives the part named in the request, without source text', async () => {
    // Arrange
    await index();
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, 'module:src'));

    // Assert
    const answer = await answered(response);
    expect(answer).toMatchObject({
      state: 'part',
      application: 'shop',
      parts: [{id: 'file:src/orders.ts'}],
    });
    expect(JSON.stringify(answer).includes('secretSauce')).toBe(false);
  });

  it('is what an agent is given for the same part', async () => {
    // Arrange
    await index();
    const at = await startWithKey();
    const agents = asAgent('module:src');

    // Act
    const response = await fetch(addressOf(at, 'module:src'));

    // Assert
    expect(await answered(response)).toEqual(agents);
  });

  it('runs no command of the project', async () => {
    // Arrange
    await index();
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, 'app'));

    // Assert
    expect((await answered(response)).state).toBe('part');
    expect(fs.existsSync(path.join(root, 'ran.txt'))).toBe(false);
  });

  it('names the command that indexes a source that is not indexed', async () => {
    // Arrange
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, 'app'));

    // Assert
    expect(await answered(response)).toEqual({
      state: 'unindexed',
      command: 'lilcaddie index',
    });
  });

  it('says that a part no longer exists', async () => {
    // Arrange
    await index();
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, 'module:gone'));

    // Assert
    expect(await answered(response)).toMatchObject({
      state: 'missing',
      asked: 'module:gone',
    });
  });

  it('refuses the name of a part longer than 1,000 characters', async () => {
    // Arrange
    await index();
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, `file:${'a'.repeat(996)}`));

    // Assert
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('1,000');
  });

  it('answers within 2 seconds for an application of 5,000 source files', async () => {
    // Arrange: 4,998 files here, with src/orders.ts and page/index.html beside them.
    for (let number = 1; number <= 4_998; number++) {
      writeFixture(
        root,
        `src/m${number % 50}/f${number}.ts`,
        "import {secretSauce} from '../orders.js';\nexport const used = secretSauce;\n"
      );
    }
    fs.rmSync(path.join(root, 'lint.mjs'));
    await index();
    const at = await startWithKey();

    // Act
    const began = performance.now();
    const response = await fetch(addressOf(at, 'app'));
    const answer = await answered(response);
    const took = performance.now() - began;

    // Assert
    expect(answer).toMatchObject({part: {files: 5_000}});
    expect(took).toBeLessThan(2_000);
  });
});
