import {ChangeDetectionStrategy, Component, input} from '@angular/core';

/** Text a person or an agent wrote, set apart from what Clubhouse says itself. */
@Component({
  selector: 'clubhouse-written-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure class="written">
      <figcaption>written by the agent or developer</figcaption>
      <blockquote>{{ text() }}</blockquote>
    </figure>
  `,
})
export class WrittenText {
  readonly text = input.required<string>();
}
