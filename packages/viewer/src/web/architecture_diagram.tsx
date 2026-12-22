import {
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react';

import type {ArchitectureView} from '../api.js';
import {PART_HEIGHT, PART_WIDTH, layOut} from './architecture_layout.js';
import {cx} from './ui/index.js';

export type MarkedPart = ArchitectureView['parts'][number];
type Connection = ArchitectureView['connections'][number];

export const KIND_WORDS: Readonly<Record<MarkedPart['kind'], string>> = {
  app: 'Application',
  package: 'Package',
  module: 'Module',
  file: 'File',
  feature: 'Feature',
};

const FIT = {padding: '6%', maxZoom: 1} as const;
const MIN_ZOOM = 0.02;
const MAX_ZOOM = 1.5;
/** The zoom at which the words on a card can be read. */
const READABLE_ZOOM = 0.9;

export function plural(number: number, one: string, many = `${one}s`): string {
  return `${number.toLocaleString()} ${number === 1 ? one : many}`;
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
  return `${plural(files, 'file')} of ${from} ${files === 1 ? 'imports' : 'import'} from ${to}`;
}

/** What a part is and how much it holds; a file holds only itself. */
export function sizeWords(part: MarkedPart): string {
  const kind = KIND_WORDS[part.kind];
  return part.kind === 'file'
    ? kind
    : `${kind} · ${plural(part.files, 'file')}`;
}

export function brokenWords(part: MarkedPart): string {
  return plural(part.broken, 'broken rule');
}

/** One part, as the button on the diagram that opens it. */
export function PartButton({
  part,
  highlighted,
  onOpen,
}: {
  readonly part: MarkedPart;
  readonly highlighted: boolean;
  readonly onOpen: () => void;
}): ReactElement {
  const lastAt = part.name.lastIndexOf('/') + 1;
  return (
    <button
      type="button"
      title={part.name}
      aria-current={highlighted ? 'step' : undefined}
      onClick={onOpen}
      className={cx(
        'flex size-full cursor-pointer flex-col justify-center overflow-hidden rounded-xl border border-border bg-card px-3 text-left text-foreground shadow-xs transition-colors duration-100 hover:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring',
        part.broken > 0 && 'border-destructive',
        highlighted && 'border-primary bg-primary/8 ring-2 ring-primary'
      )}
    >
      <span className="flex w-full text-sm font-semibold">
        <span className="min-w-0 truncate font-normal text-muted-foreground">
          {part.name.slice(0, lastAt)}
        </span>
        <span className="max-w-full shrink-0 truncate">
          {part.name.slice(lastAt)}
        </span>
      </span>
      <span className="block w-full truncate text-xs text-muted-foreground">
        {sizeWords(part)}
      </span>
      {(part.broken > 0 || highlighted) && (
        <span className="flex w-full gap-2 text-xs font-semibold">
          {part.broken > 0 && (
            <span className="text-danger-strong">{brokenWords(part)}</span>
          )}
          {highlighted && <span className="text-accent-strong">This step</span>}
        </span>
      )}
    </button>
  );
}

type PartData = Record<string, unknown> & {
  readonly part: MarkedPart;
  readonly outside: boolean;
  readonly highlighted: boolean;
  readonly onOpen: (part: string) => void;
};
type PartNode = Node<PartData, 'part'>;

/** Brings a part to the middle of the diagram, large enough to read. */
function useCentre(): (corner: {
  readonly x: number;
  readonly y: number;
}) => void {
  const {setCenter, getZoom} = useReactFlow();
  return useCallback(
    corner => {
      void setCenter(corner.x + PART_WIDTH / 2, corner.y + PART_HEIGHT / 2, {
        zoom: Math.max(getZoom(), READABLE_ZOOM),
      });
    },
    [getZoom, setCenter]
  );
}

function PartCard({
  data,
  positionAbsoluteX,
  positionAbsoluteY,
}: NodeProps<PartNode>): ReactElement {
  const {part, outside, highlighted, onOpen} = data;
  const centre = useCentre();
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
      <PartButton
        part={part}
        highlighted={highlighted}
        onOpen={() => {
          onOpen(part.id);
        }}
      />
    </div>
  );
}

const NODE_TYPES = {part: PartCard};

/** Every card has one size, the one its place is worked out for. */
const CARD_BOX = {
  width: PART_WIDTH,
  height: PART_HEIGHT,
  measured: {width: PART_WIDTH, height: PART_HEIGHT},
  // The library lets nothing through to a card it does not drag or select itself.
  style: {pointerEvents: 'all' as const},
};

function connectionId({from, to}: Connection): string {
  return JSON.stringify([from, to]);
}

function KeepInView({
  frame,
  highlighted,
}: {
  readonly frame: RefObject<HTMLDivElement | null>;
  readonly highlighted: {readonly x: number; readonly y: number} | undefined;
}): null {
  const {fitView} = useReactFlow();
  const centre = useCentre();
  useEffect(() => {
    if (frame.current === null) return undefined;
    const observer = new ResizeObserver(() => {
      void fitView(FIT);
    });
    observer.observe(frame.current);
    return () => {
      observer.disconnect();
    };
  }, [fitView, frame]);
  useEffect(() => {
    if (highlighted === undefined) return;
    frame.current?.scrollIntoView({block: 'nearest'});
    centre(highlighted);
  }, [centre, frame, highlighted]);
  return null;
}

/** The drawn parts of one level with the connections between them, and what a chosen connection is made of. */
export function ArchitectureDiagram({
  view,
  highlighted,
  nameOf,
  onOpen,
}: {
  readonly view: ArchitectureView;
  /** The id of the part to highlight. */
  readonly highlighted: string | null;
  readonly nameOf: (part: string) => string;
  readonly onOpen: (part: string) => void;
}): ReactElement {
  const {parts, outside, connections} = view;
  const frame = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);

  const {places, lines} = useMemo(() => {
    const drawn = new Set(
      [...parts, ...outside].filter(part => part.drawn).map(part => part.id)
    );
    const between = connections.filter(
      ({from, to}) => drawn.has(from) && drawn.has(to)
    );
    return {
      places: layOut({parts: [...drawn], connections: between}),
      lines: between,
    };
  }, [parts, outside, connections]);

  const nodes = useMemo(() => {
    const cardOf = (part: MarkedPart, isOutside: boolean): PartNode[] => {
      const position = places.get(part.id);
      if (position === undefined) return [];
      return [
        {
          ...CARD_BOX,
          id: part.id,
          type: 'part',
          position,
          data: {
            part,
            outside: isOutside,
            highlighted: part.id === highlighted,
            onOpen,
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
  }, [parts, outside, places, highlighted, onOpen]);

  const chosenLine = lines.find(line => connectionId(line) === chosen);
  const edges = useMemo(
    () =>
      lines.map((line): Edge => {
        const id = connectionId(line);
        const quiet = chosenLine !== undefined && chosenLine !== line;
        return {
          id,
          source: line.from,
          target: line.to,
          markerEnd: {type: MarkerType.ArrowClosed, color: 'var(--accent)'},
          className: cx('dw-talk cursor-pointer', quiet && 'dw-talk-quiet'),
          zIndex: chosenLine === line ? 1 : 0,
          ariaLabel: connectionWords({
            from: nameOf(line.from),
            to: nameOf(line.to),
            files: line.files,
          }),
        };
      }),
    [lines, chosenLine, nameOf]
  );

  return (
    <>
      <div
        ref={frame}
        className="dw-agents h-[clamp(320px,56vh,620px)] border-b border-border bg-background"
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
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
          aria-label={`${nameOf(view.part.id)}: its parts, and what imports from what`}
        >
          <KeepInView
            frame={frame}
            highlighted={
              highlighted === null ? undefined : places.get(highlighted)
            }
          />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </div>
      <p
        aria-live="polite"
        className="px-4 pt-3 text-sm break-words text-secondary-foreground sm:px-5"
      >
        {chosenLine === undefined
          ? 'Choose a card to open it, or a line to see how many files make it. Drag to move the diagram; the buttons in its corner zoom.'
          : `${connectionWords({
              from: nameOf(chosenLine.from),
              to: nameOf(chosenLine.to),
              files: chosenLine.files,
            })}.`}
      </p>
    </>
  );
}
