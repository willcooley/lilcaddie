/**
 * Home: three things, in the order a person asks about them.
 *
 *   1. Does anything need me?   one sentence, then what is waiting, with the
 *                               command that settles each
 *   2. What is moving?          the runs agents are working on now
 *   3. What happened?           the last few runs, each as a card that says
 *                               how it ended
 *
 * Nothing else. Figures, the list of events and the workflows have pages of
 * their own; here they would be what the reader has to look past.
 *
 * The pieces other pages build with (a card, a tile, a run's phases as
 * segments, the sorting of a run table) are kept here too.
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import type {ReactElement, ReactNode} from 'react';

import type {RunView, StateView} from '../api.js';
import {Command} from './command.js';
import {between, duration, latestInstant, whereabouts} from './format.js';
import {StateIcon} from './icons.js';
import {runTitle, statusWords, whenWords} from './plain.js';
import type {Route} from './route.js';
import {shortTokens} from './timeline.js';
import {
  STANDING_ICON,
  STANDING_TONE,
  inboxOf,
  standingOf,
  type Standing,
  type WorkflowEntry,
} from './workflows.js';

/** Runs the home page shows as having ended, before it points to the rest. */
const RESULTS = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The columns the recent runs can be sorted by. */
export const SORT_KEYS = [
  'workflow',
  'status',
  'started',
  'duration',
  'tokens',
] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_NAMES: Readonly<Record<SortKey, string>> = {
  workflow: 'Workflow',
  status: 'Status',
  started: 'Started',
  duration: 'Duration',
  tokens: 'Tokens',
};

/** What a run is sorted by under each key: text, or a number. */
export function sortValue(run: RunView, key: SortKey): string | number {
  switch (key) {
    case 'workflow':
      return run.loop;
    case 'status':
      return run.status;
    case 'started':
      return Date.parse(run.startedAt);
    case 'duration':
      return between(run.startedAt, latestInstant(run));
    case 'tokens':
      // A run with no readings sorts as though it used none.
      return run.tokens ?? -1;
  }
}

/**
 * A row of small bars: the shape of a series, with no axis. It decorates a
 * figure that is written out beside it, so it carries no label of its own.
 */
function Spark({values}: {readonly values: readonly number[]}): ReactElement {
  const most = Math.max(1, ...values);
  return (
    <span className="spark" aria-hidden="true">
      {values.map((value, index) => (
        <span
          // The bars are positions in a series, never reordered.
          key={index}
          className={value === 0 ? 'is-empty' : undefined}
          style={{height: `${Math.max(8, (value / most) * 100)}%`}}
        />
      ))}
    </span>
  );
}

/** How many runs started on each of the last days, oldest first. */
export function runsPerDay(runs: readonly RunView[], days: number): number[] {
  const starts = runs.map(run => Date.parse(run.startedAt));
  // "Today" is the day of the newest run: the page has no clock of its own.
  const end = Math.max(...starts);
  const counts = new Array<number>(days).fill(0);
  if (!Number.isFinite(end)) return counts;
  const lastDay = Math.floor(end / DAY_MS);
  for (const start of starts) {
    const slot = days - 1 - (lastDay - Math.floor(start / DAY_MS));
    if (slot >= 0 && slot < days) counts[slot] = (counts[slot] ?? 0) + 1;
  }
  return counts;
}

/** A framed widget: a title, an optional aside, and its content. */
export function Card({
  title,
  aside,
  className,
  children,
}: {
  readonly title: string;
  readonly aside?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className={className === undefined ? 'card' : `card ${className}`}>
      <header className="card-head">
        <h2>{title}</h2>
        {aside !== undefined && <div className="card-aside">{aside}</div>}
      </header>
      {children}
    </section>
  );
}

/** A run's phases as a row of segments: how far it has got. */
export function Steps({run}: {readonly run: RunView}): ReactElement | null {
  const phases = run.phases ?? [];
  if (phases.length === 0) return null;
  return (
    <span
      className="steps"
      role="img"
      aria-label={`${phases.filter(phase => phase.state === 'done').length} of ${phases.length} phases passed`}
    >
      {phases.map(phase => (
        <span key={phase.id} className={`is-${phase.state}`} />
      ))}
    </span>
  );
}

export function Tile({
  label,
  value,
  note,
  standing,
  trend,
  onOpen,
}: {
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly standing?: Standing;
  /** A series whose shape is drawn beside the figure. */
  readonly trend?: readonly number[];
  readonly onOpen?: () => void;
}): ReactElement {
  const content = (
    <>
      <span className="tile-label">
        {standing !== undefined && (
          <span className={`tone-${STANDING_TONE[standing]}`}>
            <StateIcon name={STANDING_ICON[standing]} />
          </span>
        )}
        {label}
      </span>
      <span className="tile-figure">
        <span className="tile-value">{value}</span>
        {trend !== undefined && trend.some(point => point > 0) && (
          <Spark values={trend} />
        )}
      </span>
      <span className="tile-note">{note}</span>
    </>
  );
  return onOpen === undefined ? (
    <div className="tile">{content}</div>
  ) : (
    <button type="button" className="tile is-link" onClick={onOpen}>
      {content}
    </button>
  );
}

export interface OverviewProps {
  readonly state: StateView;
  readonly entries: readonly WorkflowEntry[];
  readonly go: (route: Route) => void;
}

function plural(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`;
}

/**
 * The sentence the home page opens with. It answers, in the order a person
 * asks: does anything need me, and is anything moving.
 */
export function homeSentence(
  needs: number,
  working: number,
  runs: number
): string {
  if (runs === 0) return 'Nothing has been run in this project yet.';
  const need =
    needs === 0
      ? 'Nothing needs you'
      : `${plural(needs, 'thing needs', 'things need')} you`;
  const work =
    working === 0
      ? 'no run is in progress'
      : `${plural(working, 'run is', 'runs are')} working`;
  return `${need}, and ${work}.`;
}

/** One thing waiting on a person: what it is, why, and what to run. */
function Waiting({
  tone,
  kind,
  title,
  note,
  commands,
  onOpen,
}: {
  readonly tone: 'caution' | 'danger';
  readonly kind: string;
  readonly title: string;
  readonly note: string;
  /** Each command, with the words that say what it does. */
  readonly commands: ReadonlyArray<readonly [lead: string, command: string]>;
  readonly onOpen: () => void;
}): ReactElement {
  return (
    <li className={`queue-item tone-${tone}`}>
      <span className="queue-kind">{kind}</span>
      <button type="button" className="link queue-title" onClick={onOpen}>
        {title}
      </button>
      <span className="queue-note">{note}</span>
      {commands.map(([lead, command]) => (
        <span key={command} className="queue-act">
          {lead} <Command text={command} />
        </span>
      ))}
      <button type="button" className="link card-link" onClick={onOpen}>
        See what happened
      </button>
    </li>
  );
}

/** The home page. */
export function Overview({state, entries, go}: OverviewProps): ReactElement {
  const {runs, now} = state;
  const inbox = inboxOf(state, entries);
  const working = runs.filter(run => run.live && standingOf(run) === 'running');
  const ended = runs.filter(run => !run.live);
  const first = entries[0]?.workflow.name ?? '<workflow>';
  const openRun = (run: RunView): void => {
    go({page: 'runs', run: run.id});
  };

  return (
    <main className="overview home">
      <header className="page-head">
        <div>
          <h1>{homeSentence(inbox.count, working.length, runs.length)}</h1>
          <p>
            This is {state.project}: what is waiting on you, what agents are
            working on now, and how the latest runs ended.
          </p>
        </div>
      </header>
      {state.cursor.status === 'halted' && (
        <p className="notice tone-caution page-notice">
          looprig has stopped starting new work:{' '}
          {state.cursor.reason ?? 'no reason recorded'} Nothing more will start
          until a person runs <Command text="looprig reset" />
        </p>
      )}

      {inbox.count > 0 && (
        <section className="home-part" aria-label="Waiting on you">
          <h2>
            Waiting on you <span className="count">{inbox.count}</span>
          </h2>
          <ul className="queue">
            {state.waiting.map(item => (
              <Waiting
                key={item.id}
                tone="caution"
                kind={`The agent has a question it will not settle alone, in a run of ${item.loop}`}
                title={item.question}
                note={`It would choose “${item.chosen}”.`}
                commands={[
                  ['To accept that:', `looprig approve ${item.id}`],
                  ['To refuse it:', `looprig reject ${item.id}`],
                ]}
                onOpen={() => {
                  go({page: 'runs', run: item.runId});
                }}
              />
            ))}
            {inbox.held.map(run => (
              <Waiting
                key={run.id}
                tone="caution"
                kind={`A run of ${run.loop} has stopped and is waiting for you`}
                title={runTitle(run.goal, run.loop)}
                note={run.reason ?? 'It needs a person before it can go on.'}
                commands={[
                  ['To let it continue:', `looprig approve ${run.id}`],
                ]}
                onOpen={() => {
                  openRun(run);
                }}
              />
            ))}
            {inbox.stopped.map(run => (
              <Waiting
                key={run.id}
                tone="danger"
                kind={`The last run of ${run.loop} did not finish`}
                title={runTitle(run.goal, run.loop)}
                note={run.reason ?? 'It ended without completing.'}
                commands={[
                  [
                    'To try again:',
                    `looprig start ${run.loop} --goal "<what you want done>"`,
                  ],
                ]}
                onOpen={() => {
                  openRun(run);
                }}
              />
            ))}
          </ul>
        </section>
      )}

      <section className="home-part" aria-label="Working now">
        <h2>
          Working now <span className="count">{working.length}</span>
        </h2>
        {working.length === 0 ? (
          <p className="home-empty">
            No agent is working on a run. To start one:{' '}
            <Command
              text={`looprig start ${first} --goal "<what you want done>"`}
            />
          </p>
        ) : (
          <ul className="results">
            {working.map(run => (
              <li key={run.id}>
                <button
                  type="button"
                  className="result tone-proceed"
                  onClick={() => {
                    openRun(run);
                  }}
                >
                  <span className="result-state">
                    <StateIcon name="running" />
                    {statusWords(run.status)}
                  </span>
                  <span className="result-title">
                    {runTitle(run.goal, run.loop)}
                  </span>
                  <span className="result-note">{whereabouts(run)}</span>
                  <Steps run={run} />
                  <span className="result-meta">
                    {run.loop} · started {whenWords(run.startedAt, now)}
                    {run.tokens !== null &&
                      ` · ${shortTokens(run.tokens)} tokens`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="home-part" aria-label="How the latest runs ended">
        <h2>
          How the latest runs ended
          {ended.length > 0 && (
            <button
              type="button"
              className="link card-link"
              onClick={() => {
                go({page: 'runs', run: null});
              }}
            >
              See all {runs.length}
            </button>
          )}
        </h2>
        {ended.length === 0 ? (
          <p className="home-empty">
            No run has ended yet. Each one appears here when it does, with how
            it came out.
          </p>
        ) : (
          <ul className="results">
            {ended.slice(0, RESULTS).map(run => (
              <li key={run.id}>
                <button
                  type="button"
                  className={`result tone-${RUN_STATUS_TONE[run.status] ?? 'unlit'}`}
                  title={run.goal ?? undefined}
                  onClick={() => {
                    openRun(run);
                  }}
                >
                  <span className="result-state">
                    <StateIcon name={STANDING_ICON[standingOf(run)]} />
                    {statusWords(run.status)}
                  </span>
                  <span className="result-title">
                    {runTitle(run.goal, run.loop)}
                  </span>
                  {run.status !== 'completed' && run.reason !== null && (
                    <span className="result-note">{run.reason}</span>
                  )}
                  <span className="result-meta">
                    {run.loop} · {whenWords(latestInstant(run), now)} · took{' '}
                    {duration(between(run.startedAt, latestInstant(run)))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
