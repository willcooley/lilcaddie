import {act, type ReactElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {API, type ArchitectureView} from '../api.js';
import {
  PageDocument,
  PageEvent,
  PageNode,
  type Finger,
  type PageFrame,
} from '../testing/page.js';
import {App} from './app.js';
import {layOut} from './architecture_layout.js';
import {ArchitectureArea, ArchitectureShown} from './architecture_page.js';

type Measured = (
  entries: ReadonlyArray<{
    readonly target: PageNode;
    readonly contentRect: PageFrame;
  }>
) => void;

let page: PageDocument;
let area: PageNode;
let root: Root;
let place: {hash: string; search: string; pathname: string};
/** Tells everything that watches the size of an element what that size is. */
let measure: () => void;
/** How many times something waits to be told the size of an element. */
let watching: () => number;
/** The size of the text of the page, as its root element has it. */
let rootFont: string;
let windowListeners: Map<string, Set<(event: object) => void>>;

beforeEach(() => {
  vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
  page = new PageDocument();
  place = {hash: '#/architecture', search: '', pathname: '/'};
  rootFont = '16px';
  windowListeners = new Map();
  const watched = new Map<PageNode, Set<Measured>>();
  measure = () => {
    for (const [target, all] of watched) {
      for (const told of all) told([{target, contentRect: page.frame}]);
    }
  };
  watching = () => [...watched.values()].reduce((sum, {size}) => sum + size, 0);
  class Sizes {
    constructor(private readonly told: Measured) {}
    observe(target: PageNode): void {
      watched.set(target, (watched.get(target) ?? new Set()).add(this.told));
    }
    unobserve(target: PageNode): void {
      watched.get(target)?.delete(this.told);
    }
    disconnect(): void {
      for (const all of watched.values()) all.delete(this.told);
    }
  }
  const getComputedStyle = (): object => ({
    fontSize: rootFont,
    transform: 'none',
    getPropertyValue: (name: string) => (name === 'font-size' ? rootFont : ''),
  });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', page);
  vi.stubGlobal('Element', PageNode);
  vi.stubGlobal('HTMLElement', PageNode);
  // What a person does here is a `PageEvent`, which is not one of the mouse.
  vi.stubGlobal('MouseEvent', vi.fn());
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('ResizeObserver', Sizes);
  vi.stubGlobal('getComputedStyle', getComputedStyle);
  // A touch screen, on which the library listens for fingers.
  vi.stubGlobal('navigator', {maxTouchPoints: 5, userAgent: ''});
  vi.stubGlobal('window', {
    document: page,
    location: place,
    getComputedStyle,
    HTMLElement: PageNode,
    HTMLIFrameElement: vi.fn(),
    DOMMatrixReadOnly: class {
      readonly m22 = 1;
    },
    addEventListener: (type: string, listener: (event: object) => void) => {
      windowListeners.set(
        type,
        (windowListeners.get(type) ?? new Set()).add(listener)
      );
    },
    removeEventListener: (type: string, listener: (event: object) => void) => {
      windowListeners.get(type)?.delete(listener);
    },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
    localStorage: {getItem: () => null, setItem: () => undefined},
  });
  area = page.body.appendChild(page.createElement('div'));
  const container: unknown = area;
  root = createRoot(container as Element);
});

afterEach(async () => {
  await doing(() => {
    root.unmount();
  });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Does `work`, and lets everything that is ready to follow it do so. */
async function doing(work: () => void): Promise<void> {
  await act(async () => {
    work();
    for (let turn = 0; turn < 20; turn++) {
      await new Promise(resolve => {
        setImmediate(resolve);
      });
    }
  });
}

async function show(shown: ReactElement): Promise<void> {
  await doing(() => {
    root.render(shown);
  });
  await doing(() => {
    measure();
  });
}

function one(is: (node: PageNode) => boolean): PageNode {
  const [found] = area.all(is);
  if (found === undefined) throw new Error('It is not on the page.');
  return found;
}

const labelled = (label: string): PageNode =>
  one(node => node.getAttribute('aria-label') === label);

/** The button on the card of a part, by the part's name. */
const cardButton = (name: string): PageNode =>
  one(
    node => node.nodeName === 'BUTTON' && node.getAttribute('title') === name
  );

/** The part of a line that is drawn and can be pressed. */
function lineOf(words: string): PageNode {
  const [drawn] = labelled(words).querySelectorAll('.react-flow__edge-path');
  if (drawn === undefined) throw new Error('The line is not drawn.');
  return drawn;
}

/** How far the diagram is moved, and how large it is shown. */
function viewport(): {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
} {
  const {transform} = one(node => node.matches('.react-flow__viewport')).style;
  const [x = Number.NaN, y = Number.NaN, zoom = Number.NaN] = (
    String(transform).match(/-?[\d.]+(?:e-?\d+)?/g) ?? []
  ).map(Number);
  return {x, y, zoom};
}

const press = (node: PageNode): Promise<void> =>
  doing(() => {
    node.dispatchEvent(new PageEvent('click', node));
  });

type MarkedPart = ArchitectureView['parts'][number];

function part(id: string, more: Partial<MarkedPart> = {}): MarkedPart {
  return {
    id,
    kind: 'package',
    name: id.slice(id.indexOf(':') + 1),
    files: 3,
    dependsOn: 1,
    dependedOnBy: 0,
    drawn: true,
    certain: true,
    broken: 0,
    brokenByReading: 0,
    ...more,
  };
}

const VIEW = {
  state: 'part',
  application: 'shop',
  packaged: true,
  indexedAt: '2026-12-22T10:00:00.000Z',
  part: part('app', {kind: 'app', name: 'Application'}),
  path: [{id: 'app', name: 'Application'}],
  parts: [part('package:api'), part('package:store')],
  outside: [],
  connections: [{from: 'package:api', to: 'package:store', files: 4}],
  leftOut: 0,
  doubt: {imports: 0, languages: [], unread: []},
  outgoing: 0,
  notJudged: [],
  facts: [],
  explanation: null,
  writeWith: 'lilcaddie map propose explanation app',
  features: [],
  topics: [],
  walkthrough: null,
  advice: [],
  clear: ['circle', 'hub', 'long-file', 'untested'],
  rules: [],
  rulesFiles: {files: ['AGENTS.md'], lookedFor: ['AGENTS.md'], unread: []},
  checkedAt: null,
  waiting: 0,
} satisfies ArchitectureView;

const showLevel = (more: Partial<ArchitectureView> = {}): Promise<void> =>
  show(<ArchitectureShown answer={{...VIEW, ...more}} />);

/** Three packages, each importing from the next, with the first importing from the last as well. */
const CHAIN = {
  parts: [part('package:store'), part('package:api'), part('package:web')],
  connections: [
    {from: 'package:web', to: 'package:api', files: 1},
    {from: 'package:api', to: 'package:store', files: 2},
    {from: 'package:web', to: 'package:store', files: 3},
  ],
};

describe('a card on the diagram', () => {
  it('opens its part when it is pressed', async () => {
    // Arrange
    await showLevel();

    // Act
    await press(cardButton('store'));

    // Assert
    expect(place.hash).toBe('#/architecture/package%3Astore');
  });

  it('comes to the middle of the diagram when the keyboard reaches it', async () => {
    // Arrange: the store stands at 0, 152, so its middle is at 110, 188; the middle of the frame is at 520, 280.
    await showLevel();
    const before = viewport();
    page.byKeyboard = true;

    // Act
    await doing(() => {
      cardButton('store').focus();
    });

    // Assert
    expect(before).toEqual({x: 410, y: 168, zoom: 1});
    expect(viewport()).toEqual({x: 410, y: 92, zoom: 1});
  });

  it('has the page scroll to the middle of the diagram, where it then is, when the keyboard reaches it', async () => {
    // Arrange
    await showLevel();
    page.byKeyboard = true;

    // Act
    await doing(() => {
      cardButton('store').focus();
    });

    // Assert
    expect(page.shown?.matches('.top-1/2')).toBe(true);
    expect(page.shown?.matches('.-translate-y-1/2')).toBe(true);
    // As high as a card of 72 pixels drawn as large as it goes.
    expect(page.shown?.style).toMatchObject({height: '108px'});
  });

  it('scrolls nothing when the mouse gives it the focus', async () => {
    // Arrange
    await showLevel();
    page.byKeyboard = false;

    // Act
    await doing(() => {
      cardButton('store').focus();
    });

    // Assert
    expect(page.shown).toBeNull();
  });

  it('stays where it is when the mouse gives it the focus', async () => {
    // Arrange
    await showLevel();
    page.byKeyboard = false;

    // Act
    await doing(() => {
      cardButton('store').focus();
    });

    // Assert
    expect(viewport()).toEqual({x: 410, y: 168, zoom: 1});
  });

  it('is reached by the keyboard from the top down, whatever the order of the parts', async () => {
    // Arrange
    const level = CHAIN;

    // Act
    await showLevel(level);

    // Assert
    const reached = one(node => node.matches('.react-flow'))
      .all(node => node.nodeName === 'BUTTON' && node.hasAttribute('title'))
      .map(node => node.getAttribute('title'))
      .filter(name => ['web', 'api', 'store'].includes(name ?? ''));
    expect(reached).toEqual(['web', 'api', 'store']);
  });

  it('is reached by the keyboard from left to right among those beside it', async () => {
    // Arrange: given from right to left.
    const ids = ['package:a', 'package:b', 'package:c'];
    const connections = ids.map(to => ({from: 'package:web', to, files: 1}));
    const {places} = layOut({parts: ['package:web', ...ids], connections});
    const leftOf = (id: string): number => places.get(id)?.x ?? Number.NaN;
    const leftToRight = [...ids].sort((a, b) => leftOf(a) - leftOf(b));
    const parts = [
      part('package:web'),
      ...[...leftToRight].reverse().map(id => part(id)),
    ];

    // Act
    await showLevel({parts, connections});

    // Assert
    const cards = area.querySelectorAll('.react-flow__node').map(node => ({
      id: node.getAttribute('data-id'),
      at: String(node.style.transform)
        .match(/-?[\d.]+/g)
        ?.map(Number),
    }));
    const [top, ...beside] = cards;
    const lefts = beside.map(({at}) => at?.[0] ?? Number.NaN);
    expect(top?.id).toBe('package:web');
    expect(new Set(beside.map(({at}) => at?.[1])).size).toBe(1);
    expect(new Set(lefts).size).toBe(3);
    expect([...lefts].sort((a, b) => a - b)).toEqual(lefts);
  });
});

describe('a line on the diagram', () => {
  it('tells how many files make it when it is pressed', async () => {
    // Arrange
    await showLevel();
    const told = one(node => node.getAttribute('aria-live') === 'polite');
    const before = told.textContent;

    // Act
    await press(lineOf('4 files of api import from store'));

    // Assert
    expect(before).toContain('Choose a card to open it, or a line');
    expect(told.textContent).toBe('4 files of api import from store.');
  });

  it('is no longer told of once the empty diagram is pressed', async () => {
    // Arrange
    await showLevel();
    await press(lineOf('4 files of api import from store'));

    // Act
    await press(one(node => node.matches('.react-flow__pane')));

    // Assert
    const told = one(node => node.getAttribute('aria-live') === 'polite');
    expect(told.textContent).toContain('Choose a card to open it, or a line');
  });

  it('is drawn through each of its points, so that it goes around a card between its ends', async () => {
    // Arrange
    const {lines} = layOut({
      parts: CHAIN.parts.map(({id}) => id),
      connections: CHAIN.connections,
    });
    const around = lines.find(
      ({from, to}) => from === 'package:web' && to === 'package:store'
    );

    // Act
    await showLevel(CHAIN);

    // Assert
    const drawn = lineOf('3 files of web import from store').getAttribute('d');
    const points = around?.points ?? [];
    const missed = points.filter(
      ({x, y}) => drawn?.includes(`${x} ${y}`) !== true
    );
    expect(points.length).toBeGreaterThan(2);
    expect(missed).toEqual([]);
  });
});

describe('a line that turns between two cards', () => {
  it('has its corner rounded from 8 pixels before it to 8 pixels after it', async () => {
    // Arrange: from the web to the api, which stands to the right of it, a line has one point between its ends.
    const words = '1 file of web imports from api';

    // Act
    await showLevel(CHAIN);

    // Assert
    const drawn = lineOf(words).getAttribute('d') ?? '';
    const corners = [
      ...drawn.matchAll(/L (\S+) (\S+) Q (\S+) (\S+) (\S+) (\S+)/g),
    ].map(([, ...numbers]) => numbers.map(Number));
    const rounded = corners.map(
      ([fromX = NaN, fromY = NaN, x = NaN, y = NaN, toX = NaN, toY = NaN]) => [
        Math.hypot(fromX - x, fromY - y),
        Math.hypot(toX - x, toY - y),
      ]
    );
    expect(rounded).toEqual([[expect.closeTo(8, 6), expect.closeTo(8, 6)]]);
  });
});

describe('a level with lines that pass beyond its cards', () => {
  it('opens with the cards and those lines together in the middle of the frame', async () => {
    // Arrange: 40 parts, each importing the three after it and the first seven the fourth as well. They stand in
    // one column, 220 wide and 6,000 high, and the lines past three of them run 50 to the left of it.
    page.frame = {width: 1_040, height: 6_100};
    const ids = Array.from({length: 40}, (_, index) => `package:p${index}`);
    const connections = ids.flatMap((from, index) =>
      ids
        .slice(index + 1, index + (index < 7 ? 5 : 4))
        .map(to => ({from, to, files: 1}))
    );

    // Act
    await showLevel({parts: ids.map(id => part(id)), connections});

    // Assert: from -50 to 220 is 270 wide, so 385 are left on each side, and 50 above and below.
    expect(connections).toHaveLength(121);
    expect(viewport()).toEqual({x: 435, y: 50, zoom: 1});
  });
});

describe('the lines of a level', () => {
  const lineGroup = (words: string): PageNode => labelled(words);

  it('end in an arrow at the part that is imported, and have none where they begin', async () => {
    // Arrange
    const words = '4 files of api import from store';

    // Act
    await showLevel();

    // Assert
    const drawn = lineOf(words);
    const [, marker = 'none'] =
      /^url\('?#(.*?)'?\)$/.exec(drawn.getAttribute('marker-end') ?? '') ?? [];
    const arrow = one(
      node => node.nodeName === 'marker' && node.getAttribute('id') === marker
    );
    expect(arrow.querySelectorAll('.arrowclosed')).toHaveLength(1);
    expect(drawn.getAttribute('marker-start')).toBeNull();
  });

  it('stand back while another of them is chosen', async () => {
    // Arrange
    await showLevel(CHAIN);
    const all = [
      '1 file of web imports from api',
      '2 files of api import from store',
      '3 files of web import from store',
    ];
    const quiet = (): readonly string[] =>
      all.filter(words => lineGroup(words).matches('.dw-talk-quiet'));
    const before = quiet();

    // Act
    await press(lineOf('2 files of api import from store'));

    // Assert
    expect(before).toEqual([]);
    expect(quiet()).toEqual([
      '1 file of web imports from api',
      '3 files of web import from store',
    ]);
  });
});

describe('a card of a part outside the open one', () => {
  it('is marked and named as outside, and no other is', async () => {
    // Arrange
    const level = {
      parts: [part('package:api')],
      outside: [part('package:store')],
    };

    // Act
    await showLevel(level);

    // Assert
    const told = area.querySelectorAll('.react-flow__node').map(node => ({
      name: node.getAttribute('aria-label'),
      marks: node
        .all(inside => inside.nodeName === 'SPAN')
        .map(inside => inside.textContent)
        .filter(words => words === 'Outside'),
    }));
    expect(told).toEqual([
      {name: 'api', marks: []},
      {name: 'Outside: store', marks: ['Outside']},
    ]);
  });
});

describe('the border of a card', () => {
  it('is dashed for a part outside the open one, and for no other', async () => {
    // Arrange
    const level = {
      parts: [part('package:api')],
      outside: [part('package:store')],
    };

    // Act
    await showLevel(level);

    // Assert
    const dashed = area.querySelectorAll('.[&>button]:border-dashed');
    expect(
      dashed.map(node =>
        node
          .all(inside => inside.nodeName === 'BUTTON')
          .map(inside => inside.getAttribute('title'))
      )
    ).toEqual([['store']]);
  });
});

describe('a step of the walkthrough', () => {
  const WALKTHROUGH = {
    steps: [
      {part: 'package:api', text: 'An order arrives.'},
      {part: 'package:store', text: 'It is kept.'},
    ],
    outdated: false,
  };
  const stepButton = (text: string): PageNode =>
    one(node => node.nodeName === 'BUTTON' && node.textContent.includes(text));
  /** The names of the cards that are marked as the chosen step. */
  const marked = (): ReadonlyArray<string | null> =>
    area
      .all(node => node.getAttribute('aria-current') === 'step')
      .map(node => node.getAttribute('title'));
  const pressed = (): readonly string[] =>
    area
      .all(node => node.getAttribute('aria-pressed') === 'true')
      .map(node => node.textContent);

  it('has the card of its part marked, and brought to the middle of the diagram, once it is pressed', async () => {
    // Arrange: the middle of the store is at 110, 188; that of the frame at 520, 280.
    await showLevel({walkthrough: WALKTHROUGH});
    const before = {marked: marked(), viewport: viewport()};

    // Act
    await press(stepButton('It is kept.'));

    // Assert
    expect(before).toEqual({marked: [], viewport: {x: 410, y: 168, zoom: 1}});
    expect(marked()).toEqual(['store']);
    expect(viewport()).toEqual({x: 410, y: 92, zoom: 1});
    expect(page.shown?.matches('.dw-agents')).toBe(true);
    expect(area.textContent).toContain('store is highlighted on the diagram.');
  });

  it('is no longer chosen once it is pressed again', async () => {
    // Arrange
    await showLevel({walkthrough: WALKTHROUGH});
    await press(stepButton('It is kept.'));
    const before = pressed();

    // Act
    await press(stepButton('It is kept.'));

    // Assert
    expect(before).toEqual(['2.It is kept.store']);
    expect(pressed()).toEqual([]);
    expect(marked()).toEqual([]);
    expect(area.textContent).not.toContain('is highlighted on the diagram.');
  });

  it('takes the place of the one chosen before it', async () => {
    // Arrange
    await showLevel({walkthrough: WALKTHROUGH});
    await press(stepButton('It is kept.'));

    // Act
    await press(stepButton('An order arrives.'));

    // Assert: the middle of the first card is at 110, 36.
    expect(pressed()).toEqual(['1.An order arrives.api']);
    expect(marked()).toEqual(['api']);
    expect(viewport()).toEqual({x: 410, y: 244, zoom: 1});
  });

  it('is not chosen on the page of the next part, and neither is a line', async () => {
    // Arrange: two features carried by the same two files, so that both have the line and as many steps.
    const files = [
      part('file:orders.ts', {kind: 'file', files: 1}),
      part('file:store.ts', {kind: 'file', files: 1}),
    ];
    const feature = (name: string): Partial<ArchitectureView> => ({
      part: part(`feature:${name}`, {kind: 'feature', name}),
      parts: files,
      connections: [{from: 'file:orders.ts', to: 'file:store.ts', files: 1}],
      walkthrough: {
        steps: [{part: 'file:store.ts', text: `It keeps ${name}.`}],
        outdated: false,
      },
    });
    const line = '1 file of orders.ts imports from store.ts';
    const lineTold = (): boolean => area.textContent.includes(`${line}.`);
    await showLevel(feature('orders'));
    await press(stepButton('It keeps orders.'));
    await press(lineOf(line));
    const before = {pressed: pressed(), marked: marked(), line: lineTold()};

    // Act
    await showLevel(feature('returns'));

    // Assert
    expect(before).toEqual({
      pressed: ['1.It keeps orders.store.ts'],
      marked: ['store.ts'],
      line: true,
    });
    expect(area.textContent).toContain('It keeps returns.');
    expect({pressed: pressed(), marked: marked(), line: lineTold()}).toEqual({
      pressed: [],
      marked: [],
      line: false,
    });
    expect(viewport()).toEqual({x: 410, y: 168, zoom: 1});
  });
});

describe('a card reached where the level is shown too small to read', () => {
  it('comes to the middle at the smallest size at which its name can be read', async () => {
    // Arrange: 8 rows of 5 cards. The last one stands at 1,040, 1,064, so its middle is at 1,150, 1,100.
    await showLevel({
      parts: Array.from({length: 40}, (_, index) => part(`package:p${index}`)),
      connections: [],
    });
    await press(labelled('Show the whole level'));
    const before = viewport().zoom;
    page.byKeyboard = true;

    // Act
    await doing(() => {
      cardButton('p39').focus();
    });

    // Assert: 13.8 of the 16 pixels of the text; 520 - 1,150 * 0.8625 and 280 - 1,100 * 0.8625.
    const {x, y, zoom} = viewport();
    expect(before).toBeLessThan(0.5);
    expect(zoom).toBeCloseTo(0.8625, 6);
    expect(x).toBeCloseTo(-471.875, 6);
    expect(y).toBeCloseTo(-668.75, 6);
  });

  it('comes to the middle no wider than its frame, where that is too narrow to read it in', async () => {
    // Arrange: as above, so the middle of the last card is at 1,150, 1,100; that of the frame is at 90, 224.
    page.frame = {width: 180, height: 448};
    await showLevel({
      parts: Array.from({length: 40}, (_, index) => part(`package:p${index}`)),
      connections: [],
    });
    await press(labelled('Show the whole level'));
    const before = viewport().zoom;
    page.byKeyboard = true;

    // Act
    await doing(() => {
      cardButton('p39').focus();
    });

    // Assert: 132 of the 180 pixels are between the margins of 24, for a card of 220; 90 - 1,150 * 0.6 and 224 - 1,100 * 0.6.
    const {x, y, zoom} = viewport();
    expect(before).toBeLessThan(0.2);
    expect(zoom).toBeCloseTo(0.6, 6);
    expect(x).toBeCloseTo(-600, 6);
    expect(y).toBeCloseTo(-436, 6);
  });
});

describe('the diagram in a frame that changes its size', () => {
  const PHONE = {width: 340, height: 560};
  const TURNED = {width: 700, height: 320};

  /** Gives the diagram another frame, as turning a phone does. */
  const turn = (frame: PageFrame): Promise<void> =>
    doing(() => {
      page.frame = frame;
      measure();
    });

  it.each([
    [
      'swiped',
      async (): Promise<void> => {
        const pane = one(node => node.matches('.react-flow__pane'));
        const finger = (clientX: number): readonly Finger[] => [
          {identifier: 1, clientX, clientY: 200},
        ];
        await doing(() => {
          pane.dispatchEvent(new PageEvent('touchstart', pane, finger(200)));
          pane.dispatchEvent(new PageEvent('touchmove', pane, finger(150)));
          pane.dispatchEvent(new PageEvent('touchmove', pane, finger(120)));
          pane.dispatchEvent(new PageEvent('touchend', pane));
        });
      },
    ],
    ['zoomed', (): Promise<void> => press(labelled('Zoom Out'))],
  ])(
    'keeps what a person %s to, and opens anew only until then',
    async (_how, move) => {
      // Arrange: a level 220 by 224, in the middle of each frame until it is moved.
      page.frame = PHONE;
      await showLevel();
      const opened = [viewport()];
      await turn(TURNED);
      opened.push(viewport());
      await move();
      const moved = viewport();

      // Act
      await turn(PHONE);

      // Assert
      expect(opened).toEqual([
        {x: 60, y: 168, zoom: 1},
        {x: 240, y: 48, zoom: 1},
      ]);
      expect(moved).not.toEqual(opened[1]);
      expect(viewport()).toEqual(moved);
    }
  );

  it('brings the card of the chosen step to its middle again', async () => {
    // Arrange: the middle of the store is at 110, 188.
    page.frame = PHONE;
    await showLevel({
      walkthrough: {
        steps: [{part: 'package:store', text: 'It is kept.'}],
        outdated: false,
      },
    });
    await press(
      one(
        node =>
          node.nodeName === 'BUTTON' && node.textContent.includes('It is kept.')
      )
    );
    const before = viewport();

    // Act
    await turn(TURNED);

    // Assert: the middle of the frame is at 170, 280, and then at 350, 160.
    expect(before).toEqual({x: 60, y: 92, zoom: 1});
    expect(viewport()).toEqual({x: 240, y: -28, zoom: 1});
  });

  it('is no longer watched once it is gone', async () => {
    // Arrange
    const before = watching();
    await showLevel();
    const during = watching();

    // Act
    await show(<p>Another page</p>);

    // Assert
    expect(during).toBeGreaterThan(before);
    expect(watching()).toBe(before);
  });
});

describe('the button that shows the whole level', () => {
  it('makes a level small enough to be seen from its top to its bottom', async () => {
    // Arrange: 8 rows of 5 cards, 1,260 wide and 1,136 high, in a frame with 24 around it: 512 / 1,136.
    await showLevel({
      parts: Array.from({length: 40}, (_, index) => part(`package:p${index}`)),
      connections: [],
    });
    const before = viewport();

    // Act
    await press(labelled('Show the whole level'));

    // Assert
    const after = viewport();
    expect(before.zoom).toBeCloseTo(0.8625, 6);
    expect(after.zoom).toBeCloseTo(0.450704, 5);
    expect(after.x).toBeCloseTo(236.056, 2);
    expect(after.y).toBe(24);
  });
});

describe('a swipe of one finger over the diagram', () => {
  /** Puts a finger down at 200, 200 and moves it to `x`, `y`; the event it gives is the move. */
  async function swipeTo(x: number, y: number): Promise<PageEvent> {
    const pane = one(node => node.matches('.react-flow__pane'));
    const finger = (clientX: number, clientY: number): Finger => ({
      identifier: 1,
      clientX,
      clientY,
    });
    const moved = new PageEvent('touchmove', pane, [finger(x, y)]);
    await doing(() => {
      pane.dispatchEvent(new PageEvent('touchstart', pane, [finger(200, 200)]));
      pane.dispatchEvent(moved);
    });
    return moved;
  }

  it('that goes up is left to the page, which scrolls', async () => {
    // Arrange
    await showLevel();

    // Act
    const moved = await swipeTo(205, 150);

    // Assert
    expect(moved.defaultPrevented).toBe(false);
    expect(viewport()).toEqual({x: 410, y: 168, zoom: 1});
  });

  it('that goes sideways moves the diagram, and not the page', async () => {
    // Arrange
    await showLevel();

    // Act
    const moved = await swipeTo(150, 205);

    // Assert
    expect(moved.defaultPrevented).toBe(true);
    expect(viewport().x).toBeLessThan(410);
  });
});

describe('the wheel of a mouse over the diagram', () => {
  it('is left to the page, which scrolls, and does not change the size of the diagram', async () => {
    // Arrange
    await showLevel();
    const pane = one(node => node.matches('.react-flow__pane'));
    const turned = Object.assign(new PageEvent('wheel', pane), {
      deltaX: 0,
      deltaY: 120,
      deltaMode: 0,
      ctrlKey: false,
      clientX: 200,
      clientY: 200,
    });

    // Act
    await doing(() => {
      pane.dispatchEvent(turned);
    });

    // Assert
    expect(turned.defaultPrevented).toBe(false);
    expect(viewport()).toEqual({x: 410, y: 168, zoom: 1});
  });
});

describe('what the keyboard reaches on the diagram', () => {
  it('is the button of a card, and neither the card around it nor a line, which would open nothing', async () => {
    // Arrange
    const level = {};

    // Act
    await showLevel(level);

    // Assert
    const reached = area
      .all(
        node =>
          node.matches('.react-flow__node') || node.matches('.react-flow__edge')
      )
      .map(node => node.getAttribute('tabindex'));
    expect(reached).toEqual([null, null, null]);
    expect(cardButton('store').nodeName).toBe('BUTTON');
  });
});

describe('two fingers on the diagram', () => {
  it('that go up move the diagram, and not the page', async () => {
    // Arrange
    await showLevel();
    const pane = one(node => node.matches('.react-flow__pane'));
    const fingersAt = (clientY: number): readonly Finger[] => [
      {identifier: 1, clientX: 200, clientY},
      {identifier: 2, clientX: 300, clientY},
    ];
    const moved = new PageEvent('touchmove', pane, fingersAt(150));

    // Act
    await doing(() => {
      pane.dispatchEvent(new PageEvent('touchstart', pane, fingersAt(200)));
      pane.dispatchEvent(moved);
    });

    // Assert: the level was at 410, 168.
    expect(moved.defaultPrevented).toBe(true);
    expect(viewport()).toEqual({x: 410, y: 118, zoom: 1});
  });
});

describe('a level that is too large for its frame, where the text of the page has another size', () => {
  /** 8 rows of 5 cards: 1,260 by 1,136 pixels for text of 16 pixels. */
  const FORTY = {
    parts: Array.from({length: 40}, (_, index) => part(`package:p${index}`)),
    connections: [],
  };

  // The text of a card is shown as large as 13.8 pixels of the page's own, and never larger than it is.
  it.each([
    // The rows are 945 wide, so 47.5 are left on each side.
    ['12px', 1, 47.5],
    ['15px', 0.92, 24],
    ['16px', 0.8625, 24],
    ['32px', 0.43125, 24],
  ])('opens for text of %s at a zoom of %f', async (font, zoom, x) => {
    // Arrange
    rootFont = font;

    // Act
    await showLevel(FORTY);

    // Assert
    const opened = viewport();
    expect(opened.zoom).toBeCloseTo(zoom, 6);
    expect(opened.x).toBeCloseTo(x, 6);
    expect(opened.y).toBeCloseTo(24, 6);
  });

  it.each([
    ['326 pixels wide, with text of 32 pixels', 326, '32px', 440],
    ['180 pixels wide, with text of 16 pixels', 180, '16px', 220],
  ])(
    'opens with its first card wholly in view in a frame %s',
    async (_name, width, font, card) => {
      // Arrange
      rootFont = font;
      page.frame = {width, height: 448};

      // Act
      await showLevel(FORTY);

      // Assert: the first card stands at 0, 0.
      const {x, zoom} = viewport();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + card * zoom).toBeLessThanOrEqual(width);
    }
  );

  /** The text of the page gets another size, while its frame keeps the one it has. */
  async function textBecomes(font: string): Promise<void> {
    rootFont = font;
    await doing(() => {
      for (const listener of windowListeners.get('resize') ?? []) listener({});
    });
  }

  it('opens anew where the text gets another size and nobody has moved it', async () => {
    // Arrange
    await showLevel(FORTY);

    // Act
    await textBecomes('32px');

    // Assert: 13.8 / 32.
    const {x, y, zoom} = viewport();
    expect(zoom).toBeCloseTo(0.43125, 6);
    expect(x).toBeCloseTo(24, 6);
    expect(y).toBeCloseTo(24, 6);
  });

  it('stays where a person moved it, though the text gets another size', async () => {
    // Arrange
    await showLevel(FORTY);
    await press(labelled('Show the whole level'));
    const moved = viewport();

    // Act
    await textBecomes('32px');

    // Assert
    expect(moved.zoom).toBeLessThan(0.8);
    expect(viewport()).toEqual(moved);
  });

  it('has a card the keyboard reaches come to the middle at the size it opens at', async () => {
    // Arrange: with text of 32 pixels the last card stands at 2,080, 2,128, so its middle is at 2,300, 2,200.
    rootFont = '32px';
    await showLevel(FORTY);
    await press(labelled('Show the whole level'));
    const before = viewport().zoom;
    page.byKeyboard = true;

    // Act
    await doing(() => {
      cardButton('p39').focus();
    });

    // Assert: 520 - 2,300 * 0.43125 and 280 - 2,200 * 0.43125.
    const {x, y, zoom} = viewport();
    expect(before).toBeLessThan(0.25);
    expect(zoom).toBeCloseTo(0.43125, 6);
    expect(x).toBeCloseTo(-471.875, 6);
    expect(y).toBeCloseTo(-668.75, 6);
  });
});

describe('the diagram where the text of the page is twice as large', () => {
  const cardNodes = (): readonly PageNode[] =>
    area.querySelectorAll('.react-flow__node');

  it.each([
    ['16px', '220px', '72px'],
    ['32px', '440px', '144px'],
  ])(
    'has cards that hold their words, where that text is %s',
    async (font, width, height) => {
      // Arrange
      rootFont = font;

      // Act
      await showLevel();

      // Assert
      const sizes = cardNodes().map(({style}) => [style.width, style.height]);
      expect(sizes).toEqual([
        [width, height],
        [width, height],
      ]);
    }
  );

  // With reduced motion the size changes in a transition, which ends after the window was resized.
  it.each(['resize', 'transitionend', 'transitioncancel'])(
    'has its cards grow with the text once the window tells of %s',
    async type => {
      // Arrange
      await showLevel({parts: [part('package:api')], connections: []});
      rootFont = '32px';

      // Act
      await doing(() => {
        for (const listener of windowListeners.get(type) ?? []) listener({});
      });

      // Assert
      expect(cardNodes().map(({style}) => style.width)).toEqual(['440px']);
    }
  );

  it('leaves nothing listening to the window for the size of its text once it is gone', async () => {
    // Arrange
    const listening = (): readonly number[] =>
      ['resize', 'transitionend', 'transitioncancel'].map(
        type => windowListeners.get(type)?.size ?? 0
      );
    const before = listening();
    await showLevel();

    // Act
    await show(<p>Another page</p>);

    // Assert
    expect(listening()).toEqual(before);
  });

  it('brings the middle of a card of that size to its own, once the keyboard reaches it', async () => {
    // Arrange: the store stands at 0, 304 and is 440 by 144, so its middle is at 220, 376.
    rootFont = '32px';
    await showLevel();
    page.byKeyboard = true;

    // Act
    await doing(() => {
      cardButton('store').focus();
    });

    // Assert
    expect(viewport()).toEqual({x: 300, y: -96, zoom: 1});
  });

  it('brings the middle of a card of that size to its own, once a step names its part', async () => {
    // Arrange: as above.
    rootFont = '32px';
    await showLevel({
      walkthrough: {
        steps: [{part: 'package:store', text: 'It is kept.'}],
        outdated: false,
      },
    });

    // Act
    await press(
      one(
        node =>
          node.nodeName === 'BUTTON' && node.textContent.includes('It is kept.')
      )
    );

    // Assert
    expect(viewport()).toEqual({x: 300, y: -96, zoom: 1});
  });

  it('opens with a card of that size in the middle of its frame', async () => {
    // Arrange: a card of 440 by 144 in a frame of 1,040 by 560.
    rootFont = '32px';

    // Act
    await showLevel({parts: [part('package:api')], connections: []});

    // Assert
    expect(viewport()).toEqual({x: 300, y: 208, zoom: 1});
  });
});

describe('“Try again” under a part that did not arrive', () => {
  const LATE = 'The architecture did not arrive within 30 seconds.';

  /** Shows the page of `module:store`, which was refused, is asked for, or is there. */
  const showStore = (
    state: 'refused' | 'asked for' | 'there',
    askAgain: () => void = () => undefined
  ): Promise<void> =>
    show(
      <ArchitectureArea
        part="module:store"
        watched={{
          answer:
            state === 'there'
              ? {state: 'missing', asked: 'module:store', closest: []}
              : null,
          problem: state === 'refused' ? LATE : null,
          opening: state === 'asked for',
          askAgain,
        }}
      />
    );
  const retry = (): PageNode =>
    one(node => node.nodeName === 'BUTTON' && node.textContent === 'Try again');

  it('stands on a page that has its title, though there is no part to show', async () => {
    // Arrange
    const isTitle = (node: PageNode): boolean => node.nodeName === 'H1';

    // Act
    await showStore('refused');

    // Assert
    expect(area.all(isTitle).map(node => node.textContent)).toEqual([
      'Architecture',
    ]);
    expect(area.all(node => node.nodeName === 'MAIN')).toHaveLength(1);
    expect(area.textContent).toContain(LATE);
  });

  it('asks for the part again, and keeps the focus on the page of the map once it is gone', async () => {
    // Arrange
    let asked = 0;
    await showStore('refused', () => {
      asked += 1;
    });
    retry().focus();

    // Act
    await press(retry());

    // Assert
    await showStore('asked for');
    expect(area.textContent).not.toContain('Try again');
    expect(asked).toBe(1);
    expect(page.activeElement === page.body).toBe(false);
    expect(area.contains(page.activeElement)).toBe(true);
  });

  it('has the focus go to the title of the part once that part arrives, though it is the first one opened', async () => {
    // Arrange
    await showStore('refused');
    retry().focus();
    await press(retry());
    await showStore('asked for');

    // Act
    await showStore('there');

    // Assert
    expect(page.activeElement?.textContent).toBe('This part no longer exists');
  });
});

/** Stands in for the stream of changes, which tells of none here. */
function stubStream(): void {
  vi.stubGlobal(
    'EventSource',
    class {
      addEventListener(): void {
        // Nothing changes here.
      }
      removeEventListener(): void {
        // As above.
      }
      close(): void {
        // Nothing is open.
      }
    }
  );
}

/** A stream of changes that does what the test says: it opens, is refused, or tells of a change. */
interface TestStream {
  readonly open: () => void;
  readonly refuse: () => void;
  readonly change: () => void;
}

/** Stands in for the stream of changes; gives those the page opened, in order. */
function stubTestStreams(): readonly TestStream[] {
  const streams: TestStream[] = [];
  vi.stubGlobal(
    'EventSource',
    class {
      static readonly CLOSED = 2;
      onopen: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readyState = 0;
      constructor() {
        const heard = new Set<() => void>();
        this.addEventListener = (type, listener) => {
          if (type === 'change') heard.add(listener);
        };
        this.removeEventListener = (_type, listener) => {
          heard.delete(listener);
        };
        streams.push({
          open: () => {
            this.readyState = 1;
            this.onopen?.();
          },
          refuse: () => {
            this.readyState = 2;
            this.onerror?.();
          },
          change: () => {
            for (const listener of heard) listener();
          },
        });
      }
      addEventListener: (type: string, listener: () => void) => void;
      removeEventListener: (type: string, listener: () => void) => void;
      close(): void {
        this.readyState = 2;
      }
    }
  );
  return streams;
}

describe('the dashboard, opened at a part of the architecture', () => {
  const NOTHING_RECORDED: Readonly<Record<string, unknown>> = {
    [API.state]: {
      acting: {enabled: false, passphrase: false, trust: null},
      project: 'shop',
      now: '2026-01-10T12:00:00.000Z',
      head: 0,
      cursor: {status: 'idle', epoch: 0, hops: 0, runId: null, reason: null},
      runs: [],
      workflows: [],
      mapProposals: 0,
      requests: [],
      waiting: [],
      recent: [],
    },
    [API.records]: {
      decisions: [],
      prompts: [],
      tokens: [],
      events: [],
      calls: [],
    },
    [API.teach]: {runs: []},
    [API.agents]: {
      listening: null,
      agents: [],
      links: [],
      tasks: [],
      messages: [],
    },
  };

  /** Answers for what `answers` holds as it is then, and refuses all else. */
  function stubAnswers(answers: ReadonlyMap<string, unknown>): void {
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(
        new Response(JSON.stringify(answers.get(url) ?? {error: 'Not read.'}), {
          status: answers.has(url) ? 200 : 500,
        })
      )
    );
  }

  it('shows that part, and shows it as it is now once the stream tells of a change', async () => {
    // Arrange: a part is added to the package that is open.
    place.hash = '#/architecture/package%3Aapi';
    const open = part('package:api');
    const levelOf = (...names: readonly string[]) => ({
      ...VIEW,
      part: open,
      parts: names.map(name => part(`module:${name}`, {kind: 'module'})),
      connections: [],
    });
    const address = `${API.architecture}?part=package%3Aapi`;
    const answers = new Map<string, unknown>([
      ...Object.entries(NOTHING_RECORDED),
      [address, levelOf('orders')],
    ]);
    const streams = stubTestStreams();
    stubAnswers(answers);
    const shown = (): readonly string[] =>
      area
        .querySelectorAll('.react-flow__node')
        .map(node => node.getAttribute('aria-label') ?? '');
    await show(<App />);
    await doing(() => {
      streams[0]?.open();
    });
    const before = shown();
    answers.set(address, levelOf('orders', 'returns'));

    // Act
    await doing(() => {
      streams[0]?.change();
    });

    // Assert
    expect(before).toEqual(['orders']);
    expect(shown()).toEqual(['orders', 'returns']);
  });

  it('says that it keeps trying, and not that nothing answers, where the stream is refused', async () => {
    // Arrange
    place.hash = '#/architecture/package%3Aapi';
    const streams = stubTestStreams();
    stubAnswers(new Map(Object.entries(NOTHING_RECORDED)));
    await show(<App />);

    // Act
    await doing(() => {
      streams[0]?.refuse();
    });

    // Assert
    const told = one(
      node =>
        node.getAttribute('role') === 'status' &&
        node.textContent === 'Disconnected'
    );
    expect(told.getAttribute('title')).toContain('keeps trying');
    expect(told.getAttribute('title')).not.toContain('is not answering');
  });
});

describe('the letters that open a page after G', () => {
  it('lead each to a page of its own', async () => {
    // Arrange
    const pages = [
      ['h', '#/'],
      ['i', '#/work'],
      ['c', '#/architecture'],
      ['e', '#/apps'],
      ['f', '#/fleet'],
      ['s', '#/sandbox'],
      ['r', '#/runs'],
      ['t', '#/teach'],
      ['m', '#/agents'],
      ['w', '#/workflows'],
      ['d', '#/decisions'],
      ['p', '#/prompts'],
      ['a', '#/activity'],
      ['u', '#/usage'],
      ['y', '#/report'],
      ['o', '#/docs'],
    ] as const;
    for (const field of [
      'HTMLInputElement',
      'HTMLTextAreaElement',
      'HTMLSelectElement',
    ]) {
      vi.stubGlobal(field, vi.fn());
    }
    stubStream();
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response('{"error": "Not read."}', {status: 500}))
    );
    place.hash = '#/';
    await show(<App />);
    const pressKey = (key: string): void => {
      for (const listener of windowListeners.get('keydown') ?? []) {
        listener({key, target: page.body, preventDefault: () => undefined});
      }
    };

    // Act
    const opened: Array<readonly [string, string]> = [];
    for (const [letter] of pages) {
      place.hash = 'none';
      await doing(() => {
        pressKey('g');
        pressKey(letter);
      });
      opened.push([letter, place.hash]);
    }

    // Assert
    expect(opened).toEqual(pages);
  });
});

describe('the notice that the dashboard could not be read', () => {
  it('stands below what the page shows, and is announced', async () => {
    // Arrange
    place.hash = '#/';
    stubStream();
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify({error: 'The record is locked.'}), {
          status: 500,
        })
      )
    );

    // Act
    await show(<App />);

    // Assert
    const alert = one(node => node.getAttribute('role') === 'alert');
    const content = one(
      node =>
        node.nodeName === 'H1' && node.textContent.includes('Nothing to show.')
    );
    const order = area.all(node => node === alert || node === content);
    expect(alert.textContent).toContain('The record is locked.');
    expect(order.map(node => (node === alert ? 'notice' : 'page'))).toEqual([
      'page',
      'notice',
    ]);
  });
});

describe('a run in the list of those running now', () => {
  it('has a row that shrinks to the sidebar, however long its title', async () => {
    // Arrange: a grid gives a row at least the width of its longest line, unless the row says that it may be narrower.
    const RUN = 'r_abc123abc123';
    const goal = 'Orders are kept '.repeat(20).trim();
    const answers: Readonly<Record<string, unknown>> = {
      [API.state]: {
        acting: {enabled: false, passphrase: false, trust: null},
        project: 'shop',
        now: '2026-01-10T12:00:00.000Z',
        head: 0,
        cursor: {status: 'idle', epoch: 0, hops: 0, runId: null, reason: null},
        runs: [
          {
            id: RUN,
            loop: 'checked',
            goal,
            status: 'active',
            live: true,
            phase: 'check',
            phaseIndex: 0,
            attempt: 1,
            iteration: 1,
            harness: null,
            reason: null,
            startedAt: '2026-01-10T12:00:00.000Z',
            updatedAt: '2026-01-10T12:00:00.000Z',
            endedAt: null,
            phases: null,
            loopChanged: false,
            tokens: null,
            questions: 0,
            questionsWaiting: 0,
          },
        ],
        workflows: [],
        mapProposals: 0,
        requests: [],
        waiting: [],
        recent: [],
      },
      [API.records]: {
        decisions: [],
        prompts: [],
        tokens: [],
        events: [],
        calls: [],
      },
      [API.teach]: {runs: []},
      [API.agents]: {
        listening: null,
        agents: [],
        links: [],
        tasks: [],
        messages: [],
      },
    };
    place.hash = '#/report';
    stubStream();
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(
        new Response(JSON.stringify(answers[url] ?? {error: 'Not read.'}), {
          status: url in answers ? 200 : 500,
        })
      )
    );

    // Act
    await show(<App />);

    // Assert
    const row = one(
      node =>
        node.nodeName === 'LI' &&
        node.all(inside => inside.getAttribute('href') === `#/runs/${RUN}`)
          .length > 0
    );
    expect(row.textContent).toContain('Orders are kept');
    expect(row.matches('.min-w-0')).toBe(true);
  });
});
