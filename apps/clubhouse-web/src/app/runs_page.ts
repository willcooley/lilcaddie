import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {ClubhouseApi} from './clubhouse_api.js';
import {tryAgainFocusing} from './heading_focus.js';
import {PageHelp} from './page_help.js';
import {howToLink} from './role_words.js';
import {type RunRow, RunRows, withMoreRuns, withRunPage} from './run_rows.js';
import {loadMore, ShowMore} from './show_more.js';

@Component({
  selector: 'clubhouse-runs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, PageHelp, RunRows, ShowMore],
  template: `
    <h1 #pageHeading>Runs</h1>
    <clubhouse-page-help>
      <p>
        A run is one piece of work done through lilcaddie. Its mark says how far
        the record of it can be trusted.
      </p>
      <p>
        Its outcome says where the work stood when its record was sent: still
        going, waiting for a person, or ended, and how.
      </p>
    </clubhouse-page-help>

    @if (list.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (list.hasValue()) {
      @let shown = list.value();
      @if (rows().length > 0) {
        <clubhouse-run-rows [runs]="rows()" [withRepository]="true" />
      } @else {
        <p>{{ empty() }}</p>
      }

      <clubhouse-show-more
        things="runs"
        [next]="shown.next"
        [adding]="adding()"
        [extended]="extended()"
        [problem]="moreProblem()"
        (more)="showMore($event)"
      />
    } @else {
      <p role="status">Loading the list of runs…</p>
    }
  `,
})
export class RunsPage {
  private readonly api = inject(ClubhouseApi);

  protected readonly list = resource({
    loader: () => this.api.runsEverywhere(),
  });
  protected readonly rows = computed((): readonly RunRow[] =>
    this.list.hasValue() ? this.list.value().runs.map(withRunPage) : []
  );
  protected readonly empty = computed(
    () =>
      `No run has been received yet. ${howToLink(this.api.caller()?.role, 'a checkout')}; each run done in it is listed here once it ends.`
  );

  protected readonly adding = signal(false);
  protected readonly extended = signal(false);
  protected readonly moreProblem = signal<string | null>(null);

  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.list, () =>
    this.pageHeading()
  );

  protected async showMore(after: string | null): Promise<void> {
    if (after === null) return;
    await loadMore(
      {adding: this.adding, extended: this.extended, problem: this.moreProblem},
      () => this.api.runsEverywhere(after),
      more => {
        this.list.update(shown => withMoreRuns(shown, more));
      },
      // The list has no address of its own to change, and is asked for again
      // only after it failed, when no page is being added to it.
      () => true
    );
  }
}
