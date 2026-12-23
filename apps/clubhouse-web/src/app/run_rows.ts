import {DatePipe, NgTemplateOutlet} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  input,
  type TemplateRef,
} from '@angular/core';
import {RouterLink} from '@angular/router';
import {runPageOf} from './addresses.js';
import type {RunEverywhere} from './clubhouse_api.js';
import {RunState} from './run_state.js';
import {TrustMark} from './trust_mark.js';

/** A run as a table of runs shows it, with the address of its own page. */
export interface RunRow extends Pick<
  RunEverywhere,
  'id' | 'loop' | 'state' | 'mark' | 'receivedAt'
> {
  readonly runPage: readonly string[];
  readonly repository?: string;
}

/** A run from the list of runs everywhere, with the address of its own page worked out once. */
export const withRunPage = (
  run: RunEverywhere
): RunEverywhere & Pick<RunRow, 'runPage'> => ({
  ...run,
  runPage: runPageOf(run.checkout, run.id),
});

/** What a page shows of a list of runs that comes one page at a time. */
interface RunsShown {
  readonly runs: readonly unknown[];
  readonly next: string | null;
}

/** What is shown with a further page of runs added below, and that page's mark for the next. */
export function withMoreRuns<Shown extends RunsShown>(
  shown: Shown | undefined,
  more: Pick<Shown, 'runs' | 'next'>
): Shown | undefined {
  return shown === undefined
    ? shown
    : {...shown, runs: [...shown.runs, ...more.runs], next: more.next};
}

/** What a page's template for a last cell of each row is given: the row, as the page passed it in. */
interface RunRowContext<Row extends RunRow = RunRow> {
  readonly $implicit: Row;
}

/**
 * Put on the template a page gives {@link RunRows} for the last cell of each row, and told the rows the page
 * gives the table, it gives what the template is given the type of one of those rows.
 * Nothing checks that it is told the same rows as the table is given: the page has to give both the same.
 */
@Directive({selector: 'ng-template[clubhouseRunChange]'})
export class RunChange<Row extends RunRow> {
  readonly rows = input.required<readonly Row[]>({alias: 'clubhouseRunChange'});

  static ngTemplateContextGuard<Row extends RunRow>(
    _directive: RunChange<Row>,
    _context: unknown
  ): _context is RunRowContext<Row> {
    return true;
  }
}

/**
 * A table of runs, each linking to its page; the column of repositories only where asked for, and a last column
 * "Change" only where the page gives a template for what it lets somebody do with each run.
 */
@Component({
  selector: 'clubhouse-run-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, NgTemplateOutlet, RouterLink, RunState, TrustMark],
  template: `
    <div class="table-area" role="region" aria-label="Runs" tabindex="0">
      <table class="rows" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">Run</th>
            @if (withRepository()) {
              <th role="columnheader" scope="col">Repository</th>
            }
            <th role="columnheader" scope="col">Kind of work</th>
            <th role="columnheader" scope="col">Outcome</th>
            <th role="columnheader" scope="col">Mark</th>
            <th role="columnheader" scope="col">Received</th>
            @if (change()) {
              <th role="columnheader" scope="col">Change</th>
            }
          </tr>
        </thead>
        <tbody role="rowgroup">
          @for (run of runs(); track run.runPage.join('/')) {
            <tr role="row">
              <td role="cell" data-label="Run">
                <a class="identifier" [routerLink]="run.runPage">{{
                  run.id
                }}</a>
              </td>
              @if (withRepository()) {
                <td role="cell" data-label="Repository">
                  <span class="identifier">{{ run.repository }}</span>
                </td>
              }
              <td role="cell" data-label="Kind of work">{{ run.loop }}</td>
              <td role="cell" data-label="Outcome">
                <clubhouse-run-state [state]="run.state" />
              </td>
              <td role="cell" data-label="Mark">
                <clubhouse-trust-mark [mark]="run.mark" [explained]="false" />
              </td>
              <td role="cell" data-label="Received">
                <time [attr.datetime]="run.receivedAt">{{
                  run.receivedAt | date
                }}</time>
              </td>
              @if (change(); as cell) {
                <td role="cell" data-label="Change">
                  <ng-container
                    [ngTemplateOutlet]="cell"
                    [ngTemplateOutletContext]="{$implicit: run}"
                  />
                </td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class RunRows {
  readonly runs = input.required<readonly RunRow[]>();
  readonly withRepository = input(false);
  readonly change = input<TemplateRef<RunRowContext>>();
}
