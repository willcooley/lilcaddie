/**
 * The pages that list one kind of thing across the whole project.
 *
 *   Inbox       what is waiting on a person, grouped by what to do about it
 *   Runs        every run
 *   Decisions   the questions agents raised, and how each was answered
 *   Prompts     what people typed
 *   Activity    ledger events and tool calls
 *   Usage       tokens
 *
 * They share one frame: a heading that says what the page is for, a toolbar
 * that searches and narrows by category, and the list.
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import {useState, type ReactElement, type ReactNode} from 'react';

import type {RecordsView, RunView, StateView} from '../api.js';
import {
  between,
  clockTime,
  duration,
  fullTime,
  latestInstant,
  whereabouts,
} from './format.js';
import {eventSentence, isHousekeeping} from './events.js';
import {Decisions, Payload} from './history.js';
import {SearchIcon} from './icons.js';
import {
  Card,
  SORT_KEYS,
  SORT_NAMES,
  Steps,
  Tile,
  sortValue,
  type SortKey,
} from './overview.js';
import type {Route} from './route.js';
import {shortTokens, tokens} from './timeline.js';
import {
  STANDINGS,
  STANDING_WORDS,
  inboxOf,
  matches,
  standingOf,
  type Standing,
  type WorkflowEntry,
} from './workflows.js';

type Go = (route: Route) => void;

/** One choice in a row of category filters. */
interface Choice<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly count: number;
}

/** A row of categories; choosing one narrows the list to it. */
function Chips<T extends string>({
  label,
  name,
  choices,
  total: given,
  value,
  onChange,
}: {
  readonly label: string;
  readonly choices: ReadonlyArray<Choice<T>>;
  /** What the categories are, in a word, shown before them. */
  readonly name: string;
  /** How many there are in all, where the categories overlap. */
  readonly total?: number;
  /** The category chosen, or null for all of them. */
  readonly value: T | null;
  readonly onChange: (value: T | null) => void;
}): ReactElement {
  const total = given ?? choices.reduce((sum, choice) => sum + choice.count, 0);
  return (
    <div className="chips" role="group" aria-label={label}>
      <span className="chips-name">{name}</span>
      <button
        type="button"
        className={value === null ? 'chip-button is-on' : 'chip-button'}
        aria-pressed={value === null}
        onClick={() => {
          onChange(null);
        }}
      >
        All <span className="count">{total}</span>
      </button>
      {choices
        .filter(choice => choice.count > 0)
        .map(choice => (
          <button
            key={choice.value}
            type="button"
            className={
              value === choice.value ? 'chip-button is-on' : 'chip-button'
            }
            aria-pressed={value === choice.value}
            onClick={() => {
              onChange(value === choice.value ? null : choice.value);
            }}
          >
            {choice.label} <span className="count">{choice.count}</span>
          </button>
        ))}
    </div>
  );
}

function Search({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <label className="search page-search">
      <SearchIcon />
      <input
        type="search"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={event => {
          onChange(event.target.value);
        }}
      />
    </label>
  );
}

/** The frame every list page sits in. */
export function PageFrame({
  title,
  lead,
  toolbar,
  children,
}: {
  readonly title: string;
  /** One sentence: what the page is for. */
  readonly lead: string;
  readonly toolbar?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <main className="list-page">
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          <p>{lead}</p>
        </div>
      </header>
      {toolbar !== undefined && <div className="toolbar">{toolbar}</div>}
      {children}
    </main>
  );
}

/** A command to run in a terminal, with a button that copies it. */
export function Command({text}: {readonly text: string}): ReactElement {
  const [copied, setCopied] = useState(false);
  return (
    <span className="command">
      <code>{text}</code>
      <button
        type="button"
        className="copy"
        onClick={() => {
          // Where the clipboard is not allowed, the command is still on
          // screen to select by hand.
          void navigator.clipboard
            .writeText(text)
            .then(() => {
              setCopied(true);
            })
            .catch(() => {
              setCopied(false);
            });
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}

/** A link to where a record came from: its workflow, opened at its run. */
function Origin({
  loop,
  runId,
  go,
}: {
  readonly loop: string | null;
  readonly runId: string | null;
  readonly go: Go;
}): ReactElement {
  if (loop === null) return <span className="quiet">No run</span>;
  return (
    <button
      type="button"
      className="link"
      onClick={() => {
        go(
          runId === null
            ? {page: 'workflows', workflow: loop, run: null}
            : {page: 'runs', run: runId}
        );
      }}
    >
      {loop}
    </button>
  );
}

// ----------------------------------------------------------------- inbox

/** One thing waiting on a person. */
function InboxItem({
  kind,
  title,
  note,
  commands,
  onOpen,
}: {
  readonly kind: string;
  readonly title: string;
  readonly note: string;
  /** What to type, the usual choice first. */
  readonly commands: readonly string[];
  readonly onOpen: () => void;
}): ReactElement {
  return (
    <li className="inbox-item">
      <div className="inbox-text">
        <p className="inbox-kind">{kind}</p>
        <h3>{title}</h3>
        <p className="quiet">{note}</p>
      </div>
      <div className="inbox-actions">
        {commands.map(command => (
          <Command key={command} text={command} />
        ))}
        <button type="button" className="button" onClick={onOpen}>
          Open the run
        </button>
      </div>
    </li>
  );
}

/** The inbox: everything waiting on a person, by what to do about it. */
export function InboxPage({
  state,
  entries,
  go,
}: {
  readonly state: StateView;
  readonly entries: readonly WorkflowEntry[];
  readonly go: Go;
}): ReactElement {
  const {held, stopped, count} = inboxOf(state, entries);
  const openRun = (run: RunView) => (): void => {
    go({page: 'runs', run: run.id});
  };
  const nothing = count === 0;
  return (
    <PageFrame
      title="Inbox"
      lead="What is waiting on you, grouped by what to do about it. The viewer is read-only: each item gives the command to run in a terminal."
    >
      {nothing && (
        <Card title="Nothing is waiting on you">
          <p className="card-empty">
            A question an agent cannot settle on its own, a run that is paused
            or has spent its retries, and a workflow whose last run stopped all
            appear here.
          </p>
        </Card>
      )}
      {state.waiting.length > 0 && (
        <Card
          title="Approve or reject a decision"
          aside={<span className="count">{state.waiting.length}</span>}
        >
          <ul className="inbox">
            {state.waiting.map(item => (
              <InboxItem
                key={item.id}
                kind={`${item.loop} · asked ${fullTime(item.createdAt)}`}
                title={item.question}
                note={`The agent would choose “${item.chosen}”. Held because: ${item.rule}.`}
                commands={[
                  `looprig approve ${item.id}`,
                  `looprig reject ${item.id}`,
                ]}
                onOpen={() => {
                  go({page: 'runs', run: item.runId});
                }}
              />
            ))}
          </ul>
        </Card>
      )}
      {held.length > 0 && (
        <Card
          title="Unblock a run"
          aside={<span className="count">{held.length}</span>}
        >
          <ul className="inbox">
            {held.map(run => (
              <InboxItem
                key={run.id}
                kind={`${run.loop} · ${run.status} at ${whereabouts(run)}`}
                title={run.goal ?? 'No goal given'}
                note={run.reason ?? 'Waiting for a person.'}
                commands={[
                  run.status === 'paused'
                    ? 'looprig resume'
                    : `looprig approve ${run.id}`,
                  `looprig abort ${run.id}`,
                ]}
                onOpen={openRun(run)}
              />
            ))}
          </ul>
        </Card>
      )}
      {stopped.length > 0 && (
        <Card
          title="Look at a run that stopped"
          aside={<span className="count">{stopped.length}</span>}
        >
          <ul className="inbox">
            {stopped.map(run => (
              <InboxItem
                key={run.id}
                kind={`${run.loop} · ${run.status} at ${whereabouts(run)}`}
                title={run.goal ?? 'No goal given'}
                note={run.reason ?? 'It ended without completing.'}
                commands={[`looprig start ${run.loop}`]}
                onOpen={openRun(run)}
              />
            ))}
          </ul>
        </Card>
      )}
    </PageFrame>
  );
}

// ------------------------------------------------------------------ runs

/** The standings a run can have; a run is never "not run". */
const RUN_STANDINGS = STANDINGS.filter(standing => standing !== 'idle');

/** Every run, sortable, narrowed by state, workflow and search. */
export function RunsPage({
  state,
  go,
}: {
  readonly state: StateView;
  readonly go: Go;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [standing, setStanding] = useState<Standing | null>(null);
  const [workflow, setWorkflow] = useState<string | null>(null);
  const [sort, setSort] = useState<{
    readonly key: SortKey;
    readonly descending: boolean;
  }>({key: 'started', descending: true});
  const searched = state.runs.filter(run =>
    matches(`${run.loop} ${run.goal ?? ''} ${run.id} ${run.status}`, query)
  );
  const shown = searched
    .filter(run => standing === null || standingOf(run) === standing)
    .filter(run => workflow === null || run.loop === workflow)
    .sort((a, b) => {
      const [x, y] = [sortValue(a, sort.key), sortValue(b, sort.key)];
      const order = x < y ? -1 : x > y ? 1 : 0;
      return sort.descending ? -order : order;
    });
  const loops = [...new Set(state.runs.map(run => run.loop))].sort();
  const numeric: ReadonlySet<SortKey> = new Set([
    'started',
    'duration',
    'tokens',
  ]);
  return (
    <PageFrame
      title="Runs"
      lead="Every run of every workflow. Select a row to open the run."
      toolbar={
        <>
          <Search
            label="Search runs by workflow, goal or id"
            value={query}
            onChange={setQuery}
          />
          <Chips
            label="Filter by state"
            name="State"
            value={standing}
            onChange={setStanding}
            choices={RUN_STANDINGS.map(name => ({
              value: name,
              label: STANDING_WORDS[name],
              count: searched.filter(run => standingOf(run) === name).length,
            }))}
          />
          <Chips
            label="Filter by workflow"
            name="Workflow"
            value={workflow}
            onChange={setWorkflow}
            choices={loops.map(name => ({
              value: name,
              label: name,
              count: searched.filter(run => run.loop === name).length,
            }))}
          />
        </>
      }
    >
      <Card
        title="Runs"
        aside={`Showing ${shown.length} of ${state.runs.length}`}
      >
        {shown.length === 0 ? (
          <p className="card-empty">
            {state.runs.length === 0
              ? 'No workflow has been run here yet. Start one with `looprig start <workflow>`.'
              : 'No run matches. Clear the search or a filter to see more.'}
          </p>
        ) : (
          <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  {SORT_KEYS.map(key => (
                    <th
                      key={key}
                      scope="col"
                      className={numeric.has(key) ? 'is-number' : undefined}
                      aria-sort={
                        sort.key !== key
                          ? 'none'
                          : sort.descending
                            ? 'descending'
                            : 'ascending'
                      }
                    >
                      <button
                        type="button"
                        className="sort"
                        onClick={() => {
                          setSort({
                            key,
                            descending:
                              sort.key === key
                                ? !sort.descending
                                : numeric.has(key),
                          });
                        }}
                      >
                        {SORT_NAMES[key]}
                        <span className="sort-mark" aria-hidden="true">
                          {sort.key !== key ? '' : sort.descending ? '↓' : '↑'}
                        </span>
                      </button>
                    </th>
                  ))}
                  <th scope="col">Goal</th>
                  <th scope="col">Progress</th>
                  <th scope="col" className="is-number">
                    Questions
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map(run => {
                  const open = (): void => {
                    go({page: 'runs', run: run.id});
                  };
                  return (
                    <tr key={run.id} onClick={open}>
                      <th scope="row">
                        <button type="button" className="link" onClick={open}>
                          {run.loop}
                        </button>
                      </th>
                      <td>
                        <span
                          className={`chip tone-${RUN_STATUS_TONE[run.status] ?? 'unlit'}`}
                        >
                          {run.status}
                        </span>
                      </td>
                      <td className="is-number quiet">
                        {fullTime(run.startedAt)}
                      </td>
                      <td className="is-number">
                        {duration(between(run.startedAt, latestInstant(run)))}
                      </td>
                      <td className="is-number">
                        {run.tokens === null ? '—' : shortTokens(run.tokens)}
                      </td>
                      <td className="is-goal">{run.goal ?? '—'}</td>
                      <td className="is-steps">
                        <Steps run={run} />
                      </td>
                      <td className="is-number">
                        {run.questionsWaiting > 0
                          ? `${run.questions} · ${run.questionsWaiting} waiting`
                          : run.questions}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </PageFrame>
  );
}

// ------------------------------------------------------------- decisions

const DECISION_WORDS = {
  applied: 'Answered autonomously',
  'pending-approval': 'Waiting for you',
  approved: 'Approved',
  rejected: 'Rejected',
} as const;
type DecisionStatus = keyof typeof DECISION_WORDS;
const DECISION_ORDER: readonly DecisionStatus[] = [
  'pending-approval',
  'applied',
  'approved',
  'rejected',
];

/** Every question agents raised, by how it was answered. */
export function DecisionsPage({
  records,
  go,
}: {
  readonly records: RecordsView;
  readonly go: Go;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<DecisionStatus | null>(null);
  const searched = records.decisions.filter(decision =>
    matches(
      `${decision.question} ${decision.chosen} ${decision.options.join(' ')} ${decision.rationale} ${decision.loop ?? ''}`,
      query
    )
  );
  const shown = searched.filter(
    decision => status === null || decision.status === status
  );
  return (
    <PageFrame
      title="Decisions"
      lead="The questions agents raised while working: what each asked, what it chose, and whether that took effect on its own or waited for a person."
      toolbar={
        <>
          <Search
            label="Search questions, answers and reasons"
            value={query}
            onChange={setQuery}
          />
          <Chips
            label="Filter by how it was answered"
            name="Answer"
            value={status}
            onChange={setStatus}
            choices={DECISION_ORDER.map(name => ({
              value: name,
              label: DECISION_WORDS[name],
              count: searched.filter(decision => decision.status === name)
                .length,
            }))}
          />
        </>
      }
    >
      {shown.length === 0 ? (
        <Card title="Decisions">
          <p className="card-empty">
            {records.decisions.length === 0
              ? 'No agent has raised a question yet. When one has a choice to make it records it with decision_record: a confident, cheap-to-undo choice takes effect at once, and anything else waits for you.'
              : 'No decision matches. Clear the search or the filter to see more.'}
          </p>
        </Card>
      ) : (
        // Already newest first; the component turns its list round.
        <Decisions decisions={[...shown].reverse()} go={go} />
      )}
    </PageFrame>
  );
}

// --------------------------------------------------------------- prompts

/** Everything typed into a harness, across the project. */
export function PromptsPage({
  records,
  go,
}: {
  readonly records: RecordsView;
  readonly go: Go;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [workflow, setWorkflow] = useState<string | null>(null);
  const NONE = 'No run';
  const searched = records.prompts.filter(prompt =>
    matches(`${prompt.text} ${prompt.loop ?? ''}`, query)
  );
  const shown = searched.filter(
    prompt => workflow === null || (prompt.loop ?? NONE) === workflow
  );
  const groups = [
    ...new Set(records.prompts.map(prompt => prompt.loop ?? NONE)),
  ].sort();
  return (
    <PageFrame
      title="Prompts"
      lead="What people typed into a harness, newest first. Recorded by looprig’s prompt hook, cut to 1,500 characters."
      toolbar={
        <>
          <Search label="Search prompts" value={query} onChange={setQuery} />
          <Chips
            label="Filter by workflow"
            name="Workflow"
            value={workflow}
            onChange={setWorkflow}
            choices={groups.map(name => ({
              value: name,
              label: name,
              count: searched.filter(prompt => (prompt.loop ?? NONE) === name)
                .length,
            }))}
          />
        </>
      }
    >
      <Card
        title="Prompts"
        aside={`Showing ${shown.length} of ${records.prompts.length}`}
      >
        {shown.length === 0 ? (
          <p className="card-empty">
            {records.prompts.length === 0
              ? 'No prompts have been recorded. looprig’s prompt hook records them; `looprig update` installs it, and a person has to run that.'
              : 'No prompt matches. Clear the search or the filter to see more.'}
          </p>
        ) : (
          <ol className="record-list">
            {shown.map(prompt => (
              <li key={prompt.id}>
                <p className="record-meta">
                  <span title={fullTime(prompt.createdAt)}>
                    {fullTime(prompt.createdAt)}
                  </span>
                  <Origin loop={prompt.loop} runId={prompt.runId} go={go} />
                  <span>{prompt.actor}</span>
                  {prompt.chars > prompt.text.length && (
                    <span>
                      first {prompt.text.length} of {prompt.chars} characters
                    </span>
                  )}
                </p>
                <p className="prompt-text">{prompt.text}</p>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </PageFrame>
  );
}

// -------------------------------------------------------------- activity

const ACTIVITY_KINDS = ['ledger', 'calls'] as const;
type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** Ledger events and tool calls across the project, by category. */
export function ActivityPage({
  records,
  go,
}: {
  readonly records: RecordsView;
  readonly go: Go;
}): ReactElement {
  const [kind, setKind] = useState<ActivityKind>('ledger');
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  // looprig's own upkeep is in the ledger, and out of the way until asked for.
  const [upkeep, setUpkeep] = useState(false);
  const hidden = records.events.filter(event =>
    isHousekeeping(event.kind)
  ).length;
  // An event's family is the part of its kind before the dot: run, gates, …
  const familyOf = (name: string): string => name.split('.')[0] ?? name;
  const events = records.events.filter(
    event =>
      (upkeep || !isHousekeeping(event.kind)) &&
      matches(
        `${eventSentence(event.kind, event.payload)} ${event.kind} ${event.actor} ${event.payload} ${event.loop ?? ''}`,
        query
      )
  );
  const calls = records.calls.filter(call =>
    matches(
      `${call.name} ${call.source} ${call.args} ${call.errorMessage ?? ''} ${call.loop ?? ''}`,
      query
    )
  );
  const FAILED = 'failed';
  const shownEvents = events.filter(
    event => family === null || familyOf(event.kind) === family
  );
  const shownCalls = calls.filter(
    call =>
      source === null || (source === FAILED ? !call.ok : call.source === source)
  );
  return (
    <PageFrame
      title="Activity"
      lead="What happened across every run, newest first, in words; each row opens to the fields looprig recorded."
      toolbar={
        <>
          <div className="segments" role="tablist" aria-label="Kind of record">
            {ACTIVITY_KINDS.map(name => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={kind === name}
                className={kind === name ? 'segment is-on' : 'segment'}
                onClick={() => {
                  setKind(name);
                }}
              >
                {name === 'ledger' ? 'What happened' : 'Tool calls'}
                <span className="count">
                  {name === 'ledger' ? events.length : calls.length}
                </span>
              </button>
            ))}
          </div>
          <Search
            label={
              kind === 'ledger' ? 'Search what happened' : 'Search tool calls'
            }
            value={query}
            onChange={setQuery}
          />
          {kind === 'ledger' && hidden > 0 && (
            <button
              type="button"
              className={upkeep ? 'chip-button is-on' : 'chip-button'}
              aria-pressed={upkeep}
              title="Code map refreshes, the orchestrator’s position, and logged tool calls"
              onClick={() => {
                setUpkeep(!upkeep);
              }}
            >
              Include looprig’s own upkeep{' '}
              <span className="count">{hidden}</span>
            </button>
          )}
          {kind === 'ledger' ? (
            <Chips
              label="Filter by what the event is about"
              name="About"
              value={family}
              onChange={setFamily}
              choices={[...new Set(events.map(event => familyOf(event.kind)))]
                .sort()
                .map(name => ({
                  value: name,
                  label: name,
                  count: events.filter(event => familyOf(event.kind) === name)
                    .length,
                }))}
            />
          ) : (
            <Chips
              label="Filter by where the call came from"
              name="From"
              total={calls.length}
              value={source}
              onChange={setSource}
              choices={[
                ...[...new Set(calls.map(call => call.source))]
                  .sort()
                  .map(name => ({
                    value: name,
                    label: name,
                    count: calls.filter(call => call.source === name).length,
                  })),
                {
                  value: FAILED,
                  label: 'Failed',
                  count: calls.filter(call => !call.ok).length,
                },
              ]}
            />
          )}
        </>
      }
    >
      <Card
        title={kind === 'ledger' ? 'What happened' : 'Tool calls'}
        aside={`Showing ${kind === 'ledger' ? shownEvents.length : shownCalls.length}`}
      >
        {(kind === 'ledger' ? shownEvents.length : shownCalls.length) === 0 ? (
          <p className="card-empty">
            Nothing matches. Clear the search or the filter to see more.
          </p>
        ) : (
          <div className="table-wrap">
            {kind === 'ledger' ? (
              <table className="grid is-records">
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">What happened</th>
                    <th scope="col">Run of</th>
                    <th scope="col">By</th>
                    <th scope="col" className="is-number">
                      Ledger no.
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shownEvents.map(event => (
                    <tr key={event.seq}>
                      <td className="quiet" title={fullTime(event.createdAt)}>
                        {fullTime(event.createdAt)}
                      </td>
                      <td className="payload">
                        <details className="happened">
                          <summary>
                            {eventSentence(event.kind, event.payload)}
                          </summary>
                          <p>
                            <span className="kind">{event.kind}</span>
                          </p>
                          <Payload text={event.payload} />
                        </details>
                      </td>
                      <td>
                        <Origin loop={event.loop} runId={event.runId} go={go} />
                      </td>
                      <td className="quiet">{event.actor}</td>
                      <td className="is-number quiet">{event.seq}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="grid is-records">
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Call</th>
                    <th scope="col">Workflow</th>
                    <th scope="col">From</th>
                    <th scope="col">Result</th>
                    <th scope="col">With</th>
                  </tr>
                </thead>
                <tbody>
                  {shownCalls.map(call => (
                    <tr key={call.id}>
                      <td className="quiet" title={fullTime(call.createdAt)}>
                        {clockTime(call.createdAt)}
                      </td>
                      <td>
                        <span className={call.ok ? 'kind' : 'kind tone-danger'}>
                          {call.name}
                        </span>
                      </td>
                      <td>
                        <Origin loop={call.loop} runId={call.runId} go={go} />
                      </td>
                      <td className="quiet">{call.source}</td>
                      <td className={call.ok ? 'quiet' : 'is-failure'}>
                        {call.ok
                          ? `${call.durationMs} ms`
                          : (call.errorMessage ?? 'Failed.')}
                      </td>
                      <td className="payload">
                        <Payload text={call.args} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Card>
    </PageFrame>
  );
}

// ----------------------------------------------------------------- usage

/** A horizontal bar per row: one series, the value written beside it. */
function Bars({
  rows,
  onOpen,
}: {
  readonly rows: ReadonlyArray<{
    readonly key: string;
    readonly name: string;
    readonly note: string;
    readonly value: number;
  }>;
  readonly onOpen: (key: string) => void;
}): ReactElement {
  const most = Math.max(1, ...rows.map(row => row.value));
  return (
    <ul className="bars">
      {rows.map(row => (
        <li key={row.key}>
          <button
            type="button"
            className="bar-row"
            title={`${tokens(row.value)} tokens`}
            onClick={() => {
              onOpen(row.key);
            }}
          >
            <span className="bar-name">
              {row.name}
              {row.note !== '' && <span className="quiet"> · {row.note}</span>}
            </span>
            <span className="bar-lane">
              <span
                className="bar-fill"
                style={{width: `${(row.value / most) * 100}%`}}
              />
            </span>
            <span className="bar-value">{shortTokens(row.value)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Token use: in total, by workflow, by run, and reading by reading. */
export function UsagePage({
  state,
  records,
  go,
}: {
  readonly state: StateView;
  readonly records: RecordsView;
  readonly go: Go;
}): ReactElement {
  const measured = state.runs.filter(run => run.tokens !== null);
  const used = measured.reduce((sum, run) => sum + (run.tokens ?? 0), 0);
  const byWorkflow = new Map<string, number>();
  for (const run of measured) {
    byWorkflow.set(
      run.loop,
      (byWorkflow.get(run.loop) ?? 0) + (run.tokens ?? 0)
    );
  }
  const heaviest = [...measured].sort(
    (a, b) => (b.tokens ?? 0) - (a.tokens ?? 0)
  );
  const nothing = records.tokens.length === 0;
  return (
    <PageFrame
      title="Usage"
      lead="Tokens used, read from the transcript the harness keeps. Only runs made with looprig’s hooks in Claude Code are measured."
    >
      <div className="tiles is-four">
        <Tile
          label="Tokens used"
          value={nothing ? '—' : shortTokens(used)}
          note={nothing ? 'No readings yet' : `${tokens(used)} in all`}
        />
        <Tile
          label="Runs measured"
          value={`${measured.length}`}
          note={`of ${state.runs.length} runs`}
        />
        <Tile
          label="Average per run"
          value={
            measured.length === 0
              ? '—'
              : shortTokens(Math.round(used / measured.length))
          }
          note="Across measured runs"
        />
        <Tile
          label="Heaviest run"
          value={
            heaviest[0] === undefined
              ? '—'
              : shortTokens(heaviest[0].tokens ?? 0)
          }
          note={heaviest[0]?.loop ?? 'None measured'}
        />
      </div>
      {nothing ? (
        <Card title="No token readings yet">
          <p className="card-empty">
            looprig does not sit between the agent and its model, so it reads
            token counts from the transcript Claude Code keeps, at each prompt
            and each stop. <code>looprig update</code> installs the hooks that
            do it; a person has to run that.
          </p>
        </Card>
      ) : (
        <>
          <Card title="By workflow" className="span-5">
            <Bars
              rows={[...byWorkflow]
                .sort((a, b) => b[1] - a[1])
                .map(([name, value]) => ({key: name, name, note: '', value}))}
              onOpen={name => {
                go({page: 'workflows', workflow: name, run: null});
              }}
            />
          </Card>
          <Card title="By run" className="span-7">
            <Bars
              rows={heaviest.slice(0, 10).map(run => ({
                key: run.id,
                name: run.loop,
                note: run.goal ?? run.id,
                value: run.tokens ?? 0,
              }))}
              onOpen={id => {
                const run = heaviest.find(found => found.id === id);
                if (run !== undefined) {
                  go({page: 'runs', run: run.id});
                }
              }}
            />
          </Card>
          <Card
            title="Readings"
            aside={`${records.tokens.length} newest first`}
          >
            <div className="table-wrap">
              <table className="grid is-records">
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Workflow</th>
                    <th scope="col" className="is-number">
                      Used since the last
                    </th>
                    <th scope="col" className="is-number">
                      Session total
                    </th>
                    <th scope="col" className="is-number">
                      In
                    </th>
                    <th scope="col" className="is-number">
                      Out
                    </th>
                    <th scope="col" className="is-number">
                      Cache read
                    </th>
                    <th scope="col" className="is-number">
                      Cache written
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {records.tokens.map(reading => (
                    <tr key={reading.at}>
                      <td className="quiet">{fullTime(reading.at)}</td>
                      <td>
                        <Origin
                          loop={reading.loop}
                          runId={reading.runId}
                          go={go}
                        />
                      </td>
                      <td className="is-number">{tokens(reading.delta)}</td>
                      <td className="is-number">{tokens(reading.total)}</td>
                      <td className="is-number">{tokens(reading.input)}</td>
                      <td className="is-number">{tokens(reading.output)}</td>
                      <td className="is-number">{tokens(reading.cacheRead)}</td>
                      <td className="is-number">
                        {tokens(reading.cacheWrite)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </PageFrame>
  );
}
