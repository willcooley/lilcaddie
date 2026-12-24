import {describe, expect, it} from 'vitest';

import {
  UNSEEN,
  counted,
  namedFew,
  oneLine,
  quoted,
  seenLine,
  withoutTrailing,
} from './text.js';

/** `moved-00.txt`, `moved-01.txt`, …: names whose order is the same however they are sorted. */
function names(count: number): string[] {
  return Array.from(
    {length: count},
    (_, index) => `moved-${String(index).padStart(2, '0')}.txt`
  );
}

describe('text without the run at its end', () => {
  it('loses the whole run at the end, and nothing before it', () => {
    expect(withoutTrailing('//a//b///', /\//)).toBe('//a//b');
  });

  it('is the same text when no such run ends it', () => {
    expect(withoutTrailing('a/b', /\//)).toBe('a/b');
  });

  it('is empty when the run is all there is', () => {
    expect(withoutTrailing('///', /\//)).toBe('');
    expect(withoutTrailing('', /\//)).toBe('');
  });
});

describe('naming the first few items of a list', () => {
  it('is empty for an empty list', () => {
    // Arrange
    const items: string[] = [];

    // Act
    const named = namedFew(items, 10);

    // Assert
    expect(named).toBe('');
  });

  it('is the one name of a list of one', () => {
    // Arrange
    const items = ['notes.txt'];

    // Act
    const named = namedFew(items, 10);

    // Assert
    expect(named).toBe('notes.txt');
  });

  it('names all 10 items, separated by commas, when there are exactly 10', () => {
    // Arrange
    const items = names(10);

    // Act
    const named = namedFew(items, 10);

    // Assert
    expect(named).toBe(
      'moved-00.txt, moved-01.txt, moved-02.txt, moved-03.txt, moved-04.txt, moved-05.txt, moved-06.txt, moved-07.txt, moved-08.txt, moved-09.txt'
    );
  });

  it('names the first 10 items and says there is 1 more when there are 11', () => {
    // Arrange
    const items = names(11);

    // Act
    const named = namedFew(items, 10);

    // Assert
    expect(named).toBe(
      'moved-00.txt, moved-01.txt, moved-02.txt, moved-03.txt, moved-04.txt, moved-05.txt, moved-06.txt, moved-07.txt, moved-08.txt, moved-09.txt and 1 more'
    );
  });

  it('names the first item and says how many more there are when the limit is 1', () => {
    // Arrange
    const items = ['a.ts', 'b.ts', 'c.ts'];

    // Act
    const named = namedFew(items, 1);

    // Assert
    expect(named).toBe('a.ts and 2 more');
  });

  it('counts the items it was not given when a total larger than the list is passed', () => {
    // Arrange
    const items = ['a', 'b'];

    // Act
    const named = namedFew(items, 1, 5);

    // Assert
    expect(named).toBe('a and 4 more');
  });

  it('names every item it was given and counts the rest when the total is one more than the list', () => {
    // Arrange
    const items = ['a', 'b', 'c'];

    // Act
    const named = namedFew(items, 3, 4);

    // Assert
    expect(named).toBe('a, b, c and 1 more');
  });

  it('is empty for an empty list even when a total is passed', () => {
    // Arrange
    const items: string[] = [];

    // Act
    const named = namedFew(items, 2, 3);

    // Assert
    expect(named).toBe('');
  });
});

describe('a number of things', () => {
  it.each([
    [0, '0 rules'],
    [1, '1 rule'],
    [2, '2 rules'],
  ])('of %i is told as %s', (count, told) => {
    // Arrange
    const one = 'rule';

    // Act
    const text = counted(count, one);

    // Assert
    expect(text).toBe(told);
  });

  it.each([
    [1, '1 part is'],
    [2, '2 parts are'],
  ])('of %i takes the words given for many: %s', (count, told) => {
    // Arrange
    const many = 'parts are';

    // Act
    const text = counted(count, 'part is', many);

    // Assert
    expect(text).toBe(told);
  });
});

describe('text on one line', () => {
  it.each([
    ['loses U+0080, the first control character above U+007F', '\u0080', 'ab'],
    ['loses U+009B, which begins a terminal’s command', '\u009b', 'ab'],
    ['loses U+009F, the last of them', '\u009f', 'ab'],
    ['keeps U+00A0, the character after them', '\u00a0', 'a\u00a0b'],
    ['keeps a tab', '\t', 'a\tb'],
  ])('%s', (_what, character, expected) => {
    // Act
    const line = oneLine(`a${character}b`);

    // Assert
    expect(line).toBe(expected);
  });
});

describe('quoted text', () => {
  it('shows the code of a character nobody sees, in each of its lines', () => {
    // Act
    const shown = quoted('pay\u202e ada\nkeep\u200b it\n\nand\u2800 go');

    // Assert
    expect(shown).toBe(
      '> pay[U+202E] ada\n> keep[U+200B] it\n> \n> and[U+2800] go'
    );
  });

  it('keeps a tab, an emoji with its selector and letters from right to left, and loses a control character', () => {
    // Act
    const shown = quoted('a\tb\r\n\u26a0\ufe0f \u05e9\u05dc\u001b[2K');

    // Assert
    expect(shown).toBe('> a\tb\n> \u26a0\ufe0f \u05e9\u05dc[2K');
  });
});

describe('a line in which every character is seen', () => {
  it.each([
    ['a mark that turns the text round', 'a\u202eb', 'a[U+202E]b'],
    ['a mark that sets a direction apart', 'a\u2066b', 'a[U+2066]b'],
    ['a space of no width', 'a\u200bb', 'a[U+200B]b'],
    ['a hyphen that shows only at a break', 'a\u00adb', 'a[U+00AD]b'],
    ['a letter that shows nothing', 'a\u3164b', 'a[U+3164]b'],
    ['a blank of another script', 'a\u2800b', 'a[U+2800]b'],
    ['a character past U+FFFF', 'a\u{e0041}b', 'a[U+E0041]b'],
    ['each of two in a row', 'a\u200b\u200bb', 'a[U+200B][U+200B]b'],
    ['an emoji’s selector after a letter', 'a\ufe0fb', 'a[U+FE0F]b'],
    [
      'the fourth mark heaped on a letter',
      'a\u0301\u0301\u0301\u0301',
      'a\u0301\u0301\u0301[U+0301]',
    ],
  ])('shows the code of %s', (_what, text, expected) => {
    // Act
    const line = seenLine(text);

    // Assert
    expect(line).toBe(expected);
  });

  it.each([
    ['plain text', 'node x.mjs --all', 'node x.mjs --all'],
    ['a tab', 'a\tb', 'a\tb'],
    ['letters written from right to left', '\u05e9\u05dc', '\u05e9\u05dc'],
    ['an emoji with its own selector', '\u26a0\ufe0f', '\u26a0\ufe0f'],
    ['three marks on a letter', 'a\u0301\u0301\u0301', 'a\u0301\u0301\u0301'],
    ['a mark where a line broke', 'a\r\nb\u2028c', 'a ↵ b ↵ c'],
    ['none of a control character', 'a\u001b[2K\u009bb', 'a[2Kb'],
  ])('keeps %s, as text on one line does', (_what, text, expected) => {
    // Act
    const line = seenLine(text);

    // Assert
    expect(line).toBe(expected);
  });

  it('goes by a pattern kept as text, which a browser compiles itself', () => {
    // Arrange
    const unseen = new RegExp(UNSEEN, 'gu');

    // Act
    const found = 'a\u202eb\u2800c\td'.match(unseen);

    // Assert
    expect(found).toEqual(['\u202e', '\u2800']);
  });
});
