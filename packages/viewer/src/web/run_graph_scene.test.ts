import {describe, expect, it} from 'vitest';

import type {RunGraphView} from '../api.js';
import {
  AGENT,
  lobesOf,
  nodeCaption,
  replayGap,
  sceneOf,
  spread,
  stepCaption,
} from './run_graph_scene.js';

const step = (
  id: number,
  tool: string,
  target: string | null,
  ok = true
): RunGraphView['steps'][number] => ({
  id,
  at: '2026-11-30T12:00:00.000Z',
  tool,
  target,
  ok,
  actor: 'harness:claude',
});

const GRAPH: RunGraphView = {
  nodes: [
    {id: 'tool:Read', kind: 'tool', label: 'Read', calls: 2, group: null},
    {id: 'tool:Bash', kind: 'tool', label: 'Bash', calls: 1, group: null},
    {id: 'src/a.ts', kind: 'file', label: 'a.ts', calls: 2, group: 'src'},
    {id: 'src/b.ts', kind: 'file', label: 'b.ts', calls: 0, group: 'src'},
    {
      id: 'script:pnpm verify',
      kind: 'script',
      label: 'pnpm verify',
      calls: 1,
      group: null,
    },
  ],
  links: [
    {from: 'src/a.ts', to: 'src/b.ts'},
    {from: 'src/a.ts', to: 'src/gone.ts'},
  ],
  steps: [
    step(1, 'tool:Read', 'src/a.ts'),
    step(2, 'tool:Read', 'src/a.ts'),
    step(3, 'tool:Bash', 'script:pnpm verify', false),
    step(4, 'tool:Read', null),
  ],
  whole: false,
  truncated: false,
};

describe('sceneOf', () => {
  it('puts the agent among the nodes and joins it to every tool', () => {
    const scene = sceneOf(GRAPH);

    expect(scene.nodes[0]).toEqual({
      id: AGENT,
      kind: AGENT,
      label: 'The agent',
      calls: 4,
      group: null,
    });
    expect(scene.nodes).toHaveLength(GRAPH.nodes.length + 1);
    expect(scene.edges.filter(edge => edge.kind === 'tool')).toEqual([
      {from: AGENT, to: 'tool:Read', kind: 'tool'},
      {from: AGENT, to: 'tool:Bash', kind: 'tool'},
    ]);
  });

  it('draws one line however often a tool reached a thing, and none to a node that is not there', () => {
    const scene = sceneOf(GRAPH);

    expect(scene.edges.filter(edge => edge.kind === 'use')).toEqual([
      {from: 'tool:Read', to: 'src/a.ts', kind: 'use'},
      {from: 'tool:Bash', to: 'script:pnpm verify', kind: 'use'},
    ]);
    expect(scene.edges.filter(edge => edge.kind === 'import')).toEqual([
      {from: 'src/a.ts', to: 'src/b.ts', kind: 'import'},
    ]);
  });
});

describe('what is said', () => {
  const nodes = new Map(sceneOf(GRAPH).nodes.map(node => [node.id, node]));

  it('names a file by its path, a script by what it is called, and a failure as one', () => {
    const [read, , verify, alone] = GRAPH.steps;
    if (read === undefined || verify === undefined || alone === undefined) {
      throw new Error('The fixture has four steps.');
    }

    expect(stepCaption(read, nodes)).toBe('Read → src/a.ts');
    expect(stepCaption(verify, nodes)).toBe('Bash → pnpm verify (it failed)');
    expect(stepCaption(alone, nodes)).toBe('Read');
  });

  it.each([
    [AGENT, 'The agent: 4 calls in this run'],
    ['tool:Read', 'Read: called 2 times'],
    ['tool:Bash', 'Bash: called once'],
    ['src/a.ts', 'src/a.ts: reached 2 times'],
    ['src/b.ts', 'src/b.ts: not reached in this run'],
    ['script:pnpm verify', 'pnpm verify: reached once'],
  ])('says of %s what it is', (id, said) => {
    const node = nodes.get(id);
    if (node === undefined) throw new Error(`No node ${id}.`);

    expect(nodeCaption(node)).toEqual(
      typeof said === 'string' ? said : expect.stringMatching(said)
    );
  });
});

describe('replayGap', () => {
  it('plays a short run slowly and a long one within half a minute, never faster than the eye follows', () => {
    expect(replayGap(0)).toBe(700);
    expect(replayGap(5)).toBe(700);
    expect(replayGap(100)).toBe(300);
    expect(replayGap(5000)).toBe(60);
  });
});

describe('spread', () => {
  it('is the same for the same text, differs between texts, and stays below 1', () => {
    expect(spread('src/a.ts')).toBe(spread('src/a.ts'));
    expect(spread('src/a.ts')).not.toBe(spread('src/b.ts'));
    for (const text of ['', 'a', 'tool:Read', 'x'.repeat(200)]) {
      expect(spread(text)).toBeGreaterThanOrEqual(0);
      expect(spread(text)).toBeLessThan(1);
    }
  });
});

describe('lobesOf', () => {
  const file = (id: string, group: string | null) => ({
    id,
    kind: 'file' as const,
    label: id,
    calls: 0,
    group,
  });

  it('gives each part of the repository a direction, in the order of their names, and the larger part more room', () => {
    const lobes = lobesOf([
      ...sceneOf(GRAPH).nodes,
      file('README.ts', null),
      ...['c', 'd', 'e', 'f', 'g', 'h', 'i'].map(name =>
        file(`src/${name}.ts`, 'src')
      ),
      file('apps/x.ts', 'apps'),
    ]);

    expect(lobes.map(lobe => [lobe.group, lobe.files])).toEqual([
      ['', 1],
      ['apps', 1],
      ['src', 9],
    ]);
    const angles = lobes.map(lobe => lobe.angle);
    expect([...angles].sort((a, b) => a - b)).toEqual(angles);
    const [root, apps, src] = angles;
    if (root === undefined || apps === undefined || src === undefined) {
      throw new Error('Three parts were given.');
    }
    expect(src - apps).toBeCloseTo((apps - root) * 2, 6);
  });

  it('is nothing where the scene holds no file', () => {
    expect(
      lobesOf(sceneOf({...GRAPH, nodes: [], links: [], steps: []}).nodes)
    ).toEqual([]);
  });
});
