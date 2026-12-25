import * as fs from 'node:fs';
import {isBuiltin} from 'node:module';
import * as path from 'node:path';

import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  ne,
  notLike,
  sql,
  type SQL,
} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  PROJECT_DIR,
  canonicalJson,
  isInside,
  leadsOutside,
  pageLimit,
  sha256,
  toPosix,
  walkFiles,
} from '@lilcaddie/shared';

import {listWorktreeFiles} from '../orchestrator/worktree.js';
import {
  PNPM_WORKSPACE_FILE,
  readDependencyNames,
  readManifestText,
  workspaceMembers,
  type WorkspaceMember,
} from '../profile/manifests.js';
import {refreshProfile} from '../profile/profile.js';
import {appendEvent, intactEvent} from '../store/ledger.js';
import {
  CODE_LANGUAGES,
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
  pagePlace,
  type Extraction,
  type Extractor,
} from './extract.js';
import {languageOf, unreadExtensionOf} from './languages.js';
import {isStandardModule} from './python_modules.js';

export const MAX_INDEXED_FILES = 50_000;
/** A larger file is not read. */
export const MAX_PARSE_BYTES = 1_000_000;
const CHUNK = 400;
const MAX_MANIFESTS = 2_000;
const MAX_EXPORTS_DEPTH = 10;
const MAX_SEARCH = 200;
const MAX_OUTLINE = 500;
const MAX_AFFECTED = 500;
const MAX_DEPTH = 10;
const DEFAULT_DEPTH = 3;
const MIN_LINKABLE_NAME_CHARS = 3;

/** Named like built output, though people keep source in folders of these names too. */
const PERHAPS_SOURCE_DIRS: ReadonlySet<string> = new Set([
  'build',
  'out',
  'target',
  'bin',
  'obj',
  'coverage',
]);
/** What only a tool writes. */
const TOOL_DIRS: ReadonlySet<string> = new Set([
  'dist',
  '.gradle',
  '.idea',
  '.vs',
  'zig-cache',
  '.zig-cache',
  'zig-out',
]);

const LINKABLE_KINDS: readonly SymbolKind[] = [
  'class',
  'interface',
  'enum',
  'struct',
  'trait',
  'type',
  'function',
];

export interface CodeMapContext {
  readonly store: Store;
  readonly root: string;
  readonly actor: string;
}

export interface RefreshOptions {
  readonly full?: boolean | undefined;
}

export interface RefreshResult {
  readonly files: number;
  readonly added: number;
  readonly changed: number;
  readonly removed: number;
  readonly unchanged: number;
  readonly unavailable: readonly CodeLanguage[];
  readonly overLimit: number;
  /** How many files in the index are over `MAX_PARSE_BYTES`, without those of a language that is `unavailable`. */
  readonly tooLarge: number;
  /** How many files in the index took too long to read or are nested too deeply, without those of a language that is `unavailable`. */
  readonly stopped: number;
  /** How many files this refresh tried to read and could not; absent where there are none. */
  readonly failed?: number;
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
  readonly extraction: Extraction | null;
  readonly restamp: boolean;
  readonly isNew: boolean;
}

/** The files lilcaddie works from, which are no part of the application. */
const OF_LILCADDIE = `${PROJECT_DIR}/`;
const GENERATED_FOR_EDITORS = `${OF_LILCADDIE}schema/`;

type FilesByLanguage = Readonly<Partial<Record<CodeLanguage, number>>>;

interface SourceTree {
  readonly files: readonly string[];
  /** How many source files stand outside git in folders named like built output, and are not in `files`. */
  readonly passedOver: FilesByLanguage;
}

function sourceTree(root: string): SourceTree {
  const inGit = listWorktreeFiles(root);
  const files: string[] = [];
  const passedOver: Partial<Record<CodeLanguage, number>> = {};
  for (const file of inGit ?? walkFiles(root)) {
    if (file.startsWith(GENERATED_FOR_EDITORS)) continue;
    const segments = inGit === null ? file.split('/') : [];
    if (segments.some(segment => TOOL_DIRS.has(segment))) continue;
    if (!segments.some(segment => PERHAPS_SOURCE_DIRS.has(segment))) {
      files.push(file);
      continue;
    }
    const language = languageOf(file);
    if (language === null || file.startsWith(OF_LILCADDIE)) continue;
    passedOver[language] = (passedOver[language] ?? 0) + 1;
  }
  return {files, passedOver};
}

export function listSourceTree(root: string): string[] {
  return [...sourceTree(root).files];
}

const manifestSchema = z.object({
  name: z.string().min(1).optional().catch(undefined),
  main: z.string().min(1).optional().catch(undefined),
  types: z.string().min(1).optional().catch(undefined),
  typings: z.string().min(1).optional().catch(undefined),
  module: z.string().min(1).optional().catch(undefined),
  exports: z.unknown().optional(),
  workspaces: z
    .union([
      z.array(z.string()),
      z.object({packages: z.array(z.string())}).transform(one => one.packages),
    ])
    .optional()
    .catch(undefined),
});
type Manifest = z.infer<typeof manifestSchema>;

function parseManifest(text: string | null): Manifest {
  if (text === null) return {};
  try {
    const parsed = manifestSchema.safeParse(JSON.parse(text) as unknown);
    return parsed.success ? parsed.data : {};
  } catch {
    // A package whose manifest is broken has no known name, so imports of it stay unresolved.
    return {};
  }
}

/** What the manifests of Node say that an import can rest on. */
interface NodePackages {
  /** The manifest of each package, by its folder. */
  readonly manifests: ReadonlyMap<string, Manifest>;
  /** Whether a folder is of the declared workspace; null where none is declared. */
  readonly isMember: WorkspaceMember | null;
  /** Differs once any of these files does. */
  readonly digest: string;
}

function nodePackages(root: string, tree: readonly string[]): NodePackages {
  const manifests = new Map<string, Manifest>();
  const hashes: Record<string, string | null> = {};
  const read = (file: string): string | null => {
    const text = readManifestText(path.join(root, file));
    hashes[file] = text === null ? null : sha256(text);
    return text;
  };
  for (const file of tree
    .filter(one => posix.basename(one) === 'package.json')
    .slice(0, MAX_MANIFESTS)) {
    if (leadsOutside(root, file)) continue;
    manifests.set(posix.dirname(file), parseManifest(read(file)));
  }
  const workspace =
    tree.includes(PNPM_WORKSPACE_FILE) &&
    !leadsOutside(root, PNPM_WORKSPACE_FILE)
      ? read(PNPM_WORKSPACE_FILE)
      : null;
  return {
    manifests,
    isMember: workspaceMembers(
      manifests.get(ROOT_FOLDER)?.workspaces,
      workspace
    ),
    digest: sha256(canonicalJson(hashes)),
  };
}

const filesNotReadSchema = z.object({
  /** How many there are of each kind that can import source, by extension. */
  unread: z.record(z.string(), z.number().int().positive()),
  /** How many source files were past `MAX_INDEXED_FILES`. */
  overLimit: z.number().int().nonnegative(),
  /** How many source files outside git stand in folders named like built output, by language; absent where there are none. */
  passedOver: z
    .partialRecord(z.enum(CODE_LANGUAGES), z.number().int().positive())
    .optional(),
});
export type FilesNotRead = Readonly<z.infer<typeof filesNotReadSchema>>;

const refreshSchema = filesNotReadSchema.extend({
  /** The digest of the manifests that the imports were last followed by. */
  manifests: z.string(),
  /** The folder of each `package.json` found, sorted; absent in a record older than this field. */
  packageFolders: z.array(z.string()).optional(),
});
type RefreshRecord = Readonly<z.infer<typeof refreshSchema>>;

function lastRefresh(conn: Conn): typeof events.$inferSelect | undefined {
  return conn
    .select()
    .from(events)
    .where(eq(events.kind, 'index.refreshed'))
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
}

function lastPayload(conn: Conn): unknown {
  const last = lastRefresh(conn);
  return last === undefined ? undefined : intactEvent(last)?.payload;
}

/** What the last refresh did not read, or null where none has recorded it. */
export function filesNotRead(conn: Conn): FilesNotRead | null {
  const parsed = filesNotReadSchema.safeParse(lastPayload(conn));
  return parsed.success ? parsed.data : null;
}

/**
 * The folder of each `package.json` that the last refresh found, member of the workspace or not, sorted, the root
 * being `.`; null where the last refresh has not recorded them, or there was none.
 */
export function packageFolders(conn: Conn): readonly string[] | null {
  const parsed = refreshSchema.safeParse(lastPayload(conn));
  return parsed.success ? (parsed.data.packageFolders ?? null) : null;
}

/** What the last refresh recorded: null where it is not known, and where there was none, that of a tree with no source and no package. */
function lastRecord(conn: Conn, manifests: string): RefreshRecord | null {
  const last = lastRefresh(conn);
  if (last === undefined) {
    return {unread: {}, overLimit: 0, manifests, packageFolders: []};
  }
  const parsed = refreshSchema.safeParse(intactEvent(last)?.payload);
  return parsed.success ? parsed.data : null;
}

function countUnread(
  root: string,
  tree: readonly string[]
): FilesNotRead['unread'] {
  const unread: Record<string, number> = {};
  for (const file of tree) {
    if (file.startsWith(OF_LILCADDIE)) continue;
    const extension = unreadExtensionOf(file);
    if (extension === null || statFile(path.join(root, file)) === null) {
      continue;
    }
    unread[extension] = (unread[extension] ?? 0) + 1;
  }
  return unread;
}

function statFile(absolute: string): fs.Stats | null {
  try {
    const stat = fs.lstatSync(absolute);
    return stat.isFile() ? stat : null;
  } catch {
    return null;
  }
}

/** The items in groups small enough for one statement's bound values. */
export function chunks<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += CHUNK) {
    out.push(items.slice(at, at + CHUNK));
  }
  return out;
}

/**
 * What stands for the hash of a file that was not parsed, or not as a whole: `unread` is one over `MAX_PARSE_BYTES`,
 * `stopped` one that took too long or is nested too deeply, `scripts` a page whose scripts had no grammar.
 */
function unparsedHash(
  why: 'unread' | 'stopped' | 'scripts',
  stat: Pick<fs.Stats, 'size' | 'mtimeMs'>
): string {
  return sha256(`${why}:${stat.size}:${stat.mtimeMs}`);
}

/** Counts what was left unread in the index as it stands once `updates` are written and what is not `present` is gone. */
function countLeftUnread(
  existing: ReadonlyMap<string, IndexedFileRow>,
  present: ReadonlySet<string>,
  updates: readonly Update[],
  unavailable: ReadonlySet<CodeLanguage>
): Pick<RefreshResult, 'tooLarge' | 'stopped'> {
  const unparsed = new Map<string, IndexedFileRow | Update>();
  for (const [file, row] of existing) {
    if (!row.parsed && present.has(file)) unparsed.set(file, row);
  }
  for (const update of updates) {
    if (update.restamp) continue;
    if (update.extraction === null) unparsed.set(update.file, update);
    else unparsed.delete(update.file);
  }
  let tooLarge = 0;
  let stopped = 0;
  for (const file of unparsed.values()) {
    if (unavailable.has(file.language)) continue;
    if (file.size > MAX_PARSE_BYTES) tooLarge++;
    else if (file.sha256 === unparsedHash('stopped', file)) stopped++;
  }
  return {tooLarge, stopped};
}

export async function refreshCodeMap(
  context: CodeMapContext,
  options: RefreshOptions = {}
): Promise<RefreshResult> {
  const tree = sourceTree(context.root);
  const refreshed = await refreshMap(context, tree, options);
  try {
    refreshProfile(context, tree.files);
  } catch {
    // The profile is an aid built beside the map. A manifest it cannot make
    // sense of must not cost the caller the map, which is already written;
    // the next refresh tries again.
  }
  return refreshed;
}

async function refreshMap(
  context: CodeMapContext,
  {files: tree, passedOver}: SourceTree,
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
  const notRead: FilesNotRead = {
    unread: countUnread(root, tree),
    overLimit: Math.max(0, listed.length - MAX_INDEXED_FILES),
    ...(Object.keys(passedOver).length > 0 ? {passedOver} : {}),
  };
  const {overLimit} = notRead;
  const packages = nodePackages(root, tree);
  const record: RefreshRecord = {
    ...notRead,
    manifests: packages.digest,
    packageFolders: [...packages.manifests.keys()].sort(),
  };

  const present = new Set<string>();
  const candidates: Candidate[] = [];
  const unavailable = new Set<CodeLanguage>();
  let settledFiles = 0;
  const parses = new Map(
    CODE_LANGUAGES.map(language => [language, canParse(language)])
  );
  for (const file of listed.slice(0, MAX_INDEXED_FILES)) {
    const language = languageOf(file);
    if (language === null) continue;
    const stat = statFile(path.join(root, file));
    if (stat === null) continue;
    present.add(file);
    const parseable = parses.get(language) === true;
    if (!parseable) unavailable.add(language);
    const prior = existing.get(file);
    const settled =
      prior?.size === stat.size &&
      prior.mtimeMs === stat.mtimeMs &&
      prior.extractor === EXTRACTOR_VERSION &&
      prior.language === language &&
      (prior.parsed
        ? language !== 'html' ||
          parses.get('javascript') !== true ||
          prior.sha256 !== unparsedHash('scripts', stat)
        : stat.size > MAX_PARSE_BYTES ||
          !parseable ||
          prior.sha256 === unparsedHash('stopped', stat));
    if (settled && !full) {
      settledFiles++;
      continue;
    }
    candidates.push({file, language, prior});
  }
  const removed = [...existing.keys()].filter(file => !present.has(file));

  const {updates, failed} =
    candidates.length === 0
      ? {updates: [], failed: 0}
      : await readAndParse(root, candidates, full);
  const restamped = updates.filter(update => update.restamp).length;
  const unchanged =
    settledFiles + candidates.length - failed - (updates.length - restamped);
  const notOnTheMap = {
    unavailable: [...unavailable].sort(),
    overLimit,
    ...countLeftUnread(existing, present, updates, unavailable),
    ...(failed > 0 ? {failed} : {}),
  };
  const recorded = lastRecord(store.db, packages.digest);
  const isRecorded =
    recorded !== null && canonicalJson(recorded) === canonicalJson(record);
  if (updates.length === 0 && removed.length === 0 && isRecorded) {
    return {
      files: existing.size,
      added: 0,
      changed: 0,
      removed: 0,
      unchanged,
      ...notOnTheMap,
      eventSeq: null,
    };
  }

  const added = updates.filter(update => update.isNew).length;
  const changed = updates.length - added - restamped;
  const files = existing.size + added - removed.length;
  const eventSeq = store.write(tx => {
    const linkedBy = lastRecord(tx, packages.digest)?.manifests;
    const event = appendEvent(tx, {
      kind: 'index.refreshed',
      actor: context.actor,
      payload: {
        files,
        added,
        changed,
        removed: removed.length,
        restamped,
        ...record,
      },
    });
    for (const group of chunks(removed)) {
      dropRows(tx, group);
      tx.delete(indexedFiles).where(inArray(indexedFiles.path, group)).run();
    }
    for (const update of updates) {
      applyUpdate(tx, update, event.seq, event.createdAt);
    }
    const isSourceChanged = added + changed + removed.length > 0;
    if (isSourceChanged || linkedBy !== packages.digest) {
      relinkImports(tx, root, packages);
    }
    return event.seq;
  });
  return {
    files,
    added,
    changed,
    removed: removed.length,
    unchanged,
    ...notOnTheMap,
    eventSeq,
  };
}

function extractFrom(
  extractor: Extractor,
  file: string,
  language: CodeLanguage,
  source: string
): Extraction | null {
  try {
    return extractor.extract(language, source);
  } catch (error) {
    throw new LilCaddieError(`The parser failed on ${file}.`, {
      code: 'E_STORE',
      hint: 'Keep that file out of what git lists, in .gitignore for one, and start lilcaddie again: the parser is of no use to this process any more.',
      cause: error,
    });
  }
}

async function readAndParse(
  root: string,
  candidates: readonly Candidate[],
  full: boolean
): Promise<{readonly updates: Update[]; readonly failed: number}> {
  const extractor = await loadExtractor(
    new Set(candidates.map(candidate => candidate.language))
  );
  try {
    const updates: Update[] = [];
    let failed = 0;
    for (const {file, language, prior} of candidates) {
      const absolute = path.join(root, file);
      let bytes: Buffer | null;
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(absolute);
        if (!stat.isFile()) {
          failed++;
          continue;
        }
        bytes = stat.size > MAX_PARSE_BYTES ? null : fs.readFileSync(absolute);
      } catch {
        failed++;
        continue;
      }
      const contentHash =
        bytes === null ? unparsedHash('unread', stat) : sha256(bytes);
      const sameContent =
        !full &&
        prior?.sha256 === contentHash &&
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
          sha256: contentHash,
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
          : extractFrom(extractor, file, language, bytes.toString('utf8'));
      const wasStopped =
        bytes !== null &&
        extraction === null &&
        !extractor.unavailable.includes(language);
      const hash = wasStopped
        ? unparsedHash('stopped', stat)
        : extraction?.isWithoutScripts === true
          ? unparsedHash('scripts', stat)
          : contentHash;
      const stillUnparsed =
        extraction === null &&
        prior !== undefined &&
        !prior.parsed &&
        prior.sha256 === hash &&
        prior.size === stat.size &&
        prior.mtimeMs === stat.mtimeMs &&
        prior.extractor === EXTRACTOR_VERSION;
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
    return {updates, failed};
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
        .values(
          group.map(({relation, target, fromSymbol, writtenIn, line}) => ({
            file,
            relation,
            target,
            fromSymbol: fromSymbol ?? writtenIn,
            line,
          }))
        )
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
const ECMASCRIPT_OUTPUT_EXTENSION = /\.(?:js|jsx|mjs|cjs)$/;
/** What TypeScript looks for, in its order, where an import ends as its output does. */
const TYPESCRIPT_SOURCES: ReadonlyMap<string, readonly string[]> = new Map([
  ['.js', ['.ts', '.tsx', '.js', '.jsx']],
  ['.jsx', ['.tsx', '.ts', '.jsx', '.js']],
  ['.mjs', ['.mts', '.mjs']],
  ['.cjs', ['.cts', '.cjs']],
]);
const PLAIN_OUTPUT = '.js';
const DECLARATION_EXTENSIONS = ['.d.ts', '.d.mts', '.d.cts'] as const;
const DECLARATION_OF_OUTPUT: ReadonlyMap<string, string> = new Map([
  ['.mjs', '.d.mts'],
  ['.cjs', '.d.cts'],
]);
const DECLARATION_FILE = /\.d\.([cm]?)ts$/;
const OUTPUT_OF_DECLARATION = '.$1js';
/** The endings that nothing adds to an import written without one. */
const NEVER_ADDED_EXTENSION = /\.[cm][jt]s$/;
/** The fields beside `main` that can name what a package's name leads to. */
const OTHER_ENTRY_FIELDS = ['types', 'typings', 'module'] as const;
const NAMES_A_FOLDER = /(?:^|\/)\.{0,2}$/;
const INDEX = 'index';
/** Where the index of a package can be that has none at its top. */
const PACKAGE_INDEX_FOLDERS = ['src', 'lib'] as const;
/** Built output, in a path from its package, which `src` beside it is taken to be the source of. */
export const BUILT_OUTPUT = /^(?:\.\/)?(?:dist|build|out)(?:\/|$)/;
const SOURCE_DIR = 'src';
const PUBLIC_DIR = 'public';
const exportsSchema = z.record(z.string(), z.unknown());
/** The key of `exports` for a package's name alone. */
const OWN_NAME = '.';
const PAGE_BASE = pagePlace('base', 'href');
const PAGE_SCRIPT = pagePlace('script', 'src');
/** What Java and Kotlin import all of a package with. */
const JVM_ALL = '*';
const RUST_ROOT_FILES: ReadonlySet<string> = new Set(['mod', 'lib', 'main']);
const NOT_A_LOCAL_FILE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

const {posix} = path;

const ROOT_FOLDER = '.';

/** The path of a file or folder here, the root being `.`; null where it is outside. */
function pathInTree(...parts: readonly string[]): string | null {
  const joined = posix.normalize(posix.join(...parts)).replace(/\/$/, '');
  return joined === '..' || joined.startsWith('../') ? null : joined;
}

function inTree(...parts: readonly string[]): string | null {
  const joined = pathInTree(...parts);
  return joined === '.' ? null : joined;
}

/** A folder and each one above it, up to the root. */
function foldersUpFrom(folder: string): string[] {
  const folders = [folder];
  for (let at = folder; at !== ROOT_FOLDER;) {
    at = posix.dirname(at);
    folders.push(at);
  }
  return folders;
}

/** The name of the package that an import in TypeScript or JavaScript begins with. */
export function packageNamed(target: string): string {
  return target
    .split('/')
    .slice(0, target.startsWith('@') ? 2 : 1)
    .join('/');
}

/** The path in an import, without what a bundler or a browser reads after `?` or `#`. */
export function withoutQuery(target: string): string {
  return target.replace(/(?<=.)[?#].*$/s, '');
}

/**
 * Whether an import that a page holds is a link, a picture or its base, and
 * no script, by the `fromSymbol` of its row.
 */
export function isLinkOfPage(fromSymbol: string | null): boolean {
  return fromSymbol?.startsWith('<') === true && fromSymbol !== PAGE_SCRIPT;
}

/** The paths under one key of a package's `exports`, in order, whatever their conditions. */
function pathsNamed(value: unknown, depth = 0): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null) return [];
  if (depth >= MAX_EXPORTS_DEPTH) return [];
  const inside: unknown[] = Object.values(value);
  return inside.flatMap(one => pathsNamed(one, depth + 1));
}

/** The one path among these, or null where there is none or they differ. */
function onlyOne(found: Iterable<string | null>): string | null {
  let one: string | null = null;
  for (const file of found) {
    if (file === null || file === one) continue;
    if (one !== null) return null;
    one = file;
  }
  return one;
}

/** The answer kept for a key, worked out where there is none yet. */
function kept<K, V>(answers: Map<K, V>, key: K, answer: () => V): V {
  const known = answers.get(key);
  // Null is an answer.
  if (known !== undefined || answers.has(key)) return known as V;
  const found = answer();
  answers.set(key, found);
  return found;
}

/** Adds an item to the list of a key. */
function addTo<K, V>(lists: Map<K, V[]>, key: K, item: V): void {
  const list = lists.get(key);
  if (list === undefined) lists.set(key, [item]);
  else list.push(item);
}

/** What `exports` of a package says, checked. */
interface PackageExports {
  /** The value of each key, or null where it is one value for the package's name alone. */
  readonly byKey: Readonly<Record<string, unknown>> | null;
  readonly whole: unknown;
}

function checkedExports(whole: unknown): PackageExports {
  const byKey = exportsSchema.safeParse(whole);
  const hasKeys =
    byKey.success && Object.keys(byKey.data).some(one => one.startsWith('.'));
  return {byKey: hasKeys ? byKey.data : null, whole};
}

/** The files that a path can mean: those that a rule puts first, in order, and all that would fit. */
interface Candidates {
  readonly first: readonly string[];
  readonly all: readonly string[];
}

function outputExtension(base: string): string {
  return ECMASCRIPT_OUTPUT_EXTENSION.exec(base)?.[0] ?? '';
}

function sourceFiles(base: string, byTypescript: boolean): Candidates {
  const output = outputExtension(base);
  const withoutOutput = base.slice(0, base.length - output.length);
  const sources = TYPESCRIPT_SOURCES.get(output || PLAIN_OUTPUT) ?? [];
  return {
    first: byTypescript
      ? [
          ...(output === '' ? [base] : []),
          ...sources.map(extension => withoutOutput + extension),
        ]
      : [base, base + PLAIN_OUTPUT],
    all: [
      base,
      ...ECMASCRIPT_EXTENSIONS.map(extension => withoutOutput + extension),
      ...ECMASCRIPT_EXTENSIONS.map(extension => base + extension),
    ],
  };
}

function declarationFiles(base: string): Candidates {
  const output = outputExtension(base);
  const withoutOutput = base.slice(0, base.length - output.length);
  const own = DECLARATION_OF_OUTPUT.get(output) ?? DECLARATION_EXTENSIONS[0];
  return {
    first: [withoutOutput + own],
    all: DECLARATION_EXTENSIONS.flatMap(extension => [
      withoutOutput + extension,
      base + extension,
    ]),
  };
}

function stem(file: string): string {
  const base = posix.basename(file);
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? base : base.slice(0, dot);
}

class ImportResolver {
  private readonly has: ReadonlySet<string>;
  /** The folders of the packages of each name. */
  private readonly packages = new Map<string, string[]>();
  private readonly dependencies = new Map<string, ReadonlySet<string>>();
  private readonly fromRegistry = new Map<string, boolean>();
  /** The folders of the packages of a name that are of the declared workspace. */
  private readonly members = new Map<string, readonly string[]>();
  private readonly exports = new Map<string, PackageExports | null>();
  private readonly crateRoots = new Map<string, string | null>();
  /** The answers for targets of a language in which the rest of an import does not matter, by all that does. */
  private readonly answers = new Map<string, string | null>();
  /** The files of Java and Kotlin of which no package is known, by their names. */
  private readonly jvmByName = new Map<string, string[]>();

  constructor(
    files: ReadonlyMap<string, CodeLanguage>,
    private readonly root: string,
    private readonly node: NodePackages,
    private readonly jvm: JvmDeclarations
  ) {
    this.has = new Set(files.keys());
    for (const [folder, {name}] of node.manifests) {
      if (name === undefined) continue;
      addTo(this.packages, name, folder);
    }
    for (const [file, language] of files) {
      if (language !== 'java' && language !== 'kotlin') continue;
      if (jvm.packageOf.has(file)) continue;
      addTo(this.jvmByName, stem(file), file);
    }
  }

  /** The one file an import leads to; `base` is that of the page it is in. */
  resolve(
    file: string,
    language: CodeLanguage,
    target: string,
    base?: string
  ): string | null {
    switch (language) {
      case 'typescript':
      case 'tsx':
        return this.ecmascript(file, target, true);
      case 'javascript':
        return this.ecmascript(file, target, false);
      case 'java':
      case 'kotlin':
        return this.answer([language, target], () =>
          this.ofJvm(language, target)
        );
      case 'rust':
        return this.rust(file, target);
      case 'zig':
        return target.endsWith('.zig')
          ? this.first([inTree(posix.dirname(file), target)])
          : null;
      case 'html':
        return this.html(file, target, base);
      case 'csharp':
        return null;
      case 'python':
        return this.answer([language, posix.dirname(file), target], () =>
          this.python(file, target)
        );
      case 'go':
        return null;
    }
  }

  private answer(
    key: readonly string[],
    work: () => string | null
  ): string | null {
    return kept(this.answers, key.join('\0'), work);
  }

  private first(candidates: ReadonlyArray<string | null>): string | null {
    return (
      candidates.find(
        (candidate): candidate is string =>
          candidate !== null && this.has.has(candidate)
      ) ?? null
    );
  }

  private only(candidates: ReadonlyArray<string | null>): string | null {
    return onlyOne(
      candidates.map(one => (one !== null && this.has.has(one) ? one : null))
    );
  }

  private settled({first, all}: Candidates): string | null {
    return this.first(first) ?? this.only(all);
  }

  private ecmascript(
    file: string,
    target: string,
    byTypescript: boolean
  ): string | null {
    const written = withoutQuery(target);
    if (target.startsWith('.')) {
      const from = posix.dirname(file);
      if (written !== target) {
        // The name of a file can hold a `#`.
        const exact = this.first([inTree(from, target)]);
        if (exact !== null) return exact;
      }
      const named = pathInTree(from, written);
      if (named === null) return null;
      const found = NAMES_A_FOLDER.test(written)
        ? this.ecmascriptFolder(named, byTypescript)
        : this.ecmascriptModule(named, byTypescript);
      if (found.length > 0) return onlyOne(found);
      const holder = this.packageFolder(posix.dirname(named));
      return this.sourceOfBuilt(holder, posix.relative(holder, named));
    }
    const name = packageNamed(written);
    const directory = isBuiltin(written) ? null : this.packageHere(file, name);
    if (directory === null) return null;
    const inside = written.slice(name.length + 1);
    const exported = kept(this.exports, directory, () => {
      const written = this.node.manifests.get(directory)?.exports ?? null;
      return written === null ? null : checkedExports(written);
    });
    if (exported !== null) {
      const key = inside === '' ? OWN_NAME : `./${inside}`;
      return this.exported(directory, exported, key);
    }
    if (inside === '') return this.packageEntry(directory, byTypescript);
    return onlyOne([
      ...[
        inTree(directory, SOURCE_DIR, inside),
        inTree(directory, inside),
      ].flatMap(base =>
        base === null ? [] : this.ecmascriptModule(base, byTypescript)
      ),
      this.sourceOfBuilt(directory, inside),
    ]);
  }

  /** The folder of the one package here that a name means to a file, or null where it is from outside or could be several. */
  private packageHere(file: string, name: string): string | null {
    const folders = this.packages.get(name) ?? [];
    const {isMember} = this.node;
    const members = kept(this.members, name, () =>
      isMember === null
        ? []
        : folders.filter(folder => folder === ROOT_FOLDER || isMember(folder))
    );
    if (members.length > 0) return onlyOne(members);
    return this.isFromRegistry(file, name) ? null : onlyOne(folders);
  }

  /** Whether a manifest that holds for a file lists a name as a dependency, and not as one from a folder. */
  private isFromRegistry(file: string, name: string): boolean {
    const from = posix.dirname(file);
    return kept(this.fromRegistry, `${from}\0${name}`, () =>
      foldersUpFrom(from).some(folder => this.dependenciesOf(folder).has(name))
    );
  }

  private dependenciesOf(folder: string): ReadonlySet<string> {
    const known = this.dependencies.get(folder);
    if (known !== undefined) return known;
    const names = new Set(
      this.node.manifests.has(folder)
        ? readDependencyNames(path.join(this.root, folder, 'package.json'))
        : []
    );
    this.dependencies.set(folder, names);
    return names;
  }

  /** What the name alone of a package without `exports` leads to. */
  private packageEntry(
    directory: string,
    byTypescript: boolean
  ): string | null {
    if (this.mainOf(directory) !== undefined) {
      return onlyOne(this.ecmascriptFolder(directory, byTypescript));
    }
    const index = (folder: string): string | null =>
      this.ecmascriptSource(posix.join(directory, folder, INDEX), byTypescript);
    return onlyOne(
      this.withOtherEntries(
        directory,
        index(ROOT_FOLDER) ?? onlyOne(PACKAGE_INDEX_FOLDERS.map(index))
      )
    );
  }

  /** The index of a folder, and each other file that its manifest names beside it. */
  private withOtherEntries(
    folder: string,
    index: string | null
  ): readonly string[] {
    if (index === null) return [];
    const manifest = this.node.manifests.get(folder);
    const others = OTHER_ENTRY_FIELDS.map(field => {
      const written = manifest?.[field];
      return written === undefined
        ? null
        : this.namedByManifest(
            folder,
            written.replace(DECLARATION_FILE, OUTPUT_OF_DECLARATION)
          );
    });
    return [index, ...others.filter(file => file !== null)];
  }

  /** The files a path can mean: one, or a file that nothing adds the ending of and the index of the folder beside it. */
  private ecmascriptModule(
    base: string,
    byTypescript: boolean
  ): readonly string[] {
    const file = this.ecmascriptFile(base, byTypescript);
    if (file === null) return this.ecmascriptFolder(base, byTypescript);
    if (file === base) return [file];
    const isNeverAdded = NEVER_ADDED_EXTENSION.test(file);
    const isOnlyOfTypescript =
      !byTypescript && !ECMASCRIPT_OUTPUT_EXTENSION.test(file);
    if (!isNeverAdded && !isOnlyOfTypescript) return [file];
    const inFolder = this.ecmascriptFolder(base, byTypescript).filter(
      one => isNeverAdded || ECMASCRIPT_OUTPUT_EXTENSION.test(one)
    );
    return [file, ...inFolder];
  }

  private ecmascriptFile(base: string, byTypescript: boolean): string | null {
    return (
      this.ecmascriptSource(base, byTypescript) ??
      this.settled(declarationFiles(base))
    );
  }

  private ecmascriptSource(base: string, byTypescript: boolean): string | null {
    return this.settled(sourceFiles(base, byTypescript));
  }

  /** The `main` of a folder's manifest, unless it names the folder itself. */
  private mainOf(folder: string): string | undefined {
    const main = this.node.manifests.get(folder)?.main;
    return main === undefined || pathInTree(folder, main) === folder
      ? undefined
      : main;
  }

  /** The files that a folder can mean. */
  private ecmascriptFolder(
    folder: string,
    byTypescript: boolean
  ): readonly string[] {
    const main = this.mainOf(folder);
    if (main === undefined) {
      return this.withOtherEntries(
        folder,
        this.ecmascriptFile(posix.join(folder, INDEX), byTypescript)
      );
    }
    const named = this.namedByManifest(folder, main);
    // Where `main` is not here, an index beside it is not what is meant.
    return named === null ? [] : [named];
  }

  /** The file that a field of a folder's manifest names, or null where that is not here or the folder itself. */
  private namedByManifest(folder: string, written: string): string | null {
    const named = pathInTree(folder, written);
    return named === null || named === folder
      ? null
      : (this.sourceOfBuilt(folder, written) ??
          this.ecmascriptFile(named, false) ??
          this.ecmascriptFile(posix.join(named, INDEX), false));
  }

  private exported(
    directory: string,
    {byKey, whole}: PackageExports,
    key: string
  ): string | null {
    const own = key === OWN_NAME ? whole : undefined;
    const written = pathsNamed(byKey === null ? own : byKey[key]).filter(
      one => one.startsWith('./') && !DECLARATION_FILE.test(one)
    );
    return onlyOne(
      written.map(
        one =>
          this.sourceOfBuilt(directory, one) ??
          this.first([inTree(directory, one)])
      )
    );
  }

  private sourceOfBuilt(directory: string, written: string): string | null {
    if (!BUILT_OUTPUT.test(written)) return null;
    const source = inTree(
      directory,
      SOURCE_DIR,
      written.replace(BUILT_OUTPUT, '')
    );
    if (source === null) return null;
    const isFolder = source === inTree(directory, SOURCE_DIR);
    return (
      (isFolder ? null : this.ecmascriptSource(source, true)) ??
      this.ecmascriptSource(posix.join(source, INDEX), true)
    );
  }

  private python(file: string, target: string): string | null {
    const dots = /^\.*/.exec(target)?.[0].length ?? 0;
    const parts = target
      .slice(dots)
      .split('.')
      .filter(part => part !== '');
    const beside = posix.dirname(file);
    if (dots > 0) {
      const up = Array.from({length: dots - 1}, () => '..');
      return this.pythonModule(posix.join(beside, ...up), parts);
    }
    // Which file Python takes for these depends on its build and on how the program is started.
    if (isStandardModule(target)) return null;
    const bases = foldersUpFrom(beside).flatMap(folder => [
      folder,
      posix.join(folder, SOURCE_DIR),
    ]);
    const fits = bases.flatMap(base => {
      const module = this.pythonModule(base, parts);
      return module === null ? [] : [{base, module}];
    });
    // Python looks for a bare name inside a package only where a file there is run as a script.
    const isInPackage = fits.every(
      ({base}) => base !== ROOT_FOLDER && this.isPythonPackage(base)
    );
    return isInPackage ? null : onlyOne(fits.map(({module}) => module));
  }

  /** The file of a module of Python that is looked for in one folder. */
  private pythonModule(
    folder: string,
    parts: readonly string[]
  ): string | null {
    const module = inTree(folder, ...parts);
    return module === null
      ? null
      : this.first([
          `${module}/__init__.py`,
          `${module}.py`,
          `${module}/__init__.pyi`,
          `${module}.pyi`,
        ]);
  }

  private isPythonPackage(folder: string): boolean {
    const files = ['__init__.py', '__init__.pyi'];
    return this.first(files.map(name => inTree(folder, name))) !== null;
  }

  private html(
    file: string,
    target: string,
    base: string | undefined
  ): string | null {
    if (NOT_A_LOCAL_FILE.test(target)) return null;
    if (base !== undefined && NOT_A_LOCAL_FILE.test(base)) return null;
    const written = withoutQuery(target);
    const from = withoutQuery(base ?? '');
    const local = written.startsWith('/')
      ? written
      : from.slice(0, from.lastIndexOf('/') + 1) + written;
    const folder = posix.dirname(file);
    if (!local.startsWith('/')) return this.first([inTree(folder, local)]);
    // No `..` leads above the top of a site.
    const fromTop = posix.normalize(local);
    const holder = this.packageFolder(folder);
    const served = posix.join(holder, PUBLIC_DIR);
    const found = onlyOne(
      [folder, holder, served].map(top => this.first([inTree(top, fromTop)]))
    );
    const isServed = `${folder}/`.startsWith(`${served}/`);
    // What is served from there cannot ask for a file outside it.
    return isServed && found !== null && !found.startsWith(`${served}/`)
      ? null
      : found;
  }

  /** The folder of the nearest package at or above a folder, or else the root. */
  private packageFolder(folder: string): string {
    let at = folder;
    while (at !== ROOT_FOLDER && !this.node.manifests.has(at))
      at = posix.dirname(at);
    return at;
  }

  private ofJvm(language: 'java' | 'kotlin', target: string): string | null {
    const written = target
      .split('.')
      .map(part => part.trim())
      .filter(part => part !== '');
    const isAll = written.at(-1) === JVM_ALL;
    const parts = isAll ? written.slice(0, -1) : written;
    const {packages, declared} = this.jvm;
    // Java's `*` is not in the index, so what its import names can be a package too.
    const couldBeAll = isAll || language === 'java';
    // The last part can be what a class holds. What a package holds is never the package.
    const names = [
      {parts, isHolder: couldBeAll},
      ...(isAll ? [] : [{parts: parts.slice(0, -1), isHolder: true}]),
    ].filter(one => one.parts.length > 0);
    for (const {parts: name, isHolder} of names) {
      const qualified = name.join('.');
      if (isHolder && packages.has(qualified)) return null;
      const declaring = declared.get(qualified);
      if (declaring !== undefined) return onlyOne(declaring);
    }
    if (isAll) return null;
    for (const {parts: name} of names) {
      // One word that holds another is most often the name of a library.
      if (name.length === 1 && parts.length > 1) continue;
      const suffix = `/${name.join('/')}`;
      const matches = (this.jvmByName.get(name.at(-1) ?? '') ?? []).filter(
        candidate =>
          `/${candidate.slice(0, candidate.lastIndexOf('.'))}`.endsWith(suffix)
      );
      if (matches.length > 0) return onlyOne(matches);
    }
    return null;
  }

  private rust(file: string, target: string): string | null {
    const directory = posix.dirname(file);
    const own = stem(file);
    const moduleDir = RUST_ROOT_FILES.has(own)
      ? directory
      : posix.join(directory, own);
    return this.answer(['rust', directory, moduleDir, target], () =>
      this.rustModule(directory, moduleDir, target)
    );
  }

  private rustModule(
    directory: string,
    moduleDir: string,
    target: string
  ): string | null {
    const written = (target.split(/::\{|\s/, 1)[0] ?? '').replace(/::\*$/, '');
    const segments = written.split('::').filter(segment => segment !== '');
    const head = segments[0];
    if (head === undefined) return null;
    if (segments.length === 1 && !['crate', 'self', 'super'].includes(head)) {
      return this.only([
        inTree(moduleDir, `${head}.rs`),
        inTree(moduleDir, head, 'mod.rs'),
      ]);
    }
    let from: string | null;
    let rest = segments.slice(1);
    if (head === 'crate') {
      from = kept(this.crateRoots, directory, () => this.crateRoot(directory));
    } else if (head === 'self') {
      from = moduleDir;
    } else if (head === 'super') {
      from = inTree(moduleDir, '..');
      while (rest[0] === 'super' && from !== null) {
        from = inTree(from, '..');
        rest = rest.slice(1);
      }
    } else {
      return null;
    }
    if (from === null) return null;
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

interface JvmDeclarations {
  /** The package that each file declares. */
  readonly packageOf: ReadonlyMap<string, string>;
  readonly packages: ReadonlySet<string>;
  /** The files that declare each name, by its package and itself. */
  readonly declared: ReadonlyMap<string, ReadonlySet<string>>;
}

function jvmDeclarations(
  tx: Tx,
  files: ReadonlyMap<string, CodeLanguage>
): JvmDeclarations {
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
  const declared = new Map<string, Set<string>>();
  for (const row of topLevel) {
    if (row.kind === 'namespace') continue;
    const inPackage = packageOf.get(row.file);
    const qualified =
      inPackage === undefined ? row.name : `${inPackage}.${row.name}`;
    kept(declared, qualified, () => new Set<string>()).add(row.file);
  }
  return {packageOf, packages: new Set(packageOf.values()), declared};
}

function relinkImports(tx: Tx, root: string, packages: NodePackages): void {
  const files = new Map(
    tx
      .select({path: indexedFiles.path, language: indexedFiles.language})
      .from(indexedFiles)
      .all()
      .map(row => [row.path, row.language])
  );
  const resolver = new ImportResolver(
    files,
    root,
    packages,
    jvmDeclarations(tx, files)
  );
  const imports = tx
    .select({
      id: codeRefs.id,
      file: codeRefs.file,
      fromSymbol: codeRefs.fromSymbol,
      target: codeRefs.target,
      targetFile: codeRefs.targetFile,
    })
    .from(codeRefs)
    .where(eq(codeRefs.relation, 'imports'))
    .orderBy(asc(codeRefs.id))
    .all();
  const bases = new Map<string, string>();
  for (const {file, fromSymbol, target} of imports) {
    // A page has one base: the first.
    if (fromSymbol === PAGE_BASE && !bases.has(file)) bases.set(file, target);
  }
  const changed = new Map<string | null, number[]>();
  for (const row of imports) {
    const language = files.get(row.file);
    if (language === undefined) continue;
    const resolved =
      row.fromSymbol === PAGE_BASE
        ? null
        : resolver.resolve(row.file, language, row.target, bases.get(row.file));
    const targetFile = resolved === row.file ? null : resolved;
    if (targetFile !== row.targetFile) addTo(changed, targetFile, row.id);
  }
  for (const [targetFile, ids] of changed) {
    for (const group of chunks(ids)) {
      tx.update(codeRefs)
        .set({targetFile})
        .where(inArray(codeRefs.id, group))
        .run();
    }
  }
}

export function mapPath(root: string, raw: string): string {
  const absolute = path.resolve(root, raw);
  if (!isInside(root, absolute)) {
    throw new LilCaddieError(`"${raw}" is not a file inside this repository.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Pass a path relative to the repository root, such as "src/store/store.ts".',
    });
  }
  return toPosix(path.relative(root, absolute));
}

export interface SymbolSearch {
  readonly query: string;
  readonly kind?: SymbolKind | undefined;
  readonly limit?: number | undefined;
}

export function searchSymbols(
  conn: Conn,
  search: SymbolSearch
): CodeSymbolRow[] {
  const query = search.query.trim();
  if (query === '') {
    throw new LilCaddieError('A symbol search needs a name to look for.', {
      code: 'E_INVALID_INPUT',
      hint: 'Pass all or part of a class, function or type name.',
    });
  }
  const limit = pageLimit(search.limit, 30, MAX_SEARCH);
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

export interface FileOutline {
  readonly file: IndexedFileRow | null;
  readonly symbols: readonly CodeSymbolRow[];
  readonly imports: readonly CodeRefRow[];
  readonly importedBy: readonly string[];
}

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

export interface AffectedFile {
  readonly file: string;
  readonly distance: number;
  readonly via: 'import' | 'name';
  readonly detail: string;
}

export interface AffectedOptions {
  readonly depth?: number | undefined;
  readonly limit?: number | undefined;
}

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
    readonly unparsed: number;
  }>;
  readonly refreshedAt: string | null;
}

function filesByLanguage(conn: Conn, where?: SQL): CodeMapStats['byLanguage'] {
  return conn
    .select({
      language: indexedFiles.language,
      files: count(),
      unparsed: sql<number>`sum(CASE WHEN ${indexedFiles.parsed} THEN 0 ELSE 1 END)`,
    })
    .from(indexedFiles)
    .where(where)
    .groupBy(indexedFiles.language)
    .orderBy(asc(indexedFiles.language))
    .all();
}

export function applicationLanguages(conn: Conn): CodeMapStats['byLanguage'] {
  return filesByLanguage(conn, notLike(indexedFiles.path, `${OF_LILCADDIE}%`));
}

export function codeMapStats(conn: Conn): CodeMapStats {
  const byLanguage = filesByLanguage(conn);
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
