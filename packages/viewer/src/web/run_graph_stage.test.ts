import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {AGENT, type Scene, type SceneNode} from './run_graph_scene.js';
import {createStage} from './run_graph_stage.js';

/** The size of the text of the page, as its root element has it. */
let rootFont: string;
/** The fonts in which names were written, in order. */
let written: string[];

interface WrittenName {
  readonly name: string;
  readonly x: number;
  readonly y: number;
}
/** The names on the picture as it was drawn last, in the order they were written. */
let names: WrittenName[];

/** As much of a canvas as the picture needs, which remembers each name written on it, and its font. */
function canvas(width = 600, height = 400): HTMLCanvasElement {
  const nothing = (): void => undefined;
  const context = {
    font: '',
    arc: nothing,
    beginPath: nothing,
    clearRect: (): void => {
      names = [];
    },
    fill: nothing,
    lineTo: nothing,
    moveTo: nothing,
    setTransform: nothing,
    stroke: nothing,
    measureText: () => ({width: 40}),
    fillText: (name: string, x: number, y: number): void => {
      written.push(context.font);
      names.push({name, x, y});
    },
  };
  const element: unknown = {
    getContext: () => context,
    getBoundingClientRect: () => ({width, height}),
  };
  return element as HTMLCanvasElement;
}

const SCENE: Scene = {
  nodes: [
    {id: AGENT, kind: 'agent', label: 'The agent', calls: 1, group: null},
  ],
  edges: [],
};

beforeEach(() => {
  written = [];
  names = [];
  const getComputedStyle = (): object => ({
    fontFamily: 'Overpass',
    fontSize: rootFont,
    getPropertyValue: (name: string) => (name === 'font-size' ? rootFont : ''),
  });
  class Watching {
    observe(): void {
      // The size of the canvas never changes here.
    }
    disconnect(): void {
      // As above.
    }
  }
  vi.stubGlobal('window', {devicePixelRatio: 1, getComputedStyle});
  vi.stubGlobal('document', {documentElement: {}});
  vi.stubGlobal('getComputedStyle', getComputedStyle);
  vi.stubGlobal('ResizeObserver', Watching);
  vi.stubGlobal('IntersectionObserver', Watching);
  // Nothing moves here: a frame that is asked for never comes.
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the names on the picture of what a run reached for', () => {
  // 11 of the 16 pixels of a browser nobody set, as the words in the bar at the bottom.
  it.each([
    ['16px', 11],
    ['15px', 10.3125],
    ['32px', 22],
  ])('are written as large as the text of the page asks, %s', (font, size) => {
    // Arrange
    rootFont = font;
    const stage = createStage(
      canvas(),
      true,
      () => undefined,
      () => undefined
    );

    // Act
    stage?.show(SCENE);

    // Assert
    stage?.destroy();
    expect(written).toEqual([`${size}px Overpass`]);
  });
});

/** The names written on a picture of so many pixels, each part of it where it is put before anything moves. */
function namesOn(
  width: number,
  height: number,
  nodes: readonly SceneNode[]
): readonly WrittenName[] {
  const stage = createStage(
    canvas(width, height),
    false,
    () => undefined,
    () => undefined
  );
  stage?.setPaused(true);
  stage?.show({nodes, edges: []});
  stage?.settle();
  stage?.destroy();
  return names;
}

const agent: SceneNode = {
  id: AGENT,
  kind: 'agent',
  label: 'The agent',
  calls: 0,
  group: null,
};
const tool = (label: string): SceneNode => ({
  id: `tool:${label}`,
  kind: 'tool',
  label,
  calls: 0,
  group: null,
});
/** Three files of a folder: from three on, the folder's name is written. */
const filesOf = (group: string): readonly SceneNode[] =>
  ['one', 'two', 'three'].map(name => ({
    id: `${group}/${name}`,
    kind: 'file',
    label: name,
    calls: 0,
    group,
  }));

// The agent is in the middle, and the tools around it, a fifth of the height of the picture away. Three folders
// stand to the right above it, below it and to the left above it. Every name is 40 wide.
describe('the names on the picture, where the text of the page is twice as large', () => {
  beforeEach(() => {
    rootFont = '32px';
  });

  it.each([
    ['26 pixels below and above it', 130, ['The agent', 'below', 'above']],
    ['25 pixels below and above it', 125, ['The agent']],
  ])(
    'are written beside that of the agent from 26 pixels on, here %s',
    (_where, height, expected) => {
      // Arrange
      const nodes = [
        agent,
        ...['right', 'below', 'left', 'above'].map(name => tool(name)),
      ];

      // Act
      const shown = namesOn(600, height, nodes);

      // Assert: those to the right and to the left are as high as the agent's, which covers them.
      expect(shown.map(({name}) => name)).toEqual(expected);
    }
  );

  it.each([
    ['26 pixels below it', 92, ['The agent', 'a', 'b', 'c']],
    ['25 pixels below it', 90, ['The agent', 'a', 'c']],
  ])(
    'are written for a folder from 26 pixels on from that of the agent, here %s',
    (_where, height, expected) => {
      // Arrange
      const nodes = [agent, ...filesOf('a'), ...filesOf('b'), ...filesOf('c')];

      // Act
      const shown = namesOn(600, height, nodes);

      // Assert
      expect(shown.map(({name}) => name)).toEqual(expected);
    }
  );

  // The tool is 80 to the right of the middle, and its name 12 from its own.
  it.each([
    ['to the right of what is 220 from the right edge', 600, 392],
    ['to the left of what is closer to it than that', 599, 327.5],
  ])('are written %s', (_where, width, x) => {
    // Arrange
    const nodes = [tool('Read')];

    // Act
    const shown = namesOn(width, 400, nodes);

    // Assert
    expect(shown).toEqual([{name: 'Read', x, y: 200}]);
  });

  it('are whole at the bottom, their middle 20 pixels from it', () => {
    // Arrange: the middle of the second folder's name would be 13 from it.
    const nodes = [...filesOf('a'), ...filesOf('b'), ...filesOf('c')];

    // Act
    const shown = namesOn(600, 200, nodes);

    // Assert
    expect(shown.find(({name}) => name === 'b')?.y).toBe(180);
  });
});
