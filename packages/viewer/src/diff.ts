import type {DiffLineView} from './api.js';

export const MAX_DIFF_LINES = 1_500;

export interface LineDiff {
  readonly lines: DiffLineView[];
  readonly added: number;
  readonly removed: number;
  readonly truncated: boolean;
}

function linesOf(text: string): string[] {
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

export function diffLines(before: string, after: string): LineDiff {
  const allOld = linesOf(before);
  const allNew = linesOf(after);
  const old = allOld.slice(0, MAX_DIFF_LINES);
  const now = allNew.slice(0, MAX_DIFF_LINES);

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
