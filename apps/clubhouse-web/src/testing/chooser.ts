/** What a test does with a chooser: a button that opens a list of choices. */
import {done} from './page.js';
import {textOf} from './page_parts.js';

const CHOOSER = '[role=combobox]';

/** Presses `target` as a mouse does, each part of the press telling the page of itself. */
function pressWithMouse(target: Element): void {
  const press = {bubbles: true, cancelable: true, detail: 1};
  target.dispatchEvent(new PointerEvent('pointerdown', press));
  target.dispatchEvent(new MouseEvent('mousedown', press));
  target.dispatchEvent(new PointerEvent('pointerup', press));
  target.dispatchEvent(new MouseEvent('mouseup', press));
  target.dispatchEvent(new PointerEvent('click', press));
}

const isOpen = (chooser: HTMLElement): boolean =>
  chooser.getAttribute('aria-expanded') === 'true';

/** Opens the list of `chooser` and gives its choices. */
export async function opened(chooser: HTMLElement): Promise<HTMLElement[]> {
  await done(() => {
    pressWithMouse(chooser);
  });
  const list = document.getElementById(
    chooser.getAttribute('aria-controls') ?? ''
  );
  if (!isOpen(chooser) || list === null) {
    throw new Error('The chooser opened no list.');
  }
  return [...list.querySelectorAll<HTMLElement>('[role=option]')];
}

/** Every chooser within `within`, in order. */
export const choosersIn = (within: ParentNode): HTMLButtonElement[] => [
  ...within.querySelectorAll<HTMLButtonElement>(CHOOSER),
];

/** The one chooser within `within`. */
export function chooserIn(within: ParentNode): HTMLButtonElement {
  const [only, ...others] = choosersIn(within);
  if (only === undefined || others.length > 0) {
    throw new Error(`${choosersIn(within).length} choosers, and not one.`);
  }
  return only;
}

/** What each choice of `chooser` says: opens its list, reads it and closes it again. */
export async function choicesOf(chooser: HTMLElement): Promise<string[]> {
  const said = (await opened(chooser)).map(textOf);
  await done(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
    );
  });
  if (isOpen(chooser)) throw new Error('The list of choices stayed open.');
  return said;
}

/** Makes the choice of `chooser` that says `choice`; fails where it offers none. */
export async function choose(
  chooser: HTMLElement,
  choice: string
): Promise<void> {
  const found = (await opened(chooser)).find(each => textOf(each) === choice);
  if (found === undefined) throw new Error(`No choice says "${choice}".`);
  await done(() => {
    pressWithMouse(found);
  });
}
