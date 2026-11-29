/**
 * Reading the manifests that are not `package.json`, and the files that say
 * which folders of a workspace are its packages.
 *
 * None of this uses a TOML, YAML or XML parser. The profile needs a name and
 * a description, and a workspace's list of folders: a few fields that every
 * such file writes in one plain way. Each reader takes those fields where
 * they are written that way and reports nothing where they are not, so an
 * unusual file costs a package its name, never the profile.
 *
 * FAILURE DIRECTION: OPEN. A file that cannot be read, is too large, or
 * does not say what is looked for yields no facts.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {compileGlob, stripBom} from '@looprig/shared';

/** A larger manifest is not read: it names its package and nothing else. */
export const MAX_MANIFEST_BYTES = 512_000;
/**
 * A longer line is passed over. No name, description or folder pattern is
 * that long, and the patterns below are tried against every line of a file
 * a stranger may have written: on one line of thousands of spaces they take
 * seconds.
 */
const MAX_MANIFEST_LINE_CHARS = 2_000;
/** Folder patterns taken from one workspace definition (ENGINEERING.md D10). */
const MAX_WORKSPACE_PATTERNS = 200;

/** The file pnpm keeps its workspace's folders in, at the root. */
export const PNPM_WORKSPACE_FILE = 'pnpm-workspace.yaml';

/** What a manifest says about its package, as far as it could be read. */
export interface ManifestFacts {
  readonly name: string | null;
  readonly description: string | null;
  /** True when the manifest configures pytest, so `pytest` runs its tests. */
  readonly pytest: boolean;
}

const NO_FACTS: ManifestFacts = {name: null, description: null, pytest: false};

/**
 * A manifest's text, or null when it is absent, unreadable or too large.
 *
 * @param absolute The file's absolute path.
 */
export function readManifestText(absolute: string): string | null {
  try {
    if (fs.statSync(absolute).size > MAX_MANIFEST_BYTES) return null;
    return stripBom(fs.readFileSync(absolute, 'utf8'));
  } catch {
    // See FAILURE DIRECTION: a manifest that cannot be read says nothing.
    return null;
  }
}

const TOML_TABLE = /^\s*\[\s*([^[\]]+?)\s*\]\s*(?:#.*)?$/;
const TOML_BASIC_STRING =
  /^\s*([A-Za-z0-9_-]+)\s*=\s*"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$/;
const TOML_LITERAL_STRING = /^\s*([A-Za-z0-9_-]+)\s*=\s*'([^']*)'\s*(?:#.*)?$/;

/**
 * The tables of a TOML document, each with the keys written in it as one
 * string on one line. Everything else in the document is passed over.
 */
function tomlTables(text: string): Map<string, Map<string, string>> {
  const tables = new Map<string, Map<string, string>>();
  let current = new Map<string, string>();
  tables.set('', current);
  for (const line of text.split(/\r?\n/)) {
    if (line.length > MAX_MANIFEST_LINE_CHARS) continue;
    const table = TOML_TABLE.exec(line);
    if (table?.[1] !== undefined) {
      current = tables.get(table[1]) ?? new Map<string, string>();
      tables.set(table[1], current);
      continue;
    }
    const basic = TOML_BASIC_STRING.exec(line);
    if (basic?.[1] !== undefined && basic[2] !== undefined) {
      // The two escapes a name or a description is at all likely to hold.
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

/**
 * `xml` without the first `element` and what it holds. Found by position,
 * not by pattern: a manifest is a repository's file, and a pattern that
 * looked for the closing tag from every opening one took seconds on a file
 * made of opening tags.
 */
function withoutElement(xml: string, element: string): string {
  const from = xml.indexOf(`<${element}>`);
  if (from === -1) return xml;
  const close = `</${element}>`;
  const to = xml.indexOf(close, from);
  return to === -1 ? xml : xml.slice(0, from) + xml.slice(to + close.length);
}

/** An XML element's text, where it holds nothing but text. */
function xmlText(xml: string, element: string): string | null {
  const open = `<${element}>`;
  const from = xml.indexOf(open);
  if (from === -1) return null;
  const to = xml.indexOf(`</${element}>`, from);
  if (to === -1) return null;
  const text = xml.slice(from + open.length, to).trim();
  // Another element inside means this one does not hold only text.
  return text === '' || text.includes('<') ? null : text;
}

/**
 * Reads what a manifest that is not a `package.json` says about its package.
 *
 * @param ecosystem Which kind of manifest `absolute` is.
 */
export function readManifestFacts(
  ecosystem: 'rust' | 'go' | 'dotnet' | 'maven' | 'gradle' | 'zig' | 'python',
  absolute: string
): ManifestFacts {
  switch (ecosystem) {
    case 'dotnet':
      // A project is named after its file unless it says otherwise, and
      // nearly none says otherwise.
      return {...NO_FACTS, name: path.parse(absolute).name};
    case 'gradle':
    case 'zig':
      // Their names are set by code in the build file, not by a field.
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
      // The parent has an artifactId of its own, and it comes first.
      const own = withoutElement(text, 'parent');
      return {
        name: xmlText(own, 'artifactId'),
        description: xmlText(own, 'description'),
        pytest: false,
      };
    }
  }
}

/** Decides whether a folder is one of a workspace's packages. */
export type WorkspaceMember = (dir: string) => boolean;

/** The folder patterns under `packages:` in a `pnpm-workspace.yaml`. */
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
    const item = /^\s+-\s*(['"]?)(.+?)\1\s*(?:#.*)?$/.exec(line);
    if (item?.[2] !== undefined) patterns.push(item[2]);
  }
  return patterns;
}

/**
 * Which folders are packages of the workspace, as the repository itself
 * defines it: `workspaces` in the root `package.json`, and `packages` in
 * `pnpm-workspace.yaml`. A pattern that starts with `!` takes folders out.
 *
 * @param declared The root manifest's `workspaces`, already parsed.
 * @param pnpmWorkspace The text of `pnpm-workspace.yaml`, or null.
 * @returns null when neither defines a workspace: every manifest then counts.
 */
export function workspaceMembers(
  declared: readonly string[] | undefined,
  pnpmWorkspace: string | null
): WorkspaceMember | null {
  const patterns = [
    ...(declared ?? []),
    ...(pnpmWorkspace === null ? [] : pnpmPatterns(pnpmWorkspace)),
  ]
    .map(pattern => pattern.trim().replace(/\/+$/, ''))
    .filter(pattern => pattern !== '' && pattern !== '!')
    .slice(0, MAX_WORKSPACE_PATTERNS);
  const include = patterns
    .filter(pattern => !pattern.startsWith('!'))
    .map(pattern => compileGlob(pattern));
  if (include.length === 0) return null;
  const exclude = patterns
    .filter(pattern => pattern.startsWith('!'))
    .map(pattern => compileGlob(pattern.slice(1)));
  return dir =>
    include.some(pattern => pattern.test(dir)) &&
    !exclude.some(pattern => pattern.test(dir));
}
