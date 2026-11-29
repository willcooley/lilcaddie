/**
 * Which lines of a file comparison are shown at first, and which are folded
 * away: a long file with three changed lines should show those three, not
 * make the reader hunt for them.
 */
import type {DiffLineView} from '../api.js';

/** Unchanged lines kept on each side of a change. */
const CONTEXT = 3;
/** Fewer unchanged lines than this are shown: folding them saves nothing. */
const MIN_FOLDED = 4;

/** A stretch of the comparison: lines shown, or unchanged lines folded away. */
export type Stretch =
  | {readonly folded: false; readonly lines: readonly DiffLineView[]}
  | {
      readonly folded: true;
      readonly lines: readonly DiffLineView[];
      /** Names the stretch: the number of its first line in the earlier file. */
      readonly key: number;
    };

/**
 * Splits a comparison into what is shown and what is folded: every changed
 * line, {@link CONTEXT} unchanged lines either side of it, and the rest as
 * stretches that open when asked. A stretch too short to be worth folding
 * is shown.
 */
export function foldUnchanged(lines: readonly DiffLineView[]): Stretch[] {
  const near = lines.map((_, index) =>
    lines
      .slice(Math.max(0, index - CONTEXT), index + CONTEXT + 1)
      .some(line => line.kind !== 'same')
  );
  // A short stretch away from every change joins what is shown around it.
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
