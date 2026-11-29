/**
 * A workflow drawn as its phases in order, left to right. Each phase is a
 * card: how it stands, how many of its gates have passed, and how long the
 * run spent there. With no run, it is the workflow as defined.
 *
 * React Flow lays it out and handles panning and zooming. The diagram is a
 * picture of state, not an editor: nothing in it can be dragged or connected.
 */
import {MARKS} from '@looprig/shared/theme';
import {
  Background,
  BackgroundVariant,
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

import type {GateState, PhaseView} from '../api.js';
import {PHASE_ICON, PHASE_WORDS, between, duration} from './format.js';
import {StateIcon} from './icons.js';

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

function PhaseCard({data}: NodeProps<PhaseNode>): ReactElement {
  const {phase, position, selected, until} = data;
  const passed = phase.gates.filter(gate => gate.state === 'pass').length;
  const spent = timeIn(phase, until);
  return (
    <div className={`phase is-${phase.state}${selected ? ' is-selected' : ''}`}>
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        style={{top: LINE_HEIGHT}}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="out"
        style={{top: LINE_HEIGHT}}
      />
      <Handle type="source" position={Position.Bottom} id="back-out" />
      <Handle type="target" position={Position.Bottom} id="back-in" />
      <header className="phase-head">
        <StateIcon name={PHASE_ICON[phase.state]} />
        <h3 className="phase-title">{phase.title}</h3>
        <span className="phase-step">{position}</span>
      </header>
      <p className="phase-meta">
        <span className="phase-state">{PHASE_WORDS[phase.state]}</span>
        {spent !== null && <span>{spent}</span>}
        {phase.visits > 1 && <span>{phase.visits} visits</span>}
      </p>
      {phase.gates.length > 0 && (
        <>
          <div
            className="gate-meter"
            role="img"
            aria-label={`${passed} of ${phase.gates.length} gates passed`}
          >
            {phase.gates.map(gate => (
              <span key={gate.id} className={`is-${gate.state}`} />
            ))}
          </div>
          <ul className="gates">
            {phase.gates.slice(0, GATES_SHOWN).map(gate => (
              <li key={gate.id} className={`gate is-${gate.state}`}>
                <span className="mark" aria-hidden="true">
                  {GATE_MARK[gate.state]}
                </span>
                <span className="gate-text" title={gate.description}>
                  <span className="visually-hidden">
                    {GATE_WORDS[gate.state]}:{' '}
                  </span>
                  {gate.description}
                </span>
              </li>
            ))}
            {phase.gates.length > GATES_SHOWN && (
              <li className="gate-more">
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
        className: phase.state === 'done' ? 'line is-travelled' : 'line',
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
        className: 'line is-back',
        markerEnd: {type: MarkerType.ArrowClosed},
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
    <div ref={frame} className="track">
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
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
        <Controls showInteractive={false} position="bottom-right" />
      </ReactFlow>
    </div>
  );
}
