import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import {RouterLink} from '@angular/router';
import type {RunEverywhere} from './clubhouse_api.js';
import {withRunPage} from './run_rows.js';
import {RunState} from './run_state.js';

/** A project's latest runs, each linking to its page. */
@Component({
  selector: 'clubhouse-latest-runs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RunState],
  template: `
    <ul class="latest-runs" role="list">
      @for (run of rows(); track run.checkout + '/' + run.id) {
        <li>
          <a class="identifier" [routerLink]="run.runPage">{{
            run.id
          }}</a>&ngsp;<span class="identifier">{{ run.repository }}</span
          >: <clubhouse-run-state [state]="run.state" [mark]="run.mark" />
        </li>
      }
    </ul>
  `,
})
export class LatestRuns {
  readonly runs = input.required<readonly RunEverywhere[]>();
  protected readonly rows = computed(() => this.runs().map(withRunPage));
}
