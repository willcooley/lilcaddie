/** Normalizes line endings to LF. Deterministic output depends on it. */
export function lf(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/**
 * Drops a leading byte-order mark. Editors and shells on Windows write one,
 * and `JSON.parse` refuses it.
 */
export function stripBom(text: string): string {
  return text.startsWith('﻿') ? text.slice(1) : text;
}

/** Bounds a string, marking how much was cut. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const keep = Math.max(0, max - 32);
  return `${text.slice(0, keep)}\n… [truncated ${text.length - keep} chars]`;
}

/** What stands where text put on one line had a line break. */
export const LINE_BREAK_MARK = ' ↵ ';

/**
 * Text someone else wrote, made fit to stand on one line of what an agent
 * is told: its line breaks shown as {@link LINE_BREAK_MARK}, its other
 * control characters dropped.
 *
 * A memory, a goal or a message is written by an agent, or by whoever got
 * an agent to write it, and is read back by another as part of looprig's
 * own words. Kept to one line it stays the item it is: it cannot begin a
 * heading, another list item or another message of its own.
 */
export function oneLine(text: string): string {
  let out = '';
  for (const char of lf(text.trim())) {
    const code = char.codePointAt(0) ?? 0;
    if (LINE_BREAKS.has(code)) out += LINE_BREAK_MARK;
    // A tab is kept; every other control character is dropped: none
    // belongs in a line of prose.
    else if (code === TAB || (code >= FIRST_PRINTABLE && code !== DELETE)) {
      out += char;
    }
  }
  return out;
}

/** Line feed, vertical tab, form feed, next line, and the two separators. */
const LINE_BREAKS: ReadonlySet<number> = new Set([
  0x0a, 0x0b, 0x0c, 0x85, 0x2028, 0x2029,
]);
const TAB = 0x09;
const FIRST_PRINTABLE = 0x20;
const DELETE = 0x7f;

/**
 * Text someone else wrote, set apart as a quotation: every line of it
 * begins `> `. For text too long for {@link oneLine}, where its lines are
 * worth keeping. No line of it can then be a heading or an item of the
 * text around it, whatever it holds.
 */
export function quoted(text: string): string {
  return lf(text.trim())
    .split('\n')
    .map(line => `> ${oneLine(line)}`)
    .join('\n');
}

/** Keeps the last `count` lines, noting how many were dropped. */
export function tailLines(text: string, count: number): string {
  const lines = lf(text).trimEnd().split('\n');
  if (lines.length <= count) return lines.join('\n');
  return `… (${lines.length - count} earlier lines)\n${lines
    .slice(-count)
    .join('\n')}`;
}

export function firstLine(text: string, max = 160): string {
  return (text.split('\n')[0] ?? '').slice(0, max);
}
