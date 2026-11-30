import type {DiffLineView} from '../api.js';

const CONTEXT = 3;
const MIN_FOLDED = 4;

export type Stretch =
  | {readonly folded: false; readonly lines: readonly DiffLineView[]}
  | {
      readonly folded: true;
      readonly lines: readonly DiffLineView[];
      readonly key: number;
    };

export function foldUnchanged(lines: readonly DiffLineView[]): Stretch[] {
  const near = lines.map((_, index) =>
    lines
      .slice(Math.max(0, index - CONTEXT), index + CONTEXT + 1)
      .some(line => line.kind !== 'same')
  );
  for (let from = 0; from < near.length;) {
    let to = from;
    while (to < near.length && near[to] === near[from]) to++;
    if (
      near[from] === false &&
      to - from < MIN_FOLDED &&
      to - from < near.length
    ) {
      near.fill(true, from, to);
    }
    from = to;
  }
  const stretches: Stretch[] = [];
  let start = 0;
  for (let index = 1; index <= lines.length; index++) {
    if (index < lines.length && near[index] === near[start]) continue;
    const part = lines.slice(start, index);
    stretches.push(
      near[start] === true
        ? {folded: false, lines: part}
        : {folded: true, lines: part, key: part[0]?.before ?? start}
    );
    start = index;
  }
  return stretches;
}
