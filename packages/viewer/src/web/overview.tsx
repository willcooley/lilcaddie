/**
 * The overview: the whole project on one page, as widgets.
 *
 * It answers, in order, what a person opening the viewer wants to know: how
 * things stand (the figures), what needs them (the queue), what is moving
 * (active runs), and what has happened (recent runs, activity, token use).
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
import {StateIcon} from './icons.js';
import type {Route} from './route.js';
import {shortTokens, tokens} from './timeline.js';
import {
  STANDING_ICON,
  STANDING_TONE,
  STANDING_WORDS,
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
  /** Opens the workflows page showing only those that stand a given way. */
  readonly openStanding: (standing: Standing) => void;
}

/** The overview page. */
export function Overview({
  state,
  entries,
  go,
  openStanding,
}: OverviewProps): ReactElement {
  const {runs} = state;
  const count = (standing: Standing): number =>
    entries.filter(entry => entry.standing === standing).length;
  const live = runs.filter(run => run.live);
  const held = live.filter(run => standingOf(run) === 'waiting');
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
    go({page: 'workflows', workflow: run.loop, run: run.id});
  };

  return (
    <main className="overview">
      <header className="page-head">
        <div>
          <h1>Overview</h1>
          <p>
            {state.project}
            {newest !== undefined &&
              ` · last activity ${fullTime(newest.createdAt)}`}
          </p>
        </div>
        <dl className="system">
          <div>
            <dt>Cursor</dt>
            <dd>
              <span className={`dot is-${state.cursor.status}`} />
              {state.cursor.status}
            </dd>
          </div>
          <div>
            <dt>Epoch</dt>
            <dd>{state.cursor.epoch}</dd>
          </div>
          <div>
            <dt>Hops</dt>
            <dd>{state.cursor.hops}</dd>
          </div>
          <div>
            <dt>Ledger</dt>
            <dd>{state.head.toLocaleString()} events</dd>
          </div>
        </dl>
      </header>
      {state.cursor.status === 'halted' && (
        <p className="notice tone-caution page-notice">
          The orchestrator has halted:{' '}
          {state.cursor.reason ?? 'no reason recorded'} Nothing more will start
          until a person runs <code>looprig reset</code>.
        </p>
      )}
      <div className="tiles">
        <Tile
          label="Running"
          value={`${count('running')}`}
          note={`${live.length} run${live.length === 1 ? '' : 's'} in progress`}
          standing="running"
          onOpen={() => {
            openStanding('running');
          }}
        />
        <Tile
          label="Needs you"
          value={`${state.waiting.length + held.length}`}
          note={`${state.waiting.length} question${state.waiting.length === 1 ? '' : 's'}, ${held.length} run${held.length === 1 ? '' : 's'} held`}
          standing="waiting"
          onOpen={() => {
            openStanding('waiting');
          }}
        />
        <Tile
          label="Stopped"
          value={`${count('stopped')}`}
          note="Failed or aborted last time"
          standing="stopped"
          onOpen={() => {
            openStanding('stopped');
          }}
        />
        <Tile
          label="Gate pass rate"
          value={
            passed + failed === 0
              ? '—'
              : `${Math.round((passed / (passed + failed)) * 100)}%`
          }
          note={`${passed} passed, ${failed} failed, latest results`}
        />
        <Tile
          label="Tokens used"
          value={measured.length === 0 ? '—' : shortTokens(used)}
          note={
            measured.length === 0
              ? 'Recorded by looprig’s hooks'
              : `Across ${measured.length} run${measured.length === 1 ? '' : 's'}`
          }
          // Oldest first, so the newest run is the bar on the right.
          trend={[...measured]
            .slice(0, TREND_RUNS)
            .reverse()
            .map(run => run.tokens ?? 0)}
        />
        <Tile
          label="Runs"
          value={`${runs.length}`}
          note={`Started over the last ${TREND_DAYS} days`}
          trend={runsPerDay(runs, TREND_DAYS)}
          onOpen={() => {
            go({page: 'workflows', workflow: null, run: null});
          }}
        />
      </div>

      <Card
        title="Needs your attention"
        className="span-5"
        aside={
          <span className="count">{state.waiting.length + held.length}</span>
        }
      >
        {state.waiting.length + held.length === 0 ? (
          <p className="card-empty">
            Nothing is waiting on you. A question an agent cannot settle on its
            own, or a run that has spent its retries, appears here.
          </p>
        ) : (
          <ul className="queue">
            {state.waiting.slice(0, ROWS).map(item => (
              <li key={item.id}>
                <button
                  type="button"
                  className="queue-item tone-caution"
                  onClick={() => {
                    go({
                      page: 'workflows',
                      workflow: item.loop,
                      run: item.runId,
                    });
                  }}
                >
                  <span className="queue-kind">Question · {item.loop}</span>
                  <span className="queue-title">{item.question}</span>
                  <span className="queue-note">
                    The agent would choose “{item.chosen}”.{' '}
                    <code>looprig approve {item.id}</code>
                  </span>
                </button>
              </li>
            ))}
            {held.slice(0, ROWS).map(run => (
              <li key={run.id}>
                <button
                  type="button"
                  className="queue-item tone-caution"
                  onClick={() => {
                    openRun(run);
                  }}
                >
                  <span className="queue-kind">
                    Run {run.status} · {run.loop}
                  </span>
                  <span className="queue-title">
                    {run.goal ?? whereabouts(run)}
                  </span>
                  <span className="queue-note">
                    {run.reason ?? 'Waiting for a person.'}{' '}
                    <code>looprig approve {run.id}</code>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Active runs"
        className="span-7"
        aside={<span className="count">{live.length}</span>}
      >
        {live.length === 0 ? (
          <p className="card-empty">
            No run is in progress. Start one with{' '}
            <code>
              looprig start {entries[0]?.workflow.name ?? '<workflow>'}
            </code>
            , or ask your agent to call <code>loop_route</code>.
          </p>
        ) : (
          <ul className="rows">
            {live.slice(0, ROWS).map(run => (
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
                    <span className="row-title">{run.loop}</span>
                    <span className="row-note">
                      {run.goal ?? 'No goal given'}
                    </span>
                    <Steps run={run} />
                  </span>
                  <span className="row-side">
                    <span>{whereabouts(run)}</span>
                    <span className="quiet">
                      {duration(between(run.startedAt, latestInstant(run)))}
                      {run.tokens !== null &&
                        ` · ${shortTokens(run.tokens)} tokens`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Recent runs"
        aside={
          <>
            Showing {Math.min(ROWS, runs.length)} of {runs.length}
            <button
              type="button"
              className="link card-link"
              onClick={() => {
                go({page: 'workflows', workflow: null, run: null});
              }}
            >
              View all
            </button>
          </>
        }
      >
        {runs.length === 0 ? (
          <p className="card-empty">No workflow has been run here yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  {sortHeader('workflow')}
                  <th scope="col">Goal</th>
                  {sortHeader('status')}
                  <th scope="col">Progress</th>
                  {sortHeader('started', true)}
                  {sortHeader('duration', true)}
                  {sortHeader('tokens', true)}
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
                    <th scope="row">
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          openRun(run);
                        }}
                      >
                        {run.loop}
                      </button>
                    </th>
                    <td className="is-goal">{run.goal ?? '—'}</td>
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
                    <td className="is-number">
                      {run.tokens === null ? '—' : shortTokens(run.tokens)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Recent activity" className="span-4 is-last">
        {state.recent.length === 0 ? (
          <p className="card-empty">Nothing has been recorded yet.</p>
        ) : (
          <ol className="feed">
            {state.recent.slice(0, ROWS + 2).map(event => (
              <li key={event.seq}>
                <span className="feed-time">{clockTime(event.createdAt)}</span>
                <span className="kind">{event.kind}</span>
                <span className="feed-who">{event.loop ?? event.actor}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card title="Tokens by run" className="span-4">
        {heaviest.length === 0 ? (
          <p className="card-empty">
            No token readings yet. looprig’s hooks record them at each prompt
            and each stop, from the transcript Claude Code keeps;{' '}
            <code>looprig update</code> installs them.
          </p>
        ) : (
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
        )}
      </Card>

      <Card
        title="Workflows"
        className="span-4"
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
                  <th scope="col">State</th>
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
    </main>
  );
}
