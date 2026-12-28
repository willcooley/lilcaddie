import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubFetchHeaders,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {
  API,
  CHECKOUT_PARAM,
  architectureSchema,
  stateSchema,
  type ArchitectureAnswer,
} from './api.js';
import {addApplication} from './applications.js';
import {startViewer, type Viewer} from './server.js';
import {ArchitectureShown} from './web/architecture_page.js';
import {checkoutId} from './work.js';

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

/** The words of the page for an answer of the server. */
function wordsOf(answer: ArchitectureAnswer): string {
  return renderToStaticMarkup(createElement(ArchitectureShown, {answer}))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

describe('text that waits for a person', () => {
  const DRAFT = {
    kind: 'explanation',
    part: 'module:src',
    text: 'It takes orders.',
  } as const;

  function propose(): string {
    const project = openProject(root, {actor: 'mcp:claude'});
    try {
      return project.engine.proposeForMap(DRAFT).id;
    } finally {
      project.close();
    }
  }

  it('comes with the application’s own page, and never to an agent', async () => {
    // Arrange
    await index();
    const id = propose();
    const at = await startWithKey();

    // Act
    const answer = await answered(await fetch(addressOf(at, 'app')));

    // Assert
    expect(answer).toMatchObject({
      waiting: 1,
      proposals: [
        {id, subject: 'explanation of module:src', text: 'It takes orders.'},
      ],
    });
    expect(JSON.stringify(asAgent('app'))).not.toContain('It takes orders.');
  });

  it('is only counted on the page of a part', async () => {
    // Arrange
    await index();
    propose();
    const at = await startWithKey();

    // Act
    const answer = await answered(await fetch(addressOf(at, 'module:src')));

    // Assert
    expect(answer).toMatchObject({waiting: 1});
    expect(answer).not.toHaveProperty('proposals');
  });

  it('is counted in the state the home page and the Inbox read', async () => {
    // Arrange
    await index();
    propose();
    const at = await startWithKey();

    // Act
    const response = await fetch(`${at.url.replace(/\/$/, '')}${API.state}`);

    // Assert
    expect(stateSchema.parse(await response.json()).mapProposals).toBe(1);
  });
});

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

  it('keeps the tools that a rule names and its command was not seen to run', async () => {
    // Arrange
    await index();
    const at = await startWithKey();
    const answer = await answered(await fetch(addressOf(at, 'module:src')));
    const unseenTools = [{command: 'lint', name: 'clippy'}];
    const rule = {
      id: 'D1',
      title: 'Parse outside data',
      file: 'docs/STANDARDS.md',
      line: 12,
      state: 'not-checked',
      judgedBy: 'lint',
      applies: true,
      outdated: false,
      places: [],
      restates: [],
      reading: null,
      unseenTools,
    };

    // Act
    const read = architectureSchema.parse({...answer, rules: [rule]});

    // Assert
    expect(read.state === 'part' ? read.rules[0]?.unseenTools : null).toEqual(
      unseenTools
    );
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

  it('makes no record in a checkout that has none', async () => {
    // Arrange
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, 'app'));

    // Assert
    expect(response.status).toBe(200);
    expect(
      fs.existsSync(path.join(root, '.lilcaddie/state/lilcaddie.db'))
    ).toBe(false);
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

  it('is told as folders where the application has no packages', async () => {
    // Arrange
    fs.rmSync(path.join(root, 'package.json'));
    fs.rmSync(path.join(root, 'lint.mjs'));
    await index();
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, 'app'));

    // Assert
    const words = wordsOf(await answered(response));
    expect(words).toContain('Its folders');
    expect(words).toContain('Folder · 1 file');
    expect(words).not.toContain('Its packages');
    expect(words).not.toContain('Package · ');
  });

  it('is told as packages where the application has one', async () => {
    // Arrange
    await index();
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, 'app'));

    // Assert
    const words = wordsOf(await answered(response));
    expect(words).toContain('Its packages');
    expect(words).toContain('Package · 3 files');
    expect(words).not.toContain('Folder · ');
  });

  it('is told with what could not be followed, once, and with no absence that could hide', async () => {
    // Arrange: a C# file uses what stands in its own namespace with no import to follow.
    writeFixture(root, 'src/Shop.cs', 'class Shop { }\n');
    await index();
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, 'module:src'));

    // Assert
    const words = wordsOf(await answered(response));
    const told =
      'What uses what in C# cannot be followed fully, so connections may be missing.';
    expect(words.split(told)).toHaveLength(2);
    expect(words).not.toMatch(
      /No file (?:here )?(?:imports|was found to import) it\.|0 files depend/
    );
  });

  it('names the files that are not read though they could import it, and states no absence for it', async () => {
    // Arrange
    writeFixture(
      root,
      'src/App.vue',
      "<script>import {secretSauce} from './orders.js';</script>\n"
    );
    await index();
    const at = await startWithKey();

    // Act
    const response = await fetch(addressOf(at, 'file:src/orders.ts'));

    // Assert
    const answer = await answered(response);
    expect(answer).toMatchObject({
      state: 'part',
      doubt: {imports: 0, languages: [], unread: ['Vue files']},
    });
    const words = wordsOf(answer);
    expect(
      words.split('Vue files are not read, so connections may be missing.')
    ).toHaveLength(2);
    expect(words).not.toMatch(/No file here|No file recognised/);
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

describe('the map while the dashboard reads across checkouts', () => {
  /** Gives the views the head start that has them asked for first. */
  const HEAD_START_MS = 20;

  it.each([API.live, API.applications, API.work, API.usage, API.fleet])(
    'is answered before %s, which was asked for first',
    async wide => {
      // Arrange
      await index();
      const at = await startWithKey();
      await answered(await fetch(addressOf(at, 'app')));
      const order: string[] = [];
      const told = (name: string) => (response: Response) => {
        order.push(name);
        return response.status;
      };
      const across = fetch(`${at.url.replace(/\/$/, '')}${wide}`).then(
        told('across')
      );
      await new Promise(resolve => setTimeout(resolve, HEAD_START_MS));

      // Act
      const map = fetch(addressOf(at, 'app')).then(told('map'));

      // Assert
      expect(await Promise.all([across, map])).toEqual([200, 200]);
      expect(order).toEqual(['map', 'across']);
    }
  );
});

describe('the map asked for more than once', () => {
  const ASKED_AT = Date.parse('2026-01-10T12:00:00.000Z');

  afterEach(() => {
    vi.useRealTimers();
  });

  async function filesOf(response: Response): Promise<readonly string[]> {
    const answer = await answered(response);
    return answer.state === 'part' ? answer.parts.map(({id}) => id) : [];
  }

  it.each([
    ['the same', 'within 8 seconds', 7_999, ['file:src/orders.ts']],
    [
      'the new one',
      'after 8 seconds',
      8_001,
      ['file:src/orders.ts', 'file:src/stock.ts'],
    ],
  ])(
    'is %s for one who asks again %s, though the index has moved on',
    async (_told, _when, later, files) => {
      // Arrange
      await index();
      const at = await startWithKey();
      vi.useFakeTimers({toFake: ['Date'], now: ASKED_AT});
      await answered(await fetch(addressOf(at, 'module:src')));
      vi.useRealTimers();
      writeFixture(root, 'src/stock.ts', 'export const stock = 1;\n');
      await index();
      vi.useFakeTimers({toFake: ['Date'], now: ASKED_AT + later});

      // Act
      const again = await fetch(addressOf(at, 'module:src'));

      // Assert
      expect(await filesOf(again)).toEqual(files);
    }
  );

  it('is that of the part each asks for', async () => {
    // Arrange
    await index();
    const at = await startWithKey();
    const first = await filesOf(await fetch(addressOf(at, 'module:src')));

    // Act
    const other = await fetch(addressOf(at, 'module:page'));

    // Assert
    expect(first).toEqual(['file:src/orders.ts']);
    expect(await filesOf(other)).toEqual(['file:page/index.html']);
  });

  it('is that of the checkout each asks for', async () => {
    // Arrange
    const other = path.join(home, 'blog');
    writeFixture(other, '.lilcaddie/loops/idle.json', {
      name: 'idle',
      phases: [{id: 'only'}],
    });
    writeFixture(other, 'package.json', {name: 'blog'});
    writeFixture(other, 'src/posts.ts', 'export const posts = 1;\n');
    await index();
    const project = openProject(other, {actor: 'test'});
    try {
      await project.engine.refreshCodeMap();
    } finally {
      project.close();
    }
    addApplication(other);
    const at = await startWithKey();
    const first = await filesOf(await fetch(addressOf(at, 'module:src')));

    // Act
    const second = await fetch(
      `${addressOf(at, 'module:src')}&${CHECKOUT_PARAM}=${checkoutId(other)}`
    );

    // Assert
    expect(first).toEqual(['file:src/orders.ts']);
    expect(await filesOf(second)).toEqual(['file:src/posts.ts']);
  });

  it('is given to one who asks after it was refused, as soon as it can be read', async () => {
    // Arrange
    await index();
    const at = await startWithKey();
    writeFixture(root, '.lilcaddie/config.json', '{not json');
    const refused = await fetch(addressOf(at, 'module:src'));
    fs.rmSync(path.join(root, '.lilcaddie', 'config.json'));

    // Act
    const again = await fetch(addressOf(at, 'module:src'));

    // Assert
    expect(refused.status).toBe(500);
    expect(await filesOf(again)).toEqual(['file:src/orders.ts']);
  });
});
