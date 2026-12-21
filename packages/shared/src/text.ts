export function lf(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/** The most bytes UTF-8 takes for one character, so `n` characters never need more than `n` times this. */
export const MAX_UTF8_BYTES_PER_CHARACTER = 4;

/** How many characters `text` holds: a character past U+FFFF is two UTF-16 units, counted once. */
export function characterCount(text: string): number {
  const pairs = text.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0;
  return text.length - pairs;
}

export function stripBom(text: string): string {
  return text.startsWith('﻿') ? text.slice(1) : text;
}

/**
 * `text` without the run of characters at its end that `character`, a pattern
 * for one character, matches. A pattern such as `/\/+$/` does the same in time
 * that grows with the square of a run that is not at the end; this does not.
 */
export function withoutTrailing(text: string, character: RegExp): string {
  let end = text.length;
  while (end > 0 && character.test(text.charAt(end - 1))) end -= 1;
  return text.slice(0, end);
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const keep = Math.max(0, max - 32);
  return `${text.slice(0, keep)}\n… [truncated ${text.length - keep} chars]`;
}

export const LINE_BREAK_MARK = ' ↵ ';

export function oneLine(text: string): string {
  let out = '';
  for (const char of lf(text.trim())) {
    const code = char.codePointAt(0) ?? 0;
    if (LINE_BREAKS.has(code)) out += LINE_BREAK_MARK;
    else if (code === TAB || (code >= FIRST_PRINTABLE && code !== DELETE)) {
      out += char;
    }
  }
  return out;
}

const LINE_BREAKS: ReadonlySet<number> = new Set([
  0x0a, 0x0b, 0x0c, 0x85, 0x2028, 0x2029,
]);
const TAB = 0x09;
const FIRST_PRINTABLE = 0x20;
const DELETE = 0x7f;

export function quoted(text: string): string {
  return lf(text.trim())
    .split('\n')
    .map(line => `> ${oneLine(line)}`)
    .join('\n');
}

export function tailLines(text: string, count: number): string {
  const lines = lf(text).trimEnd().split('\n');
  if (lines.length <= count) return lines.join('\n');
  return `… (${lines.length - count} earlier lines)\n${lines
    .slice(-count)
    .join('\n')}`;
}

/**
 * The first `limit` items, separated by commas, then " and N more" for the
 * rest; empty for an empty list, whatever `total` says. A caller that holds
 * only some of the items passes how many there are in all as `total`, so the
 * ones it does not hold are counted too.
 */
export function namedFew(
  items: readonly string[],
  limit: number,
  total = items.length
): string {
  if (items.length === 0) return '';
  const shown = items.slice(0, limit);
  const more = total - shown.length;
  return more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ');
}

export function firstLine(text: string, max = 160): string {
  return (text.split('\n')[0] ?? '').slice(0, max);
}
