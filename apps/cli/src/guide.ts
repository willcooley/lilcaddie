import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

export interface GuideSection {
  readonly title: string;
  readonly trail: readonly string[];
  readonly body: string;
}

export interface GuideCommand {
  readonly name: string;
  readonly usage: string;
  readonly summary: string;
}

export interface GuideAnswer {
  readonly sections: readonly GuideSection[];
  readonly commands: readonly GuideCommand[];
}

const MAX_SECTIONS = 3;
const MAX_COMMANDS = 4;
const DEEPEST_HEADING = 4;
const MAX_QUESTION_CHARS = 400;

const COMMON = new Set(
  `a about after all an and any are as at be but by can do does for from get
   have how i if in into is it its lilcaddie me my of on or should so than that
   the their them then there these this to up use using want was what when
   where which who why will with would you your`.split(/\s+/)
);

function stem(word: string): string {
  let root = word;
  if (root.length > 5 && root.endsWith('ing')) root = root.slice(0, -3);
  else if (root.length > 4 && root.endsWith('ed')) root = root.slice(0, -2);
  else if (root.length > 4 && /(ss|x|ch|sh)es$/.test(root)) {
    root = root.slice(0, -2);
  } else if (root.length > 3 && root.endsWith('s') && !root.endsWith('ss')) {
    root = root.slice(0, -1);
  }
  return root.length > 3 && root.endsWith('e') ? root.slice(0, -1) : root;
}

export function subjectWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter(word => word.length > 1 && !COMMON.has(word))
    .map(stem);
}

export function parseGuide(markdown: string): GuideSection[] {
  const sections: GuideSection[] = [];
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
    for (let index = 0; index < open.length; index++) open[index] ??= '';
  }
  close();
  return sections;
}

interface Scored<T> {
  readonly item: T;
  readonly score: number;
  readonly matched: number;
}

function counts(words: readonly string[]): Map<string, number> {
  const seen = new Map<string, number>();
  for (const word of words) seen.set(word, (seen.get(word) ?? 0) + 1);
  return seen;
}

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

const GUIDE_LOCATIONS = ['./guide.md', '../../../docs/GUIDE.md'] as const;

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
