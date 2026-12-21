import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {MatFormField, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {
  ClubhouseApi,
  isNotAllowed,
  isTooLarge,
  problemText,
} from './clubhouse_api.js';
import {markInvalid} from './invalid_field.js';
import {
  isTooLongForPassword,
  LENGTH_RULE,
  NewPasswordField,
  NOT_REFUSED,
  passwordRefusalOf,
} from './new_password_field.js';

/** The id of the refusal that describes the field for the present password. */
const PRESENT_REFUSAL = 'clubhouse-present-password-refusal';

@Component({
  selector: 'clubhouse-change-password-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatFormField, MatInput, MatLabel, NewPasswordField],
  template: `
    <h1>Change your password</h1>
    <p>
      You stay signed in here. Wherever else you are signed in, you have to sign
      in again with the new password.
    </p>
    <form class="short-form" (submit)="change($event)">
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Present password</mat-label>
        <input
          #field
          matInput
          type="password"
          name="present-password"
          autocomplete="current-password"
          required
          [aria-describedby]="presentRefusal() === null ? '' : presentRefusalId"
          [value]="present()"
          (input)="present.set(field.value)"
        />
      </mat-form-field>
      @if (presentRefusal(); as text) {
        <p class="problem" role="alert" [id]="presentRefusalId">{{ text }}</p>
      }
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
        Change password
      </button>
    </form>
    <div role="status">
      @if (changed()) {
        <p>Your password was changed.</p>
      }
    </div>
  `,
})
export class ChangePasswordPage {
  private readonly api = inject(ClubhouseApi);

  protected readonly present = signal('');
  protected readonly password = signal('');
  protected readonly busy = signal(false);
  protected readonly presentRefusalId = PRESENT_REFUSAL;
  /** Why the server did not take the present password. */
  protected readonly presentRefusal = signal<string | null>(null);
  protected readonly refusal = signal(NOT_REFUSED);
  protected readonly changed = signal(false);
  private readonly presentControl = viewChild.required(MatInput);

  constructor() {
    effect(() => {
      markInvalid(this.presentControl(), this.presentRefusal() !== null);
    });
  }

  protected async change(submitted: Event): Promise<void> {
    submitted.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.presentRefusal.set(null);
    this.refusal.set(NOT_REFUSED);
    this.changed.set(false);
    const present = this.present();
    try {
      await this.api.changePassword(present, this.password());
      this.present.set('');
      this.password.set('');
      this.changed.set(true);
    } catch (error) {
      const presentRefusal = this.presentRefusalOf(error, present);
      this.presentRefusal.set(presentRefusal);
      if (presentRefusal === null) this.refusal.set(passwordRefusalOf(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** What is wrong with the present password that was sent, or null where the refusal is not about it. */
  private presentRefusalOf(error: unknown, present: string): string | null {
    if (isTooLarge(error) && isTooLongForPassword(present)) return LENGTH_RULE;
    // A 403 is for a wrong present password, or for a caller who has no account and so no password to change.
    return isNotAllowed(error) && this.api.caller()?.account !== false
      ? problemText(error)
      : null;
  }
}
