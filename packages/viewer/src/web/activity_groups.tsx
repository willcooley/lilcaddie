import {ChevronRightIcon} from 'lucide-react';
import type {ReactElement} from 'react';

import type {EventView, RunView} from '../api.js';
import {eventSentence} from './events.js';
import {clockTime, fullTime} from './format.js';
import {Payload} from './history.js';
import {dayWords, runTitle, statusWords} from './plain.js';
import type {Route} from './route.js';
import {Button} from './ui/index.js';

export interface EventGroup {
  readonly key: string;
  readonly day: string;
  readonly runId: string | null;
  readonly events: readonly EventView[];
}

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
  readonly now: string;
  readonly go: (route: Route) => void;
}

const OPENS =
  'cursor-pointer list-none transition duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden';

export function LedgerGroups({
  events,
  runs,
  now,
  go,
}: LedgerGroupsProps): ReactElement {
  const groups = groupEvents(events, now);
  return (
    <div className="min-w-0 divide-y divide-border">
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
              className={`${OPENS} flex items-start gap-3 px-4 py-3.5 hover:bg-muted sm:px-6`}
            >
              <ChevronRightIcon
                className="mt-0.5 size-5 shrink-0 text-unlit transition duration-100 group-open/day:rotate-90"
                aria-hidden
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-xs font-semibold text-accent-strong">
                  {group.day}
                </span>
                <span className="text-md font-semibold break-words text-foreground">
                  {group.runId === null
                    ? 'Outside any run'
                    : run === undefined
                      ? `A run no longer listed (${group.runId})`
                      : runTitle(run.goal, run.loop)}
                </span>
                <span className="text-sm break-words text-muted-foreground">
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
                    variant="link"
                    size="sm"
                    className="whitespace-normal"
                    onClick={() => {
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
                      className="py-2 text-sm whitespace-nowrap text-muted-foreground tabular-nums"
                      title={fullTime(event.createdAt)}
                    >
                      {clockTime(event.createdAt)}
                    </span>
                    <details className="group/event min-w-0">
                      <summary
                        className={`${OPENS} rounded-md py-2 text-sm break-words text-secondary-foreground group-open/event:font-semibold group-open/event:text-foreground hover:text-foreground`}
                      >
                        {eventSentence(event.kind, event.payload)}
                      </summary>
                      <div className="mb-2 min-w-0 rounded-lg bg-background p-3 ring-1 ring-border ring-inset">
                        <p className="text-xs break-words text-muted-foreground">
                          Recorded as{' '}
                          <span className="font-mono break-all text-secondary-foreground">
                            {event.kind}
                          </span>{' '}
                          by {event.actor}, entry {event.seq} of the record
                        </p>
                        <div className="mt-2 min-w-0 overflow-x-auto text-sm break-words text-secondary-foreground">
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
