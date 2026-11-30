/**
 * A run across time, at the top of its page: which phase it was in when, how
 * many tokens each turn used, when the person spoke and the agent decided,
 * and where the cursor — looprig's pointer to "where are we" — is now.
 *
 * Three lanes share one time axis. Tokens are one series on their own lane,
 * so nothing here has two scales. Hovering shows the moment under the pointer.
 *
 * The drawing is this file's own, in Tailwind utilities and looprig's theme;
 * the card around it and the table under it are Untitled UI components.
 */
import {useMemo, useRef, useState, type ReactElement} from 'react';

import type {
  DecisionView,
  PhaseView,
  PhaseState,
  PromptView,
  RunDetailView,
  RunView,
  TokenReadingView,
} from '../api.js';
import {
  PHASE_WORDS,
  between,
  clockTime,
  duration,
  latestInstant,
} from './format.js';
import {Details, Section} from './kit.js';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cx,
} from './ui/index.js';

/** A bar narrower than this is still drawn this wide, so it can be seen. */
const MIN_BAR_PERCENT = 0.6;
/** A phase segment narrower than this has no room for its name. */
const LABEL_MIN_PERCENT = 9;

/** A phase's stretch of the run, coloured by how the phase stands. */
const SPAN_TONE: Readonly<Record<PhaseState, string>> = {
  done: 'border-proceed bg-success-secondary',
  current: 'border-proceed bg-success-secondary',
  waiting: 'border-caution bg-warning-secondary',
  stopped: 'border-danger bg-error-secondary',
  ahead: 'border-unlit bg-tertiary',
};

/** A decision's mark, coloured by how the decision was settled. */
const DECISION_TONE: Readonly<Record<DecisionView['status'], string>> = {
  applied: 'bg-proceed',
  approved: 'bg-proceed',
  'pending-approval': 'bg-caution',
  rejected: 'bg-danger',
};

/** One lane: its name, then its track on the shared time axis. */
const LANE = 'grid grid-cols-[3.5rem_minmax(0,1fr)] items-center';
const LANE_LABEL = 'text-xs text-tertiary';
/** A mark on the events lane, and the same shape in the key. */
const PROMPT_MARK = 'rounded-full bg-track';
const DECISION_MARK = 'rotate-45 scale-[0.82]';
const KEY = 'inline-block size-2.5 shrink-0';

/** `184220` as `184,220`, in the reader's own notation. */
export function tokens(amount: number): string {
  return amount.toLocaleString();
}

/** `184220` as `184k`: for a figure that is read at a glance. */
export function shortTokens(amount: number): string {
  if (amount < 1_000) return `${amount}`;
  if (amount < 1_000_000)
    return `${(amount / 1_000).toFixed(amount < 10_000 ? 1 : 0)}k`;
  return `${(amount / 1_000_000).toFixed(2)}M`;
}

/** The latest of several instants. */
function latest(instants: readonly string[]): string {
  return instants.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
}

interface Span {
  readonly phase: PhaseView;
  readonly left: number;
  readonly width: number;
  readonly spent: number;
}

/** What is under the pointer, for the readout. */
interface Hover {
  readonly percent: number;
  readonly at: string;
  readonly phase: string | null;
  readonly reading: TokenReadingView | null;
  readonly prompt: PromptView | null;
  readonly decision: DecisionView | null;
}

export interface RunTimelineProps {
  readonly run: RunView;
  /** The run's history, or null while it is being read. */
  readonly detail: RunDetailView | null;
}

/** The timeline of one run. */
export function RunTimeline({run, detail}: RunTimelineProps): ReactElement {
  const readings = detail?.tokens ?? [];
  const prompts = detail?.prompts ?? [];
  const decisions = detail?.decisions ?? [];
  // The part of the lanes that is the time axis: what the pointer is read against.
  const axis = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);

  // Readings and prompts are recorded beside the run, and can be later than
  // the last thing that changed the run itself.
  const end = latest([
    latestInstant(run),
    ...readings.map(reading => reading.at),
    ...prompts.map(prompt => prompt.createdAt),
  ]);
  const total = Math.max(1, between(run.startedAt, end));
  const percentAt = (instant: string): number =>
    Math.min(100, (between(run.startedAt, instant) / total) * 100);

  const spans: Span[] = useMemo(
    () =>
      (run.phases ?? []).flatMap(phase => {
        if (phase.enteredAt === null) return [];
        const spent = between(phase.enteredAt, phase.leftAt ?? end);
        return [
          {
            phase,
            left: (between(run.startedAt, phase.enteredAt) / total) * 100,
            width: Math.max(MIN_BAR_PERCENT, (spent / total) * 100),
            spent,
          },
        ];
      }),
    [end, run.phases, run.startedAt, total]
  );
  const used = readings.reduce((sum, reading) => sum + reading.delta, 0);
  const peak = Math.max(1, ...readings.map(reading => reading.delta));
  const cursor = percentAt(latestInstant(run));
  const cursorPhase =
    run.phases?.find(phase => phase.id === run.phase)?.title ?? run.phase;
  const autonomous = decisions.filter(
    decision => decision.status === 'applied'
  ).length;

  const onMove = (clientX: number): void => {
    const box = axis.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0) return;
    const percent = Math.min(
      100,
      Math.max(0, ((clientX - box.left) / box.width) * 100)
    );
    // Within this share of the width, the pointer is "on" a mark.
    const near = 1.2;
    const nearest = <T,>(
      items: readonly T[],
      at: (item: T) => string
    ): T | null => {
      let best: T | null = null;
      let distance = near;
      for (const item of items) {
        const gap = Math.abs(percentAt(at(item)) - percent);
        if (gap <= distance) {
          best = item;
          distance = gap;
        }
      }
      return best;
    };
    setHover({
      percent,
      at: new Date(
        Date.parse(run.startedAt) + (percent / 100) * total
      ).toISOString(),
      phase:
        spans.find(
          span => percent >= span.left && percent <= span.left + span.width
        )?.phase.title ?? null,
      reading: nearest(readings, reading => reading.at),
      prompt: nearest(prompts, prompt => prompt.createdAt),
      decision: nearest(decisions, decision => decision.createdAt),
    });
  };

  const figure = 'text-md font-semibold text-primary tabular-nums';
  // The flag sits on whichever side of the cursor has room for it.
  const flagSide = cursor < 50 ? 'left-1.5' : 'right-1.5';

  return (
    <Section title="Timeline">
      <div role="group" aria-label="Timeline of this run" className="min-w-0">
        <dl className="flex flex-wrap gap-x-6 gap-y-2">
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-tertiary">Tokens used</dt>
            <dd
              className={figure}
              title={readings.length === 0 ? undefined : tokens(used)}
            >
              {readings.length === 0 ? '—' : shortTokens(used)}
            </dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-tertiary">Prompts</dt>
            <dd className={figure}>{prompts.length}</dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-tertiary">Decisions</dt>
            <dd className={figure}>
              {decisions.length}
              {decisions.length > 0 && (
                <span className="text-xs font-normal text-tertiary">
                  {' '}
                  · {autonomous} autonomous
                </span>
              )}
            </dd>
          </div>
        </dl>
        {/* Room above the lanes for the cursor's label. */}
        <div
          className="relative mt-6 grid cursor-crosshair gap-1.5"
          onMouseMove={event => {
            onMove(event.clientX);
          }}
          onMouseLeave={() => {
            setHover(null);
          }}
        >
          <div className={LANE} aria-label="Phases">
            <span className={LANE_LABEL}>Phases</span>
            <div className="relative h-6 rounded-sm bg-secondary">
              {spans.map(span => (
                <span
                  key={span.phase.id}
                  // A gap in the surface colour keeps neighbours apart.
                  className="absolute inset-y-0 pr-0.5"
                  style={{left: `${span.left}%`, width: `${span.width}%`}}
                  title={`${span.phase.title}: ${PHASE_WORDS[span.phase.state]}, ${duration(span.spent)}`}
                >
                  <span
                    className={cx(
                      'flex h-full items-center overflow-hidden rounded-sm border-b-[3px]',
                      SPAN_TONE[span.phase.state]
                    )}
                  >
                    {span.width >= LABEL_MIN_PERCENT && (
                      <span className="truncate px-2 text-xs font-semibold text-primary">
                        {span.phase.title}
                      </span>
                    )}
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className={LANE} aria-label="Tokens used per turn">
            <span className={LANE_LABEL}>Tokens</span>
            <div
              className={cx(
                'relative border-b border-secondary',
                readings.length === 0 ? 'min-h-14' : 'h-14'
              )}
            >
              {readings.length === 0 ? (
                <p className="py-1 text-xs text-tertiary">
                  No token readings for this run. looprig’s hooks record them at
                  each prompt and each stop; Claude Code is the harness whose
                  transcript they can read.
                </p>
              ) : (
                readings.map(reading => (
                  <span
                    key={reading.at}
                    className="absolute bottom-0 -ml-1 w-2 rounded-t-sm bg-accent"
                    style={{
                      left: `${percentAt(reading.at)}%`,
                      height: `${Math.max(6, (reading.delta / peak) * 100)}%`,
                    }}
                  />
                ))
              )}
            </div>
          </div>

          <div className={LANE} aria-label="Prompts and decisions">
            <span className={LANE_LABEL}>Events</span>
            <div className="relative h-3.5">
              {prompts.map(prompt => (
                <span
                  key={`p${prompt.id}`}
                  className={cx(
                    'absolute top-0.5 -ml-[5px] size-2.5 ring-2 ring-panel',
                    PROMPT_MARK
                  )}
                  style={{left: `${percentAt(prompt.createdAt)}%`}}
                />
              ))}
              {decisions.map(decision => (
                <span
                  key={decision.id}
                  className={cx(
                    'absolute top-0.5 -ml-[5px] size-2.5 ring-2 ring-panel',
                    DECISION_MARK,
                    DECISION_TONE[decision.status]
                  )}
                  style={{left: `${percentAt(decision.createdAt)}%`}}
                />
              ))}
            </div>
          </div>

          {/* The overlay carries the cursor across all three lanes. */}
          <div
            ref={axis}
            className="pointer-events-none absolute inset-y-0 right-0 left-14"
            aria-hidden="true"
          >
            {/* The cursor: looprig's pointer to where the run is now. */}
            <span
              className={cx(
                'absolute -inset-y-1 -ml-px w-0.5',
                run.live ? 'bg-accent' : 'bg-ink'
              )}
              style={{left: `${cursor}%`}}
            >
              {run.live && (
                <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-accent">
                  <span className="absolute inset-0 animate-ping rounded-full bg-accent" />
                </span>
              )}
              <span
                className={cx(
                  'absolute -top-5 max-w-44 truncate rounded-md px-1.5 text-xs leading-[18px] font-semibold',
                  flagSide,
                  run.live ? 'bg-accent text-on-accent' : 'bg-ink text-panel'
                )}
              >
                {run.live ? `Cursor · ${cursorPhase}` : `Ended · ${run.status}`}
              </span>
            </span>
            {hover !== null && (
              <span
                className="absolute inset-y-0 w-px bg-soft"
                style={{left: `${hover.percent}%`}}
              />
            )}
          </div>
        </div>

        <footer className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3.5 gap-y-1 text-xs text-tertiary tabular-nums sm:ml-14">
          <span>{clockTime(run.startedAt)}</span>
          <p
            className={cx(
              'order-last flex min-h-[18px] w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 sm:order-none sm:w-auto sm:flex-1',
              hover !== null && 'text-primary'
            )}
            aria-live="off"
          >
            {hover === null ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className={cx(KEY, PROMPT_MARK)} /> prompt
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className={cx(KEY, 'bg-proceed', DECISION_MARK)} />{' '}
                  decision
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className={cx(KEY, 'rounded-t-sm bg-accent')} /> tokens
                  in one turn
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-3 w-0.5 shrink-0 bg-accent" />{' '}
                  cursor
                </span>
              </>
            ) : (
              <>
                <strong className="font-semibold">{clockTime(hover.at)}</strong>
                {hover.phase !== null && <span>{hover.phase}</span>}
                {hover.reading !== null && (
                  <span>
                    +{tokens(hover.reading.delta)} tokens (
                    {tokens(hover.reading.total)} so far:{' '}
                    {shortTokens(hover.reading.input)} in,{' '}
                    {shortTokens(hover.reading.output)} out,{' '}
                    {shortTokens(hover.reading.cacheRead)} cached)
                  </span>
                )}
                {hover.prompt !== null && (
                  <span className="max-w-full truncate">
                    Prompt: {hover.prompt.text.slice(0, 120)}
                  </span>
                )}
                {hover.decision !== null && (
                  <span className="max-w-full truncate">
                    Decision: {hover.decision.question.slice(0, 80)} →{' '}
                    {hover.decision.chosen.slice(0, 60)}
                  </span>
                )}
              </>
            )}
          </p>
          <span>
            {duration(total)} · {clockTime(end)}
          </span>
        </footer>

        {readings.length > 0 && (
          <Details
            className="mt-3 sm:ml-14"
            summary="Token readings as a table"
          >
            <div className="mt-1 overflow-hidden rounded-xl ring-1 ring-secondary">
              <Table
                aria-label="Token readings"
                size="sm"
                className="min-w-160"
              >
                <TableHeader>
                  <TableHead label="Time" isRowHeader />
                  <TableHead label="Used since the last" />
                  <TableHead label="Session total" />
                  <TableHead label="In" />
                  <TableHead label="Out" />
                  <TableHead label="Cache read" />
                  <TableHead label="Cache written" />
                </TableHeader>
                <TableBody>
                  {readings.map(reading => (
                    <TableRow
                      key={reading.at}
                      id={reading.at}
                      className="h-auto tabular-nums"
                    >
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        {clockTime(reading.at)}
                      </TableCell>
                      <TableCell>{tokens(reading.delta)}</TableCell>
                      <TableCell>{tokens(reading.total)}</TableCell>
                      <TableCell>{tokens(reading.input)}</TableCell>
                      <TableCell>{tokens(reading.output)}</TableCell>
                      <TableCell>{tokens(reading.cacheRead)}</TableCell>
                      <TableCell>{tokens(reading.cacheWrite)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Details>
        )}
      </div>
    </Section>
  );
}
