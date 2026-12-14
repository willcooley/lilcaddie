import * as fs from 'node:fs';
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
  isInside,
  pageLimit,
  sha256,
  stripBom,
  toPosix,
  walkFiles,
} from '@lilcaddie/shared';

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

const MAX_INDEXED_FILES = 50_000;
const MAX_PARSE_BYTES = 1_000_000;
const CHUNK = 400;
const MAX_MANIFESTS = 2_000;
const MAX_SEARCH = 200;
const MAX_OUTLINE = 500;
const MAX_AFFECTED = 500;
const MAX_DEPTH = 10;
const DEFAULT_DEPTH = 3;
const MIN_LINKABLE_NAME_CHARS = 3;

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

const GENERATED_FOR_EDITORS = `${PROJECT_DIR}/schema/`;

export function listSourceTree(root: string): string[] {
  const listed =
    listWorktreeFiles(root) ??
    walkFiles(root).filter(
      file => !file.split('/').some(segment => BUILD_DIRS.has(segment))
    );
  return listed.filter(file => !file.startsWith(GENERATED_FOR_EDITORS));
}

const manifestSchema = z.looseObject({name: z.string().min(1)});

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
        stat = fs.lstatSync(absolute);
        if (!stat.isFile()) continue;
        bytes = stat.size > MAX_PARSE_BYTES ? null : fs.readFileSync(absolute);
      } catch {
        continue;
      }
      const hash = sha256(bytes ?? `unread:${stat.size}:${stat.mtimeMs}`);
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
const RUST_ROOT_FILES: ReadonlySet<string> = new Set(['mod', 'lib', 'main']);
const NOT_A_LOCAL_FILE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

const {posix} = path;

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

class ImportResolver {
  private readonly has: ReadonlySet<string>;
  private readonly jvmByName = new Map<string, string[]>();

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
        return target.endsWith('.zig')
          ? this.first([inTree(posix.dirname(file), target)])
          : null;
      case 'html':
        return this.html(file, target);
      case 'csharp':
        return null;
      case 'python':
        return this.python(file, target);
      case 'go':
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
    const parts = target.split('/');
    const name = target.startsWith('@')
      ? parts.slice(0, 2).join('/')
      : (parts[0] ?? '');
    const directory = this.packages.get(name);
    if (directory === undefined) return null;
    const inside = target.slice(name.length + 1);
    return inside === ''
      ? (this.ecmascriptModule(inTree(directory, 'src', 'index')) ??
          this.ecmascriptModule(inTree(directory, 'index')) ??
          this.ecmascriptModule(inTree(directory, 'lib', 'index')))
      : (this.ecmascriptModule(inTree(directory, 'src', inside)) ??
          this.ecmascriptModule(inTree(directory, inside)));
  }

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

  private python(file: string, target: string): string | null {
    const dots = /^\.*/.exec(target)?.[0].length ?? 0;
    const parts = target
      .slice(dots)
      .split('.')
      .filter(part => part !== '');
    const bases =
      dots === 0
        ? ['', 'src']
        : [
            posix.join(
              posix.dirname(file),
              ...Array.from({length: dots - 1}, () => '..')
            ),
          ];
    return this.first(
      bases.flatMap(base => {
        const module = inTree(base, ...parts);
        return module === null
          ? []
          : [
              `${module}.py`,
              `${module}/__init__.py`,
              `${module}.pyi`,
              `${module}/__init__.pyi`,
            ];
      })
    );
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
    for (const length of [parts.length, parts.length - 1]) {
      if (length < 1) continue;
      const declaring = this.jvmDeclared.get(parts.slice(0, length).join('.'));
      if (declaring?.length === 1) return declaring[0] ?? null;
      if (declaring !== undefined) return null;
    }
    for (const length of [parts.length, parts.length - 1]) {
      const name = parts[length - 1];
      if (length < 1 || name === undefined) continue;
      const suffix = `/${parts.slice(0, length).join('/')}`;
      const matches = (this.jvmByName.get(name) ?? []).filter(candidate =>
        `/${candidate.slice(0, candidate.lastIndexOf('.'))}`.endsWith(suffix)
      );
      if (matches.length === 1) return matches[0] ?? null;
    }
    return null;
  }

  private rust(file: string, target: string): string | null {
    const directory = posix.dirname(file);
    const own = stem(file);
    const moduleDir = RUST_ROOT_FILES.has(own)
      ? directory
      : posix.join(directory, own);
    const written = (target.split(/::\{|\s/, 1)[0] ?? '').replace(/::\*$/, '');
    const segments = written.split('::').filter(segment => segment !== '');
    const head = segments[0];
    if (head === undefined) return null;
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
    const targetFile = resolved === row.file ? null : resolved;
    if (targetFile !== row.targetFile) {
      tx.update(codeRefs)
        .set({targetFile})
        .where(eq(codeRefs.id, row.id))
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
  return filesByLanguage(conn, notLike(indexedFiles.path, `${PROJECT_DIR}/%`));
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
