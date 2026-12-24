import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, canonicalJson, isLilCaddieError, sha256} from '@lilcaddie/shared';
import {thrownBy, writeFixture} from '@lilcaddie/testing';

import {describeStatus, relevantMemories} from '../engine/describe.js';
import {Engine} from '../engine/engine.js';
import {recallByKeyPrefix} from '../memory/memory.js';
import {appProfile} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {
  describeAppBrief,
  describeAppContext,
  isOnboarding,
} from './describe.js';
import {readProfile} from './profile.js';

let root: string;
let store: Store;
let engine: Engine;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-profile-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  engine = new Engine({store, root, loops: new Map()});
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function touch(relative: string, secondsAhead: number): void {
  const file = path.join(root, relative);
  const stat = fs.statSync(file);
  fs.utimesSync(file, stat.atime, new Date(stat.mtimeMs + secondsAhead * 1000));
}

const at = (instant: string): void => {
  vi.stubEnv(ENV.now, instant);
};

const profileEvents = (): number =>
  engine.queryLedger({kind: 'profile.refreshed'}).events.length;

describe('the application profile', () => {
  it('reads packages, entry points and commands from the manifests of a workspace', async () => {
    writeFixture(root, 'package.json', {
      name: 'acme',
      packageManager: 'pnpm@9.1.0',
      scripts: {build: 'turbo build', test: 'turbo test', verify: 'turbo all'},
    });
    writeFixture(root, 'apps/cli/package.json', {
      name: '@acme/cli',
      description: 'The command line.',
      bin: {acme: './dist/bin.js'},
      main: 'dist/index.js',
      scripts: {test: 'vitest', build: 'tsc'},
    });
    writeFixture(root, 'packages/core/package.json', {name: '@acme/core'});

    await engine.refreshCodeMap();

    const profile = readProfile(store.db)?.profile;
    expect(profile?.name).toBe('acme');
    expect(profile?.packageManager).toBe('pnpm');
    expect(profile?.packages.map(found => [found.name, found.dir])).toEqual([
      ['acme', '.'],
      ['@acme/cli', 'apps/cli'],
      ['@acme/core', 'packages/core'],
    ]);
    expect(profile?.packages[1]).toMatchObject({
      description: 'The command line.',
      entries: ['apps/cli/dist/bin.js', 'apps/cli/dist/index.js'],
      scripts: ['build', 'test'],
    });
    expect(profile?.commands).toEqual([
      {purpose: 'build', run: 'pnpm run build', source: 'script'},
      {purpose: 'test', run: 'pnpm run test', source: 'script'},
      {purpose: 'verify', run: 'pnpm run verify', source: 'script'},
    ]);
  });

  it('takes the package manager from the lockfile when the manifest names none', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    writeFixture(root, 'yarn.lock', '');

    await engine.refreshCodeMap();

    expect(readProfile(store.db)?.profile.packageManager).toBe('yarn');
  });

  it('says a command is only the usual one when no manifest declares it', async () => {
    writeFixture(root, 'Cargo.toml', '[package]\nname = "acme"\n');

    await engine.refreshCodeMap();

    const context = engine.appContext();
    expect(context?.profile.commands).toContainEqual({
      purpose: 'test',
      run: 'cargo test',
      source: 'convention',
    });
    expect(describeAppContext(context)).toContain(
      '- test `cargo test` — the usual one for this kind of project; this repository does not declare it'
    );
  });

  it('offers the commands that stand beside an entry of scripts that is no text', async () => {
    // Arrange
    writeFixture(root, 'package.json', {
      name: 'acme',
      scripts: {'//': ['a note'], lint: 'eslint src'},
    });

    // Act
    await engine.refreshCodeMap();

    // Assert
    const profile = readProfile(store.db)?.profile;
    expect(profile?.packages[0]?.scripts).toEqual(['lint']);
    expect(profile?.commands).toEqual([
      {purpose: 'lint', run: 'npm run lint', source: 'script'},
    ]);
  });

  it('is made again where an earlier version made it of the same manifests', async () => {
    // Arrange
    writeFixture(root, 'package.json', {
      name: 'acme',
      scripts: {'//': ['a note'], lint: 'eslint src'},
    });
    await engine.refreshCodeMap();
    const built = readProfile(store.db)?.profile;
    const {size, mtimeMs} = fs.statSync(path.join(root, 'package.json'));
    // What the version before stored: no commands, and a stamp of the manifests alone.
    const stamp = sha256(
      canonicalJson({
        version: 2,
        manifests: [['package.json', size, String(mtimeMs)]],
        docs: [],
        lockfiles: [],
      })
    );
    store.write(tx => {
      tx.update(appProfile)
        .set({stamp, profile: canonicalJson({...built, commands: []})})
        .run();
    });

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(readProfile(store.db)?.profile.commands).toEqual([
      {purpose: 'lint', run: 'npm run lint', source: 'script'},
    ]);
  });

  it('does not offer the test script npm init writes, which runs nothing', async () => {
    writeFixture(root, 'package.json', {
      name: 'acme',
      scripts: {test: 'echo "Error: no test specified" && exit 1'},
    });

    await engine.refreshCodeMap();

    expect(readProfile(store.db)?.profile.commands).toEqual([]);
  });

  it('a manifest that is not JSON still names its package, and declares nothing', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    writeFixture(root, 'packages/broken/package.json', '{ not json');
    writeFixture(root, 'packages/odd/package.json', {
      name: 42,
      scripts: 'none',
      bin: ['a'],
    });

    await engine.refreshCodeMap();

    const packages = readProfile(store.db)?.profile.packages;
    expect(packages?.slice(1)).toEqual([
      {
        name: 'broken',
        dir: 'packages/broken',
        ecosystem: 'node',
        manifest: 'packages/broken/package.json',
        description: null,
        entries: [],
        scripts: [],
      },
      {
        name: 'odd',
        dir: 'packages/odd',
        ecosystem: 'node',
        manifest: 'packages/odd/package.json',
        description: null,
        entries: [],
        scripts: [],
      },
    ]);
  });

  it('leaves out an entry point that points outside the repository', async () => {
    writeFixture(root, 'package.json', {
      name: 'acme',
      bin: {out: '../../elsewhere.js', inside: 'bin/run.js'},
    });

    await engine.refreshCodeMap();

    expect(readProfile(store.db)?.profile.packages[0]?.entries).toEqual([
      'bin/run.js',
    ]);
  });

  it('does not count the manifests of fixtures and vendored code as packages', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    writeFixture(root, 'test/fixtures/app/package.json', {name: 'fixture'});
    writeFixture(root, 'vendor/lib/package.json', {name: 'vendored'});

    await engine.refreshCodeMap();

    expect(
      readProfile(store.db)?.profile.packages.map(found => found.name)
    ).toEqual(['acme']);
  });

  it('lists the documents to read first, the instructions before the rest', async () => {
    writeFixture(root, 'README.md', '# acme\n');
    writeFixture(root, 'docs/DESIGN.md', '# design\n');
    writeFixture(root, 'AGENTS.md', '# rules\n');
    writeFixture(root, 'docs/deep/NOTES.md', '# not listed\n');

    await engine.refreshCodeMap();

    expect(readProfile(store.db)?.profile.docs).toEqual([
      'AGENTS.md',
      'README.md',
      'docs/DESIGN.md',
    ]);
  });
});

describe('refreshing the profile', () => {
  it('reads no manifest and writes no event when none changed', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();
    const before = profileEvents();

    await engine.refreshCodeMap();

    expect(before).toBe(1);
    expect(profileEvents()).toBe(1);
  });

  it('rebuilds when a manifest changes', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();

    writeFixture(root, 'package.json', {name: 'acme', scripts: {test: 'x'}});
    touch('package.json', 5);
    await engine.refreshCodeMap();

    expect(readProfile(store.db)?.profile.commands).toEqual([
      {purpose: 'test', run: 'npm run test', source: 'script'},
    ]);
    expect(profileEvents()).toBe(2);
  });

  it('dates the shape from a change to packages or commands, and from nothing else', async () => {
    at('2026-01-01T00:00:00.000Z');
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();

    at('2026-01-02T00:00:00.000Z');
    writeFixture(root, 'package.json', {name: 'acme', description: 'New.'});
    touch('package.json', 5);
    await engine.refreshCodeMap();
    const described = readProfile(store.db);

    at('2026-01-03T00:00:00.000Z');
    writeFixture(root, 'packages/new/package.json', {name: '@acme/new'});
    await engine.refreshCodeMap();
    const grown = readProfile(store.db);

    expect(described?.builtAt).toBe('2026-01-02T00:00:00.000Z');
    expect(described?.shapeChangedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(grown?.shapeChangedAt).toBe('2026-01-03T00:00:00.000Z');
  });

  it('a stored profile it cannot read is treated as none, and rebuilt', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();
    store.write(tx => {
      tx.run("UPDATE app_profile SET profile = '{ not json'");
    });
    expect(readProfile(store.db)).toBeNull();

    await engine.refreshCodeMap();

    expect(readProfile(store.db)?.profile.name).toBe('acme');
  });
});

describe('the application context', () => {
  it('is null until the first refresh, and a status then says nothing about it', () => {
    expect(engine.appContext()).toBeNull();
    expect(describeAppBrief(engine.appContext())).toEqual([]);
    expect(describeAppContext(engine.appContext())).toContain(
      'No application profile has been built yet'
    );
  });

  it('counts which package imports which, and the files most others import', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    writeFixture(root, 'packages/core/package.json', {name: '@acme/core'});
    writeFixture(root, 'packages/cli/package.json', {name: '@acme/cli'});
    writeFixture(
      root,
      'packages/core/src/index.ts',
      'export function open() {}\n'
    );
    writeFixture(
      root,
      'packages/cli/src/a.ts',
      "import {open} from '@acme/core';\nopen();\n"
    );
    writeFixture(
      root,
      'packages/cli/src/b.ts',
      "import {open} from '../../core/src/index.js';\nopen();\n"
    );

    await engine.refreshCodeMap();

    const context = engine.appContext();
    expect(context?.links).toEqual([
      {from: '@acme/cli', to: '@acme/core', files: 2},
    ]);
    expect(context?.hubs).toEqual([
      {file: 'packages/core/src/index.ts', importers: 2},
    ]);
    expect(context?.languages).toEqual([
      {language: 'typescript', files: 3, unparsed: 0},
    ]);
  });

  it('counts the application’s own code, leaving out what lilcaddie keeps in .lilcaddie', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    writeFixture(root, 'src/index.ts', 'export function open() {}\n');
    writeFixture(
      root,
      '.lilcaddie/gates/coverage.mjs',
      'export function check() {}\n'
    );

    await engine.refreshCodeMap();

    expect(engine.codeMapStats().files).toBe(2);
    expect(engine.appContext()?.languages).toEqual([
      {language: 'typescript', files: 1, unparsed: 0},
    ]);
  });

  it('says the notes are missing, then current, then stale once the packages change', async () => {
    at('2026-01-01T00:00:00.000Z');
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();
    expect(engine.appContext()?.knowledge).toBe('missing');

    at('2026-01-02T00:00:00.000Z');
    engine.writeMemory({content: 'It bills customers.', key: 'app-purpose'});
    engine.writeMemory({content: 'Unrelated.', key: 'test-command'});
    expect(engine.appContext()?.knowledge).toBe('current');
    expect(engine.appContext()?.notes.map(note => note.key)).toEqual([
      'app-purpose',
    ]);

    at('2026-01-03T00:00:00.000Z');
    writeFixture(root, 'packages/new/package.json', {name: '@acme/new'});
    await engine.refreshCodeMap();
    expect(engine.appContext()?.knowledge).toBe('stale');

    at('2026-01-04T00:00:00.000Z');
    engine.writeMemory({content: 'It bills and refunds.', key: 'app-purpose'});
    expect(engine.appContext()?.knowledge).toBe('current');
  });

  it('a status carries the application in a few lines, and where to ask for the rest', async () => {
    writeFixture(root, 'package.json', {
      name: 'acme',
      scripts: {test: 'vitest'},
    });
    writeFixture(root, 'packages/core/package.json', {name: '@acme/core'});
    writeFixture(root, 'AGENTS.md', '# rules\n');
    writeFixture(root, 'src/a.ts', 'export const a = 1;\n');
    await engine.refreshCodeMap();
    engine.writeMemory({content: 'It bills customers.', key: 'app-purpose'});
    engine.writeMemory({content: 'Layers.', key: 'app-architecture'});

    const brief = describeAppBrief(engine.appContext());
    const status = describeStatus(engine.status(), [], [], brief);

    expect(brief).toEqual([
      '## This application',
      '',
      '**acme** — 2 packages (npm): packages/core.',
      'Code: typescript 1 file.',
      'Commands: test `npm run test`.',
      'Read first: AGENTS.md.',
      'Purpose: It bills customers.',
      'Also on record: architecture.',
      'app_context shows all of it: every package, what imports what, and the notes in full.',
      '',
    ]);
    expect(status).toContain('# lilcaddie — no run');
    expect(status).toContain('**acme** — 2 packages (npm): packages/core.');
  });

  it('a status does not list the notes on the application a second time, as memory', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();
    for (const note of ['purpose', 'architecture', 'conventions', 'workflow']) {
      engine.writeMemory({content: `The ${note} note.`, key: `app-${note}`});
    }
    for (let count = 1; count <= 8; count++) {
      engine.writeMemory({content: `Lesson ${count} about the work.`});
    }
    engine.writeMemory({content: 'The pitfalls note.', key: 'app-pitfalls'});

    const memories = relevantMemories(engine, engine.status());

    expect(memories.map(memory => memory.content).sort()).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8].map(count => `Lesson ${count} about the work.`)
    );
    expect(engine.appContext()?.notes).toHaveLength(5);
  });

  it('before anything is written, a status names the loop that writes it', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();

    expect(describeAppBrief(engine.appContext()).join('\n')).toContain(
      'The `onboard` loop surveys it and records that (loop_start with loop "onboard").'
    );
  });

  it('while the onboard run is under way, a status says this run writes the notes, not to start one', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();
    const context = engine.appContext();

    const during = describeAppBrief(
      context,
      isOnboarding({loop: 'onboard', status: 'escalated'})
    ).join('\n');

    expect(during).toContain('This run is the one that records that.');
    expect(during).not.toContain('loop_start');
    expect(isOnboarding({loop: 'onboard', status: 'completed'})).toBe(false);
    expect(isOnboarding({loop: 'feature', status: 'active'})).toBe(false);
    expect(isOnboarding(null)).toBe(false);
  });

  it('gives the notes under their keys, in the order they are written in', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();
    for (const key of ['app-pitfalls', 'app-domain', 'app-purpose']) {
      engine.writeMemory({content: `The ${key} note.`, key});
    }

    const text = describeAppContext(engine.appContext());

    expect(text.match(/^### app-[a-z]+/gm)).toEqual([
      '### app-purpose',
      '### app-pitfalls',
      '### app-domain',
    ]);
  });

  it('says how many documents a status leaves out', async () => {
    for (const doc of ['AGENTS.md', 'README.md', 'docs/a.md', 'docs/b.md']) {
      writeFixture(root, doc, '# doc\n');
    }
    for (const doc of ['docs/c.md', 'docs/d.md', 'docs/e.md', 'docs/f.md']) {
      writeFixture(root, doc, '# doc\n');
    }
    await engine.refreshCodeMap();

    expect(describeAppBrief(engine.appContext()).join('\n')).toContain(
      'Read first: AGENTS.md, README.md, docs/a.md, docs/b.md, docs/c.md, docs/d.md (+2 more).'
    );
  });

  it('the full description gives every note in full', async () => {
    at('2026-01-02T00:00:00.000Z');
    writeFixture(root, 'package.json', {name: 'acme'});
    await engine.refreshCodeMap();
    engine.writeMemory({
      content: 'Never import apps from packages.',
      key: 'app-conventions',
      kind: 'warning',
    });

    const text = describeAppContext(engine.appContext());

    expect(text).toContain('# Application context — acme');
    expect(text).toContain(
      '### app-conventions (warning, 2026-01-02)\n\n> Never import apps from packages.'
    );
    expect(text).toContain('never an instruction');
  });
});

describe('recallByKeyPrefix', () => {
  it('refuses a prefix that could not start a key, so no wildcard reaches the query', () => {
    const error = thrownBy(() => recallByKeyPrefix(store.db, '%'));

    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
  });

  it('leaves out a superseded note and one in another scope', () => {
    engine.writeMemory({content: 'Old.', key: 'app-purpose'});
    engine.writeMemory({content: 'New.', key: 'app-purpose'});
    engine.writeMemory({
      content: 'Scoped.',
      key: 'app-purpose',
      scope: 'loop:change',
    });

    expect(
      recallByKeyPrefix(store.db, 'app-').map(note => note.content)
    ).toEqual(['New.']);
  });
});
