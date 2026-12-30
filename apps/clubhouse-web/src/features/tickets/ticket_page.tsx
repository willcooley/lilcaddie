import {
  Button,
  Label,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Select,
  Section,
} from '@lilcaddie/ui';
import {
  BotIcon,
  CheckIcon,
  EllipsisIcon,
  PencilIcon,
  Trash2Icon,
} from 'lucide-react';
import {useEffect, useId, useRef, useState, type ReactElement} from 'react';

import {
  isConflict,
  problemText,
  type RunEverywhere,
  type Ticket,
} from '../../api/clubhouse_api.js';
import type {PageProps} from '../../routing/router.js';
import {
  type Asking,
  AskingDialog,
  BusyButton,
  Done,
  NotUpToDate,
  PageFrame,
  Problem,
  Shown,
  When,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse, useStanding} from '../../hooks/clubhouse.js';
import {
  focusOn,
  pageHeading,
  useAgainFocusing,
} from '../../hooks/heading_focus.js';
import {PAGE_HELD, useKeepUp} from '../../hooks/keep_up.js';
import {
  areaPageOf,
  runPageOf,
  TICKET_PARAMETER,
  TICKETS,
} from '../../routing/addresses.js';
import {Fact} from '../../components/fact.js';
import {RunPhases, RunState, WrittenText} from '../runs/run_parts.js';

import {HandOverDialog} from './hand_over_dialog.js';
import {type Draft, draftOf, TicketForm} from './ticket_form.js';
import {ColumnBadge, Overseer, TicketStateBadge} from './ticket_parts.js';
import {TicketActivitySection, TicketRuns} from './ticket_runs.js';
import {standingOf} from './ticket_standing.js';
import {
  mayChangeTickets,
  NO_LONGER_IN_THE_PROJECT,
  NOBODY,
} from './ticket_words.js';

/** What the chooser of the overseer holds for nobody: no address is empty. */
const NOBODY_CHOSEN = '';

const PEOPLE_NOT_LOADED =
  'The people an overseer is chosen from could not be loaded.';
const NOT_ASSIGNED_MEANWHILE =
  'That choice was not sent, because another change was being made. Choose again.';

const NOT_LOADED_AGAIN = 'but the ticket could not be loaded again.';

/** The changes a person makes on the page, each with what is said where it was made and the ticket did not load after it. */
const MADE_NOT_LOADED_AGAIN = {
  saved: `The change was saved, ${NOT_LOADED_AGAIN}`,
  assigned: `The overseer was changed, ${NOT_LOADED_AGAIN}`,
  added: `The run was added, ${NOT_LOADED_AGAIN}`,
  removed: `The run was removed, ${NOT_LOADED_AGAIN}`,
  accepted: `The ticket was accepted as done, ${NOT_LOADED_AGAIN}`,
} as const;

type Change = keyof typeof MADE_NOT_LOADED_AGAIN | 'deleted';

/** What the page says of the last change made, beside the control that asked for it. */
interface Said {
  readonly of: Change;
  readonly words: string;
}

/** A change the server refused, by which the page says why beside the control that asked for it. */
interface NotMade {
  readonly change: Change;
  readonly why: string;
  readonly conflict: boolean;
}

const askBeforeDeleting = (key: string): Asking => ({
  title: 'Delete ticket',
  name: key,
  identifier: true,
  sentences:
    'will be deleted with its description and its list of runs, and cannot be brought back. The runs themselves are kept.',
  confirm: 'Delete the ticket',
});

/** Where a ticket stands, what its latest run did, and what a person can do about it now. */
function StandingSection({
  ticket,
  busy,
  problem,
  onAccept,
  onHandOver,
}: {
  readonly ticket: Ticket;
  readonly busy: boolean;
  readonly problem: string | null;
  /** Left out, both, where whoever looks may not change the ticket or is changing its words. */
  readonly onAccept: (() => void) | undefined;
  readonly onHandOver: (() => void) | undefined;
}): ReactElement {
  // The server lists the run received last first.
  const run = ticket.runs[0];
  const stands = standingOf({state: ticket.state, latestRun: run ?? null});
  return (
    <Section aria-label="Where the ticket stands">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex min-w-0 flex-col items-start gap-2">
            <ColumnBadge column={stands.column} />
            <p className="max-w-prose text-sm text-secondary-foreground">
              {stands.says}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {onHandOver !== undefined && (
              <Button
                variant={stands.column === 'ready' ? 'default' : 'outline'}
                size="lg"
                onClick={onHandOver}
              >
                <BotIcon aria-hidden />
                Hand to an agent
              </Button>
            )}
            {onAccept !== undefined && stands.readyToAccept && (
              <BusyButton size="lg" busy={busy} onClick={onAccept}>
                <CheckIcon aria-hidden />
                Accept as done
              </BusyButton>
            )}
          </div>
        </div>
        {problem !== null && <Problem>{problem}</Problem>}
        {run !== undefined && (
          <div className="flex flex-col gap-3 border-t border-border pt-4 text-sm">
            <p>
              Latest run{' '}
              <a
                href={runPageOf(run.checkout, run.id)}
                className="font-mono break-words text-accent-strong underline-offset-4 hover:underline"
              >
                {run.id}
              </a>
              :{' '}
              <RunState
                state={run.state}
                mark={run.mark}
                receivedAt={run.receivedAt}
              />
            </p>
            <RunPhases run={run} />
          </div>
        )}
      </div>
    </Section>
  );
}

/** The chooser of who oversees a ticket, among its project's people. */
function OverseerChooser({
  ticket,
  chosen,
  busy,
  putBack,
  said,
  problem,
  onChoose,
}: {
  readonly ticket: Ticket;
  readonly chosen: string | null;
  readonly busy: boolean;
  /** Whether a choice was put back, unsent, since the last change was asked for. */
  readonly putBack: boolean;
  /** Whom the ticket was just given to; null where nothing is to be said. */
  readonly said: string | null;
  readonly problem: string | null;
  /** Told of every choice; while `busy`, the chooser goes back to what it held. */
  readonly onChoose: (email: string | null) => void;
}): ReactElement {
  const {api} = useClubhouse();
  const project = useAsked(ticket.project.id, () =>
    api.project(ticket.project.id)
  );
  const id = useId();
  const hint = `${id}-hint`;
  const tryAgain = useAgainFocusing(project, () => document.getElementById(id));
  const overseer = (
    <dl>
      <Fact name="Overseen by">
        <Overseer ticket={ticket} />
      </Fact>
    </dl>
  );
  if (project.error !== undefined) {
    return (
      <div className="flex flex-col items-start gap-2">
        {overseer}
        <Problem>
          {PEOPLE_NOT_LOADED} {project.error.message}
        </Problem>
        <Button variant="outline" size="lg" onClick={tryAgain}>
          Try again
        </Button>
      </div>
    );
  }
  if (project.value === undefined) return overseer;
  const offered = [ticket.assignee, chosen].reduce<readonly string[]>(
    (all, each) => (each === null || all.includes(each) ? all : [...all, each]),
    project.value.people
  );
  const isNamedNoLonger = ticket.assignee !== null && !ticket.assigneeInProject;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        Overseen by
      </Label>
      <Select
        id={id}
        name="assignee"
        className="w-full"
        value={chosen ?? NOBODY_CHOSEN}
        aria-disabled={busy ? true : undefined}
        aria-describedby={isNamedNoLonger ? hint : undefined}
        choices={[
          {value: NOBODY_CHOSEN, label: NOBODY},
          ...offered.map(person => ({value: person, label: person})),
        ]}
        onChoose={email => {
          onChoose(email === NOBODY_CHOSEN ? null : email);
        }}
      />
      {isNamedNoLonger && (
        <p id={hint} className="text-xs break-words text-muted-foreground">
          {ticket.assignee} is {NO_LONGER_IN_THE_PROJECT}.
        </p>
      )}
      {problem !== null && <Problem>{problem}</Problem>}
      <p role="status" className="text-xs">
        {putBack ? NOT_ASSIGNED_MEANWHILE : said}
      </p>
    </div>
  );
}

/** What takes the focus once the run at the place `at` is gone: the Remove of the row there now, else of the last, else "Add a run". */
function controlAfterRemoval(at: number): HTMLElement | null {
  const removes = document.querySelectorAll<HTMLElement>('[data-remove-run]');
  return (
    removes[Math.min(at, removes.length - 1)] ??
    document.querySelector<HTMLElement>('[data-add-run]')
  );
}

/** One ticket: where it stands, what is written on it and the runs on it, and for whoever may change it the controls that do. */
export function TicketPage({parts}: PageProps): ReactElement {
  const key = parts[TICKET_PARAMETER] ?? '';
  const {api, router} = useClubhouse();
  const {caller} = useStanding();
  const mayChange = mayChangeTickets(caller);

  /** The last change the server made, until the ticket has been loaded again after it. */
  const madeSinceLoaded = useRef<keyof typeof MADE_NOT_LOADED_AGAIN | null>(
    null
  );
  const held = useAsked(key, async asker => {
    try {
      const ticket = await api.askedBy(asker).ticket(key);
      // What the page asked for by itself can be from before the change.
      if (asker === 'person') madeSinceLoaded.current = null;
      return ticket;
    } catch (error) {
      const made = madeSinceLoaded.current;
      if (made === null) throw error;
      throw new Error(MADE_NOT_LOADED_AGAIN[made], {cause: error});
    }
  });

  const [draft, setDraft] = useState<Draft | null>(null);
  /** Whether the ticket next loaded replaces what was typed, as it does on "Load the ticket again". */
  const [refilling, setRefilling] = useState(false);
  /** The overseer chosen while the server has yet to say it took the choice. */
  const [choosing, setChoosing] = useState<{
    readonly email: string | null;
  } | null>(null);
  /** The change the server was asked for and has yet to answer. */
  const [changing, setChanging] = useState<Change | null>(null);
  /** The same, known at once and not only once the page is drawn again: two presses can come before that. */
  const underWay = useRef(false);
  const [notMade, setNotMade] = useState<NotMade | null>(null);
  /** Whether a choice of overseer was put back, unsent, since the last change was asked for. */
  const [putBack, setPutBack] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const [handingOver, setHandingOver] = useState(false);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const focusEdit = useRef(false);
  /** The place among the runs of the one last removed, until the ticket read after it has come or failed. */
  const removedAt = useRef<number | null>(null);
  const here = useRef(true);
  /** A change is on its way until the ticket read again after it has come or failed: nothing changes a ticket that is being read. */
  const busy = changing !== null || held.loading;

  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  useEffect(() => {
    if (!focusEdit.current || editButton.current === null) return;
    focusEdit.current = false;
    editButton.current.focus();
  });
  /** Whether a person has a dialog of the page open or a change on its way, while which the page stays as it is. */
  const still = handingOver || adding || asking !== null || changing !== null;
  useKeepUp(held, still);
  const {loading, error} = held;
  useEffect(() => {
    const at = removedAt.current;
    if (loading || at === null) return;
    removedAt.current = null;
    // The button that held the focus went with its row; somebody who went on to another control is left there.
    const focused = document.activeElement;
    if (focused !== null && focused !== document.body) return;
    focusOn(error === undefined ? controlAfterRemoval(at) : pageHeading());
  }, [loading, error]);
  if (refilling && !held.loading && held.value !== undefined) {
    setRefilling(false);
    setDraft(draftOf(held.value));
  }

  /**
   * Asks the server for one change to the ticket, one at a time, and says whether it was made while the page is still
   * shown; the ticket is then read again.
   */
  const make = async (
    change: Change,
    ask: () => Promise<void>
  ): Promise<boolean> => {
    if (busy || underWay.current) return false;
    underWay.current = true;
    setChanging(change);
    setNotMade(null);
    setPutBack(false);
    setSaid(null);
    try {
      await ask();
    } catch (error) {
      setNotMade({
        change,
        why: problemText(error),
        conflict: isConflict(error),
      });
      return false;
    } finally {
      underWay.current = false;
      setChanging(null);
    }
    if (!here.current) return false;
    if (change !== 'deleted') {
      madeSinceLoaded.current = change;
      held.anew();
    }
    return true;
  };

  const save = async (typed: Draft): Promise<void> => {
    const saved = await make('saved', () => api.changeTicket(key, typed));
    if (!saved) return;
    // What was saved is shown at once, and then the ticket as it is read again.
    held.change(ticket => ({...ticket, ...typed}));
    setSaid({of: 'saved', words: `${key} was saved.`});
    setDraft(null);
    focusEdit.current = true;
  };

  const accept = async (): Promise<void> => {
    if (!(await make('accepted', () => api.moveTicket(key, 'done')))) return;
    setSaid({of: 'accepted', words: `${key} was accepted as done.`});
    // The button that held the focus goes once the ticket is done.
    focusOn(pageHeading());
  };

  const assign = async (email: string | null): Promise<void> => {
    if (busy) {
      // Nothing is sent while another change is on its way, and React puts back what the chooser held.
      setPutBack(true);
      return;
    }
    setChoosing({email});
    if (await make('assigned', () => api.assignTicket(key, email))) {
      held.change(ticket => ({
        ...ticket,
        assignee: email,
        assigneeInProject: email !== null,
      }));
      setSaid({
        of: 'assigned',
        words:
          email === null
            ? 'The ticket is given to nobody now.'
            : `The ticket was given to ${email}.`,
      });
    }
    setChoosing(null);
  };

  const add = async (run: RunEverywhere): Promise<void> => {
    if (
      await make('added', () => api.addRunToTicket(key, run.checkout, run.id))
    ) {
      setAdding(false);
      setSaid({of: 'added', words: `The run ${run.id} was added.`});
    }
  };

  const remove = async (run: RunEverywhere): Promise<void> => {
    const at = held.value?.runs.indexOf(run) ?? 0;
    const removed = await make('removed', async () => {
      await api.removeRunFromTicket(key, run.checkout, run.id);
      removedAt.current = at;
    });
    if (removed) {
      setSaid({of: 'removed', words: `The run ${run.id} was removed.`});
    }
  };

  const deleteTicket = async (): Promise<void> => {
    const deleted = await make('deleted', () => api.deleteTicket(key));
    // Somebody who went to another page while the server was deleting stays there.
    if (deleted) router.go(areaPageOf(TICKETS));
  };

  const saidOf = (...changes: readonly Change[]): string | null =>
    said !== null && changes.includes(said.of) ? said.words : null;
  const whyNot = (change: Change): string | null =>
    notMade?.change === change ? notMade.why : null;
  const title = held.value?.title;
  const mayActNow = mayChange && draft === null;

  return (
    <PageFrame
      title={
        <>
          <span className="mr-1 font-mono text-base font-medium text-muted-foreground">
            {key}
          </span>{' '}
          {title}
        </>
      }
      actions={
        mayActNow &&
        held.value !== undefined && (
          <>
            <BusyButton
              ref={editButton}
              variant="outline"
              size="lg"
              busy={busy}
              onClick={() => {
                if (held.value === undefined) return;
                setSaid(null);
                setNotMade(null);
                setDraft(draftOf(held.value));
              }}
            >
              <PencilIcon aria-hidden />
              Edit
            </BusyButton>
            {caller?.role === 'administrator' && (
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon-lg"
                      aria-label="More for this ticket"
                    />
                  }
                >
                  <EllipsisIcon aria-hidden />
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem
                    disabled={busy}
                    variant="destructive"
                    onClick={() => {
                      setAsking(askBeforeDeleting(key));
                    }}
                  >
                    <Trash2Icon aria-hidden />
                    Delete…
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
          </>
        )
      }
    >
      <Done>{held.error === undefined && saidOf('saved', 'accepted')}</Done>
      <NotUpToDate since={held.behindSince} />
      {whyNot('deleted') !== null && <Problem>{whyNot('deleted')}</Problem>}
      <PAGE_HELD value={still}>
        <Shown asked={held} loading="Loading the ticket…">
          {ticket => (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
              <div className="flex min-w-0 flex-col gap-6">
                <StandingSection
                  ticket={ticket}
                  busy={busy}
                  problem={
                    notMade?.change === 'accepted'
                      ? `${key} was not accepted. ${notMade.why}`
                      : null
                  }
                  onAccept={
                    mayActNow
                      ? () => {
                          void accept();
                        }
                      : undefined
                  }
                  onHandOver={
                    mayActNow
                      ? () => {
                          setHandingOver(true);
                        }
                      : undefined
                  }
                />
                <Section
                  title={draft === null ? 'Description' : 'Edit the ticket'}
                >
                  {draft !== null ? (
                    <TicketForm
                      draft={draft}
                      busy={busy}
                      locked={changing === 'saved' || refilling}
                      problem={whyNot('saved')}
                      changedMeanwhile={
                        notMade?.change === 'saved' && notMade.conflict
                      }
                      onType={setDraft}
                      onSave={typed => {
                        void save(typed);
                      }}
                      onRefused={() => {
                        setSaid(null);
                        setNotMade(null);
                        setPutBack(false);
                      }}
                      onLoadAgain={() => {
                        setNotMade(null);
                        setPutBack(false);
                        setRefilling(true);
                        held.anew();
                      }}
                      onCancel={() => {
                        setNotMade(null);
                        setDraft(null);
                        focusEdit.current = true;
                      }}
                    />
                  ) : ticket.description === '' ? (
                    <p className="text-sm text-muted-foreground">
                      This ticket has no description.
                    </p>
                  ) : (
                    <WrittenText
                      text={ticket.description}
                      writer="an editor of the ticket"
                    />
                  )}
                </Section>
                <TicketRuns
                  ticket={key}
                  runs={ticket.runs}
                  busy={busy}
                  changes={
                    mayChange
                      ? {
                          adding,
                          onAdding: shown => {
                            if (notMade?.change === 'added') setNotMade(null);
                            setAdding(shown);
                          },
                          said: saidOf('added', 'removed'),
                          notAdded: whyNot('added'),
                          notRemoved: whyNot('removed'),
                          add: run => {
                            void add(run);
                          },
                          remove: run => {
                            void remove(run);
                          },
                        }
                      : null
                  }
                />
                <TicketActivitySection ticket={key} still={still} />
              </div>
              <Section title="Details">
                <div className="flex flex-col gap-4">
                  <dl className="flex flex-col gap-4">
                    <Fact name="State">
                      <TicketStateBadge state={ticket.state} />
                    </Fact>
                    <Fact name="Project">{ticket.project.name}</Fact>
                    {!mayChange && (
                      <Fact name="Overseen by">
                        <Overseer ticket={ticket} />
                      </Fact>
                    )}
                  </dl>
                  {mayChange && (
                    <OverseerChooser
                      ticket={ticket}
                      chosen={
                        choosing === null ? ticket.assignee : choosing.email
                      }
                      busy={busy}
                      putBack={putBack}
                      said={saidOf('assigned')}
                      problem={whyNot('assigned')}
                      onChoose={email => {
                        void assign(email);
                      }}
                    />
                  )}
                  <dl className="flex flex-col gap-4 border-t border-border pt-4">
                    <Fact name="Made by">{ticket.madeBy}</Fact>
                    <Fact name="Made">
                      <When at={ticket.madeAt} />
                    </Fact>
                    <Fact name="Last changed">
                      <When at={ticket.changedAt} />
                    </Fact>
                  </dl>
                </div>
              </Section>
            </div>
          )}
        </Shown>
      </PAGE_HELD>

      <HandOverDialog
        ticket={handingOver ? key : null}
        onClose={() => {
          setHandingOver(false);
        }}
      />
      <AskingDialog
        asking={asking}
        onAnswer={confirmed => {
          setAsking(null);
          if (confirmed) void deleteTicket();
        }}
      />
    </PageFrame>
  );
}
