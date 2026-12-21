import {describe, expect, it} from 'vitest';

import {namedFew, withoutTrailing} from './text.js';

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
