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

/** The id of the dialog's sentence, which describes it: one id serves, since a page asks one question at a time. */
const DESCRIPTION = 'clubhouse-remove-dialog-description';

/** What the dialog is told when it is opened. */
interface Asked {
  /** What would be removed, as the page lists it. */
  readonly named: string;
}

/** The question a project's page asks before it removes something from the project. */
@Component({
  selector: 'clubhouse-remove-dialog',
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
        >Remove <span class="identifier">{{ asked.named }}</span>?</ng-container
      >
    </h2>
    &ngsp;
    <mat-dialog-content>
      <p [id]="described">
        <span class="identifier">{{ asked.named }}</span> will be removed from
        this project.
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
        Remove
      </button>
    </mat-dialog-actions>
  `,
})
export class RemoveDialog {
  protected readonly asked = inject<Asked>(MAT_DIALOG_DATA);
  protected readonly described = DESCRIPTION;
}

/**
 * Asks, in a dialog that names `named`, whether to remove it.
 * The dialog closes with true where Remove was pressed, and with anything else where it was declined.
 */
export function askBeforeRemoving(
  dialog: MatDialog,
  named: string
): MatDialogRef<RemoveDialog, boolean> {
  const asked: Asked = {named};
  return dialog.open<RemoveDialog, Asked, boolean>(RemoveDialog, {
    data: asked,
    role: 'alertdialog',
    ariaDescribedBy: DESCRIPTION,
  });
}
