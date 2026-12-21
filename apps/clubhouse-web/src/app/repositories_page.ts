import {DatePipe, DOCUMENT} from '@angular/common';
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
import {MatButton} from '@angular/material/button';
import {MatFormField, MatHint, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {RouterLink} from '@angular/router';
import {checkoutPageOf} from './addresses.js';
import {
  ClubhouseApi,
  NOT_SPACES_ALONE,
  problemText,
  type CheckoutList,
  type Level,
  type LinkCode,
} from './clubhouse_api.js';
import {tryAgainFocusing} from './heading_focus.js';
import {Icon} from './icon.js';
import {PageHelp} from './page_help.js';
import {HOW_TO_GET_A_LINK_CODE, IN_NO_PROJECT} from './role_words.js';
import {loadMore, ShowMore} from './show_more.js';

const WHAT_LEAVES: Readonly<Record<Level, string>> = {
  results: 'results: what ran and what passed, without written text',
  full: 'full: every event, with the text written in it',
};

const WHAT_A_CHECKOUT_IS =
  'A checkout is one working copy of a repository. Each one linked here sends this server the records of the work done in it.';

/** The id of the part the Link a checkout button shows and hides. */
const LINKING = 'clubhouse-linking';

type Checkout = CheckoutList['repositories'][number]['checkouts'][number];

/** A checkout as its table shows it, with the address of its own page. */
interface CheckoutRow extends Checkout {
  readonly checkoutPage: readonly string[];
}

const asRow = (checkout: Checkout): CheckoutRow => ({
  ...checkout,
  checkoutPage: checkoutPageOf(checkout.id),
});

@Component({
  selector: 'clubhouse-repositories-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    Icon,
    MatButton,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    PageHelp,
    RouterLink,
    ShowMore,
  ],
  template: `
    <h1 #pageHeading>Repositories</h1>
    <clubhouse-page-help>{{ whatACheckoutIs }}</clubhouse-page-help>

    @if (list.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (list.hasValue()) {
      @let shown = list.value();
      @if (shown.role === 'administrator') {
        <button
          matButton="filled"
          type="button"
          [attr.aria-expanded]="linking()"
          [attr.aria-controls]="linkingId"
          (click)="toggleLinking()"
        >
          <clubhouse-icon name="add" />
          Link a checkout
        </button>
        <div [id]="linkingId">
          @if (linking()) {
            <p>
              A link code lets one checkout link itself to this server. It works
              once, until the time shown with it.
            </p>
            <form class="short-form" (submit)="makeCode($event)">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>Repository</mat-label>
                <input
                  #field
                  matInput
                  name="repository"
                  autocomplete="off"
                  required
                  [pattern]="notSpacesAlone"
                  [value]="repository()"
                  (input)="repository.set(field.value)"
                />
                <mat-hint>The name to list the checkout under</mat-hint>
              </mat-form-field>
              @if (codeProblem(); as text) {
                <p class="problem" role="alert">{{ text }}</p>
              }
              <button
                matButton="filled"
                type="submit"
                [disabled]="making()"
                disabledInteractive
              >
                Make a link code
              </button>
            </form>
            <div role="status">
              @if (linkCode(); as made) {
                <p>
                  Run this in the checkout before
                  <time [attr.datetime]="made.expiresAt">{{
                    made.expiresAt | date
                  }}</time>. The code is shown only once.
                </p>
                <code class="command"
                  >lilcaddie clubhouse link {{ address }} {{ made.code }}</code
                >
                <p>Then run <code>lilcaddie trust</code> there.</p>
              }
            </div>
          }
        </div>
      }

      @for (repository of repositories(); track repository.name) {
        <section>
          <h2 class="identifier">{{ repository.name }}</h2>
          <div
            class="table-area"
            role="region"
            [attr.aria-label]="'Checkouts of ' + repository.name"
            tabindex="0"
          >
            <table class="rows" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col">Checkout</th>
                  <th role="columnheader" scope="col">What it last sent</th>
                  <th role="columnheader" scope="col">Last record</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                @for (checkout of repository.checkouts; track checkout.id) {
                  <tr role="row">
                    <td role="cell" data-label="Checkout">
                      <a
                        class="identifier"
                        [routerLink]="checkout.checkoutPage"
                        >{{ checkout.id }}</a
                      >
                      @if (checkout.revoked) {
                        <span class="note">
                          revoked: nothing more is taken from it
                        </span>
                      }
                    </td>
                    <td role="cell" data-label="What it last sent">
                      {{
                        checkout.level === null
                          ? 'nothing yet'
                          : whatLeaves[checkout.level]
                      }}
                    </td>
                    <td role="cell" data-label="Last record">
                      @if (checkout.lastRecordAt; as at) {
                        <time [attr.datetime]="at">{{ at | date }}</time>
                      } @else {
                        none received
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      } @empty {
        <p>{{ whatACheckoutIs }}</p>
        @if (shown.projects === 0) {
          <p>{{ inNoProject }}</p>
        } @else {
          <section>
            <h2>Link the first checkout</h2>
            <p>No checkout is linked yet, so there is nothing to show.</p>
            <ol>
              <li>
                {{ howToGetALinkCode[shown.role] }}
              </li>
              <li>
                In the checkout, run this command. The address is this server’s,
                <span class="identifier">{{ address }}</span>, and the code
                works until the time shown with it.
                <code
                  >lilcaddie clubhouse link &lt;address&gt; &lt;code&gt;</code
                >
              </li>
              <li>
                Choose how much may be sent, since nothing is until you do. This
                sends what ran and what passed, without written text:
                <code>lilcaddie clubhouse level results</code>
              </li>
              <li>
                Agree to what that changed in the repository. Nothing is sent
                before: <code>lilcaddie trust</code>
              </li>
            </ol>
            <p>The checkout is listed here as soon as it is linked.</p>
          </section>
        }
      }

      <clubhouse-show-more
        things="checkouts"
        [next]="shown.next"
        [adding]="adding()"
        [extended]="extended()"
        [problem]="moreProblem()"
        (more)="showMore($event)"
      />
    } @else {
      <p role="status">Loading the checkouts…</p>
    }
  `,
})
export class RepositoriesPage {
  private readonly api = inject(ClubhouseApi);

  protected readonly address = inject(DOCUMENT).location.origin;
  protected readonly whatLeaves = WHAT_LEAVES;
  protected readonly whatACheckoutIs = WHAT_A_CHECKOUT_IS;
  protected readonly linkingId = LINKING;
  protected readonly notSpacesAlone = NOT_SPACES_ALONE;
  protected readonly howToGetALinkCode = HOW_TO_GET_A_LINK_CODE;
  protected readonly inNoProject = IN_NO_PROJECT;
  protected readonly list = resource({loader: () => this.api.checkouts()});
  protected readonly repositories = computed(() =>
    this.list.hasValue()
      ? this.list.value().repositories.map(({name, checkouts}) => ({
          name,
          checkouts: checkouts.map(asRow),
        }))
      : []
  );

  protected readonly adding = signal(false);
  protected readonly extended = signal(false);
  protected readonly moreProblem = signal<string | null>(null);

  protected readonly linking = signal(false);
  protected readonly repository = signal('');
  protected readonly making = signal(false);
  protected readonly linkCode = signal<LinkCode | null>(null);
  protected readonly codeProblem = signal<string | null>(null);
  // Counts the times Link a checkout was folded: a code asked for before
  // belongs to the form that was folded, and is not shown in the next.
  private folds = 0;

  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.list, () =>
    this.pageHeading()
  );

  protected toggleLinking(): void {
    this.linking.update(shown => !shown);
    if (this.linking()) return;
    this.folds += 1;
    this.linkCode.set(null);
    this.codeProblem.set(null);
    this.repository.set('');
  }

  protected async showMore(after: string | null): Promise<void> {
    if (after === null) return;
    await loadMore(
      {adding: this.adding, extended: this.extended, problem: this.moreProblem},
      () => this.api.checkouts(after),
      more => {
        this.list.update(shown =>
          shown === undefined ? shown : joined(shown, more)
        );
      },
      // The page has one visit: leaving it destroys the page.
      () => true
    );
  }

  protected async makeCode(submitted: Event): Promise<void> {
    submitted.preventDefault();
    if (this.making()) return;
    const folds = this.folds;
    this.making.set(true);
    this.codeProblem.set(null);
    this.linkCode.set(null);
    try {
      const made = await this.api.makeLinkCode(this.repository().trim());
      if (this.folds === folds) this.linkCode.set(made);
    } catch (error) {
      if (this.folds === folds) this.codeProblem.set(problemText(error));
    } finally {
      this.making.set(false);
    }
  }
}

/** Adds the next page; a repository whose checkouts fall on both stays one. */
function joined(shown: CheckoutList, more: CheckoutList): CheckoutList {
  const checkoutsOf = new Map(
    shown.repositories.map(({name, checkouts}) => [name, checkouts])
  );
  for (const {name, checkouts} of more.repositories) {
    checkoutsOf.set(name, [...(checkoutsOf.get(name) ?? []), ...checkouts]);
  }
  return {
    ...more,
    repositories: [...checkoutsOf].map(([name, checkouts]) => ({
      name,
      checkouts,
    })),
  };
}
