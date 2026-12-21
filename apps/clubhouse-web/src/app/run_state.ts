import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import type {Mark, State} from './clubhouse_api.js';
import {
  outcomeRest,
  outcomeStart,
  outcomeWords,
  toneOf,
} from './run_outcome.js';

/** A run's state in a badge; with a `mark`, the badge starts the sentence that says both. */
@Component({
  selector: 'clubhouse-run-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="state" [attr.data-tone]="tone()">{{ words() }}</span
    >{{ rest() }}`,
})
export class RunState {
  readonly state = input.required<State>();
  readonly mark = input<Mark>();
  protected readonly tone = computed(() => toneOf(this.state()));
  protected readonly words = computed(() =>
    this.mark() === undefined
      ? outcomeWords(this.state())
      : outcomeStart(this.state())
  );
  protected readonly rest = computed(() => {
    const mark = this.mark();
    return mark === undefined ? '' : outcomeRest(mark);
  });
}
