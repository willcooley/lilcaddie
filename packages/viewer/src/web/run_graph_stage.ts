import {THEME} from '@lilcaddie/shared/theme';

import type {RunGraphView} from '../api.js';
import {frameLoop} from './frame_loop.js';
import {
  AGENT,
  edgeKey,
  lobesOf,
  replayGap,
  spread,
  stepCaption,
  type Lobe,
  type Scene,
  type SceneEdgeKind,
  type SceneKind,
  type SceneNode,
} from './run_graph_scene.js';
export type Step = RunGraphView['steps'][number];

export const PALETTE = THEME.dark;
export const KIND_COLOR: Readonly<Record<SceneKind, string>> = {
  agent: PALETTE.ink,
  tool: PALETTE.accent,
  file: PALETTE.proceed,
  document: PALETTE.caution,
  script: PALETTE.track,
};
export const KIND_WORDS: Readonly<Record<Exclude<SceneKind, 'agent'>, string>> =
  {
    tool: 'Tool',
    file: 'File',
    document: 'Document',
    script: 'Script',
  };
export const LEGEND = ['tool', 'file', 'document', 'script'] as const;

const PULSE_MS = 480;
const RIPPLE_MS = 720;
const MAX_RIPPLES = 6;
const CROWDED = 30;
const LIVE_GAP_MS = 320;
const REACH = 20;
const NAMED_TOOLS = 14;
const COOLED = 0.12;
const CROWD = 28;
const NAMED_HEAT = 0.6;
const RESTLESS = 150;
const NAMED_LOBE = 3;
const STILL_STEPS = 320;

/** The size of the page's text, in pixels, in a browser nobody set. The lengths below are for text of that size. */
export const UNSET_REM = 16;
const NAME_SIZE = 11;
/** How far apart two names have to be, one above the other, for both to be written. */
const NAME_HEIGHT = 13;
/** Closer to the right edge than this, a name is written to the left of what it names. */
const NAME_ROOM = 110;
/** How close to the top and the bottom the middle of a folder's name may come. */
const EDGE_ROOM = 10;

/** The size of the page's text in pixels, or that of a browser nobody set where the page does not say it. */
export function readRem(): number {
  const {fontSize} = window.getComputedStyle(document.documentElement);
  const rem = Number.parseFloat(fontSize);
  return Number.isFinite(rem) && rem > 0 ? rem : UNSET_REM;
}

function tint(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${value >> 16},${(value >> 8) & 0xff},${value & 0xff},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

interface Body {
  node: SceneNode;
  x: number;
  y: number;
  vx: number;
  vy: number;
  heat: number;
  phase: number;
  seen: boolean;
}

interface Line {
  readonly a: Body;
  readonly b: Body;
  readonly kind: SceneEdgeKind;
  heat: number;
  seen: boolean;
}

interface Pulse {
  readonly from: Body;
  readonly to: Body;
  readonly color: string;
  readonly faint: boolean;
  t: number;
  readonly then: (() => void) | null;
}

export interface Stage {
  show(scene: Scene): void;
  settle(): void;
  replay(steps: readonly Step[]): void;
  enqueue(steps: readonly Step[]): void;
  setPaused(paused: boolean): void;
  nodeAt(x: number, y: number): SceneNode | null;
  point(id: string | null): void;
  destroy(): void;
}

export function createStage(
  canvas: HTMLCanvasElement,
  still: boolean,
  say: (caption: string) => void,
  finished: () => void
): Stage | null {
  const context = canvas.getContext('2d');
  if (context === null) return null;
  const bodies = new Map<string, Body>();
  const lines = new Map<string, Line>();
  const pulses: Pulse[] = [];
  let queue: Step[] = [];
  let lobes = new Map<string, Lobe>();
  let width = 0;
  let height = 0;
  let energy = 1;
  let paused = false;
  let replaying = false;
  let pointed: string | null = null;
  let waited = 0;
  let drawnAt = 0;
  let onScreen = true;
  let destroyed = false;
  let font = '';
  let textScale = 1;

  const lineBetween = (a: string, b: string): Line | undefined =>
    lines.get(edgeKey(a, b)) ?? lines.get(edgeKey(b, a));

  const measure = (): void => {
    const ratio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    const box = canvas.getBoundingClientRect();
    width = Math.max(1, box.width);
    height = Math.max(1, box.height);
    textScale = readRem() / UNSET_REM;
    font = `${NAME_SIZE * textScale}px ${window.getComputedStyle(canvas).fontFamily}`;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    energy = Math.max(energy, 0.5);
  };

  const backdrop = (body: Body): boolean =>
    (body.node.kind === 'file' || body.node.kind === 'document') &&
    (body.node.calls === 0 || !body.seen);

  const home = (node: SceneNode): {x: number; y: number} | null => {
    if (node.kind !== 'file' && node.kind !== 'document') return null;
    const lobe = lobes.get(node.group ?? '');
    if (lobe === undefined) return null;
    const far = lobes.size === 1 ? 0 : 1;
    return {
      x: width / 2 + Math.cos(lobe.angle) * width * 0.34 * far,
      y: height / 2 + Math.sin(lobe.angle) * height * 0.33 * far,
    };
  };

  const physics = (): void => {
    const all = [...bodies.values()];
    if (all.length > RESTLESS && energy <= COOLED) return;
    const unit = Math.sqrt(width * height) / 6;
    const push = unit * unit * 0.3 * Math.min(1, CROWD / all.length);
    for (let i = 0; i < all.length; i += 1) {
      const a = all[i];
      if (a === undefined) continue;
      for (let j = i + 1; j < all.length; j += 1) {
        const b = all[j];
        if (b === undefined) continue;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const square = dx * dx + dy * dy + 1;
        if (square > unit * unit * 4) continue;
        const distance = Math.sqrt(square);
        const force = Math.min(4, push / square);
        dx /= distance;
        dy /= distance;
        a.vx += dx * force;
        a.vy += dy * force;
        b.vx -= dx * force;
        b.vy -= dy * force;
      }
    }
    for (const line of lines.values()) {
      if (line.kind === 'import' && line.a.node.group !== line.b.node.group)
        continue;
      const dx = line.b.x - line.a.x;
      const dy = line.b.y - line.a.y;
      const distance = Math.sqrt(dx * dx + dy * dy) + 0.01;
      const rest =
        line.kind === 'import'
          ? unit * 0.35
          : line.kind === 'tool'
            ? unit
            : unit * 1.2;
      const stiff =
        line.kind === 'tool' ? 0.03 : line.kind === 'import' ? 0.006 : 0.002;
      const pull = stiff * (distance - rest);
      line.a.vx += (dx / distance) * pull;
      line.a.vy += (dy / distance) * pull;
      if (line.kind === 'use') continue;
      line.b.vx -= (dx / distance) * pull;
      line.b.vy -= (dy / distance) * pull;
    }
    for (const body of all) {
      const middle = home(body.node);
      if (middle === null) {
        const hold = body.node.kind === AGENT ? 0.06 : 0.008;
        body.vx += (width / 2 - body.x) * hold;
        body.vy += (height / 2 - body.y) * hold;
      } else {
        body.vx += (middle.x - body.x) * 0.03;
        body.vy += (middle.y - body.y) * 0.03;
      }
      body.vx *= 0.8;
      body.vy *= 0.8;
      body.x = Math.max(16, Math.min(width - 16, body.x + body.vx * energy));
      body.y = Math.max(16, Math.min(height - 16, body.y + body.vy * energy));
    }
    energy = Math.max(COOLED, energy * 0.992);
  };

  const radius = (body: Body): number =>
    backdrop(body)
      ? 1.8
      : (body.node.kind === AGENT ? 9 : body.node.kind === 'tool' ? 6 : 4) +
        Math.min(3, Math.log2(body.node.calls + 1) * 0.6);

  const glow = (
    x: number,
    y: number,
    size: number,
    color: string,
    alpha: number
  ): void => {
    for (let ring = 3; ring > 0; ring -= 1) {
      context.beginPath();
      context.arc(x, y, (size * ring) / 1.5, 0, Math.PI * 2);
      context.fillStyle = tint(color, alpha / (ring * ring + 1));
      context.fill();
    }
  };

  const fire = (
    from: string,
    to: string,
    color: string,
    faint: boolean,
    then: (() => void) | null
  ): void => {
    const a = bodies.get(from);
    const b = bodies.get(to);
    if (a === undefined || b === undefined) {
      then?.();
      return;
    }
    const line = lineBetween(from, to);
    if (line !== undefined) {
      line.seen = true;
      line.heat = faint ? Math.max(line.heat, 0.5) : 1;
    }
    a.seen = true;
    pulses.push({from: a, to: b, color, faint, t: 0, then});
  };

  const ripple = (id: string, color: string): void => {
    let sent = 0;
    for (const line of lines.values()) {
      if (line.kind !== 'import' || sent >= MAX_RIPPLES) continue;
      if (line.a.node.id === id) fire(id, line.b.node.id, color, true, null);
      else if (line.b.node.id === id)
        fire(id, line.a.node.id, color, true, null);
      else continue;
      sent += 1;
    }
  };

  const play = (step: Step): void => {
    const names = new Map(
      [...bodies.values()].map(body => [body.node.id, body.node])
    );
    say(stepCaption(step, names));
    const agent = bodies.get(AGENT);
    if (agent !== undefined) agent.heat = 1;
    const target = step.target;
    const reached = target === null ? undefined : bodies.get(target);
    const color = step.ok
      ? KIND_COLOR[reached?.node.kind ?? 'tool']
      : PALETTE.danger;
    fire(
      AGENT,
      step.tool,
      step.ok ? KIND_COLOR.tool : PALETTE.danger,
      false,
      () => {
        if (target === null) return;
        fire(step.tool, target, color, false, () => {
          ripple(target, color);
        });
      }
    );
  };

  const draw = (now: number): void => {
    context.clearRect(0, 0, width, height);
    context.globalCompositeOperation = 'lighter';
    const ground = Math.max(0.05, Math.min(0.2, 40 / Math.max(1, lines.size)));
    context.beginPath();
    for (const line of lines.values()) {
      if (line.kind !== 'import' || line.heat > 0.02) continue;
      context.moveTo(line.a.x, line.a.y);
      context.lineTo(line.b.x, line.b.y);
    }
    context.strokeStyle = tint(PALETTE.accent, ground);
    context.lineWidth = 0.5;
    context.stroke();
    for (const line of lines.values()) {
      if (line.kind === 'import' && line.heat <= 0.02) continue;
      if (line.kind !== 'import' && (!line.seen || !line.b.seen)) continue;
      const base =
        line.kind === 'import' ? ground : line.kind === 'tool' ? 0.16 : 0.08;
      context.beginPath();
      context.moveTo(line.a.x, line.a.y);
      context.lineTo(line.b.x, line.b.y);
      context.strokeStyle = tint(PALETTE.accent, base + line.heat * 0.55);
      context.lineWidth = 0.6 + line.heat * 1.3;
      context.stroke();
    }
    for (const pulse of pulses) {
      const t = Math.min(1, pulse.t);
      const tail = Math.max(0, t - 0.28);
      const x = pulse.from.x + (pulse.to.x - pulse.from.x) * t;
      const y = pulse.from.y + (pulse.to.y - pulse.from.y) * t;
      context.beginPath();
      context.moveTo(
        pulse.from.x + (pulse.to.x - pulse.from.x) * tail,
        pulse.from.y + (pulse.to.y - pulse.from.y) * tail
      );
      context.lineTo(x, y);
      context.strokeStyle = tint(pulse.color, pulse.faint ? 0.5 : 0.95);
      context.lineWidth = pulse.faint ? 1.2 : 2.2;
      context.stroke();
      glow(x, y, pulse.faint ? 4 : 7, pulse.color, pulse.faint ? 0.35 : 0.65);
    }
    for (const kind of ['file', 'document'] as const) {
      context.beginPath();
      for (const body of bodies.values()) {
        if (body.node.kind !== kind || !backdrop(body) || body.heat > 0.05)
          continue;
        context.moveTo(body.x + 1.8, body.y);
        context.arc(body.x, body.y, 1.8, 0, Math.PI * 2);
      }
      context.fillStyle = tint(KIND_COLOR[kind], 0.32);
      context.fill();
    }
    for (const body of bodies.values()) {
      if (backdrop(body) && body.heat <= 0.05) continue;
      const color = KIND_COLOR[body.node.kind];
      const breath = still ? 0.5 : 0.5 + 0.5 * Math.sin(now / 900 + body.phase);
      const size = radius(body);
      const lit = body.seen || backdrop(body) ? 1 : 0.3;
      glow(
        body.x,
        body.y,
        size + 3 + body.heat * 10 + breath * 2,
        color,
        (0.1 + body.heat * 0.5) * lit
      );
      context.beginPath();
      context.arc(body.x, body.y, size + body.heat * 2, 0, Math.PI * 2);
      context.fillStyle = tint(color, (0.5 + body.heat * 0.5) * lit);
      context.fill();
    }
    context.globalCompositeOperation = 'source-over';
    context.font = font;
    context.textBaseline = 'middle';
    const tools = [...bodies.values()].filter(
      body => body.node.kind === 'tool'
    ).length;
    const rank = (body: Body): number =>
      body.node.id === pointed ? 3 : body.node.kind === AGENT ? 2 : body.heat;
    const named = [...bodies.values()]
      .filter(
        body =>
          body.node.id === pointed ||
          body.node.kind === AGENT ||
          body.heat > NAMED_HEAT ||
          (body.node.kind === 'tool' && body.seen && tools <= NAMED_TOOLS)
      )
      .sort((a, b) => rank(b) - rank(a));
    const written: Array<{left: number; right: number; y: number}> = [];
    for (const body of named) {
      const right = body.x > width - NAME_ROOM * textScale;
      const gap = radius(body) + 6;
      const length = context.measureText(body.node.label).width;
      const start = right ? body.x - gap - length : body.x + gap;
      const box = {left: start - 4, right: start + length + 4, y: body.y};
      const covered = written.some(
        other =>
          Math.abs(other.y - box.y) < NAME_HEIGHT * textScale &&
          other.left < box.right &&
          box.left < other.right
      );
      if (covered && body.node.id !== pointed) continue;
      written.push(box);
      context.textAlign = 'left';
      context.fillStyle = tint(
        PALETTE.ink,
        body.node.id === pointed || body.node.kind === AGENT
          ? 0.95
          : Math.max(0.6, Math.min(1, body.heat + 0.3))
      );
      context.fillText(body.node.label, start, body.y);
    }
    if (lobes.size > 1) {
      context.textAlign = 'center';
      for (const lobe of lobes.values()) {
        if (lobe.files < NAMED_LOBE) continue;
        const name = lobe.group === '' ? 'the root' : lobe.group;
        const length = context.measureText(name).width;
        const x = Math.max(
          length / 2 + 6,
          Math.min(
            width - length / 2 - 6,
            width / 2 + Math.cos(lobe.angle) * width * 0.34
          )
        );
        const y = Math.max(
          EDGE_ROOM * textScale,
          Math.min(
            height - EDGE_ROOM * textScale,
            height / 2 + Math.sin(lobe.angle) * height * 0.33 * 1.32
          )
        );
        const box = {left: x - length / 2 - 4, right: x + length / 2 + 4, y};
        const covered = written.some(
          other =>
            Math.abs(other.y - box.y) < NAME_HEIGHT * textScale &&
            other.left < box.right &&
            box.left < other.right
        );
        if (covered) continue;
        written.push(box);
        context.fillStyle = tint(PALETTE.soft, 0.75);
        context.fillText(name, x, y);
      }
    }
  };

  const advance = (elapsed: number): void => {
    physics();
    waited += elapsed;
    const gap = replaying
      ? replayGap(queue.length + 1)
      : queue.length > CROWDED
        ? replayGap(queue.length)
        : LIVE_GAP_MS;
    if (queue.length > 0 && waited >= gap) {
      waited = 0;
      const [next, ...rest] = queue;
      queue = rest;
      if (next !== undefined) play(next);
      if (queue.length === 0 && replaying) {
        replaying = false;
        finished();
      }
    }
    for (let index = pulses.length - 1; index >= 0; index -= 1) {
      const pulse = pulses[index];
      if (pulse === undefined) continue;
      pulse.t += elapsed / (pulse.faint ? RIPPLE_MS : PULSE_MS);
      if (pulse.t < 1) continue;
      pulse.to.seen = true;
      pulse.to.heat = pulse.faint ? Math.max(pulse.to.heat, 0.55) : 1;
      pulses.splice(index, 1);
      pulse.then?.();
    }
    for (const body of bodies.values()) body.heat *= 0.988;
    for (const line of lines.values()) line.heat *= 0.985;
  };

  const loop = frameLoop((now, elapsed) => {
    advance(elapsed);
    drawnAt = now;
    draw(now);
  });
  const moveOrHold = (): void => {
    loop.run(!still && !destroyed && !paused && onScreen);
  };

  const drawStill = (): void => {
    energy = 1;
    for (let step = 0; step < STILL_STEPS; step += 1) physics();
    draw(0);
  };

  const redraw = (): void => {
    if (still) drawStill();
    else if (!loop.running()) draw(drawnAt);
  };

  const watcher = new ResizeObserver(() => {
    measure();
    redraw();
  });
  watcher.observe(canvas);
  const sight = new IntersectionObserver(entries => {
    onScreen = entries.some(entry => entry.isIntersecting);
    moveOrHold();
  });
  sight.observe(canvas);
  measure();
  moveOrHold();

  return {
    show(scene) {
      const tools = scene.nodes.filter(node => node.kind === 'tool').length;
      lobes = new Map(lobesOf(scene.nodes).map(lobe => [lobe.group, lobe]));
      let placed = 0;
      for (const node of scene.nodes) {
        const known = bodies.get(node.id);
        if (known !== undefined) {
          known.node = node;
          continue;
        }
        const unit = Math.min(width, height);
        const angle =
          node.kind === 'tool'
            ? (placed / Math.max(1, tools)) * Math.PI * 2
            : spread(node.id) * Math.PI * 2;
        const reach =
          node.kind === AGENT
            ? 0
            : node.kind === 'tool'
              ? unit * 0.2
              : unit * 0.38;
        if (node.kind === 'tool') placed += 1;
        const middle = home(node);
        const from = middle ?? {x: width / 2, y: height / 2};
        const out =
          middle === null ? reach : unit * 0.12 * spread(`out:${node.id}`);
        bodies.set(node.id, {
          node,
          x: from.x + Math.cos(angle) * out,
          y: from.y + Math.sin(angle) * out,
          vx: 0,
          vy: 0,
          heat: 0,
          phase: spread(`phase:${node.id}`) * Math.PI * 2,
          seen: node.kind === AGENT,
        });
        energy = Math.max(energy, 0.7);
      }
      const wanted = new Set(scene.nodes.map(node => node.id));
      for (const id of [...bodies.keys()]) {
        if (!wanted.has(id)) bodies.delete(id);
      }
      const kept = new Set<string>();
      for (const edge of scene.edges) {
        const key = edgeKey(edge.from, edge.to);
        kept.add(key);
        if (lines.has(key)) continue;
        const a = bodies.get(edge.from);
        const b = bodies.get(edge.to);
        if (a === undefined || b === undefined) continue;
        lines.set(key, {
          a,
          b,
          kind: edge.kind,
          heat: 0,
          seen: edge.kind === 'import',
        });
      }
      for (const key of [...lines.keys()]) {
        if (!kept.has(key)) lines.delete(key);
      }
      redraw();
    },
    settle() {
      queue = [];
      pulses.length = 0;
      replaying = false;
      for (const body of bodies.values()) body.seen = true;
      for (const line of lines.values()) line.seen = true;
      redraw();
    },
    replay(steps) {
      pulses.length = 0;
      for (const body of bodies.values()) {
        body.seen = body.node.kind === AGENT;
        body.heat = 0;
      }
      for (const line of lines.values()) {
        line.seen = line.kind === 'import';
        line.heat = 0;
      }
      queue = [...steps];
      replaying = queue.length > 0;
      waited = 0;
      paused = false;
      moveOrHold();
    },
    enqueue(steps) {
      if (still) {
        for (const body of bodies.values()) body.seen = true;
        for (const line of lines.values()) line.seen = true;
        drawStill();
        return;
      }
      queue = [...queue, ...steps];
    },
    setPaused(next) {
      paused = next;
      moveOrHold();
    },
    nodeAt(x, y) {
      let nearest: Body | null = null;
      let best = REACH * REACH;
      for (const body of bodies.values()) {
        const square = (body.x - x) ** 2 + (body.y - y) ** 2;
        if (square <= best) {
          best = square;
          nearest = body;
        }
      }
      return nearest?.node ?? null;
    },
    point(id) {
      pointed = id;
      if (still) draw(0);
      else if (!loop.running()) draw(drawnAt);
    },
    destroy() {
      destroyed = true;
      moveOrHold();
      watcher.disconnect();
      sight.disconnect();
    },
  };
}
