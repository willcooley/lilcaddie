import {Location} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  inject,
  linkedSignal,
  resource,
  signal,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {MatButton} from '@angular/material/button';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
  RouterLink,
  type Event as RouterEvent,
} from '@angular/router';
import {filter} from 'rxjs';
import {ClubhouseApi, isNotFound} from './clubhouse_api.js';
import {focusOn, tryAgainFocusing} from './heading_focus.js';
import {
  NewPasswordField,
  NOT_REFUSED,
  passwordRefusalOf,
} from './new_password_field.js';

const NO_SECRET =
  'This link cannot be used. Ask an administrator for a new one. If you loaded this page anew, open the link again from where it was sent: it works while it is unused.';

const endsNavigation = (event: RouterEvent): boolean =>
  event instanceof NavigationEnd ||
  event instanceof NavigationSkipped ||
  event instanceof NavigationCancel ||
  event instanceof NavigationError;

@Component({
  selector: 'clubhouse-set-password-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, NewPasswordField, RouterLink],
  template: `
    <h1 #pageHeading>Set your password</h1>
    <div role="status">
      @if (done()) {
        @if (somebodyKnown()) {
          <p>Your password is set. Sign out, then sign in with it.</p>
        } @else {
          <p>Your password is set. You can sign in with it now.</p>
        }
      }
    </div>
    @if (done()) {
      @if (!somebodyKnown()) {
        <p><a routerLink="/">Go to the sign-in form</a></p>
      }
    } @else if (secret() === null) {
      <p class="problem" role="alert">{{ noSecret }}</p>
    } @else if (account.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      @if (!isNotFound(error)) {
        <button matButton="outlined" type="button" (click)="tryAgain()">
          Try again
        </button>
      }
    } @else if (account.hasValue()) {
      <p>
        This is the account of {{ account.value().name }}, who signs in with the
        email address {{ account.value().email }}.
      </p>
      <form class="short-form" (submit)="setPassword($event)">
        <clubhouse-new-password-field
          [(typed)]="password"
          [refusal]="refusal().newPassword"
        />
        @if (refusal().request; as text) {
          <p class="problem" role="alert">{{ text }}</p>
        }
        <button
          matButton="filled"
          type="submit"
          [disabled]="busy()"
          disabledInteractive
        >
          Set password
        </button>
      </form>
    } @else {
      <p role="status">Loading whose account this link is for…</p>
    }
  `,
})
export class SetPasswordPage {
  private readonly api = inject(ClubhouseApi);
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  protected readonly noSecret = NO_SECRET;
  protected readonly isNotFound = isNotFound;
  /** The secret of the setup link, until the password is set. */
  protected readonly secret = signal<string | null>(null);
  protected readonly done = signal(false);
  protected readonly somebodyKnown = this.api.somebodyKnown;
  protected readonly account = resource({
    params: () => this.secret() ?? undefined,
    loader: ({params: secret}) => this.api.openSetupLink(secret),
  });
  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.account, () =>
    this.pageHeading()
  );

  protected readonly password = this.ofThisLink('');
  protected readonly busy = this.ofThisLink(false);
  protected readonly refusal = this.ofThisLink(NOT_REFUSED);

  constructor() {
    this.takeSecret();
    // A setup link opened over this page changes only what follows the "#", so the page is not made anew; and where
    // a navigation away from here fails, the router writes back the address it knows, secret included.
    this.router.events
      .pipe(filter(endsNavigation), takeUntilDestroyed())
      .subscribe(() => {
        this.takeSecret();
      });
  }

  /** Takes the secret, where the address holds one, out of the address and of the browser's history. */
  private takeSecret(): void {
    const address = this.router.parseUrl(this.location.path(true));
    const secret = address.fragment;
    if (secret === null || secret === '') return;
    address.fragment = null;
    this.location.replaceState(
      this.router.serializeUrl(address),
      '',
      this.location.getState()
    );
    this.done.set(false);
    this.secret.set(secret);
  }

  protected async setPassword(submitted: Event): Promise<void> {
    submitted.preventDefault();
    const secret = this.secret();
    if (secret === null || this.busy()) return;
    const sameLink = (): boolean => this.secret() === secret;
    this.busy.set(true);
    this.refusal.set(NOT_REFUSED);
    try {
      await this.api.setPassword(secret, this.password());
      if (!sameLink()) return;
      this.done.set(true);
      this.secret.set(null);
      // The button that held the focus goes with the form.
      focusOn(this.pageHeading().nativeElement);
    } catch (error) {
      if (sameLink()) this.refusal.set(passwordRefusalOf(error));
    } finally {
      if (sameLink()) this.busy.set(false);
    }
  }

  /** A value that starts anew when another link is opened, and once this one is used. */
  private ofThisLink<T>(start: T): WritableSignal<T> {
    return linkedSignal<string | null, T>({
      source: this.secret,
      computation: () => start,
    });
  }
}
