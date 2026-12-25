export const MARKDOWN_SPAN_KINDS = [
  'text',
  'code',
  'strong',
  'emphasis',
  'link',
] as const;
export type MarkdownSpanKind = (typeof MARKDOWN_SPAN_KINDS)[number];

export interface MarkdownSpan {
  readonly kind: MarkdownSpanKind;
  readonly text: string;
  readonly href: string | null;
}

export interface MarkdownItem {
  readonly marker: string;
  readonly depth: number;
  readonly text: string;
}

export type MarkdownBlock =
  | {readonly kind: 'heading'; readonly level: number; readonly text: string}
  | {readonly kind: 'paragraph'; readonly text: string}
  | {readonly kind: 'quote'; readonly text: string}
  | {readonly kind: 'code'; readonly language: string; readonly code: string}
  | {readonly kind: 'list'; readonly items: readonly MarkdownItem[]}
  | {
      readonly kind: 'table';
      readonly head: readonly string[];
      readonly rows: ReadonlyArray<readonly string[]>;
    }
  | {readonly kind: 'rule'};

const MAX_LIST_DEPTH = 4;
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/;
const HEADING = /^ {0,3}(#{1,6})\s(.*)$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>\s?(.*)$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_RULE = /^\s*(?:\|\s*)?:?-+:?\s*(?:\|\s*:?-+:?\s*)*(?:\|\s*)?$/;
const TASK = /^\[([ xX])\]\s+(.*)$/;
const SPAN =
  /`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\[([^[\]\n]+)\]\(([^)\s]{1,2000})\)|(?<![\w*])\*([^*\n]+)\*(?![\w*])|(?<![\w_])_([^_\n]+)_(?![\w_])/g;
const WEB_ADDRESS = /^https?:\/\//i;

function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return inner
    .split(/(?<!\\)\|/)
    .map(cell => cell.trim().replaceAll('\\|', '|'));
}

/** A heading's words, without the number signs that may close it. */
function headingText(rest: string): string {
  const text = rest.trim();
  let end = text.length;
  while (text.charAt(end - 1) === '#') end -= 1;
  return text.slice(0, end).trimEnd();
}

function startsBlock(line: string, next: string | undefined): boolean {
  return (
    line.trim() === '' ||
    FENCE.test(line) ||
    HEADING.test(line) ||
    RULE.test(line) ||
    QUOTE.test(line) ||
    ITEM.test(line) ||
    (line.includes('|') && next !== undefined && TABLE_RULE.test(next))
  );
}

/** Splits one Markdown document into the blocks the reader draws. */
export function markdownBlocks(text: string): MarkdownBlock[] {
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let at = 0;
  const line = (index: number): string => lines[index] ?? '';
  while (at < lines.length) {
    const current = line(at);
    if (current.trim() === '') {
      at++;
      continue;
    }
    const fence = FENCE.exec(current);
    if (fence !== null) {
      const mark = fence[1] ?? '```';
      const code: string[] = [];
      at++;
      while (at < lines.length && !line(at).trimStart().startsWith(mark)) {
        code.push(line(at));
        at++;
      }
      at++;
      blocks.push({
        kind: 'code',
        language: fence[2] ?? '',
        code: code.join('\n'),
      });
      continue;
    }
    const heading = HEADING.exec(current);
    if (heading !== null) {
      blocks.push({
        kind: 'heading',
        level: (heading[1] ?? '#').length,
        text: headingText(heading[2] ?? ''),
      });
      at++;
      continue;
    }
    if (RULE.test(current)) {
      blocks.push({kind: 'rule'});
      at++;
      continue;
    }
    if (
      current.includes('|') &&
      TABLE_RULE.test(line(at + 1)) &&
      at + 1 < lines.length
    ) {
      const head = cells(current);
      const rows: string[][] = [];
      at += 2;
      while (at < lines.length && line(at).includes('|')) {
        rows.push(cells(line(at)));
        at++;
      }
      blocks.push({kind: 'table', head, rows});
      continue;
    }
    if (QUOTE.test(current)) {
      const quoted: string[] = [];
      while (at < lines.length && QUOTE.test(line(at))) {
        quoted.push(QUOTE.exec(line(at))?.[1] ?? '');
        at++;
      }
      blocks.push({kind: 'quote', text: quoted.join(' ').trim()});
      continue;
    }
    const first = ITEM.exec(current);
    if (first !== null) {
      const base = (first[1] ?? '').length;
      const items: MarkdownItem[] = [];
      while (at < lines.length) {
        const item = ITEM.exec(line(at));
        if (item !== null) {
          const task = TASK.exec(item[3] ?? '');
          const bullet = /^\d/.test(item[2] ?? '') ? (item[2] ?? '') : '•';
          items.push({
            marker: task === null ? bullet : task[1] === ' ' ? '☐' : '☑',
            depth: Math.min(
              MAX_LIST_DEPTH,
              Math.max(0, Math.floor(((item[1] ?? '').length - base) / 2))
            ),
            text: task === null ? (item[3] ?? '') : (task[2] ?? ''),
          });
          at++;
          continue;
        }
        const last = items.at(-1);
        if (line(at).trim() === '') {
          if (ITEM.test(line(at + 1))) {
            at++;
            continue;
          }
          break;
        }
        if (last === undefined || !/^\s/.test(line(at))) break;
        items[items.length - 1] = {
          ...last,
          text: `${last.text} ${line(at).trim()}`,
        };
        at++;
      }
      blocks.push({kind: 'list', items});
      continue;
    }
    const prose: string[] = [current.trim()];
    at++;
    while (at < lines.length && !startsBlock(line(at), lines[at + 1])) {
      prose.push(line(at).trim());
      at++;
    }
    blocks.push({kind: 'paragraph', text: prose.join(' ')});
  }
  return blocks;
}

/** Splits a line of Markdown into plain text, code, bold, italic and links. */
export function markdownSpans(text: string): MarkdownSpan[] {
  const spans: MarkdownSpan[] = [];
  const plain = (words: string): void => {
    if (words !== '') spans.push({kind: 'text', text: words, href: null});
  };
  let from = 0;
  for (const match of text.matchAll(SPAN)) {
    plain(text.slice(from, match.index));
    from = match.index + match[0].length;
    const [, code, strong, strongToo, label, address, emphasis, emphasisToo] =
      match;
    if (code !== undefined) {
      spans.push({kind: 'code', text: code, href: null});
    } else if (label !== undefined && address !== undefined) {
      spans.push(
        WEB_ADDRESS.test(address)
          ? {kind: 'link', text: label, href: address}
          : {kind: 'text', text: label, href: null}
      );
    } else if (strong !== undefined || strongToo !== undefined) {
      spans.push({kind: 'strong', text: strong ?? strongToo ?? '', href: null});
    } else {
      spans.push({
        kind: 'emphasis',
        text: emphasis ?? emphasisToo ?? '',
        href: null,
      });
    }
  }
  plain(text.slice(from));
  return spans;
}
