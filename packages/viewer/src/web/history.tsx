/**
 * What happened in a run, four ways: the questions the agent raised and how
 * each was answered, what the person typed, the ledger events, and the tool
 * calls.
 */
import type {Route} from './route.js';
import type {Tone} from '@looprig/shared/theme';
import {useState, type ReactElement} from 'react';

import type {
  ActivityView,
  DecisionView,
  EventView,
  PromptView,
  RunDetailView,
} from '../api.js';
import {eventSentence} from './events.js';
import {clockTime, fullTime} from './format.js';
import {matches} from './workflows.js';

const TABS = ['decisions', 'prompts', 'ledger', 'activity'] as const;
type Tab = (typeof TABS)[number];

const TAB_NAMES: Readonly<Record<Tab, string>> = {
  decisions: 'Decisions',
  prompts: 'Prompts',
  ledger: 'Ledger',
  activity: 'Tool calls',
};

/** Fields of a payload shown as chips before the rest is left out. */
const FIELDS_SHOWN = 5;
const FIELD_CHARS = 90;

/** The tone of an event, by its kind; most carry none. */
function eventTone(kind: string): Tone | null {
  if (kind === 'run.completed') return 'proceed';
  if (kind === 'run.failed' || kind === 'run.aborted') return 'danger';
  if (
    kind === 'run.escalated' ||
    kind === 'run.paused' ||
    kind.startsWith('decision.') ||
    kind.startsWith('approval.')
  ) {
    return 'caution';
  }
  return null;
}

/** How a decision was settled, in words and in tone. */
const SETTLED: Readonly<
  Record<DecisionView['status'], {readonly words: string; readonly tone: Tone}>
> = {
  applied: {words: 'Answered autonomously', tone: 'proceed'},
  'pending-approval': {words: 'Waiting for you', tone: 'caution'},
  approved: {words: 'Approved by a person', tone: 'proceed'},
  rejected: {words: 'Rejected by a person', tone: 'danger'},
};

/**
 * A recorded payload as `name: value` pairs, when it is an object; otherwise
 * as the text it is. Long payloads arrive cut short and no longer parse, and
 * are shown as they came.
 */
export function Payload({text}: {readonly text: string}): ReactElement {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Cut short by the server, or not JSON: shown as text, below.
    parsed = undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return <code className="raw">{text}</code>;
  }
  const fields = Object.entries(parsed as Record<string, unknown>).filter(
    ([, value]) => value !== null
  );
  if (fields.length === 0) return <span className="none">—</span>;
  return (
    <span className="fields">
      {fields.slice(0, FIELDS_SHOWN).map(([name, value]) => {
        const shown = typeof value === 'string' ? value : JSON.stringify(value);
        return (
          <span key={name} className="field" title={shown}>
            <span className="field-name">{name}</span>
            {shown.length > FIELD_CHARS
              ? `${shown.slice(0, FIELD_CHARS)}…`
              : shown}
          </span>
        );
      })}
      {fields.length > FIELDS_SHOWN && (
        <span className="none">+{fields.length - FIELDS_SHOWN} more</span>
      )}
    </span>
  );
}

export function Decisions({
  decisions,
  go,
}: {
  readonly decisions: readonly DecisionView[];
  /** Given where decisions of many runs are listed: each then links to its own. */
  readonly go?: (route: Route) => void;
}): ReactElement {
  const autonomous = decisions.filter(
    decision => decision.status === 'applied'
  ).length;
  const waiting = decisions.filter(
    decision => decision.status === 'pending-approval'
  ).length;
  return (
    <>
      <p className="tab-summary">
        {decisions.length} question{decisions.length === 1 ? '' : 's'} raised:{' '}
        {autonomous} answered autonomously
        {waiting > 0 && `, ${waiting} waiting for you`}.
      </p>
      <ol className="decisions">
        {/* Newest first: what is waiting is usually the latest. */}
        {[...decisions].reverse().map(decision => {
          const settled = SETTLED[decision.status];
          const options =
            decision.options.length > 0 ? decision.options : [decision.chosen];
          return (
            <li key={decision.id} className={`decision tone-${settled.tone}`}>
              <header>
                <span className="chip">{settled.words}</span>
                <span className="quiet">
                  {go === undefined
                    ? clockTime(decision.createdAt)
                    : fullTime(decision.createdAt)}
                  {decision.phase !== null && ` · in ${decision.phase}`}
                </span>
                {go !== undefined && decision.loop !== null && (
                  <button
                    type="button"
                    className="link decision-origin"
                    onClick={() => {
                      go(
                        decision.runId === null
                          ? {
                              page: 'workflows',
                              workflow: decision.loop,
                              run: null,
                            }
                          : {page: 'runs', run: decision.runId}
                      );
                    }}
                  >
                    {decision.loop}
                  </button>
                )}
              </header>
              <h3>{decision.question}</h3>
              <ul className="options" aria-label="Answers considered">
                {options.map(option => (
                  <li
                    key={option}
                    className={
                      option === decision.chosen ? 'is-chosen' : undefined
                    }
                  >
                    {option === decision.chosen && (
                      <span className="visually-hidden">Chosen: </span>
                    )}
                    {option}
                  </li>
                ))}
                {!options.includes(decision.chosen) && (
                  <li className="is-chosen">
                    <span className="visually-hidden">Chosen: </span>
                    {decision.chosen}
                  </li>
                )}
              </ul>
              {decision.rationale !== '' && (
                <p className="rationale">{decision.rationale}</p>
              )}
              <p className="decision-meta">
                <span>{Math.round(decision.confidence * 100)}% confident</span>
                <span>
                  {decision.reversibility === 'one-way'
                    ? 'One-way door: hard to undo'
                    : 'Two-way door: cheap to undo'}
                </span>
                <span>{decision.rule}</span>
                {decision.resolvedBy !== null && (
                  <span>by {decision.resolvedBy}</span>
                )}
              </p>
              {decision.note !== null && decision.note !== '' && (
                <p className="rationale">{decision.note}</p>
              )}
              {decision.status === 'pending-approval' && (
                <p className="decision-act">
                  The run cannot complete until this is settled. In a terminal:{' '}
                  <code>looprig approve {decision.id}</code> or{' '}
                  <code>looprig reject {decision.id}</code>
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Prompts({
  prompts,
}: {
  readonly prompts: readonly PromptView[];
}): ReactElement {
  return (
    <ol className="prompts">
      {[...prompts].reverse().map(prompt => (
        <li key={prompt.id} className="prompt">
          <p className="quiet" title={fullTime(prompt.createdAt)}>
            {clockTime(prompt.createdAt)} · {prompt.actor}
            {prompt.chars > prompt.text.length &&
              ` · first ${prompt.text.length} of ${prompt.chars} characters`}
          </p>
          <p className="prompt-text">{prompt.text}</p>
        </li>
      ))}
    </ol>
  );
}

function LedgerRows({
  events,
}: {
  readonly events: readonly EventView[];
}): ReactElement {
  return (
    <table className="log">
      <thead>
        <tr>
          <th scope="col">No.</th>
          <th scope="col">Time</th>
          <th scope="col">What happened</th>
          <th scope="col">By</th>
          <th scope="col">As recorded</th>
        </tr>
      </thead>
      <tbody>
        {events.map(event => {
          const tone = eventTone(event.kind);
          return (
            <tr key={event.seq}>
              <td className="num">{event.seq}</td>
              <td className="time" title={fullTime(event.createdAt)}>
                {clockTime(event.createdAt)}
              </td>
              <td className="said">
                {eventSentence(event.kind, event.payload)}
              </td>
              <td className="who">{event.actor}</td>
              <td className="payload">
                <span className={`kind${tone === null ? '' : ` tone-${tone}`}`}>
                  {event.kind}
                </span>{' '}
                <Payload text={event.payload} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ActivityRows({
  activity,
}: {
  readonly activity: readonly ActivityView[];
}): ReactElement {
  return (
    <table className="log">
      <thead>
        <tr>
          <th scope="col">Time</th>
          <th scope="col">Call</th>
          <th scope="col">From</th>
          <th scope="col">Result</th>
          <th scope="col">With</th>
        </tr>
      </thead>
      <tbody>
        {activity.map(call => (
          <tr key={call.id} className={call.ok ? undefined : 'is-failed'}>
            <td className="time" title={fullTime(call.createdAt)}>
              {clockTime(call.createdAt)}
            </td>
            <td>
              <span className={call.ok ? 'kind' : 'kind tone-danger'}>
                {call.name}
              </span>
            </td>
            <td className="who">{call.source}</td>
            <td className="result">
              {call.ok
                ? `${call.durationMs} ms`
                : (call.errorMessage ?? 'Failed, with no reason given.')}
            </td>
            <td className="payload">
              <Payload text={call.args} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Said in a tab that has nothing to show, and why. */
const NOTHING: Readonly<Record<Tab, string>> = {
  decisions:
    'The agent has raised no questions in this run. When it has a choice to make it records one with decision_record: a confident, cheap-to-undo choice takes effect at once and shows here as answered autonomously; anything else waits for you.',
  prompts:
    'No prompts were recorded during this run. looprig’s prompt hook records what is typed into the harness; `looprig setup` installs it.',
  ledger: 'Nothing has been recorded for this run yet.',
  activity:
    'No tool calls were recorded during this run. Calls through the MCP server and the command line always are; a harness’s own tools are with its recording hooks installed.',
};

/** One run's decisions, prompts, ledger and tool calls, behind tabs. */
export function History({
  detail,
}: {
  readonly detail: RunDetailView | null;
}): ReactElement {
  const [tab, setTab] = useState<Tab>('decisions');
  const [query, setQuery] = useState('');
  const shown = {
    decisions: (detail?.decisions ?? []).filter(decision =>
      matches(
        `${decision.question} ${decision.chosen} ${decision.options.join(' ')} ${decision.rationale} ${decision.status}`,
        query
      )
    ),
    prompts: (detail?.prompts ?? []).filter(prompt =>
      matches(prompt.text, query)
    ),
    ledger: (detail?.events ?? []).filter(event =>
      matches(`${event.kind} ${event.actor} ${event.payload}`, query)
    ),
    activity: (detail?.activity ?? []).filter(call =>
      matches(
        `${call.name} ${call.source} ${call.args} ${call.errorMessage ?? ''}`,
        query
      )
    ),
  } as const;
  const unfiltered: Readonly<Record<Tab, number>> = {
    decisions: detail?.decisions.length ?? 0,
    prompts: detail?.prompts.length ?? 0,
    ledger: detail?.events.length ?? 0,
    activity: detail?.activity.length ?? 0,
  };
  const waiting = (detail?.decisions ?? []).filter(
    decision => decision.status === 'pending-approval'
  ).length;

  return (
    <section className="history" aria-label="History of this run">
      <div className="history-bar">
        <div className="tabs" role="tablist">
          {TABS.map(name => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={tab === name ? 'tab is-on' : 'tab'}
              onClick={() => {
                setTab(name);
              }}
            >
              {TAB_NAMES[name]}
              {detail !== null && (
                <span className="count">{shown[name].length}</span>
              )}
              {name === 'decisions' && waiting > 0 && (
                <span className="chip tone-caution">{waiting} waiting</span>
              )}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="filter"
          placeholder={`Filter ${TAB_NAMES[tab].toLowerCase()}`}
          aria-label={`Filter ${TAB_NAMES[tab].toLowerCase()}`}
          value={query}
          onChange={event => {
            setQuery(event.target.value);
          }}
        />
      </div>
      <div className="history-body" role="tabpanel">
        {detail === null ? (
          <p className="empty">Reading the record…</p>
        ) : shown[tab].length === 0 ? (
          <p className="empty">
            {unfiltered[tab] > 0 ? `Nothing matches “${query}”.` : NOTHING[tab]}
          </p>
        ) : tab === 'decisions' ? (
          <Decisions decisions={shown.decisions} />
        ) : tab === 'prompts' ? (
          <Prompts prompts={shown.prompts} />
        ) : tab === 'ledger' ? (
          <LedgerRows events={shown.ledger} />
        ) : (
          <ActivityRows activity={shown.activity} />
        )}
        {(tab === 'ledger' || tab === 'activity') &&
          detail?.truncated === true && (
            <p className="empty">
              Older entries are not shown here.{' '}
              <code>looprig ledger query --run {detail.run.id}</code> reads them
              all.
            </p>
          )}
      </div>
    </section>
  );
}
