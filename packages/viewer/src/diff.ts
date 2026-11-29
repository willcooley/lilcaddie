/**
 * A line-by-line comparison of two texts, for showing what was changed in a
 * file: which lines were kept, which were removed and which were added.
 *
 * It finds a longest common subsequence of lines, so the lines it calls kept
 * are as many as can be. That costs time and memory in proportion to the
 * product of the two lengths, which is why both are bounded here.
 */
import type {DiffLineView} from './api.js';

/** Lines of each text that are compared; the rest are left out, and said so. */
export const MAX_DIFF_LINES = 1_500;

export interface LineDiff {
  /** A new list each time: the caller may keep it as its own. */
  readonly lines: DiffLineView[];
  readonly added: number;
  readonly removed: number;
  /** True when either text was longer than {@link MAX_DIFF_LINES}. */
  readonly truncated: boolean;
}

/** A text as lines, without the empty one a closing newline leaves behind. */
function linesOf(text: string): string[] {
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

/**
 * Compares `before` with `after`, line by line.
 *
 * Every line of both texts appears exactly once in the result, in reading
 * order: a kept line with its number in each text, a removed line with its
 * number in `before`, an added line with its number in `after`. Where a
 * stretch was replaced, the removed lines come before the added ones.
 */
export function diffLines(before: string, after: string): LineDiff {
  const allOld = linesOf(before);
  const allNew = linesOf(after);
  const old = allOld.slice(0, MAX_DIFF_LINES);
  const now = allNew.slice(0, MAX_DIFF_LINES);

  // What both texts start and end with needs no table.
  let head = 0;
  while (head < old.length && head < now.length && old[head] === now[head]) {
    head++;
  }
  let tail = 0;
  while (
    tail < old.length - head &&
    tail < now.length - head &&
    old[old.length - 1 - tail] === now[now.length - 1 - tail]
  ) {
    tail++;
  }
  const rows = old.length - head - tail;
  const columns = now.length - head - tail;

  // common[i * width + j]: the longest common subsequence of old[i..] and
  // now[j..], within the middle. Lengths fit 16 bits: see MAX_DIFF_LINES.
  const width = columns + 1;
  const common = new Uint16Array((rows + 1) * width);
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      common[i * width + j] =
        old[head + i] === now[head + j]
          ? (common[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(
              common[(i + 1) * width + j] ?? 0,
              common[i * width + j + 1] ?? 0
            );
    }
  }

  const lines: DiffLineView[] = [];
  const keep = (i: number, j: number): void => {
    lines.push({kind: 'same', text: old[i] ?? '', before: i + 1, after: j + 1});
  };
  for (let at = 0; at < head; at++) keep(at, at);
  let i = 0;
  let j = 0;
  while (i < rows || j < columns) {
    if (i < rows && j < columns && old[head + i] === now[head + j]) {
      keep(head + i, head + j);
      i++;
      j++;
    } else if (
      i < rows &&
      (j === columns ||
        (common[(i + 1) * width + j] ?? 0) >= (common[i * width + j + 1] ?? 0))
    ) {
      lines.push({
        kind: 'removed',
        text: old[head + i] ?? '',
        before: head + i + 1,
        after: null,
      });
      i++;
    } else {
      lines.push({
        kind: 'added',
        text: now[head + j] ?? '',
        before: null,
        after: head + j + 1,
      });
      j++;
    }
  }
  for (let at = 0; at < tail; at++) {
    keep(old.length - tail + at, now.length - tail + at);
  }
  return {
    lines,
    added: lines.filter(line => line.kind === 'added').length,
    removed: lines.filter(line => line.kind === 'removed').length,
    truncated: allOld.length > MAX_DIFF_LINES || allNew.length > MAX_DIFF_LINES,
  };
}
