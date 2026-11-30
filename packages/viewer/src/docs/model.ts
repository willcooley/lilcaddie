/**
 * The shape of looprig's user guide, and the few marks its text may carry.
 *
 * The guide is data: sections, each a list of topics, each a list of blocks.
 * Two things draw it — the viewer's Docs page (`src/web/docs_page.tsx`) and
 * the project's web page (`src/docs/site.ts` writes `site/docs.html`) — so
 * what it says is written once, in `src/docs/sections/`.
 *
 * Text is plain, with three marks and nothing else:
 *
 *   `code`              a command, a file, a field
 *   **strong**          the one phrase a paragraph turns on
 *   [words](#topic-id)  a link to another topic or section of the guide
 *   [words](https://…)  a link to somewhere else
 */

/** What a code block is written in. Shown beside it; nothing is highlighted. */
export const DOC_LANGUAGES = [
  'sh',
  'powershell',
  'json',
  'js',
  'toml',
  'markdown',
  'text',
] as const;
export type DocLanguage = (typeof DOC_LANGUAGES)[number];

/**
 * The definition files an example can be a whole one of. An example that
 * says so is parsed by the engine's own schema in the tests, so the guide
 * cannot show a loop that looprig would refuse.
 */
export const DOC_DEFINITIONS = ['loop', 'orchestrator'] as const;
export type DocDefinition = (typeof DOC_DEFINITIONS)[number];

export interface DocText {
  readonly kind: 'text';
  readonly text: string;
}

export interface DocNote {
  readonly kind: 'note';
  readonly text: string;
}

export interface DocCode {
  readonly kind: 'code';
  readonly language: DocLanguage;
  readonly code: string;
  /** What the block is: usually the file it would be saved as. */
  readonly label: string | null;
  /** The definition file this is a whole one of, if it is. */
  readonly definition: DocDefinition | null;
}

export interface DocList {
  readonly kind: 'list';
  /** Numbered: the order is the order to do things in. */
  readonly ordered: boolean;
  readonly items: readonly string[];
}

export interface DocTable {
  readonly kind: 'table';
  readonly head: readonly string[];
  readonly rows: ReadonlyArray<readonly string[]>;
}

export type DocBlock = DocText | DocNote | DocCode | DocList | DocTable;

export interface DocTopic {
  /** Unique in the whole guide: it is the topic's address. */
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly DocBlock[];
}

export interface DocSection {
  /** Unique in the whole guide, topics included. */
  readonly id: string;
  readonly title: string;
  /** One or two sentences: what the section is for. */
  readonly lead: string;
  readonly topics: readonly DocTopic[];
}

/** A paragraph. */
export function text(value: string): DocText {
  return {kind: 'text', text: value};
}

/** Something to know before going on: a limit, a warning, what is untested. */
export function note(value: string): DocNote {
  return {kind: 'note', text: value};
}

/** A code block, optionally labelled with the file it would be saved as. */
export function code(
  language: DocLanguage,
  value: string,
  label: string | null = null
): DocCode {
  return {kind: 'code', language, code: value, label, definition: null};
}

/** A whole definition file, as JSON. The tests parse it with the engine. */
export function definition(
  kind: DocDefinition,
  label: string,
  value: string
): DocCode {
  return {kind: 'code', language: 'json', code: value, label, definition: kind};
}

/** A bulleted list. */
export function bullets(...items: readonly string[]): DocList {
  return {kind: 'list', ordered: false, items};
}

/** A numbered list: steps, in order. */
export function steps(...items: readonly string[]): DocList {
  return {kind: 'list', ordered: true, items};
}

/** A table. Every row has as many cells as the head. */
export function table(
  head: readonly string[],
  ...rows: ReadonlyArray<readonly string[]>
): DocTable {
  return {kind: 'table', head, rows};
}

/** A topic. */
export function topic(
  id: string,
  title: string,
  ...blocks: readonly DocBlock[]
): DocTopic {
  return {id, title, blocks};
}

/** A stretch of text with one mark, or none. */
export type DocSpan =
  | {readonly kind: 'plain'; readonly text: string}
  | {readonly kind: 'code'; readonly text: string}
  | {readonly kind: 'strong'; readonly text: string}
  | {
      readonly kind: 'link';
      readonly text: string;
      /** The id of a topic or a section of the guide. */
      readonly topic: string;
    }
  | {
      readonly kind: 'link';
      readonly text: string;
      /** An address outside the guide. */
      readonly href: string;
    };

const MARK = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Splits marked text into spans. Text with no marks is one plain span. */
export function spans(value: string): DocSpan[] {
  const found: DocSpan[] = [];
  let at = 0;
  for (const match of value.matchAll(MARK)) {
    if (match.index > at) {
      found.push({kind: 'plain', text: value.slice(at, match.index)});
    }
    const [whole, coded, strong, words, target] = match;
    if (coded !== undefined) {
      found.push({kind: 'code', text: coded});
    } else if (strong !== undefined) {
      found.push({kind: 'strong', text: strong});
    } else if (words !== undefined && target !== undefined) {
      found.push(
        target.startsWith('#')
          ? {kind: 'link', text: words, topic: target.slice(1)}
          : {kind: 'link', text: words, href: target}
      );
    }
    at = match.index + whole.length;
  }
  if (at < value.length) found.push({kind: 'plain', text: value.slice(at)});
  return found;
}

/** Marked text with the marks taken out: what a search looks through. */
export function plain(value: string): string {
  return spans(value)
    .map(span => span.text)
    .join('');
}

/** Every piece of marked text in a block, in reading order. */
export function blockTexts(block: DocBlock): readonly string[] {
  switch (block.kind) {
    case 'text':
    case 'note':
      return [block.text];
    case 'code':
      return [];
    case 'list':
      return block.items;
    case 'table':
      return [...block.head, ...block.rows.flat()];
  }
}

/** Where a topic or a section is: the section it is in, and the topic if it is one. */
export interface DocPlace {
  readonly section: DocSection;
  readonly topic: DocTopic | null;
}

/** Finds a section or a topic by its id. */
export function findDoc(
  sections: readonly DocSection[],
  id: string
): DocPlace | null {
  for (const section of sections) {
    if (section.id === id) return {section, topic: null};
    const found = section.topics.find(candidate => candidate.id === id);
    if (found !== undefined) return {section, topic: found};
  }
  return null;
}

/**
 * The topics a search fits, by section: every word typed has to be somewhere
 * in the topic's title, text or code. An empty search fits everything.
 */
export function searchDocs(
  sections: readonly DocSection[],
  query: string
): DocSection[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...sections];
  return sections
    .map(section => ({
      ...section,
      topics: section.topics.filter(candidate => {
        const hay = [
          candidate.title,
          ...candidate.blocks.flatMap(block =>
            block.kind === 'code'
              ? [block.code, block.label ?? '']
              : blockTexts(block).map(plain)
          ),
        ]
          .join('\n')
          .toLowerCase();
        return words.every(word => hay.includes(word));
      }),
    }))
    .filter(section => section.topics.length > 0);
}
