import type {GraphNodeKind, RunGraphView} from '../api.js';

export const AGENT = 'agent';

export type SceneKind = GraphNodeKind | typeof AGENT;

export interface SceneNode {
  readonly id: string;
  readonly kind: SceneKind;
  readonly label: string;
  readonly calls: number;
  readonly group: string | null;
}

export const SCENE_EDGE_KINDS = ['tool', 'use', 'import'] as const;
export type SceneEdgeKind = (typeof SCENE_EDGE_KINDS)[number];

export interface SceneEdge {
  readonly from: string;
  readonly to: string;
  readonly kind: SceneEdgeKind;
}

export interface Scene {
  readonly nodes: readonly SceneNode[];
  readonly edges: readonly SceneEdge[];
}

export function edgeKey(from: string, to: string): string {
  return `${from}\n${to}`;
}

export function sceneOf(graph: RunGraphView): Scene {
  const known = new Set(graph.nodes.map(node => node.id));
  const edges = new Map<string, SceneEdge>();
  const join = (from: string, to: string, kind: SceneEdgeKind): void => {
    if (from === to || !known.has(to)) return;
    if (from !== AGENT && !known.has(from)) return;
    const key = edgeKey(from, to);
    if (!edges.has(key)) edges.set(key, {from, to, kind});
  };
  for (const node of graph.nodes) {
    if (node.kind === 'tool') join(AGENT, node.id, 'tool');
  }
  for (const step of graph.steps) {
    if (step.target !== null) join(step.tool, step.target, 'use');
  }
  for (const link of graph.links) join(link.from, link.to, 'import');
  return {
    nodes: [
      {
        id: AGENT,
        kind: AGENT,
        label: 'The agent',
        calls: graph.steps.length,
        group: null,
      },
      ...graph.nodes,
    ],
    edges: [...edges.values()],
  };
}

export function stepCaption(
  step: RunGraphView['steps'][number],
  nodes: ReadonlyMap<string, SceneNode>
): string {
  const tool = nodes.get(step.tool)?.label ?? step.tool;
  const target = step.target === null ? undefined : nodes.get(step.target);
  const reached =
    target === undefined
      ? tool
      : `${tool} → ${target.kind === 'script' ? target.label : target.id}`;
  return step.ok ? reached : `${reached} (it failed)`;
}

export function nodeCaption(node: SceneNode): string {
  if (node.kind === AGENT) {
    return node.calls === 1
      ? 'The agent: 1 call in this run'
      : `The agent: ${node.calls} calls in this run`;
  }
  const name =
    node.kind === 'tool' || node.kind === 'script' ? node.label : node.id;
  if (node.calls === 0) {
    return `${name}: not reached in this run`;
  }
  const times = node.calls === 1 ? 'once' : `${node.calls} times`;
  return node.kind === 'tool'
    ? `${name}: called ${times}`
    : `${name}: reached ${times}`;
}

const REPLAY_MS = 30_000;
const SLOWEST_GAP_MS = 700;
const FASTEST_GAP_MS = 60;

export function replayGap(count: number): number {
  if (count <= 0) return SLOWEST_GAP_MS;
  return Math.min(
    SLOWEST_GAP_MS,
    Math.max(FASTEST_GAP_MS, Math.round(REPLAY_MS / count))
  );
}

export function spread(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0x1_0000_0000;
}

export interface Lobe {
  readonly group: string;
  readonly files: number;
  readonly angle: number;
}

export function lobesOf(nodes: readonly SceneNode[]): readonly Lobe[] {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    if (node.kind !== 'file' && node.kind !== 'document') continue;
    const group = node.group ?? '';
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  const groups = [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
  const share = (files: number): number => Math.sqrt(files);
  const whole = groups.reduce((sum, [, files]) => sum + share(files), 0);
  let before = 0;
  return groups.map(([group, files]) => {
    const middle = before + share(files) / 2;
    before += share(files);
    return {group, files, angle: (middle / whole) * Math.PI * 2 - Math.PI / 2};
  });
}
