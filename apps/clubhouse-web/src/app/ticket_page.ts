import {DatePipe} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  resource,
  untracked,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {MatButton} from '@angular/material/button';
import {MatDialog, type MatDialogRef} from '@angular/material/dialog';
import {MatFormField, MatHint, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {firstValueFrom} from 'rxjs';
import {areaPageOf, BOARD, TICKET_PARAMETER, TICKETS} from './addresses.js';
import type {AskingDialog} from './asking_dialog.js';
import {
  ClubhouseApi,
  isConflict,
  problemText,
  type RunEverywhere,
  type Ticket,
  TICKET_STATES,
  type TicketState,
} from './clubhouse_api.js';
import {askBeforeDeleting} from './delete_ticket_dialog.js';
import {showHowToHandOver} from './hand_over_dialog.js';
import {askAgainFocusing, focusOn, tryAgainFocusing} from './heading_focus.js';
import {Icon} from './icon.js';
import {RunPhases} from './run_phases.js';
import {RunChange, RunRows, withRunPage} from './run_rows.js';
import {RunState} from './run_state.js';
import {activityWords} from './ticket_activity.js';
import {
  COLUMN_SAYS,
  COLUMN_WORDS,
  columnOf,
  whyItNeedsYou,
} from './ticket_standing.js';
import {
  DESCRIPTION_ROWS,
  isDescription,
  mayChangeTickets,
  NO_LONGER_IN_THE_PROJECT,
  NOBODY,
  NOT_A_DESCRIPTION,
  NOT_A_TITLE,
  TICKET_STATE_WORDS,
  titleIn,
} from './ticket_words.js';
import {WrittenText} from './written_text.js';

/** What the chooser of the assignee holds for nobody: no address is empty. */
const NOBODY_CHOSEN = '';

/** The id of what "Add a run" shows: one id serves, since a page shows one ticket. */
const ADDABLE = 'clubhouse-ticket-addable-runs';

/** The ids of what "Show the phases of each run" and "Show the activity" show. */
const PHASES = 'clubhouse-ticket-phases';
const ACTIVITY = 'clubhouse-ticket-activity';

/** For how many of a ticket's runs at most the page reads the record to show its phases, the latest first. */
const MOST_RUNS_WITH_PHASES = 10;

/** What the page says of a ticket marked as under way that no run names. */
const UNDER_WAY_WITHOUT_A_RUN =
  'It is marked as under way, and no run names it yet.';

const ACTIVITY_NOT_LOADED = 'The activity could not be loaded.';

const PEOPLE_NOT_LOADED =
  'The people an assignee is chosen from could not be loaded.';
const ADDABLE_NOT_LOADED = 'The runs that can be added could not be loaded.';

const CHANGED_SINCE_SAVED =
  'Your change was saved, and somebody has changed this ticket since. Load it again, then make your next change.';

const NOT_ASSIGNED_MEANWHILE =
  'That choice was not sent, because another change was being made. Choose again.';

const NOT_LOADED_AGAIN = 'but the ticket could not be loaded again.';
/** What the page says where a change was made and the ticket could not be loaded again after it, by the change. */
const MADE_NOT_LOADED_AGAIN = {
  saved: `The change was saved, ${NOT_LOADED_AGAIN}`,
  assigned: `The assignee was changed, ${NOT_LOADED_AGAIN}`,
  added: `The run was added, ${NOT_LOADED_AGAIN}`,
  removed: `The run was removed, ${NOT_LOADED_AGAIN}`,
} as const;

/** A change the server made to a ticket, and what to say of it where the ticket cannot be loaded again. */
interface Made {
  readonly key: string;
  readonly notLoadedAgain: string;
}

/** What an editor has typed and chosen for a ticket, and the version of the ticket it was last filled from. */
interface Draft {
  readonly version: number;
  readonly title: string;
  readonly description: string;
  readonly state: TicketState;
}

const draftOf = (ticket: Ticket): Draft => ({
  version: ticket.version,
  title: ticket.title,
  description: ticket.description,
  state: ticket.state,
});

/**
 * Whether `ticket` is as a save that sent `sent` left it. The server counts one version on for each change to a
 * ticket's words and state, so any other version, or other words, is somebody else's change.
 */
const isAsSaved = (ticket: Ticket, sent: Draft): boolean =>
  ticket.version === sent.version + 1 &&
  ticket.title === sent.title &&
  ticket.description === sent.description &&
  ticket.state === sent.state;

/** One ticket: what it holds and the runs on it, and for whoever may change it the controls that do. */
@Component({
  selector: 'clubhouse-ticket-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    Icon,
    MatButton,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    RouterLink,
    RunChange,
    RunPhases,
    RunRows,
    RunState,
    WrittenText,
  ],
  template: `
    <nav aria-label="Way back">
      <a [routerLink]="allTickets">All tickets</a>
      <a [routerLink]="board">Board</a>
    </nav>
    <h1 #pageHeading>
      Ticket <span class="identifier">{{ key() }}</span>
    </h1>

    @if (held.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (held.hasValue()) {
      @let ticket = held.value();
      @let stands = standing();
      <div class="ticket-head">
        <div class="ticket-title">{{ ticket.title }}</div>
        <div class="ticket-stands" [attr.data-column]="stands.column">
          <span class="stands-in">{{ stands.name }}</span>
          <span class="stands-why">{{ stands.says }}</span>
          @if (editor()) {
            <button matButton="filled" type="button" (click)="handOver()">
              <clubhouse-icon name="agent" />
              Hand to an agent
            </button>
          }
        </div>
      </div>

      <div class="ticket-main">
        @if (editor()) {
          @if (draft(); as typed) {
            <form class="short-form" novalidate (submit)="save($event)">
              <mat-form-field appearance="outline">
                <mat-label>Title</mat-label>
                <input
                  #titleField
                  matInput
                  name="title"
                  autocomplete="off"
                  required
                  [value]="typed.title"
                  (input)="type({title: titleField.value})"
                />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Description</mat-label>
                <textarea
                  #descriptionField
                  matInput
                  name="description"
                  [rows]="descriptionRows"
                  [value]="typed.description"
                  (input)="type({description: descriptionField.value})"
                ></textarea>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>State</mat-label>
                <select
                  #stateChooser
                  matNativeControl
                  name="state"
                  required
                  (change)="chooseState(stateChooser.value)"
                >
                  @for (state of states; track state) {
                    <option [value]="state" [selected]="state === typed.state">
                      {{ stateWords[state] }}
                    </option>
                  }
                </select>
              </mat-form-field>
              @if (notSaved(); as text) {
                <p class="problem" role="alert">{{ text }}</p>
              }
              @if (changedMeanwhile()) {
                <button
                  matButton="outlined"
                  type="button"
                  (click)="loadAgain()"
                >
                  Load the ticket again
                </button>
              }
              <button
                matButton="filled"
                type="submit"
                [disabled]="busy()"
                disabledInteractive
              >
                Save
              </button>
              <div role="status">
                @if (saved(); as text) {
                  <p>{{ text }}</p>
                }
              </div>
            </form>
          }
        } @else {
          <section>
            <h2>Description</h2>
            @if (ticket.description !== '') {
              <clubhouse-written-text
                [text]="ticket.description"
                writer="an editor of the ticket"
              />
            } @else {
              <p>This ticket has no description.</p>
            }
          </section>
        }

        <section>
          <h2>Runs</h2>
          @if (editor()) {
            <button
              #addRunButton
              matButton="outlined"
              type="button"
              [attr.aria-expanded]="addableShown()"
              [attr.aria-controls]="addableId"
              (click)="addableShown.set(!addableShown())"
            >
              <clubhouse-icon name="add" />
              Add a run
            </button>
            <div [id]="addableId">
              @if (addableShown()) {
                @if (addable.error(); as error) {
                  <p class="problem" role="alert">
                    {{ addableNotLoaded }} {{ error.message }}
                  </p>
                } @else if (addable.hasValue()) {
                  @if (addableRows().length > 0) {
                    <ul class="listed" role="list">
                      @for (run of addableRows(); track run.runPage.join('/')) {
                        <li>
                          <span>
                            <a class="identifier" [routerLink]="run.runPage">{{
                              run.id
                            }}</a>&ngsp;<span class="identifier">{{
                              run.repository
                            }}</span
                            >:
                            <clubhouse-run-state
                              [state]="run.state"
                              [mark]="run.mark"
                            />
                          </span>
                          <button
                            matButton="outlined"
                            type="button"
                            [attr.aria-label]="'Add ' + run.id"
                            [disabled]="busy()"
                            disabledInteractive
                            (click)="addRun(run)"
                          >
                            Add
                          </button>
                        </li>
                      }
                    </ul>
                  } @else {
                    <p>
                      No run of this project’s repositories is left to add. A
                      run is listed here once its record is received.
                    </p>
                  }
                } @else {
                  <p role="status">Loading the runs that can be added…</p>
                }
              }
            </div>
            @if (notAdded(); as text) {
              <p class="problem" role="alert">{{ text }}</p>
            }
          }
          @if (rows().length > 0) {
            <ng-template #removal [clubhouseRunChange]="rows()" let-run>
              <button
                matButton="outlined"
                type="button"
                [attr.aria-label]="'Remove ' + run.id"
                [disabled]="busy()"
                disabledInteractive
                (click)="removeRun(run)"
              >
                Remove
              </button>
            </ng-template>
            <clubhouse-run-rows
              [runs]="rows()"
              [withRepository]="true"
              [change]="editor() ? removal : undefined"
            />
            @if (notRemoved(); as text) {
              <p class="problem" role="alert">{{ text }}</p>
            }
          } @else {
            <p>No runs work on this ticket yet.</p>
          }
        </section>

        @if (rows().length > 0) {
          <section>
            <h2>What its runs did</h2>
            <button
              matButton="outlined"
              type="button"
              [attr.aria-expanded]="phasesShown()"
              [attr.aria-controls]="phasesId"
              (click)="phasesShown.set(!phasesShown())"
            >
              Show the phases of each run
            </button>
            <div [id]="phasesId">
              @if (phasesShown()) {
                <ul class="listed" role="list">
                  @for (run of withPhases(); track run.runPage.join('/')) {
                    <li>
                      <span>
                        <a class="identifier" [routerLink]="run.runPage">{{
                          run.id
                        }}</a>:
                        <clubhouse-run-state
                          [state]="run.state"
                          [mark]="run.mark"
                        />
                      </span>
                      <clubhouse-run-phases
                        [checkout]="run.checkout"
                        [run]="run.id"
                      />
                    </li>
                  }
                </ul>
              }
            </div>
          </section>
        }

        <section>
          <h2>Activity</h2>
          <button
            matButton="outlined"
            type="button"
            [attr.aria-expanded]="activityShown()"
            [attr.aria-controls]="activityId"
            (click)="activityShown.set(!activityShown())"
          >
            Show the activity
          </button>
          <div [id]="activityId">
            @if (activityShown()) {
              @if (activity.error(); as error) {
                <p class="problem" role="alert">
                  {{ activityNotLoaded }} {{ error.message }}
                </p>
              } @else if (activity.hasValue()) {
                @if (activityRows().length > 0) {
                  <ol class="activity">
                    @for (entry of activityRows(); track $index) {
                      <li>
                        <time [attr.datetime]="entry.at">{{
                          entry.at | date
                        }}</time>
                        <span>{{ entry.words }}</span>
                      </li>
                    }
                  </ol>
                } @else {
                  <p>Nothing is recorded of this ticket yet.</p>
                }
              } @else {
                <p role="status">Loading the activity…</p>
              }
            }
          </div>
        </section>
      </div>

      <div class="ticket-side">
        <dl class="facts">
          @if (!editor()) {
            <div>
              <dt>Title</dt>
              <dd>{{ ticket.title }}</dd>
            </div>
            <div>
              <dt>State</dt>
              <dd>
                <span class="state" [attr.data-ticket]="ticket.state">{{
                  stateWords[ticket.state]
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Assignee</dt>
              <dd>
                @if (ticket.assignee === null) {
                  {{ nobody }}
                } @else {
                  <span class="identifier">{{ ticket.assignee }}</span>
                  @if (!ticket.assigneeInProject) {
                    ({{ noLongerInTheProject }})
                  }
                }
              </dd>
            </div>
          }
          <div>
            <dt>Project</dt>
            <dd>{{ ticket.project.name }}</dd>
          </div>
          <div>
            <dt>Made by</dt>
            <dd>{{ ticket.madeBy }}</dd>
          </div>
          <div>
            <dt>Made</dt>
            <dd>
              <time [attr.datetime]="ticket.madeAt">{{
                ticket.madeAt | date
              }}</time>
            </dd>
          </div>
          <div>
            <dt>Last changed</dt>
            <dd>
              <time [attr.datetime]="ticket.changedAt">{{
                ticket.changedAt | date
              }}</time>
            </dd>
          </div>
        </dl>
        @if (editor()) {
          @if (people.error(); as error) {
            <p class="problem" role="alert">
              {{ peopleNotLoaded }} {{ error.message }}
            </p>
            <button
              matButton="outlined"
              type="button"
              (click)="tryPeopleAgain()"
            >
              Try again
            </button>
          } @else if (people.hasValue()) {
            <div class="short-form">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>Assignee</mat-label>
                <select
                  #assigneeChooser
                  matNativeControl
                  name="assignee"
                  [attr.aria-disabled]="busy() ? 'true' : null"
                  (change)="assign(assigneeChooser)"
                >
                  <option
                    [value]="nobodyChosen"
                    [selected]="assigneeChosen() === null"
                  >
                    {{ nobody }}
                  </option>
                  @for (person of assignable(); track person) {
                    <option
                      [value]="person"
                      [selected]="person === assigneeChosen()"
                    >
                      {{ person }}
                    </option>
                  }
                </select>
                @if (ticket.assignee !== null && !ticket.assigneeInProject) {
                  <mat-hint>
                    {{ ticket.assignee }} is {{ noLongerInTheProject }}.
                  </mat-hint>
                }
              </mat-form-field>
              @if (notAssigned(); as text) {
                <p class="problem" role="alert">{{ text }}</p>
              }
              <div role="status">
                @if (choicePutBack()) {
                  <p>{{ notAssignedMeanwhile }}</p>
                }
              </div>
            </div>
          }
        }
        @if (administrator()) {
          <section>
            <button
              matButton="outlined"
              type="button"
              [disabled]="busy()"
              disabledInteractive
              (click)="deleteTicket()"
            >
              Delete
            </button>
            @if (notDeleted(); as text) {
              <p class="problem" role="alert">{{ text }}</p>
            }
          </section>
        }
      </div>
    } @else {
      <p role="status">Loading the ticket…</p>
    }
  `,
})
export class TicketPage {
  private readonly api = inject(ClubhouseApi);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly destroyed = inject(DestroyRef);

  protected readonly allTickets = areaPageOf(TICKETS);
  protected readonly board = areaPageOf(BOARD);
  protected readonly phasesId = PHASES;
  protected readonly activityId = ACTIVITY;
  protected readonly activityNotLoaded = ACTIVITY_NOT_LOADED;
  protected readonly states = TICKET_STATES;
  protected readonly stateWords = TICKET_STATE_WORDS;
  protected readonly nobody = NOBODY;
  protected readonly nobodyChosen = NOBODY_CHOSEN;
  protected readonly noLongerInTheProject = NO_LONGER_IN_THE_PROJECT;
  protected readonly descriptionRows = DESCRIPTION_ROWS;
  protected readonly addableId = ADDABLE;
  protected readonly peopleNotLoaded = PEOPLE_NOT_LOADED;
  protected readonly addableNotLoaded = ADDABLE_NOT_LOADED;

  private readonly visit = toSignal(inject(ActivatedRoute).paramMap, {
    requireSync: true,
  });
  protected readonly key = computed(
    () => this.visit().get(TICKET_PARAMETER) ?? ''
  );
  /** The last change the server made, until the ticket has been loaded again after it. */
  private madeSinceLoaded: Made | null = null;
  protected readonly held = resource({
    params: () => this.key(),
    loader: ({params: key}) => this.loaded(key),
  });
  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.held, () =>
    this.pageHeading()
  );

  protected readonly editor = computed(() => mayChangeTickets(this.api));
  protected readonly administrator = computed(
    () => this.api.caller()?.role === 'administrator'
  );

  /** The ticket's project, whose people the assignee is chosen from; asked for only by an editor, once per project. */
  protected readonly people = resource({
    params: () =>
      this.editor() && this.held.hasValue()
        ? this.held.value().project.id
        : undefined,
    loader: ({params: project}) => this.api.project(project),
  });
  /** Whom the chooser offers: the project's people, and the assignee where the project names them no longer. */
  protected readonly assignable = computed((): readonly string[] => {
    if (!this.people.hasValue() || !this.held.hasValue()) return [];
    const people = this.people.value().people;
    const assignee = this.held.value().assignee;
    return assignee === null || people.includes(assignee)
      ? people
      : [...people, assignee];
  });
  /** The choice made in the chooser: the ticket's assignee as last loaded, until another is chosen. */
  protected readonly assigneeChosen = linkedSignal<
    Ticket | undefined,
    string | null
  >({
    source: () => (this.held.hasValue() ? this.held.value() : undefined),
    computation: ticket => ticket?.assignee ?? null,
  });

  protected readonly rows = computed(() =>
    this.held.hasValue() ? this.held.value().runs.map(withRunPage) : []
  );

  /** Where the ticket stands, as the Board would place it: by its state and what its latest run says. */
  protected readonly standing = computed(() => {
    const ticket = this.held.value();
    const latestRun = ticket?.runs[0] ?? null;
    const at = {state: ticket?.state ?? 'open', latestRun};
    const column = columnOf(at);
    const says =
      column === 'working' && latestRun === null
        ? UNDER_WAY_WITHOUT_A_RUN
        : (whyItNeedsYou(at) ?? COLUMN_SAYS[column]);
    return {column, name: COLUMN_WORDS[column], says};
  });

  protected readonly draft = this.ofThisTicket<Draft | null>(null);
  /** Whether the ticket next loaded replaces what was typed, as it does on "Load the ticket again". */
  private fillWhenLoaded = false;
  /** What the last save sent, until the ticket loaded after it has landed. */
  private sent: Draft | null = null;
  private readonly changing = this.ofThisTicket(false);
  /** A change is on its way until the ticket read again after it has come or failed: nothing changes a ticket that is being read. */
  protected readonly busy = computed(
    () => this.changing() || this.held.isLoading()
  );
  protected readonly saved = this.ofThisTicket<string | null>(null);
  protected readonly notSaved = this.ofThisTicket<string | null>(null);
  /** Whether the form offers to load the ticket again: the server refused a save as made on an old version, or the ticket read after a save is not as that save left it. */
  protected readonly changedMeanwhile = this.ofThisTicket(false);
  protected readonly notAssigned = this.ofThisTicket<string | null>(null);
  /** Whether a choice of assignee was put back, unsent, since the last change was asked for. */
  protected readonly choicePutBack = this.ofThisTicket(false);
  protected readonly notAssignedMeanwhile = NOT_ASSIGNED_MEANWHILE;
  protected readonly notAdded = this.ofThisTicket<string | null>(null);
  protected readonly notRemoved = this.ofThisTicket<string | null>(null);
  protected readonly notDeleted = this.ofThisTicket<string | null>(null);

  protected readonly addableShown = this.ofThisTicket(false);
  /** The runs that can be added, asked for anew each time their list is opened. */
  protected readonly addable = resource({
    params: () => (this.addableShown() ? this.key() : undefined),
    loader: ({params: key}) => this.api.addableRuns(key),
  });
  /** Whether a run was taken off the ticket since the runs that can be added were read: an open list has yet to offer it. */
  private addableOutOfDate = false;
  protected readonly addableRows = computed(() =>
    this.addable.hasValue() ? this.addable.value().runs.map(withRunPage) : []
  );
  protected readonly phasesShown = this.ofThisTicket(false);
  protected readonly withPhases = computed(() =>
    this.rows().slice(0, MOST_RUNS_WITH_PHASES)
  );
  protected readonly activityShown = this.ofThisTicket(false);
  /** What was done to the ticket, asked for anew each time the activity is opened. */
  protected readonly activity = resource({
    params: () => (this.activityShown() ? this.key() : undefined),
    loader: ({params: key}) => this.api.ticketActivity(key),
  });
  protected readonly activityRows = computed(() =>
    this.activity.hasValue()
      ? this.activity
          .value()
          .activity.map(entry => ({at: entry.at, words: activityWords(entry)}))
      : []
  );
  private readonly assigneeChooser =
    viewChild<ElementRef<HTMLSelectElement>>('assigneeChooser');
  protected readonly tryPeopleAgain = askAgainFocusing(
    this.people,
    () => this.assigneeChooser()?.nativeElement
  );
  private readonly titleField =
    viewChild<ElementRef<HTMLInputElement>>('titleField');
  /** Read as the element: the name alone gives the button's Material component. */
  private readonly addRunButton = viewChild<
    unknown,
    ElementRef<HTMLButtonElement>
  >('addRunButton', {read: ElementRef});

  /** The dialog that asks before the deletion, while it is open. */
  private asking: MatDialogRef<AskingDialog, boolean> | null = null;

  protected handOver(): void {
    showHowToHandOver(this.dialog, {key: this.key()});
  }

  constructor() {
    this.destroyed.onDestroy(() => this.asking?.close());
    effect(() => {
      if (!this.held.hasValue() || this.held.isLoading()) return;
      const ticket = this.held.value();
      untracked(() => {
        this.fill(ticket);
        const outOfDate = this.addableOutOfDate;
        this.addableOutOfDate = false;
        if (outOfDate && this.addableShown()) this.addable.reload();
      });
    });
  }

  /**
   * Gives the form what a ticket just loaded means for it: everything where nothing is typed yet or the ticket was
   * asked for to replace it, and after a save the new version alone, so that what was typed meanwhile stays.
   * Where the ticket is not as that save left it, the form keeps its version, and the server will refuse the next save.
   */
  private fill(ticket: Ticket): void {
    const typed = this.draft();
    const sent = this.sent;
    const everything = this.fillWhenLoaded;
    this.sent = null;
    this.fillWhenLoaded = false;
    if (typed === null || everything) {
      this.draft.set(draftOf(ticket));
    } else if (sent !== null && isAsSaved(ticket, sent)) {
      this.draft.set({...typed, version: ticket.version});
    } else if (sent !== null) {
      this.notSaved.set(CHANGED_SINCE_SAVED);
      this.changedMeanwhile.set(true);
    }
  }

  protected type(typed: Partial<Omit<Draft, 'version'>>): void {
    this.draft.update(draft => (draft === null ? draft : {...draft, ...typed}));
  }

  protected chooseState(chosen: string): void {
    const state = TICKET_STATES.find(each => each === chosen);
    if (state !== undefined) this.type({state});
  }

  protected async save(submitted: Event): Promise<void> {
    submitted.preventDefault();
    const typed = this.draft();
    if (typed === null || this.busy()) return;
    const title = titleIn(typed.title);
    if (title === null) {
      this.refuseToSave(NOT_A_TITLE);
      return;
    }
    if (!isDescription(typed.description)) {
      this.refuseToSave(NOT_A_DESCRIPTION);
      return;
    }
    const {version, description, state} = typed;
    const saved = await this.change(
      key => this.api.changeTicket(key, {version, title, description, state}),
      error => {
        this.notSaved.set(problemText(error));
        this.changedMeanwhile.set(isConflict(error));
      }
    );
    if (!saved) return;
    this.saved.set(`${this.key()} was saved.`);
    this.sent = {version, title, description, state};
    this.loadAfter(MADE_NOT_LOADED_AGAIN.saved);
  }

  /** Says in the form why the page sends nothing of what was typed. */
  private refuseToSave(why: string): void {
    this.forget();
    this.notSaved.set(why);
  }

  /** Reads the ticket as it now is into the form, in place of what was typed. */
  protected loadAgain(): void {
    this.forget();
    this.fillWhenLoaded = true;
    this.held.reload();
    // The button that held the focus goes with what it offered.
    this.titleField()?.nativeElement.focus();
  }

  protected async assign(chooser: HTMLSelectElement): Promise<void> {
    const assignee = this.assigneeChosen();
    if (this.busy()) {
      // Nothing is sent while another change is on its way, so the chooser goes back to what it held.
      chooser.value = assignee ?? NOBODY_CHOSEN;
      this.choicePutBack.set(true);
      return;
    }
    const email = chooser.value === NOBODY_CHOSEN ? null : chooser.value;
    this.assigneeChosen.set(email);
    const assigned = await this.change(
      key => this.api.assignTicket(key, email),
      error => {
        this.notAssigned.set(problemText(error));
        // The chooser shows the ticket's assignee again, so that the same person can be chosen once more.
        this.assigneeChosen.set(assignee);
      }
    );
    if (assigned) this.loadAfter(MADE_NOT_LOADED_AGAIN.assigned);
  }

  protected async addRun(run: RunEverywhere): Promise<void> {
    const added = await this.change(
      key => this.api.addRunToTicket(key, run.checkout, run.id),
      error => {
        this.notAdded.set(problemText(error));
      }
    );
    if (!added) return;
    this.addableShown.set(false);
    // The button that held the focus goes with the list it was in.
    this.addRunButton()?.nativeElement.focus();
    this.loadAfter(MADE_NOT_LOADED_AGAIN.added);
  }

  protected async removeRun(run: RunEverywhere): Promise<void> {
    const removed = await this.change(
      key => this.api.removeRunFromTicket(key, run.checkout, run.id),
      error => {
        this.notRemoved.set(problemText(error));
      }
    );
    if (!removed) return;
    // The button that held the focus goes with its row.
    focusOn(this.pageHeading().nativeElement);
    this.addableOutOfDate = true;
    this.loadAfter(MADE_NOT_LOADED_AGAIN.removed);
  }

  protected async deleteTicket(): Promise<void> {
    if (this.asking !== null || this.busy()) return;
    const visit = this.visit();
    this.asking = askBeforeDeleting(this.dialog, this.key());
    const confirmed = await firstValueFrom(this.asking.afterClosed());
    this.asking = null;
    if (this.left() || this.visit() !== visit) return;
    if (confirmed !== true) return;
    const deleted = await this.change(
      key => this.api.deleteTicket(key),
      error => {
        this.notDeleted.set(problemText(error));
      }
    );
    // Somebody who went to another page while the server was deleting stays there.
    if (!deleted || this.left()) return;
    await this.router.navigate(areaPageOf(TICKETS));
  }

  /** Whether the page is shown no longer, asked anew each time since it can go while the page waits. */
  private left(): boolean {
    return this.destroyed.destroyed;
  }

  /** Loads the ticket again after a change the server made, of which `notLoadedAgain` is said where that fails. */
  private loadAfter(notLoadedAgain: string): void {
    this.madeSinceLoaded = {key: this.key(), notLoadedAgain};
    this.held.reload();
  }

  /** The ticket as the server holds it; where that fails after a change to it was made, the problem says it was made. */
  private async loaded(key: string): Promise<Ticket> {
    try {
      const ticket = await this.api.ticket(key);
      this.madeSinceLoaded = null;
      return ticket;
    } catch (error) {
      const made = this.madeSinceLoaded;
      if (made?.key !== key) throw error;
      throw new Error(made.notLoadedAgain, {cause: error});
    }
  }

  /**
   * Asks the server for one change to the ticket, one at a time, and says whether it was made on the visit that
   * asked for it. A refusal on that visit goes to `refused`.
   */
  private async change(
    ask: (key: string) => Promise<void>,
    refused: (error: unknown) => void
  ): Promise<boolean> {
    if (this.busy()) return false;
    const visit = this.visit();
    const sameVisit = (): boolean => this.visit() === visit;
    this.changing.set(true);
    this.forget();
    try {
      await ask(this.key());
      return sameVisit();
    } catch (error) {
      if (sameVisit()) refused(error);
      return false;
    } finally {
      if (sameVisit()) this.changing.set(false);
    }
  }

  /** Takes away what the page says of the last change, made or not. */
  private forget(): void {
    this.saved.set(null);
    this.notSaved.set(null);
    this.changedMeanwhile.set(false);
    this.notAssigned.set(null);
    this.choicePutBack.set(false);
    this.notAdded.set(null);
    this.notRemoved.set(null);
    this.notDeleted.set(null);
  }

  /** A value that starts anew when another ticket is shown. */
  private ofThisTicket<T>(start: T): WritableSignal<T> {
    return linkedSignal<string, T>({
      source: this.key,
      computation: () => start,
    });
  }
}
