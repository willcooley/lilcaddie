import * as fs from 'node:fs';
import * as path from 'node:path';

import {z} from 'zod';

import {
  braceExpansions,
  compileGlob,
  stripBom,
  withoutTrailing,
} from '@lilcaddie/shared';

export const MAX_MANIFEST_BYTES = 512_000;
const MAX_MANIFEST_LINE_CHARS = 2_000;
const MAX_WORKSPACE_PATTERNS = 200;
/** How long the patterns of a workspace may be together, each written out for every way through its `{a,b}` groups. */
const MAX_WORKSPACE_PATTERN_CHARS = 100_000;
/** The work that all patterns together may cost for one folder. */
const MAX_WORK_PER_FOLDER = 40_000;
const MAX_KEPT_DEPENDENCIES = 2_000;

export const PNPM_WORKSPACE_FILE = 'pnpm-workspace.yaml';

export interface ManifestFacts {
  readonly name: string | null;
  readonly description: string | null;
  readonly pytest: boolean;
}

const NO_FACTS: ManifestFacts = {name: null, description: null, pytest: false};

export function readManifestText(absolute: string): string | null {
  try {
    const found = fs.statSync(absolute);
    // The size of a device or a pipe says nothing about how much would be read from it.
    if (!found.isFile() || found.size > MAX_MANIFEST_BYTES) return null;
    return stripBom(fs.readFileSync(absolute, 'utf8'));
  } catch {
    return null;
  }
}

const dependencyListSchema = z
  .record(z.string(), z.unknown())
  .optional()
  .catch(undefined);
const dependencyListsSchema = z.looseObject({
  dependencies: dependencyListSchema,
  devDependencies: dependencyListSchema,
  peerDependencies: dependencyListSchema,
  optionalDependencies: dependencyListSchema,
});

/** How a package.json says that a dependency comes from a folder and not from a registry. */
const FROM_FOLDER = /^(?:(?:file|link|portal|workspace):|(?:\.{1,2}|~)?\/)/;

/** What a package.json holds, or null where it cannot be read as JSON. */
function readPackageJson(absolute: string): unknown {
  const text = readManifestText(absolute);
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Callers show what they do not find as not known: an import in doubt, a tool that was not seen.
    return null;
  }
}

/** The `scripts` of a package.json, without an entry that is no text. */
export const scriptsSchema = z
  .record(z.string(), z.unknown())
  .transform(scripts =>
    Object.fromEntries(
      Object.entries(scripts).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string'
      )
    )
  );
const withScriptsSchema = z.looseObject({scripts: scriptsSchema});

/** The scripts of a package.json by their names: none where it cannot be read. */
export function readScripts(absolute: string): ReadonlyMap<string, string> {
  const manifest = withScriptsSchema.safeParse(readPackageJson(absolute));
  return new Map(manifest.success ? Object.entries(manifest.data.scripts) : []);
}

interface KeptDependencies {
  readonly size: number;
  readonly mtimeMs: number;
  readonly names: readonly string[];
}

const keptDependencies = new Map<string, KeptDependencies>();

/**
 * The names of the dependencies a package.json lists, without those that come from a folder: none where it cannot be
 * read, or is no manifest. They are kept while the size and the time of the file stay the same.
 */
export function readDependencyNames(absolute: string): readonly string[] {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(absolute);
  } catch {
    keptDependencies.delete(absolute);
    return [];
  }
  const {size, mtimeMs} = stat;
  const known = keptDependencies.get(absolute);
  if (known?.size === size && known.mtimeMs === mtimeMs) return known.names;
  const names = dependencyNamesIn(absolute);
  if (known === undefined && keptDependencies.size >= MAX_KEPT_DEPENDENCIES) {
    // The one that was put in first.
    for (const oldest of keptDependencies.keys()) {
      keptDependencies.delete(oldest);
      break;
    }
  }
  keptDependencies.set(absolute, {size, mtimeMs, names});
  return names;
}

function dependencyNamesIn(absolute: string): string[] {
  const lists = dependencyListsSchema.safeParse(readPackageJson(absolute));
  if (!lists.success) return [];
  const {
    dependencies,
    devDependencies,
    peerDependencies,
    optionalDependencies,
  } = lists.data;
  const listed = [
    dependencies,
    devDependencies,
    peerDependencies,
    optionalDependencies,
  ].flatMap(list => Object.entries(list ?? {}));
  const fromFolder = new Set(
    listed
      .filter(([, from]) => typeof from !== 'string' || FROM_FOLDER.test(from))
      .map(([name]) => name)
  );
  return [...new Set(listed.map(([name]) => name))].filter(
    name => !fromFolder.has(name)
  );
}

const TOML_TABLE = /^\s*\[([^[\]]+)\]\s*(?:#.*)?$/;
const TOML_BASIC_STRING =
  /^\s*([A-Za-z0-9_-]+)\s*=\s*"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$/;
const TOML_LITERAL_STRING = /^\s*([A-Za-z0-9_-]+)\s*=\s*'([^']*)'\s*(?:#.*)?$/;

function tomlTables(text: string): Map<string, Map<string, string>> {
  const tables = new Map<string, Map<string, string>>();
  let current = new Map<string, string>();
  tables.set('', current);
  for (const line of text.split(/\r?\n/)) {
    if (line.length > MAX_MANIFEST_LINE_CHARS) continue;
    const table = TOML_TABLE.exec(line)?.[1]?.trim();
    if (table !== undefined) {
      current = tables.get(table) ?? new Map<string, string>();
      tables.set(table, current);
      continue;
    }
    const basic = TOML_BASIC_STRING.exec(line);
    if (basic?.[1] !== undefined && basic[2] !== undefined) {
      current.set(
        basic[1],
        basic[2].replaceAll('\\"', '"').replaceAll('\\\\', '\\')
      );
      continue;
    }
    const literal = TOML_LITERAL_STRING.exec(line);
    if (literal?.[1] !== undefined && literal[2] !== undefined) {
      current.set(literal[1], literal[2]);
    }
  }
  return tables;
}

function fromToml(
  tables: ReadonlyMap<string, ReadonlyMap<string, string>>,
  names: readonly string[]
): Pick<ManifestFacts, 'name' | 'description'> {
  for (const name of names) {
    const table = tables.get(name);
    if (table?.has('name') === true) {
      return {
        name: table.get('name') ?? null,
        description: table.get('description') ?? null,
      };
    }
  }
  return {name: null, description: null};
}

function withoutElement(xml: string, element: string): string {
  const from = xml.indexOf(`<${element}>`);
  if (from === -1) return xml;
  const close = `</${element}>`;
  const to = xml.indexOf(close, from);
  return to === -1 ? xml : xml.slice(0, from) + xml.slice(to + close.length);
}

function xmlText(xml: string, element: string): string | null {
  const open = `<${element}>`;
  const from = xml.indexOf(open);
  if (from === -1) return null;
  const to = xml.indexOf(`</${element}>`, from);
  if (to === -1) return null;
  const text = xml.slice(from + open.length, to).trim();
  return text === '' || text.includes('<') ? null : text;
}

export function readManifestFacts(
  ecosystem: 'rust' | 'go' | 'dotnet' | 'maven' | 'gradle' | 'zig' | 'python',
  absolute: string
): ManifestFacts {
  switch (ecosystem) {
    case 'dotnet':
      return {...NO_FACTS, name: path.parse(absolute).name};
    case 'gradle':
    case 'zig':
      return NO_FACTS;
    case 'rust':
    case 'go':
    case 'maven':
    case 'python':
      break;
  }
  const text = readManifestText(absolute);
  if (text === null) return NO_FACTS;
  switch (ecosystem) {
    case 'rust':
      return {...fromToml(tomlTables(text), ['package']), pytest: false};
    case 'python': {
      const tables = tomlTables(text);
      return {
        ...fromToml(tables, ['project', 'tool.poetry']),
        pytest: [...tables.keys()].some(
          table => table === 'tool.pytest' || table.startsWith('tool.pytest.')
        ),
      };
    }
    case 'go':
      return {
        ...NO_FACTS,
        name: /^module\s+(\S+)/m.exec(text)?.[1] ?? null,
      };
    case 'maven': {
      const own = withoutElement(text, 'parent');
      return {
        name: xmlText(own, 'artifactId'),
        description: xmlText(own, 'description'),
        pytest: false,
      };
    }
  }
}

export type WorkspaceMember = (dir: string) => boolean;

const LIST_ITEM_START = /^\s+-\s*(?=\S)/;
/** What a regular expression takes for the end of a line, without the `\n` that the lines were split at. */
const LINE_ENDS = ['\r', '\u2028', '\u2029'] as const;

/**
 * The text of an item of a YAML list, without its quotes and a comment, or null where the line holds none. One pattern
 * for the whole line takes time that grows with the cube of a run of spaces.
 */
function listItem(line: string): string | null {
  const from = LIST_ITEM_START.exec(line)?.[0].length;
  if (from === undefined) return null;
  const commentsFrom =
    Math.max(...LINE_ENDS.map(end => line.lastIndexOf(end))) + 1;
  const isOneLine = (text: string): boolean =>
    !LINE_ENDS.some(end => text.includes(end));

  const quote = line.charAt(from);
  if (quote === '"' || quote === "'") {
    const afterValue = /\s*(?:$|#)/y;
    let close = line.indexOf(quote, from + 2);
    while (close !== -1) {
      afterValue.lastIndex = close + 1;
      const isClosed =
        afterValue.test(line) &&
        (afterValue.lastIndex === line.length ||
          afterValue.lastIndex > commentsFrom);
      if (isClosed) {
        const quoted = line.slice(from + 1, close);
        if (isOneLine(quoted)) return quoted;
        break;
      }
      close = line.indexOf(quote, close + 1);
    }
  }

  const comment = line.indexOf('#', Math.max(from + 1, commentsFrom));
  const plain = line
    .slice(from, comment === -1 ? line.length : comment)
    .trimEnd();
  return isOneLine(plain) ? plain : null;
}

function pnpmPatterns(text: string): string[] {
  const patterns: string[] = [];
  let inPackages = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.length > MAX_MANIFEST_LINE_CHARS) continue;
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    if (/^\S/.test(line)) {
      inPackages = /^packages\s*:\s*(?:#.*)?$/.test(line);
      continue;
    }
    if (!inPackages) continue;
    const item = listItem(line);
    if (item !== null) patterns.push(item);
  }
  return patterns;
}

/** The first patterns that are no longer together than they may be, each once. */
function boundedPatterns(patterns: readonly string[]): string[] {
  let left = MAX_WORKSPACE_PATTERN_CHARS;
  const bounded: string[] = [];
  for (const pattern of new Set(patterns)) {
    for (const written of braceExpansions(pattern)) left -= written.length;
    if (left < 0) break;
    bounded.push(pattern);
  }
  return bounded;
}

/** Whether a folder is of the declared workspace. A pattern past what they may cost together counts for nothing. */
export function workspaceMembers(
  declared: readonly string[] | undefined,
  pnpmWorkspace: string | null
): WorkspaceMember | null {
  const listed = [
    ...(declared ?? []),
    ...(pnpmWorkspace === null ? [] : pnpmPatterns(pnpmWorkspace)),
  ]
    .map(pattern => withoutTrailing(pattern.trim(), /\//))
    .filter(pattern => pattern !== '' && pattern !== '!')
    .slice(0, MAX_WORKSPACE_PATTERNS);
  const patterns = boundedPatterns(listed);
  const include = patterns
    .filter(pattern => !pattern.startsWith('!'))
    .map(pattern => compileGlob(pattern));
  if (include.length === 0) return null;
  const exclude = patterns
    .filter(pattern => pattern.startsWith('!'))
    .map(pattern => compileGlob(pattern.slice(1)));
  return dir => {
    const work = {left: MAX_WORK_PER_FOLDER};
    return (
      include.some(pattern => pattern.test(dir, work)) &&
      !exclude.some(pattern => pattern.test(dir, work))
    );
  };
}
