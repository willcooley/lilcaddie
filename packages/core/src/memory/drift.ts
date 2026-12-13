import * as fs from 'node:fs';
import * as path from 'node:path';

import {asc, eq, inArray} from 'drizzle-orm';

import {isInside, type MemoryId} from '@lilcaddie/shared';

import {chunks} from '../codemap/codemap.js';
import {languageOf} from '../codemap/languages.js';
import {ignoredPaths} from '../orchestrator/worktree.js';
import {codeSymbols, events, indexedFiles, memories} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {IS_ACTIVE} from './memory.js';

/**
 * Notes that no longer match the code: which memories in force name a file
 * that is gone, or a symbol the code map does not define. It reads and never
 * writes: no event, no row, and the map is not refreshed. A note's text is an
 * agent's, so nothing here builds a command or a file path from it without
 * first holding it to the shapes below, and nothing here prints.
 */

export const MAX_DRIFTED_NOTES = 20;
export const MAX_GONE_SHOWN = 5;
/** Past this many notes in force the rest are not read; `checked` says how many were. */
export const MAX_NOTES_CHECKED = 50_000;
/** Past this many mapped files they are not compared with the disk, and the map's age is `unknown`. */
export const MAX_FILES_COMPARED = 20_000;

const PATH_SCOPE_PREFIX = 'path:';
const MAX_BACKTICKED_CHARS = 200;
const MIN_SYMBOL_CHARS = 3;

export interface NamedSymbol {
  readonly name: string;
  /** The first part of a dotted name: the last part is reported only when the map records members of this. */
  readonly owner: string | null;
}

export interface Named {
  /** The one file a `path:` scope without a wildcard ties the note to. */
  readonly tied: string | null;
  /** Paths with a folder, from the text, as written from the repository's root. */
  readonly paths: readonly string[];
  /** File names without a folder, of a language the code map reads. */
  readonly files: readonly string[];
  readonly symbols: readonly NamedSymbol[];
}

export interface Gone {
  /** `path`: not on disk. `file`: no mapped file has the name. `symbol`: the map defines none. */
  readonly what: 'path' | 'file' | 'symbol';
  readonly name: string;
}

export interface DriftedNote {
  readonly id: MemoryId;
  readonly key: string | null;
  readonly content: string;
  readonly gone: readonly Gone[];
  readonly goneTotal: number;
}

export interface DriftReport {
  readonly checked: number;
  readonly drifted: readonly DriftedNote[];
  readonly driftedTotal: number;
  /** `none`: never built, so only paths were checked. `behind`: mapped files differ on disk. `unknown`: too many files to compare. */
  readonly map: 'none' | 'behind' | 'current' | 'unknown';
  readonly mapBehind: number;
}

/**
 * Products whose names are written like a file. Without this a note that
 * says "needs Node.js 22" would name a file `Node.js` that no repository has.
 */
const PRODUCT_NAMES: ReadonlySet<string> = new Set([
  'alpine.js',
  'angular.js',
  'backbone.js',
  'bun.js',
  'chart.js',
  'd3.js',
  'deno.js',
  'discord.js',
  'ember.js',
  'express.js',
  'moment.js',
  'nest.js',
  'next.js',
  'node.js',
  'nuxt.js',
  'p5.js',
  'react.js',
  'solid.js',
  'three.js',
  'vue.js',
]);

/**
 * Endings of files the code map does not read. A dotted name between
 * backticks that ends in one (`config.yaml`) is a file, not a member of
 * something called `config`.
 */
const DATA_FILE_ENDINGS: ReadonlySet<string> = new Set([
  'cfg',
  'conf',
  'css',
  'csv',
  'env',
  'ini',
  'jpg',
  'json',
  'lock',
  'log',
  'map',
  'md',
  'pdf',
  'png',
  'scss',
  'sh',
  'sql',
  'svg',
  'toml',
  'txt',
  'wasm',
  'xml',
  'yaml',
  'yml',
  'zip',
]);

const TOKEN_BREAK = /[\s`'"<>|,;(){}]+/;
const TRAILING_PUNCTUATION = /[.:!?…]+$/;
const LINE_SUFFIX = /(?::\d+){1,2}$|#L\d+$/;
const WEB_ADDRESS = /:\/\/|^www\./i;
const DRIVE_LETTER = /^[A-Za-z]:/;
const PATH_SEGMENT = /^[\w.@+[\]-]+$/;
const FILE_NAME = /^[\w@+-][\w.@+-]*$/;
const ONLY_DOTS = /^\.+$/;
const GLOB_CHARACTERS = /[*?[\]{}!]/;
const BACKTICKED = new RegExp(`\`([^\`\\n]{1,${MAX_BACKTICKED_CHARS}})\``, 'g');
const SINGLE_NAME = /^([A-Za-z_][A-Za-z0-9_]*)(\(\))?$/;
const DOTTED_NAME =
  /^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)(?:\(\))?$/;
const LOWER_THEN_CAPITAL = /[a-z0-9][A-Z]/;

/** A path from the repository's root, in parts, or null when it is not one this check follows. */
function rootedPath(written: string): string | null {
  let candidate = written;
  while (candidate.startsWith('./')) candidate = candidate.slice(2);
  while (candidate.endsWith('/')) candidate = candidate.slice(0, -1);
  if (
    candidate === '' ||
    candidate.startsWith('/') ||
    candidate.startsWith('~') ||
    DRIVE_LETTER.test(candidate)
  ) {
    return null;
  }
  const parts = candidate.split('/');
  for (const part of parts) {
    if (part === '' || ONLY_DOTS.test(part)) return null;
    if (!PATH_SEGMENT.test(part)) return null;
  }
  return parts.join('/');
}

function tiedFile(scope: string): string | null {
  if (!scope.startsWith(PATH_SCOPE_PREFIX)) return null;
  const glob = scope.slice(PATH_SCOPE_PREFIX.length);
  if (GLOB_CHARACTERS.test(glob)) return null;
  return rootedPath(glob);
}

function isBareFileName(token: string): boolean {
  return (
    FILE_NAME.test(token) &&
    token.indexOf('.') > 0 &&
    languageOf(token) !== null &&
    !PRODUCT_NAMES.has(token.toLowerCase())
  );
}

/** Whether a part of a name could be a symbol at all: long enough, and not all capitals. */
function isNamePart(part: string): boolean {
  return part.length >= MIN_SYMBOL_CHARS && /[a-z]/.test(part);
}

function symbolIn(backticked: string): NamedSymbol | null {
  const single = SINGLE_NAME.exec(backticked);
  if (single !== null) {
    const name = single[1] ?? '';
    const called = single[2] !== undefined;
    const looksLikeCode =
      called || name.includes('_') || LOWER_THEN_CAPITAL.test(name);
    return isNamePart(name) && looksLikeCode ? {name, owner: null} : null;
  }
  const dotted = DOTTED_NAME.exec(backticked);
  if (dotted === null) return null;
  const owner = dotted[1] ?? '';
  const name = dotted[2] ?? '';
  if (!isNamePart(owner) || !isNamePart(name)) return null;
  if (languageOf(backticked) !== null) return null;
  if (DATA_FILE_ENDINGS.has(name.toLowerCase())) return null;
  return {name, owner};
}

/** What a note names, from its scope and its text alone. It looks nothing up. */
export function namedIn(scope: string, text: string): Named {
  const paths = new Set<string>();
  const files = new Set<string>();
  for (const raw of text.split(TOKEN_BREAK)) {
    if (raw === '' || WEB_ADDRESS.test(raw)) continue;
    const token = raw
      .replace(TRAILING_PUNCTUATION, '')
      .replace(LINE_SUFFIX, '')
      .replace(TRAILING_PUNCTUATION, '');
    if (token.includes('/')) {
      const rooted = rootedPath(token);
      if (rooted?.includes('/') === true) paths.add(rooted);
    } else if (isBareFileName(token)) {
      files.add(token);
    }
  }
  const symbols = new Map<string, NamedSymbol>();
  for (const match of text.matchAll(BACKTICKED)) {
    const symbol = symbolIn(match[1] ?? '');
    if (symbol === null) continue;
    symbols.set(`${symbol.owner ?? ''}.${symbol.name}`, symbol);
  }
  return {
    tied: tiedFile(scope),
    paths: [...paths],
    files: [...files],
    symbols: [...symbols.values()],
  };
}

interface NoteRow {
  readonly id: MemoryId;
  readonly key: string | null;
  readonly scope: string;
  readonly content: string;
}

interface MapState {
  readonly state: DriftReport['map'];
  readonly behind: number;
  /** The last part of every mapped file's path. */
  readonly fileNames: ReadonlySet<string>;
}

function differsOnDisk(
  root: string,
  file: {readonly path: string; readonly size: number; readonly mtimeMs: number}
): boolean {
  try {
    const stat = fs.statSync(path.join(root, file.path));
    return stat.size !== file.size || stat.mtimeMs !== file.mtimeMs;
  } catch {
    return true;
  }
}

function readMap(conn: Conn, root: string): MapState {
  const mapped = conn
    .select({
      path: indexedFiles.path,
      size: indexedFiles.size,
      mtimeMs: indexedFiles.mtimeMs,
    })
    .from(indexedFiles)
    .all();
  if (mapped.length === 0) {
    const built = conn
      .select({seq: events.seq})
      .from(events)
      .where(eq(events.kind, 'index.refreshed'))
      .limit(1)
      .get();
    if (built === undefined) {
      return {state: 'none', behind: 0, fileNames: new Set()};
    }
  }
  const fileNames = new Set(
    mapped.map(file => file.path.slice(file.path.lastIndexOf('/') + 1))
  );
  if (mapped.length > MAX_FILES_COMPARED) {
    return {state: 'unknown', behind: 0, fileNames};
  }
  const behind = mapped.filter(file => differsOnDisk(root, file)).length;
  return {state: behind === 0 ? 'current' : 'behind', behind, fileNames};
}

function definedSymbols(conn: Conn, names: readonly string[]): Set<string> {
  const defined = new Set<string>();
  for (const chunk of chunks(names)) {
    const found = conn
      .selectDistinct({name: codeSymbols.name})
      .from(codeSymbols)
      .where(inArray(codeSymbols.name, chunk))
      .all();
    for (const row of found) defined.add(row.name);
  }
  return defined;
}

/**
 * Which of these names the map records members of: at least one symbol has
 * it as its container. The map holds a class's methods and not an
 * interface's fields or an object's properties, so only for these does a
 * member the map lacks say anything.
 */
function ownersWithMembers(conn: Conn, owners: readonly string[]): Set<string> {
  const known = new Set<string>();
  for (const chunk of chunks(owners)) {
    const found = conn
      .selectDistinct({container: codeSymbols.container})
      .from(codeSymbols)
      .where(inArray(codeSymbols.container, chunk))
      .all();
    for (const row of found) {
      if (row.container !== null) known.add(row.container);
    }
  }
  return known;
}

/** The paths, of those given, that are neither on disk nor left out by the ignore rules. */
function missingPaths(root: string, paths: readonly string[]): Set<string> {
  const missing = paths.filter(file => {
    const absolute = path.resolve(root, file);
    return isInside(root, absolute) && !fs.existsSync(absolute);
  });
  const ignored = ignoredPaths(root, missing);
  return new Set(missing.filter(file => !ignored.has(file)));
}

/**
 * Every note in force, checked against the repository and the code map.
 * A path with a folder is asked of the disk; a file name without one and a
 * symbol are asked of the map, so with no map they are not checked at all.
 */
export function noteDrift(conn: Conn, root: string): DriftReport {
  const rows: NoteRow[] = conn
    .select({
      id: memories.id,
      key: memories.key,
      scope: memories.scope,
      content: memories.content,
    })
    .from(memories)
    .where(IS_ACTIVE)
    .orderBy(asc(memories.eventSeq), asc(memories.id))
    .limit(MAX_NOTES_CHECKED)
    .all();
  const map = readMap(conn, root);
  const atRoot = new Map<string, boolean>();
  const startsAtRoot = (file: string): boolean => {
    const first = file.slice(0, file.indexOf('/'));
    let known = atRoot.get(first);
    if (known === undefined) {
      known = fs.existsSync(path.join(root, first));
      atRoot.set(first, known);
    }
    return known;
  };
  const notes = rows.map(row => {
    const named = namedIn(row.scope, row.content);
    const paths = [
      ...(named.tied === null ? [] : [named.tied]),
      ...named.paths.filter(file => file !== named.tied && startsAtRoot(file)),
    ];
    return {row, named, paths};
  });
  const missing = missingPaths(root, [
    ...new Set(notes.flatMap(note => note.paths)),
  ]);
  const symbols =
    map.state === 'none' ? [] : notes.flatMap(note => note.named.symbols);
  const defined = definedSymbols(conn, [
    ...new Set(symbols.map(symbol => symbol.name)),
  ]);
  const owners = ownersWithMembers(conn, [
    ...new Set(symbols.flatMap(symbol => symbol.owner ?? [])),
  ]);
  const drifted: DriftedNote[] = [];
  let driftedTotal = 0;
  for (const {row, named, paths} of notes) {
    const gone: Gone[] = paths
      .filter(file => missing.has(file))
      .map(name => ({what: 'path', name}));
    if (map.state !== 'none') {
      for (const name of named.files) {
        if (!map.fileNames.has(name)) gone.push({what: 'file', name});
      }
      for (const symbol of named.symbols) {
        if (defined.has(symbol.name)) continue;
        if (symbol.owner === null) {
          gone.push({what: 'symbol', name: symbol.name});
        } else if (owners.has(symbol.owner)) {
          gone.push({what: 'symbol', name: `${symbol.owner}.${symbol.name}`});
        }
      }
    }
    if (gone.length === 0) continue;
    driftedTotal++;
    if (drifted.length < MAX_DRIFTED_NOTES) {
      drifted.push({
        id: row.id,
        key: row.key,
        content: row.content,
        gone: gone.slice(0, MAX_GONE_SHOWN),
        goneTotal: gone.length,
      });
    }
  }
  return {
    checked: rows.length,
    drifted,
    driftedTotal,
    map: map.state,
    mapBehind: map.behind,
  };
}
