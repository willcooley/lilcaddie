import {cx} from '@lilcaddie/ui';
import {
  BaseEdge,
  ControlButton,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useReactFlow,
  useReactFlowStoreApi,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type Viewport,
} from '@xyflow/react';
import {MaximizeIcon} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type RefObject,
  type TouchEvent,
} from 'react';

import type {ArchitectureView} from '../api.js';
import {
  PART_HEIGHT,
  PART_WIDTH,
  layOut,
  levelScale,
} from './architecture_layout.js';
import {UNSET_REM, readRem} from './run_graph_stage.js';
import {count} from './story.js';

export type MarkedPart = ArchitectureView['parts'][number];
type Connection = ArchitectureView['connections'][number];

const KIND_WORDS: Readonly<Record<MarkedPart['kind'], string>> = {
  app: 'Application',
  package: 'Package',
  module: 'Module',
  file: 'File',
  feature: 'Feature',
};
/** What a package is called where the application has none, and its top folders stand in for them. */
const FOLDER_WORD = 'Folder';
const ROOT_FOLDER = '.';

/** The space, in pixels, around a level when it opens and when it is fitted. */
const LEVEL_MARGIN = 24;
const FULL_SIZE = 1;
const MIN_ZOOM = 0.02;
const MAX_ZOOM = 1.5;
/** The size of the page's text, in pixels, with which a card can be read at its full size: its name, 0.875 of that, is then just over 12. */
const READABLE_REM = 13.8;
/** How far from a point of a line its corner is rounded. Less than the room between a line and a card it passes. */
const CORNER_RADIUS = 8;

// With reduced motion every change of style is a short transition, so at `resize` the text still has its old size.
const REM_EVENTS = ['resize', 'transitionend', 'transitioncancel'] as const;

function onRemEvent(changed: () => void): () => void {
  for (const type of REM_EVENTS) window.addEventListener(type, changed);
  return () => {
    for (const type of REM_EVENTS) window.removeEventListener(type, changed);
  };
}

/** The size of the page's text in pixels, a share of the browser's own that changes with the width of the window. */
function useRem(): number {
  return useSyncExternalStore(onRemEvent, readRem, () => UNSET_REM);
}

interface CardSize {
  readonly width: number;
  readonly height: number;
}

/** The size of every card, which grows with the text so that it holds its words. */
function cardSize(rem: number): CardSize {
  const scale = levelScale(rem);
  return {width: PART_WIDTH * scale, height: PART_HEIGHT * scale};
}

/** The smallest zoom at which the words on a card can be read, or the one at which the card fits its frame where that is smaller. */
function readableZoom(card: CardSize, frameWidth: number): number {
  const widest = Math.min(
    cardSize(READABLE_REM).width,
    frameWidth - 2 * LEVEL_MARGIN
  );
  return Math.min(Math.max(widest / card.width, MIN_ZOOM), FULL_SIZE);
}

export function splitPart(id: string): {
  readonly kind: string;
  readonly name: string;
} {
  const colon = id.indexOf(':');
  return {kind: id.slice(0, Math.max(colon, 0)), name: id.slice(colon + 1)};
}

function folderOf(file: string): string {
  const slash = file.lastIndexOf('/');
  return slash === -1 ? ROOT_FOLDER : file.slice(0, slash);
}

/** A part of the open level, as far as finding a card in it goes. */
export interface LevelPart {
  readonly id: string;
  readonly drawn: boolean;
}

function closestPackage(
  folder: string,
  parts: readonly LevelPart[]
): LevelPart | undefined {
  const depthOf = ({id}: LevelPart): number => {
    const {name} = splitPart(id);
    return name === ROOT_FOLDER ? 0 : name.length;
  };
  return parts
    .filter(({id}) => {
      const {kind, name} = splitPart(id);
      return (
        kind === 'package' &&
        (name === ROOT_FOLDER || `${folder}/`.startsWith(`${name}/`))
      );
    })
    .sort((a, b) => depthOf(b) - depthOf(a))[0];
}

/**
 * The drawn part of a level that is `part` or holds it, or null. Where the
 * closest one is left out, no wider one is named in its place.
 */
export function cardHolding(
  part: string,
  parts: readonly LevelPart[]
): string | null {
  const {kind, name} = splitPart(part);
  const isFile = kind === 'file';
  const folder = isFile ? folderOf(name) : name;
  const holder =
    parts.find(({id}) => id === part) ??
    (isFile ? parts.find(({id}) => id === `module:${folder}`) : undefined) ??
    (isFile || kind === 'module' ? closestPackage(folder, parts) : undefined);
  return holder?.drawn === true ? holder.id : null;
}

export function connectionWords({
  from,
  to,
  files,
}: {
  readonly from: string;
  readonly to: string;
  readonly files: number;
}): string {
  return `${count(files, 'file')} of ${from} ${files === 1 ? 'imports' : 'import'} from ${to}`;
}

/** What a part is and how much it holds; a file holds only itself. */
export function sizeWords(part: MarkedPart, packaged: boolean): string {
  const kind =
    part.kind === 'package' && !packaged ? FOLDER_WORD : KIND_WORDS[part.kind];
  return part.kind === 'file' ? kind : `${kind} · ${count(part.files, 'file')}`;
}

/** The broken rules of a part: those a tool found, then those only agents read as broken. */
export function brokenWords({
  broken,
  brokenByReading,
}: MarkedPart): readonly string[] {
  const byTool = broken - brokenByReading;
  return [
    ...(byTool > 0 ? [count(byTool, 'broken rule')] : []),
    ...(brokenByReading > 0
      ? [
          count(
            brokenByReading,
            'broken by an agent’s reading',
            'broken by agents’ readings'
          ),
        ]
      : []),
  ];
}

function cardClasses(part: MarkedPart, highlighted: boolean): string {
  return cx(
    'flex size-full flex-col justify-center overflow-hidden rounded-xl border border-border bg-card px-3 text-left text-foreground shadow-xs',
    part.broken > 0 && 'border-destructive',
    highlighted && 'border-primary bg-primary/8 ring-2 ring-primary'
  );
}

function CardWords({
  part,
  packaged,
  mark,
}: {
  readonly part: MarkedPart;
  readonly packaged: boolean;
  /** Says what sets this card apart from the others. */
  readonly mark: string | null;
}): ReactElement {
  const lastAt = part.name.lastIndexOf('/') + 1;
  return (
    <>
      <span className="flex w-full text-sm leading-tight font-semibold">
        <span className="min-w-0 truncate font-normal text-muted-foreground">
          {part.name.slice(0, lastAt)}
        </span>
        <span className="max-w-full shrink-0 truncate">
          {part.name.slice(lastAt)}
        </span>
      </span>
      <span className="flex w-full gap-2 text-xs leading-tight">
        <span className="min-w-0 truncate text-muted-foreground">
          {sizeWords(part, packaged)}
        </span>
        {mark !== null && (
          <span className="shrink-0 font-semibold text-accent-strong">
            {mark}
          </span>
        )}
      </span>
      {brokenWords(part).map(words => (
        <span
          key={words}
          className="block w-full truncate text-xs leading-tight font-semibold text-danger-strong"
        >
          {words}
        </span>
      ))}
    </>
  );
}

const STEP_MARK = 'This step';
const OPEN_MARK = 'Open now';

/** One part, as the button on the diagram that opens it. */
export function PartButton({
  part,
  highlighted,
  packaged = true,
  onOpen,
}: {
  readonly part: MarkedPart;
  readonly highlighted: boolean;
  readonly packaged?: boolean;
  readonly onOpen: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      title={part.name}
      aria-current={highlighted ? 'step' : undefined}
      onClick={onOpen}
      className={cx(
        cardClasses(part, highlighted),
        'cursor-pointer transition-colors duration-100 hover:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'
      )}
    >
      <CardWords
        part={part}
        packaged={packaged}
        mark={highlighted ? STEP_MARK : null}
      />
    </button>
  );
}

/** The part that is open, where it stands on its own diagram. */
function OpenPart({
  part,
  highlighted,
  packaged,
}: {
  readonly part: MarkedPart;
  readonly highlighted: boolean;
  readonly packaged: boolean;
}): ReactElement {
  return (
    <div
      title={part.name}
      aria-current={highlighted ? 'step' : 'page'}
      className={cx(cardClasses(part, highlighted), 'border-primary')}
    >
      <CardWords
        part={part}
        packaged={packaged}
        mark={highlighted ? STEP_MARK : OPEN_MARK}
      />
    </div>
  );
}

type PartData = Record<string, unknown> & {
  readonly part: MarkedPart;
  readonly outside: boolean;
  readonly isOpen: boolean;
  readonly highlighted: boolean;
  readonly packaged: boolean;
  readonly card: CardSize;
  readonly onOpen: (part: string) => void;
  /** Scrolls the page to the middle of the diagram, where a card with the focus is brought. */
  readonly showMiddle: () => void;
};
type PartNode = Node<PartData, 'part'>;

/** Brings a part to the middle of the diagram, large enough to read. */
function useCentre(
  card: CardSize
): (corner: {readonly x: number; readonly y: number}) => void {
  const {setCenter, getZoom} = useReactFlow();
  const {viewportStore} = useReactFlowStoreApi();
  return useCallback(
    corner => {
      void setCenter(corner.x + card.width / 2, corner.y + card.height / 2, {
        zoom: Math.max(
          getZoom(),
          readableZoom(card, viewportStore.getState().width)
        ),
      });
    },
    [getZoom, setCenter, viewportStore, card]
  );
}

function PartCard({
  data,
  positionAbsoluteX,
  positionAbsoluteY,
}: NodeProps<PartNode>): ReactElement {
  const {part, outside, isOpen, highlighted, packaged, card} = data;
  const {onOpen, showMiddle} = data;
  const centre = useCentre(card);
  return (
    <div
      className={cx(
        'relative size-full',
        outside && '[&>button]:border-dashed [&>button]:shadow-none',
        outside &&
          part.broken === 0 &&
          !highlighted &&
          '[&>button:not(:hover)]:border-unlit'
      )}
      onFocus={event => {
        // A press of the mouse focuses too, and must not move what is under it.
        if (event.target.matches(':focus-visible')) {
          centre({x: positionAbsoluteX, y: positionAbsoluteY});
          showMiddle();
        }
      }}
    >
      <Handle type="target" position={Position.Top} />
      <Handle type="source" position={Position.Bottom} />
      {outside && (
        <span className="pointer-events-none absolute -top-2.5 right-3 z-1 rounded-full border border-border bg-background px-1.5 text-xs text-muted-foreground">
          Outside
        </span>
      )}
      {isOpen ? (
        <OpenPart part={part} highlighted={highlighted} packaged={packaged} />
      ) : (
        <PartButton
          part={part}
          highlighted={highlighted}
          packaged={packaged}
          onOpen={() => {
            onOpen(part.id);
          }}
        />
      )}
    </div>
  );
}

const NODE_TYPES = {part: PartCard};

/** What every card on a level has in common: the size its place is worked out for. */
function cardBox(
  card: CardSize
): Pick<PartNode, 'width' | 'height' | 'measured' | 'style'> {
  return {
    ...card,
    measured: card,
    // The library lets nothing through to a card it does not drag or select itself.
    style: {pointerEvents: 'all'},
  };
}

function connectionId({from, to}: Pick<Connection, 'from' | 'to'>): string {
  return JSON.stringify([from, to]);
}

type LevelLayout = ReturnType<typeof layOut>;
interface PlacedLevel extends LevelLayout {
  readonly card: CardSize;
}
type Places = LevelLayout['places'];
type Lines = LevelLayout['lines'];
type Point = Lines[number]['points'][number];

type LineData = Record<string, unknown> & {readonly points: readonly Point[]};
type LineEdge = Edge<LineData, 'line'>;

/** The point `distance` from `from` on the way to `to`, or half way where that is nearer. */
function towards(from: Point, to: Point, distance: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const share = length === 0 ? 0 : Math.min(distance / length, 1 / 2);
  return {
    x: from.x + (to.x - from.x) * share,
    y: from.y + (to.y - from.y) * share,
  };
}

/** The path of a straight line from each point to the next, with rounded corners. */
function pathThrough(points: readonly Point[]): string {
  return points
    .map((point, index) => {
      const before = points[index - 1];
      const after = points[index + 1];
      if (before === undefined) return `M ${point.x} ${point.y}`;
      if (after === undefined) return `L ${point.x} ${point.y}`;
      const start = towards(point, before, CORNER_RADIUS);
      const end = towards(point, after, CORNER_RADIUS);
      return `L ${start.x} ${start.y} Q ${point.x} ${point.y} ${end.x} ${end.y}`;
    })
    .join(' ');
}

function ConnectionLine({
  data,
  markerEnd,
}: EdgeProps<LineEdge>): ReactElement | null {
  return data === undefined ? null : (
    <BaseEdge
      path={pathThrough(data.points)}
      {...(markerEnd === undefined ? {} : {markerEnd})}
    />
  );
}

const EDGE_TYPES = {line: ConnectionLine};

interface Frame {
  readonly clientWidth: number;
  readonly clientHeight: number;
}

/** The left and right end of the cards at the top of a level. */
function firstRow({places, card}: PlacedLevel): readonly [number, number] {
  const corners = [...places.values()];
  const top = Math.min(...corners.map(({y}) => y));
  const lefts = corners.filter(({y}) => y === top).map(({x}) => x);
  return [Math.min(...lefts), Math.max(...lefts) + card.width];
}

/**
 * The whole level where that needs no zoom below `smallest`, else its top at
 * that zoom: the middle of the level where its width fits, else of its first
 * row, which begins at the left margin where it does not fit either.
 */
function levelViewport(
  level: PlacedLevel,
  frame: Frame,
  smallest: number
): Viewport {
  const {places, lines, card} = level;
  const [left, top, right, bottom] = [
    ...[...places.values()].flatMap(({x, y}) => [
      {x, y},
      {x: x + card.width, y: y + card.height},
    ]),
    // A line can pass beyond the cards at the ends of a row.
    ...lines.flatMap(({points}) => points),
  ].reduce<readonly [number, number, number, number]>(
    (box, {x, y}) => [
      Math.min(box[0], x),
      Math.min(box[1], y),
      Math.max(box[2], x),
      Math.max(box[3], y),
    ],
    [Infinity, Infinity, -Infinity, -Infinity]
  );
  const acrossWhole = (frame.clientWidth - 2 * LEVEL_MARGIN) / (right - left);
  const whole = Math.min(
    acrossWhole,
    (frame.clientHeight - 2 * LEVEL_MARGIN) / (bottom - top),
    FULL_SIZE
  );
  const zoom = Math.max(whole, smallest);
  const [from, to] = acrossWhole >= zoom ? [left, right] : firstRow(level);
  const beside = (frame.clientWidth - (to - from) * zoom) / 2;
  const above = (frame.clientHeight - (bottom - top) * zoom) / 2;
  return {
    zoom,
    x: Math.max(beside, LEVEL_MARGIN) - from * zoom,
    y: Math.max(above, LEVEL_MARGIN) - top * zoom,
  };
}

/** The whole level where its names can be read at that size, else its top at the smallest size at which they can. */
export function openingViewport(
  places: Places,
  frame: Frame,
  lines: Lines = [],
  card: CardSize = cardSize(UNSET_REM)
): Viewport {
  return levelViewport(
    {places, lines, card},
    frame,
    readableZoom(card, frame.clientWidth)
  );
}

/** Shows the whole level, however small. The library's own button leaves out lines that pass beyond the cards. */
function FitButton({
  frame,
  level,
}: {
  readonly frame: RefObject<HTMLDivElement | null>;
  readonly level: PlacedLevel;
}): ReactElement {
  const {setViewport} = useReactFlow();
  const label = 'Show the whole level';
  return (
    <ControlButton
      title={label}
      aria-label={label}
      onClick={() => {
        if (frame.current === null) return;
        void setViewport(levelViewport(level, frame.current, MIN_ZOOM));
      }}
    >
      <MaximizeIcon aria-hidden className="fill-none!" />
    </ControlButton>
  );
}

function isSameViewport(one: Viewport, other: Viewport): boolean {
  return one.x === other.x && one.y === other.y && one.zoom === other.zoom;
}

function KeepInView({
  frame,
  level,
  step,
  highlighted,
}: {
  readonly frame: RefObject<HTMLDivElement | null>;
  readonly level: PlacedLevel;
  readonly step: number | null;
  readonly highlighted: string | null;
}): null {
  const {places, lines, card} = level;
  const {getViewport, setViewport} = useReactFlow();
  const centre = useCentre(card);
  /** Where the level was opened. The diagram stands elsewhere once a person has moved it. */
  const opened = useRef<Viewport | null>(null);
  // A new answer for the same part changes the places, and must not move what someone is looking at.
  const openLevel = useEffectEvent((box: HTMLDivElement) => {
    void setViewport(openingViewport(places, box, lines, card));
    opened.current = getViewport();
  });
  const stepCorner = highlighted === null ? undefined : places.get(highlighted);
  const showStep = useEffectEvent(() => {
    if (stepCorner === undefined) return;
    frame.current?.scrollIntoView({block: 'nearest'});
    centre(stepCorner);
  });
  const onResized = useEffectEvent((box: HTMLDivElement) => {
    if (stepCorner !== undefined) {
      centre(stepCorner);
    } else if (
      opened.current === null ||
      isSameViewport(getViewport(), opened.current)
    ) {
      openLevel(box);
    }
  });
  useEffect(() => {
    const box = frame.current;
    if (box === null) return undefined;
    const observer = new ResizeObserver(() => {
      onResized(box);
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
    };
  }, [frame]);
  // The size of the text can change after that of the frame, or without it.
  const onTextResized = useEffectEvent(() => {
    if (frame.current !== null && opened.current !== null) {
      onResized(frame.current);
    }
  });
  useEffect(() => {
    onTextResized();
  }, [card.width]);
  useEffect(() => {
    if (step !== null) showStep();
  }, [step]);
  return null;
}

interface Swipe {
  readonly x: number;
  readonly y: number;
  /** Whether it scrolls the page; null until the finger has moved. */
  scrolls: boolean | null;
}

/**
 * Lets a swipe of one finger that starts up or down scroll the page. The
 * diagram's library cancels every touch it hears of, so it must not hear of these.
 */
function useVerticalSwipes(): {
  readonly onTouchStartCapture: (event: TouchEvent) => void;
  readonly onTouchMoveCapture: (event: TouchEvent) => void;
} {
  const swipe = useRef<Swipe | null>(null);
  return {
    onTouchStartCapture: ({touches}) => {
      const first = touches[0];
      swipe.current =
        first === undefined || touches.length > 1
          ? null
          : {x: first.clientX, y: first.clientY, scrolls: null};
    },
    onTouchMoveCapture: event => {
      const first = event.touches[0];
      const from = swipe.current;
      if (from === null || first === undefined) return;
      const across = Math.abs(first.clientX - from.x);
      const down = Math.abs(first.clientY - from.y);
      if (across + down > 0) from.scrolls ??= down > across;
      if (from.scrolls !== false) event.stopPropagation();
    },
  };
}

/** The drawn parts of one level with the connections between them, and what a chosen connection is made of. */
export function ArchitectureDiagram({
  view,
  step,
  highlighted,
  nameOf,
  onOpen,
}: {
  readonly view: ArchitectureView;
  /** The position of the chosen step of the walkthrough. */
  readonly step: number | null;
  /** The id of the drawn part to highlight. */
  readonly highlighted: string | null;
  readonly nameOf: (part: string) => string;
  readonly onOpen: (part: string) => void;
}): ReactElement {
  const {parts, outside, connections, packaged} = view;
  const openId = view.part.id;
  const frame = useRef<HTMLDivElement>(null);
  const middle = useRef<HTMLDivElement>(null);
  const showMiddle = useCallback(() => {
    middle.current?.scrollIntoView({block: 'nearest'});
  }, []);
  const swipes = useVerticalSwipes();
  const [chosen, setChosen] = useState<string | null>(null);

  const rem = useRem();
  const level = useMemo((): PlacedLevel => {
    const drawn = new Set(
      [...parts, ...outside].filter(part => part.drawn).map(part => part.id)
    );
    return {
      ...layOut({parts: [...drawn], connections}, rem),
      card: cardSize(rem),
    };
  }, [parts, outside, connections, rem]);
  const {places, lines, card} = level;

  const nodes = useMemo(() => {
    const cardOf = (part: MarkedPart, isOutside: boolean): PartNode[] => {
      const position = places.get(part.id);
      if (position === undefined) return [];
      return [
        {
          ...cardBox(card),
          id: part.id,
          type: 'part',
          position,
          data: {
            part,
            outside: isOutside,
            isOpen: part.id === openId,
            packaged,
            card,
            highlighted: part.id === highlighted,
            onOpen,
            showMiddle,
          },
          ariaRole: 'group',
          ariaLabel: isOutside ? `Outside: ${part.name}` : part.name,
        },
      ];
    };
    // In the order they are seen, which is the order the keyboard goes through them.
    return [
      ...parts.flatMap(part => cardOf(part, false)),
      ...outside.flatMap(part => cardOf(part, true)),
    ].sort((a, b) =>
      a.position.y === b.position.y
        ? a.position.x - b.position.x
        : a.position.y - b.position.y
    );
  }, [
    parts,
    outside,
    places,
    card,
    openId,
    packaged,
    highlighted,
    onOpen,
    showMiddle,
  ]);

  const connectionsById = useMemo(
    () =>
      new Map(
        connections.map(connection => [connectionId(connection), connection])
      ),
    [connections]
  );
  const chosenConnection =
    chosen === null ? undefined : connectionsById.get(chosen);
  const chosenId =
    chosenConnection === undefined ? null : connectionId(chosenConnection);
  const edges = useMemo(
    () =>
      lines.flatMap(({from, to, points}): LineEdge[] => {
        const id = connectionId({from, to});
        const connection = connectionsById.get(id);
        if (connection === undefined) return [];
        const quiet = chosenId !== null && chosenId !== id;
        return [
          {
            id,
            type: 'line',
            source: from,
            target: to,
            data: {points},
            markerEnd: {type: MarkerType.ArrowClosed, color: 'var(--accent)'},
            className: cx('dw-talk cursor-pointer', quiet && 'dw-talk-quiet'),
            zIndex: chosenId === id ? 1 : 0,
            ariaLabel: connectionWords({
              from: nameOf(from),
              to: nameOf(to),
              files: connection.files,
            }),
          },
        ];
      }),
    [lines, connectionsById, chosenId, nameOf]
  );

  return (
    <>
      <div
        ref={frame}
        {...swipes}
        className="dw-agents relative [&_.react-flow\_\_pane]:touch-pan-y h-[clamp(320px,56vh,620px)] border-b border-border bg-background"
      >
        <div
          ref={middle}
          className="pointer-events-none absolute top-1/2 -translate-y-1/2"
          style={{height: card.height * MAX_ZOOM}}
        />
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          // Its instructions are for moving and deleting, which nothing here allows.
          disableKeyboardA11y
          // The wheel scrolls the page past the diagram.
          zoomOnScroll={false}
          preventScrolling={false}
          onEdgeClick={(_event, edge) => {
            setChosen(edge.id);
          }}
          onPaneClick={() => {
            setChosen(null);
          }}
          aria-label={`${nameOf(openId)}: its parts, and what imports from what`}
        >
          <KeepInView
            frame={frame}
            level={level}
            step={step}
            highlighted={highlighted}
          />
          <div role="group" aria-label="Zoom">
            <Controls
              showInteractive={false}
              showFitView={false}
              position="bottom-right"
              // The library puts its label on a box without a role, where it is not read.
              aria-label=""
            >
              <FitButton frame={frame} level={level} />
            </Controls>
          </div>
        </ReactFlow>
      </div>
      <p
        aria-live="polite"
        className="px-4 pt-3 text-sm break-words text-secondary-foreground sm:px-5"
      >
        {chosenConnection === undefined
          ? 'Choose a card to open it, or a line to see how many files make it. Drag to move the diagram, on a touch screen sideways or with two fingers; the buttons in its corner zoom.'
          : `${connectionWords({
              from: nameOf(chosenConnection.from),
              to: nameOf(chosenConnection.to),
              files: chosenConnection.files,
            })}.`}
      </p>
    </>
  );
}
