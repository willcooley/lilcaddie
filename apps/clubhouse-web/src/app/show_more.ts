import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  type WritableSignal,
} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {problemText} from './clubhouse_api.js';

/** What a page keeps of the rows it adds one page at a time. */
export interface MoreState {
  readonly adding: WritableSignal<boolean>;
  readonly extended: WritableSignal<boolean>;
  readonly problem: WritableSignal<string | null>;
}

/**
 * Loads one more page and hands it to `add`. `stillHere` says whether the rows
 * the call began on are still the ones shown: if not, once loaded it adds
 * nothing, and whoever replaced the rows clears `adding`.
 */
export async function loadMore<T>(
  state: MoreState,
  load: () => Promise<T>,
  add: (more: T) => void,
  stillHere: () => boolean
): Promise<void> {
  if (state.adding()) return;
  state.adding.set(true);
  state.problem.set(null);
  try {
    const more = await load();
    if (!stillHere()) return;
    add(more);
    state.extended.set(true);
  } catch (error) {
    if (stillHere()) state.problem.set(problemText(error));
  } finally {
    if (stillHere()) state.adding.set(false);
  }
}

/** The button that asks for the next page, and why one failed. */
@Component({
  selector: 'clubhouse-show-more',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton],
  template: `
    @if (next() !== null || extended()) {
      <p>
        <button
          matButton="outlined"
          type="button"
          [disabled]="adding() || next() === null"
          disabledInteractive
          (click)="more.emit(next())"
        >
          {{
            next() === null
              ? 'All ' + things() + ' are shown'
              : adding()
                ? 'Loading…'
                : 'Show more ' + things()
          }}
        </button>
      </p>
      @if (problem(); as text) {
        <p class="problem" role="alert">{{ text }}</p>
      }
    }
  `,
})
export class ShowMore {
  readonly things = input.required<string>();
  readonly next = input.required<string | null>();
  readonly adding = input.required<boolean>();
  readonly extended = input.required<boolean>();
  readonly problem = input.required<string | null>();
  readonly more = output<string | null>();
}
