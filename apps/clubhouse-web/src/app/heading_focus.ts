import {useEffect, useRef} from 'react';

import type {Asked} from './asked.js';

/** Moves the focus to an element; one that takes none by itself, as a heading, is made to. */
export function focusOn(
  element: HTMLElement | null | undefined,
  options?: FocusOptions
): void {
  if (element === null || element === undefined) return;
  if (element.tabIndex < 0) element.tabIndex = -1;
  element.focus(options);
}

/** The heading of the page shown. */
export const pageHeading = (): HTMLElement | null =>
  document.querySelector('h1');

/**
 * What a button that asks again for a part of a page does: asks for it again, then, once it has come and is drawn,
 * moves the focus to what `came` names then, since the button that held the focus goes when it comes. Somebody who
 * went on to another field meanwhile is left there: the focus moves only where nothing holds it by then. Where the
 * part does not come, the focus goes to what `failed` names, the button drawn anew, on the same condition; and the
 * wish is forgotten, so that no later load moves the focus unasked.
 */
export function useAgainFocusing(
  asked: Pick<Asked<unknown>, 'loading' | 'value' | 'again'>,
  came: () => HTMLElement | null | undefined = pageHeading,
  failed: () => HTMLElement | null | undefined = () => null
): () => void {
  const wished = useRef(false);
  const latest = useRef({came, failed});
  const {loading, value, again} = asked;
  useEffect(() => {
    latest.current = {came, failed};
  });
  useEffect(() => {
    if (loading || !wished.current) return;
    wished.current = false;
    const held = document.activeElement;
    if (held !== null && held !== document.body) return;
    focusOn(
      value === undefined ? latest.current.failed() : latest.current.came()
    );
  }, [loading, value]);
  return () => {
    if (again()) wished.current = true;
  };
}
