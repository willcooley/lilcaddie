import type {RunGraphView} from '../api.js';
import {nodeCaption, sceneOf, type SceneNode} from './run_graph_scene.js';
import {createStage, type Stage} from './run_graph_stage.js';

type GraphNode = RunGraphView['nodes'][number];

const FILES: Readonly<Record<string, readonly string[]>> = {
  'src/retry': ['retry.ts', 'backoff.ts', 'clock.ts', 'jitter.ts', 'index.ts'],
  'src/http': [
    'client.ts',
    'headers.ts',
    'errors.ts',
    'pool.ts',
    'timeout.ts',
    'index.ts',
  ],
  'src/queue': ['queue.ts', 'worker.ts', 'schedule.ts', 'index.ts'],
  test: ['retry.test.ts', 'backoff.test.ts', 'client.test.ts', 'queue.test.ts'],
};

const DOCUMENTS: ReadonlyArray<readonly [id: string, group: string]> = [
  ['README.md', ''],
  ['docs/retries.md', 'docs'],
  ['docs/queue.md', 'docs'],
];

const IMPORTS: ReadonlyArray<readonly [from: string, to: string]> = [
  ['src/retry/retry.ts', 'src/retry/backoff.ts'],
  ['src/retry/retry.ts', 'src/retry/clock.ts'],
  ['src/retry/backoff.ts', 'src/retry/jitter.ts'],
  ['src/retry/index.ts', 'src/retry/retry.ts'],
  ['src/http/client.ts', 'src/retry/index.ts'],
  ['src/http/client.ts', 'src/http/headers.ts'],
  ['src/http/client.ts', 'src/http/errors.ts'],
  ['src/http/client.ts', 'src/http/pool.ts'],
  ['src/http/pool.ts', 'src/http/timeout.ts'],
  ['src/http/index.ts', 'src/http/client.ts'],
  ['src/queue/worker.ts', 'src/http/index.ts'],
  ['src/queue/worker.ts', 'src/queue/queue.ts'],
  ['src/queue/schedule.ts', 'src/retry/clock.ts'],
  ['src/queue/index.ts', 'src/queue/worker.ts'],
  ['src/queue/index.ts', 'src/queue/schedule.ts'],
  ['test/retry.test.ts', 'src/retry/retry.ts'],
  ['test/backoff.test.ts', 'src/retry/backoff.ts'],
  ['test/client.test.ts', 'src/http/client.ts'],
  ['test/queue.test.ts', 'src/queue/index.ts'],
];

const SCRIPTS = ['pnpm test', 'pnpm verify'] as const;

const CALLS: ReadonlyArray<
  readonly [tool: string, target: string | null, ok?: boolean]
> = [
  ['loop_status', null],
  ['app_context', null],
  ['map_search', 'src/retry/retry.ts'],
  ['Read', 'src/retry/retry.ts'],
  ['Read', 'src/retry/backoff.ts'],
  ['Grep', 'src/http/client.ts'],
  ['Read', 'src/http/client.ts'],
  ['Read', 'docs/retries.md'],
  ['Read', 'test/retry.test.ts'],
  ['Edit', 'test/retry.test.ts'],
  ['Bash', 'pnpm test', false],
  ['evidence_add', null],
  ['loop_advance', null],
  ['Read', 'src/retry/clock.ts'],
  ['Edit', 'src/retry/backoff.ts'],
  ['Edit', 'src/retry/retry.ts'],
  ['Bash', 'pnpm test'],
  ['Read', 'test/client.test.ts'],
  ['Edit', 'src/http/client.ts'],
  ['Bash', 'pnpm test'],
  ['Edit', 'docs/retries.md'],
  ['Read', 'README.md'],
  ['Bash', 'pnpm verify'],
  ['evidence_add', null],
  ['loop_advance', null],
];

function sampleGraph(): RunGraphView {
  const reached = (id: string): number =>
    CALLS.filter(([tool, target]) => tool === id || target === id).length;
  const nodes: GraphNode[] = [];
  for (const tool of new Set(CALLS.map(([name]) => name))) {
    nodes.push({
      id: tool,
      kind: 'tool',
      label: tool,
      calls: reached(tool),
      group: null,
    });
  }
  for (const [group, names] of Object.entries(FILES)) {
    for (const name of names) {
      const id = `${group}/${name}`;
      nodes.push({id, kind: 'file', label: name, calls: reached(id), group});
    }
  }
  for (const [id, group] of DOCUMENTS) {
    nodes.push({
      id,
      kind: 'document',
      label: id.slice(id.lastIndexOf('/') + 1),
      calls: reached(id),
      group,
    });
  }
  for (const script of SCRIPTS) {
    nodes.push({
      id: script,
      kind: 'script',
      label: script,
      calls: reached(script),
      group: null,
    });
  }
  return {
    nodes,
    links: IMPORTS.map(([from, to]) => ({from, to})),
    steps: CALLS.map(([tool, target, ok], index) => ({
      id: index + 1,
      at: '',
      tool,
      target,
      ok: ok ?? true,
      actor: 'agent',
    })),
    whole: true,
    truncated: false,
  };
}

const IDLE = 'Everything this run reached for. Play it back to see the order.';

function mount(figure: HTMLElement): void {
  const canvas = figure.querySelector('canvas');
  const caption = figure.querySelector<HTMLElement>('[data-graph-caption]');
  const play = figure.querySelector<HTMLButtonElement>('[data-graph-play]');
  if (canvas === null || caption === null || play === null) return;
  const root = document.documentElement;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const graph = sampleGraph();
  const scene = sceneOf(graph);
  let stage: Stage | null = null;
  let pointed: SceneNode | null = null;
  let said = '';
  let replaying = false;
  let asked = false;
  let played = false;
  let still = false;

  const write = (): void => {
    caption.textContent =
      pointed !== null ? nodeCaption(pointed) : said === '' ? IDLE : said;
    play.textContent = still
      ? 'Show it moving'
      : replaying
        ? 'Start again'
        : 'Play it back';
  };

  const replay = (): void => {
    if (stage === null || still) return;
    stage.replay(graph.steps);
    replaying = true;
    write();
  };

  const make = (): void => {
    stage?.destroy();
    still = !asked && (calm.matches || root.dataset['motion'] === 'off');
    said = '';
    replaying = false;
    stage = createStage(
      canvas,
      still,
      text => {
        said = text;
        write();
      },
      () => {
        replaying = false;
        write();
      }
    );
    stage?.show(scene);
    stage?.settle();
    write();
  };

  make();
  play.hidden = false;
  play.addEventListener('click', () => {
    if (still) {
      asked = true;
      make();
    }
    replay();
  });

  const point = (event: PointerEvent): void => {
    const box = canvas.getBoundingClientRect();
    pointed =
      stage?.nodeAt(event.clientX - box.left, event.clientY - box.top) ?? null;
    stage?.point(pointed?.id ?? null);
    write();
  };
  canvas.addEventListener('pointermove', point);
  canvas.addEventListener('pointerdown', point);
  canvas.addEventListener('pointerleave', () => {
    pointed = null;
    stage?.point(null);
    write();
  });

  new MutationObserver(() => {
    asked = false;
    make();
  }).observe(root, {attributes: true, attributeFilter: ['data-motion']});

  new IntersectionObserver(
    entries => {
      const seen = entries.some(entry => entry.isIntersecting);
      stage?.setPaused(!seen);
      if (seen && !played && !still) {
        played = true;
        replay();
      }
    },
    {threshold: 0.4}
  ).observe(canvas);
}

for (const figure of document.querySelectorAll<HTMLElement>(
  '[data-run-graph]'
)) {
  mount(figure);
}
