import type {MatDialog, MatDialogRef} from '@angular/material/dialog';
import {askBefore, type AskingDialog} from './asking_dialog.js';

/**
 * Asks, in a dialog that names the person, whether to switch their account off.
 * The dialog closes with true where Switch off was pressed, and with anything else where it was declined.
 */
export function askBeforeSwitchingOff(
  dialog: MatDialog,
  name: string
): MatDialogRef<AskingDialog, boolean> {
  return askBefore(dialog, {
    title: 'Switch off the account of',
    name,
    identifier: false,
    sentences:
      'will be signed out everywhere, and cannot sign in until the account is switched on again. A setup link made for the account stops working, and so does every unused one its owner made for others.',
    confirm: 'Switch off',
  });
}
