import * as path from 'node:path';
import {stripVTControlCharacters} from 'node:util';

import {lf, toPosix, withoutTrailing} from '@lilcaddie/shared';

import type {Rule} from './rules.js';

/** A rule that a command's output says is broken; without a file where the output does not say which one. */
export interface BrokenRule {
  readonly rule: string;
  readonly file: string | null;
  readonly line: number | null;
}

interface KnownPackage {
  readonly name: string;
  readonly dir: string;
}

const MAX_PATH_CHARS = 1_000;
/** The most brackets and quotes before a path that are tried as where it begins. */
const MAX_PATH_STARTS = 10;
/** The most spaces in a path that are looked for in the output. */
const MAX_PATH_SPACES = 20;
/** Past this length pnpm writes only the end of a folder, after `...`. */
const PNPM_PREFIX_CHARS = 40;
const PNPM_CUT = '...';

const BRACKETED = /\[([^[\]\s]{1,200})\]/g;
/** The number after a path, as `a.ts:12` or `a.ts(12,5)`. */
const LINE_NUMBER = /:(\d{1,9})(?!\w)|\((\d{1,9}),\d{1,9}\)/;
/** A line of output that begins with a place in the file named above it. */
const LINE_AND_COLUMN = /^\s*(\d{1,9}):\d{1,9}\s/;
/** A line of source code that a command shows beside its message. */
const CODE_FRAME = /^\s*\d{1,9}\s*[|│]/;
const TASK = /^[\w:-]{1,100}:(?=\s|$)/;
/** How pnpm begins each line of a package's script: `packages/core lint: …`. */
const FOLDER_AND_SCRIPT = /^(.{1,1000}?) \S{1,100}:(?=\s|$)/;
/** How npm and pnpm begin the output of a package's script: `> name@version script`. Either may be left empty. */
const SCRIPT_HEADER = /^> ([^\s@]*|@[^\s@]+)@(?:\d+\.\d+\.\d+\S*)? \S/;
/** How npm begins it for a package without a version, which it does not name. */
const UNNAMED_HEADER = /^> \S+$/;
const SCRIPT_LINE = '> ';
/** How Yarn begins each line of a package's script: `[@acme/core]: …`. */
const NAME_IN_BRACKETS = /^\[([^\s[\]]{1,214})\]:(?=\s|$)/;
const PACKAGE_NAME = /^(?:@[a-z\d._~-]+\/)?[a-z\d._~-]+$/;
/** The brackets and quotes a path can stand in. */
const OPENERS = '[("\'`<';
const BEFORE_PATH = new RegExp(`[${OPENERS}]`, 'g');
/** Where a second path begins, as in `see ../a.ts`, which is no folder named `see ..`. */
const RELATIVE_START = / \.{1,2}\//;
/** Stands for the repository's root, whose own path may hold spaces. No path holds this character. */
const AT_ROOT = '\0';
/** Begins what stands for the folder of a package that is not known: only a whole path has a place in its output. */
const UNKNOWN_FOLDER = '\0unknown:';
/** Stands for the folder of a package the output does not name: a path has a place where only one file can be meant. */
const UNNAMED_FOLDER = '\0unnamed';
const ABSOLUTE = /^(?:\/|[A-Za-z]:\/)/;
const DRIVE = /^[A-Za-z]:/;
const ROOT_FOLDER = '.';
const FILE_NAME = /[^/]\.[A-Za-z]\w{0,9}$/;
const WORD_CHARS = String.raw`\p{L}\p{N}_`;
const WORD_CHAR = `[${WORD_CHARS}]`;
/**
 * A word that can be the name of a check, with the mark before it that parts it from the name of a plugin, as in
 * `typescript/no-any` and `typescript(no-any)`, and what follows it where it is only a part of a path.
 */
const CHECK_WORD = new RegExp(
  String.raw`([/(]?)([${WORD_CHARS}-]+)(?=([./]${WORD_CHAR})?)`,
  'gu'
);
/** A check that is written as the id of a rule in brackets. */
const BRACKETED_ID = /^\[(.+)\]$/;

interface Place {
  readonly file: string | null;
  readonly line: number | null;
}

const NO_PLACE: Place = {file: null, line: null};

/** Which indexed file a path in the output means. `named` is false for text that is no path at all. */
interface Meant {
  readonly named: boolean;
  readonly file: string | null;
}

/** What follows each separator of a path, longest first. */
function endingsOf(file: string): readonly string[] {
  return [...file.matchAll(/\//g)].map(one => file.slice(one.index + 1));
}

/** A text as the source of a regular expression that matches it alone. */
function literalOf(text: string): string {
  return text.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&');
}

/** Writes each path under `root` in a line as `AT_ROOT` and the rest of it, with forward slashes. */
function rootMarker(root: string): (line: string) => string {
  const folder = withoutTrailing(toPosix(root), /\//);
  // The folder is escaped, and nothing in the pattern repeats.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  const paths = new RegExp(
    String.raw`(?<![^\s${OPENERS}])${literalOf(folder)}/`,
    DRIVE.test(folder) ? 'gi' : 'g'
  );
  return line => toPosix(line).replace(paths, AT_ROOT);
}

/** How pnpm writes a package's folder at the start of a line. */
function pnpmPrefix(dir: string): string {
  if (dir.length <= PNPM_PREFIX_CHARS) return dir;
  const end = dir.slice(PNPM_CUT.length - PNPM_PREFIX_CHARS);
  return `${PNPM_CUT}${end.slice(Math.max(0, end.indexOf('/')))}`;
}

/** The folder of each package by the way the output writes the package. One written like another is not known. */
function foldersBy(
  packages: readonly KnownPackage[],
  writtenAs: (one: KnownPackage) => string
): ReadonlyMap<string, string> {
  const folders = new Map<string, string>();
  for (const one of packages) {
    const written = writtenAs(one);
    const same = folders.get(written) ?? one.dir;
    folders.set(
      written,
      same === one.dir ? one.dir : `${UNKNOWN_FOLDER}${written}`
    );
  }
  return folders;
}

/**
 * Finds the file a path means. `home` is the folder it is written against, or what stands for one; null where the output
 * does not say.
 */
function fileFinder(
  files: ReadonlySet<string>
): (written: string, home: string | null) => Meant {
  // Every way to write a file from some folder above it; null where two files are written so.
  const byEnding = new Map<string, string | null>();
  for (const file of files) {
    for (const ending of endingsOf(file))
      byEnding.set(ending, byEnding.has(ending) ? null : file);
  }
  const find = (written: string, home: string | null): Meant => {
    const atRoot = written.startsWith(AT_ROOT);
    const posix = path.posix.normalize(
      atRoot ? written.slice(AT_ROOT.length) : written
    );
    const looksNamed = FILE_NAME.test(posix);
    const nowhere =
      ABSOLUTE.test(posix) || home?.startsWith(UNKNOWN_FOLDER) === true;
    if (!atRoot && nowhere) return {named: looksNamed, file: null};
    const inFolder = !atRoot && home !== null && home !== UNNAMED_FOLDER;
    const file = inFolder ? path.posix.join(home, posix) : posix;
    if (files.has(file)) {
      const eitherOfTwo =
        !atRoot && home === UNNAMED_FOLDER && byEnding.has(posix);
      return {named: true, file: eitherOfTwo ? null : file};
    }
    // Some tools write a path from the root even where they run in a package. One outside `home` could be either.
    if (inFolder && posix.startsWith(`${home}/`) && files.has(posix))
      return {named: true, file: posix};
    const ending = atRoot || inFolder ? undefined : byEnding.get(posix);
    return {named: ending !== undefined || looksNamed, file: ending ?? null};
  };
  const known = new Map<string, Meant>();
  return (written, home) => {
    const key = `${home ?? ''}\n${written}`;
    const meant = known.get(key) ?? find(written, home);
    known.set(key, meant);
    return meant;
  };
}

/** Adds `rule` to those found by `name`, in whatever letter case the output writes it. */
function addName(
  rulesBy: Map<string, string[]>,
  name: string,
  rule: string
): void {
  const key = name.toLowerCase();
  const rules = rulesBy.get(key);
  if (rules === undefined) rulesBy.set(key, [rule]);
  else rules.push(rule);
}

/**
 * The ids of the rules that a command's output names, in any form and letter case and with or without a place: by the
 * id as a whole word, for those among `rules`, or by a check that the text of one of `written` gives. The name of a
 * check counts with any plugin before it; one that is written with a plugin counts only with one. The rules that
 * `brokenRules` gives are among them.
 */
export function namedRules(
  output: string,
  rules: ReadonlySet<string>,
  written: ReadonlyArray<Pick<Rule, 'id' | 'checks'>> = []
): readonly string[] {
  const byId = new Map<string, string[]>();
  const byCheck = new Map<string, string[]>();
  const byPluginCheck = new Map<string, string[]>();
  for (const id of rules) addName(byId, id, id);
  for (const {id, checks = []} of written) {
    for (const check of checks) {
      const otherId = BRACKETED_ID.exec(check)?.[1];
      const name = check.slice(check.lastIndexOf('/') + 1);
      if (otherId !== undefined) addName(byId, otherId, id);
      else addName(name === check ? byCheck : byPluginCheck, name, id);
    }
  }

  const text = stripVTControlCharacters(output);
  const named = new Set<string>();
  const addAll = (found: readonly string[] = []): void => {
    for (const id of found) named.add(id);
  };
  if (byId.size > 0) {
    // The longest first: `D1.2` does not name `D1`.
    const ids = [...byId.keys()]
      .sort((one, other) => other.length - one.length)
      .map(literalOf);
    const whole = new RegExp(
      `(?<!${WORD_CHAR})(?:${ids.join('|')})(?!${WORD_CHAR})`,
      'giu'
    );
    for (const [id] of text.matchAll(whole)) addAll(byId.get(id.toLowerCase()));
  }
  if (byCheck.size + byPluginCheck.size > 0) {
    for (const [, before = '', word = '', restOfPath] of text.matchAll(
      CHECK_WORD
    )) {
      if (restOfPath !== undefined) continue;
      const name = word.toLowerCase();
      addAll(byCheck.get(name));
      if (before !== '') addAll(byPluginCheck.get(name));
    }
  }
  return [...named];
}

/** What has been read so far of one package's output, which other packages' lines may stand between. */
interface Reading {
  above: string | null;
  /** The rules of the last message, while no place has been found for them. */
  waiting: readonly string[];
}

/**
 * The rules of the project that a command's output names in square brackets, each with the place the output gives: on
 * the same line, on a line below the message, or as a line number under the name of the file. A path that could be
 * either of two files, that is outside `root`, or that is written against the folder of a package not among `packages`,
 * gives the rule without a file. A rule named with no path at all is broken only where the command `failed`.
 */
export function brokenRules(
  output: string,
  known: {
    readonly root: string;
    readonly failed: boolean;
    readonly rules: ReadonlySet<string>;
    readonly files: ReadonlySet<string>;
    readonly packages: readonly KnownPackage[];
  }
): readonly BrokenRule[] {
  const fileMeant = fileFinder(known.files);
  const markRoot = rootMarker(known.root);
  const foldersByName = foldersBy(known.packages, one => one.name);
  const foldersByPrefix = foldersBy(known.packages, one => pnpmPrefix(one.dir));
  let spaces = 0;
  for (const file of known.files)
    spaces = Math.max(spaces, file.split(' ').length - 1);
  spaces = Math.min(spaces, MAX_PATH_SPACES);
  const broken = new Map<string, BrokenRule>();
  const add = (rules: readonly string[], place: Place): void => {
    for (const rule of rules) {
      const key = `${rule}\n${place.file ?? ''}\n${place.line ?? ''}`;
      if (!broken.has(key)) broken.set(key, {rule, ...place});
    }
  };

  const addUnplaced = (rules: readonly string[]): void => {
    if (known.failed) add(rules, NO_PLACE);
  };

  /** What the paths under a script's header are written against; undefined for a line that is no header. */
  const homeUnder = (
    line: string,
    before: string,
    after: string
  ): string | null | undefined => {
    const name = SCRIPT_HEADER.exec(line)?.[1];
    if (name === undefined) {
      const isHeader =
        UNNAMED_HEADER.test(line) &&
        !before.startsWith(SCRIPT_LINE) &&
        after.startsWith(SCRIPT_LINE);
      return isHeader ? UNNAMED_FOLDER : undefined;
    }
    if (name === '') return UNNAMED_FOLDER;
    const folder = foldersByName.get(name) ?? `${UNKNOWN_FOLDER}${name}`;
    // The root's script often starts those of its packages, so its header does not say whose output follows.
    return folder === ROOT_FOLDER ? null : folder;
  };

  /**
   * What a line's paths are written against, and the line without the prefix that says so. `headerHome` is what the
   * header above it says.
   */
  const originOf = (
    whole: string,
    headerHome: string | null
  ): {readonly home: string | null; readonly line: string} => {
    const [bracketed = '', inside = ''] = NAME_IN_BRACKETS.exec(whole) ?? [];
    if (bracketed !== '' && !known.rules.has(inside)) {
      const home =
        foldersByName.get(inside) ??
        (PACKAGE_NAME.test(inside) ? `${UNKNOWN_FOLDER}${inside}` : undefined);
      if (home !== undefined)
        return {home, line: whole.slice(bracketed.length)};
    }
    const name = whole.split(':', 1)[0] ?? '';
    const dir = foldersByName.get(name);
    if (dir !== undefined)
      return {home: dir, line: whole.slice(name.length + 1).replace(TASK, '')};
    const [prefix = '', folder = ''] = FOLDER_AND_SCRIPT.exec(whole) ?? [];
    const home = foldersByPrefix.get(folder);
    return home === undefined
      ? {home: headerHome, line: whole}
      : {home, line: whole.slice(prefix.length)};
  };

  /** What a text means as a path, read from its start and from each bracket or quote in it. */
  const meantBy = (written: string, home: string | null): readonly Meant[] =>
    [
      0,
      ...[...written.matchAll(BEFORE_PATH)]
        .slice(0, MAX_PATH_STARTS)
        .map(one => one.index + 1),
    ].map(start => fileMeant(written.slice(start), home));

  const placeIn = (text: string, home: string | null): Place | null => {
    const words = text.split(/\s+/);
    for (const [index, word] of words.entries()) {
      const number = LINE_NUMBER.exec(word.slice(0, MAX_PATH_CHARS));
      if (number === null) continue;
      const written = word.slice(0, number.index);
      // The longest first: `my app/a.ts` is not `app/a.ts`.
      for (let before = Math.min(index, spaces); before >= 0; before -= 1) {
        const spaced = [...words.slice(index - before, index), written].join(
          ' '
        );
        if (spaced.length > MAX_PATH_CHARS || RELATIVE_START.test(spaced))
          continue;
        const found = meantBy(spaced, home).find(one => one.file !== null);
        if (found !== undefined)
          return {file: found.file, line: Number(number[1] ?? number[2])};
      }
      if (meantBy(written, home).some(one => one.named)) return NO_PLACE;
    }
    return null;
  };

  const readings = new Map<string, Reading>();
  const lines = lf(stripVTControlCharacters(output)).split('\n');
  let headerHome: string | null = null;
  for (const [index, whole] of lines.entries()) {
    const header = homeUnder(
      whole,
      lines[index - 1] ?? '',
      lines[index + 1] ?? ''
    );
    if (header !== undefined) {
      headerHome = header;
      continue;
    }
    const {home, line} = originOf(whole, headerHome);
    const reading = readings.get(home ?? '') ?? {above: null, waiting: []};
    readings.set(home ?? '', reading);

    if (line.trim() === '') {
      addUnplaced(reading.waiting);
      reading.waiting = [];
      reading.above = null;
      continue;
    }
    if (CODE_FRAME.test(line)) continue;
    const rules = [...line.matchAll(BRACKETED)]
      .map(match => match[1] ?? '')
      .filter(id => known.rules.has(id));
    const under = LINE_AND_COLUMN.exec(line)?.[1];
    const place =
      under === undefined
        ? placeIn(markRoot(line), home)
        : reading.above === null
          ? NO_PLACE
          : {file: reading.above, line: Number(under)};
    if (rules.length > 0) {
      addUnplaced(reading.waiting);
      reading.waiting = place === null ? rules : [];
      if (place !== null) add(rules, place);
    } else if (place !== null) {
      add(reading.waiting, place);
      reading.waiting = [];
    } else if (line.length <= MAX_PATH_CHARS) {
      const heading = fileMeant(markRoot(line).trim(), home);
      if (heading.named) reading.above = heading.file;
    }
  }
  for (const reading of readings.values()) addUnplaced(reading.waiting);
  return [...broken.values()];
}
