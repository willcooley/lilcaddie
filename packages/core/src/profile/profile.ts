/**
 * The application profile: what the repository is, as far as its own
 * manifests say. Its packages, the commands that build and test it, and the
 * documents written for whoever works on it.
 *
 * Nothing here is judged or written by a model. A package is a manifest that
 * was found, in a folder the workspace counts as its own where the
 * repository defines one; a command is a script a manifest declares, or the
 * ecosystem's usual one, and each says which. What the application is _for_ cannot be
 * read from a manifest: that is written by an agent, as memory, and joined to
 * this in `app_context.ts`.
 *
 * Like the code map it is a cache of the working tree. A refresh looks at the
 * manifests' sizes and modification times, and rebuilds only when one
 * differs. The ledger records that it was rebuilt, not the contents.
 *
 * FAILURE DIRECTION: OPEN for a manifest, CLOSED for a refresh. A manifest
 * that cannot be read or is not what it claims to be still names a package,
 * by its folder, and declares nothing. A refresh that cannot be written
 * changes nothing.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {eq} from 'drizzle-orm';
import {z} from 'zod';

import {canonicalJson, sha256, truncate} from '@looprig/shared';

import {appendEvent} from '../store/ledger.js';
import {appProfile} from '../store/schema.js';
import type {Conn, Store} from '../store/store.js';
import {
  PNPM_WORKSPACE_FILE,
  readManifestFacts,
  readManifestText,
  workspaceMembers,
} from './manifests.js';

const {posix} = path;

/** Bump when what is built from the same manifests changes: all are rebuilt. */
export const PROFILE_VERSION = 2;
/** The table holds one row. */
const PROFILE_ROW = 1;

/** Bounds (ENGINEERING.md D10). */
const MAX_MANIFESTS = 500;
const MAX_ENTRIES = 8;
const MAX_SCRIPTS = 24;
const MAX_DOCS = 16;
const MAX_DESCRIPTION_CHARS = 240;

export const ECOSYSTEMS = [
  'node',
  'rust',
  'go',
  'dotnet',
  'maven',
  'gradle',
  'zig',
  'python',
] as const;
export type Ecosystem = (typeof ECOSYSTEMS)[number];

export const COMMAND_PURPOSES = [
  'build',
  'test',
  'lint',
  'typecheck',
  'format',
  'verify',
] as const;
export type CommandPurpose = (typeof COMMAND_PURPOSES)[number];

/**
 * Where a command came from: `script` is declared in a manifest of this
 * repository; `convention` is what the ecosystem usually runs, and is a guess.
 */
export const COMMAND_SOURCES = ['script', 'convention'] as const;

export const PACKAGE_MANAGERS = ['pnpm', 'yarn', 'bun', 'npm'] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

/** The stored profile. It is read back from our own database, so it is parsed. */
export const appProfileSchema = z.object({
  version: z.number().int(),
  /** The root package's name, or the repository folder's. */
  name: z.string(),
  packageManager: z.enum(PACKAGE_MANAGERS).nullable(),
  packages: z.array(
    z.object({
      name: z.string(),
      /** Posix path relative to the root; `.` for the root itself. */
      dir: z.string(),
      ecosystem: z.enum(ECOSYSTEMS),
      manifest: z.string(),
      description: z.string().nullable(),
      /** Files the manifest names as what runs or is imported. */
      entries: z.array(z.string()),
      /** Names of the scripts the manifest declares. */
      scripts: z.array(z.string()),
    })
  ),
  commands: z.array(
    z.object({
      purpose: z.enum(COMMAND_PURPOSES),
      run: z.string(),
      source: z.enum(COMMAND_SOURCES),
    })
  ),
  /** Documents written for whoever works here, the instructions first. */
  docs: z.array(z.string()),
});
export type AppProfile = z.infer<typeof appProfileSchema>;
export type AppPackage = AppProfile['packages'][number];
export type AppCommand = AppProfile['commands'][number];

const MANIFEST_ECOSYSTEM: Readonly<Record<string, Ecosystem>> = {
  'package.json': 'node',
  'Cargo.toml': 'rust',
  'go.mod': 'go',
  'pom.xml': 'maven',
  'build.gradle': 'gradle',
  'build.gradle.kts': 'gradle',
  'build.zig': 'zig',
  'pyproject.toml': 'python',
};
const DOTNET_PROJECT = /\.(?:csproj|fsproj|vbproj)$/;

/** Folders whose manifests describe something else than this application. */
const NOT_THE_APPLICATION: ReadonlySet<string> = new Set([
  'node_modules',
  'vendor',
  'third_party',
  'fixtures',
  '__fixtures__',
  'testdata',
  'test-fixtures',
]);

const LOCKFILE_MANAGER: Readonly<Record<string, PackageManager>> = {
  'pnpm-lock.yaml': 'pnpm',
  'yarn.lock': 'yarn',
  'bun.lockb': 'bun',
  'bun.lock': 'bun',
  'package-lock.json': 'npm',
};

/** Root documents worth reading first, in the order they are listed. */
const ROOT_DOCS = [
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'CONTRIBUTING.md',
  'README.md',
  'ARCHITECTURE.md',
] as const;
const DOCS_FOLDER_FILE = /^docs\/[^/]+\.md$/i;

/** The script names that serve each purpose, the likeliest first. */
const SCRIPT_NAMES: Readonly<Record<CommandPurpose, readonly string[]>> = {
  build: ['build'],
  test: ['test'],
  lint: ['lint'],
  typecheck: ['typecheck', 'type-check', 'check-types', 'tsc'],
  format: ['format', 'fmt'],
  verify: ['verify', 'check', 'ci', 'validate'],
};
/** Part of the `test` script `npm init` writes, which runs nothing. */
const NO_TEST_PLACEHOLDER = 'no test specified';

/** Orders text by code unit, the same on every machine. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** What each ecosystem usually runs, where it has one usual answer. */
const CONVENTIONS: Readonly<
  Record<
    Exclude<Ecosystem, 'node'>,
    Readonly<Partial<Record<CommandPurpose, string>>>
  >
> = {
  rust: {
    build: 'cargo build',
    test: 'cargo test',
    lint: 'cargo clippy',
    format: 'cargo fmt',
  },
  go: {build: 'go build ./...', test: 'go test ./...', lint: 'go vet ./...'},
  dotnet: {build: 'dotnet build', test: 'dotnet test'},
  maven: {build: 'mvn -q package', test: 'mvn -q test'},
  gradle: {build: './gradlew build', test: './gradlew test'},
  zig: {build: 'zig build', test: 'zig build test'},
  // Python has no one usual runner: saying nothing beats guessing. Where
  // its manifest configures pytest, that is added; see `PYTEST`.
  python: {},
};

/**
 * A `package.json`, as far as the profile reads it. It is someone's file: a
 * field of the wrong type is treated as absent, not as a reason to give up.
 */
const nodeManifestSchema = z.looseObject({
  name: z.string().min(1).optional().catch(undefined),
  description: z.string().optional().catch(undefined),
  packageManager: z.string().optional().catch(undefined),
  main: z.string().optional().catch(undefined),
  bin: z
    .union([z.string(), z.record(z.string(), z.string())])
    .optional()
    .catch(undefined),
  scripts: z.record(z.string(), z.string()).optional().catch(undefined),
  workspaces: z
    .union([
      z.array(z.string()),
      z.looseObject({packages: z.array(z.string())}),
    ])
    .optional()
    .catch(undefined),
});
type NodeManifest = z.infer<typeof nodeManifestSchema>;

function ecosystemOf(file: string): Ecosystem | null {
  const base = posix.basename(file);
  if (Object.hasOwn(MANIFEST_ECOSYSTEM, base)) {
    return MANIFEST_ECOSYSTEM[base] ?? null;
  }
  return DOTNET_PROJECT.test(base) ? 'dotnet' : null;
}

/** The files of the tree a profile is built from. */
interface ProfileInputs {
  readonly manifests: readonly string[];
  readonly docs: readonly string[];
  readonly lockfiles: readonly string[];
  /** The file that lists a pnpm workspace's folders, when the root has one. */
  readonly workspaceFile: string | null;
}

function selectInputs(tree: readonly string[]): ProfileInputs {
  const manifests = tree
    .filter(
      file =>
        ecosystemOf(file) !== null &&
        !file.split('/').some(segment => NOT_THE_APPLICATION.has(segment))
    )
    // The shallowest first, so a bound cuts off the deepest ones.
    .sort((a, b) => {
      const depth = a.split('/').length - b.split('/').length;
      return depth === 0 ? compareText(a, b) : depth;
    })
    .slice(0, MAX_MANIFESTS);
  const present = new Set(tree);
  const docs = [
    ...ROOT_DOCS.filter(doc => present.has(doc)),
    ...tree.filter(file => DOCS_FOLDER_FILE.test(file)).sort(),
  ].slice(0, MAX_DOCS);
  const lockfiles = Object.keys(LOCKFILE_MANAGER).filter(file =>
    present.has(file)
  );
  return {
    manifests,
    docs,
    lockfiles,
    workspaceFile: present.has(PNPM_WORKSPACE_FILE)
      ? PNPM_WORKSPACE_FILE
      : null,
  };
}

/**
 * What a rebuild depends on, as one hash: which inputs exist and, for the
 * manifests, their sizes and modification times. Equal stamps mean the
 * profile would come out the same, so it is not rebuilt.
 */
function stampOf(root: string, inputs: ProfileInputs): string {
  const read = [
    ...inputs.manifests,
    ...(inputs.workspaceFile === null ? [] : [inputs.workspaceFile]),
  ];
  const manifests = read.map(file => {
    try {
      const stat = fs.statSync(path.join(root, file));
      return [file, stat.size, String(stat.mtimeMs)];
    } catch {
      // Listed but gone: it stamps as absent, and reads as an empty manifest.
      return [file, null, null];
    }
  });
  return sha256(
    canonicalJson({
      version: PROFILE_VERSION,
      manifests,
      docs: inputs.docs,
      lockfiles: inputs.lockfiles,
    })
  );
}

function readNodeManifest(absolute: string): NodeManifest {
  const text = readManifestText(absolute);
  if (text === null) return {};
  try {
    const parsed = nodeManifestSchema.safeParse(JSON.parse(text) as unknown);
    return parsed.success ? parsed.data : {};
  } catch {
    // Not JSON: see FAILURE DIRECTION. It declares nothing.
    return {};
  }
}

/** A manifest's path to a file, as a path from the root; null if it leaves it. */
function entryPath(dir: string, written: string): string | null {
  const joined = posix.normalize(
    posix.join(dir, written.replaceAll('\\', '/'))
  );
  return joined.startsWith('..') || posix.isAbsolute(joined) ? null : joined;
}

function nodeEntries(dir: string, manifest: NodeManifest): string[] {
  const written = [
    ...(typeof manifest.bin === 'string'
      ? [manifest.bin]
      : Object.values(manifest.bin ?? {})),
    ...(manifest.main === undefined ? [] : [manifest.main]),
  ];
  const entries = written
    .map(file => entryPath(dir, file))
    .filter(file => file !== null);
  return [...new Set(entries)].slice(0, MAX_ENTRIES);
}

function managerOf(
  rootManifest: NodeManifest | undefined,
  lockfiles: readonly string[]
): PackageManager | null {
  const declared = rootManifest?.packageManager?.split('@')[0];
  const named = PACKAGE_MANAGERS.find(manager => manager === declared);
  if (named !== undefined) return named;
  for (const lockfile of lockfiles) {
    const manager = LOCKFILE_MANAGER[lockfile];
    if (manager !== undefined) return manager;
  }
  return rootManifest === undefined ? null : 'npm';
}

function nodeCommands(
  manifest: NodeManifest,
  manager: PackageManager
): AppCommand[] {
  const scripts = manifest.scripts ?? {};
  const commands: AppCommand[] = [];
  for (const purpose of COMMAND_PURPOSES) {
    const script = SCRIPT_NAMES[purpose].find(
      name =>
        Object.hasOwn(scripts, name) &&
        !(
          purpose === 'test' &&
          (scripts[name] ?? '').includes(NO_TEST_PLACEHOLDER)
        )
    );
    if (script !== undefined) {
      commands.push({
        purpose,
        run: `${manager} run ${script}`,
        source: 'script',
      });
    }
  }
  return commands;
}

/** What runs the tests of a Python project that configures pytest. */
const PYTEST: AppCommand = {
  purpose: 'test',
  run: 'pytest',
  source: 'convention',
};

/** The usual commands of an ecosystem. Node has none: its scripts say. */
function conventionCommands(ecosystem: Ecosystem): AppCommand[] {
  if (ecosystem === 'node') return [];
  const usual = CONVENTIONS[ecosystem];
  return COMMAND_PURPOSES.flatMap(purpose => {
    const run = usual[purpose];
    return run === undefined ? [] : [{purpose, run, source: 'convention'}];
  });
}

/**
 * Builds the profile from the files of the working tree.
 *
 * @param root Absolute path of the repository.
 * @param tree Every file of the working tree, as posix paths from the root.
 */
export function buildProfile(
  root: string,
  tree: readonly string[]
): AppProfile {
  return buildFrom(root, selectInputs(tree));
}

/** A description as the profile keeps it: trimmed, bounded, or null. */
function describe(written: string | null | undefined): string | null {
  const text = written?.trim() ?? '';
  return text === '' ? null : truncate(text, MAX_DESCRIPTION_CHARS);
}

function buildFrom(root: string, inputs: ProfileInputs): AppProfile {
  const packages: AppPackage[] = [];
  const nodeManifests = new Map<string, NodeManifest>();
  const seen = new Set<string>();
  // Where the repository says which folders are its packages, a
  // `package.json` anywhere else is an example, a template or a fixture.
  const rootNode = inputs.manifests.includes('package.json')
    ? readNodeManifest(path.join(root, 'package.json'))
    : undefined;
  const declared = rootNode?.workspaces;
  const isMember = workspaceMembers(
    Array.isArray(declared) ? declared : declared?.packages,
    inputs.workspaceFile === null
      ? null
      : readManifestText(path.join(root, inputs.workspaceFile))
  );
  /** Whether the root is a Python project whose manifest configures pytest. */
  let rootPytest = false;
  for (const manifest of inputs.manifests) {
    const ecosystem = ecosystemOf(manifest);
    if (ecosystem === null) continue;
    const dir = posix.dirname(manifest);
    // Two build files of one ecosystem in one folder are one package.
    if (seen.has(`${ecosystem}\n${dir}`)) continue;
    seen.add(`${ecosystem}\n${dir}`);
    const folder = dir === '.' ? path.basename(root) : posix.basename(dir);
    if (ecosystem !== 'node') {
      const facts = readManifestFacts(ecosystem, path.join(root, manifest));
      if (dir === '.' && facts.pytest) rootPytest = true;
      packages.push({
        name: facts.name ?? folder,
        dir,
        ecosystem,
        manifest,
        description: describe(facts.description),
        entries: [],
        scripts: [],
      });
      continue;
    }
    if (dir !== '.' && isMember !== null && !isMember(dir)) continue;
    const node =
      dir === '.' && rootNode !== undefined
        ? rootNode
        : readNodeManifest(path.join(root, manifest));
    nodeManifests.set(dir, node);
    packages.push({
      name: node.name ?? folder,
      dir,
      ecosystem,
      manifest,
      description: describe(node.description),
      entries: nodeEntries(dir, node),
      scripts: Object.keys(node.scripts ?? {})
        .sort()
        .slice(0, MAX_SCRIPTS),
    });
  }
  packages.sort((a, b) => compareText(a.dir, b.dir));

  const rootManifest = nodeManifests.get('.');
  const packageManager = managerOf(rootManifest, inputs.lockfiles);
  // Commands are the root's: what is run from where the repository is opened.
  const candidates: AppCommand[] = [
    ...(rootManifest === undefined
      ? []
      : nodeCommands(rootManifest, packageManager ?? 'npm')),
    ...packages
      .filter(found => found.dir === '.')
      .flatMap(found => conventionCommands(found.ecosystem)),
    // Python has no one runner, but a manifest that configures pytest has
    // chosen it.
    ...(rootPytest ? [PYTEST] : []),
  ];
  // One command per purpose: a declared script before a convention.
  const commands = COMMAND_PURPOSES.flatMap(purpose => {
    const first = candidates.find(command => command.purpose === purpose);
    return first === undefined ? [] : [first];
  });

  return {
    version: PROFILE_VERSION,
    name: rootManifest?.name ?? path.basename(root),
    packageManager,
    packages,
    commands,
    docs: [...inputs.docs],
  };
}

/**
 * The part of a profile a written description of the application rests on:
 * which packages there are and how the work is built and checked. When it
 * changes, what was written before may no longer be true.
 */
function shapeOf(profile: AppProfile): string {
  return sha256(
    canonicalJson({
      packages: profile.packages.map(found => [
        found.dir,
        found.ecosystem,
        found.name,
      ]),
      commands: profile.commands,
      packageManager: profile.packageManager,
    })
  );
}

/** What a profile refresh needs: the store, the tree, and who is asking. */
export interface ProfileContext {
  readonly store: Store;
  /** Absolute path of the repository. */
  readonly root: string;
  readonly actor: string;
}

/** The profile as stored, with when it was built and when its shape last changed. */
export interface StoredProfile {
  readonly profile: AppProfile;
  readonly builtAt: string;
  readonly shapeChangedAt: string;
}

/**
 * Reads the stored profile.
 *
 * @returns null when none has been built, or when the stored one was written
 *     by another version of this code and can no longer be read.
 */
export function readProfile(conn: Conn): StoredProfile | null {
  const row = conn
    .select()
    .from(appProfile)
    .where(eq(appProfile.id, PROFILE_ROW))
    .get();
  if (row === undefined) return null;
  let json: unknown;
  try {
    json = JSON.parse(row.profile);
  } catch {
    // Not JSON: a cache this code cannot read is the same as no cache.
    return null;
  }
  const parsed = appProfileSchema.safeParse(json);
  if (!parsed.success || parsed.data.version !== PROFILE_VERSION) return null;
  return {
    profile: parsed.data,
    builtAt: row.builtAt,
    shapeChangedAt: row.shapeChangedAt,
  };
}

/**
 * Brings the stored profile up to date with the working tree. Reads the
 * manifests only when one was added, removed or changed since the last time.
 *
 * @param tree Every file of the working tree, as posix paths from the root.
 * @returns Whether the profile was rebuilt and written.
 */
export function refreshProfile(
  context: ProfileContext,
  tree: readonly string[]
): boolean {
  const {store, root} = context;
  const inputs = selectInputs(tree);
  const stamp = stampOf(root, inputs);
  const prior = store.db
    .select()
    .from(appProfile)
    .where(eq(appProfile.id, PROFILE_ROW))
    .get();
  if (prior?.stamp === stamp && readProfile(store.db) !== null) return false;

  const profile = buildFrom(root, inputs);
  const shape = shapeOf(profile);
  const shapeChanged = prior?.shape !== shape;
  store.write(tx => {
    const event = appendEvent(tx, {
      kind: 'profile.refreshed',
      actor: context.actor,
      payload: {
        packages: profile.packages.length,
        commands: profile.commands.length,
        docs: profile.docs.length,
        shapeChanged,
      },
    });
    const row = {
      stamp,
      profile: canonicalJson(profile),
      shape,
      shapeChangedAt:
        prior === undefined || shapeChanged
          ? event.createdAt
          : prior.shapeChangedAt,
      eventSeq: event.seq,
      builtAt: event.createdAt,
    };
    tx.insert(appProfile)
      .values({id: PROFILE_ROW, ...row})
      .onConflictDoUpdate({target: appProfile.id, set: row})
      .run();
  });
  return true;
}
