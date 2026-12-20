import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import type {Mark} from './clubhouse_api.js';

const WHAT_IT_PROVES: Readonly<Record<Mark, string>> = {
  verified:
    'The linked checkout sealed this record and every event agrees with its content; it does not show that the checkout left nothing out.',
  signed:
    'The linked checkout sealed this record and its events follow one another; the text held back was not checked, nor does it show that nothing else was left out.',
  'not verified':
    'What is stored no longer agrees with itself, so it proves nothing.',
};

/** A mark, with what it does and does not prove unless `explained` is false. */
@Component({
  selector: 'clubhouse-trust-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<strong class="mark" [attr.data-mark]="mark()">{{
      mark()
    }}</strong>
    @if (explained()) {
      &ngsp;<span class="mark-says">{{ says() }}</span>
    }`,
})
export class TrustMark {
  readonly mark = input.required<Mark>();
  readonly explained = input(true);
  protected readonly says = computed(() => WHAT_IT_PROVES[this.mark()]);
}
