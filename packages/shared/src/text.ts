/** Normalizes line endings to LF. Deterministic output depends on it. */
export function lf(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/** Bounds a string, marking how much was cut. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const keep = Math.max(0, max - 32);
  return `${text.slice(0, keep)}\n… [truncated ${text.length - keep} chars]`;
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
