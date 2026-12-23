import * as path from 'node:path';

import {describe, expect, it} from 'vitest';

import {
  mergedListing,
  withArrivals,
  type ListedCheckouts,
} from './wide_reads.js';

/** A folder that is not on this disk: only its name counts here. */
const folder = (name: string): string => path.resolve('/checkouts', name);
/** The same folder as `folder` names, written in another way. */
const otherwise = (name: string): string =>
  [folder('elsewhere'), '..', name].join(path.sep);
const folders = (name: string, count: number): readonly string[] =>
  Array.from({length: count}, (_, index) => folder(`${name}-${index}`));

const listing = (more: Partial<ListedCheckouts>): ListedCheckouts => ({
  recorded: [],
  unrecorded: [],
  mains: [],
  unanswered: [],
  ...more,
});

describe('the checkouts that are watched, of those listed with a record', () => {
  it('are all 50 where 50 are listed', () => {
    // Arrange
    const listed = listing({recorded: folders('shop', 50)});

    // Act
    const merged = mergedListing(listed, null);

    // Assert
    expect(merged).toEqual(listed);
  });

  it('are the first 50 where 51 are listed and none was watched before', () => {
    // Arrange
    const shops = folders('shop', 50);
    const listed = listing({recorded: [...shops, folder('last')]});

    // Act
    const merged = mergedListing(listed, null);

    // Assert
    expect(merged.recorded).toEqual(shops);
  });

  it('are those watched before, in their order, though another is listed ahead of them', () => {
    // Arrange: the last one watched is listed as the 51st.
    const shops = folders('shop', 49);
    const late = folder('late');
    const watched = [late, ...shops];
    const listed = listing({recorded: [folder('new'), ...shops, late]});

    // Act
    const merged = mergedListing(listed, listing({recorded: watched}));

    // Assert
    expect(merged.recorded).toEqual(watched);
  });

  it('are, in the place of one no longer listed, the first of the others as listed', () => {
    // Arrange
    const shops = folders('shop', 49);
    const listed = listing({
      recorded: [folder('new-b'), folder('new-a'), ...shops],
    });
    const before = listing({recorded: [folder('gone'), ...shops]});

    // Act
    const merged = mergedListing(listed, before);

    // Assert
    expect(merged.recorded).toEqual([...shops, folder('new-b')]);
  });

  it('are still those watched before where git gives no answer for them, and 50 at the most', () => {
    // Arrange
    const shops = folders('shop', 50);
    const listed = listing({
      recorded: [folder('blog')],
      unanswered: [folder('shop-0')],
    });

    // Act
    const merged = mergedListing(listed, listing({recorded: shops}));

    // Assert
    expect(merged.recorded).toEqual(shops);
  });
});

describe('the checkouts listed without a record', () => {
  it('are all kept, however many more than 50 they are', () => {
    // Arrange
    const listed = listing({unrecorded: folders('bare', 1_000)});

    // Act
    const merged = mergedListing(listed, null);

    // Assert
    expect(merged).toEqual(listed);
  });

  it.each([
    ['1,000', 999],
    ['1,001', 1_000],
  ])(
    'are 1,000 at the most, of %s with the one of a repository without an answer',
    (_all, count) => {
      // Arrange
      const bare = folders('bare', count);
      const left = folder('left');
      const listed = listing({
        unrecorded: bare,
        unanswered: [folder('shop')],
      });

      // Act
      const merged = mergedListing(listed, listing({unrecorded: [left]}));

      // Assert
      expect(merged.unrecorded).toEqual([...bare, left].slice(0, 1_000));
    }
  );
});

describe('what was listed before', () => {
  it('is kept whole for a repository whose git gave no answer', () => {
    // Arrange
    const before = listing({
      recorded: [folder('shop'), folder('shop.side')],
      unrecorded: [folder('shop.bare')],
      mains: [{folder: folder('shop'), stamp: 7}],
    });
    const listed = listing({
      recorded: [folder('blog')],
      unrecorded: [folder('blog.bare')],
      mains: [{folder: folder('blog'), stamp: 3}],
      unanswered: [folder('shop')],
    });

    // Act
    const merged = mergedListing(listed, before);

    // Assert
    expect(merged).toEqual({
      recorded: [folder('shop'), folder('shop.side'), folder('blog')],
      unrecorded: [folder('blog.bare'), folder('shop.bare')],
      mains: [
        {folder: folder('blog'), stamp: 3},
        {folder: folder('shop'), stamp: 7},
      ],
      unanswered: [folder('shop')],
    });
  });

  it('is forgotten where every repository answered and it is not listed again', () => {
    // Arrange
    const before = listing({
      recorded: [folder('shop'), folder('gone')],
      unrecorded: [folder('gone.bare')],
      mains: [
        {folder: folder('shop'), stamp: 7},
        {folder: folder('gone'), stamp: 3},
      ],
    });
    const listed = listing({
      recorded: [folder('shop')],
      mains: [{folder: folder('shop'), stamp: 8}],
    });

    // Act
    const merged = mergedListing(listed, before);

    // Assert
    expect(merged).toEqual(listed);
  });

  it('is not named a second time where it is listed again, which says how it is now', () => {
    // Arrange: one got its record since, another lost it, and the repository has another stamp.
    const before = listing({
      recorded: [folder('shop'), folder('wiped')],
      unrecorded: [folder('begun')],
      mains: [{folder: folder('shop'), stamp: 7}],
    });
    const listed = listing({
      recorded: [folder('shop'), folder('begun')],
      unrecorded: [folder('wiped')],
      mains: [{folder: folder('shop'), stamp: 8}],
      unanswered: [folder('blog')],
    });

    // Act
    const merged = mergedListing(listed, before);

    // Assert
    expect(merged).toEqual(listed);
  });

  it('is not named a second time where its folder is written in another way', () => {
    // Arrange
    const before = listing({
      recorded: [otherwise('shop')],
      unrecorded: [otherwise('bare')],
      mains: [{folder: otherwise('shop'), stamp: 7}],
    });
    const listed = listing({
      recorded: [folder('shop')],
      unrecorded: [folder('bare')],
      mains: [{folder: folder('shop'), stamp: 8}],
      unanswered: [folder('blog')],
    });

    // Act
    const merged = mergedListing(listed, before);

    // Assert: either way of writing it will do.
    const named = {
      recorded: merged.recorded.map(where => path.resolve(where)),
      unrecorded: merged.unrecorded.map(where => path.resolve(where)),
      mains: merged.mains.map(main => ({
        ...main,
        folder: path.resolve(main.folder),
      })),
    };
    expect(named).toEqual({
      recorded: [folder('shop')],
      unrecorded: [folder('bare')],
      mains: [{folder: folder('shop'), stamp: 8}],
    });
  });
});

describe('checkouts that get their first record while they are listed', () => {
  it('are watched beside all the others where there is room', () => {
    // Arrange: 48 and 2.
    const shops = folders('shop', 48);
    const arrived = folders('new', 2);
    const listed = listing({
      recorded: shops,
      unrecorded: [...arrived, folder('quiet')],
    });

    // Act
    const watched = withArrivals(listed, arrived);

    // Assert
    expect(watched).toEqual({
      ...listed,
      recorded: [...shops, ...arrived],
      unrecorded: [folder('quiet')],
    });
  });

  it('take the places of the last ones watched where there is none', () => {
    // Arrange: 49 and 2, one too many.
    const shops = folders('shop', 49);
    const arrived = folders('new', 2);
    const listed = listing({recorded: shops, unrecorded: arrived});

    // Act
    const watched = withArrivals(listed, arrived);

    // Assert
    expect(watched.recorded).toEqual([...folders('shop', 48), ...arrived]);
    expect(watched.unrecorded).toEqual([]);
  });

  it.each([50, 51])(
    'are 50 at the most, in place of all others, where %i arrive at once',
    count => {
      // Arrange
      const arrived = folders('new', count);
      const listed = listing({
        recorded: folders('shop', 50),
        unrecorded: arrived,
      });

      // Act
      const watched = withArrivals(listed, arrived);

      // Assert
      expect(watched.recorded).toEqual(folders('new', 50));
      expect(watched.unrecorded).toEqual([]);
    }
  );
});
