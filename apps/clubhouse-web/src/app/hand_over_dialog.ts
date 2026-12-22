import {Clipboard} from '@angular/cdk/clipboard';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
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
import {commandToStartOn} from './ticket_standing.js';

const COPIED = 'The command was copied.';
const NOT_COPIED =
  'The command could not be copied. Select it and copy it yourself.';

/** The ticket the dialog is about. */
interface HandedOver {
  readonly key: string;
}

/**
 * Says how an agent is put to work on a ticket. Clubhouse starts no run: it receives the records of runs started in
 * a checkout, so the dialog gives the command to run there, which names the ticket.
 */
@Component({
  selector: 'clubhouse-hand-over-dialog',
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
      Hand <span class="identifier">{{ ticket.key }}</span> to an agent
    </h2>
    <mat-dialog-content>
      <p>
        An agent works in a checkout of one of the project’s repositories, and
        lilcaddie starts its run there. Run this in that checkout, with the goal
        in your own words:
      </p>
      <code class="command">{{ command }}</code>
      <p>
        The run names this ticket, so once its first record is received the
        ticket moves to Agent working and the run is listed on it. For a small
        change, start the loop “quick” in place of “feature”.
      </p>
      <div role="status">
        @if (said(); as text) {
          <p>{{ text }}</p>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton="outlined" type="button" mat-dialog-close>Close</button>
      <button matButton="filled" type="button" cdkFocusInitial (click)="copy()">
        Copy the command
      </button>
    </mat-dialog-actions>
  `,
})
export class HandOverDialog {
  private readonly clipboard = inject(Clipboard);
  protected readonly ticket = inject<HandedOver>(MAT_DIALOG_DATA);
  protected readonly command = commandToStartOn(this.ticket.key);
  protected readonly said = signal<string | null>(null);

  protected copy(): void {
    this.said.set(this.clipboard.copy(this.command) ? COPIED : NOT_COPIED);
  }
}

/** Shows how to put an agent to work on a ticket. */
export function showHowToHandOver(
  dialog: MatDialog,
  ticket: HandedOver
): MatDialogRef<HandOverDialog> {
  return dialog.open<HandOverDialog, HandedOver>(HandOverDialog, {
    data: ticket,
  });
}
