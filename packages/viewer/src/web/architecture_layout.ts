import * as dagre from '@dagrejs/dagre';

export interface DrawnLevel {
  readonly parts: readonly string[];
  readonly connections: ReadonlyArray<{
    readonly from: string;
    readonly to: string;
  }>;
}

export const PART_WIDTH = 220;
export const PART_HEIGHT = 72;
const GAP_BESIDE = 40;
const GAP_BELOW = 80;
const UNCONNECTED_PER_ROW = 5;

interface PlacedPart {
  readonly width: number;
  readonly height: number;
  x: number;
  y: number;
}

interface LayoutGraph {
  setGraph(options: {
    readonly rankdir: 'TB';
    readonly nodesep: number;
    readonly ranksep: number;
  }): unknown;
  setNode(part: string, place: PlacedPart): unknown;
  setEdge(from: string, to: string, label: object): unknown;
}

interface LayoutLibrary {
  readonly Graph: new () => LayoutGraph;
  readonly layout: (graph: LayoutGraph) => unknown;
}

// dagre's own types do not resolve under NodeNext: every export would be `any`.
const library: LayoutLibrary = dagre;

/**
 * The top left corner of each part: a part above those it depends on, and the
 * parts with no connection in rows below them all.
 */
export function layOut(
  level: DrawnLevel
): ReadonlyMap<string, {readonly x: number; readonly y: number}> {
  const drawn = new Set(level.parts);
  const connections = level.connections.filter(
    ({from, to}) => from !== to && drawn.has(from) && drawn.has(to)
  );
  const connected = new Set(connections.flatMap(({from, to}) => [from, to]));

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
  for (const {from, to} of connections) graph.setEdge(from, to, {});
  // dagre writes the centre of each part into the object given to setNode.
  library.layout(graph);

  const corners = new Map(
    [...placed].map(([part, {x, y}]) => [
      part,
      {x: x - PART_WIDTH / 2, y: y - PART_HEIGHT / 2},
    ])
  );
  const rowHeight = PART_HEIGHT + GAP_BELOW;
  const firstRow = Math.max(
    0,
    ...[...corners.values()].map(({y}) => y + rowHeight)
  );
  const unconnected = [...drawn].filter(part => !connected.has(part));
  for (const [index, part] of unconnected.entries()) {
    corners.set(part, {
      x: (index % UNCONNECTED_PER_ROW) * (PART_WIDTH + GAP_BESIDE),
      y: firstRow + Math.floor(index / UNCONNECTED_PER_ROW) * rowHeight,
    });
  }
  return corners;
}
