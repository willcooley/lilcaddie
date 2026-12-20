import {effect, type ElementRef, type WritableResource} from '@angular/core';

/** Moves the focus to a heading, which takes none by itself. */
export function focusOn(heading: HTMLElement, options?: FocusOptions): void {
  heading.tabIndex = -1;
  heading.focus(options);
}

/**
 * What "Try again" does: reloads what the page shows, then moves the focus to the page's heading once it has come,
 * since the button that held the focus goes when it comes. Called where `inject` may be.
 */
export function tryAgainFocusing(
  reloaded: Pick<WritableResource<unknown>, 'status' | 'reload'>,
  heading: () => ElementRef<HTMLElement>
): () => void {
  let triedAgain = false;
  effect(() => {
    if (reloaded.status() !== 'resolved' || !triedAgain) return;
    focusOn(heading().nativeElement);
    triedAgain = false;
  });
  return () => {
    triedAgain = true;
    reloaded.reload();
  };
}
