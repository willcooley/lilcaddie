import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import {RouterLink} from '@angular/router';
import type {RunEverywhere} from './clubhouse_api.js';
import {outcomeOf} from './run_outcome.js';
import {withRunPage} from './run_rows.js';

/** A project's latest runs, each linking to its page. */
@Component({
  selector: 'clubhouse-latest-runs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <ul class="latest-runs" role="list">
      @for (run of rows(); track run.checkout + '/' + run.id) {
        <li>
          <a [routerLink]="run.runPage">{{ run.id }}</a>
          {{ run.repository }}: {{ outcome(run) }}
        </li>
      }
    </ul>
  `,
})
export class LatestRuns {
  readonly runs = input.required<readonly RunEverywhere[]>();
  protected readonly rows = computed(() => this.runs().map(withRunPage));

  protected outcome(run: RunEverywhere): string {
    return outcomeOf(run.state, run.mark);
  }
}
