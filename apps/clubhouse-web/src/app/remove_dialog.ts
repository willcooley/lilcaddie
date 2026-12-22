import type {MatDialog, MatDialogRef} from '@angular/material/dialog';
import {askBefore, type AskingDialog} from './asking_dialog.js';

/**
 * Asks, in a dialog that names `named`, whether to remove it from the project.
 * The dialog closes with true where Remove was pressed, and with anything else where it was declined.
 */
export function askBeforeRemoving(
  dialog: MatDialog,
  named: string
): MatDialogRef<AskingDialog, boolean> {
  return askBefore(dialog, {
    title: 'Remove',
    name: named,
    identifier: true,
    sentences: 'will be removed from this project.',
    confirm: 'Remove',
  });
}
