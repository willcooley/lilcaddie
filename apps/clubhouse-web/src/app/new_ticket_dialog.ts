import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import {MatFormField, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {ClubhouseApi, problemText} from './clubhouse_api.js';
import {
  DESCRIPTION_ROWS,
  isDescription,
  NOT_A_DESCRIPTION,
  NOT_A_TITLE,
  titleIn,
} from './ticket_words.js';

/** A project a ticket can be made in. */
interface OfferedProject {
  readonly id: string;
  readonly name: string;
}

/** What the dialog is told when it is opened: the projects to choose among, and the one chosen at first. */
interface NewTicket {
  readonly projects: readonly OfferedProject[];
  readonly chosen: string | undefined;
}

/**
 * Makes a ticket without leaving the page: the project, a title and a description, as the form of the Tickets page
 * takes them. It closes with the new ticket's key once the server has made it, and with nothing where it was left.
 */
@Component({
  selector: 'clubhouse-new-ticket-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatFormField,
    MatInput,
    MatLabel,
  ],
  template: `
    <h2 mat-dialog-title>New ticket</h2>
    <form novalidate (submit)="make($event)">
      <mat-dialog-content class="dialog-form">
        <p>
          Write what is wanted as you would brief a colleague: an agent works
          from the title and the description.
        </p>
        <mat-form-field appearance="outline">
          <mat-label>Project</mat-label>
          <select
            #chooser
            matNativeControl
            name="project"
            required
            (change)="picked.set(chooser.value)"
          >
            @for (project of asked.projects; track project.id) {
              <option [value]="project.id" [selected]="project.id === chosen()">
                {{ project.name }}
              </option>
            }
          </select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Title</mat-label>
          <input
            #titleField
            matInput
            name="title"
            autocomplete="off"
            required
            cdkFocusInitial
            [value]="title()"
            (input)="title.set(titleField.value)"
          />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Description</mat-label>
          <textarea
            #descriptionField
            matInput
            name="description"
            [rows]="descriptionRows"
            [value]="description()"
            (input)="description.set(descriptionField.value)"
          ></textarea>
        </mat-form-field>
        @if (problem(); as text) {
          <p class="problem" role="alert">{{ text }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions>
        <button
          matButton="outlined"
          type="button"
          [mat-dialog-close]="undefined"
        >
          Cancel
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="making()"
          disabledInteractive
        >
          Make the ticket
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class NewTicketDialog {
  private readonly api = inject(ClubhouseApi);
  private readonly shownIn =
    inject<MatDialogRef<NewTicketDialog, string>>(MatDialogRef);
  protected readonly asked = inject<NewTicket>(MAT_DIALOG_DATA);

  protected readonly descriptionRows = DESCRIPTION_ROWS;
  protected readonly picked = signal<string | null>(null);
  /** The project the ticket is made in: the one picked, else the one the page chose where it is offered, else the first offered. */
  protected readonly chosen = computed((): string | undefined => {
    const offered = this.asked.projects;
    return (
      this.picked() ??
      (offered.find(each => each.id === this.asked.chosen) ?? offered[0])?.id
    );
  });
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly making = signal(false);
  protected readonly problem = signal<string | null>(null);

  protected async make(submitted: Event): Promise<void> {
    submitted.preventDefault();
    const project = this.chosen();
    if (this.making() || project === undefined) return;
    this.problem.set(null);
    const title = titleIn(this.title());
    if (title === null) {
      this.problem.set(NOT_A_TITLE);
      return;
    }
    const description = this.description();
    if (!isDescription(description)) {
      this.problem.set(NOT_A_DESCRIPTION);
      return;
    }
    this.making.set(true);
    try {
      const made = await this.api.makeTicket(project, title, description);
      this.shownIn.close(made.key);
    } catch (error) {
      this.problem.set(problemText(error));
    } finally {
      this.making.set(false);
    }
  }
}

/** Opens the dialog that makes a ticket. It closes with the key of the ticket made, or with nothing. */
export function askForNewTicket(
  dialog: MatDialog,
  asked: NewTicket
): MatDialogRef<NewTicketDialog, string> {
  return dialog.open<NewTicketDialog, NewTicket, string>(NewTicketDialog, {
    data: asked,
  });
}
