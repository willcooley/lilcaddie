import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  LilCaddieError,
  errorChain,
  errorCode,
  leadsOutside,
  truncate,
} from '@lilcaddie/shared';

import {
  DESIGN_FILE,
  type Design,
  type DesignFinding,
  type Note,
  type Problem,
} from './design.js';
import type {DesignFormat} from './css.js';
import {judgeDesign} from './judge.js';
import {readDesign} from './read.js';
import {tailwindClashes} from './tailwind.js';

const BYTES_PER_KB = 1024;
const MAX_DESIGN_KB = 256;
/** The most findings of each kind a check gives, the first in the file; the rest are counted. */
export const MAX_DESIGN_FINDINGS = 100;
const MAX_ABOUT_CHARS = 200;

export interface DesignCheck {
  readonly pass: boolean;
  readonly problems: readonly Problem[];
  readonly notes: readonly Note[];
  /** How many more there are than are given. */
  readonly moreProblems: number;
  readonly moreNotes: number;
  /** The theme, where it could be read; it may have problems all the same. */
  readonly design: Design | null;
}

/** The first findings of a file, in its order, each naming what it is about in few words. */
function firstOf<Rule extends string>(
  findings: ReadonlyArray<DesignFinding<Rule>>
): ReadonlyArray<DesignFinding<Rule>> {
  return [...findings]
    .sort((one, other) => (one.line ?? 0) - (other.line ?? 0))
    .slice(0, MAX_DESIGN_FINDINGS)
    .map(one => ({...one, about: truncate(one.about, MAX_ABOUT_CHARS)}));
}

function answer(
  design: Design | null,
  problems: readonly Problem[],
  notes: readonly Note[]
): DesignCheck {
  return {
    pass: problems.length === 0,
    problems: firstOf(problems),
    notes: firstOf(notes),
    moreProblems: Math.max(0, problems.length - MAX_DESIGN_FINDINGS),
    moreNotes: Math.max(0, notes.length - MAX_DESIGN_FINDINGS),
    design,
  };
}

/** Reads and judges a theme. What cannot be read is not judged: its problems are given alone. */
export function checkDesign(
  text: string,
  format: DesignFormat = 'css'
): DesignCheck {
  const reading = readDesign(text);
  if (!reading.ok) return answer(null, reading.problems, reading.notes);
  const {design, notes} = reading;
  const judged = judgeDesign(design);
  const clashes = format === 'tailwind' ? tailwindClashes(design) : [];
  return answer(
    design,
    [...judged.problems, ...clashes],
    [...notes, ...judged.notes]
  );
}

function unreadable(message: string): DesignCheck {
  return answer(
    null,
    [{rule: 'design/unreadable', line: null, about: '', message}],
    []
  );
}

/** Reads and judges the theme in a file. Throws where there is no such file. */
export function checkDesignFile(
  file: string,
  format?: DesignFormat
): DesignCheck {
  const name = path.basename(file);
  let bytes: Buffer;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) return unreadable(`${name} is not an ordinary file.`);
    if (stat.size > MAX_DESIGN_KB * BYTES_PER_KB) {
      return unreadable(
        `${name} is larger than ${MAX_DESIGN_KB} KB. A theme is a short document: move what is not the theme out of it.`
      );
    }
    bytes = fs.readFileSync(file);
  } catch (error) {
    const absent = errorCode(error) === 'ENOENT';
    throw new LilCaddieError(
      absent
        ? `There is no ${name} in ${path.dirname(file)}.`
        : `${file} could not be read: ${errorChain(error)}`,
      {
        code: absent ? 'E_NOT_FOUND' : 'E_LILCADDIE',
        hint: absent
          ? `A site's theme is ${DESIGN_FILE} at the root of its repository. Give the path of another file to check that one.`
          : 'Check that the file can be opened.',
        cause: error,
      }
    );
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    return unreadable(`${name} is not saved as UTF-8 text. Save it as UTF-8.`);
  }
  return checkDesign(text, format);
}

function refuseOtherCase(root: string): void {
  let names: readonly string[];
  try {
    names = fs.readdirSync(root);
  } catch {
    // The reading of the file itself says what is wrong.
    return;
  }
  const other = names.find(
    name => name.toLowerCase() === DESIGN_FILE.toLowerCase()
  );
  if (other === undefined || names.includes(DESIGN_FILE)) return;
  throw new LilCaddieError(
    `The theme is called ${other}, and not ${DESIGN_FILE}.`,
    {
      code: 'E_NOT_FOUND',
      hint: `Rename it to ${DESIGN_FILE}: some computers tell the two apart and others do not.`,
    }
  );
}

/** The same for the theme of a repository, which has to be a file of its own and no link to one elsewhere. */
export function checkProjectDesign(
  root: string,
  format?: DesignFormat
): DesignCheck {
  refuseOtherCase(root);
  return leadsOutside(root, DESIGN_FILE)
    ? unreadable(`${DESIGN_FILE} leads outside the project.`)
    : checkDesignFile(path.join(root, DESIGN_FILE), format);
}
