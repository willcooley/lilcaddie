import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {MatButton} from '@angular/material/button';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {
  areaPageOf,
  BOARD,
  PROJECT_OF_TICKETS_PARAMETER,
  runPageOf,
  ticketPageOf,
} from './addresses.js';
import {
  ClubhouseApi,
  type ListedTicket,
  problemText,
  type RunEverywhere,
} from './clubhouse_api.js';
import {focusOn, tryAgainFocusing} from './heading_focus.js';
import {Icon} from './icon.js';
import {PageHelp} from './page_help.js';
import {RunPhases} from './run_phases.js';
import {RunState} from './run_state.js';
import {
  everyTicket,
  isReadyToAccept,
  whyItNeedsYou,
} from './ticket_standing.js';
import {mayChangeTickets} from './ticket_words.js';

/** A ticket that waits for a person, as the list shows it. */
interface Waiting extends ListedTicket {
  readonly ticketPage: readonly string[];
  readonly run: RunEverywhere;
  readonly runPage: readonly string[];
  readonly why: string;
  readonly readyToAccept: boolean;
  readonly whatToDo: string;
}

const TO_ACCEPT =
  'Read what the run did on its page. If it is what the ticket asked for, accept it; if not, change the ticket and hand it over again.';
const TO_LOOK =
  'Open the run to see where it stopped. Approving, rejecting and starting again are done with lilcaddie in the run’s checkout.';

function asWaiting(ticket: ListedTicket): Waiting[] {
  const why = whyItNeedsYou(ticket);
  const run = ticket.latestRun;
  if (why === null || run === null) return [];
  const readyToAccept = isReadyToAccept(ticket);
  return [
    {
      ...ticket,
      ticketPage: ticketPageOf(ticket.key),
      run,
      runPage: runPageOf(run.checkout, run.id),
      why,
      readyToAccept,
      whatToDo: readyToAccept ? TO_ACCEPT : TO_LOOK,
    },
  ];
}

@Component({
  selector: 'clubhouse-needs-you-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, MatButton, PageHelp, RouterLink, RunPhases, RunState],
  template: `
    <h1 #pageHeading>Needs you</h1>
    <clubhouse-page-help>
      <p>
        Agents do the work on a ticket, and stop where a person has to decide.
        This page lists the tickets whose latest run waits for a person, failed,
        was aborted, could not be verified, or completed and waits to be
        accepted, with what to do about each.
      </p>
      <p>
        Accepting a ticket marks it done. Clubhouse approves no run: a run that
        waits for a person is approved or rejected with lilcaddie, in its
        checkout.
      </p>
    </clubhouse-page-help>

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
      @if (waiting().length > 0) {
        <ul class="waiting">
          @for (ticket of waiting(); track ticket.key) {
            <li class="ticket-card">
              <p class="card-head">
                <a class="identifier" [routerLink]="ticket.ticketPage">{{
                  ticket.key
                }}</a>
                <span class="note">{{ ticket.project.name }}</span>
              </p>
              <p class="card-title">{{ ticket.title }}</p>
              <p class="card-needs">{{ ticket.why }}</p>
              <p class="card-run">
                <clubhouse-run-state [state]="ticket.run.state" />
                <span class="note"
                  >{{ ticket.run.loop }} in {{ ticket.run.repository }}</span
                >
              </p>
              <clubhouse-run-phases
                [checkout]="ticket.run.checkout"
                [run]="ticket.run.id"
              />
              <p>{{ ticket.whatToDo }}</p>
              <p class="card-actions">
                <a [routerLink]="ticket.runPage"
                  >See what the run did<span class="unseen">
                    for {{ ticket.key }}</span
                  ></a
                >
                @if (mayChange() && ticket.readyToAccept) {
                  <button
                    matButton="filled"
                    type="button"
                    [attr.aria-label]="'Accept ' + ticket.key + ' as done'"
                    [disabled]="accepting() !== null"
                    disabledInteractive
                    (click)="accept(ticket)"
                  >
                    <clubhouse-icon name="accepted" />Accept as done
                  </button>
                }
              </p>
            </li>
          }
        </ul>
      } @else {
        <p>
          Nothing waits for you. Runs that stop for a person, fail or complete
          show here; the <a [routerLink]="boardPage">Board</a> shows all the
          work.
        </p>
      }
      @if (list.value().olderLeftOut) {
        <p class="note">
          Only the newest {{ list.value().tickets.length }} tickets were looked
          at.
        </p>
      }
    } @else {
      <p role="status">Loading what waits for you…</p>
    }
  `,
})
export class NeedsYouPage {
  private readonly api = inject(ClubhouseApi);

  private readonly visit = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });
  private readonly project = computed(() => {
    const named = this.visit().get(PROJECT_OF_TICKETS_PARAMETER);
    return named === null || named === '' ? undefined : named;
  });

  protected readonly list = resource({
    params: () => ({project: this.project()}),
    loader: ({params}) => everyTicket(this.api, params.project),
  });
  protected readonly waiting = computed((): readonly Waiting[] =>
    this.list.hasValue() ? this.list.value().tickets.flatMap(asWaiting) : []
  );
  protected readonly mayChange = computed(() => mayChangeTickets(this.api));
  protected readonly boardPage = areaPageOf(BOARD);

  /** The key of the ticket being accepted; one is asked of the server at a time. */
  protected readonly accepting = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly said = signal<string | null>(null);

  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.list, () =>
    this.pageHeading()
  );

  protected async accept(ticket: Waiting): Promise<void> {
    if (this.accepting() !== null) return;
    this.accepting.set(ticket.key);
    this.problem.set(null);
    this.said.set(null);
    try {
      await this.api.moveTicket(ticket.key, 'done');
      this.said.set(`${ticket.key} was accepted as done.`);
      this.list.reload();
      focusOn(this.pageHeading().nativeElement);
    } catch (error) {
      this.problem.set(`${ticket.key} was not accepted. ${problemText(error)}`);
    } finally {
      this.accepting.set(null);
    }
  }
}
