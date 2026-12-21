import {DatePipe} from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  Injector,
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
  REPOSITORIES,
  runPageOf,
} from './addresses.js';
import {ClubhouseApi, problemText} from './clubhouse_api.js';
import {tryAgainFocusing} from './heading_focus.js';
import {type RunRow, RunRows, withMoreRuns} from './run_rows.js';
import {loadMore, ShowMore} from './show_more.js';

const SERVER_ADDRESS = /(https?:\/\/[%:.[\]\w-]*[\]\w])/u;

/** The addresses stand at the odd places, with the text around them at the even ones. */
function aroundAddresses(text: string): readonly string[] {
  return text.split(SERVER_ADDRESS);
}

@Component({
  selector: 'clubhouse-checkout-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButton, RouterLink, RunRows, ShowMore],
  template: `
    <nav aria-label="Way back">
      <a [routerLink]="wayBack">{{ wayBackName }}</a>
    </nav>
    <h1 #pageHeading>
      Checkout <span class="identifier">{{ id() }}</span>
    </h1>

    @if (list.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (list.hasValue()) {
      @let shown = list.value();
      <dl class="facts">
        <div>
          <dt>Repository</dt>
          <dd class="identifier">{{ shown.checkout.repository }}</dd>
        </div>
      </dl>
      @if (shown.checkout.revoked) {
        <p #revokedNote tabindex="-1">
          <strong>This checkout is revoked.</strong> The server takes no more
          records from it. What it received before stays below.
        </p>
      }

      @if (shown.refusals.length > 0) {
        <section>
          <h2>Refused records</h2>
          <p>
            The server did not keep these records, for the reason beside each.
            Only the latest are listed.
          </p>
          <ul class="refusals">
            @for (refusal of shown.refusals; track $index) {
              <li>
                <time [attr.datetime]="refusal.at">{{
                  refusal.at | date
                }}</time>
                <span>
                  @for (part of aroundAddresses(refusal.reason); track $index) {
                    @if ($odd) {
                      <span class="identifier">{{ part }}</span>
                    } @else {
                      <ng-container>{{ part }}</ng-container>
                    }
                  }
                </span>
              </li>
            }
          </ul>
        </section>
      }

      <section>
        <h2>Runs</h2>
        @if (rows().length > 0) {
          <clubhouse-run-rows [runs]="rows()" />
        } @else {
          <p>
            No run was received from this checkout. A run is sent when it ends,
            once somebody chose in the checkout how much may be sent.
          </p>
        }

        <clubhouse-show-more
          things="runs"
          [next]="shown.next"
          [adding]="adding()"
          [extended]="extended()"
          [problem]="moreProblem()"
          (more)="showMore($event)"
        />
      </section>

      @if (shown.role === 'administrator' && !shown.checkout.revoked) {
        <section>
          <h2>Stop taking records from this checkout</h2>
          <p>
            Revoke a checkout that is lost, retired or no longer trusted. The
            runs already received stay. Linking it again takes a new link code.
          </p>
          <button
            #revokeButton="matButton"
            matButton="outlined"
            type="button"
            [attr.aria-expanded]="confirming()"
            (click)="confirming.set(!confirming())"
          >
            Revoke
          </button>
          @if (confirming()) {
            <div class="confirm" role="group" aria-label="Confirm revoking">
              <p>The server will refuse every later record from it.</p>
              <button
                matButton="filled"
                class="danger"
                type="button"
                [disabled]="revoking()"
                disabledInteractive
                (click)="revoke()"
              >
                Yes, revoke this checkout
              </button>
              <button
                matButton
                type="button"
                (click)="confirming.set(false); revokeButton.focus()"
              >
                No, keep it linked
              </button>
            </div>
          }
          @if (revokeProblem(); as text) {
            <p class="problem" role="alert">{{ text }}</p>
          }
        </section>
      }
    } @else {
      <p role="status">Loading the runs…</p>
    }
  `,
})
export class CheckoutPage {
  private readonly api = inject(ClubhouseApi);
  protected readonly wayBack = areaPageOf(REPOSITORIES);
  protected readonly wayBackName = REPOSITORIES.name;
  protected readonly aroundAddresses = aroundAddresses;
  private readonly injector = inject(Injector);
  private readonly revokedNote =
    viewChild<ElementRef<HTMLElement>>('revokedNote');

  private readonly visit = toSignal(inject(ActivatedRoute).paramMap, {
    requireSync: true,
  });
  protected readonly id = computed(
    () => this.visit().get(CHECKOUT_PARAMETER) ?? ''
  );
  protected readonly list = resource({
    params: () => this.id(),
    loader: ({params: id}) => this.api.runs(id),
  });
  protected readonly rows = computed((): readonly RunRow[] => {
    if (!this.list.hasValue()) return [];
    const {checkout, runs} = this.list.value();
    return runs.map(run => ({
      ...run,
      runPage: runPageOf(checkout.id, run.id),
    }));
  });

  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.list, () =>
    this.pageHeading()
  );

  protected readonly adding = linkedSignal({
    source: this.id,
    computation: () => false,
  });
  protected readonly extended = linkedSignal({
    source: this.id,
    computation: () => false,
  });
  protected readonly moreProblem = linkedSignal<string, string | null>({
    source: this.id,
    computation: () => null,
  });

  protected readonly confirming = linkedSignal({
    source: this.id,
    computation: () => false,
  });
  protected readonly revoking = linkedSignal({
    source: this.id,
    computation: () => false,
  });
  protected readonly revokeProblem = linkedSignal<string, string | null>({
    source: this.id,
    computation: () => null,
  });
  // Counts the lists a revocation put in place of the one shown: a page of
  // runs asked for before one did belongs to the list it replaced.
  private revokedLists = 0;

  protected async showMore(after: string | null): Promise<void> {
    if (after === null) return;
    const id = this.id();
    const visit = this.visit();
    const list = this.revokedLists;
    await loadMore(
      {adding: this.adding, extended: this.extended, problem: this.moreProblem},
      () => this.api.runs(id, after),
      more => {
        this.list.update(shown => withMoreRuns(shown, more));
      },
      () => this.visit() === visit && this.revokedLists === list
    );
  }

  protected async revoke(): Promise<void> {
    if (this.revoking()) return;
    const id = this.id();
    const visit = this.visit();
    // The answer holds wherever this checkout is shown, a later visit too, but
    // a later visit's own revocation outranks this one's failure; the busy
    // state is this visit's, and leaving it cleared it.
    const sameCheckout = (): boolean => this.id() === id;
    this.revoking.set(true);
    this.revokeProblem.set(null);
    try {
      const now = await this.api.revoke(id);
      if (!sameCheckout()) return;
      this.confirming.set(false);
      this.revokedLists += 1;
      this.adding.set(false);
      this.extended.set(false);
      this.moreProblem.set(null);
      this.list.set(now);
      // The button that held the focus is gone.
      afterNextRender(() => this.revokedNote()?.nativeElement.focus(), {
        injector: this.injector,
      });
    } catch (error) {
      if (sameCheckout() && (this.visit() === visit || !this.revoking())) {
        this.revokeProblem.set(problemText(error));
      }
    } finally {
      if (this.visit() === visit) this.revoking.set(false);
    }
  }
}
