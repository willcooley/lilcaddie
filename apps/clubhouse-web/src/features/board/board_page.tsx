import {
  Button,
  ButtonLink,
  CountBadge,
  Filters,
  Select,
  SearchField,
  TONE_TEXT,
  Toolbar,
  cx,
} from '@lilcaddie/ui';
import {ListIcon, PlusIcon} from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import {flushSync} from 'react-dom';

import {
  type ListedTicket,
  problemText,
  type TicketState,
} from '../../api/clubhouse_api.js';
import {
  Done,
  NotUpToDate,
  PageFrame,
  Problem,
  Shown,
} from '../../components/page_parts.js';
import {type Came, useAsked} from '../../hooks/asked.js';
import {useClubhouse, usePlace, useStanding} from '../../hooks/clubhouse.js';
import {PAGE_HELD, useKeepUp} from '../../hooks/keep_up.js';
import {
  areaPageOf,
  BOARD,
  projectWantedIn,
  runPageOf,
  TICKETS,
  ticketsOfProjectPageOf,
} from '../../routing/addresses.js';
import {PHASES_KEPT, type PhasesRead} from '../runs/run_parts.js';
import {HandOverDialog} from '../tickets/hand_over_dialog.js';
import {NewTicketDialog} from '../tickets/new_ticket_dialog.js';
import {COLUMN_TONES, useProjectsOffered} from '../tickets/ticket_parts.js';
import {
  BOARD_COLUMNS,
  type BoardColumn,
  COLUMN_EMPTY,
  COLUMN_SAYS,
  COLUMN_WORDS,
  columnOf,
  type EveryTicket,
  everyTicket,
  STATE_OF_COLUMN,
} from '../tickets/ticket_standing.js';
import {mayChangeTickets} from '../tickets/ticket_words.js';

import {BoardCard, CARD_DRAGGED} from './board_card.js';
import {
  cardBeside,
  cardOf,
  cardWithKey,
  columnHolding,
  type FocusOnCard,
  focusAgain,
  focusOnCard,
  isForTheBoard,
  openerOf,
} from './board_keys.js';
import {type Looked, TicketPanel} from './ticket_panel.js';

/** What the chooser of projects holds for the tickets of every project. */
const EVERY_PROJECT = '';

/** For how many cards at most the Board reads a run's record to show its phases, the newest tickets first. */
const MOST_PHASE_BARS = 24;

/** The column a ticket is put in when it is given a state. */
function columnWordsOfState(state: TicketState): string {
  const column = BOARD_COLUMNS.find(each => STATE_OF_COLUMN[each] === state);
  return column === undefined ? state : COLUMN_WORDS[column];
}

/** What was read, with the ticket under `key` in `state`. */
const withState =
  (key: string, state: TicketState) =>
  (read: EveryTicket): EveryTicket => ({
    ...read,
    tickets: read.tickets.map(ticket =>
      ticket.key === key ? {...ticket, state} : ticket
    ),
  });

/** The cards that show their run's phases: those whose work is under way or waits, the newest first, up to a bound. */
const withPhasesAmong = (
  tickets: readonly ListedTicket[]
): ReadonlySet<string> =>
  new Set(
    tickets
      .filter(
        ticket =>
          ticket.latestRun !== null &&
          ['working', 'needs you'].includes(columnOf(ticket))
      )
      .slice(0, MOST_PHASE_BARS)
      .map(ticket => ticket.key)
  );

/** How the work stands as a whole, in one line above the columns. */
function Counts({
  tickets,
}: {
  readonly tickets: readonly ListedTicket[];
}): ReactElement {
  const inColumn = (column: BoardColumn): ListedTicket[] =>
    tickets.filter(ticket => columnOf(ticket) === column);
  const atWork = inColumn('working').filter(
    ticket => ticket.latestRun?.state === 'active'
  ).length;
  const waiting = inColumn('needs you').length;
  const done = inColumn('done');
  const verified = done.filter(
    ticket => ticket.latestRun?.mark === 'verified'
  ).length;
  const count = (name: string, value: string, asks = false): ReactElement => (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-muted-foreground">{name}</dt>
      <dd
        className={cx(
          'font-semibold',
          asks ? 'text-caution-strong' : 'text-foreground'
        )}
      >
        {value}
      </dd>
    </div>
  );
  return (
    <dl
      aria-label="How the work stands"
      className="flex flex-wrap gap-x-6 gap-y-1 text-sm"
    >
      {count('Agents at work', String(atWork))}
      {count('Waiting for you', String(waiting), waiting > 0)}
      {count('Done and verified', `${verified} of ${done.length}`)}
    </dl>
  );
}

/** A column of the Board, which takes a card dropped on it where a person may put one there. */
function Column({
  name,
  count,
  chosen,
  onDrop,
  children,
}: {
  readonly name: BoardColumn;
  readonly count: number;
  /** Whether a narrow window, which has room for one column, shows this one. */
  readonly chosen: boolean;
  /** Told the key of a card dropped here; left out where none may be. */
  readonly onDrop: ((key: string) => void) | undefined;
  readonly children: ReactNode;
}): ReactElement {
  const heading = useId();
  const [over, setOver] = useState(false);
  const takes = (event: DragEvent): boolean =>
    onDrop !== undefined && event.dataTransfer.types.includes(CARD_DRAGGED);
  return (
    <section
      data-board-column={name}
      aria-labelledby={heading}
      onDragOver={event => {
        if (!takes(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setOver(true);
      }}
      onDragLeave={event => {
        const to = event.relatedTarget;
        if (!(to instanceof Node && event.currentTarget.contains(to))) {
          setOver(false);
        }
      }}
      onDrop={event => {
        setOver(false);
        if (!takes(event)) return;
        event.preventDefault();
        onDrop?.(event.dataTransfer.getData(CARD_DRAGGED));
      }}
      className={cx(
        'min-w-0 flex-col gap-3 rounded-xl bg-secondary/60 p-3 ring-1 ring-border transition-colors md:flex',
        chosen ? 'flex' : 'hidden',
        over && 'bg-primary/8 ring-2 ring-primary'
      )}
    >
      <header className="px-1">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className={cx(
              'size-2 rounded-full bg-current',
              TONE_TEXT[COLUMN_TONES[name]]
            )}
          />
          <h2 id={heading} className="text-sm font-semibold">
            {COLUMN_WORDS[name]}
          </h2>
          <CountBadge value={count} />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {COLUMN_SAYS[name]}
        </p>
      </header>
      {children}
    </section>
  );
}

const HELP = (
  <div className="flex flex-col gap-2">
    <p>
      The Board shows every ticket by where the work on it stands. Agents do the
      work, in runs that lilcaddie records; you decide what is started, look
      where a run stops for a person, and accept what is done.
    </p>
    <p>
      Ready holds tickets nobody has started. A run that names a ticket moves it
      to Agent working. A ticket stands in Needs you while its latest run waits
      for a person, failed, was aborted, could not be verified, or has completed
      and waits to be accepted. Done holds what a person accepted.
    </p>
    <p>
      The bar on a card has a part for each phase its run has entered: passed,
      failed or under way. A record names no phase a run has yet to enter, so
      the bar says how far the run has come.
    </p>
    <p>
      Keys: / goes to the search, C makes a ticket, the arrow keys go from card
      to card, Enter opens the card’s ticket at the side and M opens its Move
      menu. Dragging a card to another column moves it too.
    </p>
  </div>
);

export function BoardPage(): ReactElement {
  const {api, router} = useClubhouse();
  const {caller} = useStanding();
  const project = projectWantedIn(usePlace().query);
  const list = useAsked(`board ${project ?? ''}`, asker =>
    everyTicket(api.askedBy(asker), project)
  );
  const {projects} = useProjectsOffered();
  const mayChange = mayChangeTickets(caller);
  const mayMake = mayChange && projects.length > 0;

  const [sought, setSought] = useState('');
  const [picked, setPicked] = useState<BoardColumn | null>(null);
  const [looked, setLooked] = useState<Looked | null>(null);
  const [handedOver, setHandedOver] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  /** Whether a ticket is being moved; one move is asked of the server at a time. */
  const [moving, setMoving] = useState(false);
  /** Whether a person has a card in hand. */
  const [held, setHeld] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [phasesKept] = useState(() => new Map<string, Came<PhasesRead>>());
  const search = useRef<HTMLInputElement>(null);
  /** The card to have the focus once it is drawn where it was moved to. */
  const focusNext = useRef<string | null>(null);
  /** What of a card had the focus as the list was about to change, which goes with the card into another column. */
  const focused = useRef<FocusOnCard | null>(null);
  const still =
    held || moving || making || looked !== null || handedOver !== null;
  useKeepUp(list, still, () => {
    focused.current = focusOnCard();
  });
  /** The tickets as they first came, by which a narrow window's column is chosen until a person picks one. */
  const [first, setFirst] = useState<readonly ListedTicket[] | null>(null);
  if ((first === null) !== (list.value === undefined)) {
    setFirst(list.value?.tickets ?? null);
  }

  useEffect(() => {
    if (list.value === undefined) return;
    const listed = new Set(
      list.value.tickets.flatMap(({latestRun: run}) =>
        run === null ? [] : [runPageOf(run.checkout, run.id)]
      )
    );
    for (const run of phasesKept.keys()) {
      if (!listed.has(run)) phasesKept.delete(run);
    }
  }, [list.value, phasesKept]);

  useEffect(() => {
    const had = focused.current;
    focused.current = null;
    if (had !== null && document.activeElement === document.body) {
      focusAgain(had);
    }
  });

  useEffect(() => {
    if (focusNext.current === null) return;
    openerOf(cardWithKey(focusNext.current))?.focus();
    focusNext.current = null;
  });

  const forget = (): void => {
    setProblem(null);
    setSaid(null);
  };

  const newTicket = (): void => {
    forget();
    setMaking(true);
  };

  /** Gives a ticket a state, and shows its card where it then stands, with the focus on it. */
  const move = async (key: string, state: TicketState): Promise<void> => {
    if (moving) return;
    setMoving(true);
    forget();
    try {
      await api.moveTicket(key, state);
      list.change(withState(key, state));
      setSaid(`${key} moved to ${columnWordsOfState(state)}.`);
      focusNext.current = key;
      const ticket = list.value?.tickets.find(each => each.key === key);
      if (ticket !== undefined) setPicked(columnOf({...ticket, state}));
    } catch (error) {
      setProblem(`${key} was not moved. ${problemText(error)}`);
    } finally {
      setMoving(false);
    }
  };

  const dropped = (key: string, column: BoardColumn): void => {
    const ticket = list.value?.tickets.find(each => each.key === key);
    const state = STATE_OF_COLUMN[column];
    if (ticket === undefined || state === null) return;
    const from = columnOf(ticket);
    if (from === column) return;
    if (ticket.state === state) {
      setProblem(null);
      setSaid(
        `${key} is under way already. It stays in ${COLUMN_WORDS[from]} until its run moves on, or you move it to Ready or Done.`
      );
      return;
    }
    void move(key, state);
  };

  useEffect(() => {
    /** The keys the Help names. */
    const shortcut = (pressed: KeyboardEvent): void => {
      if (!isForTheBoard(pressed)) return;
      const key = pressed.key.toLowerCase();
      if (key === '/') {
        pressed.preventDefault();
        search.current?.focus();
        return;
      }
      if (key === 'c') {
        if (!mayMake) return;
        pressed.preventDefault();
        newTicket();
        return;
      }
      const card = cardOf(pressed.target);
      if (card === null) return;
      if (key === 'm') {
        const menu = card.querySelector<HTMLElement>('[data-moves-card]');
        if (menu === null) return;
        pressed.preventDefault();
        menu.click();
        return;
      }
      const beside = cardBeside(card, pressed.key);
      const next = openerOf(beside);
      if (beside === undefined || next === null) return;
      pressed.preventDefault();
      // A narrow window leaves the other columns undrawn, and what is not drawn takes no focus.
      flushSync(() => {
        setPicked(columnHolding(beside) ?? null);
      });
      next.focus();
    };
    document.addEventListener('keydown', shortcut);
    return () => {
      document.removeEventListener('keydown', shortcut);
    };
  });

  const words = sought.trim().toLowerCase();
  const isFound = ({key, title}: ListedTicket): boolean =>
    key.toLowerCase().includes(words) || title.toLowerCase().includes(words);

  const board = ({tickets, olderLeftOut}: EveryTicket): ReactElement => {
    const found = tickets.filter(isFound);
    const withPhases = withPhasesAmong(tickets);
    const cardsIn = (column: BoardColumn): ListedTicket[] =>
      found.filter(ticket => columnOf(ticket) === column);
    // A narrow window has room for one column: at first the one that asks something of whoever looks.
    const asksSomething = (first ?? tickets).some(
      ticket => isFound(ticket) && columnOf(ticket) === 'needs you'
    );
    const chosen = picked ?? (asksSomething ? 'needs you' : 'ready');
    return (
      <>
        <Counts tickets={tickets} />
        {olderLeftOut && (
          <p className="text-sm text-muted-foreground">
            The Board shows the newest {tickets.length} tickets. Older ones are
            on the{' '}
            <a
              href={areaPageOf(TICKETS)}
              className="text-accent-strong underline underline-offset-4"
            >
              Tickets page
            </a>
            .
          </p>
        )}
        {tickets.length === 0 && (
          <p className="text-sm text-secondary-foreground">
            No ticket has been made yet. A ticket is the brief an agent works
            from{mayMake ? ': make the first one with New ticket.' : '.'}
          </p>
        )}
        <div className="md:hidden">
          <Filters
            label="Column"
            all={null}
            value={chosen}
            choices={BOARD_COLUMNS.map(column => ({
              value: column,
              label: COLUMN_WORDS[column],
              count: cardsIn(column).length,
            }))}
            onChange={setPicked}
          />
        </div>
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
          {BOARD_COLUMNS.map(column => {
            const cards = cardsIn(column);
            return (
              <Column
                key={column}
                name={column}
                count={cards.length}
                chosen={column === chosen}
                onDrop={
                  mayChange && STATE_OF_COLUMN[column] !== null
                    ? key => {
                        dropped(key, column);
                      }
                    : undefined
                }
              >
                {cards.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                    {words === ''
                      ? COLUMN_EMPTY[column]
                      : 'No ticket found here.'}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {cards.map(ticket => (
                      <BoardCard
                        key={ticket.key}
                        ticket={ticket}
                        withPhases={withPhases.has(ticket.key)}
                        moving={moving}
                        onHeld={setHeld}
                        onOpen={() => {
                          setLooked(ticket);
                        }}
                        changes={
                          mayChange
                            ? {
                                move: state => {
                                  void move(ticket.key, state);
                                },
                                handOver: () => {
                                  setHandedOver(ticket.key);
                                },
                              }
                            : null
                        }
                      />
                    ))}
                  </ul>
                )}
              </Column>
            );
          })}
        </div>
      </>
    );
  };

  return (
    <PageFrame
      title="Board"
      wide
      help={HELP}
      actions={
        mayMake && (
          <Button size="lg" onClick={newTicket}>
            <PlusIcon aria-hidden />
            New ticket
          </Button>
        )
      }
    >
      <Toolbar className="sm:flex-row sm:flex-wrap sm:items-center">
        <SearchField
          label="Search this board"
          value={sought}
          onChange={setSought}
          inputRef={search}
          className="sm:w-72 lg:w-80"
        />
        {projects.length > 0 && (
          <Select
            aria-label="Project"
            size="lg"
            className="w-full sm:w-56"
            value={project ?? EVERY_PROJECT}
            choices={[
              {value: EVERY_PROJECT, label: 'Every project'},
              ...projects.map(({id, name}) => ({value: id, label: name})),
            ]}
            onChoose={wanted => {
              router.go(
                ticketsOfProjectPageOf(
                  BOARD,
                  wanted === EVERY_PROJECT ? undefined : wanted
                )
              );
            }}
          />
        )}
        <ButtonLink
          variant="ghost"
          size="lg"
          href={ticketsOfProjectPageOf(TICKETS, project)}
          className="self-start sm:ml-auto"
        >
          <ListIcon aria-hidden />
          See as a list
        </ButtonLink>
      </Toolbar>
      {problem !== null && <Problem>{problem}</Problem>}
      <Done>{said}</Done>
      <NotUpToDate since={list.behindSince} />
      <PAGE_HELD value={still}>
        <PHASES_KEPT value={phasesKept}>
          <Shown asked={list} loading="Loading the board…">
            {board}
          </Shown>
        </PHASES_KEPT>
      </PAGE_HELD>

      <TicketPanel
        looked={looked}
        mayChange={mayChange}
        onClose={() => {
          setLooked(null);
        }}
        onAsk={({key}, ask) => {
          setLooked(null);
          if (ask === 'accept') void move(key, 'done');
          else setHandedOver(key);
        }}
      />
      <HandOverDialog
        ticket={handedOver}
        onClose={() => {
          setHandedOver(null);
        }}
      />
      <NewTicketDialog
        open={making}
        projects={projects}
        chosen={project}
        onClose={() => {
          setMaking(false);
        }}
        onMade={key => {
          setSaid(`${key} was made. It stands in Ready.`);
          list.anew();
        }}
      />
    </PageFrame>
  );
}
