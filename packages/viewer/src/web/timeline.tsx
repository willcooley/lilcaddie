/**
 * A run across time, at the top of its page: which phase it was in when, how
 * many tokens each turn used, when the person spoke and the agent decided,
 * and where the cursor — looprig's pointer to "where are we" — is now.
 *
 * Three lanes share one time axis. Tokens are one series on their own lane,
 * so nothing here has two scales. Hovering shows the moment under the pointer.
 */
import {useMemo, useRef, useState, type ReactElement} from 'react';

import type {
  DecisionView,
  PhaseView,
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

/** A bar narrower than this is still drawn this wide, so it can be seen. */
const MIN_BAR_PERCENT = 0.6;
/** A phase segment narrower than this has no room for its name. */
const LABEL_MIN_PERCENT = 9;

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
  const lanes = useRef<HTMLDivElement>(null);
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
    const box = lanes.current?.getBoundingClientRect();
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

  return (
    <section className="run-timeline" aria-label="Timeline of this run">
      <header className="rt-head">
        <h2>Timeline</h2>
        <dl className="rt-figures">
          <div>
            <dt>Tokens used</dt>
            <dd title={readings.length === 0 ? undefined : tokens(used)}>
              {readings.length === 0 ? '—' : shortTokens(used)}
            </dd>
          </div>
          <div>
            <dt>Prompts</dt>
            <dd>{prompts.length}</dd>
          </div>
          <div>
            <dt>Decisions</dt>
            <dd>
              {decisions.length}
              {decisions.length > 0 && (
                <span className="rt-aside"> · {autonomous} autonomous</span>
              )}
            </dd>
          </div>
        </dl>
      </header>

      <div
        ref={lanes}
        className="rt-lanes"
        onMouseMove={event => {
          onMove(event.clientX);
        }}
        onMouseLeave={() => {
          setHover(null);
        }}
      >
        <div className="rt-lane rt-phases" aria-label="Phases">
          <span className="rt-label">Phases</span>
          <div className="rt-track">
            {spans.map(span => (
              <span
                key={span.phase.id}
                className={`rt-span is-${span.phase.state}`}
                style={{left: `${span.left}%`, width: `${span.width}%`}}
                title={`${span.phase.title}: ${PHASE_WORDS[span.phase.state]}, ${duration(span.spent)}`}
              >
                {span.width >= LABEL_MIN_PERCENT && (
                  <span className="rt-span-name">{span.phase.title}</span>
                )}
              </span>
            ))}
          </div>
        </div>

        <div className="rt-lane rt-tokens" aria-label="Tokens used per turn">
          <span className="rt-label">Tokens</span>
          <div className="rt-track">
            {readings.length === 0 ? (
              <p className="rt-none">
                No token readings for this run. looprig’s hooks record them at
                each prompt and each stop; Claude Code is the harness whose
                transcript they can read.
              </p>
            ) : (
              readings.map(reading => (
                <span
                  key={reading.at}
                  className="rt-bar"
                  style={{
                    left: `${percentAt(reading.at)}%`,
                    height: `${Math.max(6, (reading.delta / peak) * 100)}%`,
                  }}
                />
              ))
            )}
          </div>
        </div>

        <div className="rt-lane rt-marks" aria-label="Prompts and decisions">
          <span className="rt-label">Events</span>
          <div className="rt-track">
            {prompts.map(prompt => (
              <span
                key={`p${prompt.id}`}
                className="rt-mark is-prompt"
                style={{left: `${percentAt(prompt.createdAt)}%`}}
              />
            ))}
            {decisions.map(decision => (
              <span
                key={decision.id}
                className={`rt-mark is-decision is-${decision.status}`}
                style={{left: `${percentAt(decision.createdAt)}%`}}
              />
            ))}
          </div>
        </div>

        <div className="rt-overlay" aria-hidden="true">
          <span
            className={run.live ? 'rt-cursor is-live' : 'rt-cursor'}
            style={{left: `${cursor}%`}}
          >
            <span className="rt-cursor-flag">
              {run.live ? `Cursor · ${cursorPhase}` : `Ended · ${run.status}`}
            </span>
          </span>
          {hover !== null && (
            <span
              className="rt-crosshair"
              style={{left: `${hover.percent}%`}}
            />
          )}
        </div>
      </div>

      <footer className="rt-foot">
        <span>{clockTime(run.startedAt)}</span>
        <p className="rt-readout" aria-live="off">
          {hover === null ? (
            <>
              <span className="rt-key is-prompt" /> prompt
              <span className="rt-key is-decision" /> decision
              <span className="rt-key is-bar" /> tokens in one turn
              <span className="rt-key is-cursor" /> cursor
            </>
          ) : (
            <>
              <strong>{clockTime(hover.at)}</strong>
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
                <span className="rt-quote">
                  Prompt: {hover.prompt.text.slice(0, 120)}
                </span>
              )}
              {hover.decision !== null && (
                <span className="rt-quote">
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
        <details className="rt-table">
          <summary>Token readings as a table</summary>
          <table className="log">
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Used since the last</th>
                <th scope="col">Session total</th>
                <th scope="col">In</th>
                <th scope="col">Out</th>
                <th scope="col">Cache read</th>
                <th scope="col">Cache written</th>
              </tr>
            </thead>
            <tbody>
              {readings.map(reading => (
                <tr key={reading.at}>
                  <td className="time">{clockTime(reading.at)}</td>
                  <td>{tokens(reading.delta)}</td>
                  <td>{tokens(reading.total)}</td>
                  <td>{tokens(reading.input)}</td>
                  <td>{tokens(reading.output)}</td>
                  <td>{tokens(reading.cacheRead)}</td>
                  <td>{tokens(reading.cacheWrite)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}
