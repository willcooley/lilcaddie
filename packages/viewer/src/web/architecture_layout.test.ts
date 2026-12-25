import {describe, expect, it} from 'vitest';

import {
  MAX_LEVEL_WIDTH,
  PART_HEIGHT,
  PART_WIDTH,
  layOut,
  type DrawnLevel,
} from './architecture_layout.js';

const LEVEL = {
  parts: ['web', 'api', 'store'],
  connections: [
    {from: 'web', to: 'api'},
    {from: 'api', to: 'store'},
  ],
};

const PARTS = Array.from({length: 40}, (_, index) => `part${index}`);

type Pair = DrawnLevel['connections'][number];

/** Every connection from one of 40 parts to another that `joined` allows. */
function between(
  joined: (from: number, to: number) => boolean
): readonly Pair[] {
  return PARTS.flatMap((from, at) =>
    PARTS.flatMap((to, other) =>
      at !== other && joined(at, other) ? [{from, to}] : []
    )
  );
}

const SHAPES: ReadonlyArray<readonly [string, readonly Pair[]]> = [
  ['in no way', []],
  ['from one to all the others', between(from => from === 0)],
  ['from all the others to one', between((_, to) => to === 0)],
  ['in a chain', between((from, to) => to === from + 1)],
  ['in a circle', between((from, to) => to === (from + 1) % 40)],
  ['from each of 20 to each of 20', between((a, b) => a < 20 && b >= 20)],
  [
    'from each to the six after it',
    between((from, to) => to > from && to <= from + 6),
  ],
  [
    'from each to the six after it, round in a circle',
    between((from, to) => (to - from + 40) % 40 <= 6),
  ],
  [
    'in 20 separate pairs',
    between((from, to) => from % 2 === 0 && to === from + 1),
  ],
  [
    'from one to 30, leaving 9 unconnected',
    between((from, to) => from === 0 && to <= 30),
  ],
];

type Corners = ReturnType<typeof layOut>['places'];

/** The pairs of cards that cover some of the same space. */
function overlapping(at: Corners): readonly string[] {
  const cards = [...at];
  return cards.flatMap(([part, a], index) =>
    cards
      .slice(index + 1)
      .filter(
        ([, b]) =>
          Math.abs(a.x - b.x) < PART_WIDTH && Math.abs(a.y - b.y) < PART_HEIGHT
      )
      .map(([other]) => `${part} and ${other}`)
  );
}

function widthOf(at: Corners): number {
  const lefts = [...at.values()].map(({x}) => x);
  return Math.max(...lefts) + PART_WIDTH - Math.min(...lefts);
}

describe('the positions of the parts drawn', () => {
  it('put each part above the one it depends on', () => {
    // Arrange
    const level = LEVEL;

    // Act
    const {places: at} = layOut(level);

    // Assert
    const rows = ['web', 'api', 'store'].map(id => at.get(id)?.y ?? Number.NaN);
    expect([...rows].sort((a, b) => a - b)).toEqual(rows);
    expect(new Set(rows).size).toBe(3);
  });

  it('are the same each time the same level is drawn', () => {
    // Arrange
    const {places: first} = layOut(LEVEL);

    // Act
    const {places: second} = layOut(LEVEL);

    // Assert
    expect([...second]).toEqual([...first]);
    expect(second.size).toBe(3);
  });

  it('never put two of 40 parts in the same place', () => {
    // Arrange
    const parts = Array.from({length: 40}, (_, index) => `part${index}`);

    // Act
    const {places: at} = layOut({parts, connections: []});

    // Assert
    const places = new Set([...at.values()].map(one => `${one.x},${one.y}`));
    expect(places.size).toBe(40);
  });

  it('are given where parts depend on each other in a circle', () => {
    // Arrange
    const connections = [
      {from: 'a', to: 'b'},
      {from: 'b', to: 'a'},
    ];

    // Act
    const {places: at} = layOut({parts: ['a', 'b'], connections});

    // Assert
    expect([...at.keys()].sort()).toEqual(['a', 'b']);
  });

  it('are none for a level with no parts', () => {
    // Arrange
    const level = {parts: [], connections: []};

    // Act
    const {places: at} = layOut(level);

    // Assert
    expect(at.size).toBe(0);
  });

  it.each(SHAPES)(
    'are numbers for all of 40 parts connected %s',
    (_shape, connections) => {
      // Arrange
      const level = {parts: PARTS, connections};

      // Act
      const {places: at} = layOut(level);

      // Assert
      const placed = [...at].filter(
        ([, {x, y}]) => Number.isFinite(x) && Number.isFinite(y)
      );
      expect(placed.map(([part]) => part).sort()).toEqual([...PARTS].sort());
    }
  );

  it.each(SHAPES)(
    'never let two cards of 40 parts connected %s overlap',
    (_shape, connections) => {
      // Arrange
      const level = {parts: PARTS, connections};

      // Act
      const {places: at} = layOut(level);

      // Assert
      expect(overlapping(at)).toEqual([]);
    }
  );

  it.each(SHAPES)(
    'are no wider than a level may be for 40 parts connected %s',
    (_shape, connections) => {
      // Arrange
      const level = {parts: PARTS, connections};

      // Act
      const {places: at} = layOut(level);

      // Assert
      expect(widthOf(at)).toBeLessThanOrEqual(1_400);
    }
  );
});

describe('a level that is only a little wider than it may be', () => {
  it('is drawn in two rows', () => {
    // Arrange: six cards beside each other are 1,520 wide.
    const used = ['a', 'b', 'c', 'd', 'e', 'f'];
    const connections = used.map(to => ({from: 'web', to}));

    // Act
    const {places: at} = layOut({parts: ['web', ...used], connections});

    // Assert
    expect(widthOf(at)).toBe(740);
    expect(new Set(used.map(id => at.get(id)?.y)).size).toBe(2);
  });
});

describe('the greatest width of a level', () => {
  it('is at most 1,400, and has room for a card', () => {
    // Arrange
    const oneCard = PART_WIDTH;

    // Act
    const width = MAX_LEVEL_WIDTH;

    // Assert
    expect(width).toBeLessThanOrEqual(1_400);
    expect(width).toBeGreaterThanOrEqual(oneCard);
  });
});

interface Point {
  readonly x: number;
  readonly y: number;
}

/** How far a point may be from the edge of a card and still be on it. */
const NEAR = 0.01;

/** Whether a point is on the edge of the card whose top left corner is `corner`. */
function isOnEdge({x, y}: Point, corner: Point | undefined): boolean {
  if (corner === undefined) return false;
  const across = Math.abs(x - corner.x - PART_WIDTH / 2) - PART_WIDTH / 2;
  const down = Math.abs(y - corner.y - PART_HEIGHT / 2) - PART_HEIGHT / 2;
  return Math.abs(Math.max(across, down)) <= NEAR;
}

/** Whether a line through `points` enters the card whose top left corner is `corner`. */
function enters(points: readonly Point[], corner: Point): boolean {
  const [left, right] = [corner.x + NEAR, corner.x + PART_WIDTH - NEAR];
  const [top, bottom] = [corner.y + NEAR, corner.y + PART_HEIGHT - NEAR];
  return points.slice(1).some((end, index) => {
    const start = points[index] ?? end;
    // Each side of the card leaves the stretch of the line, from 0 to 1, that is on the card's side of it.
    let [from, to] = [0, 1];
    for (const [at, by, low, high] of [
      [start.x, end.x - start.x, left, right],
      [start.y, end.y - start.y, top, bottom],
    ] as const) {
      if (by === 0) {
        if (at <= low || at >= high) return false;
        continue;
      }
      const [one, other] = [(low - at) / by, (high - at) / by];
      from = Math.max(from, Math.min(one, other));
      to = Math.min(to, Math.max(one, other));
    }
    return from < to;
  });
}

/** The lines that enter a card at neither of their ends, each with that card. */
function behindCards({
  places,
  lines,
}: ReturnType<typeof layOut>): readonly string[] {
  return lines.flatMap(({from, to, points}) =>
    [...places]
      .filter(([part]) => part !== from && part !== to)
      .filter(([, corner]) => enters(points, corner))
      .map(([part]) => `${from} to ${to}, behind ${part}`)
  );
}

describe('the lines between the parts drawn', () => {
  it.each(SHAPES)(
    'lead from the edge of the first card to the edge of the second, for 40 parts connected %s',
    (_shape, connections) => {
      // Arrange
      const level = {parts: PARTS, connections};

      // Act
      const {places, lines} = layOut(level);

      // Assert
      const astray = lines.filter(({from, to, points}) => {
        const [first] = points;
        const last = points.at(-1);
        return (
          points.length < 2 ||
          first === undefined ||
          last === undefined ||
          !points.every(({x, y}) => Number.isFinite(x) && Number.isFinite(y)) ||
          !isOnEdge(first, places.get(from)) ||
          !isOnEdge(last, places.get(to))
        );
      });
      const pairs = (all: readonly Pair[]): readonly string[] =>
        all.map(({from, to}) => `${from} to ${to}`).sort();
      expect(astray).toEqual([]);
      expect(pairs(lines)).toEqual(pairs(connections));
    }
  );

  it.each(SHAPES)(
    'pass behind no card, for 40 parts connected %s',
    (_shape, connections) => {
      // Arrange
      const level = {parts: PARTS, connections};

      // Act
      const drawn = layOut(level);

      // Assert
      expect(drawn.lines).toHaveLength(connections.length);
      expect(behindCards(drawn)).toEqual([]);
    }
  );

  it('go around a card that stands between the two they connect', () => {
    // Arrange
    const level = {
      parts: LEVEL.parts,
      connections: [...LEVEL.connections, {from: 'web', to: 'store'}],
    };

    // Act
    const {places, lines} = layOut(level);

    // Assert
    const [web, api, store] = LEVEL.parts.map(
      part => places.get(part) ?? {x: Number.NaN, y: Number.NaN}
    );
    if (web === undefined || api === undefined || store === undefined) {
      throw new Error('a part has no place');
    }
    const straight = [
      {x: web.x + PART_WIDTH / 2, y: web.y + PART_HEIGHT},
      {x: store.x + PART_WIDTH / 2, y: store.y},
    ];
    const line = lines.find(({from, to}) => from === 'web' && to === 'store');
    expect(enters(straight, api)).toBe(true);
    expect(line?.points.length).toBeGreaterThanOrEqual(2);
    expect(enters(line?.points ?? [], api)).toBe(false);
  });

  it('are none for a part that is not drawn, or that is connected to itself', () => {
    // Arrange
    const level = {
      parts: ['web', 'api'],
      connections: [
        {from: 'web', to: 'gone'},
        {from: 'api', to: 'api'},
      ],
    };

    // Act
    const {lines} = layOut(level);

    // Assert
    expect(lines).toEqual([]);
  });
});

describe('a row of parts that is wrapped into several', () => {
  /** One part with seven under it: a row has room for five. */
  const under = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const wide = {
    parts: ['top', ...under],
    connections: under.map(to => ({from: 'top', to})),
  };

  it('is dealt out in turn, so that each part stays near the side it was on', () => {
    // Arrange: dagre places them from g on the left to a on the right.
    const level = wide;

    // Act
    const {places} = layOut(level);

    // Assert: the first, third, fifth and seventh, and below them the second, fourth and sixth.
    const rowAt = (top: number): readonly string[] =>
      [...places]
        .filter(([, {y}]) => y === top)
        .sort(([, a], [, b]) => a.x - b.x)
        .map(([part]) => part);
    expect(rowAt(152)).toEqual(['g', 'e', 'c', 'a']);
    expect(rowAt(304)).toEqual(['f', 'd', 'b']);
  });

  it('has the line down and the line up between two parts 16 apart, half way between them', () => {
    // Arrange
    const level = {
      ...wide,
      connections: [...wide.connections, {from: 'a', to: 'top'}],
    };

    // Act
    const {places, lines} = layOut(level);

    // Assert: each is 8 to its own side of the middle between the middles of the two cards.
    const [a, top] = ['a', 'top'].map(
      part => places.get(part)?.x ?? Number.NaN
    );
    const middle = ((a ?? Number.NaN) + (top ?? Number.NaN) + PART_WIDTH) / 2;
    const halfWay = (from: string, to: string): Point | undefined =>
      lines.find(line => line.from === from && line.to === to)?.points[1];
    expect(halfWay('top', 'a')).toEqual({x: middle - 8, y: 112});
    expect(halfWay('a', 'top')).toEqual({x: middle + 8, y: 112});
  });
});

/** The pairs of cards of `width` by `height` that cover some of the same space. */
function coveringAt(
  at: Corners,
  width: number,
  height: number
): readonly string[] {
  const cards = [...at];
  return cards.flatMap(([part, a], index) =>
    cards
      .slice(index + 1)
      .filter(
        ([, b]) => Math.abs(a.x - b.x) < width && Math.abs(a.y - b.y) < height
      )
      .map(([other]) => `${part} and ${other}`)
  );
}

describe('a level laid out for the size of the text', () => {
  /** A card is 13.75 by 4.5 times the size of the text, and a level at most 87.5 times as wide. */
  const SIZES = [
    [16, 220, 72, 1_400],
    [32, 440, 144, 2_800],
  ] as const;
  const EACH = SIZES.flatMap(size =>
    SHAPES.map(([shape, connections]) => [...size, shape, connections] as const)
  );

  it.each(EACH)(
    'of %i pixels has room for cards of %i by %i in a width of %i, for 40 parts connected %s',
    (rem, width, height, widest, _shape, connections) => {
      // Arrange
      const level = {parts: PARTS, connections};

      // Act
      const {places: at} = layOut(level, rem);

      // Assert
      const lefts = [...at.values()].map(({x}) => x);
      expect(at.size).toBe(40);
      expect(coveringAt(at, width, height)).toEqual([]);
      expect(
        Math.max(...lefts) + width - Math.min(...lefts)
      ).toBeLessThanOrEqual(widest);
    }
  );

  it.each(SIZES)(
    'of %i pixels has lines that end on the edges of cards of %i by %i',
    (rem, width, height) => {
      // Arrange
      const level = LEVEL;

      // Act
      const {places, lines} = layOut(level, rem);

      // Assert: each part stands straight above the next, so each line leaves the middle of a lower edge.
      const ends = lines.map(({points}) => [points[0], points.at(-1)]);
      const expected = lines.map(({from, to}) => {
        const above = places.get(from) ?? {x: Number.NaN, y: Number.NaN};
        const below = places.get(to) ?? {x: Number.NaN, y: Number.NaN};
        return [
          {x: above.x + width / 2, y: above.y + height},
          {x: below.x + width / 2, y: below.y},
        ];
      });
      expect(ends).toEqual(expected);
      expect(ends).toHaveLength(2);
    }
  );

  it.each(SIZES)(
    'of %i pixels has five cards in a row where none is connected',
    rem => {
      // Arrange
      const level = {parts: PARTS, connections: []};

      // Act
      const {places} = layOut(level, rem);

      // Assert
      const tops = [...places.values()].map(({y}) => y);
      const inRows = [...new Set(tops)].map(
        top => tops.filter(y => y === top).length
      );
      expect(inRows).toEqual([5, 5, 5, 5, 5, 5, 5, 5]);
    }
  );

  it('is laid out for 16 pixels where no size is given', () => {
    // Arrange
    const level = LEVEL;

    // Act
    const {places, lines} = layOut(level);

    // Assert
    expect({places, lines}).toEqual(layOut(level, 16));
    expect([...places.values()]).toEqual([
      {x: 0, y: 0},
      {x: 0, y: 152},
      {x: 0, y: 304},
    ]);
  });
});

describe('a level with very many connections', () => {
  /** 40 parts in a chain, with 81 or 82 connections more that the chain implies. */
  const chain = between((from, to) => to === from + 1);
  const implied = [2, 3, 4].flatMap(step =>
    between((from, to) => to === from + step)
  );
  const withImplied = (count: number): readonly Pair[] => [
    ...chain,
    ...implied.slice(0, count),
  ];

  it('of 120 connections is laid out with room for each of its lines beside the cards', () => {
    // Arrange
    const level = {parts: PARTS, connections: withImplied(81)};

    // Act
    const {places, lines} = layOut(level);

    // Assert
    expect(lines).toHaveLength(120);
    expect(Math.min(...[...places.values()].map(({x}) => x))).toBeGreaterThan(
      0
    );
  });

  it.each([[120], [121]])(
    'of %i connections has no line that passes behind a card',
    count => {
      // Arrange
      const level = {parts: PARTS, connections: withImplied(count - 39)};

      // Act
      const drawn = layOut(level);

      // Assert
      expect(drawn.lines).toHaveLength(count);
      expect(behindCards(drawn)).toEqual([]);
    }
  );

  it('has a line go 10 further out past the end of the rows for each row it passes', () => {
    // Arrange: one column of cards from 0 to 220, with half a gap of 40 beside them.
    const level = {parts: PARTS, connections: withImplied(82)};

    // Act
    const {lines} = layOut(level);

    // Assert: past one, two and three rows.
    const outmost = ['part2', 'part3', 'part4'].map(to =>
      Math.min(
        ...(lines
          .find(line => line.from === 'part0' && line.to === to)
          ?.points.map(({x}) => x) ?? [])
      )
    );
    expect(outmost).toEqual([-30, -40, -50]);
  });

  it('of 121 connections is laid out by those no chain implies, and keeps every line', () => {
    // Arrange
    const level = {parts: PARTS, connections: withImplied(82)};

    // Act
    const {places, lines} = layOut(level);

    // Assert: one column, a card of 72 and a gap of 80 below the one before, as the chain alone is.
    const pairs = (all: readonly Pair[]): readonly string[] =>
      all.map(({from, to}) => `${from} to ${to}`).sort();
    expect(PARTS.map(part => places.get(part))).toEqual(
      PARTS.map((_, index) => ({x: 0, y: index * 152}))
    );
    expect(pairs(lines)).toEqual(pairs(level.connections));
    expect(lines).toHaveLength(121);
  });
});
