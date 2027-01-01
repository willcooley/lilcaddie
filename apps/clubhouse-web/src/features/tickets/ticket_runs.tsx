import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  RowList,
  Section,
  cx,
} from '@lilcaddie/ui';
import {ChevronRightIcon, PlusIcon} from 'lucide-react';
import {useId, useState, type ReactElement, type ReactNode} from 'react';

import type {RunEverywhere} from '../../api/clubhouse_api.js';
import {
  BusyButton,
  Identifier,
  Loading,
  NotUpToDate,
  Problem,
  When,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse} from '../../hooks/clubhouse.js';
import {useKeepUp} from '../../hooks/keep_up.js';
import {runPageOf} from '../../routing/addresses.js';
import {
  REPOSITORY_COLUMN,
  RunPhases,
  RunRows,
  RunState,
} from '../runs/run_parts.js';

import {activityWords} from './ticket_activity.js';

/** For how many of a ticket's runs at most the page reads the record to show its phases, the latest first. */
const MOST_RUNS_WITH_PHASES = 10;

const ACTIVITY_NOT_LOADED = 'The activity could not be loaded.';
const ADDABLE_NOT_LOADED = 'The runs that can be added could not be loaded.';

/** A part of the page that is asked of the server only once it is opened, and anew each time. */
function Reveal({
  words,
  children,
}: {
  readonly words: string;
  readonly children: ReactNode;
}): ReactElement {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div>
      <Button
        variant="ghost"
        size="lg"
        aria-expanded={shown}
        aria-controls={id}
        className="-ml-2"
        onClick={() => {
          setShown(!shown);
        }}
      >
        <ChevronRightIcon
          aria-hidden
          className="transition group-aria-expanded/button:rotate-90"
        />
        {words}
      </Button>
      <div id={id} className="pt-2">
        {shown && children}
      </div>
    </div>
  );
}

function RunLine({run}: {readonly run: RunEverywhere}): ReactElement {
  return (
    <span className="min-w-0 text-sm">
      <a
        href={runPageOf(run.checkout, run.id)}
        className="font-mono break-words text-accent-strong underline-offset-4 hover:underline"
      >
        {run.id}
      </a>{' '}
      <Identifier>{run.repository}</Identifier>:{' '}
      <RunState state={run.state} mark={run.mark} receivedAt={run.receivedAt} />
    </span>
  );
}

function AddableRuns({
  ticket,
  busy,
  onAdd,
}: {
  readonly ticket: string;
  readonly busy: boolean;
  readonly onAdd: (run: RunEverywhere) => void;
}): ReactElement {
  const {api} = useClubhouse();
  const addable = useAsked(ticket, () => api.addableRuns(ticket));
  if (addable.error !== undefined) {
    return (
      <Problem>
        {ADDABLE_NOT_LOADED} {addable.error.message}
      </Problem>
    );
  }
  if (addable.value === undefined) {
    return <Loading text="Loading the runs that can be added…" />;
  }
  if (addable.value.runs.length === 0) {
    return (
      <p>
        No run of this project’s repositories is left to add. A run is listed
        here once its record is received.
      </p>
    );
  }
  return (
    <RowList label="Runs that can be added">
      {addable.value.runs.map(run => (
        <li
          key={runPageOf(run.checkout, run.id)}
          className="flex items-center justify-between gap-3 py-2.5"
        >
          <RunLine run={run} />
          <BusyButton
            variant="outline"
            size="lg"
            busy={busy}
            aria-label={`Add ${run.id}`}
            onClick={() => {
              onAdd(run);
            }}
          >
            Add
          </BusyButton>
        </li>
      ))}
    </RowList>
  );
}

/** What may be done to the runs of a ticket. */
export interface RunChanges {
  readonly adding: boolean;
  readonly onAdding: (adding: boolean) => void;
  /** Which run was just added or removed; null where nothing is to be said. */
  readonly said: string | null;
  readonly notAdded: string | null;
  readonly notRemoved: string | null;
  readonly add: (run: RunEverywhere) => void;
  readonly remove: (run: RunEverywhere) => void;
}

/** The runs on a ticket, and for whoever may change it the controls that add and remove one. */
export function TicketRuns({
  ticket,
  runs,
  busy,
  changes,
}: {
  readonly ticket: string;
  readonly runs: readonly RunEverywhere[];
  readonly busy: boolean;
  readonly changes: RunChanges | null;
}): ReactElement {
  return (
    <Section
      title="Runs"
      flush={runs.length > 0}
      {...(changes === null
        ? {}
        : {
            aside: (
              <Button
                data-add-run
                variant="outline"
                size="lg"
                onClick={() => {
                  changes.onAdding(true);
                }}
              >
                <PlusIcon aria-hidden />
                Add a run
              </Button>
            ),
          })}
    >
      {changes !== null && (
        <p
          role="status"
          className={cx(
            'text-sm',
            changes.said === null
              ? 'sr-only'
              : runs.length === 0
                ? 'pb-3'
                : 'px-4 py-3 sm:px-5'
          )}
        >
          {changes.said}
        </p>
      )}
      {runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No runs work on this ticket yet.
        </p>
      ) : (
        <>
          <RunRows
            runs={runs}
            second={[REPOSITORY_COLUMN]}
            last={
              changes === null
                ? []
                : [
                    {
                      name: 'Change',
                      cell: run => (
                        <BusyButton
                          data-remove-run
                          variant="outline"
                          busy={busy}
                          aria-label={`Remove ${run.id}`}
                          onClick={() => {
                            changes.remove(run);
                          }}
                        >
                          Remove
                        </BusyButton>
                      ),
                    },
                  ]
            }
          />
          <div className="flex flex-col gap-3 px-4 py-3 sm:px-5">
            {changes !== null && changes.notRemoved !== null && (
              <Problem>{changes.notRemoved}</Problem>
            )}
            <Reveal words="Show the phases of each run">
              <ul role="list" className="flex flex-col gap-4">
                {runs.slice(0, MOST_RUNS_WITH_PHASES).map(run => (
                  <li
                    key={runPageOf(run.checkout, run.id)}
                    className="flex flex-col gap-2"
                  >
                    <RunLine run={run} />
                    <RunPhases run={run} />
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </>
      )}
      {changes !== null && !changes.adding && changes.notAdded !== null && (
        <div className={runs.length === 0 ? 'pt-4' : 'px-4 pb-4 sm:px-5'}>
          <Problem>{changes.notAdded}</Problem>
        </div>
      )}
      {changes !== null && (
        <Dialog open={changes.adding} onOpenChange={changes.onAdding}>
          <DialogContent className="sm:max-w-xl">
            <DialogTitle>Add a run</DialogTitle>
            <DialogDescription>
              Runs of this project’s repositories that are not on the ticket,
              the newest first.
            </DialogDescription>
            {changes.notAdded !== null && <Problem>{changes.notAdded}</Problem>}
            <AddableRuns ticket={ticket} busy={busy} onAdd={changes.add} />
            <div className="flex justify-end">
              <DialogClose render={<Button variant="outline" size="lg" />}>
                Close
              </DialogClose>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Section>
  );
}

function Activity({
  ticket,
  still,
}: {
  readonly ticket: string;
  readonly still: boolean;
}): ReactElement {
  const {api} = useClubhouse();
  const activity = useAsked(ticket, asker =>
    api.askedBy(asker).ticketActivity(ticket)
  );
  useKeepUp(activity, still);
  if (activity.error !== undefined) {
    return (
      <Problem>
        {ACTIVITY_NOT_LOADED} {activity.error.message}
      </Problem>
    );
  }
  if (activity.value === undefined) {
    return <Loading text="Loading the activity…" />;
  }
  const entries = activity.value.activity;
  const behind = (
    <NotUpToDate what="The activity" since={activity.behindSince} />
  );
  if (entries.length === 0) {
    return (
      <>
        {behind}
        <p className="text-sm">Nothing is recorded of this ticket yet.</p>
      </>
    );
  }
  return (
    <>
      {behind}
      <ol
        aria-label="Activity"
        className="flex flex-col gap-4 border-l border-border pl-5"
      >
        {entries.map((entry, at) => (
          <li
            key={`${entry.at} ${entries.length - at}`}
            className="relative text-sm before:absolute before:top-1.5 before:-left-[1.5rem] before:size-2 before:rounded-full before:bg-unlit"
          >
            <span className="block text-xs text-muted-foreground">
              <When at={entry.at} />
            </span>{' '}
            {activityWords(entry)}
          </li>
        ))}
      </ol>
    </>
  );
}

/** What was done to a ticket and by whom, read once it is asked for. */
export function TicketActivitySection({
  ticket,
  still,
}: {
  readonly ticket: string;
  /** Whether the page stays as it is, and the activity with it. */
  readonly still: boolean;
}): ReactElement {
  return (
    <Section title="Activity">
      <Reveal words="Show the activity">
        <Activity ticket={ticket} still={still} />
      </Reveal>
    </Section>
  );
}
