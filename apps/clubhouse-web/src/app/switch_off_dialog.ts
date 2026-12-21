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
const DESCRIPTION = 'clubhouse-switch-off-dialog-description';

/** What the dialog is told when it is opened. */
interface Asked {
  /** The name of the person whose account would be switched off. */
  readonly name: string;
}

/** The question the People page asks before it switches an account off. */
@Component({
  selector: 'clubhouse-switch-off-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
  ],
  template: `
    <h2 mat-dialog-title>Switch off the account of {{ asked.name }}?</h2>
    &ngsp;
    <mat-dialog-content>
      <p [id]="described">
        {{ asked.name }} will be signed out everywhere, and cannot sign in until
        the account is switched on again. A setup link made for the account
        stops working, and so does every unused one its owner made for others.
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
        Switch off
      </button>
    </mat-dialog-actions>
  `,
})
export class SwitchOffDialog {
  protected readonly asked = inject<Asked>(MAT_DIALOG_DATA);
  protected readonly described = DESCRIPTION;
}

/**
 * Asks, in a dialog that names the person, whether to switch their account off.
 * The dialog closes with true where Switch off was pressed, and with anything else where it was declined.
 */
export function askBeforeSwitchingOff(
  dialog: MatDialog,
  name: string
): MatDialogRef<SwitchOffDialog, boolean> {
  const asked: Asked = {name};
  return dialog.open<SwitchOffDialog, Asked, boolean>(SwitchOffDialog, {
    data: asked,
    role: 'alertdialog',
    ariaDescribedBy: DESCRIPTION,
  });
}
