/** The keys of the Board: which card an arrow leads to, and when a key is the Board's at all. */
import {BOARD_COLUMNS, type BoardColumn} from './ticket_standing.js';

const COLUMN = '[data-board-column]';
const CARD = '[data-board-card]';
const OPEN_ABOVE = '[role=dialog], [role=alertdialog], [role=menu]';

const isTypedIn = (target: Element | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/** Whether a key pressed is the Board's: none is while something is typed, a dialog or a menu is open, or a modifier is held. */
export function isForTheBoard(pressed: KeyboardEvent): boolean {
  if (pressed.defaultPrevented || pressed.ctrlKey || pressed.metaKey) {
    return false;
  }
  const target = pressed.target instanceof Element ? pressed.target : null;
  return (
    !pressed.altKey &&
    !isTypedIn(target) &&
    document.querySelector(OPEN_ABOVE) === null
  );
}

/** The card a key was pressed in. */
export const cardOf = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>(CARD) : null;

export const cardWithKey = (key: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(CARD)].find(
    card => card.dataset['boardCard'] === key
  );

/** The column a card is drawn in. */
export function columnHolding(card: HTMLElement): BoardColumn | undefined {
  const name = card.closest<HTMLElement>(COLUMN)?.dataset['boardColumn'];
  return BOARD_COLUMNS.find(each => each === name);
}

/** What a card is opened with, which holds the focus for it. */
export const openerOf = (card: HTMLElement | undefined): HTMLElement | null =>
  card?.querySelector<HTMLElement>('button[data-opens-card]') ?? null;

/** The card an arrow key leads to from `card`: the next or the one before in its column, or the one level with it in the nearest column that has cards. */
export function cardBeside(
  card: HTMLElement,
  key: string
): HTMLElement | undefined {
  const columns = [...document.querySelectorAll(COLUMN)].map(column => [
    ...column.querySelectorAll<HTMLElement>(CARD),
  ]);
  const across = columns.findIndex(cards => cards.includes(card));
  const own = columns[across];
  if (own === undefined) return undefined;
  const down = own.indexOf(card);
  switch (key) {
    case 'ArrowDown':
      return own[down + 1];
    case 'ArrowUp':
      return down === 0 ? undefined : own[down - 1];
    case 'ArrowRight':
      return levelWith(columns.slice(across + 1), down);
    case 'ArrowLeft':
      return levelWith(columns.slice(0, across).toReversed(), down);
    default:
      return undefined;
  }
}

/** The card at `down`, or the last above it, in the first of `columns` that has cards. */
function levelWith(
  columns: ReadonlyArray<readonly HTMLElement[]>,
  down: number
): HTMLElement | undefined {
  const column = columns.find(cards => cards.length > 0);
  return column?.[Math.min(down, column.length - 1)];
}
