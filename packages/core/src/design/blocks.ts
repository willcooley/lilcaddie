import type {Note, Problem} from './design.js';

/** YAML of a design file, with the line of the file its first line is. */
export interface YamlBlock {
  readonly text: string;
  readonly firstLine: number;
}

export interface DesignText {
  readonly blocks: readonly YamlBlock[];
  readonly problems: readonly Problem[];
  readonly notes: readonly Note[];
}

interface Heading {
  readonly title: string;
  readonly line: number;
}

/** The format's sections in its order, each with the other names it goes by. */
const SECTIONS: ReadonlyArray<readonly [string, ...string[]]> = [
  ['Overview', 'Brand & Style'],
  ['Colors'],
  ['Typography'],
  ['Layout', 'Layout & Spacing'],
  ['Elevation & Depth', 'Elevation'],
  ['Shapes'],
  ['Motion & Micro-interaction', 'Motion & Micro-interactions', 'Motion'],
  ['Voice & Content Strategy'],
  ['Components'],
  ["Do's and Don'ts"],
];

const FRONT_MATTER = '---';
const HEADING = /^##[ \t]+(\S.*)$/;
/** Takes all the marks or none, so that a long run of them is tried once. */
const FENCE = /^([\s>]*)(`{3,}(?!`)|~{3,}(?!~))(.*)$/;
const YAML_WORD = /^ya?ml$/i;

function sectionOf(title: string): number {
  const wanted = title.toLowerCase();
  return SECTIONS.findIndex(names =>
    names.some(name => name.toLowerCase() === wanted)
  );
}

function headingFindings(headings: readonly Heading[]): {
  readonly problems: readonly Problem[];
  readonly notes: readonly Note[];
} {
  const problems: Problem[] = [];
  const notes: Note[] = [];
  const seen = new Map<string, Heading>();
  let furthest = -1;
  let before = '';
  for (const heading of headings) {
    const place = sectionOf(heading.title);
    const canonical = SECTIONS[place]?.[0] ?? heading.title;
    const earlier = seen.get(canonical.toLowerCase());
    if (earlier !== undefined) {
      problems.push({
        rule: 'design/twice',
        line: heading.line,
        about: heading.title,
        message: `The section is there already, on line ${earlier.line}. Join the two.`,
      });
      continue;
    }
    seen.set(canonical.toLowerCase(), heading);
    if (place === -1) continue;
    if (place < furthest) {
      notes.push({
        rule: 'design/order',
        line: heading.line,
        about: heading.title,
        message: `The format has this section before "${before}".`,
      });
      continue;
    }
    furthest = place;
    before = heading.title;
  }
  return {problems, notes};
}

/** The line that closes a fence opened with `marks`, or -1. */
function fenceEnd(
  lines: readonly string[],
  from: number,
  marks: string
): number {
  for (let index = from; index < lines.length; index++) {
    const closing = (lines[index] ?? '').replace(/^[\s>]*/, '').trimEnd();
    if (
      closing.length >= marks.length &&
      closing === marks.charAt(0).repeat(closing.length)
    ) {
      return index;
    }
  }
  return -1;
}

/** Finds the YAML of a design file: the front matter, and every fenced `yaml` block. */
export function blocksOf(text: string): DesignText {
  const lines = text.split('\n');
  const blocks: YamlBlock[] = [];
  const problems: Problem[] = [];
  const headings: Heading[] = [];
  const unreadable = (line: number, message: string): void => {
    problems.push({rule: 'design/unreadable', line, about: '', message});
  };
  let at = 0;
  if (lines[0] === FRONT_MATTER) {
    const end = lines.indexOf(FRONT_MATTER, 1);
    if (end === -1) {
      unreadable(
        1,
        'The front matter begins here and never ends. End it with a line that holds only ---.'
      );
      return {blocks, problems, notes: []};
    }
    blocks.push({text: lines.slice(1, end).join('\n'), firstLine: 2});
    at = end + 1;
  }
  while (at < lines.length) {
    const line = lines[at] ?? '';
    const heading = HEADING.exec(line);
    if (heading !== null) {
      const title = (heading[1] ?? '').replace(/[ \t]#+[ \t]*$/, '').trim();
      headings.push({title, line: at + 1});
    }
    const fence = FENCE.exec(line);
    if (fence === null) {
      at += 1;
      continue;
    }
    const [, indent = '', marks = '', info = ''] = fence;
    const language = info.trim().split(/\s/)[0] ?? '';
    const end = fenceEnd(lines, at + 1, marks);
    if (YAML_WORD.test(language)) {
      if (end === -1) {
        unreadable(at + 1, 'This block of YAML never ends. Close it with ```.');
        break;
      }
      if (indent !== '' || language !== 'yaml') {
        unreadable(
          at + 1,
          'A block of tokens begins with ```yaml, in small letters and at the very start of the line. Written otherwise, other tools pass over it.'
        );
      } else {
        blocks.push({
          text: lines.slice(at + 1, end).join('\n'),
          firstLine: at + 2,
        });
      }
    }
    at = end === -1 ? lines.length : end + 1;
  }
  const found = headingFindings(headings);
  return {
    blocks,
    problems: [...problems, ...found.problems],
    notes: found.notes,
  };
}
