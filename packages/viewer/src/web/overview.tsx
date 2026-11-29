/**
 * Home: the project on one page, in the order a person asks about it.
 *
 *   1. Does anything need me?   one sentence, then what is waiting, if any
 *   2. What is moving?          the runs working now
 *   3. What happened?           recent runs and how each ended
 *   4. The rest                 latest events, the workflows, the figures
 *
 * A figure nobody measured is left off, not shown as a dash: token use
 * appears once there is a reading.
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import {useState, type ReactElement, type ReactNode} from 'react';

import type {RunView, StateView} from '../api.js';
import {
  between,
  clockTime,
  duration,
  fullTime,
  latestInstant,
  whereabouts,
} from './format.js';
import {eventSentence, isHousekeeping} from './events.js';
import {StateIcon} from './icons.js';
import type {Route} from './route.js';
import {shortTokens, tokens} from './timeline.js';
import {
  STANDING_ICON,
  STANDING_TONE,
  STANDING_WORDS,
  inboxOf,
  standingOf,
  type Standing,
  type WorkflowEntry,
} from './workflows.js';

/** Rows a widget lists before it stops. */
const ROWS = 8;
const BARS = 6;
/** Days a trend covers, and runs a token trend covers. */
const TREND_DAYS = 14;
const TREND_RUNS = 12;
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

/** The home page. */
export function Overview({state, entries, go}: OverviewProps): ReactElement {
  const {runs} = state;
  const inbox = inboxOf(state, entries);
  const working = runs.filter(run => run.live && standingOf(run) === 'running');
  const gates = runs.flatMap(run =>
    (run.phases ?? []).flatMap(phase => phase.gates)
  );
  const passed = gates.filter(gate => gate.state === 'pass').length;
  const failed = gates.filter(gate => gate.state === 'fail').length;
  const measured = runs.filter(run => run.tokens !== null);
  const used = measured.reduce((sum, run) => sum + (run.tokens ?? 0), 0);
  const heaviest = [...measured]
    .sort((a, b) => (b.tokens ?? 0) - (a.tokens ?? 0))
    .slice(0, BARS);
  const most = Math.max(1, ...heaviest.map(run => run.tokens ?? 0));
  const [sort, setSort] = useState<{
    readonly key: SortKey;
    readonly descending: boolean;
  }>({key: 'started', descending: true});
  const sorted = [...runs].sort((a, b) => {
    const [x, y] = [sortValue(a, sort.key), sortValue(b, sort.key)];
    const order = x < y ? -1 : x > y ? 1 : 0;
    return sort.descending ? -order : order;
  });
  const newest = state.recent[0];
  // What happened lately, without looprig's own upkeep.
  const latest = state.recent
    .filter(event => !isHousekeeping(event.kind))
    .slice(0, ROWS);
  const sortHeader = (key: SortKey, numeric = false): ReactElement => (
    <th
      scope="col"
      className={numeric ? 'is-number' : undefined}
      aria-sort={
        sort.key !== key ? 'none' : sort.descending ? 'descending' : 'ascending'
      }
    >
      <button
        type="button"
        className="sort"
        onClick={() => {
          setSort({
            key,
            // A second press on the same column turns it round.
            descending: sort.key === key ? !sort.descending : numeric,
          });
        }}
      >
        {SORT_NAMES[key]}
        <span className="sort-mark" aria-hidden="true">
          {sort.key !== key ? '' : sort.descending ? '↓' : '↑'}
        </span>
      </button>
    </th>
  );
  const openRun = (run: RunView): void => {
    go({page: 'runs', run: run.id});
  };

  return (
    <main className="overview">
      <header className="page-head">
        <div>
          <h1>{homeSentence(inbox.count, working.length, runs.length)}</h1>
          <p>
            {state.project}
            {newest !== undefined &&
              ` · last activity ${fullTime(newest.createdAt)}`}
          </p>
        </div>
      </header>
      {state.cursor.status === 'halted' && (
        <p className="notice tone-caution page-notice">
          looprig has stopped starting new work:{' '}
          {state.cursor.reason ?? 'no reason recorded'} Nothing more will start
          until a person runs <code>looprig reset</code>.
        </p>
      )}

      {inbox.count > 0 && (
        <Card
          title="Waiting on you"
          aside={<span className="count">{inbox.count}</span>}
        >
          <ul className="queue">
            {state.waiting.map(item => (
              <li key={item.id}>
                <button
                  type="button"
                  className="queue-item tone-caution"
                  onClick={() => {
                    go({page: 'runs', run: item.runId});
                  }}
                >
                  <span className="queue-kind">
                    A question from the agent, in {item.loop}
                  </span>
                  <span className="queue-title">{item.question}</span>
                  <span className="queue-note">
                    The agent would choose “{item.chosen}”. To accept that, in a
                    terminal: <code>looprig approve {item.id}</code>
                  </span>
                </button>
              </li>
            ))}
            {inbox.held.map(run => (
              <li key={run.id}>
                <button
                  type="button"
                  className="queue-item tone-caution"
                  onClick={() => {
                    openRun(run);
                  }}
                >
                  <span className="queue-kind">
                    A run of {run.loop} is held for you
                  </span>
                  <span className="queue-title">
                    {run.goal ?? whereabouts(run)}
                  </span>
                  <span className="queue-note">
                    {run.reason ?? 'It is waiting for a person.'} To let it
                    continue, in a terminal:{' '}
                    <code>looprig approve {run.id}</code>
                  </span>
                </button>
              </li>
            ))}
            {inbox.stopped.map(run => (
              <li key={run.id}>
                <button
                  type="button"
                  className="queue-item tone-danger"
                  onClick={() => {
                    openRun(run);
                  }}
                >
                  <span className="queue-kind">
                    The last run of {run.loop} {run.status}
                  </span>
                  <span className="queue-title">
                    {run.goal ?? whereabouts(run)}
                  </span>
                  <span className="queue-note">
                    {run.reason ?? 'It ended without completing.'} Open it to
                    see where and why.
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card
        title="Working now"
        aside={<span className="count">{working.length}</span>}
      >
        {working.length === 0 ? (
          <p className="card-empty">
            No run is in progress. Start one with{' '}
            <code>
              looprig start {entries[0]?.workflow.name ?? '<workflow>'}
            </code>
            , or ask your agent to call <code>loop_route</code>.
          </p>
        ) : (
          <ul className="rows">
            {working.map(run => (
              <li key={run.id}>
                <button
                  type="button"
                  className="row"
                  onClick={() => {
                    openRun(run);
                  }}
                >
                  <span className={`tone-${STANDING_TONE[standingOf(run)]}`}>
                    <StateIcon name={STANDING_ICON[standingOf(run)]} />
                  </span>
                  <span className="row-main">
                    <span className="row-title">
                      {run.goal ?? 'No goal given'}
                    </span>
                    <span className="row-note">
                      A run of {run.loop} · {whereabouts(run)}
                    </span>
                    <Steps run={run} />
                  </span>
                  <span className="row-side">
                    <span>
                      {duration(between(run.startedAt, latestInstant(run)))} so
                      far
                    </span>
                    {run.tokens !== null && (
                      <span className="quiet">
                        {shortTokens(run.tokens)} tokens
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Recent runs and how they ended"
        aside={
          <>
            Showing {Math.min(ROWS, runs.length)} of {runs.length}
            <button
              type="button"
              className="link card-link"
              onClick={() => {
                go({page: 'runs', run: null});
              }}
            >
              See every run
            </button>
          </>
        }
      >
        {runs.length === 0 ? (
          <p className="card-empty">
            No workflow has been run here yet. Start one with{' '}
            <code>
              looprig start {entries[0]?.workflow.name ?? '<workflow>'}
            </code>
            .
          </p>
        ) : (
          <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th scope="col">What it set out to do</th>
                  {sortHeader('workflow')}
                  {sortHeader('status')}
                  <th scope="col">Phases</th>
                  {sortHeader('started', true)}
                  {sortHeader('duration', true)}
                  {measured.length > 0 && sortHeader('tokens', true)}
                </tr>
              </thead>
              <tbody>
                {sorted.slice(0, ROWS).map(run => (
                  <tr
                    key={run.id}
                    onClick={() => {
                      openRun(run);
                    }}
                  >
                    <th scope="row" className="is-goal">
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          openRun(run);
                        }}
                      >
                        {run.goal ?? 'No goal given'}
                      </button>
                    </th>
                    <td className="quiet">{run.loop}</td>
                    <td>
                      <span
                        className={`chip tone-${RUN_STATUS_TONE[run.status] ?? 'unlit'}`}
                      >
                        {run.status}
                      </span>
                    </td>
                    <td className="is-steps">
                      <Steps run={run} />
                    </td>
                    <td
                      className="is-number quiet"
                      title={fullTime(run.startedAt)}
                    >
                      {fullTime(run.startedAt)}
                    </td>
                    <td className="is-number">
                      {duration(between(run.startedAt, latestInstant(run)))}
                    </td>
                    {measured.length > 0 && (
                      <td className="is-number">
                        {run.tokens === null ? '—' : shortTokens(run.tokens)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Latest events"
        className="span-7"
        aside={
          <button
            type="button"
            className="link card-link"
            onClick={() => {
              go({page: 'activity'});
            }}
          >
            See the full record
          </button>
        }
      >
        {latest.length === 0 ? (
          <p className="card-empty">Nothing has been recorded yet.</p>
        ) : (
          <ol className="feed">
            {latest.map(event => (
              <li key={event.seq}>
                <span className="feed-time">{clockTime(event.createdAt)}</span>
                <span>{eventSentence(event.kind, '')}</span>
                <span className="feed-who">{event.loop ?? event.actor}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card
        title="Workflows this project defines"
        className="span-5"
        aside={<span className="count">{entries.length}</span>}
      >
        {entries.length === 0 ? (
          <p className="card-empty">
            This project defines no workflows yet. Add one with{' '}
            <code>looprig flow install &lt;name&gt;</code>.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th scope="col">Workflow</th>
                  <th scope="col">Last run</th>
                  <th scope="col" className="is-number">
                    Phases
                  </th>
                  <th scope="col" className="is-number">
                    Runs
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.slice(0, ROWS).map(entry => {
                  const open = (): void => {
                    go({
                      page: 'workflows',
                      workflow: entry.workflow.name,
                      run: null,
                    });
                  };
                  return (
                    <tr key={entry.workflow.name} onClick={open}>
                      <th scope="row">
                        <button type="button" className="link" onClick={open}>
                          {entry.workflow.name}
                        </button>
                      </th>
                      <td>
                        <span
                          className={`state tone-${STANDING_TONE[entry.standing]}`}
                        >
                          <StateIcon name={STANDING_ICON[entry.standing]} />
                          {STANDING_WORDS[entry.standing]}
                        </span>
                      </td>
                      <td className="is-number">
                        {entry.workflow.phases?.length ?? '—'}
                      </td>
                      <td className="is-number">{entry.runs.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="tiles is-four">
        <Tile
          label="Checks passed"
          value={
            passed + failed === 0
              ? '—'
              : `${Math.round((passed / (passed + failed)) * 100)}%`
          }
          note={`${passed} passed and ${failed} failed, at each run’s last check`}
        />
        <Tile
          label="Runs started"
          value={`${runs.length}`}
          note={`Over the last ${TREND_DAYS} days`}
          trend={runsPerDay(runs, TREND_DAYS)}
          onOpen={() => {
            go({page: 'runs', run: null});
          }}
        />
        {measured.length > 0 && (
          <Tile
            label="Tokens used"
            value={shortTokens(used)}
            note={`Across ${plural(measured.length, 'run')}`}
            // Oldest first, so the newest run is the bar on the right.
            trend={[...measured]
              .slice(0, TREND_RUNS)
              .reverse()
              .map(run => run.tokens ?? 0)}
          />
        )}
      </div>

      {heaviest.length > 0 && (
        <Card title="Tokens by run">
          <ul className="bars">
            {heaviest.map(run => (
              <li key={run.id}>
                <button
                  type="button"
                  className="bar-row"
                  title={`${tokens(run.tokens ?? 0)} tokens`}
                  onClick={() => {
                    openRun(run);
                  }}
                >
                  <span className="bar-name">
                    {run.loop}
                    <span className="quiet"> · {run.goal ?? run.id}</span>
                  </span>
                  <span className="bar-lane">
                    <span
                      className="bar-fill"
                      style={{width: `${((run.tokens ?? 0) / most) * 100}%`}}
                    />
                  </span>
                  <span className="bar-value">
                    {shortTokens(run.tokens ?? 0)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  );
}
