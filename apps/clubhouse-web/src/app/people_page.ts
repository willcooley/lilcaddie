import {Clipboard} from '@angular/cdk/clipboard';
import {DatePipe, DOCUMENT} from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  Injector,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {MatDialog, type MatDialogRef} from '@angular/material/dialog';
import {MatFormField, MatHint, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {firstValueFrom} from 'rxjs';
import {setupLinkPathOf} from './addresses.js';
import type {AskingDialog} from './asking_dialog.js';
import {
  type Account,
  type AccountList,
  ClubhouseApi,
  isConflict,
  isNotFound,
  problemText,
  type SetupLink,
} from './clubhouse_api.js';
import {isEmailAddress, NOT_AN_ADDRESS} from './email_address.js';
import {focusOn, tryAgainFocusing} from './heading_focus.js';
import {Icon} from './icon.js';
import {markInvalid} from './invalid_field.js';
import {PageHelp} from './page_help.js';
import {askBeforeSwitchingOff} from './switch_off_dialog.js';

const WHAT_AN_ACCOUNT_IS =
  'An account lets one person sign in to this server with their email address and a password that only they know.';

const ADDED_NOT_LOADED_AGAIN =
  'The account was added, but the list could not be loaded again.';
const SWITCHED_NOT_LOADED_AGAIN =
  'The account was switched, but the list could not be loaded again.';

/** The most characters a person's name has, as the server limits it. */
const LONGEST_NAME = 100;
/** With `u` a character is a code point, as the server counts them. */
const A_NAME = new RegExp(`^.{1,${LONGEST_NAME}}$`, 'su');
const NOT_A_NAME = `Give a name of 1 to ${LONGEST_NAME} characters.`;

const COPIED = 'The link is copied.';
const NOT_COPIED =
  'The link could not be copied. Select it and copy it yourself.';

/** The ids of what the page says is wrong with a field, which describes that field. */
const NAME_PROBLEM = 'clubhouse-person-name-problem';
const EMAIL_PROBLEM = 'clubhouse-person-email-problem';
const NOT_ADDED = 'clubhouse-person-not-added';

/** A setup link as the page shows it: whose account it is for, and the address that opens it. */
interface LinkShown {
  readonly account: string;
  readonly name: string;
  readonly address: string;
  readonly expiresAt: string;
}

/** Why something asked of one account was not done. */
interface AccountProblem {
  readonly account: string;
  readonly text: string;
}

/** Why an account was not added. */
interface NotAdded {
  readonly text: string;
  /** The address asked for, in lower case as the server keeps it, where an account may have it already. */
  readonly mayBeTaken: string | null;
}

/** What the page says as a status. Each has its own number, so that the same words said twice are read out twice. */
interface Said {
  readonly number: number;
  readonly text: string;
}

@Component({
  selector: 'clubhouse-people-page',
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
  ],
  styles: `
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
  `,
  template: `
    <h1 #pageHeading>People</h1>
    <clubhouse-page-help>
      <p>{{ whatAnAccountIs }}</p>
      <p>
        They choose the password themselves, by a setup link you send them. Make
        a new link for somebody who lost theirs or forgot their password.
      </p>
      <p>
        Switching an account off signs its person out and keeps them out.
        Switched on again, it takes the password it had.
      </p>
    </clubhouse-page-help>

    @if (link(); as shown) {
      <div class="short-form">
        <p>
          Send this link to {{ shown.name }}, who sets their password with it.
          It is shown only now, and any link made for them before no longer
          works.
        </p>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Setup link for {{ shown.name }}</mat-label>
          <input
            #linkField
            matInput
            readonly
            autocomplete="off"
            [value]="shown.address"
          />
          <mat-hint>
            It works once and for 72 hours, until
            <time [attr.datetime]="shown.expiresAt">{{
              shown.expiresAt | date
            }}</time>.
          </mat-hint>
        </mat-form-field>
        <button
          matButton="outlined"
          type="button"
          (click)="copy(shown.address)"
        >
          Copy
        </button>
      </div>
    }
    <div role="status">
      @if (said(); as latest) {
        @for (told of [latest]; track told.number) {
          <p>{{ told.text }}</p>
        }
      }
    </div>
    @if (problemWithoutPlace(); as text) {
      <p class="problem" role="alert">{{ text }}</p>
    }

    @if (list.error(); as error) {
      <!-- Drawn anew to be read again: while the dialog asked, the page behind it was hidden from screen readers. -->
      @for (told of [timesTold()]; track told) {
        <p class="problem" role="alert">{{ error.message }}</p>
      }
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (list.hasValue()) {
      <form class="short-form" novalidate (submit)="add($event)">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Name</mat-label>
          <input
            #nameField
            matInput
            name="name"
            autocomplete="off"
            required
            [aria-describedby]="nameProblem() === null ? '' : nameProblemId"
            [value]="name()"
            (input)="name.set(nameField.value)"
          />
        </mat-form-field>
        @if (nameProblem(); as text) {
          <p class="problem" role="alert" [id]="nameProblemId">{{ text }}</p>
        }
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Email address</mat-label>
          <input
            #emailField
            matInput
            type="text"
            name="email"
            inputmode="email"
            autocapitalize="none"
            spellcheck="false"
            autocomplete="off"
            required
            [aria-describedby]="emailDescribedBy()"
            [value]="email()"
            (input)="email.set(emailField.value)"
          />
        </mat-form-field>
        @if (emailProblem(); as text) {
          <p class="problem" role="alert" [id]="emailProblemId">{{ text }}</p>
        }
        @if (notAdded(); as problem) {
          <p class="problem" role="alert" [id]="notAddedId">
            {{ problem.text }}
          </p>
        }
        <button
          matButton="filled"
          type="submit"
          [disabled]="changing()"
          disabledInteractive
        >
          <clubhouse-icon name="add" />
          Add a person
        </button>
      </form>

      @let accounts = list.value().accounts;
      @if (accounts.length > 0) {
        <h2>Accounts</h2>
        <div
          class="table-area"
          role="region"
          aria-label="Accounts"
          tabindex="0"
        >
          <table class="rows" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">Person</th>
                <th role="columnheader" scope="col">Account</th>
                <th role="columnheader" scope="col">Password</th>
                <th role="columnheader" scope="col">Sign-in</th>
                <th role="columnheader" scope="col">Actions</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              @for (account of accounts; track account.id) {
                <tr #row role="row">
                  <td role="cell" data-label="Person">
                    {{ account.name }}
                    <span class="note">{{ account.email }}</span>&ngsp;
                  </td>
                  <td role="cell" data-label="Account">
                    <span
                      class="state"
                      [attr.data-tone]="account.on ? 'proceed' : 'caution'"
                      >{{ account.on ? 'On' : 'Off' }}</span>&ngsp;
                  </td>
                  <td role="cell" data-label="Password">
                    {{
                      account.passwordSet ? 'Password set' : 'No password yet'
                    }}
                  </td>
                  <td role="cell" data-label="Sign-in">
                    @if (account.lastSignedInAt; as at) {
                      Last signed in
                      <time [attr.datetime]="at">{{ at | date }}</time>
                    } @else {
                      Never signed in
                    }
                  </td>
                  <td role="cell" data-label="Actions">
                    <div class="actions">
                      @if (account.on) {
                        <button
                          matButton="outlined"
                          type="button"
                          [attr.aria-label]="
                            'Make a setup link for ' + account.name
                          "
                          [disabled]="changing()"
                          disabledInteractive
                          (click)="makeLink(account)"
                        >
                          Make a setup link
                        </button>
                      }
                      <!-- One button for both ways, so that it keeps the focus once the account is switched. -->
                      @if (!account.own || !account.on) {
                        <button
                          matButton="outlined"
                          type="button"
                          [attr.aria-label]="
                            (account.on ? 'Switch off ' : 'Switch on ') +
                            account.name
                          "
                          [disabled]="changing()"
                          disabledInteractive
                          (click)="
                            account.on
                              ? switchOff(account, row, $event.currentTarget)
                              : switchOn(account)
                          "
                        >
                          {{ account.on ? 'Switch off' : 'Switch on' }}
                        </button>
                      }
                    </div>
                    @if (notDone(); as problem) {
                      @if (problem.account === account.id) {
                        <p class="problem" role="alert">{{ problem.text }}</p>
                      }
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p>{{ whatAnAccountIs }}</p>
        <p>Nobody has an account yet. Add the first person above.</p>
      }
    } @else {
      <p role="status">Loading the accounts…</p>
    }
  `,
})
export class PeoplePage {
  private readonly api = inject(ClubhouseApi);
  private readonly clipboard = inject(Clipboard);
  private readonly dialog = inject(MatDialog);
  private readonly destroyed = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);

  protected readonly whatAnAccountIs = WHAT_AN_ACCOUNT_IS;
  protected readonly nameProblemId = NAME_PROBLEM;
  protected readonly emailProblemId = EMAIL_PROBLEM;
  protected readonly notAddedId = NOT_ADDED;

  /** What to say where the list cannot be loaded again after a change; nothing once a list with the change has come. */
  private changedNotLoadedAgain: string | null = null;
  /** How many times the list was to be loaded again, by which a load knows that it was asked for too early. */
  private timesOutOfDate = 0;
  /** Whether the list was asked for again and has yet to settle, which may take away what holds the focus. */
  private focusMayGo = false;
  protected readonly list = resource({loader: () => this.loaded()});
  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.list, () =>
    this.pageHeading()
  );

  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly nameProblem = signal<string | null>(null);
  protected readonly emailProblem = signal<string | null>(null);
  protected readonly notAdded = signal<NotAdded | null>(null);
  protected readonly notDone = signal<AccountProblem | null>(null);
  /** Whether an account that is listed has the address refused: a full server is refused alike, but for its words. */
  private readonly addressTaken = computed(() => {
    const address = this.notAdded()?.mayBeTaken ?? null;
    return (
      address !== null &&
      this.list.hasValue() &&
      this.list.value().accounts.some(({email}) => email === address)
    );
  });
  protected readonly emailDescribedBy = computed(() => {
    if (this.emailProblem() !== null) return EMAIL_PROBLEM;
    return this.addressTaken() ? NOT_ADDED : '';
  });
  /** Why the last change was not made, where the form or the row that would say so is not shown. */
  protected readonly problemWithoutPlace = computed(() => {
    const notDone = this.notDone();
    if (!this.list.hasValue()) {
      return notDone?.text ?? this.notAdded()?.text ?? null;
    }
    const {accounts} = this.list.value();
    const listed = accounts.some(({id}) => id === notDone?.account);
    return listed ? null : (notDone?.text ?? null);
  });
  /** Whether a change is asked for: one at a time, so that no setup link takes the place of one nobody has seen. */
  protected readonly changing = signal(false);
  protected readonly said = signal<Said | null>(null);
  private timesSaid = 0;
  /** The setup link made last, which nothing but this page holds. */
  protected readonly link = signal<LinkShown | null>(null);

  private readonly nameControl = viewChild('nameField', {read: MatInput});
  private readonly emailControl = viewChild('emailField', {read: MatInput});
  private readonly linkField =
    viewChild<ElementRef<HTMLInputElement>>('linkField');
  /** The dialog that asks before an account is switched off, while it is open. */
  private asking: MatDialogRef<AskingDialog, boolean> | null = null;
  /** How many times the alert has been drawn anew once the dialog closed, so that it is read again. */
  protected readonly timesTold = signal(0);

  constructor() {
    this.destroyed.onDestroy(() => this.asking?.close());
    effect(() => {
      markInvalid(this.nameControl(), this.nameProblem() !== null);
      markInvalid(this.emailControl(), this.emailDescribedBy() !== '');
    });
    effect(() => {
      const status = this.list.status();
      if (status === 'loading' || status === 'reloading') return;
      const mayGo = this.focusMayGo;
      this.focusMayGo = false;
      if (!mayGo) return;
      // The button that holds the focus goes with the list, with its row, or where its account no longer offers it.
      const held = this.document.activeElement;
      // Where nothing holds the focus, as after a click beside every control, none can be lost.
      if (held === null || held === this.document.body) return;
      const row = held.closest('tr');
      afterNextRender(
        () => {
          this.focusAgainWhereLost(row);
        },
        {injector: this.injector}
      );
    });
  }

  protected async add(submitted: Event): Promise<void> {
    submitted.preventDefault();
    if (this.changing()) return;
    const name = this.name().trim();
    const email = this.email().trim();
    this.forget();
    this.nameProblem.set(A_NAME.test(name) ? null : NOT_A_NAME);
    this.emailProblem.set(isEmailAddress(email) ? null : NOT_AN_ADDRESS);
    if (this.nameProblem() !== null || this.emailProblem() !== null) return;
    await this.change(
      async () => {
        const added = await this.api.addAccount(name, email);
        this.showLink({id: added.id, name}, added);
        this.name.set('');
        this.email.set('');
        this.say(`${name} was added.`);
        this.changedNotLoadedAgain = ADDED_NOT_LOADED_AGAIN;
        this.loadAgain();
      },
      error => {
        this.notAdded.set({
          text: problemText(error),
          mayBeTaken: isConflict(error) ? email.toLowerCase() : null,
        });
      }
    );
  }

  protected async makeLink(account: Account): Promise<void> {
    await this.changeAccount(account, async () => {
      this.showLink(account, await this.api.makeSetupLink(account.id));
    });
  }

  protected copy(address: string): void {
    this.say(this.clipboard.copy(address) ? COPIED : NOT_COPIED);
  }

  protected async switchOff(
    account: Account,
    row: HTMLElement,
    pressed: EventTarget | null
  ): Promise<void> {
    if (this.asking !== null || this.changing()) return;
    this.asking = askBeforeSwitchingOff(this.dialog, account.name);
    const confirmed = await firstValueFrom(this.asking.afterClosed());
    this.asking = null;
    if (this.destroyed.destroyed) return;
    if (!row.isConnected) {
      // The list went while the dialog asked, and with it the place to say why the account was not switched off.
      this.timesTold.update(times => times + 1);
      if (confirmed === true) {
        this.say(
          `${account.name} was not switched off: the list could not be loaded again.`
        );
      }
      focusOn(this.pageHeading().nativeElement);
      return;
    }
    // A browser that does not focus a clicked button leaves the focus on the body once the dialog is closed.
    this.focusAgainWhereLost(row, pressed);
    if (confirmed !== true) return;
    await this.changeAccount(account, async () => {
      await this.api.switchOff(account.id);
      // The server takes no setup link made before.
      if (this.link()?.account === account.id) this.link.set(null);
      this.say(`${account.name} was switched off.`);
      this.changedNotLoadedAgain = SWITCHED_NOT_LOADED_AGAIN;
      this.loadAgain();
    });
  }

  protected async switchOn(account: Account): Promise<void> {
    await this.changeAccount(account, async () => {
      await this.api.switchOn(account.id);
      this.say(`${account.name} was switched on.`);
      this.changedNotLoadedAgain = SWITCHED_NOT_LOADED_AGAIN;
      this.loadAgain();
    });
  }

  /** Asks for one change to an account that is listed, and says why where it was not made. */
  private changeAccount(
    account: Account,
    ask: () => Promise<void>
  ): Promise<void> {
    return this.change(ask, error => {
      this.notDone.set({account: account.id, text: problemText(error)});
    });
  }

  private async change(
    ask: () => Promise<void>,
    refused: (error: unknown) => void
  ): Promise<void> {
    if (this.changing()) return;
    this.changing.set(true);
    this.forget();
    try {
      await ask();
    } catch (error) {
      refused(error);
      // The accounts are then no longer as the page lists them.
      if (isNotFound(error) || isConflict(error)) this.loadAgain();
    } finally {
      this.changing.set(false);
    }
  }

  private say(text: string): void {
    this.timesSaid += 1;
    this.said.set({number: this.timesSaid, text});
  }

  /** Takes away what the page says of the last change, made or not. A setup link stays, since it cannot be shown again. */
  private forget(): void {
    this.said.set(null);
    this.nameProblem.set(null);
    this.emailProblem.set(null);
    this.notAdded.set(null);
    this.notDone.set(null);
  }

  /** Shows a setup link in place of the one before, and moves the focus to it. */
  private showLink(
    {id, name}: Pick<Account, 'id' | 'name'>,
    {secret, expiresAt}: SetupLink
  ): void {
    if (this.destroyed.destroyed) return;
    this.link.set({
      account: id,
      name,
      address: `${this.document.location.origin}${setupLinkPathOf(secret)}`,
      expiresAt,
    });
    afterNextRender(() => this.linkField()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private loadAgain(): void {
    this.focusMayGo = true;
    this.timesOutOfDate += 1;
    // Does nothing while a load is under way, which then asks once more by itself.
    this.list.reload();
  }

  /** Where what held the focus has gone, moves it to the `pressed` button if still there, else to a button left in its `row`, or to the page's heading. */
  private focusAgainWhereLost(
    row: HTMLElement | null,
    pressed: EventTarget | null = null
  ): void {
    if (this.document.activeElement !== this.document.body) return;
    if (pressed instanceof HTMLElement && pressed.isConnected) {
      pressed.focus();
      return;
    }
    const left = row?.isConnected === true ? row.querySelector('button') : null;
    if (left === null) {
      focusOn(this.pageHeading().nativeElement);
    } else {
      left.focus();
    }
  }

  /** The accounts as the server lists them; where that fails after a change, the problem says the change was made. */
  private async loaded(): Promise<AccountList> {
    try {
      let list: AccountList;
      let asked: number;
      do {
        asked = this.timesOutOfDate;
        list = await this.api.accounts();
      } while (asked !== this.timesOutOfDate);
      this.changedNotLoadedAgain = null;
      return list;
    } catch (error) {
      if (this.changedNotLoadedAgain === null) throw error;
      throw new Error(this.changedNotLoadedAgain, {cause: error});
    }
  }
}
