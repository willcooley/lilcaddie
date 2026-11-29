import {describe, expect, it} from 'vitest';

import {MAX_DIFF_LINES, diffLines} from './diff.js';
import {foldUnchanged} from './web/fold.js';

/** A comparison as text: each line with the sign it would carry. */
const signed = (before: string, after: string): string[] =>
  diffLines(before, after).lines.map(
    line =>
      `${line.kind === 'same' ? ' ' : line.kind === 'added' ? '+' : '-'}${line.text}`
  );

describe('diffLines', () => {
  it('keeps what both texts hold, and marks the rest removed or added', () => {
    expect(
      signed(
        'Answer politely.\nKeep it short.\nSign off.\n',
        'Answer politely.\nRefunds are given within thirty days.\nSign off.\n'
      )
    ).toEqual([
      ' Answer politely.',
      '-Keep it short.',
      '+Refunds are given within thirty days.',
      ' Sign off.',
    ]);
  });

  it('numbers each line as it is numbered in its own text', () => {
    const {lines, added, removed} = diffLines('a\nb\nc\n', 'a\nx\ny\nc\n');

    expect(lines).toEqual([
      {kind: 'same', text: 'a', before: 1, after: 1},
      {kind: 'removed', text: 'b', before: 2, after: null},
      {kind: 'added', text: 'x', before: null, after: 2},
      {kind: 'added', text: 'y', before: null, after: 3},
      {kind: 'same', text: 'c', before: 3, after: 4},
    ]);
    expect([added, removed]).toEqual([2, 1]);
  });

  it('finds the lines kept on both sides of a line that moved', () => {
    // The longest run in common is kept; only the moved line changes.
    expect(
      signed('one\ntwo\nthree\nfour\n', 'two\nthree\nfour\none\n')
    ).toEqual(['-one', ' two', ' three', ' four', '+one']);
  });

  it('reports no change for the same text, whatever its line endings', () => {
    const same = diffLines('a\r\nb\r\n', 'a\nb\n');

    expect([same.added, same.removed]).toEqual([0, 0]);
    expect(same.lines.map(line => line.kind)).toEqual(['same', 'same']);
  });

  it('handles a text that is empty on either side', () => {
    expect(signed('', 'new\n')).toEqual(['+new']);
    expect(signed('old\n', '')).toEqual(['-old']);
    expect(diffLines('', '').lines).toEqual([]);
  });

  it('compares only so many lines, and says when there were more', () => {
    const long = Array.from(
      {length: MAX_DIFF_LINES + 20},
      (_, index) => `line ${index}`
    ).join('\n');

    const diff = diffLines(long, `first\n${long}`);

    expect(diff.truncated).toBe(true);
    expect(diff.lines.length).toBeLessThanOrEqual(MAX_DIFF_LINES + 1);
    expect(diffLines('a\n', 'b\n').truncated).toBe(false);
  });
});

describe('foldUnchanged', () => {
  const numbered = (count: number): string =>
    Array.from({length: count}, (_, index) => `line ${index + 1}\n`).join('');

  it('shows a change with three lines either side, and folds the rest', () => {
    const before = numbered(20);
    const after = before.replace('line 10\n', 'line ten\n');

    const stretches = foldUnchanged(diffLines(before, after).lines);

    expect(
      stretches.map(stretch => [stretch.folded, stretch.lines.length])
    ).toEqual([
      [true, 6],
      // Lines 7 to 9, the line removed, the line added, lines 11 to 13.
      [false, 8],
      [true, 7],
    ]);
    expect(stretches[1]?.lines[0]?.text).toBe('line 7');
  });

  it('folds nothing between two changes that are close together', () => {
    const before = numbered(8);
    const after = before
      .replace('line 2\n', 'line two\n')
      .replace('line 6\n', 'line six\n');

    expect(
      foldUnchanged(diffLines(before, after).lines).map(
        stretch => stretch.folded
      )
    ).toEqual([false]);
  });

  it('shows a stretch too short to be worth folding', () => {
    // One unchanged line before the context of a change on line 5.
    const before = numbered(12);
    const after = before.replace('line 5\n', 'line five\n');

    const stretches = foldUnchanged(diffLines(before, after).lines);

    expect(
      stretches.map(stretch => [stretch.folded, stretch.lines.length])
    ).toEqual([
      // Line 1, lines 2 to 4, the two changed lines, lines 6 to 8.
      [false, 9],
      [true, 4],
    ]);
  });

  it('folds a whole file in which nothing changed', () => {
    const stretches = foldUnchanged(diffLines(numbered(5), numbered(5)).lines);

    expect(stretches.map(stretch => stretch.folded)).toEqual([true]);
    expect(foldUnchanged([])).toEqual([]);
  });
});
