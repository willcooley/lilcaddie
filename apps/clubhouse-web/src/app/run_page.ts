import {DatePipe} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  linkedSignal,
  resource,
  viewChild,
} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {MatButton} from '@angular/material/button';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {
  areaPageOf,
  CHECKOUT_PARAMETER,
  checkoutPageOf,
  RUN_PARAMETER,
  RUNS,
  ticketPageOf,
  TICKETS,
} from './addresses.js';
import {ClubhouseApi, problemText} from './clubhouse_api.js';
import {tryAgainFocusing} from './heading_focus.js';
import {RunState} from './run_state.js';
import {TrustMark} from './trust_mark.js';
import {WrittenText} from './written_text.js';

@Component({
  selector: 'clubhouse-run-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButton, RouterLink, RunState, TrustMark, WrittenText],
  template: `
    <nav aria-label="Way back">
      <a [routerLink]="runsPage">{{ runsArea }}</a>
      <a [routerLink]="checkoutPage()"
        >Checkout <span class="identifier">{{ ids().checkout }}</span></a
      >
    </nav>
    <h1 #pageHeading>
      Run <span class="identifier">{{ ids().run }}</span>
    </h1>

    @if (held.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (held.hasValue()) {
      @let run = held.value();
      <p><clubhouse-run-state [state]="run.state" [mark]="run.mark" /></p>
      <dl class="facts">
        <div>
          <dt>Kind of work</dt>
          <dd>{{ run.loop }}</dd>
        </div>
        <div>
          <dt>Received</dt>
          <dd>
            <time [attr.datetime]="run.receivedAt">{{
              run.receivedAt | date
            }}</time>
          </dd>
        </div>
      </dl>

      <section class="trust" aria-label="How far this record can be trusted">
        <div role="status">
          <clubhouse-trust-mark [mark]="run.mark" />
          <p class="note">
            {{ checkedNow() ? 'Checked again' : 'Last checked' }}
            <time [attr.datetime]="run.checkedAt">{{
              run.checkedAt | date
            }}</time>
          </p>
        </div>
        <button
          matButton="outlined"
          type="button"
          [disabled]="checking()"
          disabledInteractive
          (click)="checkAgain()"
        >
          Check again
        </button>
        @if (problem(); as text) {
          <p class="problem" role="alert">{{ text }}</p>
        }
      </section>

      @if (run.goal; as goal) {
        <p>What this run set out to do:</p>
        <clubhouse-written-text [text]="goal" />
      } @else if (run.level === 'results') {
        <p>
          The goal is not shown, because this record was sent without the text
          people and agents wrote.
        </p>
      }

      @if (tickets().length > 0) {
        <section>
          <h2>{{ ticketsArea }}</h2>
          <ul class="listed" role="list">
            @for (ticket of tickets(); track ticket.key) {
              <li>
                <a class="identifier" [routerLink]="ticket.page">{{
                  ticket.key
                }}</a>&ngsp;<span>{{ ticket.title }}</span>
              </li>
            }
          </ul>
        </section>
      }

      @if (run.phases.length > 0) {
        <p>The work went through these phases, each with its checks:</p>
      } @else {
        <p>This record holds no phase.</p>
      }
      @for (phase of run.phases; track $index) {
        <section>
          <h2>{{ phase.name }}</h2>
          @if (phase.checks.length > 0) {
            <ul class="checks">
              @for (check of phase.checks; track $index) {
                <li>
                  <span>{{ check.name }}</span>&ngsp;<strong
                    [class.failed]="!check.passed"
                    >{{ check.passed ? 'passed' : 'failed' }}</strong
                  >
                </li>
              }
            </ul>
          } @else {
            <p>The record holds no check of this phase.</p>
          }
        </section>
      }
    } @else {
      <p role="status">Loading the run…</p>
    }
  `,
})
export class RunPage {
  private readonly api = inject(ClubhouseApi);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, {
    requireSync: true,
  });

  protected readonly ids = computed(() => ({
    checkout: this.params().get(CHECKOUT_PARAMETER) ?? '',
    run: this.params().get(RUN_PARAMETER) ?? '',
  }));
  protected readonly runsPage = areaPageOf(RUNS);
  protected readonly runsArea = RUNS.name;
  protected readonly checkoutPage = computed(() =>
    checkoutPageOf(this.ids().checkout)
  );
  protected readonly held = resource({
    params: () => this.ids(),
    loader: ({params: {checkout, run}}) => this.api.run(checkout, run),
  });
  protected readonly ticketsArea = TICKETS.name;
  /** The tickets the run is on, each with the address of its page. */
  protected readonly tickets = computed(() =>
    this.held.hasValue()
      ? this.held
          .value()
          .tickets.map(ticket => ({...ticket, page: ticketPageOf(ticket.key)}))
      : []
  );

  protected readonly checking = linkedSignal({
    source: this.ids,
    computation: () => false,
  });
  protected readonly checkedNow = linkedSignal({
    source: this.ids,
    computation: () => false,
  });
  protected readonly problem = linkedSignal<
    {checkout: string; run: string},
    string | null
  >({source: this.ids, computation: () => null});

  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.held, () =>
    this.pageHeading()
  );

  protected async checkAgain(): Promise<void> {
    if (this.checking()) return;
    const ids = this.ids();
    this.checking.set(true);
    this.problem.set(null);
    try {
      const answer = await this.api.checkAgain(ids.checkout, ids.run);
      if (this.ids() !== ids) return;
      this.held.update(run => (run === undefined ? run : {...run, ...answer}));
      this.checkedNow.set(true);
    } catch (error) {
      if (this.ids() === ids) this.problem.set(problemText(error));
    } finally {
      if (this.ids() === ids) this.checking.set(false);
    }
  }
}
