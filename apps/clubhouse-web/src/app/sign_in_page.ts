import {DOCUMENT, Location} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  inject,
  resource,
  signal,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {MatFormField, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {Router} from '@angular/router';
import {ClubhouseApi, isNotSignedIn, problemText} from './clubhouse_api.js';
import {tryAgainFocusing} from './heading_focus.js';

const PASSWORD_REFUSED =
  'The email address or the password is not right, or the account is off.';
const KEY_REFUSED = 'The server did not take that key. Check it and try again.';

/** The server's address that begins a sign-in with a company account. */
const COMPANY_SIGN_IN = '/oauth2/authorization/company';

/** What the server puts in the page's address, under this name, where it refused a sign-in. */
const REFUSAL_MARK = 'sign-in';
const REFUSALS: ReadonlyMap<string, string> = new Map([
  [
    'refused',
    'The sign-in could not be completed. Try again, or ask whoever runs this server.',
  ],
  [
    'no-verified-email',
    'Your company account has no verified email address, so Clubhouse cannot tell who you are.',
  ],
]);

@Component({
  selector: 'clubhouse-sign-in-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatFormField, MatInput, MatLabel],
  template: `
    <h1 #pageHeading>Sign in</h1>
    @if (!secure) {
      <p class="problem" role="alert">
        Signing in needs HTTPS. This page was opened without it, so what you
        send could be read on its way to the server. Open the address that
        starts with https:// instead, or ask whoever runs this server for it.
      </p>
    } @else if (how.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (how.hasValue()) {
      @if (how.value().way === 'company') {
        <p>
          Clubhouse shows what it holds only to people who are signed in. You
          sign in with the account your organisation gave you.
        </p>
        @if (refusal; as text) {
          <p class="problem" role="alert">{{ text }}</p>
        }
        <button matButton="filled" type="button" (click)="signInByCompany()">
          Sign in with your company account
        </button>
      } @else {
        <p>
          Clubhouse shows what it holds only to people who are signed in. If you
          have no account yet, ask an administrator to add you.
        </p>
        <form class="short-form" (submit)="signInWithPassword($event)">
          <mat-form-field appearance="outline">
            <mat-label>Email address</mat-label>
            <input
              #emailField
              matInput
              type="text"
              name="email"
              inputmode="email"
              autocapitalize="none"
              spellcheck="false"
              autocomplete="username"
              required
              (input)="email.set(emailField.value)"
            />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Password</mat-label>
            <input
              #passwordField
              matInput
              type="password"
              name="password"
              autocomplete="current-password"
              required
              (input)="password.set(passwordField.value)"
            />
          </mat-form-field>
          @if (passwordProblem(); as text) {
            <p class="problem" role="alert">{{ text }}</p>
          }
          <button
            matButton="filled"
            type="submit"
            [disabled]="busy()"
            disabledInteractive
          >
            Sign in
          </button>
        </form>

        <h2>Sign in with a key</h2>
        <p>
          Whoever runs this server can give you the reader’s key, or the
          administrator’s key if you link checkouts.
        </p>
        <form class="short-form" (submit)="signInWithKey($event)">
          <mat-form-field appearance="outline">
            <mat-label>Key</mat-label>
            <input
              #keyField
              matInput
              type="password"
              name="key"
              autocomplete="current-password"
              required
              (input)="key.set(keyField.value)"
            />
          </mat-form-field>
          @if (keyProblem(); as text) {
            <p class="problem" role="alert">{{ text }}</p>
          }
          <button
            matButton="outlined"
            type="submit"
            [disabled]="busy()"
            disabledInteractive
          >
            Sign in with a key
          </button>
        </form>
      }
    } @else {
      <p role="status">Loading how to sign in…</p>
    }
  `,
})
export class SignInPage {
  private readonly api = inject(ClubhouseApi);
  private readonly document = inject(DOCUMENT);
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  /** Not everything that runs a page says whether it is secure. */
  protected readonly secure =
    !('isSecureContext' in globalThis) || isSecureContext;
  protected readonly how = resource({loader: () => this.api.session()});
  protected readonly refusal = this.refusalRead();
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly key = signal('');
  /** Whether either form is signing in: one sign-in is under way at a time. */
  protected readonly busy = signal(false);
  protected readonly passwordProblem = signal<string | null>(null);
  protected readonly keyProblem = signal<string | null>(null);
  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.how, () =>
    this.pageHeading()
  );

  /**
   * Why the server refused a sign-in, where the address says it did.
   * The mark is taken out of the address, so that a later sign-in page there does not say it again.
   */
  private refusalRead(): string | null {
    const address = this.router.parseUrl(this.location.path());
    const {[REFUSAL_MARK]: mark, ...others}: Record<string, unknown> =
      address.queryParams;
    if (mark === undefined) return null;
    address.queryParams = others;
    this.location.replaceState(
      this.router.serializeUrl(address),
      '',
      this.location.getState()
    );
    return typeof mark === 'string' ? (REFUSALS.get(mark) ?? null) : null;
  }

  protected signInByCompany(): void {
    this.document.location.assign(COMPANY_SIGN_IN);
  }

  protected async signInWithPassword(submitted: Event): Promise<void> {
    submitted.preventDefault();
    await this.signIn(
      () => this.api.signInWithPassword(this.email().trim(), this.password()),
      this.passwordProblem,
      PASSWORD_REFUSED
    );
  }

  protected async signInWithKey(submitted: Event): Promise<void> {
    submitted.preventDefault();
    await this.signIn(
      () => this.api.signIn(this.key()),
      this.keyProblem,
      KEY_REFUSED
    );
  }

  /** Signs in, then shows the page that was asked for; `problem` is given why not, which is `refused` where the server did not take what was typed. */
  private async signIn(
    asking: () => Promise<unknown>,
    problem: WritableSignal<string | null>,
    refused: string
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.passwordProblem.set(null);
    this.keyProblem.set(null);
    try {
      await asking();
      await this.router.navigateByUrl(this.location.path(), {
        replaceUrl: true,
      });
    } catch (error) {
      problem.set(isNotSignedIn(error) ? refused : problemText(error));
    } finally {
      this.busy.set(false);
    }
  }
}
