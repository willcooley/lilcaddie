import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactElement,
} from 'react';

import type {RunGraphView} from '../api.js';
import {Section} from './kit.js';
import {
  nodeCaption,
  sceneOf,
  type SceneKind,
  type SceneNode,
} from './run_graph_scene.js';
import {
  KIND_COLOR,
  KIND_WORDS,
  LEGEND,
  PALETTE,
  createStage,
  type Stage,
} from './run_graph_stage.js';
import {Button} from './ui/index.js';
function summary(graph: RunGraphView): string {
  const of = (kind: SceneKind): number =>
    graph.nodes.filter(node => node.kind === kind).length;
  return `A network of what this run reached for: ${graph.steps.length} calls to ${of('tool')} tools, reaching ${of('file')} files, ${of('document')} documents and ${of('script')} scripts. Every call is listed in the record at the end of this page.`;
}

export function RunGraph({
  graph,
  live,
}: {
  readonly graph: RunGraphView;
  readonly live: boolean;
}): ReactElement | null {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const shown = useRef<number | null>(null);
  const [still, setStill] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [caption, setCaption] = useState('');
  const [pointed, setPointed] = useState<SceneNode | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const empty = graph.steps.length === 0;

  useEffect(() => {
    if (canvas.current === null) return undefined;
    const made = createStage(canvas.current, still, setCaption, () => {
      setReplaying(false);
    });
    stage.current = made;
    shown.current = null;
    return () => {
      made?.destroy();
      stage.current = null;
    };
  }, [still, empty]);

  useEffect(() => {
    const made = stage.current;
    if (made === null) return;
    made.show(sceneOf(graph));
    const before = shown.current;
    if (before === null) {
      made.settle();
    } else {
      made.enqueue(graph.steps.filter(step => step.id > before));
    }
    shown.current = graph.steps.at(-1)?.id ?? 0;
  }, [graph, still]);

  const point = useCallback((event: PointerEvent<HTMLCanvasElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    const node =
      stage.current?.nodeAt(
        event.clientX - box.left,
        event.clientY - box.top
      ) ?? null;
    stage.current?.point(node?.id ?? null);
    setPointed(node);
  }, []);

  if (empty) return null;
  const idle = live
    ? 'Waiting for the agent’s next call.'
    : 'Everything this run reached for. Play it back to see the order.';
  return (
    <Section
      title="What it reached for"
      description={
        graph.whole
          ? 'The agent and its tools, on the whole code map: every file lilcaddie has indexed, gathered by where it is in the repository and joined by its imports. A line lights when a call was recorded; it shows what was asked for, not what the model thought.'
          : 'The agent, its tools, and the files, documents and scripts they were used on. A line lights when a call was recorded; it shows what was asked for, not what the model thought.'
      }
      aside={
        still ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setStill(false);
            }}
          >
            Show it moving
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setStill(true);
                setReplaying(false);
                setPaused(false);
              }}
            >
              Hold it still
            </Button>
            {replaying && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  stage.current?.setPaused(!paused);
                  setPaused(!paused);
                }}
              >
                {paused ? 'Carry on' : 'Pause'}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                stage.current?.replay(graph.steps);
                setReplaying(graph.steps.length > 0);
                setPaused(false);
              }}
            >
              {replaying ? 'Start again' : 'Play it back'}
            </Button>
          </>
        )
      }
      flush
    >
      <div style={{backgroundColor: PALETTE.paper, color: PALETTE.ink}}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={summary(graph)}
          className="block h-[26rem] w-full touch-pan-y font-body sm:h-[32rem]"
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={() => {
            stage.current?.point(null);
            setPointed(null);
          }}
        />
        <div className="flex flex-col gap-2 px-4 pb-4 sm:px-5">
          <p className="min-h-10 font-mono text-sm break-all">
            {pointed !== null
              ? nodeCaption(pointed)
              : caption === ''
                ? idle
                : caption}
          </p>
          <ul
            className="flex flex-wrap gap-x-4 gap-y-1 text-xs"
            style={{color: PALETTE.soft}}
          >
            {LEGEND.map(kind => (
              <li key={kind} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{backgroundColor: KIND_COLOR[kind]}}
                />
                {KIND_WORDS[kind]}
              </li>
            ))}
            {graph.whole && <li>Dim: not reached in this run</li>}
            {graph.truncated && (
              <li>This run reached more than is drawn here.</li>
            )}
          </ul>
        </div>
      </div>
    </Section>
  );
}
