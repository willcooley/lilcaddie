import {DOCUMENT} from '@angular/common';
import {
  afterNextRender,
  effect,
  type ElementRef,
  inject,
  Injector,
  type WritableResource,
} from '@angular/core';

/** Moves the focus to a heading, which takes none by itself. */
export function focusOn(heading: HTMLElement, options?: FocusOptions): void {
  heading.tabIndex = -1;
  heading.focus(options);
}

/**
 * What a button that asks again for a part of a page does: asks for it again, then, once it has come and is drawn,
 * moves the focus to what `came` names then, since the button that held the focus goes when it comes. A control keeps
 * its place in the order of the Tab key. Somebody who went on to another field meanwhile is left there: the focus
 * moves only where nothing holds it by then. Where the part does not come, the wish is forgotten, so that no later
 * load moves the focus unasked. Called where `inject` may be.
 */
export function askAgainFocusing(
  asked: Pick<WritableResource<unknown>, 'status' | 'reload'>,
  came: () => HTMLElement | undefined
): () => void {
  const injector = inject(Injector);
  const document = inject(DOCUMENT);
  let askedAgain = false;
  effect(() => {
    const status = asked.status();
    if (status === 'loading' || status === 'reloading' || !askedAgain) return;
    askedAgain = false;
    if (status !== 'resolved') return;
    afterNextRender(
      () => {
        const focused = came();
        const held = document.activeElement;
        if (focused === undefined) return;
        if (held !== null && held !== document.body) return;
        if (focused.tabIndex < 0) focusOn(focused);
        else focused.focus();
      },
      {injector}
    );
  });
  return () => {
    askedAgain = true;
    asked.reload();
  };
}

/** What "Try again" does: {@link askAgainFocusing} for what the whole page shows, the focus going to the page's heading. */
export function tryAgainFocusing(
  reloaded: Pick<WritableResource<unknown>, 'status' | 'reload'>,
  heading: () => ElementRef<HTMLElement>
): () => void {
  return askAgainFocusing(reloaded, () => heading().nativeElement);
}
