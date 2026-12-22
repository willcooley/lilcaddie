import {
  CdkDrag,
  type CdkDragDrop,
  CdkDropList,
  CdkDropListGroup,
} from '@angular/cdk/drag-drop';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {MatButton} from '@angular/material/button';
import {MatDialog} from '@angular/material/dialog';
import {MatFormField, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {MatMenu, MatMenuItem, MatMenuTrigger} from '@angular/material/menu';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {
  areaPageOf,
  PROJECT_OF_TICKETS_PARAMETER,
  ticketPageOf,
  TICKETS,
  ticketsOfProjectQuery,
} from './addresses.js';
import {
  ClubhouseApi,
  type ListedTicket,
  problemText,
  type Project,
  type TicketState,
} from './clubhouse_api.js';
import {showHowToHandOver} from './hand_over_dialog.js';
import {tryAgainFocusing} from './heading_focus.js';
import {Icon} from './icon.js';
import {MenuShownIn} from './menu_shown_in.js';
import {askForNewTicket} from './new_ticket_dialog.js';
import {PageHelp} from './page_help.js';
import {RunPhases} from './run_phases.js';
import {RunState} from './run_state.js';
import {
  BOARD_COLUMNS,
  type BoardColumn,
  COLUMN_EMPTY,
  COLUMN_SAYS,
  COLUMN_WORDS,
  columnOf,
  type EveryTicket,
  everyTicket,
  isReadyToAccept,
  STATE_OF_COLUMN,
  whyItNeedsYou,
} from './ticket_standing.js';
import {
  mayChangeTickets,
  NO_LONGER_IN_THE_PROJECT,
  NOBODY,
} from './ticket_words.js';
import {TrustMark} from './trust_mark.js';

/** What the chooser of projects holds for the tickets of every project. */
const EVERY_PROJECT = '';

/** For how many cards at most the Board reads a run's record to show its phases, the newest tickets first. */
const MOST_PHASE_BARS = 24;

/** What a card of a ticket in a state can be moved to, with the words for each. */
interface Move {
  readonly state: TicketState;
  readonly words: string;
}

const MOVES: readonly Move[] = BOARD_COLUMNS.flatMap(column => {
  const state = STATE_OF_COLUMN[column];
  return state === null
    ? []
    : [{state, words: `Move to ${COLUMN_WORDS[column]}`}];
});

/** The column a ticket is put in when it is given a state. */
function columnWordsOfState(state: TicketState): string {
  const column = BOARD_COLUMNS.find(each => STATE_OF_COLUMN[each] === state);
  return column === undefined ? state : COLUMN_WORDS[column];
}

/** A ticket as a card shows it. */
interface Card extends ListedTicket {
  readonly ticketPage: readonly string[];
  readonly column: BoardColumn;
  readonly needs: string | null;
  readonly readyToAccept: boolean;
  readonly assigneeWords: string;
  readonly moves: readonly Move[];
}

function assigneeWordsOf(ticket: ListedTicket): string {
  if (ticket.assignee === null) return NOBODY;
  return ticket.assigneeInProject
    ? ticket.assignee
    : `${ticket.assignee} (${NO_LONGER_IN_THE_PROJECT})`;
}

const asCard = (ticket: ListedTicket): Card => ({
  ...ticket,
  ticketPage: ticketPageOf(ticket.key),
  column: columnOf(ticket),
  needs: whyItNeedsYou(ticket),
  readyToAccept: isReadyToAccept(ticket),
  assigneeWords: assigneeWordsOf(ticket),
  moves: MOVES.filter(move => move.state !== ticket.state),
});

/** A column as the Board shows it. */
interface ShownColumn {
  readonly name: BoardColumn;
  readonly heading: string;
  readonly words: string;
  readonly says: string;
  readonly empty: string;
  readonly cards: readonly Card[];
  readonly takes: () => boolean;
}

const takesCards = (): boolean => true;
const takesNoCards = (): boolean => false;

const isTypedIn = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

@Component({
  selector: 'clubhouse-board-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {'(document:keydown)': 'shortcut($event)'},
  imports: [
    CdkDrag,
    CdkDropList,
    CdkDropListGroup,
    Icon,
    MatButton,
    MatFormField,
    MatInput,
    MatLabel,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MenuShownIn,
    PageHelp,
    RouterLink,
    RunPhases,
    RunState,
    TrustMark,
  ],
  template: `
    <h1 #pageHeading>Board</h1>
    <clubhouse-page-help>
      <p>
        The Board shows every ticket by where the work on it stands. Agents do
        the work, in runs that lilcaddie records; you decide what is started,
        look where a run stops for a person, and accept what is done.
      </p>
      <p>
        Ready holds tickets nobody has started. A run that names a ticket moves
        it to Agent working. A ticket stands in Needs you while its latest run
        waits for a person, failed, was aborted, could not be verified, or has
        completed and waits to be accepted. Done holds what a person accepted.
      </p>
      <p>
        The bar on a card has a part for each phase its run has entered: passed,
        failed or under way. A record names no phase a run has yet to enter, so
        the bar says how far the run has come.
      </p>
      <p>
        Keys: / goes to the search, C makes a ticket, the arrow keys go from
        card to card, Enter opens the card’s ticket and M opens its Move menu.
        Dragging a card to another column moves it too.
      </p>
    </clubhouse-page-help>

    <div class="board-tools">
      @if (projects().length > 0) {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Project</mat-label>
          <select
            #chooser
            matNativeControl
            name="project"
            (change)="showProject(chooser.value)"
          >
            <option [value]="everyProject" [selected]="project() === undefined">
              Every project
            </option>
            @for (each of projects(); track each.id) {
              <option [value]="each.id" [selected]="each.id === project()">
                {{ each.name }}
              </option>
            }
          </select>
        </mat-form-field>
      }
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Search this board</mat-label>
        <input
          #search
          matInput
          type="search"
          name="search"
          autocomplete="off"
          [value]="sought()"
          (input)="sought.set(search.value)"
        />
      </mat-form-field>
      @if (mayMake()) {
        <button matButton="filled" type="button" (click)="newTicket()">
          <clubhouse-icon name="add" />New ticket
        </button>
      }
      <a [routerLink]="ticketsPage" [queryParams]="asList()">See as a list</a>
    </div>

    @if (problem(); as text) {
      <p class="problem" role="alert">{{ text }}</p>
    }
    <div role="status">
      @if (said(); as text) {
        <p>{{ text }}</p>
      }
    </div>

    @if (list.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (list.hasValue()) {
      <dl class="board-counts">
        <div>
          <dt>Agents at work</dt>
          <dd>{{ counts().atWork }}</dd>
        </div>
        <div [class.asks]="counts().needsYou > 0">
          <dt>Waiting for you</dt>
          <dd>{{ counts().needsYou }}</dd>
        </div>
        <div>
          <dt>Done and verified</dt>
          <dd>{{ counts().verified }} of {{ counts().done }}</dd>
        </div>
      </dl>
      @if (list.value().olderLeftOut) {
        <p class="note">
          The Board shows the newest {{ list.value().tickets.length }} tickets.
          Older ones are on the Tickets page.
        </p>
      }
      @if (list.value().tickets.length === 0) {
        <p>
          No ticket has been made yet. A ticket is the brief an agent works
          from: make the first one with New ticket.
        </p>
      }
      <div class="board" cdkDropListGroup>
        @for (column of columns(); track column.name) {
          <section
            class="board-column"
            [attr.data-column]="column.name"
            [attr.aria-labelledby]="column.heading"
          >
            <h2 [id]="column.heading">
              {{ column.words }}
              <span class="count">{{ column.cards.length }}</span>
            </h2>
            <p class="note">{{ column.says }}</p>
            <ul
              class="cards"
              cdkDropList
              cdkDropListSortingDisabled
              [cdkDropListData]="column.name"
              [cdkDropListEnterPredicate]="column.takes"
              (cdkDropListDropped)="dropped($event)"
            >
              @for (card of column.cards; track card.key) {
                <li
                  class="ticket-card"
                  cdkDrag
                  [cdkDragData]="card"
                  [cdkDragDisabled]="!mayChange() || moving() !== null"
                  [attr.data-key]="card.key"
                >
                  <p class="card-head">
                    <a class="identifier" [routerLink]="card.ticketPage">{{
                      card.key
                    }}</a>
                    <span class="note">{{ card.project.name }}</span>
                  </p>
                  <p class="card-title">{{ card.title }}</p>
                  @if (card.latestRun; as run) {
                    <p class="card-run">
                      <clubhouse-run-state [state]="run.state" />
                      <clubhouse-trust-mark
                        [mark]="run.mark"
                        [explained]="false"
                      />
                      <span class="note"
                        >{{ run.loop }} in {{ run.repository }}</span
                      >
                    </p>
                    @if (withPhases().has(card.key)) {
                      <clubhouse-run-phases
                        [checkout]="run.checkout"
                        [run]="run.id"
                      />
                    }
                  } @else {
                    <p class="note">No run yet.</p>
                  }
                  @if (card.needs; as why) {
                    <p class="card-needs">{{ why }}</p>
                  }
                  <p class="note">Overseen by: {{ card.assigneeWords }}</p>
                  @if (mayChange()) {
                    <p class="card-actions">
                      @if (card.column === 'ready') {
                        <button
                          matButton="outlined"
                          type="button"
                          [attr.aria-label]="
                            'Hand ' + card.key + ' to an agent'
                          "
                          (click)="handOver(card)"
                        >
                          <clubhouse-icon name="agent" />Hand to an agent
                        </button>
                      }
                      @if (card.readyToAccept) {
                        <button
                          matButton="filled"
                          type="button"
                          [attr.aria-label]="'Accept ' + card.key + ' as done'"
                          [disabled]="moving() !== null"
                          disabledInteractive
                          (click)="move(card, 'done')"
                        >
                          <clubhouse-icon name="accepted" />Accept as done
                        </button>
                      }
                      <button
                        matButton
                        type="button"
                        class="move"
                        clubhouseMenuShownIn
                        [matMenuTriggerFor]="moves"
                        [attr.aria-label]="'Move ' + card.key"
                      >
                        Move
                      </button>
                      <mat-menu #moves="matMenu">
                        @for (each of card.moves; track each.state) {
                          <button
                            mat-menu-item
                            type="button"
                            [disabled]="moving() !== null"
                            (click)="move(card, each.state)"
                          >
                            {{ each.words }}
                          </button>
                        }
                      </mat-menu>
                    </p>
                  }
                </li>
              } @empty {
                <li class="note nothing">
                  {{ sought() === '' ? column.empty : 'No ticket found here.' }}
                </li>
              }
            </ul>
          </section>
        }
      </div>
    } @else {
      <p role="status">Loading the board…</p>
    }
  `,
})
export class BoardPage {
  private readonly api = inject(ClubhouseApi);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly shown = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly visit = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  /** The one project whose tickets the address asks for; none where it names none. */
  protected readonly project = computed(() => {
    const named = this.visit().get(PROJECT_OF_TICKETS_PARAMETER);
    return named === null || named === '' ? undefined : named;
  });

  protected readonly list = resource({
    params: () => ({project: this.project()}),
    loader: ({params}) => everyTicket(this.api, params.project),
  });

  /** The projects to choose among, asked for only by a role the server shows projects to. */
  private readonly choice = resource({
    params: () =>
      mayChangeTickets(this.api) ? this.api.caller()?.role : undefined,
    loader: () => this.api.projects(),
  });
  protected readonly projects = computed((): readonly Project[] =>
    this.choice.hasValue() ? this.choice.value().projects : []
  );

  protected readonly everyProject = EVERY_PROJECT;
  protected readonly ticketsPage = areaPageOf(TICKETS);
  protected readonly asList = computed(() => {
    const project = this.project();
    return project === undefined ? {} : ticketsOfProjectQuery(project);
  });
  protected readonly mayChange = computed(() => mayChangeTickets(this.api));
  protected readonly mayMake = computed(
    () => this.mayChange() && this.projects().length > 0
  );

  protected readonly sought = signal('');
  private readonly cards = computed((): readonly Card[] =>
    this.list.hasValue() ? this.list.value().tickets.map(asCard) : []
  );
  private readonly found = computed((): readonly Card[] => {
    const sought = this.sought().trim().toLowerCase();
    if (sought === '') return this.cards();
    return this.cards().filter(
      card =>
        card.key.toLowerCase().includes(sought) ||
        card.title.toLowerCase().includes(sought)
    );
  });
  protected readonly columns = computed((): readonly ShownColumn[] =>
    BOARD_COLUMNS.map(name => ({
      name,
      heading: `clubhouse-board-${name.replace(' ', '-')}`,
      words: COLUMN_WORDS[name],
      says: COLUMN_SAYS[name],
      empty: COLUMN_EMPTY[name],
      cards: this.found().filter(card => card.column === name),
      takes: STATE_OF_COLUMN[name] === null ? takesNoCards : takesCards,
    }))
  );
  /** The cards that show their run's phases: those whose work is under way or waits, the newest first, up to a bound. */
  protected readonly withPhases = computed(
    (): ReadonlySet<string> =>
      new Set(
        this.cards()
          .filter(
            card =>
              card.latestRun !== null &&
              (card.column === 'working' || card.column === 'needs you')
          )
          .slice(0, MOST_PHASE_BARS)
          .map(card => card.key)
      )
  );
  protected readonly counts = computed(() => {
    const cards = this.cards();
    const done = cards.filter(card => card.column === 'done');
    return {
      atWork: cards.filter(
        card => card.column === 'working' && card.latestRun?.state === 'active'
      ).length,
      needsYou: cards.filter(card => card.column === 'needs you').length,
      done: done.length,
      verified: done.filter(card => card.latestRun?.mark === 'verified').length,
    };
  });

  /** The key of the ticket being moved; one move is asked of the server at a time. */
  protected readonly moving = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly said = signal<string | null>(null);

  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');
  protected readonly tryAgain = tryAgainFocusing(this.list, () =>
    this.pageHeading()
  );

  protected showProject(chosen: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams:
        chosen === EVERY_PROJECT ? {} : ticketsOfProjectQuery(chosen),
    });
  }

  protected handOver(card: Card): void {
    showHowToHandOver(this.dialog, {key: card.key});
  }

  protected newTicket(): void {
    if (!this.mayMake()) return;
    this.problem.set(null);
    this.said.set(null);
    askForNewTicket(this.dialog, {
      projects: this.projects(),
      chosen: this.project(),
    })
      .afterClosed()
      .subscribe(key => {
        if (key === undefined) return;
        this.said.set(`${key} was made. It stands in Ready.`);
        this.list.reload();
      });
  }

  protected dropped(drop: CdkDragDrop<BoardColumn, BoardColumn, Card>): void {
    if (drop.previousContainer === drop.container) return;
    const state = STATE_OF_COLUMN[drop.container.data];
    if (state === null) return;
    const card = drop.item.data;
    if (card.state === state) {
      this.problem.set(null);
      this.said.set(
        `${card.key} is under way already. It stays in ${COLUMN_WORDS[card.column]} until its run moves on, or you move it to Ready or Done.`
      );
      return;
    }
    void this.move(card, state);
  }

  /** Gives the ticket of a card a state, and shows the card where it then stands, with the focus on it. */
  protected async move(card: Card, state: TicketState): Promise<void> {
    if (this.moving() !== null) return;
    this.moving.set(card.key);
    this.problem.set(null);
    this.said.set(null);
    try {
      await this.api.moveTicket(card.key, state);
      this.list.update(read => withState(read, card.key, state));
      this.said.set(`${card.key} moved to ${columnWordsOfState(state)}.`);
      this.focusOnCard(card.key);
    } catch (error) {
      this.problem.set(`${card.key} was not moved. ${problemText(error)}`);
    } finally {
      this.moving.set(null);
    }
  }

  private focusOnCard(key: string): void {
    afterNextRender(
      () => {
        this.linkOf(
          this.cardElements().find(card => card.dataset['key'] === key)
        )?.focus();
      },
      {injector: this.injector}
    );
  }

  private cardElements(): HTMLElement[] {
    return Array.from(
      this.shown.nativeElement.querySelectorAll<HTMLElement>('.ticket-card')
    );
  }

  private linkOf(card: HTMLElement | undefined): HTMLElement | null {
    return card?.querySelector<HTMLElement>('a.identifier') ?? null;
  }

  /** The keys the Help names: none acts while something is typed, a dialog or a menu is open, or a modifier is held. */
  protected shortcut(pressed: KeyboardEvent): void {
    if (pressed.defaultPrevented || pressed.ctrlKey || pressed.metaKey) return;
    if (pressed.altKey || isTypedIn(pressed.target)) return;
    if (this.dialog.openDialogs.length > 0) return;
    const target =
      pressed.target instanceof HTMLElement ? pressed.target : null;
    if (target?.closest('.cdk-overlay-container') != null) return;
    if (pressed.key === '/') {
      pressed.preventDefault();
      this.search()?.nativeElement.focus();
      return;
    }
    if (pressed.key === 'c' || pressed.key === 'C') {
      if (!this.mayMake()) return;
      pressed.preventDefault();
      this.newTicket();
      return;
    }
    const card = target?.closest<HTMLElement>('.ticket-card') ?? null;
    if (card === null) return;
    if (pressed.key === 'm' || pressed.key === 'M') {
      const menu = card.querySelector<HTMLElement>('button.move');
      if (menu === null) return;
      pressed.preventDefault();
      menu.click();
      return;
    }
    const next = this.cardBeside(card, pressed.key);
    if (next === undefined) return;
    pressed.preventDefault();
    this.linkOf(next)?.focus();
  }

  /** The card an arrow key leads to from `card`: the next or the one before in its column, or the one level with it in the nearest column that has cards. */
  private cardBeside(card: HTMLElement, key: string): HTMLElement | undefined {
    const columns = Array.from(
      this.shown.nativeElement.querySelectorAll<HTMLElement>('.board-column')
    ).map(column =>
      Array.from(column.querySelectorAll<HTMLElement>('.ticket-card'))
    );
    const across = columns.findIndex(cards => cards.includes(card));
    const own = columns[across];
    if (own === undefined) return undefined;
    const down = own.indexOf(card);
    switch (key) {
      case 'ArrowDown':
        return own[down + 1];
      case 'ArrowUp':
        return down === 0 ? undefined : own[down - 1];
      case 'ArrowRight':
        return levelWith(columns.slice(across + 1), down);
      case 'ArrowLeft':
        return levelWith(columns.slice(0, across).reverse(), down);
      default:
        return undefined;
    }
  }
}

/** The card at `down`, or the last above it, in the first of `columns` that has cards. */
function levelWith(
  columns: ReadonlyArray<readonly HTMLElement[]>,
  down: number
): HTMLElement | undefined {
  const column = columns.find(cards => cards.length > 0);
  return column?.[Math.min(down, column.length - 1)];
}

/** What was read, with the ticket under `key` in `state`. */
function withState(
  read: EveryTicket | undefined,
  key: string,
  state: TicketState
): EveryTicket | undefined {
  if (read === undefined) return read;
  return {
    ...read,
    tickets: read.tickets.map(ticket =>
      ticket.key === key ? {...ticket, state} : ticket
    ),
  };
}
