import * as dagre from '@dagrejs/dagre';

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface DrawnLevel {
  readonly parts: readonly string[];
  readonly connections: ReadonlyArray<{
    readonly from: string;
    readonly to: string;
  }>;
}

type Connection = DrawnLevel['connections'][number];

interface Line extends Connection {
  readonly points: readonly Point[];
}

interface LevelLayout {
  /** The top left corner of each part. */
  readonly places: ReadonlyMap<string, Point>;
  /** Each connection, from the edge of the importing part to the edge of the imported one. */
  readonly lines: readonly Line[];
}

/** The size of the text, in pixels, for which every other length here is given. */
const BASE_REM = 16;
export const PART_WIDTH = 220;
export const PART_HEIGHT = 72;
const GAP_BESIDE = 40;
const GAP_BELOW = 80;
/** No level is drawn wider than this, so that its cards can be read. */
export const MAX_LEVEL_WIDTH = 1_400;
const COLUMN_WIDTH = PART_WIDTH + GAP_BESIDE;
const PARTS_PER_ROW = Math.floor((MAX_LEVEL_WIDTH + GAP_BESIDE) / COLUMN_WIDTH);
const ROW_HEIGHT = PART_HEIGHT + GAP_BELOW;
/** With more connections than this, dagre is given only those that no chain of others implies. */
const MOST_GIVEN_WHOLE = 120;
/** How far lines that lead down and lines that lead up keep to their own side of the way between two parts. */
const SIDE_SHIFT = 8;
/** How much further out a line passes the end of a row for each row it passes. */
const SPREAD_PER_ROW = 10;
/** How far from a card's corner a line may start or end. */
const CORNER_ROOM = 14;

interface PlacedPart {
  readonly width: number;
  readonly height: number;
  x: number;
  y: number;
}

interface RoutedEdge {
  readonly points?: readonly Point[];
}

interface LayoutGraph {
  setGraph(options: {
    readonly rankdir: 'TB';
    readonly nodesep: number;
    readonly ranksep: number;
  }): unknown;
  setNode(part: string, place: PlacedPart): unknown;
  setEdge(from: string, to: string, label: RoutedEdge): unknown;
  edge(from: string, to: string): RoutedEdge | undefined;
}

interface LayoutLibrary {
  readonly Graph: new () => LayoutGraph;
  readonly layout: (graph: LayoutGraph) => unknown;
}

// dagre's own types do not resolve under NodeNext: every export would be `any`.
const library: LayoutLibrary = dagre;

/** How many times as large as the lengths given here a level is, where the text is `rem` pixels. */
export function levelScale(rem: number): number {
  return rem / BASE_REM;
}

function rowWidth(count: number): number {
  return count * COLUMN_WIDTH - GAP_BESIDE;
}

interface Row {
  readonly top: number;
  /** From left to right. */
  readonly cards: ReadonlyArray<readonly [part: string, left: number]>;
}

/** The parts of each height, from the top down. */
function rowsOf(places: ReadonlyMap<string, Point>): readonly Row[] {
  const heights = new Map<number, Array<readonly [string, number]>>();
  for (const [part, {x, y}] of places) {
    const beside = heights.get(y) ?? [];
    beside.push([part, x]);
    heights.set(y, beside);
  }
  return [...heights]
    .sort(([a], [b]) => a - b)
    .map(([top, cards]) => ({
      top,
      cards: cards.sort(([, a], [, b]) => a - b),
    }));
}

/**
 * The same parts in centred rows that fit the greatest width. dagre never
 * connects two parts of one height, so a height split into rows turns no arrow.
 */
function wrapped(places: ReadonlyMap<string, Point>): Map<string, Point> {
  const result = new Map<string, Point>();
  let top = 0;
  for (const {cards} of rowsOf(places)) {
    const rowCount = Math.ceil(cards.length / PARTS_PER_ROW);
    for (let row = 0; row < rowCount; row++) {
      // Dealt out in turn, so each part stays near the side dagre chose for it.
      const inRow = cards.filter((_, index) => index % rowCount === row);
      const left = (rowWidth(PARTS_PER_ROW) - rowWidth(inRow.length)) / 2;
      for (const [index, [part]] of inRow.entries()) {
        result.set(part, {x: left + index * COLUMN_WIDTH, y: top});
      }
      top += ROW_HEIGHT;
    }
  }
  return result;
}

/** The parts with each one before those it depends on, except in a circle. */
function inOrder(
  parts: ReadonlySet<string>,
  connections: readonly Connection[]
): readonly string[] {
  const next = new Map<string, string[]>();
  for (const {from, to} of connections) {
    const after = next.get(from) ?? [];
    after.push(to);
    next.set(from, after);
  }
  const seen = new Set<string>();
  const lastFirst: string[] = [];
  const visit = (part: string): void => {
    if (seen.has(part)) return;
    seen.add(part);
    next.get(part)?.forEach(visit);
    lastFirst.push(part);
  };
  parts.forEach(visit);
  return lastFirst.reverse();
}

/**
 * The connections that put the parts in the same order as all of them do:
 * each turned to lead down, without those that a chain of others implies.
 */
function withoutImplied(
  parts: ReadonlySet<string>,
  connections: readonly Connection[]
): readonly Connection[] {
  const order = inOrder(parts, connections);
  const placeOf = new Map(order.map((part, index) => [part, index]));
  const below = new Map(order.map(part => [part, new Set<string>()]));
  for (const {from, to} of connections) {
    const leadsDown = (placeOf.get(from) ?? 0) < (placeOf.get(to) ?? 0);
    below.get(leadsDown ? from : to)?.add(leadsDown ? to : from);
  }

  const reached = new Map<string, ReadonlySet<string>>();
  const kept: Connection[] = [];
  for (const from of [...order].reverse()) {
    const direct = below.get(from);
    const all = new Set<string>();
    for (const to of order) {
      if (direct?.has(to) !== true || all.has(to)) continue;
      kept.push({from, to});
      all.add(to);
      reached.get(to)?.forEach(part => all.add(part));
    }
    reached.set(from, all);
  }
  return kept;
}

function middleOf({x, y}: Point): Point {
  return {x: x + PART_WIDTH / 2, y: y + PART_HEIGHT / 2};
}

/** Where a line from one card to another passes a row between them, clear of its cards. */
function clearOf(
  {cards}: Row,
  wish: number,
  side: number,
  spread: number
): number {
  const lefts = cards.map(([, left]) => left - GAP_BESIDE / 2);
  const start = Math.min(...lefts);
  const end = Math.max(...lefts) + COLUMN_WIDTH;
  const nearest = [...lefts, end].reduce((best, gap) =>
    Math.abs(gap - wish) < Math.abs(best - wish) ? gap : best
  );
  if (nearest === start) return Math.min(wish, start) - spread;
  if (nearest === end) return Math.max(wish, end) + spread;
  return nearest + side * SIDE_SHIFT;
}

/** The points a line passes between two cards where dagre gave none that hold. */
function wayBetween(
  from: Point,
  to: Point,
  rows: readonly Row[]
): readonly Point[] {
  const start = middleOf(from);
  const end = middleOf(to);
  const leadsDown = from.y < to.y;
  const side = leadsDown ? -1 : 1;
  const straightAt = (y: number): number =>
    start.x +
    ((end.x - start.x) * (y - start.y)) / (end.y - start.y) +
    side * SIDE_SHIFT;
  const passed = rows.filter(
    ({top}) => top > Math.min(from.y, to.y) && top < Math.max(from.y, to.y)
  );
  if (passed.length === 0) {
    const y = (start.y + end.y) / 2;
    return [{x: straightAt(y), y}];
  }
  const way = passed.map(row => {
    const y = row.top + PART_HEIGHT / 2;
    const spread = passed.length * SPREAD_PER_ROW;
    return {x: clearOf(row, straightAt(y), side, spread), y};
  });
  return leadsDown ? way : way.reverse();
}

/** Where a line that goes on to `next` leaves the upper or lower edge of a card. */
function edgeTowards(corner: Point, next: Point): Point {
  const middle = middleOf(corner);
  const down = next.y - middle.y;
  const across = ((next.x - middle.x) * PART_HEIGHT) / 2 / Math.abs(down);
  const most = PART_WIDTH / 2 - CORNER_ROOM;
  return {
    x: middle.x + Math.min(Math.max(across, -most), most),
    y: down > 0 ? corner.y + PART_HEIGHT : corner.y,
  };
}

/** A line along `way`, which passes each row straight down or up, so that it cuts no corner of a card. */
function lineAlong(
  from: Point,
  to: Point,
  way: readonly Point[],
  rowMiddles: ReadonlySet<number>
): readonly Point[] {
  const ahead = (Math.sign(to.y - from.y) * PART_HEIGHT) / 2;
  const between = way.flatMap(({x, y}) =>
    rowMiddles.has(y)
      ? [
          {x, y: y - ahead},
          {x, y: y + ahead},
        ]
      : [{x, y}]
  );
  return [
    edgeTowards(from, between[0] ?? middleOf(to)),
    ...between,
    edgeTowards(to, between.at(-1) ?? middleOf(from)),
  ];
}

/**
 * The place of each part: above those it depends on, except in a circle, and
 * the parts with no connection in rows below them all. With them the line of
 * each connection, which passes behind no other card. `rem` is the size of the
 * text in pixels, which all of it grows with.
 */
export function layOut(level: DrawnLevel, rem = BASE_REM): LevelLayout {
  const drawn = new Set(level.parts);
  const connections = level.connections.filter(
    ({from, to}) => from !== to && drawn.has(from) && drawn.has(to)
  );
  const connected = new Set(connections.flatMap(({from, to}) => [from, to]));
  const isWhole = connections.length <= MOST_GIVEN_WHOLE;

  const graph = new library.Graph();
  graph.setGraph({rankdir: 'TB', nodesep: GAP_BESIDE, ranksep: GAP_BELOW});
  const placed = new Map<string, PlacedPart>();
  for (const part of drawn) {
    if (!connected.has(part)) continue;
    const place: PlacedPart = {
      width: PART_WIDTH,
      height: PART_HEIGHT,
      x: Number.NaN,
      y: Number.NaN,
    };
    placed.set(part, place);
    graph.setNode(part, place);
  }
  const ranked = isWhole ? connections : withoutImplied(connected, connections);
  for (const {from, to} of ranked) graph.setEdge(from, to, {});
  // dagre writes the centre of each part into the object given to setNode, and
  // the points of each connection into the one given to setEdge.
  library.layout(graph);

  const wanted = new Map(
    [...placed].map(([part, {x, y}]) => [
      part,
      {x: x - PART_WIDTH / 2, y: y - PART_HEIGHT / 2},
    ])
  );
  const fits = [...wanted.values()].every(
    ({x}) => x + PART_WIDTH <= MAX_LEVEL_WIDTH
  );
  const places = fits ? wanted : wrapped(wanted);

  const rows = rowsOf(places);
  const rowMiddles = new Set(rows.map(({top}) => top + PART_HEIGHT / 2));
  const lines = connections.flatMap(({from, to}): readonly Line[] => {
    const start = places.get(from);
    const end = places.get(to);
    if (start === undefined || end === undefined) return [];
    // The first and the last of dagre's points are on the two cards.
    const given =
      isWhole && fits ? graph.edge(from, to)?.points?.slice(1, -1) : undefined;
    const way = given ?? wayBetween(start, end, rows);
    return [{from, to, points: lineAlong(start, end, way, rowMiddles)}];
  });

  const firstRow = Math.max(0, ...rows.map(({top}) => top + ROW_HEIGHT));
  const unconnected = [...drawn].filter(part => !connected.has(part));
  for (const [index, part] of unconnected.entries()) {
    places.set(part, {
      x: (index % PARTS_PER_ROW) * COLUMN_WIDTH,
      y: firstRow + Math.floor(index / PARTS_PER_ROW) * ROW_HEIGHT,
    });
  }

  const scale = levelScale(rem);
  const scaled = ({x, y}: Point): Point => ({x: x * scale, y: y * scale});
  return {
    places: new Map(
      [...places].map(([part, corner]) => [part, scaled(corner)])
    ),
    lines: lines.map(line => ({...line, points: line.points.map(scaled)})),
  };
}
