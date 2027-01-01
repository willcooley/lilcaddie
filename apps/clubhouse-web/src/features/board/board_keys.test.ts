import {afterEach, describe, expect, it} from 'vitest';

import {
  buttonNamed,
  card,
  column,
  dialogs,
  dialogShown,
  focused,
  hinges,
  keyPressed,
  listed,
  menuItems,
  moveMenuOpened,
  openBoard,
  page,
  READER,
  sign,
  stock,
  tickets,
  titleOf,
} from '../../testing/board_fixtures.js';
import type {OpenPage} from '../../testing/page.js';
import {textsOf} from '../../testing/page_parts.js';
import {isDrawn, windowIs} from '../../testing/window_width.js';

let open: OpenPage;

afterEach(() => {
  open.server.verify();
});

/** The field the Board is searched with. */
function search(): HTMLInputElement {
  const found = page().querySelector<HTMLInputElement>('input[type=search]');
  if (found === null) throw new Error('The Board has no search field.');
  return found;
}

/** Two tickets in Ready, none in Agent working, and one each in Needs you and Done. */
const withAGap = {
  tickets: [listed('T-9', 'Sweep the yard', 'open'), stock, hinges, sign],
  next: null,
};

describe('the keys of the Board', () => {
  it('put the focus in the search field on /, and keep the browser from acting on the key', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    const pressed = await keyPressed('/');

    // Assert
    expect(document.activeElement).toBe(search());
    expect(pressed.defaultPrevented).toBe(true);
  });

  it.each(['c', 'C'])('open the dialog for a new ticket on %s', async key => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await keyPressed(key);

    // Assert
    expect(textsOf(dialogShown(), 'h2')).toEqual(['New ticket']);
  });

  it('open no dialog on C on the reader’s Board', async () => {
    // Arrange
    open = await openBoard(tickets, {session: READER, projects: null});

    // Act
    const pressed = await keyPressed('c');

    // Assert
    expect(dialogs()).toEqual([]);
    expect(pressed.defaultPrevented).toBe(false);
  });

  it.each(['c', '/', 'm'])(
    'leave %s to the search field while something is typed in it',
    async key => {
      // Arrange
      open = await openBoard(tickets);
      await focused(titleOf('T-7'));
      await focused(search());

      // Act
      const pressed = await keyPressed(key, search());

      // Assert
      expect(pressed.defaultPrevented).toBe(false);
      expect(dialogs()).toEqual([]);
      expect(menuItems()).toEqual([]);
      expect(document.activeElement).toBe(search());
    }
  );

  it.each([
    ['Control', {ctrlKey: true}],
    ['Command', {metaKey: true}],
    ['Alt', {altKey: true}],
  ])('open no dialog on C with %s held', async (_modifier, held) => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    const pressed = await keyPressed('c', document.body, held);

    // Assert
    expect(dialogs()).toEqual([]);
    expect(pressed.defaultPrevented).toBe(false);
  });

  it('open no second dialog on C while the dialog for a new ticket is open', async () => {
    // Arrange
    open = await openBoard(tickets);
    await keyPressed('c');

    // Act
    await keyPressed('c');

    // Assert
    expect(dialogs()).toHaveLength(1);
  });

  it('open no dialog on C while a Move menu is open', async () => {
    // Arrange
    open = await openBoard(tickets);
    await moveMenuOpened('T-7');

    // Act
    await keyPressed('c');

    // Assert
    expect(dialogs()).toEqual([]);
    expect(menuItems()).toHaveLength(2);
  });

  it.each([
    ['ArrowDown', 'T-9', 'T-7', 'the next card of its column'],
    ['ArrowUp', 'T-7', 'T-9', 'the card before it in its column'],
    [
      'ArrowRight',
      'T-9',
      'T-5',
      'the card level with it in the nearest column to the right that has cards',
    ],
    [
      'ArrowRight',
      'T-7',
      'T-5',
      'the last card of the nearest column to the right, where that column has none level with it',
    ],
    [
      'ArrowLeft',
      'T-3',
      'T-5',
      'the card level with it in the nearest column to the left that has cards',
    ],
    [
      'ArrowLeft',
      'T-5',
      'T-9',
      'the card level with it in the nearest column to the left, over a column with no card',
    ],
  ])(
    'move the focus on %s from the card of %s to that of %s: %s',
    async (key, from, to) => {
      // Arrange
      open = await openBoard(withAGap);
      await focused(titleOf(from));

      // Act
      const pressed = await keyPressed(key, titleOf(from));

      // Assert
      expect(document.activeElement).toBe(titleOf(to));
      expect(pressed.defaultPrevented).toBe(true);
    }
  );

  it.each([
    ['ArrowUp', 'T-9', 'the first card of its column'],
    ['ArrowDown', 'T-7', 'the last card of its column'],
    ['ArrowLeft', 'T-9', 'a card of the first column'],
    ['ArrowRight', 'T-3', 'a card of the last column'],
  ])(
    'leave the focus where it is on %s from the card of %s, %s',
    async (key, from) => {
      // Arrange
      open = await openBoard(withAGap);
      await focused(titleOf(from));

      // Act
      const pressed = await keyPressed(key, titleOf(from));

      // Assert
      expect(document.activeElement).toBe(titleOf(from));
      expect(pressed.defaultPrevented).toBe(false);
    }
  );

  it('show in a narrow window the column an arrow leads to, so that its card can take the focus', async () => {
    // Arrange
    windowIs('narrow');
    open = await openBoard(withAGap);
    await focused(titleOf('T-5'));

    // Act
    await keyPressed('ArrowRight', titleOf('T-5'));

    // Assert
    expect(isDrawn(column('Done'))).toBe(true);
    expect(isDrawn(column('Needs you'))).toBe(false);
    expect(document.activeElement).toBe(titleOf('T-3'));
  });

  it.each(['m', 'M'])(
    'open the Move menu of the card that holds the focus on %s',
    async key => {
      // Arrange
      open = await openBoard(tickets);
      await focused(titleOf('T-7'));

      // Act
      await keyPressed(key, titleOf('T-7'));

      // Assert
      expect(menuItems()).toEqual(['Move to Agent working', 'Move to Done']);
      expect(
        buttonNamed(card('T-7'), 'Move T-7').getAttribute('aria-expanded')
      ).toBe('true');
    }
  );

  it('open no menu on M with the focus on no card', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await keyPressed('m');

    // Assert
    expect(menuItems()).toEqual([]);
  });

  it('open no menu on M on a card of the reader’s Board, which has none', async () => {
    // Arrange
    open = await openBoard(tickets, {session: READER, projects: null});
    await focused(titleOf('T-7'));

    // Act
    const pressed = await keyPressed('m', titleOf('T-7'));

    // Assert
    expect(menuItems()).toEqual([]);
    expect(pressed.defaultPrevented).toBe(false);
  });
});
