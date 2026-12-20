import {DOCUMENT, Location} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  inject,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {MatFormField, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {Router} from '@angular/router';
import {ClubhouseApi, isNotSignedIn, problemText} from './clubhouse_api.js';
import {tryAgainFocusing} from './heading_focus.js';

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
          Clubhouse shows what it holds only to people who have a key. Ask
          whoever runs this server for the reader’s key, or for the
          administrator’s key if you link checkouts.
        </p>
        <form class="short-form" (submit)="signIn($event)">
          <mat-form-field appearance="outline">
            <mat-label>Key</mat-label>
            <input
              #field
              matInput
              type="password"
              name="key"
              autocomplete="current-password"
              required
              (input)="key.set(field.value)"
            />
          </mat-form-field>
          @if (problem(); as text) {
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
  protected readonly key = signal('');
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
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

  protected async signIn(submitted: Event): Promise<void> {
    submitted.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.problem.set(null);
    try {
      await this.api.signIn(this.key());
      await this.router.navigateByUrl(this.location.path(), {
        replaceUrl: true,
      });
    } catch (error) {
      this.problem.set(isNotSignedIn(error) ? KEY_REFUSED : problemText(error));
    } finally {
      this.busy.set(false);
    }
  }
}
