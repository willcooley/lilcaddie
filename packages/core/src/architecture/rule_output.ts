import * as path from 'node:path';
import {stripVTControlCharacters} from 'node:util';

import {lf, toPosix} from '@lilcaddie/shared';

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

const BRACKETED = /\[([^[\]\s]{1,200})\]/g;
/** The number after a path, as `a.ts:12` or `a.ts(12,5)`. */
const LINE_NUMBER = /:(\d{1,9})(?!\w)|\((\d{1,9}),\d{1,9}\)/;
/** A line of output that begins with a place in the file named above it. */
const LINE_AND_COLUMN = /^\s*(\d{1,9}):\d{1,9}\s/;
/** A line of source code that a command shows beside its message. */
const CODE_FRAME = /^\s*\d{1,9}\s*[|│]/;
const TASK = /^[\w:-]{1,100}:(?=\s|$)/;
const BEFORE_PATH = /[[("'`<]/g;
const ABSOLUTE = /^(?:\/|[A-Za-z]:\/)/;
const FILE_NAME = /[^/]\.[A-Za-z]\w{0,9}$/;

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

function fileFinder(
  files: ReadonlySet<string>
): (written: string, home: KnownPackage | null) => Meant {
  // Every way to write a file from some folder above it; null where two files are written so.
  const byEnding = new Map<string, string | null>();
  for (const file of files) {
    for (const ending of endingsOf(file))
      byEnding.set(ending, byEnding.has(ending) ? null : file);
  }
  const find = (written: string, home: KnownPackage | null): Meant => {
    const posix = path.posix.normalize(toPosix(written));
    const looksNamed = FILE_NAME.test(posix);
    if (ABSOLUTE.test(posix)) {
      const file = endingsOf(posix).find(ending => files.has(ending));
      return {named: looksNamed, file: file ?? null};
    }
    if (home !== null) {
      const inside = path.posix.join(home.dir, posix);
      if (files.has(inside)) return {named: true, file: inside};
    }
    if (files.has(posix)) return {named: true, file: posix};
    const ending = home === null ? byEnding.get(posix) : undefined;
    return {named: ending !== undefined || looksNamed, file: ending ?? null};
  };
  const known = new Map<string, Meant>();
  return (written, home) => {
    const key = `${home?.dir ?? ''}\n${written}`;
    const meant = known.get(key) ?? find(written, home);
    known.set(key, meant);
    return meant;
  };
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
 * either of two files is no place.
 */
export function brokenRules(
  output: string,
  known: {
    readonly rules: ReadonlySet<string>;
    readonly files: ReadonlySet<string>;
    readonly packages: readonly KnownPackage[];
  }
): readonly BrokenRule[] {
  const fileMeant = fileFinder(known.files);
  const packages = new Map(known.packages.map(one => [one.name, one]));
  const broken = new Map<string, BrokenRule>();
  const add = (rules: readonly string[], place: Place): void => {
    for (const rule of rules) {
      const key = `${rule}\n${place.file ?? ''}\n${place.line ?? ''}`;
      if (!broken.has(key)) broken.set(key, {rule, ...place});
    }
  };

  const placeIn = (text: string, home: KnownPackage | null): Place | null => {
    for (const word of text.split(/\s+/)) {
      const number = LINE_NUMBER.exec(word.slice(0, MAX_PATH_CHARS));
      if (number === null) continue;
      const written = word.slice(0, number.index);
      const starts = [
        0,
        ...[...written.matchAll(BEFORE_PATH)]
          .slice(0, MAX_PATH_STARTS)
          .map(one => one.index + 1),
      ];
      const meant = starts.map(start => fileMeant(written.slice(start), home));
      const found = meant.find(one => one.file !== null);
      if (found !== undefined)
        return {file: found.file, line: Number(number[1] ?? number[2])};
      if (meant.some(one => one.named)) return NO_PLACE;
    }
    return null;
  };

  const readings = new Map<string, Reading>();
  for (const whole of lf(stripVTControlCharacters(output)).split('\n')) {
    const home = packages.get(whole.split(':', 1)[0] ?? '') ?? null;
    const line =
      home === null
        ? whole
        : whole.slice(home.name.length + 1).replace(TASK, '');
    const reading = readings.get(home?.name ?? '') ?? {
      above: null,
      waiting: [],
    };
    readings.set(home?.name ?? '', reading);

    if (line.trim() === '') {
      add(reading.waiting, NO_PLACE);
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
        ? placeIn(line, home)
        : reading.above === null
          ? NO_PLACE
          : {file: reading.above, line: Number(under)};
    if (rules.length > 0) {
      add(reading.waiting, NO_PLACE);
      reading.waiting = place === null ? rules : [];
      if (place !== null) add(rules, place);
    } else if (place !== null) {
      add(reading.waiting, place);
      reading.waiting = [];
    } else if (line.length <= MAX_PATH_CHARS) {
      const heading = fileMeant(line.trim(), home);
      if (heading.named) reading.above = heading.file;
    }
  }
  for (const reading of readings.values()) add(reading.waiting, NO_PLACE);
  return [...broken.values()];
}
