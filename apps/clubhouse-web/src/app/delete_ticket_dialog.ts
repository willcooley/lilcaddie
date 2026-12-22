import type {MatDialog, MatDialogRef} from '@angular/material/dialog';
import {askBefore, type AskingDialog} from './asking_dialog.js';

/**
 * Asks, in a dialog that names the ticket by its key, whether to delete it.
 * The dialog closes with true where "Delete the ticket" was pressed, and with anything else where it was declined.
 */
export function askBeforeDeleting(
  dialog: MatDialog,
  key: string
): MatDialogRef<AskingDialog, boolean> {
  return askBefore(dialog, {
    title: 'Delete ticket',
    name: key,
    identifier: true,
    sentences:
      'will be deleted with its description and its list of runs, and cannot be brought back. The runs themselves are kept.',
    confirm: 'Delete the ticket',
  });
}
