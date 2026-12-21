import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  model,
  viewChild,
} from '@angular/core';
import {MatFormField, MatHint, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {isNotValid, isTooLarge, problemText} from './clubhouse_api.js';
import {markInvalid} from './invalid_field.js';

const SHORTEST_PASSWORD = 15;
const LONGEST_PASSWORD = 128;
export const LENGTH_RULE = `A password has ${SHORTEST_PASSWORD} to ${LONGEST_PASSWORD} characters.`;
const RULES = `${LENGTH_RULE} It cannot be a commonly used one, your email address or your name.`;

/** Counted as the server counts: in code points, of the composed form. */
export function isTooLongForPassword(text: string): boolean {
  return Array.from(text.normalize('NFC')).length > LONGEST_PASSWORD;
}

/** The id of the refusal that describes the field: one id serves, since a page asks for one new password. */
const REFUSAL = 'clubhouse-new-password-refusal';

/** Why a password was not set or changed: what is wrong with the new one, or else what stopped the request. */
interface PasswordRefusal {
  readonly newPassword: string | null;
  readonly request: string | null;
}

export const NOT_REFUSED: PasswordRefusal = {newPassword: null, request: null};

export function passwordRefusalOf(error: unknown): PasswordRefusal {
  if (isTooLarge(error)) return {newPassword: LENGTH_RULE, request: null};
  const text = problemText(error);
  return isNotValid(error)
    ? {newPassword: text, request: null}
    : {newPassword: null, request: text};
}

/** The field for a new password, to put in a form: it states the rules beforehand, and shows a refusal beside itself. */
@Component({
  selector: 'clubhouse-new-password-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatFormField, MatHint, MatInput, MatLabel],
  // The form lays out the field and the refusal as if they stood in it themselves.
  styles: `
    :host {
      display: contents;
    }
  `,
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic">
      <mat-label>New password</mat-label>
      <input
        #field
        matInput
        type="password"
        name="new-password"
        autocomplete="new-password"
        required
        [aria-describedby]="refusal() === null ? '' : refusalId"
        [value]="typed()"
        (input)="typed.set(field.value)"
      />
      <mat-hint>{{ rules }}</mat-hint>
    </mat-form-field>
    @if (refusal(); as text) {
      <p class="problem" role="alert" [id]="refusalId">{{ text }}</p>
    }
  `,
})
export class NewPasswordField {
  readonly typed = model.required<string>();
  readonly refusal = input.required<string | null>();

  protected readonly rules = RULES;
  protected readonly refusalId = REFUSAL;
  private readonly control = viewChild.required(MatInput);

  constructor() {
    effect(() => {
      markInvalid(this.control(), this.refusal() !== null);
    });
  }
}
