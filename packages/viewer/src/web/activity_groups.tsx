/**
 * What happened, gathered the way a person remembers it: by day, and within
 * a day by the run it was part of. Each group is one line until opened; the
 * newest is open to begin with.
 */
import type {ReactElement} from 'react';

import type {EventView, RunView} from '../api.js';
import {eventSentence} from './events.js';
import {clockTime, fullTime} from './format.js';
import {Payload} from './history.js';
import {dayWords, runTitle, statusWords} from './plain.js';
import type {Route} from './route.js';

/** The events of one run on one day, newest first. */
export interface EventGroup {
  readonly key: string;
  /** The day, as the reader would call it. */
  readonly day: string;
  /** The run they belong to, or null for what happened outside any run. */
  readonly runId: string | null;
  readonly events: readonly EventView[];
}

/**
 * Events grouped by day and run, in the order they came (newest first): a
 * group starts wherever the day or the run changes.
 */
export function groupEvents(
  events: readonly EventView[],
  now: string
): EventGroup[] {
  const groups: Array<{
    key: string;
    day: string;
    runId: string | null;
    events: EventView[];
  }> = [];
  for (const event of events) {
    const day = dayWords(event.createdAt, now);
    const last = groups.at(-1);
    if (last?.day === day && last.runId === event.runId) {
      last.events.push(event);
    } else {
      groups.push({
        key: `${event.seq}`,
        day,
        runId: event.runId,
        events: [event],
      });
    }
  }
  return groups;
}

export interface LedgerGroupsProps {
  readonly events: readonly EventView[];
  readonly runs: readonly RunView[];
  /** The server's clock, for calling a day today or yesterday. */
  readonly now: string;
  readonly go: (route: Route) => void;
}

/** The grouped list. */
export function LedgerGroups({
  events,
  runs,
  now,
  go,
}: LedgerGroupsProps): ReactElement {
  const groups = groupEvents(events, now);
  return (
    <div className="groups">
      {groups.map((group, index) => {
        const run = runs.find(found => found.id === group.runId);
        const first = group.events.at(-1);
        const last = group.events[0];
        return (
          <details key={group.key} className="group" open={index === 0}>
            <summary>
              <span className="group-day">{group.day}</span>
              <span className="group-title">
                {group.runId === null
                  ? 'Outside any run'
                  : run === undefined
                    ? `A run no longer listed (${group.runId})`
                    : runTitle(run.goal, run.loop)}
              </span>
              <span className="group-note">
                {run !== undefined && `${run.loop} · `}
                {group.events.length} event
                {group.events.length === 1 ? '' : 's'}
                {first !== undefined &&
                  last !== undefined &&
                  ` · ${clockTime(first.createdAt)} to ${clockTime(last.createdAt)}`}
                {run !== undefined && ` · now ${statusWords(run.status)}`}
              </span>
            </summary>
            {run !== undefined && (
              <p className="group-open">
                <button
                  type="button"
                  className="link card-link"
                  onClick={() => {
                    go({page: 'runs', run: run.id});
                  }}
                >
                  Read this run from start to finish
                </button>
              </p>
            )}
            <ol className="group-events">
              {group.events.map(event => (
                <li key={event.seq}>
                  <span className="quiet" title={fullTime(event.createdAt)}>
                    {clockTime(event.createdAt)}
                  </span>
                  <details className="happened">
                    <summary>
                      {eventSentence(event.kind, event.payload)}
                    </summary>
                    <p className="quiet">
                      Recorded as <span className="kind">{event.kind}</span> by{' '}
                      {event.actor}, entry {event.seq} of the record
                    </p>
                    <Payload text={event.payload} />
                  </details>
                </li>
              ))}
            </ol>
          </details>
        );
      })}
    </div>
  );
}
