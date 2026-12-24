import {posix} from 'node:path';

import {and, eq, inArray, isNotNull, isNull, notLike} from 'drizzle-orm';

import {PROJECT_DIR, assertNever, invariant} from '@lilcaddie/shared';

import {
  MAX_PARSE_BYTES,
  filesNotRead,
  isLinkOfPage,
} from '../codemap/codemap.js';
import {canParse} from '../codemap/extract.js';
import {compareText} from '../profile/profile.js';
import {
  codeRefs,
  codeSymbols,
  events,
  indexedFiles,
  type CodeLanguage,
} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {formatPart, readPart, type PartKind, type PartRef} from './parts.js';
import {
  AREAS,
  ROOT_DIR,
  add,
  areasNeeded,
  everyArea,
  heldByArea,
  languagesInDoubt,
  namesOf,
  notReadIn,
  push,
  reachOfImports,
  unfollowedIn,
  type Areas,
  type CodeFile,
  type FileLinks,
  type ImportScope,
  type NotRead,
  type SourceNotRead,
  type Sources,
  type Unfound,
  type UnfollowedImports,
  type UnresolvedImport,
} from './reach.js';

export interface SourceFile extends CodeFile {
  readonly size: number;
  readonly sha256: string;
}

export interface GraphInput extends ImportScope {
  readonly files: readonly SourceFile[];
  readonly imports: ReadonlyArray<{
    readonly from: string;
    readonly to: string;
    /** True for `mod x;` in Rust, which makes a file part of the crate and does not use it. */
    readonly declares?: boolean | undefined;
  }>;
  readonly unresolved: readonly UnresolvedImport[];
  /** The package that each file in Java or Kotlin declares, by its path. */
  readonly declaredPackages?: ReadonlyMap<string, string> | undefined;
  readonly notRead?: SourceNotRead | undefined;
}

interface PartCounts {
  readonly dependsOn: number;
  readonly dependedOnBy: number;
}

/** What could hide a connection. */
export interface Doubt {
  /** How many imports that were not followed could make it. */
  readonly imports: number;
  /** The languages in which it could be there with no import that can be followed, in order. */
  readonly languages: readonly CodeLanguage[];
  /** What is not read though it could make it, in the words shown. */
  readonly unread: readonly string[];
}

export interface Graph extends Sources, Areas {
  readonly files: ReadonlyMap<string, SourceFile>;
  /** The name of each package by its folder. */
  readonly packages: ReadonlyMap<string, string>;
  /** The folders in `packages` that are real packages, not folders shown in their place. */
  readonly declared: ReadonlySet<string>;
  /** The folder of the package that holds each file. */
  readonly packageOf: ReadonlyMap<string, string>;
  /** The files recognised as tests. */
  readonly tests: ReadonlySet<string>;
  /** The files that may be tests or not, by the folder they are in. */
  readonly perhapsTests: ReadonlySet<string>;
  /** The files in each package and each module, by the id of the part. */
  readonly held: ReadonlyMap<string, readonly string[]>;
  /** The other packages, or the other modules, each one is connected to, by its id. */
  readonly counts: ReadonlyMap<string, PartCounts>;
  readonly imports: FileLinks;
  readonly importers: FileLinks;
  /** `imports` without those that only declare a module of Rust. */
  readonly uses: FileLinks;
  /** The imports of each file that no file here has the name of, as they are written. */
  readonly outside: ReadonlyMap<string, readonly string[]>;
  readonly notRead: readonly NotRead[];
  readonly unfollowed: UnfollowedImports;
}

export interface FeatureFiles {
  readonly slug: string;
  readonly name: string;
  readonly files: readonly string[];
}

export interface PartSummary {
  readonly id: string;
  readonly kind: PartKind;
  readonly name: string;
  readonly files: number;
  readonly dependsOn: number;
  readonly dependedOnBy: number;
  readonly drawn: boolean;
  /** False where `dependsOn` or `dependedOnBy` could be more than was found. */
  readonly certain: boolean;
}

export interface Connection {
  readonly from: string;
  readonly to: string;
  readonly files: number;
}

export interface Level {
  readonly part: PartSummary;
  readonly path: ReadonlyArray<{readonly id: string; readonly name: string}>;
  readonly parts: readonly PartSummary[];
  readonly outside: readonly PartSummary[];
  readonly connections: readonly Connection[];
  readonly leftOut: number;
}

/** The most parts one diagram draws, the outside ones included. */
const MAX_DRAWN = 40;

const APP: PartRef = {kind: 'app', name: ''};
const APP_NAME = 'Application';
const ROOT_NAME = 'repository root';
const REFRESH_EVENTS = ['index.refreshed', 'profile.refreshed'] as const;

/** `mod x;` is kept as its bare name, and nearly every `use` as a path of several. */
const RUST_DECLARATION = /^[^\s:{]+$/;
const TEST_FOLDER = /(?:^|\/)(?:__tests__|e2e|[^/]*\.tests?)\//i;
/** Folders that hold tests only where tests stand: a command can be called `test` too. */
const TESTS_OR_NAME = /(?<=^|\/)tests?\//gi;
/** A folder named so holds tests in one project, and specifications of another kind in the next. */
const PERHAPS_TEST_FOLDER = /(?:^|\/)specs\//i;
const SOURCE_FOLDER = /(?:^|\/)src$/;
const TEST_NAMES: readonly RegExp[] = [
  /\.(?:tests?|spec|cy)\.[^./]+$/,
  /-(?:test|spec)\.[^./]+$/,
  /_test\.(?:go|py|zig|[cm]?[jt]sx?)$/,
  /(?:^|\/)tests?\.[cm]?[jt]sx?$/,
  /(?:^|\/)(?:test_[^/]*|conftest|tests)\.py$/,
  /(?:^|\/)tests\.rs$/,
  /Tests?\.(?:java|kt|cs)$/,
  /(?:^|\/)Test\p{Lu}[^/]*\.(?:java|kt)$/u,
  /(?:Spec|[\p{Ll}\d]IT)\.(?:java|kt)$/u,
  // A folder named so holds tests or a specification: the name of the file decides.
  /(?:^|\/)spec\/(?:.*\/)?(?:spec[._-][^/]*|[^/]*(?:Spec|_spec)\.[^./]+)$/,
];

/**
 * Whether a file is recognised as a test, by its name or its folder. A folder
 * `test` counts at the top, directly under `src` and in the folder of one of
 * `packages`.
 */
export function isTestFile(
  file: string,
  packages: Pick<ReadonlyMap<string, string>, 'has'> = new Map()
): boolean {
  if (TEST_FOLDER.test(file) || TEST_NAMES.some(name => name.test(file))) {
    return true;
  }
  return [...file.matchAll(TESTS_OR_NAME)].some(({index}) => {
    if (index === 0) return true;
    const above = file.slice(0, index - 1);
    return SOURCE_FOLDER.test(above) || packages.has(above);
  });
}

export function moduleOf(file: string): string {
  return formatPart({kind: 'module', name: posix.dirname(file)});
}

export function packageOf(graph: Graph, file: string): string {
  const name = graph.packageOf.get(file);
  invariant(name !== undefined, `${file} is in the graph`);
  return formatPart({kind: 'package', name});
}

export function fileId(file: string): string {
  return formatPart({kind: 'file', name: file});
}

function topLevelFolders(files: readonly SourceFile[]): GraphInput['packages'] {
  const folders = files
    .filter(file => file.path.includes('/'))
    .map(file => file.path.slice(0, file.path.indexOf('/')));
  return [...new Set(folders)].map(dir => ({name: dir, dir}));
}

function packageNames(input: GraphInput): Map<string, string> {
  const listed =
    input.packages.length > 0 ? input.packages : topLevelFolders(input.files);
  const names = new Map<string, Set<string>>();
  for (const {dir, name} of listed) add(names, dir, name);
  return new Map([...names].map(([dir, all]) => [dir, [...all].join(', ')]));
}

/** The nearest of `packages` at or above a folder. */
function holderOf(
  folder: string,
  packages: ReadonlyMap<string, string>
): string | null {
  let at = folder;
  while (!packages.has(at)) {
    if (at === ROOT_DIR) return null;
    at = posix.dirname(at);
  }
  return at;
}

export function buildGraph(input: GraphInput): Graph {
  const files = new Map(
    [...input.files]
      .sort((a, b) => compareText(a.path, b.path))
      .map(file => [file.path, file])
  );
  const packages = packageNames(input);
  const holders = new Map<string, string>();
  const packageOfFile = new Map<string, string>();
  const held = new Map<string, string[]>();
  for (const file of files.keys()) {
    const folder = posix.dirname(file);
    const holder =
      holders.get(folder) ?? holderOf(folder, packages) ?? ROOT_DIR;
    holders.set(folder, holder);
    packageOfFile.set(file, holder);
    push(held, formatPart({kind: 'package', name: holder}), file);
    push(held, moduleOf(file), file);
  }
  for (const dir of packages.keys()) {
    const id = formatPart({kind: 'package', name: dir});
    if (!held.has(id)) held.set(id, []);
  }
  // A file outside every package would otherwise be on no diagram.
  const atRoot = held.has(formatPart({kind: 'package', name: ROOT_DIR}));
  if (atRoot && !packages.has(ROOT_DIR)) packages.set(ROOT_DIR, ROOT_NAME);

  const imports = new Map<string, Set<string>>();
  const importers = new Map<string, Set<string>>();
  const uses = new Map<string, Set<string>>();
  for (const {from, to, declares} of input.imports) {
    if (from === to || !files.has(from) || !files.has(to)) continue;
    add(imports, from, to);
    add(importers, to, from);
    if (declares !== true) add(uses, from, to);
  }

  const tests = new Set(
    [...files.keys()].filter(file => isTestFile(file, packages))
  );
  const perhapsTests = new Set(
    [...files.keys()].filter(
      file => PERHAPS_TEST_FOLDER.test(file) && !tests.has(file)
    )
  );

  const declaredPackages = input.declaredPackages ?? new Map<string, string>();
  const sources = {files, declaredPackages};
  const areas = everyArea(sources, packageOfFile);
  const reach = reachOfImports(input, sources, {
    areaSizes: areas.areaSizes,
    holders: packageOfFile,
    holderOf: folder => holderOf(folder, packages) ?? ROOT_DIR,
  });
  const outside = new Map<string, string[]>();
  const found: Unfound[] = [];
  for (const one of input.unresolved) {
    const {file, target} = one;
    const source = files.get(file);
    if (source === undefined) continue;
    const area = reach.areaOf(source, one);
    if (area !== null) found.push({file, area});
    if (!reach.isNamedHere(source, one)) push(outside, file, target);
  }
  const unfollowed = unfollowedIn(
    found,
    imports,
    file => tests.has(file) || perhapsTests.has(file)
  );

  const graph = {
    files,
    packages,
    declared: new Set(input.packages.map(({dir}) => dir)),
    packageOf: packageOfFile,
    tests,
    perhapsTests,
    held,
    counts: new Map<string, PartCounts>(),
    imports,
    importers,
    uses,
    outside,
    declaredPackages,
    notRead: notReadIn(input.notRead, files),
    ...areasNeeded(areas, new Set(unfollowed.all.into.keys())),
    unfollowed,
  };
  return {
    ...graph,
    counts: countsOf([
      ...connections(graph, files.keys(), file => packageOf(graph, file)),
      ...connections(graph, files.keys(), moduleOf),
    ]),
  };
}

function countsOf(all: readonly Connection[]): Map<string, PartCounts> {
  const counts = new Map<string, PartCounts>();
  const none: PartCounts = {dependsOn: 0, dependedOnBy: 0};
  for (const {from, to} of all) {
    const importing = counts.get(from) ?? none;
    counts.set(from, {...importing, dependsOn: importing.dependsOn + 1});
    const imported = counts.get(to) ?? none;
    counts.set(to, {...imported, dependedOnBy: imported.dependedOnBy + 1});
  }
  return counts;
}

/**
 * The imports that lead to no file, each once for a file whatever holds it.
 * One that a page has both as a script and as a link counts as a script.
 */
function unresolvedIn(conn: Conn): readonly UnresolvedImport[] {
  const rows = conn
    .selectDistinct({
      file: codeRefs.file,
      target: codeRefs.target,
      fromSymbol: codeRefs.fromSymbol,
    })
    .from(codeRefs)
    .where(and(eq(codeRefs.relation, 'imports'), isNull(codeRefs.targetFile)))
    .all();
  const byFile = new Map<string, Map<string, boolean>>();
  for (const {file, target, fromSymbol} of rows) {
    const areLinks = byFile.get(file) ?? new Map<string, boolean>();
    byFile.set(file, areLinks);
    const isLink = isLinkOfPage(fromSymbol);
    areLinks.set(target, isLink && areLinks.get(target) !== false);
  }
  return [...byFile].flatMap(([file, areLinks]) =>
    [...areLinks].map(([target, isLink]) => ({file, target, isLink}))
  );
}

function whyUnparsed({
  language,
  size,
}: Pick<
  typeof indexedFiles.$inferSelect,
  'language' | 'size'
>): SourceNotRead['unparsed'][number]['why'] {
  if (!canParse(language)) return 'no-grammar';
  return size > MAX_PARSE_BYTES ? 'too-large' : 'too-slow';
}

/** The graph of the indexed source, or null where it was never indexed. */
export function readGraph(
  conn: Conn,
  packages: GraphInput['packages'],
  dependencies: GraphInput['dependencies'] = []
): Graph | null {
  // One transaction, so that a refresh by another process cannot come between
  // the files and their imports.
  return conn.transaction(tx => {
    const refreshed = tx
      .select({seq: events.seq})
      .from(events)
      .where(inArray(events.kind, [...REFRESH_EVENTS]))
      .limit(1)
      .get();
    if (refreshed === undefined) return null;
    const isOfApplication = notLike(indexedFiles.path, `${PROJECT_DIR}/%`);
    const files = tx
      .select({
        path: indexedFiles.path,
        language: indexedFiles.language,
        size: indexedFiles.size,
        sha256: indexedFiles.sha256,
      })
      .from(indexedFiles)
      .where(isOfApplication)
      .all();
    const languages = new Map(
      files.map(({path, language}) => [path, language])
    );
    const imports = tx
      .selectDistinct({
        from: codeRefs.file,
        to: codeRefs.targetFile,
        target: codeRefs.target,
      })
      .from(codeRefs)
      .where(
        and(eq(codeRefs.relation, 'imports'), isNotNull(codeRefs.targetFile))
      )
      .all()
      .flatMap(({from, to, target}) => {
        const declares =
          languages.get(from) === 'rust' && RUST_DECLARATION.test(target);
        return to === null ? [] : [{from, to, declares}];
      });
    const declaredPackages = new Map(
      tx
        .select({file: codeSymbols.file, name: codeSymbols.name})
        .from(codeSymbols)
        .innerJoin(indexedFiles, eq(indexedFiles.path, codeSymbols.file))
        .where(
          and(
            eq(codeSymbols.kind, 'namespace'),
            isNull(codeSymbols.container),
            inArray(indexedFiles.language, ['java', 'kotlin'])
          )
        )
        .all()
        .map(({file, name}) => [file, name])
    );
    const unparsed = tx
      .select({
        path: indexedFiles.path,
        language: indexedFiles.language,
        size: indexedFiles.size,
      })
      .from(indexedFiles)
      .where(and(isOfApplication, eq(indexedFiles.parsed, false)))
      .all()
      .map(file => ({path: file.path, why: whyUnparsed(file)}));
    const recorded = filesNotRead(tx);
    return buildGraph({
      files,
      imports,
      unresolved: unresolvedIn(tx),
      packages,
      dependencies,
      declaredPackages,
      notRead: {
        ...(recorded ?? {unread: {}, overLimit: 0}),
        unparsed,
        unrecorded: recorded === null,
      },
    });
  });
}

/**
 * The connections that the imports of `files` make between parts, where
 * `partOf` gives the part a file stands in, or null to leave the file out.
 */
export function connections(
  graph: Pick<Graph, 'imports'>,
  files: Iterable<string>,
  partOf: (file: string) => string | null
): readonly Connection[] {
  const counted = new Map<string, Map<string, number>>();
  for (const file of files) {
    const from = partOf(file);
    if (from === null) continue;
    const reached = new Set<string>();
    for (const imported of graph.imports.get(file) ?? []) {
      const to = partOf(imported);
      if (to !== null && to !== from) reached.add(to);
    }
    if (reached.size === 0) continue;
    const targets = counted.get(from) ?? new Map<string, number>();
    counted.set(from, targets);
    for (const to of reached) targets.set(to, (targets.get(to) ?? 0) + 1);
  }
  return [...counted]
    .flatMap(([from, targets]) =>
      [...targets].map(([to, count]) => ({from, to, files: count}))
    )
    .sort((a, b) =>
      a.from === b.from ? compareText(a.to, b.to) : compareText(a.from, b.from)
    );
}

interface Visit {
  readonly part: string;
  readonly ahead: Iterator<string>;
}

/**
 * The connected parts in groups: those that reach each other through their
 * imports are in one. A group comes after every group it imports from.
 */
export function importGroups(
  between: readonly Connection[]
): ReadonlyArray<readonly string[]> {
  const targets = new Map<string, string[]>();
  for (const {from, to} of between) {
    push(targets, from, to);
    if (!targets.has(to)) targets.set(to, []);
  }
  // Tarjan's algorithm, with its own stack: a long chain would overflow the call stack.
  const order = new Map<string, number>();
  const lowest = new Map<string, number>();
  const open: string[] = [];
  const isOpen = new Set<string>();
  const groups: string[][] = [];
  const lower = (part: string, to: number | undefined): void => {
    const known = lowest.get(part);
    if (to !== undefined && (known === undefined || to < known)) {
      lowest.set(part, to);
    }
  };
  const enter = (part: string): Visit => {
    lower(part, order.size);
    order.set(part, order.size);
    open.push(part);
    isOpen.add(part);
    return {part, ahead: (targets.get(part) ?? []).values()};
  };
  for (const start of targets.keys()) {
    if (order.has(start)) continue;
    const visits = [enter(start)];
    let visit = visits.at(-1);
    while (visit !== undefined) {
      const {part, ahead} = visit;
      const next = ahead.next();
      if (next.done !== true) {
        if (!order.has(next.value)) visits.push(enter(next.value));
        else if (isOpen.has(next.value)) lower(part, order.get(next.value));
      } else {
        visits.pop();
        const importer = visits.at(-1);
        if (importer !== undefined) lower(importer.part, lowest.get(part));
        if (lowest.get(part) === order.get(part)) {
          const group = open.splice(open.lastIndexOf(part));
          for (const member of group) isOpen.delete(member);
          groups.push(group.sort(compareText));
        }
      }
      visit = visits.at(-1);
    }
  }
  return groups;
}

/** The files a part holds, or null where there is no such part. */
export function filesOf(
  graph: Graph,
  part: PartRef,
  features: readonly FeatureFiles[] = []
): readonly string[] | null {
  switch (part.kind) {
    case 'app':
      return [...graph.files.keys()];
    case 'package':
    case 'module':
      return graph.held.get(formatPart(part)) ?? null;
    case 'file':
      return graph.files.has(part.name) ? [part.name] : null;
    case 'feature': {
      const feature = features.find(one => one.slug === part.name);
      if (feature === undefined) return null;
      return [...new Set(feature.files)].filter(file => graph.files.has(file));
    }
    default:
      return assertNever(part.kind, 'kind of part');
  }
}

/**
 * What could hide that a file uses one of `files`; by `tests`, that a test
 * file does. An absence is stated only where this finds nothing.
 */
export function hiddenFrom(
  graph: Graph,
  files: readonly string[],
  by: keyof Graph['unfollowed'] = 'all'
): Doubt {
  const {into, from} = graph.unfollowed[by];
  const held = heldByArea(graph, files);
  let imports = 0;
  for (const [area, inside] of held) {
    imports += into.get(area) ?? 0;
    // No import leads to the file it stands in.
    const [only] = inside;
    if (only !== undefined && inside.length === 1) {
      imports -= from.get(only)?.get(area) ?? 0;
    }
  }
  return {
    imports,
    languages: languagesInDoubt(graph, files, held, by),
    unread: namesOf(
      graph.notRead,
      ({reaches}) =>
        reaches === null ||
        reaches.some(family => held.has(AREAS.family(family)))
    ),
  };
}

/** What could hide that one of `files` uses a file outside them. */
export function hiddenUses(graph: Graph, files: readonly string[]): Doubt {
  const held = heldByArea(graph, files);
  const hasMore = (area: string): boolean =>
    (graph.areaSizes.get(area) ?? 0) > (held.get(area)?.length ?? 0);
  let imports = 0;
  for (const file of files) {
    for (const [area, count] of graph.unfollowed.all.from.get(file) ?? []) {
      if (hasMore(area)) imports += count;
    }
  }
  return {
    imports,
    languages: languagesInDoubt(graph, files, held, 'all'),
    unread: namesOf(graph.notRead, ({reaches, files: unread}) => {
      if (reaches === null) return true;
      return unread === null
        ? reaches.some(family => held.has(AREAS.family(family)))
        : files.some(file => unread.has(file)) &&
            reaches.some(family => hasMore(AREAS.family(family)));
    }),
  };
}

export function isInDoubt({imports, languages, unread}: Doubt): boolean {
  return imports > 0 || languages.length > 0 || unread.length > 0;
}

/** Whether every connection between `files` and the rest of the application was found. */
export function isConnectedForCertain(
  graph: Graph,
  files: readonly string[]
): boolean {
  return (
    !isInDoubt(hiddenFrom(graph, files)) && !isInDoubt(hiddenUses(graph, files))
  );
}

/** The files outside `files` that `links` leads to from them. */
export function filesBeyond(
  links: FileLinks,
  files: ReadonlySet<string>
): ReadonlySet<string> {
  const beyond = new Set<string>();
  for (const file of files) {
    for (const linked of links.get(file) ?? []) {
      if (!files.has(linked)) beyond.add(linked);
    }
  }
  return beyond;
}

export function nameOf(
  graph: Graph,
  part: PartRef,
  features: readonly FeatureFiles[] = []
): string {
  switch (part.kind) {
    case 'app':
      return APP_NAME;
    case 'package':
      return graph.packages.get(part.name) ?? part.name;
    case 'module':
      return part.name === ROOT_DIR ? ROOT_NAME : part.name;
    case 'file':
      return part.name;
    case 'feature':
      return features.find(one => one.slug === part.name)?.name ?? part.name;
    default:
      return assertNever(part.kind, 'kind of part');
  }
}

export function summaryOf(
  graph: Graph,
  part: PartRef,
  drawn: boolean,
  features: readonly FeatureFiles[]
): PartSummary {
  const id = formatPart(part);
  const files = new Set(filesOf(graph, part, features) ?? []);
  const counts =
    part.kind === 'package' || part.kind === 'module'
      ? graph.counts.get(id)
      : {
          dependsOn: filesBeyond(graph.imports, files).size,
          dependedOnBy: filesBeyond(graph.importers, files).size,
        };
  return {
    id,
    kind: part.kind,
    name: nameOf(graph, part, features),
    files: files.size,
    dependsOn: counts?.dependsOn ?? 0,
    dependedOnBy: counts?.dependedOnBy ?? 0,
    drawn,
    certain: isConnectedForCertain(graph, [...files]),
  };
}

/** Which part a file stands in while `part` is open, or null where it is not shown. */
function placing(
  graph: Graph,
  part: PartRef,
  inside: ReadonlySet<string>
): (file: string) => string | null {
  switch (part.kind) {
    case 'app':
      return file => packageOf(graph, file);
    case 'package':
      return file =>
        inside.has(file) ? moduleOf(file) : packageOf(graph, file);
    case 'module':
      return file => (inside.has(file) ? fileId(file) : moduleOf(file));
    case 'file':
      return fileId;
    case 'feature':
      return file => (inside.has(file) ? fileId(file) : null);
    default:
      return assertNever(part.kind, 'kind of part');
  }
}

function pathTo(
  graph: Graph,
  part: PartRef,
  features: readonly FeatureFiles[]
): Level['path'] {
  const [first] = filesOf(graph, part, features) ?? [];
  const above = [formatPart(APP)];
  if (first !== undefined && (part.kind === 'module' || part.kind === 'file')) {
    above.push(packageOf(graph, first));
    if (part.kind === 'file') above.push(moduleOf(first));
  }
  if (part.kind !== 'app') above.push(formatPart(part));
  return above.map(id => ({id, name: nameOf(graph, partWith(id), features)}));
}

export function partWith(id: string): PartRef {
  const part = readPart(id);
  invariant(part !== null, `"${id}" is the id of a part`);
  return part;
}

function drawnOf(
  ids: readonly string[],
  shown: readonly Connection[]
): ReadonlySet<string> {
  const connected = countsOf(shown);
  const total = (id: string): number => {
    const counts = connected.get(id);
    return (counts?.dependsOn ?? 0) + (counts?.dependedOnBy ?? 0);
  };
  // The sort is stable, so of two equally connected parts the earlier is drawn.
  return new Set(
    [...ids].sort((a, b) => total(b) - total(a)).slice(0, MAX_DRAWN)
  );
}

/** What a part shows when it is opened, or null where there is no such part. */
export function levelOf(
  graph: Graph,
  part: PartRef,
  features: readonly FeatureFiles[] = []
): Level | null {
  const files = filesOf(graph, part, features);
  if (files === null) return null;
  const inside = new Set(files);
  const place = placing(graph, part, inside);
  const contents = new Set(
    part.kind === 'app'
      ? [...graph.packages.keys()].map(name =>
          formatPart({kind: 'package', name})
        )
      : files.map(place).filter(id => id !== null)
  );
  const shown = connections(
    graph,
    [...inside, ...filesBeyond(graph.importers, inside)],
    place
  ).filter(({from, to}) => contents.has(from) || contents.has(to));
  const outside = new Set(
    shown.flatMap(({from, to}) => [from, to]).filter(id => !contents.has(id))
  );

  const partIds = [...contents].sort(compareText);
  const outsideIds = [...outside].sort(compareText);
  const drawn = drawnOf([...partIds, ...outsideIds], shown);
  const summary = (id: string): PartSummary =>
    summaryOf(graph, partWith(id), drawn.has(id), features);
  return {
    part: summaryOf(graph, part, true, features),
    path: pathTo(graph, part, features),
    parts: partIds.map(summary),
    outside: outsideIds.map(summary),
    connections: shown,
    leftOut: partIds.length + outsideIds.length - drawn.size,
  };
}
