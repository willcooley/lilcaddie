/**
 * looprig's guide, searched: what `looprig ask` answers from.
 *
 * The guide is the README, cut at its headings. A question is answered by
 * finding the sections and the commands whose words it shares, the rarer
 * the word the more it counts. Nothing here asks a model anything, and
 * nothing leaves the machine: the same question gets the same answer, and
 * the answer is the guide's own text, not a paraphrase of it.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

/** One section of the guide: a heading and what is under it. */
export interface GuideSection {
  readonly title: string;
  /** The headings above it, outermost first. */
  readonly trail: readonly string[];
  /** Its text, as written, up to the next heading. */
  readonly body: string;
}

/** A command, as the guide's search knows it. */
export interface GuideCommand {
  readonly name: string;
  readonly usage: string;
  readonly summary: string;
}

export interface GuideAnswer {
  /** The sections that fit the question, the best first. Empty when none does. */
  readonly sections: readonly GuideSection[];
  /** The commands that fit it, the best first. */
  readonly commands: readonly GuideCommand[];
}

/** Sections and commands an answer holds at most (ENGINEERING.md D10). */
const MAX_SECTIONS = 3;
const MAX_COMMANDS = 4;
/** The deepest heading that starts a section of its own. */
const DEEPEST_HEADING = 4;
/** A question longer than this is cut: it is a question, not a document. */
const MAX_QUESTION_CHARS = 400;

/** Words that are in every question and say nothing about its subject. */
const COMMON = new Set(
  `a about after all an and any are as at be but by can do does for from get
   have how i if in into is it its looprig me my of on or should so than that
   the their them then there these this to up use using want was what when
   where which who why will with would you your`.split(/\s+/)
);

/**
 * A word reduced to what its other forms share, so that `gates`, `gate` and
 * `gated` agree. The result is a key to compare by, not a word to show.
 */
function stem(word: string): string {
  let root = word;
  if (root.length > 5 && root.endsWith('ing')) root = root.slice(0, -3);
  else if (root.length > 4 && root.endsWith('ed')) root = root.slice(0, -2);
  else if (root.length > 4 && /(ss|x|ch|sh)es$/.test(root)) {
    root = root.slice(0, -2);
  } else if (root.length > 3 && root.endsWith('s') && !root.endsWith('ss')) {
    root = root.slice(0, -1);
  }
  // `gate` and `gat(ed)`, `merge` and `merg(ing)`: the final e goes too.
  return root.length > 3 && root.endsWith('e') ? root.slice(0, -1) : root;
}

/** The words of a text that say what it is about, each in its shared form. */
export function subjectWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter(word => word.length > 1 && !COMMON.has(word))
    .map(stem);
}

/**
 * Cuts a Markdown document into its sections. A heading inside a code block
 * is not a heading. A section with nothing under it is left out.
 */
export function parseGuide(markdown: string): GuideSection[] {
  const sections: GuideSection[] = [];
  /** The headings the current line is under, by level. */
  const open: string[] = [];
  let title: string | null = null;
  let trail: string[] = [];
  let body: string[] = [];
  let fenced = false;
  const close = (): void => {
    const text = body.join('\n').trim();
    if (title !== null && text !== '')
      sections.push({title, trail, body: text});
    body = [];
  };
  for (const line of markdown.replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    const level = heading?.[1]?.length ?? 0;
    if (heading === null || level > DEEPEST_HEADING) {
      body.push(line);
      continue;
    }
    close();
    open.length = level - 1;
    trail = open.filter(name => name !== '');
    title = heading[2] ?? '';
    open[level - 1] = title;
    // A level skipped on the way down leaves a hole, not a heading.
    for (let index = 0; index < open.length; index++) open[index] ??= '';
  }
  close();
  return sections;
}

interface Scored<T> {
  readonly item: T;
  readonly score: number;
  /** How many of the question's words it has at all. */
  readonly matched: number;
}

/** How often each word occurs in a list of words. */
function counts(words: readonly string[]): Map<string, number> {
  const seen = new Map<string, number>();
  for (const word of words) seen.set(word, (seen.get(word) ?? 0) + 1);
  return seen;
}

/**
 * Scores each item against the question's words. A word found in the part
 * that names the item counts several times one found in the rest, and a word
 * few items have counts for more than one most of them have.
 */
function rank<T>(
  items: readonly T[],
  wanted: readonly string[],
  parts: (item: T) => {readonly name: string; readonly rest: string}
): Array<Scored<T>> {
  const indexed = items.map(item => {
    const {name, rest} = parts(item);
    return {
      item,
      name: counts(subjectWords(name)),
      rest: counts(subjectWords(rest)),
    };
  });
  const scored = indexed.map(entry => {
    let score = 0;
    let matched = 0;
    for (const word of new Set(wanted)) {
      const inName = entry.name.get(word) ?? 0;
      const inRest = entry.rest.get(word) ?? 0;
      if (inName + inRest === 0) continue;
      matched++;
      const having = indexed.filter(
        other => other.name.has(word) || other.rest.has(word)
      ).length;
      const rarity = Math.log(1 + indexed.length / having);
      score += rarity * ((inName > 0 ? 4 : 0) + Math.log(1 + inRest));
    }
    return {item: entry.item, score, matched};
  });
  return scored
    .filter(entry => entry.matched > 0)
    .sort((a, b) =>
      a.matched === b.matched ? b.score - a.score : b.matched - a.matched
    );
}

/**
 * Finds what in the guide fits a question.
 *
 * A section is offered only when it has at least half of the question's
 * subject words; fewer, and it is about something else that happens to share
 * a word. Nothing fitting is an answer too: an empty one.
 */
export function searchGuide(
  sections: readonly GuideSection[],
  commands: readonly GuideCommand[],
  question: string
): GuideAnswer {
  const wanted = [
    ...new Set(subjectWords(question.slice(0, MAX_QUESTION_CHARS))),
  ];
  if (wanted.length === 0) return {sections: [], commands: []};
  const enough = Math.ceil(wanted.length / 2);
  return {
    sections: rank(sections, wanted, section => ({
      name: `${section.title} ${section.trail.join(' ')}`,
      rest: section.body,
    }))
      .filter(entry => entry.matched >= enough)
      .slice(0, MAX_SECTIONS)
      .map(entry => entry.item),
    commands: rank(commands, wanted, command => ({
      name: command.name,
      rest: `${command.usage} ${command.summary}`,
    }))
      .filter(entry => entry.matched >= enough)
      .slice(0, MAX_COMMANDS)
      .map(entry => entry.item),
  };
}

/**
 * A section's text with its tables cut down to the rows a question is
 * about. A reference table has a row for everything; the reader asked about
 * one thing. A table none of whose rows fit is left whole.
 */
export function focusOn(body: string, question: string): string {
  const wanted = new Set(subjectWords(question.slice(0, MAX_QUESTION_CHARS)));
  const enough = Math.max(1, Math.ceil(wanted.size / 2));
  const fits = (row: string): boolean =>
    new Set(subjectWords(row).filter(word => wanted.has(word))).size >= enough;
  const lines = body.split('\n');
  const kept: string[] = [];
  for (let at = 0; at < lines.length;) {
    if (!(lines[at] ?? '').startsWith('|')) {
      kept.push(lines[at] ?? '');
      at++;
      continue;
    }
    let end = at;
    while (end < lines.length && (lines[end] ?? '').startsWith('|')) end++;
    // The first two lines of a table are its header and the rule under it.
    const rows = lines.slice(at + 2, end);
    const fitting = rows.filter(fits);
    kept.push(
      ...lines.slice(at, at + 2),
      ...(fitting.length === 0 ? rows : fitting)
    );
    at = end;
  }
  return kept.join('\n');
}

/**
 * Where the guide may be, relative to this file: `guide.md` beside the
 * bundled command line, or the README of the clone this is run from.
 */
const GUIDE_LOCATIONS = ['./guide.md', '../../../README.md'] as const;

/**
 * The guide's text, or null when this installation has none.
 *
 * @param directory Where this program's files are. Only tests pass it.
 */
export function readGuide(
  directory: string = path.dirname(fileURLToPath(import.meta.url))
): string | null {
  for (const location of GUIDE_LOCATIONS) {
    try {
      return fs.readFileSync(path.resolve(directory, location), 'utf8');
    } catch {
      // Not there: try the next place.
    }
  }
  return null;
}
