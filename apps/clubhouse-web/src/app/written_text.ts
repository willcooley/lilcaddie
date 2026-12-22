import {ChangeDetectionStrategy, Component, input} from '@angular/core';

/** Text a person or an agent wrote, set apart from what Clubhouse says itself. */
@Component({
  selector: 'clubhouse-written-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure class="written">
      <figcaption>written by {{ writer() }}</figcaption>
      <blockquote>{{ text() }}</blockquote>
    </figure>
  `,
})
export class WrittenText {
  readonly text = input.required<string>();
  /** Who wrote the text, as the caption names them. */
  readonly writer = input('the agent or developer');
}
