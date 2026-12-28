import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';

import {
  PartButton,
  cardHolding,
  openingViewport,
  type MarkedPart,
} from './architecture_diagram.js';

interface Case {
  readonly name: string;
  readonly part: string;
  readonly drawn: readonly string[];
  readonly leftOut: readonly string[];
  readonly holding: string | null;
}

const CASES: readonly Case[] = [
  {
    name: 'is the part itself where it is drawn',
    part: 'module:api/src',
    drawn: ['package:api', 'module:api/src'],
    leftOut: [],
    holding: 'module:api/src',
  },
  {
    name: 'is none where the part itself is left out',
    part: 'module:api/src',
    drawn: ['package:api'],
    leftOut: ['module:api/src'],
    holding: null,
  },
  {
    name: 'is the folder of a file, rather than its package',
    part: 'file:api/src/orders.ts',
    drawn: ['package:api', 'module:api/src'],
    leftOut: [],
    holding: 'module:api/src',
  },
  {
    name: 'is none for a file whose folder is left out, though its package is drawn',
    part: 'file:api/src/orders.ts',
    drawn: ['package:api'],
    leftOut: ['module:api/src'],
    holding: null,
  },
  {
    name: 'is not a folder above the file’s own',
    part: 'file:api/src/orders.ts',
    drawn: ['module:api'],
    leftOut: [],
    holding: null,
  },
  {
    name: 'is the package with the longest folder that holds a file',
    part: 'file:packages/api/src/orders.ts',
    drawn: ['package:.', 'package:packages/api', 'package:packages'],
    leftOut: [],
    holding: 'package:packages/api',
  },
  {
    name: 'is none for a file whose package is left out, though the one at the root is drawn',
    part: 'file:packages/api/src/orders.ts',
    drawn: ['package:.'],
    leftOut: ['package:packages/api'],
    holding: null,
  },
  {
    name: 'is not a package whose folder only begins with the same letters',
    part: 'file:api-client/orders.ts',
    drawn: ['package:api'],
    leftOut: [],
    holding: null,
  },
  {
    name: 'is the package at the root of the repository where no other holds a file',
    part: 'file:api-client/orders.ts',
    drawn: ['package:.', 'package:api'],
    leftOut: [],
    holding: 'package:.',
  },
  {
    name: 'is the package of a file at the root of the repository',
    part: 'file:index.ts',
    drawn: ['package:api', 'package:.'],
    leftOut: [],
    holding: 'package:.',
  },
  {
    name: 'is the package of a module, rather than a module above it',
    part: 'module:api/src/deep',
    drawn: ['module:api/src', 'package:.', 'package:api'],
    leftOut: [],
    holding: 'package:api',
  },
  {
    name: 'is the package of a module in the same folder',
    part: 'module:api',
    drawn: ['package:.', 'package:api'],
    leftOut: [],
    holding: 'package:api',
  },
  {
    name: 'is none for a module whose package is left out',
    part: 'module:api/src',
    drawn: ['package:.'],
    leftOut: ['package:api'],
    holding: null,
  },
  {
    name: 'is none for a package that is not on the level',
    part: 'package:store',
    drawn: ['package:.', 'package:api'],
    leftOut: [],
    holding: null,
  },
  {
    name: 'is none for the application',
    part: 'app',
    drawn: ['package:.', 'package:api'],
    leftOut: [],
    holding: null,
  },
  {
    name: 'is none for a feature that is not on the level',
    part: 'feature:orders',
    drawn: ['package:.', 'module:orders'],
    leftOut: [],
    holding: null,
  },
  {
    name: 'is none on a level with no parts',
    part: 'file:api/src/orders.ts',
    drawn: [],
    leftOut: [],
    holding: null,
  },
];

describe('the card that holds a part', () => {
  it.each(CASES)('$name', ({part, drawn, leftOut, holding}) => {
    // Arrange
    const parts = [
      ...leftOut.map(id => ({id, drawn: false})),
      ...drawn.map(id => ({id, drawn: true})),
    ];

    // Act
    const card = cardHolding(part, parts);

    // Assert
    expect(card).toBe(holding);
  });
});

/** The top left corners of `count` cards, `beside` of them in each row. */
function rowsOf(
  count: number,
  beside: number
): ReadonlyMap<string, {readonly x: number; readonly y: number}> {
  return new Map(
    Array.from({length: count}, (_, index) => [
      `package:p${index}`,
      {x: (index % beside) * 260, y: Math.floor(index / beside) * 152},
    ])
  );
}

const CARD: MarkedPart = {
  id: 'package:api',
  kind: 'package',
  name: 'api',
  files: 3,
  dependsOn: 0,
  dependedOnBy: 0,
  drawn: true,
  certain: true,
  broken: 0,
  brokenByReading: 0,
};

/** The sizes of text in the theme, in units of the font size of the page. */
const TEXT_SIZES: ReadonlyMap<string, number> = new Map([
  ['text-xs', 0.8125],
  ['text-sm', 1],
  ['text-md', 1.125],
  ['text-lg', 1.25],
]);

/** The size of the name on a card, from the first text on it. */
function nameSize(): number {
  const markup = renderToStaticMarkup(
    <PartButton part={CARD} highlighted={false} onOpen={() => undefined} />
  );
  const [, words = ''] = /<span class="([^"]*)"/.exec(markup) ?? [];
  const size = words.split(' ').find(word => TEXT_SIZES.has(word)) ?? '';
  return TEXT_SIZES.get(size) ?? Number.NaN;
}

describe('a card with a broken rule', () => {
  it.each([
    [1, true],
    [0, false],
  ])(
    'has the border of a danger, and no other card has: %i broken, %s',
    (broken, marked) => {
      // Arrange
      const part = {...CARD, broken};

      // Act
      const markup = renderToStaticMarkup(
        <PartButton part={part} highlighted={false} onOpen={() => undefined} />
      );

      // Assert
      expect(/\bborder-destructive\b/.test(markup)).toBe(marked);
    }
  );
});

describe('the size at which a level opens', () => {
  // The font size of the page is 16 px in a browser nobody set, and 15 px where a reader chose that.
  it.each([
    ['a wide window', {clientWidth: 1_040, clientHeight: 560}, 16],
    [
      'a wide window of smaller text',
      {clientWidth: 1_040, clientHeight: 560},
      15,
    ],
    ['a wide window beside a list', {clientWidth: 700, clientHeight: 560}, 16],
    ['a phone', {clientWidth: 340, clientHeight: 320}, 16],
  ])(
    'draws the names on 40 cards at 12 px or more in %s',
    (_, frame, pageFont) => {
      // Arrange
      const places = rowsOf(40, 5);

      // Act: a card is 13.75 by 4.5 times as large as the text.
      const {zoom} = openingViewport(places, frame, [], {
        width: 13.75 * pageFont,
        height: 4.5 * pageFont,
      });

      // Assert
      expect(nameSize() * pageFont * zoom).toBeGreaterThanOrEqual(12);
      expect(zoom).toBeLessThanOrEqual(1);
    }
  );

  it('begins at the top of a level that is higher than its frame', () => {
    // Arrange
    const frame = {clientWidth: 1_040, clientHeight: 560};

    // Act
    const {y} = openingViewport(rowsOf(40, 5), frame);

    // Assert
    expect(y).toBe(24);
  });

  it('is the full size where the whole level fits, in the middle of its frame', () => {
    // Arrange
    const frame = {clientWidth: 1_040, clientHeight: 560};

    // Act
    const opened = openingViewport(rowsOf(2, 2), frame);

    // Assert
    expect(opened).toEqual({zoom: 1, x: 280, y: 244});
  });

  it('shows the whole of a level that only just does not fit at its full size', () => {
    // Arrange
    const frame = {clientWidth: 1_008, clientHeight: 560};

    // Act
    const {zoom} = openingViewport(rowsOf(4, 4), frame);

    // Assert
    expect(zoom).toBe(0.96);
  });
});

describe('a level that does not fit its frame', () => {
  type Corner = readonly [id: string, x: number, y: number];

  /** With text of 16 pixels it is shown no smaller than 0.8625, which is 13.8 of them, and it keeps 24 pixels around it. */
  const at = (...corners: readonly Corner[]) =>
    new Map(corners.map(([id, x, y]) => [id, {x, y}]));

  /** Four cards in a row, 1,000 wide, below a first row given by the test. */
  const BELOW: readonly Corner[] = [
    ['package:e', 780, 152],
    ['package:b', 0, 152],
    ['package:d', 520, 152],
    ['package:c', 260, 152],
  ];

  it('opens on its first row, in the middle of the frame, where that row fits', () => {
    // Arrange: the row is one card, whose middle is at 630.
    const places = at(...BELOW, ['package:a', 520, 0]);
    const frame = {clientWidth: 340, clientHeight: 320};

    // Act
    const {x, y, zoom} = openingViewport(places, frame);

    // Assert: 340 / 2 - 630 * 0.8625; the level is 224 * 0.8625 high, which leaves 126.8 of 320.
    expect(zoom).toBeCloseTo(0.8625, 6);
    expect(x).toBeCloseTo(-373.375, 6);
    expect(y).toBeCloseTo(63.4, 6);
  });

  it('opens with its first card at the left margin where its first row does not fit', () => {
    // Arrange: the row begins at 260, and its cards are not given from left to right.
    const places = at(
      ...BELOW,
      ['package:z', 780, 0],
      ['package:x', 260, 0],
      ['package:y', 520, 0]
    );
    const frame = {clientWidth: 326, clientHeight: 448};

    // Act
    const {x, zoom} = openingViewport(places, frame);

    // Assert: 24 - 260 * 0.8625.
    expect(zoom).toBeCloseTo(0.8625, 6);
    expect(x).toBeCloseTo(-200.25, 6);
  });

  it.each([
    // A row of two cards is 481 wide, so 414.8625 at that zoom, and 462.8625 with the space around it.
    ['in the middle where it fits by less than a pixel', 463, 24.06875],
    ['at the left margin where it lacks less than a pixel', 462, 24],
  ])('has its first row %s, in a frame %i wide', (_name, clientWidth, left) => {
    // Arrange
    const places = at(...BELOW, ['package:a', 0, 0], ['package:f', 261, 0]);

    // Act
    const {x} = openingViewport(places, {clientWidth, clientHeight: 448});

    // Assert
    expect(x).toBeCloseTo(left, 6);
  });

  it.each([
    // The level is 1,000 wide, so 862.5 at that zoom, and 910.5 with the space around it; its first row is one card.
    [
      'in the middle of the whole level where only its height does not fit',
      911,
      24.25,
    ],
    [
      'in the middle of its first row where its width does not fit either',
      910,
      -88.375,
    ],
  ])('opens %s, in a frame %i wide', (_name, clientWidth, left) => {
    // Arrange: 224 * 0.8625 is 193.2 high, where 152 are left.
    const places = at(...BELOW, ['package:a', 520, 0]);

    // Act
    const {x, y, zoom} = openingViewport(places, {
      clientWidth,
      clientHeight: 200,
    });

    // Assert
    expect(zoom).toBeCloseTo(0.8625, 6);
    expect(x).toBeCloseTo(left, 6);
    expect(y).toBe(24);
  });

  it.each([
    ['a phone', 326, 448],
    ['a wide window', 1_040, 560],
  ])(
    'opens with the first of 40 cards wholly in sight in %s',
    (_name, clientWidth, clientHeight) => {
      // Arrange: 8 rows of 5 cards, each row 1,260 wide.
      const places = rowsOf(40, 5);

      // Act
      const opened = openingViewport(places, {clientWidth, clientHeight});

      // Assert
      expect(opened.zoom).toBeCloseTo(0.8625, 6);
      expect(opened).toMatchObject({x: 24, y: 24});
    }
  );
});

describe('a line that passes beyond the cards of a level', () => {
  it('is part of what the level is fitted to', () => {
    // Arrange: a card from 0 to 220, and a line out to 100 left of it.
    const places = new Map([
      ['package:a', {x: 0, y: 0}],
      ['package:b', {x: 0, y: 152}],
    ]);
    const lines = [
      {
        from: 'package:a',
        to: 'package:b',
        points: [
          {x: 110, y: 72},
          {x: -100, y: 112},
          {x: 110, y: 152},
        ],
      },
    ];

    // Act
    const opened = openingViewport(
      places,
      {clientWidth: 1_040, clientHeight: 560},
      lines
    );

    // Assert: from -100 to 220, whose middle is at 60.
    expect(opened).toEqual({zoom: 1, x: 460, y: 168});
  });
});
