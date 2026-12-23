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
import {takeUntilDestroyed, toSignal} from '@angular/core/rxjs-interop';
import {MatButton} from '@angular/material/button';
import {MatFormField, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {PROJECT_OF_TICKETS_PARAMETER, ticketPageOf} from './addresses.js';
import {
  ClubhouseApi,
  type ListedTicket,
  problemText,
  type Project,
  type TicketList,
} from './clubhouse_api.js';
import {askAgainFocusing, focusOn, tryAgainFocusing} from './heading_focus.js';
import {markInvalid} from './invalid_field.js';
import {PageHelp} from './page_help.js';
import {mayChangeProjects} from './project_rules.js';
import {IN_NO_PROJECT} from './role_words.js';
import {loadMore, ShowMore} from './show_more.js';
import {
  DESCRIPTION_ROWS,
  isDescription,
  mayChangeTickets,
  MOST_RUNS,
  NO_LONGER_IN_THE_PROJECT,
  NOBODY,
  NOTHING_REFUSED,
  REFUSALS,
  TICKET_STATE_WORDS,
  titleIn,
} from './ticket_words.js';

/** The id of the heading of the form that makes a ticket, which the link under the page's heading leads to. */
const FORM = 'make-a-ticket';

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
}

const asRow = (ticket: ListedTicket): TicketRow => ({
  ...ticket,
  ticketPage: ticketPageOf(ticket.key),
  stateWords: TICKET_STATE_WORDS[ticket.state],
  assigneeWords: assigneeWordsOf(ticket),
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
    @if (projects().length > 0) {
      <div class="set-off">
        <a [href]="formAddress()" (click)="goToTheForm($event)"
          >Make a ticket</a
        >
      </div>
    }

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
                <th role="columnheader" scope="col">Assignee</th>
                <th role="columnheader" scope="col">Project</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              @for (ticket of rows(); track ticket.key) {
                <tr role="row">
                  <td role="cell" data-label="Key">
                    <a
                      class="identifier whole"
                      [routerLink]="ticket.ticketPage"
                      >{{ ticket.key }}</a
                    >
                  </td>
                  <td class="typed" role="cell" data-label="Title">
                    {{ ticket.title }}
                  </td>
                  <td role="cell" data-label="State">
                    <span class="state" [attr.data-ticket]="ticket.state">{{
                      ticket.stateWords
                    }}</span>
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
        <h2 #formHeading [id]="formId">Make a ticket</h2>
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
              [aria-describedby]="refused().title ? refusals.title.id : ''"
              [value]="title()"
              (input)="title.set(titleField.value)"
            />
          </mat-form-field>
          @if (refused().title) {
            <p class="problem" role="alert" [id]="refusals.title.id">
              {{ refusals.title.words }}
            </p>
          }
          <mat-form-field appearance="outline">
            <mat-label>Description</mat-label>
            <textarea
              #descriptionField
              matInput
              name="description"
              [aria-describedby]="
                refused().description ? refusals.description.id : ''
              "
              [rows]="descriptionRows"
              [value]="description()"
              (input)="description.set(descriptionField.value)"
            ></textarea>
          </mat-form-field>
          @if (refused().description) {
            <p class="problem" role="alert" [id]="refusals.description.id">
              {{ refusals.description.words }}
            </p>
          }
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
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly visit = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  /** The one project whose tickets the address asks for; none where it names none. */
  private readonly project = computed(() => {
    const named = this.visit().get(PROJECT_OF_TICKETS_PARAMETER);
    return named === null || named === '' ? undefined : named;
  });
  private readonly madeHere = signal(0);
  /**
   * Set where a ticket was made while the list was being read: the list is to be read once more when that read has
   * ended, come or failed. It holds the project the list was of, since the list of another is read fresh anyway.
   */
  private readOwed: {readonly project: string | undefined} | null = null;
  /** Changes whenever the rows shown are replaced: by another address, or by the list read again after a ticket was made. */
  private readonly listShown = computed(() => ({
    project: this.project(),
    made: this.madeHere(),
  }));

  protected readonly list = resource({
    params: () => ({project: this.project()}),
    loader: ({params}) => this.api.tickets(params.project),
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
  protected readonly empty = computed(() => {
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
  /** Which of the title and the description the page itself refused: each is said right under its field, which is marked with it. */
  protected readonly refused = signal(NOTHING_REFUSED);
  protected readonly refusals = REFUSALS;
  private readonly titleControl = viewChild('titleField', {read: MatInput});
  private readonly descriptionControl = viewChild('descriptionField', {
    read: MatInput,
  });
  protected readonly formId = FORM;
  /** This page's own address with the form's heading named in it, so that the link to the form is one a browser can also open anew. */
  protected readonly formAddress = computed(() => {
    this.visit();
    return this.router.serializeUrl(
      this.router.createUrlTree([], {
        relativeTo: this.route,
        queryParamsHandling: 'preserve',
        fragment: FORM,
      })
    );
  });
  /** What says the last ticket asked for was made, kept while the list loads again. */
  protected readonly made = signal<string | null>(null);

  /** Whether the address has come to name the form's heading, and the heading has not been given the focus for it yet. */
  private readonly formOwed = signal(false);

  constructor() {
    this.route.fragment.pipe(takeUntilDestroyed()).subscribe(fragment => {
      this.formOwed.set(fragment === FORM);
    });
    effect(() => {
      const heading = this.formHeading();
      if (!this.formOwed() || heading === undefined) return;
      this.formOwed.set(false);
      focusOn(heading.nativeElement);
    });
    effect(() => {
      const refused = this.refused();
      markInvalid(this.titleControl(), refused.title);
      markInvalid(this.descriptionControl(), refused.description);
    });
    effect(() => {
      const owed = this.readOwed;
      if (this.list.isLoading() || owed === null) return;
      this.readOwed = null;
      if (owed.project === this.project()) this.list.reload();
    });
  }

  /**
   * Gives the focus to the form's heading, which is far below a long table, and leaves the address as it is.
   * A press that asks the browser for another tab or window, or for its menu, is the browser's.
   */
  protected goToTheForm(pressed: MouseEvent): void {
    const forTheBrowser =
      pressed.button !== 0 ||
      pressed.ctrlKey ||
      pressed.metaKey ||
      pressed.shiftKey ||
      pressed.altKey;
    if (forTheBrowser) return;
    pressed.preventDefault();
    const heading = this.formHeading();
    if (heading !== undefined) focusOn(heading.nativeElement);
  }

  protected async showMore(after: string | null): Promise<void> {
    // A page added while the list loads again would end that load, and leave out a ticket just made.
    if (after === null || this.list.isLoading()) return;
    const shown = this.listShown();
    await loadMore(
      {adding: this.adding, extended: this.extended, problem: this.moreProblem},
      () => this.api.tickets(shown.project, after),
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
    const description = this.description();
    const refused = {
      title: title === null,
      description: !isDescription(description),
    };
    this.refused.set(refused);
    if (title === null || refused.description) return;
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
