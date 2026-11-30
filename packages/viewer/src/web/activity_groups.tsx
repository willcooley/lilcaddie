/**
 * What happened, gathered the way a person remembers it: by day, and within
 * a day by the run it was part of. Each group is one line until opened; the
 * newest is open to begin with.
 *
 * Drawn with Untitled UI components (ui/) in looprig's theme (theme.css); it
 * sits flush inside a section of the Activity page.
 */
import {ChevronRight} from '@untitledui/icons';
import type {ReactElement} from 'react';

import type {EventView, RunView} from '../api.js';
import {eventSentence} from './events.js';
import {clockTime, fullTime} from './format.js';
import {Payload} from './history.js';
import {dayWords, runTitle, statusWords} from './plain.js';
import type {Route} from './route.js';
import {Button} from './ui/index.js';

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

/** What a line that opens shares: no marker of the browser's, a focus ring. */
const OPENS =
  'cursor-pointer list-none transition duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring [&::-webkit-details-marker]:hidden';

/** The grouped list. */
export function LedgerGroups({
  events,
  runs,
  now,
  go,
}: LedgerGroupsProps): ReactElement {
  const groups = groupEvents(events, now);
  return (
    <div className="min-w-0 divide-y divide-secondary">
      {groups.map((group, index) => {
        const run = runs.find(found => found.id === group.runId);
        const first = group.events.at(-1);
        const last = group.events[0];
        return (
          <details
            key={group.key}
            className="group/day min-w-0"
            open={index === 0}
          >
            <summary
              className={`${OPENS} flex items-start gap-3 px-4 py-3.5 hover:bg-primary_hover sm:px-6`}
            >
              <ChevronRight
                className="mt-0.5 size-5 shrink-0 text-fg-quaternary transition duration-100 group-open/day:rotate-90"
                aria-hidden
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-xs font-semibold text-brand-secondary">
                  {group.day}
                </span>
                <span className="text-md font-semibold break-words text-primary">
                  {group.runId === null
                    ? 'Outside any run'
                    : run === undefined
                      ? `A run no longer listed (${group.runId})`
                      : runTitle(run.goal, run.loop)}
                </span>
                <span className="text-sm break-words text-tertiary">
                  {run !== undefined && `${run.loop} · `}
                  {group.events.length} event
                  {group.events.length === 1 ? '' : 's'}
                  {first !== undefined &&
                    last !== undefined &&
                    ` · ${clockTime(first.createdAt)} to ${clockTime(last.createdAt)}`}
                  {run !== undefined && ` · now ${statusWords(run.status)}`}
                </span>
              </span>
            </summary>
            <div className="min-w-0 px-4 pb-4 sm:pr-6 sm:pl-14">
              {run !== undefined && (
                <p className="py-1.5">
                  <Button
                    color="link-color"
                    size="sm"
                    className="whitespace-normal"
                    onPress={() => {
                      go({page: 'runs', run: run.id});
                    }}
                  >
                    Read this run from start to finish
                  </Button>
                </p>
              )}
              <ol className="min-w-0">
                {group.events.map(event => (
                  <li
                    key={event.seq}
                    className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3"
                  >
                    <span
                      className="py-2 text-sm whitespace-nowrap text-quaternary tabular-nums"
                      title={fullTime(event.createdAt)}
                    >
                      {clockTime(event.createdAt)}
                    </span>
                    <details className="group/event min-w-0">
                      <summary
                        className={`${OPENS} rounded-md py-2 text-sm break-words text-secondary group-open/event:font-semibold group-open/event:text-primary hover:text-primary`}
                      >
                        {eventSentence(event.kind, event.payload)}
                      </summary>
                      <div className="mb-2 min-w-0 rounded-lg bg-secondary p-3 ring-1 ring-secondary ring-inset">
                        <p className="text-xs break-words text-tertiary">
                          Recorded as{' '}
                          <span className="font-mono break-all text-secondary">
                            {event.kind}
                          </span>{' '}
                          by {event.actor}, entry {event.seq} of the record
                        </p>
                        <div className="mt-2 min-w-0 overflow-x-auto text-sm break-words text-secondary">
                          <Payload text={event.payload} />
                        </div>
                      </div>
                    </details>
                  </li>
                ))}
              </ol>
            </div>
          </details>
        );
      })}
    </div>
  );
}
