import {
  Button,
  ButtonLink,
  Card,
  Empty,
  Filters,
  SearchField,
  Toolbar,
} from '@lilcaddie/ui';
import {KanbanIcon, PlusIcon, TicketIcon} from 'lucide-react';
import {useEffect, useRef, useState, type ReactElement} from 'react';

import {
  type ListedTicket,
  TICKET_STATES,
  type TicketFilter,
  type TicketList,
  type TicketState,
} from '../../api/clubhouse_api.js';
import {type Column, DataTable} from '../../components/data_table.js';
import {Done, PageFrame, Problem, Shown} from '../../components/page_parts.js';
import {ShowMore, useMore} from '../../components/show_more.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse, usePlace, useStanding} from '../../hooks/clubhouse.js';
import {pageHeading, useAgainFocusing} from '../../hooks/heading_focus.js';
import {IN_NO_PROJECT} from '../../lib/role_words.js';
import {
  areaPageOf,
  BOARD,
  projectWantedIn,
  PROJECTS,
  runPageOf,
  STATE_OF_TICKETS_PARAMETER,
  TEXT_OF_TICKETS_PARAMETER,
  ticketPageOf,
  ticketsOfProjectPageOf,
  ticketsWantedPageOf,
} from '../../routing/addresses.js';
import {mayChangeProjects} from '../projects/project_rules.js';
import {RunState} from '../runs/run_parts.js';

import {NewTicketDialog} from './new_ticket_dialog.js';
import {
  Overseer,
  TicketStateBadge,
  useProjectsOffered,
} from './ticket_parts.js';
import {MOST_RUNS, TICKET_STATE_WORDS} from './ticket_words.js';

/** How long the search waits for the next letter before it is asked of the server. */
const TYPING_ENDS_AFTER_MS = 300;

const PROJECTS_NOT_LOADED =
  'The projects a ticket can be made in could not be loaded.';

const COLUMNS: ReadonlyArray<Column<ListedTicket>> = [
  {
    name: 'Ticket',
    cell: ({key, title}) => (
      <a
        href={ticketPageOf(key)}
        className="group/ticket block rounded-sm sm:min-w-48 outline-ring focus-visible:outline-2"
      >
        <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">
          {key}
        </span>{' '}
        <span className="block font-medium wrap-anywhere text-foreground underline-offset-4 group-hover/ticket:underline">
          {title}
        </span>
      </a>
    ),
  },
  {name: 'State', cell: ({state}) => <TicketStateBadge state={state} />},
  {
    name: 'Latest run',
    cell: ({latestRun}) =>
      latestRun === null ? (
        <span className="text-muted-foreground">No run yet</span>
      ) : (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <a
            href={runPageOf(latestRun.checkout, latestRun.id)}
            className="font-mono break-words text-accent-strong underline-offset-4 hover:underline"
          >
            {latestRun.id}
          </a>{' '}
          <RunState state={latestRun.state} />
        </span>
      ),
  },
  {name: 'Overseen by', cell: ticket => <Overseer ticket={ticket} />},
  {name: 'Project', cell: ({project}) => project.name},
];

const withMoreTickets =
  (more: TicketList) =>
  (shown: TicketList): TicketList => ({
    tickets: [...shown.tickets, ...more.tickets],
    next: more.next,
  });

const isTicketState = (text: string | null): text is TicketState =>
  TICKET_STATES.some(state => state === text);

/** What the page's address asks for, by its query. */
function wantedIn(query: URLSearchParams): {
  readonly project: string | undefined;
  readonly filter: TicketFilter;
} {
  const state = query.get(STATE_OF_TICKETS_PARAMETER);
  const q = query.get(TEXT_OF_TICKETS_PARAMETER)?.trim() ?? '';
  return {
    project: projectWantedIn(query),
    filter: {
      ...(isTicketState(state) ? {state} : {}),
      ...(q === '' ? {} : {q}),
    },
  };
}

export function TicketsPage(): ReactElement {
  const {api, router} = useClubhouse();
  const {caller} = useStanding();
  const {project, filter} = wantedIn(usePlace().query);
  const {state, q = ''} = filter;
  const offered = useProjectsOffered();
  const [typed, setTyped] = useState(q);
  const [followed, setFollowed] = useState(q);
  // The address went to another search by itself, as by a link or by Back: the field follows it, and not it the field.
  if (followed !== q) {
    setFollowed(q);
    if (typed.trim() !== q) setTyped(q);
  }
  const searchField = useRef<HTMLInputElement>(null);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  /** How many tickets were made here, each of which has the list read again. */
  const [madeHere, setMadeHere] = useState(0);
  const loadProjectsAgain = useAgainFocusing(offered.asked, pageHeading);

  const list = useAsked(ticketsWantedPageOf({project, state, q}), () =>
    api.tickets(project, undefined, filter)
  );
  // Rows added below belong to the list they were added to, and that is another once a ticket was made.
  const more = useMore(
    `${ticketsWantedPageOf({project, state, q})} ${madeHere}`,
    () => api.tickets(project, list.value?.next ?? undefined, filter),
    added => {
      list.change(withMoreTickets(added));
    }
  );

  const show = (wanted: {
    readonly state: string | undefined;
    readonly q: string;
  }): void => {
    const sought = wanted.q.trim();
    router.go(
      ticketsWantedPageOf({
        project,
        state: wanted.state,
        q: sought === '' ? undefined : sought,
      }),
      {replace: true}
    );
  };

  useEffect(() => {
    if (typed.trim() === q) return undefined;
    const ended = setTimeout(() => {
      show({state, q: typed});
    }, TYPING_ENDS_AFTER_MS);
    return () => {
      clearTimeout(ended);
    };
  });

  const {projects, asked} = offered;
  const noProjectListed = asked.value !== undefined && projects.length === 0;
  const mayMakeProjects = mayChangeProjects(caller);
  const projectName =
    projects.find(each => each.id === project)?.name ??
    list.value?.tickets.find(ticket => ticket.project.id === project)?.project
      .name;
  const isFiltered = state !== undefined || q !== '';

  const empty = (): ReactElement => {
    if (isFiltered) {
      return (
        <Empty
          title="No ticket is as the search asks"
          icon={<TicketIcon aria-hidden className="size-6" />}
        >
          <p>Search for less, or choose Any state.</p>
          <Button
            variant="outline"
            size="lg"
            className="mt-4"
            onClick={() => {
              setTyped('');
              show({state: undefined, q: ''});
              // The button that held the focus goes with what it offered.
              searchField.current?.focus();
            }}
          >
            Clear the filters
          </Button>
        </Empty>
      );
    }
    return (
      <Empty
        title={
          project === undefined
            ? 'No ticket has been made yet'
            : 'No ticket has been made in this project yet'
        }
        icon={<TicketIcon aria-hidden className="size-6" />}
      >
        {noProjectListed && !mayMakeProjects
          ? IN_NO_PROJECT
          : 'A ticket is the brief an agent works from.'}
      </Empty>
    );
  };

  return (
    <PageFrame
      title="Tickets"
      wide
      {...(project === undefined
        ? {}
        : {
            lead: (
              <>
                {projectName === undefined
                  ? 'These are the tickets of one project alone.'
                  : `These are the tickets of the project ${projectName} alone.`}{' '}
                <a
                  href={ticketsWantedPageOf({
                    project: undefined,
                    state,
                    q: filter.q,
                  })}
                  className="text-accent-strong underline underline-offset-4"
                >
                  Show every project
                </a>
              </>
            ),
          })}
      help={
        <div className="flex flex-col gap-2">
          <p>
            A ticket is a piece of work written down in one project: a title, a
            description, a state and at most one assignee, the person who
            oversees it. Its key is T- and a number.
          </p>
          <p>
            A run started with a ticket’s key is listed on the ticket once its
            record is received, where the ticket’s project lists the checkout’s
            repository and the ticket has fewer than {MOST_RUNS} runs.
          </p>
        </div>
      }
      actions={
        projects.length > 0 && (
          <Button
            size="lg"
            onClick={() => {
              setMade(null);
              setMaking(true);
            }}
          >
            <PlusIcon aria-hidden />
            New ticket
          </Button>
        )
      }
    >
      <Done>{made !== null && `${made} was made.`}</Done>
      {asked.error !== undefined && (
        <div className="flex flex-col items-start gap-3">
          <Problem>
            {PROJECTS_NOT_LOADED} {asked.error.message}
          </Problem>
          <Button variant="outline" size="lg" onClick={loadProjectsAgain}>
            Load the projects again
          </Button>
        </div>
      )}
      {noProjectListed && mayMakeProjects && (
        <p className="text-sm text-secondary-foreground">
          A ticket is made in a project, and no project is made yet. Make the
          first project on the{' '}
          <a
            href={areaPageOf(PROJECTS)}
            className="text-accent-strong underline underline-offset-4"
          >
            Projects page
          </a>
          .
        </p>
      )}
      <Toolbar className="sm:flex-row sm:flex-wrap sm:items-center">
        <form
          role="search"
          aria-label="Tickets"
          autoComplete="off"
          className="min-w-0 lg:w-80"
          onSubmit={event => {
            event.preventDefault();
            show({state, q: typed});
          }}
        >
          <SearchField
            label="Search by title or key"
            value={typed}
            inputRef={searchField}
            onChange={setTyped}
          />
        </form>
        <Filters
          label="State"
          value={state ?? null}
          all={{label: 'Any state'}}
          choices={TICKET_STATES.map(each => ({
            value: each,
            label: TICKET_STATE_WORDS[each],
          }))}
          onChange={chosen => {
            show({state: chosen ?? undefined, q: typed});
          }}
        />
        <ButtonLink
          variant="ghost"
          size="lg"
          href={ticketsOfProjectPageOf(BOARD, project)}
          className="self-start sm:ml-auto"
        >
          <KanbanIcon aria-hidden />
          See as a board
        </ButtonLink>
      </Toolbar>

      <Shown asked={list} loading="Loading the tickets…">
        {({tickets, next}) => (
          <>
            {tickets.length === 0 ? (
              <Card>{empty()}</Card>
            ) : (
              <DataTable
                label="Tickets"
                columns={COLUMNS}
                rows={tickets}
                keyOf={ticket => ticket.key}
              />
            )}
            {!list.loading && (
              <ShowMore things="tickets" next={next} more={more} />
            )}
          </>
        )}
      </Shown>

      <NewTicketDialog
        open={making}
        projects={projects}
        chosen={project}
        onClose={() => {
          setMaking(false);
        }}
        onMade={key => {
          setMade(key);
          setMadeHere(before => before + 1);
          list.anew();
        }}
      />
    </PageFrame>
  );
}
