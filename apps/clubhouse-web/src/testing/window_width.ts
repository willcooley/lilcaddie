import {afterEach} from 'vitest';

/** What the kit's classes for a window's width leave undrawn: jsdom loads no style sheet, so without this it draws both ways of getting about. */
const NOT_DRAWN_IN = {
  wide: String.raw`.lg\:hidden {display: none}`,
  narrow: '.hidden {display: none}',
} as const;

const added: HTMLStyleElement[] = [];

/** Has the page drawn as in a window of that width, until the test ends. */
export function windowIs(width: keyof typeof NOT_DRAWN_IN): void {
  const style = document.createElement('style');
  style.textContent = NOT_DRAWN_IN[width];
  document.head.append(style);
  added.push(style);
}

afterEach(() => {
  for (const style of added.splice(0)) style.remove();
});

/** Whether an element is drawn: neither it nor anything it is in is left undrawn. */
export function isDrawn(element: Element): boolean {
  if (window.getComputedStyle(element).display === 'none') return false;
  return element.parentElement === null || isDrawn(element.parentElement);
}
