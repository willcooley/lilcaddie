import {ChangeDetectionStrategy, Component, signal} from '@angular/core';
import {MatButton} from '@angular/material/button';

/** The id of the explanation the button shows: one id serves, since a page has one heading to explain. */
const EXPLANATION = 'clubhouse-page-help';

/**
 * A Help button to put beside a page's heading, and the page's explanation of
 * its terms, given as the element's content. The explanation stays hidden until
 * the button is pressed, and is hidden again when it is pressed again; the
 * focus stays on the button.
 */
@Component({
  selector: 'clubhouse-page-help',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton],
  template: `
    <button
      matButton
      type="button"
      class="help"
      [attr.aria-expanded]="shown()"
      [attr.aria-controls]="explanation"
      (click)="shown.set(!shown())"
    >
      Help
    </button>
    <div class="help-says" [id]="explanation" [hidden]="!shown()">
      <ng-content />
    </div>
  `,
})
export class PageHelp {
  protected readonly explanation = EXPLANATION;
  protected readonly shown = signal(false);
}
