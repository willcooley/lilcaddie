import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  linkedSignal,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {MatButton} from '@angular/material/button';
import {MatFormField, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {
  areaPageOf,
  BOARD,
  PROJECT_OF_TICKETS_PARAMETER,
  runPageOf,
  ticketPageOf,
  ticketsOfProjectQuery,
} from './addresses.js';
import {
  ClubhouseApi,
  type ListedTicket,
  problemText,
  type Project,
  TICKET_STATES,
  type TicketFilter,
  type TicketList,
  type TicketState,
} from './clubhouse_api.js';
import {askAgainFocusing, tryAgainFocusing} from './heading_focus.js';
import {PageHelp} from './page_help.js';
import {mayChangeProjects} from './project_rules.js';
import {RunState} from './run_state.js';
import {IN_NO_PROJECT} from './role_words.js';
import {loadMore, ShowMore} from './show_more.js';
import {
  DESCRIPTION_ROWS,
  isDescription,
  mayChangeTickets,
  MOST_RUNS,
  NO_LONGER_IN_THE_PROJECT,
  NOBODY,
  NOT_A_DESCRIPTION,
  NOT_A_TITLE,
  TICKET_STATE_WORDS,
  titleIn,
} from './ticket_words.js';

/** What the chooser of states holds for tickets in any state. */
const ANY_STATE = '';

const isTicketState = (text: string): text is TicketState =>
  (TICKET_STATES as readonly string[]).includes(text);

const PROJECTS_NOT_LOADED =
  'The projects a ticket can be made in could not be loaded.';

/** What an administrator is told where the form for a ticket would stand, on a server that holds no project. */
const MAKE_A_PROJECT_FIRST =
  'A ticket is made in a project, and no project is made yet. Make the first project on the Projects page.';

/** Whom the list names as a ticket's assignee, saying so where the ticket's project names them no longer. */
function assigneeWordsOf(ticket: ListedTicket): string {
  if (ticket.assignee === null) return NOBODY;
  return ticket.assigneeInProject
    ? ticket.assignee
    : `${ticket.assignee} (${NO_LONGER_IN_THE_PROJECT})`;
}

/** A ticket as the table shows it: the address of its own page, and its state and assignee in words. */
interface TicketRow extends ListedTicket {
  readonly ticketPage: readonly string[];
  readonly stateWords: string;
  readonly assigneeWords: string;
  /** The address of the page of the ticket's latest run; none where no run is on it. */
  readonly runPage: readonly string[] | null;
}

const asRow = (ticket: ListedTicket): TicketRow => ({
  ...ticket,
  ticketPage: ticketPageOf(ticket.key),
  stateWords: TICKET_STATE_WORDS[ticket.state],
  assigneeWords: assigneeWordsOf(ticket),
  runPage:
    ticket.latestRun === null
      ? null
      : runPageOf(ticket.latestRun.checkout, ticket.latestRun.id),
});

/** What is shown with a further page of tickets added below, and that page's mark for the next. */
const withMoreTickets = (
  shown: TicketList | undefined,
  more: TicketList
): TicketList | undefined =>
  shown === undefined
    ? shown
    : {tickets: [...shown.tickets, ...more.tickets], next: more.next};

/** Which tickets the page shows where its address names a project, by the project's name where the page knows it. */
const ofOneProject = (name: string | undefined): string =>
  name === undefined
    ? 'These are the tickets of one project alone.'
    : `These are the tickets of the project ${name} alone.`;

@Component({
  selector: 'clubhouse-tickets-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatFormField,
    MatInput,
    MatLabel,
    PageHelp,
    RouterLink,
    RunState,
    ShowMore,
  ],
  template: `
    <h1 #pageHeading>Tickets</h1>
    <clubhouse-page-help>
      <p>
        A ticket is a piece of work written down in one project: a title, a
        description, a state and at most one assignee, the person it is given
        to. Its key is T- and a number.
      </p>
      <p>
        A run started with a ticket’s key is listed on the ticket once its
        record is received, where the ticket’s project lists the checkout’s
        repository and the ticket has fewer than {{ mostRuns }} runs.
      </p>
    </clubhouse-page-help>
    @if (oneProject(); as words) {
      <p>{{ words }}</p>
    }
    <form
      class="board-tools"
      role="search"
      aria-label="Tickets"
      novalidate
      (submit)="seek($event)"
    >
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Search by title or key</mat-label>
        <input
          #soughtField
          matInput
          type="search"
          name="q"
          autocomplete="off"
          [value]="typedSought()"
          (input)="typedSought.set(soughtField.value)"
        />
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>State</mat-label>
        <select
          #stateChooser
          matNativeControl
          name="state"
          (change)="showState(stateChooser.value)"
        >
          <option [value]="anyState" [selected]="filter().state === undefined">
            Any state
          </option>
          @for (state of states; track state) {
            <option [value]="state" [selected]="state === filter().state">
              {{ stateWords[state] }}
            </option>
          }
        </select>
      </mat-form-field>
      <button matButton="outlined" type="submit">Search</button>
      <a [routerLink]="boardPage" [queryParams]="asBoard()">See as a board</a>
    </form>

    @if (list.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (list.hasValue()) {
      @let shown = list.value();
      @if (rows().length > 0) {
        <div class="table-area" role="region" aria-label="Tickets" tabindex="0">
          <table class="rows" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">Key</th>
                <th role="columnheader" scope="col">Title</th>
                <th role="columnheader" scope="col">State</th>
                <th role="columnheader" scope="col">Latest run</th>
                <th role="columnheader" scope="col">Assignee</th>
                <th role="columnheader" scope="col">Project</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              @for (ticket of rows(); track ticket.key) {
                <tr role="row">
                  <td role="cell" data-label="Key">
                    <a class="identifier" [routerLink]="ticket.ticketPage">{{
                      ticket.key
                    }}</a>
                  </td>
                  <td role="cell" data-label="Title">{{ ticket.title }}</td>
                  <td role="cell" data-label="State">
                    <span class="state" [attr.data-ticket]="ticket.state">{{
                      ticket.stateWords
                    }}</span>
                  </td>
                  <td role="cell" data-label="Latest run">
                    @if (ticket.latestRun; as run) {
                      @if (ticket.runPage; as runPage) {
                        <a class="identifier" [routerLink]="runPage">{{
                          run.id
                        }}</a>&ngsp;
                      }
                      <clubhouse-run-state [state]="run.state" />
                    } @else {
                      <span class="note">No run yet</span>
                    }
                  </td>
                  <td role="cell" data-label="Assignee">
                    {{ ticket.assigneeWords }}
                  </td>
                  <td role="cell" data-label="Project">
                    {{ ticket.project.name }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p>{{ empty() }}</p>
      }

      <clubhouse-show-more
        things="tickets"
        [next]="shown.next"
        [adding]="adding()"
        [extended]="extended()"
        [problem]="moreProblem()"
        (more)="showMore($event)"
      />
    } @else {
      <p role="status">Loading the tickets…</p>
    }

    @if (choice.error(); as error) {
      <p class="problem" role="alert">
        {{ projectsNotLoaded }} {{ error.message }}
      </p>
      <button matButton="outlined" type="button" (click)="loadProjectsAgain()">
        Load the projects again
      </button>
    } @else if (noProjectYet()) {
      <p>{{ makeAProjectFirst }}</p>
    } @else if (projects().length > 0) {
      <section>
        <h2 #formHeading>Make a ticket</h2>
        <form class="short-form" novalidate (submit)="make($event)">
          <mat-form-field appearance="outline">
            <mat-label>Project</mat-label>
            <select
              #chooser
              matNativeControl
              name="project"
              required
              (change)="picked.set(chooser.value)"
            >
              @for (project of projects(); track project.id) {
                <option
                  [value]="project.id"
                  [selected]="project.id === chosen()"
                >
                  {{ project.name }}
                </option>
              }
            </select>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Title</mat-label>
            <input
              #titleField
              matInput
              name="title"
              autocomplete="off"
              required
              [value]="title()"
              (input)="title.set(titleField.value)"
            />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Description</mat-label>
            <textarea
              #descriptionField
              matInput
              name="description"
              [rows]="descriptionRows"
              [value]="description()"
              (input)="description.set(descriptionField.value)"
            ></textarea>
          </mat-form-field>
          @if (problem(); as text) {
            <p class="problem" role="alert">{{ text }}</p>
          }
          <button
            matButton="filled"
            type="submit"
            [disabled]="making()"
            disabledInteractive
          >
            Make the ticket
          </button>
        </form>
      </section>
    }
    <div role="status">
      @if (made(); as text) {
        <p>{{ text }}</p>
      }
    </div>
  `,
})
export class TicketsPage {
  private readonly api = inject(ClubhouseApi);

  private readonly visit = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });
  /** The one project whose tickets the address asks for; none where it names none. */
  private readonly project = computed(() => {
    const named = this.visit().get(PROJECT_OF_TICKETS_PARAMETER);
    return named === null || named === '' ? undefined : named;
  });
  private readonly madeHere = signal(0);
  /** What is typed in the search, which is asked of the server when the search is sent. */
  protected readonly typedSought = signal('');
  /** Which tickets the list is asked for: none of these where every ticket is. */
  protected readonly filter = signal<TicketFilter>({});
  protected readonly anyState = ANY_STATE;
  protected readonly states = TICKET_STATES;
  protected readonly stateWords = TICKET_STATE_WORDS;
  protected readonly boardPage = areaPageOf(BOARD);
  protected readonly asBoard = computed(() => {
    const project = this.project();
    return project === undefined ? {} : ticketsOfProjectQuery(project);
  });
  /**
   * Set where a ticket was made while the list was being read: the list is to be read once more when that read has
   * ended, come or failed. It holds the project the list was of, since the list of another is read fresh anyway.
   */
  private readOwed: {readonly project: string | undefined} | null = null;
  /** Changes whenever the rows shown are replaced: by another address, or by the list read again after a ticket was made. */
  private readonly listShown = computed(() => ({
    project: this.project(),
    filter: this.filter(),
    made: this.madeHere(),
  }));

  protected readonly list = resource({
    params: () => ({project: this.project(), filter: this.filter()}),
    loader: ({params}) =>
      this.api.tickets(params.project, undefined, params.filter),
  });
  protected readonly rows = computed((): readonly TicketRow[] =>
    this.list.hasValue() ? this.list.value().tickets.map(asRow) : []
  );

  /** The projects a ticket can be made in, asked for only by a role the server shows projects to. */
  protected readonly choice = resource({
    params: () =>
      mayChangeTickets(this.api) ? this.api.caller()?.role : undefined,
    loader: () => this.api.projects(),
  });
  protected readonly projects = computed((): readonly Project[] =>
    this.choice.hasValue() ? this.choice.value().projects : []
  );

  protected readonly oneProject = computed(() => {
    const id = this.project();
    if (id === undefined) return null;
    const name =
      this.projects().find(project => project.id === id)?.name ??
      this.rows().find(ticket => ticket.project.id === id)?.project.name;
    return ofOneProject(name);
  });
  /** Whether the server has answered that it shows the caller no project. */
  private readonly noProjectListed = computed(
    () => this.choice.hasValue() && this.projects().length === 0
  );
  /** Whether the server holds no project at all, which it shows an administrator every one of. */
  protected readonly noProjectYet = computed(
    () => this.noProjectListed() && mayChangeProjects(this.api)
  );
  /** Whether no project names the caller, who could change the tickets of one that did. */
  private readonly inNoProject = computed(
    () => this.noProjectListed() && !mayChangeProjects(this.api)
  );
  private readonly filtered = computed(
    () => this.filter().state !== undefined || this.filter().q !== undefined
  );
  protected readonly empty = computed(() => {
    if (this.filtered()) {
      return 'No ticket is as the search asks. Search for less, or choose Any state.';
    }
    const none =
      this.project() === undefined
        ? 'No ticket has been made yet.'
        : 'No ticket has been made in this project yet.';
    return this.inNoProject() ? `${none} ${IN_NO_PROJECT}` : none;
  });

  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.list, () =>
    this.pageHeading()
  );
  private readonly formHeading =
    viewChild<ElementRef<HTMLElement>>('formHeading');
  /** The form's heading is what comes with the projects; where they come and no form is shown, the page's heading stands for it. */
  protected readonly loadProjectsAgain = askAgainFocusing(
    this.choice,
    () => (this.formHeading() ?? this.pageHeading()).nativeElement
  );
  protected readonly mostRuns = MOST_RUNS;
  protected readonly projectsNotLoaded = PROJECTS_NOT_LOADED;
  protected readonly makeAProjectFirst = MAKE_A_PROJECT_FIRST;

  protected readonly adding = linkedSignal({
    source: this.listShown,
    computation: () => false,
  });
  protected readonly extended = linkedSignal({
    source: this.listShown,
    computation: () => false,
  });
  protected readonly moreProblem = linkedSignal<object, string | null>({
    source: this.listShown,
    computation: () => null,
  });

  protected readonly descriptionRows = DESCRIPTION_ROWS;
  protected readonly picked = signal<string | null>(null);
  /** The project a ticket is made in: the one picked, else the one the address names, else the first listed. */
  protected readonly chosen = computed((): string | undefined => {
    const projects = this.projects();
    const listed = (id: string | null | undefined): boolean =>
      projects.some(project => project.id === id);
    return [this.picked(), this.project()].find(listed) ?? projects[0]?.id;
  });
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly making = signal(false);
  protected readonly problem = signal<string | null>(null);
  /** What says the last ticket asked for was made, kept while the list loads again. */
  protected readonly made = signal<string | null>(null);

  constructor() {
    effect(() => {
      const owed = this.readOwed;
      if (this.list.isLoading() || owed === null) return;
      this.readOwed = null;
      if (owed.project === this.project()) this.list.reload();
    });
  }

  protected seek(submitted: Event): void {
    submitted.preventDefault();
    const sought = this.typedSought().trim();
    this.filter.update(({state}) =>
      withoutUndefined({state, q: sought === '' ? undefined : sought})
    );
  }

  protected showState(chosen: string): void {
    this.filter.update(({q}) =>
      withoutUndefined({q, state: isTicketState(chosen) ? chosen : undefined})
    );
  }

  protected async showMore(after: string | null): Promise<void> {
    // A page added while the list loads again would end that load, and leave out a ticket just made.
    if (after === null || this.list.isLoading()) return;
    const shown = this.listShown();
    await loadMore(
      {adding: this.adding, extended: this.extended, problem: this.moreProblem},
      () => this.api.tickets(shown.project, after, shown.filter),
      more => {
        this.list.update(tickets => withMoreTickets(tickets, more));
      },
      () => this.listShown() === shown
    );
  }

  protected async make(submitted: Event): Promise<void> {
    submitted.preventDefault();
    const project = this.chosen();
    if (this.making() || project === undefined) return;
    this.problem.set(null);
    this.made.set(null);
    const typed = this.title();
    const title = titleIn(typed);
    if (title === null) {
      this.problem.set(NOT_A_TITLE);
      return;
    }
    const description = this.description();
    if (!isDescription(description)) {
      this.problem.set(NOT_A_DESCRIPTION);
      return;
    }
    this.making.set(true);
    try {
      const ticket = await this.api.makeTicket(project, title, description);
      this.made.set(`${ticket.key} was made.`);
      // What was typed while the ticket was being made is the start of the next one, and stays.
      if (this.title() === typed) this.title.set('');
      if (this.description() === description) this.description.set('');
      this.madeHere.update(made => made + 1);
      // A list that is being read is not read anew, and what it then gives may be from before the ticket.
      if (!this.list.reload()) this.readOwed = {project: this.project()};
    } catch (error) {
      this.problem.set(problemText(error));
    } finally {
      this.making.set(false);
    }
  }
}

/** A filter that names only what it asks for, so that one that asks for nothing is the same as none. */
function withoutUndefined(filter: {
  readonly state: TicketState | undefined;
  readonly q: string | undefined;
}): TicketFilter {
  return {
    ...(filter.state === undefined ? {} : {state: filter.state}),
    ...(filter.q === undefined ? {} : {q: filter.q}),
  };
}
