/**
 * A workflow drawn as its phases in order, left to right. Each phase is a
 * card: how it stands, how many of its gates have passed, and how long the
 * run spent there. With no run, it is the workflow as defined.
 *
 * React Flow lays it out and handles panning and zooming. The diagram is a
 * picture of state, not an editor: nothing in it can be dragged or connected.
 *
 * The cards are drawn in Tailwind utilities and looprig's theme, to sit
 * beside the Untitled UI components the pages are built from.
 */
import {MARKS} from '@looprig/shared/theme';
import {
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  useEffect,
  useMemo,
  useRef,
  type ReactElement,
  type RefObject,
} from 'react';

import type {GateState, PhaseState, PhaseView} from '../api.js';
import {PHASE_ICON, PHASE_WORDS, between, duration} from './format.js';
import {StateIcon} from './icons.js';
import {cx} from './ui/index.js';

/** Distance between phases, and the height the connecting line sits at. */
const SPACING = 286;
const LINE_HEIGHT = 26;
/** Gates listed on a card before the rest are counted instead. */
const GATES_SHOWN = 3;
/** Room left around the diagram when it is fitted to its frame. */
const FIT = {padding: '28px', maxZoom: 1} as const;
/** Below this width the whole diagram would be too small to read. */
const NARROW_PX = 820;
/** The zoom a narrow screen is held to, so a phase stays legible. */
const NARROW_ZOOM = 0.85;

/**
 * React Flow's own colours, given looprig's: the surface is the page's, and
 * the zoom buttons are drawn like the rest of the viewer's buttons.
 */
const FLOW = [
  '[--xy-background-color:transparent]',
  '[--xy-attribution-background-color:transparent]',
  '[--xy-controls-button-background-color:var(--panel)]',
  '[--xy-controls-button-background-color-hover:var(--color-bg-primary_hover)]',
  '[--xy-controls-button-color:var(--ink)]',
  '[--xy-controls-button-border-color:var(--rule)]',
  '[--xy-controls-box-shadow:none]',
].join(' ');

/** The mark a gate carries: the same ones the command line prints. */
export const GATE_MARK: Readonly<Record<GateState, string>> = {
  pass: MARKS.pass,
  fail: MARKS.fail,
  unknown: '○',
};

const GATE_WORDS: Readonly<Record<GateState, string>> = {
  pass: 'Passed',
  fail: 'Failed',
  unknown: 'Not evaluated yet',
};

type PhaseData = Record<string, unknown> & {
  readonly phase: PhaseView;
  readonly position: number;
  readonly selected: boolean;
  /** The latest instant known for the run, to time a phase still open. */
  readonly until: string | null;
};
type PhaseNode = Node<PhaseData, 'phase'>;

/** How long the run has spent in a phase, or null if it has not been there. */
export function timeIn(phase: PhaseView, until: string | null): string | null {
  if (phase.enteredAt === null) return null;
  const end = phase.leftAt ?? until;
  return end === null ? null : duration(between(phase.enteredAt, end));
}

/** The colour of a phase's icon, by how the phase stands. */
const ICON_TONE: Readonly<Record<PhaseState, string>> = {
  done: 'text-success-primary',
  current: 'text-success-primary',
  waiting: 'text-warning-primary',
  stopped: 'text-error-primary',
  ahead: 'text-quaternary',
};

/** The rail down a phase's left edge, which says how it stands. */
const RAIL: Readonly<Record<PhaseState, string>> = {
  done: 'bg-proceed',
  current: 'bg-proceed',
  waiting: 'bg-caution',
  stopped: 'bg-danger',
  ahead: 'bg-unlit',
};

/** Where the run is now, the card is lit in its tone. */
const LIT: Readonly<Record<PhaseState, string>> = {
  done: 'ring-secondary hover:ring-primary',
  current:
    'bg-linear-to-b from-proceed/10 to-transparent to-60% ring-proceed/50',
  waiting:
    'bg-linear-to-b from-caution/10 to-transparent to-60% ring-caution/50',
  stopped: 'bg-linear-to-b from-danger/10 to-transparent to-60% ring-danger/50',
  ahead: 'ring-secondary hover:ring-primary',
};

/** The words for a phase's state, coloured where the run is there now. */
const STATE_WORDS: Readonly<Record<PhaseState, string>> = {
  done: '',
  current: 'font-semibold text-success-primary',
  waiting: 'font-semibold text-warning-primary',
  stopped: 'font-semibold text-error-primary',
  ahead: '',
};

/** The colour of a gate's mark, and of its segment of the meter. */
const GATE_TEXT: Readonly<Record<GateState, string>> = {
  pass: 'text-success-primary',
  fail: 'text-error-primary',
  unknown: 'text-quaternary',
};
const GATE_FILL: Readonly<Record<GateState, string>> = {
  pass: 'bg-proceed',
  fail: 'bg-danger',
  unknown: 'bg-rule',
};

/** The handles only anchor the lines; nothing is ever connected by hand. */
const HANDLE =
  'pointer-events-none size-px min-h-0 min-w-0 border-0 bg-transparent';

function PhaseCard({data}: NodeProps<PhaseNode>): ReactElement {
  const {phase, position, selected, until} = data;
  const passed = phase.gates.filter(gate => gate.state === 'pass').length;
  const spent = timeIn(phase, until);
  return (
    <div
      className={cx(
        'relative w-58 cursor-pointer rounded-xl bg-primary py-3 pr-3.5 pl-4 text-primary shadow-xs ring-1 transition duration-100',
        LIT[phase.state],
        selected && 'ring-2 ring-brand hover:ring-brand'
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          'absolute inset-y-2.5 left-1.5 w-[3px] rounded-full',
          RAIL[phase.state]
        )}
      />
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        className={HANDLE}
        style={{top: LINE_HEIGHT}}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="out"
        className={HANDLE}
        style={{top: LINE_HEIGHT}}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="back-out"
        className={HANDLE}
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="back-in"
        className={HANDLE}
      />
      <header className="flex h-7 items-center gap-2">
        <span className={ICON_TONE[phase.state]}>
          <StateIcon name={PHASE_ICON[phase.state]} />
        </span>
        <h3
          className={cx(
            'min-w-0 flex-1 truncate text-sm font-semibold',
            phase.state === 'ahead' && 'text-tertiary'
          )}
        >
          {phase.title}
        </h3>
        <span className="grid h-5 min-w-5 place-items-center rounded-md bg-tertiary px-1.5 text-xs font-semibold text-tertiary tabular-nums">
          {position}
        </span>
      </header>
      <p className="mt-px flex flex-wrap gap-x-2 text-xs text-tertiary">
        <span className={STATE_WORDS[phase.state]}>
          {PHASE_WORDS[phase.state]}
        </span>
        {spent !== null && <span>· {spent}</span>}
        {phase.visits > 1 && <span>· {phase.visits} visits</span>}
      </p>
      {phase.gates.length > 0 && (
        <>
          {/* One segment per gate: how many have passed, at a glance. */}
          <div
            className="mt-2.5 flex gap-[3px]"
            role="img"
            aria-label={`${passed} of ${phase.gates.length} gates passed`}
          >
            {phase.gates.map(gate => (
              <span
                key={gate.id}
                className={cx('h-1 flex-1 rounded-full', GATE_FILL[gate.state])}
              />
            ))}
          </div>
          <ul className="mt-2 grid gap-[3px]">
            {phase.gates.slice(0, GATES_SHOWN).map(gate => (
              <li
                key={gate.id}
                className="grid grid-cols-[0.875rem_minmax(0,1fr)] gap-1.5 text-xs"
              >
                <span
                  className={cx('text-center font-bold', GATE_TEXT[gate.state])}
                  aria-hidden="true"
                >
                  {GATE_MARK[gate.state]}
                </span>
                <span
                  className={cx(
                    'truncate',
                    gate.state === 'unknown' && 'text-tertiary'
                  )}
                  title={gate.description}
                >
                  <span className="sr-only">{GATE_WORDS[gate.state]}: </span>
                  {gate.description}
                </span>
              </li>
            ))}
            {phase.gates.length > GATES_SHOWN && (
              <li className="pl-5 text-xs text-tertiary">
                and {phase.gates.length - GATES_SHOWN} more
              </li>
            )}
          </ul>
        </>
      )}
    </div>
  );
}

const NODE_TYPES = {phase: PhaseCard};

function layout(
  phases: readonly PhaseView[],
  selectedPhase: string | null,
  until: string | null
): {nodes: PhaseNode[]; edges: Edge[]} {
  const nodes: PhaseNode[] = phases.map((phase, index) => ({
    id: phase.id,
    type: 'phase',
    position: {x: index * SPACING, y: 0},
    data: {
      phase,
      position: index + 1,
      selected: phase.id === selectedPhase,
      until,
    },
  }));
  const edges: Edge[] = [];
  phases.forEach((phase, index) => {
    const next = phases[index + 1];
    if (next !== undefined) {
      edges.push({
        id: `line:${phase.id}`,
        source: phase.id,
        sourceHandle: 'out',
        target: next.id,
        targetHandle: 'in',
        type: 'straight',
        // The step a run is taking now: out of what it passed, into where it is.
        animated: next.state === 'current',
        style: {
          stroke: phase.state === 'done' ? 'var(--proceed)' : 'var(--unlit)',
          strokeWidth: 2,
        },
      });
    }
    if (phase.goto !== null && phases.some(other => other.id === phase.goto)) {
      edges.push({
        id: `back:${phase.id}`,
        source: phase.id,
        sourceHandle: 'back-out',
        target: phase.goto,
        targetHandle: 'back-in',
        type: 'smoothstep',
        style: {
          stroke: 'var(--caution)',
          strokeWidth: 1.5,
          strokeDasharray: '5 4',
        },
        markerEnd: {type: MarkerType.ArrowClosed, color: 'var(--caution)'},
      });
    }
  });
  return {nodes, edges};
}

/**
 * Fits the whole diagram into view once its phases have been measured, and
 * again whenever the diagram changes size. It draws nothing.
 */
function FitDiagram({
  phases,
  focus,
  container,
}: {
  readonly phases: number;
  /** The phase to centre on where the whole diagram will not fit legibly. */
  readonly focus: string | undefined;
  /** The element the diagram is drawn in. */
  readonly container: RefObject<HTMLDivElement | null>;
}): null {
  const measured = useNodesInitialized();
  const {fitView} = useReactFlow();
  useEffect(() => {
    const frame = container.current;
    if (!measured || frame === null) return undefined;
    const fit = (): void => {
      void fitView(
        window.innerWidth < NARROW_PX && focus !== undefined
          ? {nodes: [{id: focus}], minZoom: NARROW_ZOOM, maxZoom: NARROW_ZOOM}
          : FIT
      );
    };
    // The frame, not the window: it also changes size when the pane beside
    // it opens or closes. An observer reports once at once, then on change.
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    return () => {
      observer.disconnect();
    };
  }, [container, fitView, focus, measured, phases]);
  return null;
}

export interface TrackProps {
  /** What makes this diagram a different one: fit the view afresh for it. */
  readonly id: string;
  readonly label: string;
  readonly phases: readonly PhaseView[];
  /** The latest instant known for the run shown, or null with no run. */
  readonly until: string | null;
  readonly selectedPhase: string | null;
  readonly onSelectPhase: (phase: string | null) => void;
}

/** The diagram of one workflow's phases. */
export function Track({
  id,
  label,
  phases,
  until,
  selectedPhase,
  onSelectPhase,
}: TrackProps): ReactElement {
  const wanted = useMemo(
    () => layout(phases, selectedPhase, until),
    [phases, selectedPhase, until]
  );
  // React Flow records each node's measured size through these; without
  // them it never learns how big a phase is and cannot fit or connect it.
  const [nodes, setNodes, onNodesChange] = useNodesState(wanted.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(wanted.edges);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // New state for the same phases: keep what was measured, replace the data.
    setNodes(current =>
      wanted.nodes.map(node => ({
        ...current.find(known => known.id === node.id),
        ...node,
      }))
    );
    setEdges(wanted.edges);
  }, [setEdges, setNodes, wanted]);

  return (
    <div ref={frame} className="size-full">
      <ReactFlow
        key={id}
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={NODE_TYPES}
        minZoom={0.3}
        maxZoom={1.5}
        nodesDraggable={false}
        nodesConnectable={false}
        edgesFocusable={false}
        onNodeClick={(_event, node) => {
          onSelectPhase(node.id === selectedPhase ? null : node.id);
        }}
        onPaneClick={() => {
          onSelectPhase(null);
        }}
        aria-label={label}
        className={FLOW}
      >
        <FitDiagram
          container={frame}
          phases={phases.length}
          // Where the run is; for a workflow not yet run, where it would start.
          focus={
            (
              phases.find(
                phase => phase.state !== 'done' && phase.state !== 'ahead'
              ) ?? phases[0]
            )?.id
          }
        />
        <Controls
          showInteractive={false}
          position="bottom-right"
          className="overflow-hidden rounded-lg shadow-xs ring-1 ring-secondary"
        />
      </ReactFlow>
    </div>
  );
}
