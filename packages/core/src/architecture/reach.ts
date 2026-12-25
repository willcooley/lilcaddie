import {isBuiltin} from 'node:module';
import {posix} from 'node:path';

import {LANGUAGE_WORDS, assertNever} from '@lilcaddie/shared';

import {
  BUILT_OUTPUT,
  MAX_INDEXED_FILES,
  packageNamed,
  withoutQuery,
  type FilesNotRead,
} from '../codemap/codemap.js';
import {
  UNREAD_EXTENSIONS,
  unreadExtensionOf,
  type UnreadExtension,
} from '../codemap/languages.js';
import {
  isInterpreterModule,
  isStandardModule,
} from '../codemap/python_modules.js';
import {compareText, type AppProfile} from '../profile/profile.js';
import {CODE_LANGUAGES, type CodeLanguage} from '../store/schema.js';

export interface CodeFile {
  readonly path: string;
  readonly language: CodeLanguage;
}

export interface Sources {
  readonly files: ReadonlyMap<string, CodeFile>;
  /** The package that each file in Java or Kotlin declares. */
  readonly declaredPackages: ReadonlyMap<string, string>;
}

/** What the names in an import are looked for among. */
export interface ImportScope {
  readonly packages: ReadonlyArray<{
    readonly name: string;
    readonly dir: string;
    /** Taken for `node` where it is not given. */
    readonly ecosystem?:
      AppProfile['packages'][number]['ecosystem'] | undefined;
  }>;
  /** The names of the dependencies that the manifests list, but for those that come from a folder here. */
  readonly dependencies?: readonly string[] | undefined;
}

export interface Areas {
  /** The areas each file is in. */
  readonly areas: ReadonlyMap<string, readonly string[]>;
  /** How many files each area holds. */
  readonly areaSizes: ReadonlyMap<string, number>;
}

export interface SourceNotRead extends FilesNotRead {
  /** The indexed files whose imports are not known. */
  readonly unparsed: ReadonlyArray<{
    readonly path: string;
    readonly why: 'too-large' | 'too-slow' | 'no-grammar';
  }>;
  /** True where the index does not say what it did not read, as one of an earlier version. */
  readonly unrecorded?: boolean | undefined;
}

export type FileLinks = ReadonlyMap<string, ReadonlySet<string>>;

/** Files that are not read, though they can import others. */
export interface NotRead {
  readonly what: string;
  /** The families of the files they can import, or null where that is any. */
  readonly reaches: readonly Family[] | null;
  /** The files themselves, or null where they are not indexed. */
  readonly files: ReadonlySet<string> | null;
}

/**
 * How many imports were not followed, by the area each could lead into. An
 * area is a set of files, named by `areasOf`; one import leads into one area.
 */
interface Unfollowed {
  readonly into: ReadonlyMap<string, number>;
  readonly from: ReadonlyMap<string, ReadonlyMap<string, number>>;
}

/** The imports that were not followed: all of them, and those of files that are tests or could be. */
export type UnfollowedImports = Readonly<Record<'all' | 'tests', Unfollowed>>;

export const ROOT_DIR = '.';
const LANGUAGE_NAMES = LANGUAGE_WORDS satisfies Readonly<
  Record<CodeLanguage, string>
>;

/** The languages whose files can import each other. */
const FAMILIES = {
  typescript: 'ecmascript',
  tsx: 'ecmascript',
  javascript: 'ecmascript',
  java: 'jvm',
  kotlin: 'jvm',
  python: 'python',
  zig: 'zig',
  html: 'html',
  csharp: 'csharp',
  go: 'go',
  rust: 'rust',
} as const satisfies Readonly<Record<CodeLanguage, string>>;
type Family = (typeof FAMILIES)[CodeLanguage];

const UNREAD_KINDS: Readonly<
  Record<UnreadExtension, {readonly what: string; readonly reaches: Family}>
> = {
  '.vue': {what: 'Vue files', reaches: 'ecmascript'},
  '.svelte': {what: 'Svelte files', reaches: 'ecmascript'},
  '.astro': {what: 'Astro files', reaches: 'ecmascript'},
  '.mdx': {what: 'MDX files', reaches: 'ecmascript'},
  '.ipynb': {what: 'Jupyter notebooks', reaches: 'python'},
  '.groovy': {what: 'Groovy files', reaches: 'jvm'},
  '.scala': {what: 'Scala files', reaches: 'jvm'},
};
const PASSED_OVER =
  'files in folders named like built output, such as bin and build';
const TOO_LARGE = 'files of more than 1 MB';
const TOO_SLOW = 'files that take too long to read';
const UNRECORDED = 'files an earlier version of lilcaddie did not name';
const PAST_LIMIT = `files past the first ${MAX_INDEXED_FILES.toLocaleString('en-US')}`;

/** The languages in which one file can use another with no import that can be followed. */
const USED_WITHOUT_IMPORT: ReadonlySet<CodeLanguage> = new Set([
  'csharp',
  'go',
  'rust',
]);
/** The languages in which a test of a file can stand where no import from a test file shows it. */
const TESTED_WITHOUT_IMPORT: ReadonlySet<CodeLanguage> = new Set([
  ...USED_WITHOUT_IMPORT,
  'zig',
]);
const JAVA_PLATFORM = /^(?:java|javax|jdk)\./;
const KOTLIN_PLATFORM = /^(?:java|javax|kotlin|kotlinx|android|androidx)\./;
/** A script of Kotlin, which no file can import. */
const KOTLIN_SCRIPT = '.kts';
/** The part of a folder that differs between the sources and the tests of one Java or Kotlin package. */
const JVM_SOURCE_SET = /(^|\/)src\/[^/]+\/(?:java|kotlin)(?=\/|$)/;
const PYTHON_PACKAGE_FILE = /(?:^|\/)__init__\.pyi?$/;
const ZIG_FILE = '.zig';
const ZIG_OUTSIDE: ReadonlySet<string> = new Set(['std', 'builtin', 'root']);
/** What a relative import can name that is no source. */
const DATA_OR_ASSET =
  /\.(?:json5?|jsonc|ya?ml|toml|csv|tsv|txt|md|xml|html?|css|scss|sass|less|styl|svg|png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|mp[34]|webm|ogg|wav|pdf|wasm|node|glsl|graphql|gql|webmanifest)$/i;
/** What an import from the web, of a bundler or of the runtime begins with. A single letter is a drive, and `file:` can lead here. */
const SCHEME_OF_OUTSIDE = /^(?!file:)[a-z][a-z\d+.-]+:/i;
/** Stands for the site a page is served from, to tell its own addresses from those of another. */
const SITE = 'http://site.invalid';

export function add<T>(sets: Map<string, Set<T>>, key: string, value: T): void {
  const known = sets.get(key);
  if (known === undefined) sets.set(key, new Set([value]));
  else known.add(value);
}

export function push<T>(lists: Map<string, T[]>, key: string, value: T): void {
  const known = lists.get(key);
  if (known === undefined) lists.set(key, [value]);
  else known.push(value);
}

/** Every folder that holds a file, at any depth, but for the root. */
function foldersOf(files: Iterable<string>): ReadonlySet<string> {
  const folders = new Set<string>();
  for (const file of files) {
    let above = posix.dirname(file);
    while (above !== ROOT_DIR && !folders.has(above)) {
      folders.add(above);
      above = posix.dirname(above);
    }
  }
  return folders;
}

/** The names of the areas: sets of files that an import could lead into. */
export const AREAS = {
  family: (family: Family): string => family,
  package: (family: Family, name: string): string => `${family} in ${name}`,
  /** The files in a folder and in all below it. */
  below: (family: Family, folder: string): string =>
    `${family} below ${folder}`,
  /** What `from <folder> import <name>` can name in Python. */
  inPythonPackage: (folder: string): string => `python directly in ${folder}`,
  /** The files of one name, and in Python those below a folder of that name too. */
  named: (family: Family, name: string): string => `${family} named ${name}`,
} as const;

/** The name of a file up to its first dot, which is what stays the same in all the ways an import can write it. */
function bareName(file: string): string {
  const [name = ''] = posix.basename(file).split('.', 1);
  return name;
}

/** The Java or Kotlin package a file is in, the same for its sources and its tests, or null in another language. It is known by its folder where no package is known to be declared. */
export function jvmPackageOf(
  {files, declaredPackages}: Sources,
  file: string
): string | null {
  const language = files.get(file)?.language;
  if (language === undefined || FAMILIES[language] !== 'jvm') return null;
  return (
    declaredPackages.get(file) ??
    `folder ${posix.dirname(file).replace(JVM_SOURCE_SET, '$1src/*')}`
  );
}

/** The name of each folder above a file, but for the root. */
function namesAbove(file: string): readonly string[] {
  const folder = posix.dirname(file);
  return folder === ROOT_DIR ? [] : folder.split('/');
}

type AreasAbove = (family: Family, folder: string) => readonly string[];

/** Gives the areas of a folder and of each one above it, worked out once for a folder. */
function areasAboveFolders(): AreasAbove {
  const known = new Map<string, readonly string[]>();
  return (family, folder) => {
    const own = AREAS.below(family, folder);
    const kept = known.get(own);
    if (kept !== undefined) return kept;
    const areas = [own];
    for (let at = folder; at !== ROOT_DIR;) {
      at = posix.dirname(at);
      areas.push(AREAS.below(family, at));
    }
    known.set(own, areas);
    return areas;
  };
}

/** Every area a file is in: all files of its family, and the smaller ones that an import in its languages can name. */
function areasOf(
  graph: Sources,
  {path, language}: CodeFile,
  holder: string,
  areasAbove: AreasAbove
): string[] {
  const family = FAMILIES[language];
  const all = AREAS.family(family);
  switch (family) {
    case 'ecmascript':
      return [
        all,
        AREAS.package(family, holder),
        ...areasAbove(family, posix.dirname(path)),
        AREAS.named(family, bareName(path)),
      ];
    case 'python': {
      const folder = posix.dirname(path);
      const isPackage = PYTHON_PACKAGE_FILE.test(path);
      const names = new Set([bareName(path), ...namesAbove(path)]);
      return [
        all,
        AREAS.package(family, holder),
        ...areasAbove(family, folder),
        AREAS.inPythonPackage(isPackage ? posix.dirname(folder) : folder),
        ...[...names].map(name => AREAS.named(family, name)),
      ];
    }
    case 'jvm':
      return [all, AREAS.package(family, jvmPackageOf(graph, path) ?? '')];
    case 'html':
    case 'csharp':
    case 'go':
    case 'rust':
    case 'zig':
      return [all];
    default:
      return assertNever(family, 'family of languages');
  }
}

/** Every area that holds a file. `holders` gives the folder of the package each file is in. */
export function everyArea(
  graph: Sources,
  holders: ReadonlyMap<string, string>
): Areas {
  const areas = new Map<string, readonly string[]>();
  const areaSizes = new Map<string, number>();
  const areasAbove = areasAboveFolders();
  for (const [path, file] of graph.files) {
    const own = areasOf(graph, file, holders.get(path) ?? ROOT_DIR, areasAbove);
    areas.set(path, own);
    for (const area of own) areaSizes.set(area, (areaSizes.get(area) ?? 0) + 1);
  }
  return {areas, areaSizes};
}

const FAMILY_AREAS: ReadonlySet<string> = new Set(
  Object.values(FAMILIES).map(AREAS.family)
);
const JVM_PACKAGE_AREA = AREAS.package('jvm', '');

/** Those of `all` that something asks for: an import that was found to lead into one, or a question on a whole family or a Java or Kotlin package. */
export function areasNeeded(
  {areas, areaSizes}: Areas,
  ledInto: ReadonlySet<string>
): Areas {
  const isNeeded = (area: string): boolean =>
    ledInto.has(area) ||
    FAMILY_AREAS.has(area) ||
    area.startsWith(JVM_PACKAGE_AREA);
  return {
    areas: new Map(
      [...areas].map(([path, own]) => [path, own.filter(isNeeded)])
    ),
    areaSizes: new Map([...areaSizes].filter(([area]) => isNeeded(area))),
  };
}

/** The families of the files that one in `language` can import. */
function reachesFrom(language: CodeLanguage): readonly Family[] {
  return language === 'html' ? ['html', 'ecmascript'] : [FAMILIES[language]];
}

export function notReadIn(
  notRead: SourceNotRead | undefined,
  files: Sources['files']
): readonly NotRead[] {
  if (notRead === undefined) return [];
  const {
    unread,
    overLimit,
    passedOver = {},
    unparsed,
    unrecorded = false,
  } = notRead;
  const indexed = (
    why: SourceNotRead['unparsed'][number]['why'],
    whatIn: (language: CodeLanguage) => string
  ): NotRead[] => {
    const byLanguage = new Map<CodeLanguage, Set<string>>();
    for (const one of unparsed) {
      const language = files.get(one.path)?.language;
      if (language === undefined || one.why !== why) continue;
      byLanguage.set(
        language,
        (byLanguage.get(language) ?? new Set<string>()).add(one.path)
      );
    }
    return [...byLanguage].map(([language, paths]) => ({
      what: whatIn(language),
      reaches: reachesFrom(language),
      files: paths,
    }));
  };
  return [
    ...UNREAD_EXTENSIONS.filter(kind => (unread[kind] ?? 0) > 0).map(kind => {
      const {what, reaches} = UNREAD_KINDS[kind];
      return {what, reaches: [reaches], files: null};
    }),
    ...indexed(
      'no-grammar',
      language => `${LANGUAGE_NAMES[language]} files with no grammar`
    ),
    ...indexed('too-large', () => TOO_LARGE),
    ...indexed('too-slow', () => TOO_SLOW),
    ...CODE_LANGUAGES.filter(language => (passedOver[language] ?? 0) > 0).map(
      language => ({
        what: PASSED_OVER,
        reaches: reachesFrom(language),
        files: null,
      })
    ),
    ...(overLimit > 0 ? [{what: PAST_LIMIT, reaches: null, files: null}] : []),
    ...(unrecorded ? [{what: UNRECORDED, reaches: null, files: null}] : []),
  ];
}

/** An import that leads to no file here. */
export interface UnresolvedImport {
  readonly file: string;
  readonly target: string;
  /** True for what a page names that is no script, such as a link. */
  readonly isLink?: boolean | undefined;
}

/** Where the imports that lead to no file could lead. */
interface Reach {
  /**
   * The smallest area that holds all an import could mean, or null where it is
   * known to be from outside. It is never an area without a file while the
   * family of the import has one.
   */
  areaOf(source: CodeFile, one: UnresolvedImport): string | null;
  /** Whether a file here has the name of an import, so that it need not be of a library. */
  isNamedHere(source: CodeFile, one: UnresolvedImport): boolean;
}

/** Where the files of an application stand. */
interface Places {
  readonly areaSizes: Areas['areaSizes'];
  /** The folder of the package each file is in. */
  readonly holders: ReadonlyMap<string, string>;
  /** The folder of the package that a folder is in, whether or not it is there. */
  readonly holderOf: (folder: string) => string;
}

/** The names an import could begin with to lead to a file here: those of the files of each family, and of their folders. */
function namesByFamily(
  files: Sources['files']
): ReadonlyMap<Family, ReadonlySet<string>> {
  const names = new Map<Family, Set<string>>();
  for (const {path, language} of files.values()) {
    const family = FAMILIES[language];
    add(names, family, bareName(path));
    for (const name of namesAbove(path)) add(names, family, name);
  }
  return names;
}

/** The path that a relative import names, or null where that is outside the application. */
function pathBeside(file: string, written: string): string | null {
  const named = posix.join(posix.dirname(file), written);
  return named === '..' || named.startsWith('../') ? null : named;
}

/** The names of the files without their last ending: `theme.css` for the module `theme.css.ts`. */
function namesWithoutExtension(paths: Iterable<string>): ReadonlySet<string> {
  return new Set(
    [...paths].map(file => posix.basename(file, posix.extname(file)))
  );
}

export function reachOfImports(
  {packages, dependencies = []}: ImportScope,
  {files, declaredPackages}: Sources,
  {areaSizes, holders, holderOf}: Places
): Reach {
  const names = namesByFamily(files);
  const modules = namesWithoutExtension(files.keys());
  const listed = new Set(dependencies);
  const areaOfPackage = new Map<string, string>();
  for (const {name, dir, ecosystem = 'node'} of packages) {
    if (ecosystem !== 'node') continue;
    const area = AREAS.package('ecmascript', dir);
    const known = areaOfPackage.get(name) ?? area;
    // A name that two folders share could mean either.
    areaOfPackage.set(name, known === area ? area : 'ecmascript');
  }
  const ofJvm = jvmReach(files, declaredPackages);
  const hasName = (family: Family, name: string): boolean =>
    names.get(family)?.has(name) === true;

  /** The first of these areas that holds a file, or else the whole family. */
  const narrowest = (family: Family, areas: readonly string[]): string =>
    areas.find(area => areaSizes.has(area)) ?? AREAS.family(family);

  /** What a relative import could mean that names something in `folder`. */
  const around = (family: Family, file: string, folder: string): string => {
    const holder = holderOf(folder);
    // A path that leaves its own package and enters no other tells nothing of where its file is.
    const isLost = holder === ROOT_DIR && holders.get(file) !== ROOT_DIR;
    // What is built can come from any source of its package.
    const isBuilt =
      family === 'ecmascript' &&
      BUILT_OUTPUT.test(posix.relative(holder, folder));
    return narrowest(family, [
      ...(isBuilt ? [] : [AREAS.below(family, folder)]),
      ...(isLost ? [] : [AREAS.package(family, holder)]),
    ]);
  };

  /** Whether an import names what is no source, by its ending. */
  const isNoSource = (written: string): boolean =>
    (DATA_OR_ASSET.test(written) || unreadExtensionOf(written) !== null) &&
    !modules.has(posix.basename(written));

  const ofEcmascript = (file: string, target: string): string | null => {
    const written = withoutQuery(target);
    if (isNoSource(written)) return null;
    if (written.startsWith('.')) {
      const named = pathBeside(file, written);
      return named === null
        ? null
        : around('ecmascript', file, posix.dirname(named));
    }
    if (SCHEME_OF_OUTSIDE.test(written)) return null;
    const name = packageNamed(written);
    const area = areaOfPackage.get(name);
    if (area !== undefined) return narrowest('ecmascript', [area]);
    const isOutside =
      listed.has(name) ||
      (isBuiltin(written) && !hasName('ecmascript', firstOf(written)));
    return isOutside ? null : 'ecmascript';
  };

  const ofPython = (file: string, target: string): string | null => {
    const module = target.replace(/^\.+/, '');
    const dots = target.length - module.length;
    const parts = module.split('.').filter(part => part !== '');
    if (dots === 0) {
      if (isInterpreterModule(target)) return null;
      if (isStandardModule(target)) {
        // What stands inside such a module is Python's own, unless a file or folder here hides the whole of it.
        const first = firstOf(target);
        return hasName('python', first) ? AREAS.named('python', first) : null;
      }
      return parts.some(part => hasName('python', part)) ? 'python' : null;
    }
    const named = pathBeside(
      file,
      ['.', ...Array.from({length: dots - 1}, () => '..'), ...parts].join('/')
    );
    if (named === null) return null;
    // Dots alone name a folder, and what is imported stands in it.
    return around(
      'python',
      file,
      parts.length === 0 ? named : posix.dirname(named)
    );
  };

  const ofZig = (target: string): string | null => {
    if (target.endsWith(ZIG_FILE)) return 'zig';
    const isNamed = target.split('/').some(part => hasName('zig', part));
    return isNamed && !ZIG_OUTSIDE.has(target) ? 'zig' : null;
  };

  const ofPage = (target: string): string | null => {
    const isLocal =
      URL.canParse(target, SITE) && new URL(target, SITE).origin === SITE;
    const written = withoutQuery(target);
    if (!isLocal || isNoSource(written)) return null;
    return narrowest('ecmascript', [
      AREAS.named('ecmascript', bareName(written)),
    ]);
  };

  const areaOf: Reach['areaOf'] = (
    {path, language},
    {target, isLink = false}
  ) => {
    switch (language) {
      case 'typescript':
      case 'tsx':
      case 'javascript':
        return ofEcmascript(path, target);
      case 'python':
        return ofPython(path, target);
      case 'java':
      case 'kotlin':
        return ofJvm(language, target) ? 'jvm' : null;
      case 'zig':
        return ofZig(target);
      case 'html':
        return isLink ? null : ofPage(target);
      case 'csharp':
      case 'go':
      case 'rust':
        return null;
      default:
        return assertNever(language, 'language');
    }
  };

  return {
    areaOf,
    isNamedHere: (source, one) => {
      const {target} = one;
      const family = FAMILIES[source.language];
      switch (family) {
        case 'jvm':
          return areaOf(source, one) !== null;
        case 'ecmascript': {
          const name = packageNamed(withoutQuery(target));
          return (
            areaOfPackage.has(name) ||
            (!listed.has(name) && hasName(family, firstOf(target)))
          );
        }
        // Their own packages are named by the whole path of a module, or by a namespace, which no folder tells.
        case 'go':
        case 'csharp':
          return false;
        case 'html':
        case 'python':
        case 'rust':
        case 'zig':
          return hasName(family, firstOf(target));
        default:
          return assertNever(family, 'family of languages');
      }
    },
  };
}

/** The first name in an import. */
function firstOf(target: string): string {
  const [first = ''] = target.split(/[/.:\s]/, 1);
  return first;
}

/** Tells whether an import in Java or Kotlin could lead to a file here. */
function jvmReach(
  files: Sources['files'],
  declaredPackages: ReadonlyMap<string, string>
): (language: 'java' | 'kotlin', target: string) => boolean {
  const declared = new Set(declaredPackages.values());
  const someUndeclared = [...files.values()].some(
    ({path, language}) =>
      FAMILIES[language] === 'jvm' &&
      !declaredPackages.has(path) &&
      !path.endsWith(KOTLIN_SCRIPT)
  );
  const folderEnds = new Set(
    [...(someUndeclared ? foldersOf(files.keys()) : [])].flatMap(folder => {
      const names = folder.split('/');
      return [names.slice(-1).join('/'), names.slice(-2).join('/')];
    })
  );
  return (language, target) => {
    const parts = target.split('.').map(part => part.trim());
    // An import begins with the whole name of the package that what it names is declared in.
    const isDeclared = parts.some((_, at) =>
      declared.has(parts.slice(0, at + 1).join('.'))
    );
    if (isDeclared || !someUndeclared) return isDeclared;
    return language === 'java'
      ? !JAVA_PLATFORM.test(target) &&
          folderEnds.has(parts.slice(0, 2).join('/'))
      : // Its folders need not be named as its packages are, so they rule nothing out.
        !KOTLIN_PLATFORM.test(target);
  };
}

export interface Unfound {
  readonly file: string;
  readonly area: string;
}

export function unfollowedIn(
  unfound: readonly Unfound[],
  imports: FileLinks,
  canBeTest: (file: string) => boolean
): UnfollowedImports {
  const found = [...unfound];
  for (const [file, imported] of imports) {
    for (const to of imported) {
      // `from app import orders` leads to `app/__init__.py`, and may mean `app/orders.py`.
      if (PYTHON_PACKAGE_FILE.test(to)) {
        found.push({file, area: AREAS.inPythonPackage(posix.dirname(to))});
      }
    }
  }
  const byArea = (some: readonly Unfound[]): Unfollowed => {
    const into = new Map<string, number>();
    const from = new Map<string, Map<string, number>>();
    for (const {file, area} of some) {
      into.set(area, (into.get(area) ?? 0) + 1);
      const own = from.get(file) ?? new Map<string, number>();
      from.set(file, own.set(area, (own.get(area) ?? 0) + 1));
    }
    return {into, from};
  };
  return {
    all: byArea(found),
    tests: byArea(found.filter(({file}) => canBeTest(file))),
  };
}

/** Those of `files` that each area holds. */
export function heldByArea(
  {areas}: Areas,
  files: readonly string[]
): ReadonlyMap<string, readonly string[]> {
  const held = new Map<string, string[]>();
  for (const file of files) {
    for (const area of areas.get(file) ?? []) push(held, area, file);
  }
  return held;
}

/** Whether a file of `files` shares its Java or Kotlin package with one outside them. */
function isPackageSplit(
  {areas, areaSizes}: Areas,
  file: string,
  held: ReadonlyMap<string, readonly string[]>
): boolean {
  return (areas.get(file) ?? []).some(
    area =>
      area !== AREAS.family('jvm') &&
      (areaSizes.get(area) ?? 0) > (held.get(area)?.length ?? 0)
  );
}

/** The languages in which a file of `files` and one outside them can use each other with no import that can be followed. */
export function languagesInDoubt(
  graph: Sources & Areas,
  files: readonly string[],
  held: ReadonlyMap<string, readonly string[]>,
  by: keyof UnfollowedImports
): readonly CodeLanguage[] {
  const withoutImport =
    by === 'tests' ? TESTED_WITHOUT_IMPORT : USED_WITHOUT_IMPORT;
  const inDoubt = new Set<CodeLanguage>();
  for (const file of files) {
    const language = graph.files.get(file)?.language;
    if (language === undefined || inDoubt.has(language)) continue;
    // Java and Kotlin need no import within one package. A test in it is known by that, and hides nothing.
    const isSplit =
      by === 'all' &&
      FAMILIES[language] === 'jvm' &&
      isPackageSplit(graph, file, held);
    if (withoutImport.has(language) || isSplit) inDoubt.add(language);
  }
  return [...inDoubt].sort(compareText);
}

/** The words for those of `notRead` for which `holds` is true, each once. */
export function namesOf(
  notRead: readonly NotRead[],
  holds: (one: NotRead) => boolean
): readonly string[] {
  return [...new Set(notRead.filter(holds).map(({what}) => what))];
}
