import nodeFs, * as fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {fileLinksCanBeMade, writeFixture} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {openStore, type Store} from '../store/store.js';
import {
  readDependencyNames,
  readManifestFacts,
  readManifestText,
  readScripts,
  workspaceMembers,
} from './manifests.js';
import {readProfile, type AppProfile} from './profile.js';

let root: string;
let store: Store;
let engine: Engine;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-manifests-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  engine = new Engine({store, root, loops: new Map()});
});

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

async function profile(): Promise<AppProfile | undefined> {
  await engine.refreshCodeMap();
  return readProfile(store.db)?.profile;
}

const names = (built: AppProfile | undefined): string[] =>
  (built?.packages ?? []).map(found => found.name);

describe('the text of a manifest', () => {
  // /dev/null stands for /dev/zero, whose size is 0 as well and which never ends.
  it.runIf(process.platform !== 'win32')(
    'is not read from a device that a link leads to',
    () => {
      // Arrange
      const manifest = path.join(root, 'package.json');
      fs.symlinkSync('/dev/null', manifest);

      // Act
      const text = readManifestText(manifest);

      // Assert
      expect(text).toBeNull();
    }
  );

  it.runIf(fileLinksCanBeMade())(
    'is read from an ordinary file that a link leads to',
    () => {
      // Arrange
      writeFixture(root, 'shared/package.json', '{"name": "shop"}');
      const manifest = path.join(root, 'package.json');
      fs.symlinkSync(path.join(root, 'shared/package.json'), manifest, 'file');

      // Act
      const text = readManifestText(manifest);

      // Assert
      expect(text).toBe('{"name": "shop"}');
    }
  );
});

describe('the scripts of a package.json', () => {
  it('are those that are text, and no other entry', () => {
    // Arrange
    writeFixture(root, 'package.json', {
      scripts: {'//': ['a note'], build: 7, lint: 'eslint src', test: null},
    });

    // Act
    const scripts = readScripts(path.join(root, 'package.json'));

    // Assert
    expect([...scripts]).toEqual([['lint', 'eslint src']]);
  });
});

describe('manifests that are not package.json', () => {
  it('reads a crate’s name and description from its [package] table only', async () => {
    writeFixture(
      root,
      'Cargo.toml',
      [
        '[workspace]',
        'members = ["crates/*"]',
        '',
        '[package]',
        'name = "ledger-cli"   # the binary',
        "description = 'Reads a ledger.'",
        'version = "1.0.0"',
        '',
        '[dependencies]',
        'name = "not-this"',
      ].join('\n')
    );

    const built = await profile();

    expect(built?.packages[0]).toMatchObject({
      name: 'ledger-cli',
      description: 'Reads a ledger.',
      ecosystem: 'rust',
    });
  });

  it('reads a Python project’s name, from [project] or from Poetry', async () => {
    writeFixture(
      root,
      'api/pyproject.toml',
      '[project]\nname = "acme-api"\ndescription = "The API."\n'
    );
    writeFixture(
      root,
      'worker/pyproject.toml',
      '[tool.poetry]\nname = "acme-worker"\n'
    );

    expect(names(await profile())).toEqual(['acme-api', 'acme-worker']);
  });

  it('offers pytest only where the manifest configures it', async () => {
    writeFixture(root, 'pyproject.toml', '[project]\nname = "acme"\n');
    expect((await profile())?.commands).toEqual([]);

    writeFixture(
      root,
      'pyproject.toml',
      '[project]\nname = "acme"\n\n[tool.pytest.ini_options]\naddopts = "-q"\n'
    );
    const file = path.join(root, 'pyproject.toml');
    const stat = fs.statSync(file);
    fs.utimesSync(file, stat.atime, new Date(stat.mtimeMs + 5000));

    expect((await profile())?.commands).toEqual([
      {purpose: 'test', run: 'pytest', source: 'convention'},
    ]);
  });

  it('names a Go module by its module path', async () => {
    writeFixture(
      root,
      'go.mod',
      '// tools\nmodule github.com/acme/ledger\n\ngo 1.23\n'
    );

    expect(names(await profile())).toEqual(['github.com/acme/ledger']);
  });

  it('takes a Maven project’s own artifactId, not its parent’s', async () => {
    writeFixture(
      root,
      'pom.xml',
      [
        '<project>',
        '  <parent>',
        '    <artifactId>acme-parent</artifactId>',
        '  </parent>',
        '  <artifactId>acme-billing</artifactId>',
        '  <description>Bills customers.</description>',
        '</project>',
      ].join('\n')
    );

    expect((await profile())?.packages[0]).toMatchObject({
      name: 'acme-billing',
      description: 'Bills customers.',
    });
  });

  it('names a .NET project after its project file', async () => {
    writeFixture(root, 'src/Acme.Billing/Acme.Billing.csproj', '<Project />');

    expect(names(await profile())).toEqual(['Acme.Billing']);
  });

  it('a manifest that does not say its name is named by its folder', async () => {
    writeFixture(root, 'tools/gen/Cargo.toml', '[workspace]\nmembers = []\n');
    writeFixture(root, 'svc/go.mod', 'go 1.23\n');
    writeFixture(root, 'app/build.gradle.kts', 'plugins { java }\n');

    expect(names(await profile())).toEqual(['app', 'svc', 'gen']);
  });

  it('a manifest that is not there yields no facts and does not throw', () => {
    expect(readManifestFacts('rust', path.join(root, 'absent.toml'))).toEqual({
      name: null,
      description: null,
      pytest: false,
    });
  });
});

describe('the names of the dependencies in a package.json', () => {
  it('are those of each of its four lists', () => {
    // Arrange
    writeFixture(root, 'package.json', {
      dependencies: {zod: '^4.0.0'},
      devDependencies: {vitest: '^4.0.0'},
      peerDependencies: {react: '>=19'},
      optionalDependencies: {fsevents: '^2.0.0'},
    });

    // Act
    const listed = readDependencyNames(path.join(root, 'package.json'));

    // Assert
    expect(listed).toEqual(['zod', 'vitest', 'react', 'fsevents']);
  });

  it.each([
    ['./libs/db', []],
    ['../db', []],
    ['~/libs/db', []],
    ['/srv/libs/db', []],
    ['acme/db', ['db']],
    ['~4.0.0', ['db']],
  ])(
    'are without one that comes from a folder: from %s, %j',
    (from, expected) => {
      // Arrange
      writeFixture(root, 'package.json', {dependencies: {db: from}});

      // Act
      const listed = readDependencyNames(path.join(root, 'package.json'));

      // Assert
      expect(listed).toEqual(expected);
    }
  );
});

describe('the dependencies of a package.json that was read before', () => {
  /** How often a file is read from now on. */
  function countReads(): () => number {
    const spies = [
      vi.spyOn(nodeFs, 'readFileSync'),
      vi.spyOn(nodeFs, 'openSync'),
    ];
    syncBuiltinESMExports();
    return () => spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
  }

  it('are given without reading it again while it stays as it is', () => {
    // Arrange
    writeFixture(root, 'package.json', {dependencies: {zod: '^4.0.0'}});
    const manifest = path.join(root, 'package.json');
    const first = readDependencyNames(manifest);
    const reads = countReads();

    // Act
    const second = readDependencyNames(manifest);

    // Assert
    expect([first, second]).toEqual([['zod'], ['zod']]);
    expect(reads()).toBe(0);
  });

  it('are read again where its size or its time changed, and are none once it is gone', () => {
    // Arrange
    const manifest = path.join(root, 'package.json');
    const listedAfter = (name: string, seconds: number): readonly string[] => {
      writeFixture(root, 'package.json', {dependencies: {[name]: '1.0.0'}});
      fs.utimesSync(manifest, seconds, seconds);
      return readDependencyNames(manifest);
    };
    const before = listedAfter('one', 1_000);

    // Act
    const otherTime = listedAfter('two', 2_000);
    const otherSize = listedAfter('three', 2_000);
    fs.rmSync(manifest);
    const gone = readDependencyNames(manifest);

    // Assert
    expect([before, otherTime, otherSize, gone]).toEqual([
      ['one'],
      ['two'],
      ['three'],
      [],
    ]);
  });
});

describe('workspace patterns that take long to match', () => {
  it('are bounded together, whatever limits they reach', () => {
    // Arrange
    const patterns = Array.from(
      {length: 200},
      (_, at) => `${'**/d/'.repeat(190)}${'{a,b}'.repeat(6)}${at}`
    );
    const folders = Array.from(
      {length: 500},
      (_, at) => `${'d/'.repeat(29)}f${at}`
    );
    const until = performance.now() + 2_000;

    // Act
    const isMember = workspaceMembers(patterns, null);
    // Unbounded, the whole of it takes hours, so it is given up once the time has passed.
    const answered = folders.filter(
      folder => performance.now() < until && isMember?.(folder) === false
    );

    // Assert
    expect(answered).toHaveLength(500);
  });

  it.each([
    ['**/**/**/kit', ['kit', 'a/kit', 'a/b/c/kit'], ['kits', 'a/kit/b']],
    ['packages/**/**', ['packages/a', 'packages/a/b'], ['package/a']],
  ])(
    'match as before where a part is written more than once: %s',
    (pattern, inside, outside) => {
      // Arrange
      const isMember = workspaceMembers([pattern, pattern], null);

      // Act
      const found = [...inside, ...outside].filter(dir => isMember?.(dir));

      // Assert
      expect(found).toEqual(inside);
    }
  );

  it('leave 200 ordinary ones their answers', () => {
    // Arrange
    const patterns = Array.from({length: 199}, (_, at) => `apps/group${at}/*`);
    const isMember = workspaceMembers([...patterns, 'packages/**'], null);

    // Act
    const found = [
      'apps/group198/x',
      'packages/a/b/c',
      'apps/group199/x',
    ].filter(dir => isMember?.(dir));

    // Assert
    expect(found).toEqual(['apps/group198/x', 'packages/a/b/c']);
  });
});

describe('workspace definitions', () => {
  it('counts only the folders pnpm-workspace.yaml lists, and the root', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    writeFixture(
      root,
      'pnpm-workspace.yaml',
      [
        'packages:',
        '  # things that run',
        "  - 'apps/*'",
        '  - packages/*   # libraries',
        "  - '!packages/legacy'",
        '',
        'catalog:',
        '  - not-a-folder',
      ].join('\n')
    );
    writeFixture(root, 'apps/cli/package.json', {name: '@acme/cli'});
    writeFixture(root, 'packages/core/package.json', {name: '@acme/core'});
    writeFixture(root, 'packages/legacy/package.json', {name: '@acme/legacy'});
    writeFixture(root, 'examples/demo/package.json', {name: 'demo'});
    writeFixture(root, 'packages/core/templates/app/package.json', {
      name: 'template',
    });

    expect(names(await profile())).toEqual(['acme', '@acme/cli', '@acme/core']);
  });

  it('reads the root manifest’s workspaces, as a list or under "packages"', async () => {
    writeFixture(root, 'package.json', {
      name: 'acme',
      workspaces: {packages: ['libs/**']},
    });
    writeFixture(root, 'libs/a/package.json', {name: 'a'});
    writeFixture(root, 'libs/group/b/package.json', {name: 'b'});
    writeFixture(root, 'scripts/package.json', {name: 'scripts'});

    expect(names(await profile())).toEqual(['acme', 'a', 'b']);
  });

  it('counts every manifest where the repository defines no workspace', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    writeFixture(root, 'examples/demo/package.json', {name: 'demo'});

    expect(names(await profile())).toEqual(['acme', 'demo']);
  });

  it('does not apply a node workspace to manifests of other ecosystems', async () => {
    writeFixture(root, 'package.json', {name: 'acme', workspaces: ['web/*']});
    writeFixture(root, 'web/app/package.json', {name: 'app'});
    writeFixture(root, 'engine/Cargo.toml', '[package]\nname = "engine"\n');

    expect(names(await profile())).toEqual(['acme', 'engine', 'app']);
  });

  it('rebuilds when the workspace file changes, though no manifest did', async () => {
    writeFixture(root, 'package.json', {name: 'acme'});
    writeFixture(root, 'pnpm-workspace.yaml', 'packages:\n  - apps/*\n');
    writeFixture(root, 'apps/cli/package.json', {name: '@acme/cli'});
    writeFixture(root, 'tools/gen/package.json', {name: 'gen'});
    expect(names(await profile())).toEqual(['acme', '@acme/cli']);

    writeFixture(
      root,
      'pnpm-workspace.yaml',
      'packages:\n  - apps/*\n  - tools/*\n'
    );

    expect(names(await profile())).toEqual(['acme', '@acme/cli', 'gen']);
  });

  it('a workspace file with no folder patterns defines no workspace', () => {
    expect(workspaceMembers(undefined, 'catalog:\n  zod: ^4\n')).toBeNull();
    expect(workspaceMembers([], null)).toBeNull();
    expect(workspaceMembers(['!apps/x'], null)).toBeNull();
  });
});

describe('a table of a TOML manifest', () => {
  it('is found with spaces and a comment around its name', () => {
    // Arrange
    writeFixture(root, 'Cargo.toml', '  [ package ]  # ours\nname = "shop"\n');

    // Act
    const facts = readManifestFacts('rust', path.join(root, 'Cargo.toml'));

    // Assert
    expect(facts.name).toBe('shop');
  });

  it('is looked for in time that a run of spaces does not multiply', () => {
    // Arrange
    const line = `[${' '.repeat(1_990)}x\n`;
    writeFixture(
      root,
      'Cargo.toml',
      `${line.repeat(20)}[package]\nname = "shop"\n`
    );
    const began = performance.now();

    // Act
    const facts = readManifestFacts('rust', path.join(root, 'Cargo.toml'));

    // Assert
    expect(performance.now() - began).toBeLessThan(3_000);
    expect(facts.name).toBe('shop');
  });
});

describe('an entry of pnpm-workspace.yaml', () => {
  it.each([
    ['  - apps/*', true],
    ['  -   apps/*   # the applications', true],
    ["  - 'apps/*'", true],
    ['  - "apps/*" # the applications', true],
    ['\t- apps/*\t', true],
    ['  # - apps/*', false],
    ['  -', false],
    ['  - tools/*', false],
  ])('names the folder of a workspace, or does not: %j, %s', (line, named) => {
    // Arrange
    const text = `packages:\n  - libs/*\n${line}\n`;

    // Act
    const isMember = workspaceMembers(undefined, text);

    // Assert
    expect([isMember?.('libs/a'), isMember?.('apps/a')]).toEqual([true, named]);
  });

  it('is read in time that a run of spaces does not multiply', () => {
    // Arrange
    const spaces = ' '.repeat(990);
    const line = ` -${spaces}x${spaces}\u2028y\n`;
    const text = `packages:\n${line.repeat(20)}  - apps/*\n`;
    const began = performance.now();

    // Act
    const isMember = workspaceMembers(undefined, text);

    // Assert
    expect(performance.now() - began).toBeLessThan(3_000);
    expect(isMember?.('apps/a')).toBe(true);
  });
});
