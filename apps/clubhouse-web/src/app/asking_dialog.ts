import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  type MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  type MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';

/** The id of the dialog's sentences, which describe it: one id serves, since a page asks one question at a time. */
const DESCRIPTION = 'clubhouse-asking-dialog-description';

/** What the dialog is told when it is opened. */
interface Asking {
  /** The words of the title before the name. */
  readonly title: string;
  /** What the thing would be done to, as the page names it. */
  readonly name: string;
  /** Whether the name is shown as an identifier, and not as running text. */
  readonly identifier: boolean;
  /** What follows the name to say what would happen. */
  readonly sentences: string;
  /** What the button that confirms says. */
  readonly confirm: string;
}

/** The question a page asks before it does what cannot be undone at a press. */
@Component({
  selector: 'clubhouse-asking-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
  ],
  template: `
    <h2 mat-dialog-title>
      <ng-container
        >{{ asking.title }}
        <span [class.identifier]="asking.identifier">{{
          asking.name
        }}</span>?</ng-container
      >
    </h2>
    &ngsp;
    <mat-dialog-content>
      <p [id]="described">
        <span [class.identifier]="asking.identifier">{{ asking.name }}</span>
        {{ asking.sentences }}
      </p>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button
        matButton="outlined"
        type="button"
        cdkFocusInitial
        [mat-dialog-close]="false"
      >
        Cancel
      </button>
      <button
        matButton="filled"
        class="danger"
        type="button"
        [mat-dialog-close]="true"
      >
        {{ asking.confirm }}
      </button>
    </mat-dialog-actions>
  `,
})
export class AskingDialog {
  protected readonly asking = inject<Asking>(MAT_DIALOG_DATA);
  protected readonly described = DESCRIPTION;
}

/**
 * Asks, in a dialog that names what it is about, whether to go on.
 * The dialog closes with true where the confirming button was pressed, and with anything else where it was declined.
 */
export function askBefore(
  dialog: MatDialog,
  asking: Asking
): MatDialogRef<AskingDialog, boolean> {
  return dialog.open<AskingDialog, Asking, boolean>(AskingDialog, {
    data: asking,
    role: 'alertdialog',
    ariaDescribedBy: DESCRIPTION,
  });
}
