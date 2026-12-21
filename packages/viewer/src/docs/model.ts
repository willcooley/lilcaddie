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

export const DOC_DEFINITIONS = [
  'loop',
  'orchestrator',
  'standards-profile',
  'standards-binding',
  'standards-pack',
  'standards-check',
] as const;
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
  readonly label: string | null;
  readonly definition: DocDefinition | null;
}

export interface DocList {
  readonly kind: 'list';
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
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly DocBlock[];
}

export interface DocSection {
  readonly id: string;
  readonly title: string;
  readonly lead: string;
  readonly topics: readonly DocTopic[];
}

export function text(value: string): DocText {
  return {kind: 'text', text: value};
}

export function note(value: string): DocNote {
  return {kind: 'note', text: value};
}

export function code(
  language: DocLanguage,
  value: string,
  label: string | null = null
): DocCode {
  return {kind: 'code', language, code: value, label, definition: null};
}

export function definition(
  kind: DocDefinition,
  label: string,
  value: string
): DocCode {
  return {kind: 'code', language: 'json', code: value, label, definition: kind};
}

export function bullets(...items: readonly string[]): DocList {
  return {kind: 'list', ordered: false, items};
}

export function steps(...items: readonly string[]): DocList {
  return {kind: 'list', ordered: true, items};
}

export function table(
  head: readonly string[],
  ...rows: ReadonlyArray<readonly string[]>
): DocTable {
  return {kind: 'table', head, rows};
}

export function topic(
  id: string,
  title: string,
  ...blocks: readonly DocBlock[]
): DocTopic {
  return {id, title, blocks};
}

export type DocSpan =
  | {readonly kind: 'plain'; readonly text: string}
  | {readonly kind: 'code'; readonly text: string}
  | {readonly kind: 'strong'; readonly text: string}
  | {
      readonly kind: 'link';
      readonly text: string;
      readonly topic: string;
    }
  | {
      readonly kind: 'link';
      readonly text: string;
      readonly href: string;
    };

const MARK = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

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

export function plain(value: string): string {
  return spans(value)
    .map(span => span.text)
    .join('');
}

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

export interface DocPlace {
  readonly section: DocSection;
  readonly topic: DocTopic | null;
}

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
