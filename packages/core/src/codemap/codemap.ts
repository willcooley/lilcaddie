/**
 * The code map: which source files exist, what each defines, and what each
 * refers to — kept in the store so any harness can ask "where is this?" and
 * "what depends on this?" without reading the tree again.
 *
 * It is a cache of the working tree. A refresh looks at every source file's
 * size and modification time, reads only the ones that differ, parses only
 * the ones whose bytes changed, and drops the ones that are gone. The ledger
 * records that a refresh happened and what it changed, not the rows.
 *
 * Links come in two strengths, and callers are told which they got:
 *
 *   import  an import that was resolved to an indexed file. Reliable.
 *   name    a call or supertype matched by name alone. A guess: two
 *           functions called `parse` cannot be told apart.
 *
 * FAILURE DIRECTION: OPEN for a file, CLOSED for a refresh. A file that
 * cannot be read or parsed is recorded as unparsed (or left as it was) and
 * the refresh carries on. A refresh that cannot be written changes nothing.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {and, asc, count, desc, eq, inArray, ne, sql} from 'drizzle-orm';
import {z} from 'zod';

import {
  LooprigError,
  isInside,
  pageLimit,
  sha256,
  stripBom,
  toPosix,
  walkFiles,
} from '@looprig/shared';

import {listWorktreeFiles} from '../orchestrator/worktree.js';
import {refreshProfile} from '../profile/profile.js';
import {appendEvent} from '../store/ledger.js';
import {
  codeRefs,
  codeSymbols,
  events,
  indexedFiles,
  type CodeLanguage,
  type CodeRefRow,
  type CodeSymbolRow,
  type IndexedFileRow,
  type SymbolKind,
} from '../store/schema.js';
import type {Conn, Store, Tx} from '../store/store.js';
import {
  EXTRACTOR_VERSION,
  canParse,
  loadExtractor,
  type Extraction,
} from './extract.js';
import {languageOf} from './languages.js';

/** Bounds (ENGINEERING.md D10). */
const MAX_INDEXED_FILES = 50_000;
/** A larger file is recorded but not parsed: it is generated or data. */
const MAX_PARSE_BYTES = 1_000_000;
/** Rows per INSERT or per `IN (…)`, well under SQLite's parameter limit. */
const CHUNK = 400;
/** Package manifests read to find workspace packages. */
const MAX_MANIFESTS = 2_000;
const MAX_SEARCH = 200;
const MAX_OUTLINE = 500;
const MAX_AFFECTED = 500;
const MAX_DEPTH = 10;
const DEFAULT_DEPTH = 3;
/** Shorter names match too much by accident to link on. */
const MIN_LINKABLE_NAME_CHARS = 3;

/**
 * Directories skipped when git cannot say what is ignored. With git, its own
 * ignore rules decide.
 */
const BUILD_DIRS: ReadonlySet<string> = new Set([
  'dist',
  'build',
  'out',
  'target',
  'bin',
  'obj',
  'coverage',
  '.gradle',
  '.idea',
  '.vs',
  'zig-cache',
  '.zig-cache',
  'zig-out',
]);

/** The kinds a call or supertype can sensibly be linked to by name. */
const LINKABLE_KINDS: readonly SymbolKind[] = [
  'class',
  'interface',
  'enum',
  'struct',
  'trait',
  'type',
  'function',
];

/** What a refresh needs: the store, the tree, and who is asking. */
export interface CodeMapContext {
  readonly store: Store;
  /** Absolute path of the repository. */
  readonly root: string;
  readonly actor: string;
}

export interface RefreshOptions {
  /** Read and parse every file, ignoring what the cache says. */
  readonly full?: boolean | undefined;
}

export interface RefreshResult {
  /** Files in the map after the refresh. */
  readonly files: number;
  readonly added: number;
  readonly changed: number;
  readonly removed: number;
  /** Files skipped because their size and modification time were the same. */
  readonly unchanged: number;
  /** Languages with files present that cannot be parsed in this installation. */
  readonly unavailable: readonly CodeLanguage[];
  /** Source files beyond the indexing limit, which were left out. */
  readonly overLimit: number;
  /** The `index.refreshed` event, or null when nothing needed writing. */
  readonly eventSeq: number | null;
}

interface Candidate {
  readonly file: string;
  readonly language: CodeLanguage;
  readonly prior: IndexedFileRow | undefined;
}

interface Update {
  readonly file: string;
  readonly language: CodeLanguage;
  readonly sha256: string;
  readonly size: number;
  readonly mtimeMs: number;
  /** Null when the file was not parsed. */
  readonly extraction: Extraction | null;
  /** True when only the size and time are new: the rows are kept. */
  readonly restamp: boolean;
  readonly isNew: boolean;
}

/**
 * Every file of the working tree that is not ignored or built, as posix
 * paths relative to `root`. What the code map and the application profile
 * are both read from.
 */
export function listSourceTree(root: string): string[] {
  const listed =
    listWorktreeFiles(root) ??
    walkFiles(root).filter(
      file => !file.split('/').some(segment => BUILD_DIRS.has(segment))
    );
  // Includes .looprig/: a project's custom gates are code its people write
  // and need to find. Its state directory is already left out by both listers.
  return listed;
}

/** A package manifest, as far as the map reads it. It is someone's file. */
const manifestSchema = z.looseObject({name: z.string().min(1)});

/**
 * The packages this repository itself contains: name → directory, from every
 * `package.json` in the tree. They are what lets `import '@acme/shared'` in
 * one workspace package be linked to the files of another.
 */
function workspacePackages(
  root: string,
  tree: readonly string[]
): Map<string, string> {
  const packages = new Map<string, string>();
  const manifests = tree
    .filter(file => posix.basename(file) === 'package.json')
    .slice(0, MAX_MANIFESTS);
  for (const manifest of manifests) {
    let json: unknown;
    try {
      json = JSON.parse(
        stripBom(fs.readFileSync(path.join(root, manifest), 'utf8'))
      );
    } catch {
      // Unreadable or not JSON: it names no package we can link to.
      continue;
    }
    const parsed = manifestSchema.safeParse(json);
    if (parsed.success && !packages.has(parsed.data.name)) {
      packages.set(parsed.data.name, posix.dirname(manifest));
    }
  }
  return packages;
}

function statFile(absolute: string): fs.Stats | null {
  try {
    // Not followed: git lists a link it tracks, and one that points out of
    // the repository would have a file of someone else's read and its names
    // put in the map.
    const stat = fs.lstatSync(absolute);
    return stat.isFile() ? stat : null;
  } catch {
    // Listed but gone (deleted and not yet staged).
    return null;
  }
}

function chunks<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += CHUNK) {
    out.push(items.slice(at, at + CHUNK));
  }
  return out;
}

/**
 * Brings the code map up to date with the working tree, and with it the
 * application profile, which is read from the same listing of the tree.
 *
 * Reading and parsing happen before the write transaction, because parsing is
 * asynchronous and a transaction is not; the transaction then applies the
 * whole refresh, or none of it.
 */
export async function refreshCodeMap(
  context: CodeMapContext,
  options: RefreshOptions = {}
): Promise<RefreshResult> {
  const tree = listSourceTree(context.root);
  const refreshed = await refreshMap(context, tree, options);
  try {
    refreshProfile(context, tree);
  } catch {
    // The profile is an aid built beside the map. A manifest it cannot make
    // sense of must not cost the caller the map, which is already written;
    // the next refresh tries again.
  }
  return refreshed;
}

async function refreshMap(
  context: CodeMapContext,
  tree: readonly string[],
  options: RefreshOptions
): Promise<RefreshResult> {
  const {store, root} = context;
  const full = options.full === true;
  const existing = new Map(
    store.db
      .select()
      .from(indexedFiles)
      .all()
      .map(row => [row.path, row])
  );
  const listed = tree.filter(file => languageOf(file) !== null);
  const overLimit = Math.max(0, listed.length - MAX_INDEXED_FILES);

  const present = new Set<string>();
  const candidates: Candidate[] = [];
  const unavailable = new Set<CodeLanguage>();
  let unchanged = 0;
  for (const file of listed.slice(0, MAX_INDEXED_FILES)) {
    const language = languageOf(file);
    if (language === null) continue;
    const stat = statFile(path.join(root, file));
    if (stat === null) continue;
    present.add(file);
    const parseable = canParse(language);
    if (!parseable) unavailable.add(language);
    const prior = existing.get(file);
    const settled =
      prior?.size === stat.size &&
      prior.mtimeMs === stat.mtimeMs &&
      prior.extractor === EXTRACTOR_VERSION &&
      prior.language === language &&
      // An unparsed file is settled only while the reason still holds.
      (prior.parsed || stat.size > MAX_PARSE_BYTES || !parseable);
    if (settled && !full) {
      unchanged++;
      continue;
    }
    candidates.push({file, language, prior});
  }
  const removed = [...existing.keys()].filter(file => !present.has(file));

  const updates =
    candidates.length === 0 ? [] : await readAndParse(root, candidates, full);
  if (updates.length === 0 && removed.length === 0) {
    return {
      files: existing.size,
      added: 0,
      changed: 0,
      removed: 0,
      unchanged: unchanged + candidates.length,
      unavailable: [...unavailable].sort(),
      overLimit,
      eventSeq: null,
    };
  }

  const added = updates.filter(update => update.isNew).length;
  const restamped = updates.filter(update => update.restamp).length;
  const changed = updates.length - added - restamped;
  const files = existing.size + added - removed.length;
  const eventSeq = store.write(tx => {
    const event = appendEvent(tx, {
      kind: 'index.refreshed',
      actor: context.actor,
      payload: {files, added, changed, removed: removed.length, restamped},
    });
    for (const group of chunks(removed)) {
      dropRows(tx, group);
      tx.delete(indexedFiles).where(inArray(indexedFiles.path, group)).run();
    }
    for (const update of updates) {
      applyUpdate(tx, update, event.seq, event.createdAt);
    }
    // A new or removed file can change what an untouched file's import means.
    if (added + changed + removed.length > 0) {
      relinkImports(tx, workspacePackages(root, tree));
    }
    return event.seq;
  });
  return {
    files,
    added,
    changed,
    removed: removed.length,
    unchanged: unchanged + restamped,
    unavailable: [...unavailable].sort(),
    overLimit,
    eventSeq,
  };
}

async function readAndParse(
  root: string,
  candidates: readonly Candidate[],
  full: boolean
): Promise<Update[]> {
  const extractor = await loadExtractor(
    new Set(candidates.map(candidate => candidate.language))
  );
  try {
    const updates: Update[] = [];
    for (const {file, language, prior} of candidates) {
      const absolute = path.join(root, file);
      let bytes: Buffer | null;
      let stat: fs.Stats;
      try {
        // Looked at before it is read: a link is not followed, and a file
        // too large to parse is not read at all (its size and time stand
        // in for its content), so no file can cost more than the cap.
        stat = fs.lstatSync(absolute);
        if (!stat.isFile()) continue;
        bytes = stat.size > MAX_PARSE_BYTES ? null : fs.readFileSync(absolute);
      } catch {
        // Vanished or unreadable since it was listed: keep what we had. The
        // next refresh sees it as removed if it is really gone.
        continue;
      }
      const hash = sha256(bytes ?? `unread:${stat.size}:${stat.mtimeMs}`);
      // A full refresh parses again even what it has already parsed.
      const sameContent =
        !full &&
        prior?.sha256 === hash &&
        prior.extractor === EXTRACTOR_VERSION &&
        prior.language === language &&
        prior.parsed;
      if (sameContent) {
        if (prior.size === stat.size && prior.mtimeMs === stat.mtimeMs) {
          continue;
        }
        updates.push({
          file,
          language,
          sha256: hash,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          extraction: null,
          restamp: true,
          isNew: false,
        });
        continue;
      }
      const extraction =
        bytes === null
          ? null
          : extractor.extract(language, bytes.toString('utf8'));
      const stillUnparsed =
        extraction === null &&
        prior !== undefined &&
        !prior.parsed &&
        prior.sha256 === hash &&
        prior.size === stat.size &&
        prior.mtimeMs === stat.mtimeMs &&
        prior.extractor === EXTRACTOR_VERSION;
      // Nothing to say about it that the map does not already say.
      if (stillUnparsed) continue;
      updates.push({
        file,
        language,
        sha256: hash,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        extraction,
        restamp: false,
        isNew: prior === undefined,
      });
    }
    return updates;
  } finally {
    extractor.close();
  }
}

function dropRows(tx: Tx, files: readonly string[]): void {
  tx.delete(codeSymbols)
    .where(inArray(codeSymbols.file, [...files]))
    .run();
  tx.delete(codeRefs)
    .where(inArray(codeRefs.file, [...files]))
    .run();
}

function applyUpdate(
  tx: Tx,
  update: Update,
  eventSeq: number,
  indexedAt: string
): void {
  const {file} = update;
  if (update.restamp) {
    tx.update(indexedFiles)
      .set({size: update.size, mtimeMs: update.mtimeMs})
      .where(eq(indexedFiles.path, file))
      .run();
    return;
  }
  dropRows(tx, [file]);
  const extraction = update.extraction;
  if (extraction !== null) {
    for (const group of chunks(extraction.symbols)) {
      tx.insert(codeSymbols)
        .values(group.map(symbol => ({file, ...symbol})))
        .run();
    }
    for (const group of chunks(extraction.refs)) {
      tx.insert(codeRefs)
        .values(group.map(ref => ({file, ...ref})))
        .run();
    }
  }
  const row = {
    sha256: update.sha256,
    size: update.size,
    mtimeMs: update.mtimeMs,
    language: update.language,
    extractor: EXTRACTOR_VERSION,
    parsed: extraction !== null,
    eventSeq,
    indexedAt,
  };
  tx.insert(indexedFiles)
    .values({path: file, ...row})
    .onConflictDoUpdate({target: indexedFiles.path, set: row})
    .run();
}

// ---------------------------------------------------------------------------
// Resolving imports to files
// ---------------------------------------------------------------------------

const ECMASCRIPT_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
] as const;
/** `./a.js` in TypeScript source names `./a.ts`. */
const ECMASCRIPT_OUTPUT_EXTENSION = /\.(?:js|jsx|mjs|cjs)$/;
const RUST_ROOT_FILES: ReadonlySet<string> = new Set(['mod', 'lib', 'main']);
/** A URL, a protocol-relative URL or a fragment: not a file in this tree. */
const NOT_A_LOCAL_FILE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

const {posix} = path;

/** Joins and normalizes; null if the result would leave the root. */
function inTree(...parts: readonly string[]): string | null {
  const joined = posix.normalize(posix.join(...parts));
  return joined === '.' || joined === '..' || joined.startsWith('../')
    ? null
    : joined;
}

function stem(file: string): string {
  const base = posix.basename(file);
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? base : base.slice(0, dot);
}

/**
 * Resolves the imports of one tree. Built once per refresh from the set of
 * indexed files; never touches the disk.
 */
class ImportResolver {
  private readonly has: ReadonlySet<string>;
  /** JVM source files by class name (`Foo` → every `…/Foo.java|kt`). */
  private readonly jvmByName = new Map<string, string[]>();

  /**
   * @param packages Workspace packages, name → directory; see
   *     {@link workspacePackages}.
   * @param jvmDeclared What Java and Kotlin files declare at their top
   *     level, as `package.Name` → the files declaring it; see
   *     {@link jvmDeclarations}.
   */
  constructor(
    files: ReadonlyMap<string, CodeLanguage>,
    private readonly packages: ReadonlyMap<string, string>,
    private readonly jvmDeclared: ReadonlyMap<string, readonly string[]>
  ) {
    this.has = new Set(files.keys());
    for (const [file, language] of files) {
      if (language !== 'java' && language !== 'kotlin') continue;
      const name = stem(file);
      this.jvmByName.set(name, [...(this.jvmByName.get(name) ?? []), file]);
    }
  }

  /** The indexed file `target` names when written in `file`, or null. */
  resolve(file: string, language: CodeLanguage, target: string): string | null {
    switch (language) {
      case 'typescript':
      case 'tsx':
      case 'javascript':
        return this.ecmascript(file, target);
      case 'java':
      case 'kotlin':
        return this.jvm(target);
      case 'rust':
        return this.rust(file, target);
      case 'zig':
        // `@import("std")` names a package; only a path names a file.
        return target.endsWith('.zig')
          ? this.first([inTree(posix.dirname(file), target)])
          : null;
      case 'html':
        return this.html(file, target);
      case 'csharp':
        // `using` names a namespace, which any number of files may share.
        return null;
    }
  }

  private first(candidates: ReadonlyArray<string | null>): string | null {
    return (
      candidates.find(
        (candidate): candidate is string =>
          candidate !== null && this.has.has(candidate)
      ) ?? null
    );
  }

  private ecmascript(file: string, target: string): string | null {
    if (target.startsWith('.')) {
      return this.ecmascriptModule(inTree(posix.dirname(file), target));
    }
    // A package of this repository; any other is a package manager's to find.
    const parts = target.split('/');
    const name = target.startsWith('@')
      ? parts.slice(0, 2).join('/')
      : (parts[0] ?? '');
    const directory = this.packages.get(name);
    if (directory === undefined) return null;
    const inside = target.slice(name.length + 1);
    // Its source, wherever its manifest points for the built output: the
    // built files are ignored by git and so are not in the map.
    return inside === ''
      ? (this.ecmascriptModule(inTree(directory, 'src', 'index')) ??
          this.ecmascriptModule(inTree(directory, 'index')) ??
          this.ecmascriptModule(inTree(directory, 'lib', 'index')))
      : (this.ecmascriptModule(inTree(directory, 'src', inside)) ??
          this.ecmascriptModule(inTree(directory, inside)));
  }

  /** The file a module path names: itself, with an extension, or its index. */
  private ecmascriptModule(base: string | null): string | null {
    if (base === null) return null;
    const withoutOutput = base.replace(ECMASCRIPT_OUTPUT_EXTENSION, '');
    return this.first([
      base,
      ...ECMASCRIPT_EXTENSIONS.map(extension => withoutOutput + extension),
      ...ECMASCRIPT_EXTENSIONS.map(extension => base + extension),
      ...ECMASCRIPT_EXTENSIONS.map(extension => `${base}/index${extension}`),
    ]);
  }

  private html(file: string, target: string): string | null {
    if (NOT_A_LOCAL_FILE.test(target)) return null;
    const local = target.split(/[?#]/, 1)[0] ?? '';
    if (local === '') return null;
    return this.first([
      local.startsWith('/')
        ? inTree(local.slice(1))
        : inTree(posix.dirname(file), local),
    ]);
  }

  private jvm(target: string): string | null {
    const parts = target
      .split('.')
      .map(part => part.trim())
      .filter(part => part !== '' && part !== '*');
    // By what files declare: Kotlin does not require a file's folder to
    // mirror its package, and a file may declare several classes or functions.
    // `a.b.Foo`, then `a.b.Foo.member` (a static or nested import) one up.
    for (const length of [parts.length, parts.length - 1]) {
      if (length < 1) continue;
      const declaring = this.jvmDeclared.get(parts.slice(0, length).join('.'));
      // An `expect` and its `actual`s, or two source sets: do not pick one.
      if (declaring?.length === 1) return declaring[0] ?? null;
      if (declaring !== undefined) return null;
    }
    // By folder, for a file whose package line could not be read.
    for (const length of [parts.length, parts.length - 1]) {
      const name = parts[length - 1];
      if (length < 1 || name === undefined) continue;
      const suffix = `/${parts.slice(0, length).join('/')}`;
      const matches = (this.jvmByName.get(name) ?? []).filter(candidate =>
        `/${candidate.slice(0, candidate.lastIndexOf('.'))}`.endsWith(suffix)
      );
      // Two source sets with the same class: do not pick one arbitrarily.
      if (matches.length === 1) return matches[0] ?? null;
    }
    return null;
  }

  private rust(file: string, target: string): string | null {
    const directory = posix.dirname(file);
    const own = stem(file);
    // The directory a file's child modules live in.
    const moduleDir = RUST_ROOT_FILES.has(own)
      ? directory
      : posix.join(directory, own);
    const written = (target.split(/::\{|\s/, 1)[0] ?? '').replace(/::\*$/, '');
    const segments = written.split('::').filter(segment => segment !== '');
    const head = segments[0];
    if (head === undefined) return null;
    // `mod name;` declares a child module in one of two places.
    if (segments.length === 1 && !['crate', 'self', 'super'].includes(head)) {
      return this.first([
        inTree(moduleDir, `${head}.rs`),
        inTree(moduleDir, head, 'mod.rs'),
      ]);
    }
    let from: string | null;
    let rest = segments.slice(1);
    if (head === 'crate') {
      from = this.crateRoot(directory);
    } else if (head === 'self') {
      from = moduleDir;
    } else if (head === 'super') {
      from = inTree(moduleDir, '..');
      while (rest[0] === 'super' && from !== null) {
        from = inTree(from, '..');
        rest = rest.slice(1);
      }
    } else {
      // Another crate: not a file in this tree that we can name.
      return null;
    }
    if (from === null) return null;
    // The path may end in an item inside a module: try the longest first.
    for (let length = rest.length; length >= 1; length--) {
      const modulePath = rest.slice(0, length);
      const hit = this.first([
        inTree(from, `${modulePath.join('/')}.rs`),
        inTree(from, ...modulePath, 'mod.rs'),
      ]);
      if (hit !== null) return hit;
    }
    return null;
  }

  /** The nearest directory at or above `directory` holding a crate root file. */
  private crateRoot(directory: string): string | null {
    let current: string | null = directory;
    for (let depth = 0; depth < 32 && current !== null; depth++) {
      if (
        this.has.has(posix.join(current, 'lib.rs')) ||
        this.has.has(posix.join(current, 'main.rs'))
      ) {
        return current;
      }
      current = current === '.' ? null : inTree(current, '..');
    }
    return null;
  }
}

/**
 * What each Java and Kotlin file declares at its top level, keyed by the
 * name an import would use: `package.Name` → the files that declare it.
 */
function jvmDeclarations(
  tx: Tx,
  files: ReadonlyMap<string, CodeLanguage>
): Map<string, string[]> {
  const topLevel = tx
    .select({
      file: codeSymbols.file,
      name: codeSymbols.name,
      kind: codeSymbols.kind,
    })
    .from(codeSymbols)
    .where(sql`${codeSymbols.container} IS NULL`)
    .all()
    .filter(row => {
      const language = files.get(row.file);
      return language === 'java' || language === 'kotlin';
    });
  const packageOf = new Map<string, string>();
  for (const row of topLevel) {
    if (row.kind === 'namespace') packageOf.set(row.file, row.name);
  }
  const declared = new Map<string, string[]>();
  for (const row of topLevel) {
    if (row.kind === 'namespace') continue;
    const inPackage = packageOf.get(row.file);
    const qualified =
      inPackage === undefined ? row.name : `${inPackage}.${row.name}`;
    const known = declared.get(qualified) ?? [];
    if (!known.includes(row.file))
      declared.set(qualified, [...known, row.file]);
  }
  return declared;
}

/** Re-resolves every import against the files now in the map. */
function relinkImports(tx: Tx, packages: ReadonlyMap<string, string>): void {
  const files = new Map(
    tx
      .select({path: indexedFiles.path, language: indexedFiles.language})
      .from(indexedFiles)
      .all()
      .map(row => [row.path, row.language])
  );
  const resolver = new ImportResolver(
    files,
    packages,
    jvmDeclarations(tx, files)
  );
  const imports = tx
    .select({
      id: codeRefs.id,
      file: codeRefs.file,
      target: codeRefs.target,
      targetFile: codeRefs.targetFile,
    })
    .from(codeRefs)
    .where(eq(codeRefs.relation, 'imports'))
    .all();
  for (const row of imports) {
    const language = files.get(row.file);
    if (language === undefined) continue;
    const resolved = resolver.resolve(row.file, language, row.target);
    // An import of the file itself (an HTML page linking to "#top"'s page).
    const targetFile = resolved === row.file ? null : resolved;
    if (targetFile !== row.targetFile) {
      tx.update(codeRefs)
        .set({targetFile})
        .where(eq(codeRefs.id, row.id))
        .run();
    }
  }
}

// ---------------------------------------------------------------------------
// Reading the map
// ---------------------------------------------------------------------------

/**
 * Turns a path from outside into the map's form: posix, relative to the root.
 *
 * @throws LooprigError `E_INVALID_INPUT` if it points outside the repository.
 */
export function mapPath(root: string, raw: string): string {
  const absolute = path.resolve(root, raw);
  if (!isInside(root, absolute)) {
    throw new LooprigError(`"${raw}" is not a file inside this repository.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Pass a path relative to the repository root, such as "src/store/store.ts".',
    });
  }
  return toPosix(path.relative(root, absolute));
}

export interface SymbolSearch {
  /** A name, or part of one. Matching ignores case. */
  readonly query: string;
  readonly kind?: SymbolKind | undefined;
  readonly limit?: number | undefined;
}

/**
 * Finds definitions by name: exact matches first, then names that start with
 * the query, then names that contain it.
 *
 * @throws LooprigError `E_INVALID_INPUT` for an empty query.
 */
export function searchSymbols(
  conn: Conn,
  search: SymbolSearch
): CodeSymbolRow[] {
  const query = search.query.trim();
  if (query === '') {
    throw new LooprigError('A symbol search needs a name to look for.', {
      code: 'E_INVALID_INPUT',
      hint: 'Pass all or part of a class, function or type name.',
    });
  }
  const limit = pageLimit(search.limit, 30, MAX_SEARCH);
  // LIKE treats % and _ as wildcards; the query is a literal.
  const literal = query.replace(/[\\%_]/g, '\\$&');
  const filters = [sql`${codeSymbols.name} LIKE ${`%${literal}%`} ESCAPE '\\'`];
  if (search.kind !== undefined)
    filters.push(eq(codeSymbols.kind, search.kind));
  return conn
    .select()
    .from(codeSymbols)
    .where(and(...filters))
    .orderBy(
      sql`CASE
            WHEN lower(${codeSymbols.name}) = lower(${query}) THEN 0
            WHEN ${codeSymbols.name} LIKE ${`${literal}%`} ESCAPE '\\' THEN 1
            ELSE 2
          END`,
      asc(codeSymbols.name),
      asc(codeSymbols.file),
      asc(codeSymbols.startLine)
    )
    .limit(limit)
    .all();
}

/** What the map holds about one file. */
export interface FileOutline {
  /** Null when the file is not in the map. */
  readonly file: IndexedFileRow | null;
  readonly symbols: readonly CodeSymbolRow[];
  /** Its imports, in source order; `targetFile` is set where resolved. */
  readonly imports: readonly CodeRefRow[];
  /** Indexed files that import this one. */
  readonly importedBy: readonly string[];
}

/** Reads one file's outline. `file` is in the map's form; see {@link mapPath}. */
export function fileOutline(conn: Conn, file: string): FileOutline {
  return {
    file:
      conn
        .select()
        .from(indexedFiles)
        .where(eq(indexedFiles.path, file))
        .get() ?? null,
    symbols: conn
      .select()
      .from(codeSymbols)
      .where(eq(codeSymbols.file, file))
      .orderBy(asc(codeSymbols.startLine))
      .limit(MAX_OUTLINE)
      .all(),
    imports: conn
      .select()
      .from(codeRefs)
      .where(and(eq(codeRefs.file, file), eq(codeRefs.relation, 'imports')))
      .orderBy(asc(codeRefs.line))
      .limit(MAX_OUTLINE)
      .all(),
    importedBy: importersOf(conn, file, MAX_OUTLINE),
  };
}

function importersOf(conn: Conn, file: string, limit: number): string[] {
  return conn
    .selectDistinct({file: codeRefs.file})
    .from(codeRefs)
    .where(eq(codeRefs.targetFile, file))
    .orderBy(asc(codeRefs.file))
    .limit(limit)
    .all()
    .map(row => row.file);
}

/**
 * Finds the definitions with exactly these names, ignoring case. For looking
 * up words taken from prose, where a substring match would be noise.
 */
export function symbolsNamed(
  conn: Conn,
  names: readonly string[],
  limit?: number
): CodeSymbolRow[] {
  const wanted = [...new Set(names.map(name => name.toLowerCase()))].slice(
    0,
    CHUNK
  );
  if (wanted.length === 0) return [];
  return conn
    .select()
    .from(codeSymbols)
    .where(inArray(sql`lower(${codeSymbols.name})`, wanted))
    .orderBy(
      asc(codeSymbols.name),
      asc(codeSymbols.file),
      asc(codeSymbols.startLine)
    )
    .limit(pageLimit(limit, 30, MAX_SEARCH))
    .all();
}

/**
 * Finds where a name is used: called, extended or implemented. Matching is by
 * name alone, so the results are candidates, not proof.
 */
export function findReferences(
  conn: Conn,
  name: string,
  limit?: number
): CodeRefRow[] {
  return conn
    .select()
    .from(codeRefs)
    .where(and(eq(codeRefs.target, name), ne(codeRefs.relation, 'imports')))
    .orderBy(asc(codeRefs.file), asc(codeRefs.line))
    .limit(pageLimit(limit, 50, MAX_SEARCH))
    .all();
}

/** A file that may need attention when another changes. */
export interface AffectedFile {
  readonly file: string;
  /** Import hops from the changed file; 1 for a direct dependent. */
  readonly distance: number;
  /** How it was linked: see the header of this module. */
  readonly via: 'import' | 'name';
  /** The file it imports, or the name it uses. */
  readonly detail: string;
}

export interface AffectedOptions {
  /** How many import hops to follow. Defaults to 3. */
  readonly depth?: number | undefined;
  readonly limit?: number | undefined;
}

/**
 * Lists the files that depend on `file`: those that import it, those that
 * import them, and so on to `depth`; then files that use one of its top-level
 * names without a resolved import (same-package Java, C#, name collisions).
 */
export function affectedBy(
  conn: Conn,
  file: string,
  options: AffectedOptions = {}
): AffectedFile[] {
  const depth = pageLimit(options.depth, DEFAULT_DEPTH, MAX_DEPTH);
  const limit = pageLimit(options.limit, 100, MAX_AFFECTED);
  const out: AffectedFile[] = [];
  const seen = new Set([file]);
  let frontier = [file];
  for (let distance = 1; distance <= depth && frontier.length > 0; distance++) {
    const next: string[] = [];
    for (const target of frontier) {
      for (const importer of importersOf(conn, target, limit)) {
        if (seen.has(importer) || out.length >= limit) continue;
        seen.add(importer);
        next.push(importer);
        out.push({file: importer, distance, via: 'import', detail: target});
      }
    }
    frontier = next;
  }

  const names = conn
    .select({name: codeSymbols.name})
    .from(codeSymbols)
    .where(
      and(
        eq(codeSymbols.file, file),
        inArray(codeSymbols.kind, [...LINKABLE_KINDS])
      )
    )
    .limit(MAX_OUTLINE)
    .all()
    .map(row => row.name)
    .filter(name => name.length >= MIN_LINKABLE_NAME_CHARS);
  for (const group of chunks([...new Set(names)])) {
    if (out.length >= limit) break;
    const users = conn
      .selectDistinct({file: codeRefs.file, target: codeRefs.target})
      .from(codeRefs)
      .where(
        and(inArray(codeRefs.target, group), ne(codeRefs.relation, 'imports'))
      )
      .orderBy(asc(codeRefs.file))
      .limit(limit)
      .all();
    for (const user of users) {
      if (seen.has(user.file) || out.length >= limit) continue;
      seen.add(user.file);
      out.push({
        file: user.file,
        distance: 1,
        via: 'name',
        detail: user.target,
      });
    }
  }
  return out;
}

export interface CodeMapStats {
  readonly files: number;
  readonly symbols: number;
  readonly refs: number;
  readonly byLanguage: ReadonlyArray<{
    readonly language: CodeLanguage;
    readonly files: number;
    /** Of those, how many were recorded without being parsed. */
    readonly unparsed: number;
  }>;
  /** When the map last changed, or null if it never has. */
  readonly refreshedAt: string | null;
}

/** Counts what the map holds. */
export function codeMapStats(conn: Conn): CodeMapStats {
  const byLanguage = conn
    .select({
      language: indexedFiles.language,
      files: count(),
      unparsed: sql<number>`sum(CASE WHEN ${indexedFiles.parsed} THEN 0 ELSE 1 END)`,
    })
    .from(indexedFiles)
    .groupBy(indexedFiles.language)
    .orderBy(asc(indexedFiles.language))
    .all();
  const last = conn
    .select({createdAt: events.createdAt})
    .from(events)
    .where(eq(events.kind, 'index.refreshed'))
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  return {
    files: byLanguage.reduce((total, row) => total + row.files, 0),
    symbols: conn.select({n: count()}).from(codeSymbols).get()?.n ?? 0,
    refs: conn.select({n: count()}).from(codeRefs).get()?.n ?? 0,
    byLanguage,
    refreshedAt: last?.createdAt ?? null,
  };
}
