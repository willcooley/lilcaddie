import {afterEach, describe, expect, it} from 'vitest';

import {choicesOf, chooserIn} from '../testing/chooser.js';
import {
  alerts,
  buttonNamed,
  buttonsNamed,
  card,
  cardsIn,
  Carried,
  changesAsked,
  column,
  dialogs,
  dialogShown,
  dragged,
  dragTold,
  hinges,
  itemsSwitchedOff,
  LIST,
  listed,
  menuItems,
  moved,
  moveMenuOpened,
  NO_CONTENT,
  openBoard,
  OTHER_PROBLEM,
  page,
  pressed,
  READER,
  recordsAnswered,
  runOf,
  SERVER_FAILED,
  sign,
  standing,
  statuses,
  stock,
  tickets,
  till,
  titleOf,
} from '../testing/board_fixtures.js';
import {done, type OpenPage} from '../testing/page.js';
import {buttonSaying, textsOf, typeInto} from '../testing/page_parts.js';
import type {Asking} from '../testing/server.js';
import {isDrawn, windowIs} from '../testing/window_width.js';

const CONFLICT = {status: 409, statusText: 'Conflict'};

let open: OpenPage;

afterEach(() => {
  open.server.verify();
});

/** The one request to give the ticket under `key` another state. */
const moveAsked = (key: string): Asking =>
  open.server.expectOne({method: 'POST', url: `/api/tickets/${key}/state`});

/** Has the server say that it did what `asked` asks for. */
const granted = async (asked: Asking): Promise<void> =>
  done(() => {
    asked.flush(null, NO_CONTENT);
  });

const AS_FIRST_READ = [
  ['Ready', ['T-7']],
  ['Agent working', ['T-12']],
  ['Needs you', ['T-5']],
  ['Done', ['T-3']],
];

/** Another ticket whose run completed, which waits to be accepted. */
const van = listed(
  'T-4',
  'Wash the van',
  'in progress',
  runOf('r_4', 'completed')
);

/** The keys of the cards that have a button that says `label`. */
const cardsOffering = (label: string): string[] =>
  standing()
    .flatMap(([, keys]) => keys)
    .filter(key => textsOf(card(key), 'button').includes(label));

describe('the Move menu of a card on the Board', () => {
  it.each([
    ['Ready', 'T-7', ['Move to Agent working', 'Move to Done']],
    ['Agent working', 'T-12', ['Move to Ready', 'Move to Done']],
    ['Needs you', 'T-5', ['Move to Ready', 'Move to Done']],
    ['Done', 'T-3', ['Move to Ready', 'Move to Agent working']],
  ])(
    'offers in %s the states its ticket is not in',
    async (_column, key, offered) => {
      // Arrange
      open = await openBoard(tickets);

      // Act
      await moveMenuOpened(key);

      // Assert
      expect(menuItems()).toEqual(offered);
    }
  );

  it('is named by its ticket’s key', async () => {
    // Arrange
    const list = tickets;

    // Act
    open = await openBoard(list);

    // Assert
    expect(
      buttonsNamed(page()).filter(name => name.startsWith('Move'))
    ).toEqual(['Move T-7', 'Move T-12', 'Move T-5', 'Move T-3']);
  });

  it('shows the card in the column of the state chosen once the server has moved its ticket, and not before', async () => {
    // Arrange
    open = await openBoard(tickets);
    await moved('T-7', 'Move to Done');
    const stoodMeanwhile = standing();

    // Act
    await granted(moveAsked('T-7'));

    // Assert
    expect(stoodMeanwhile).toEqual(AS_FIRST_READ);
    expect(standing()).toEqual([
      ['Ready', []],
      ['Agent working', ['T-12']],
      ['Needs you', ['T-5']],
      ['Done', ['T-7', 'T-3']],
    ]);
  });

  it.each([
    ['T-7', 'Move to Agent working', 'in progress', 'Agent working'],
    ['T-7', 'Move to Done', 'done', 'Done'],
    ['T-3', 'Move to Ready', 'open', 'Ready'],
  ])(
    'asks the server to move %s on "%s" to the state "%s", and says as a status that it moved, naming the column',
    async (key, item, state, name) => {
      // Arrange
      open = await openBoard(tickets);

      // Act
      await moved(key, item);

      // Assert
      const asked = moveAsked(key);
      expect(asked.body).toEqual({state});
      await granted(asked);
      expect(statuses()).toEqual([`${key} moved to ${name}.`]);
      expect(alerts()).toEqual([]);
      expect(cardsIn(name)).toContain(key);
    }
  );

  it('leaves the focus on the title of the card where it now stands', async () => {
    // Arrange
    open = await openBoard(tickets);
    await moved('T-7', 'Move to Done');

    // Act
    await granted(moveAsked('T-7'));

    // Assert
    expect(cardsIn('Done')).toEqual(['T-7', 'T-3']);
    expect(document.activeElement).toBe(titleOf('T-7'));
  });

  it('keeps the card of a ticket whose latest run completed in Needs you when the ticket is moved to Agent working, the state it is in', async () => {
    // Arrange
    open = await openBoard({tickets: [sign], next: null});
    await moved('T-3', 'Move to Agent working');

    // Act
    await granted(moveAsked('T-3'));

    // Assert
    await recordsAnswered(open.server);
    expect(standing()).toEqual([
      ['Ready', []],
      ['Agent working', []],
      ['Needs you', ['T-3']],
      ['Done', []],
    ]);
  });

  it.each([
    [stock, 'T-7', 'Move to Done', 'Done'],
    [sign, 'T-3', 'Move to Agent working', 'Needs you'],
  ])(
    'shows in a narrow window the column the card then stands in: %#',
    async (ticket, key, item, name) => {
      // Arrange
      windowIs('narrow');
      open = await openBoard({tickets: [ticket], next: null});
      await moved(key, item);

      // Act
      await granted(moveAsked(key));

      // Assert
      await recordsAnswered(open.server);
      expect(cardsIn(name)).toEqual([key]);
      expect(isDrawn(card(key))).toBe(true);
      expect(document.activeElement).toBe(titleOf(key));
    }
  );

  it('leaves the card where it was where the server refuses, saying in an alert why in the server’s words', async () => {
    // Arrange
    const reason = 'Only a person of the ticket’s project changes it.';
    open = await openBoard(tickets);
    await moved('T-7', 'Move to Done');

    // Act
    await done(() => {
      moveAsked('T-7').flush({reason}, CONFLICT);
    });

    // Assert
    expect(alerts()).toEqual([`T-7 was not moved. ${reason}`]);
    expect(statuses()).toEqual([]);
    expect(standing()).toEqual(AS_FIRST_READ);
  });

  it('says in an alert that a ticket was not moved where the server fails, until the next move is asked for', async () => {
    // Arrange
    open = await openBoard(tickets);
    await moved('T-7', 'Move to Done');
    await done(() => {
      moveAsked('T-7').flush(null, SERVER_FAILED);
    });
    const saidBefore = alerts();
    const stoodBefore = cardsIn('Ready');

    // Act
    await moved('T-7', 'Move to Done');

    // Assert
    const saidMeanwhile = alerts();
    await granted(moveAsked('T-7'));
    expect(saidBefore).toEqual([`T-7 was not moved. ${OTHER_PROBLEM}`]);
    expect(stoodBefore).toEqual(['T-7']);
    expect(saidMeanwhile).toEqual([]);
    expect(alerts()).toEqual([]);
  });
});

describe('"Accept as done" on the Board', () => {
  it('sends nothing where it is pressed while another move is on its way', async () => {
    // Arrange
    open = await openBoard({tickets: [hinges, van], next: null});
    await pressed(buttonSaying(card('T-5'), 'Accept as done'));

    // Act
    await pressed(buttonSaying(card('T-4'), 'Accept as done'));

    // Assert
    expect(changesAsked(open.server)).toEqual(['POST /api/tickets/T-5/state']);
    await granted(moveAsked('T-5'));
    expect(cardsIn('Needs you')).toEqual(['T-4']);
  });

  it('and the items of the Move menu are marked as not available while a move is on its way', async () => {
    // Arrange
    open = await openBoard({tickets: [hinges, van], next: null});

    // Act
    await pressed(buttonSaying(card('T-5'), 'Accept as done'));

    // Assert
    await moveMenuOpened('T-4');
    const accept = buttonSaying(card('T-4'), 'Accept as done');
    const marked = accept.getAttribute('aria-disabled');
    const inReach = !accept.disabled;
    const switchedOff = itemsSwitchedOff();
    await granted(moveAsked('T-5'));
    expect(marked).toBe('true');
    expect(inReach).toBe(true);
    expect(switchedOff).toEqual([true, true]);
    expect(
      buttonSaying(card('T-4'), 'Accept as done').getAttribute('aria-disabled')
    ).not.toBe('true');
  });

  it('is on the card of a ticket whose latest run completed, named by the ticket’s key, and on no other', async () => {
    // Arrange
    const list = {
      tickets: [
        till,
        stock,
        hinges,
        listed('T-4', 'Wash the van', 'in progress', runOf('r_4', 'failed')),
        listed(
          'T-2',
          'Buy paint',
          'in progress',
          runOf('r_2', 'completed', 'not verified')
        ),
        sign,
      ],
      next: null,
    };

    // Act
    open = await openBoard(list);

    // Assert
    expect(cardsOffering('Accept as done')).toEqual(['T-5']);
    expect(buttonsNamed(card('T-5'))).toContain('Accept as done: T-5');
  });

  it('asks the server to give the ticket the state done, and then shows its card in Done', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await pressed(buttonSaying(card('T-5'), 'Accept as done'));

    // Assert
    const asked = moveAsked('T-5');
    expect(asked.body).toEqual({state: 'done'});
    await granted(asked);
    expect(cardsIn('Done')).toEqual(['T-5', 'T-3']);
    expect(statuses()).toEqual(['T-5 moved to Done.']);
  });
});

describe('a card dragged on the Board', () => {
  it.each([
    ['T-7', 'Done', 'done'],
    ['T-7', 'Agent working', 'in progress'],
    ['T-3', 'Ready', 'open'],
  ])(
    'has the server asked to move %s to %s, where it is then shown with the focus on it',
    async (key, name, state) => {
      // Arrange
      open = await openBoard(tickets);

      // Act
      const dropped = await dragged(key, name);

      // Assert
      const asked = moveAsked(key);
      expect(dropped).toBe(true);
      expect(asked.body).toEqual({state});
      await granted(asked);
      await recordsAnswered(open.server);
      expect(cardsIn(name)).toContain(key);
      expect(statuses()).toEqual([`${key} moved to ${name}.`]);
      expect(document.activeElement).toBe(titleOf(key));
    }
  );

  it('is not taken by Needs you, where a ticket comes by what its run says alone, even where it is dropped there', async () => {
    // Arrange
    open = await openBoard(tickets);
    const carried = new Carried();
    await dragTold('dragstart', card('T-7'), carried);

    // Act
    const over = await dragTold('dragover', column('Needs you'), carried);
    await dragTold('drop', column('Needs you'), carried);

    // Assert
    expect(over.defaultPrevented).toBe(false);
    expect(changesAsked(open.server)).toEqual([]);
    expect(standing()).toEqual(AS_FIRST_READ);
  });

  it('sends nothing from Needs you to Agent working, the state it is in, and says why it stays', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await dragged('T-5', 'Agent working');

    // Assert
    expect(changesAsked(open.server)).toEqual([]);
    expect(cardsIn('Needs you')).toEqual(['T-5']);
    expect(statuses()).toEqual([
      'T-5 is under way already. It stays in Needs you until its run moves on, or you move it to Ready or Done.',
    ]);
  });

  it('sends and says nothing where it is dropped in its own column', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await dragged('T-7', 'Ready');

    // Assert
    expect(changesAsked(open.server)).toEqual([]);
    expect(statuses()).toEqual([]);
    expect(standing()).toEqual(AS_FIRST_READ);
  });

  it('is told from anything else dragged over a column, which is ignored', async () => {
    // Arrange
    open = await openBoard(tickets);
    const carried = new Carried();
    carried.setData('text/plain', 'T-7');

    // Act
    const over = await dragTold('dragover', column('Done'), carried);
    const drop = await dragTold('drop', column('Done'), carried);

    // Assert
    expect(over.defaultPrevented).toBe(false);
    expect(drop.defaultPrevented).toBe(false);
    expect(changesAsked(open.server)).toEqual([]);
    expect(standing()).toEqual(AS_FIRST_READ);
  });

  it('is not taken up while another ticket is being moved', async () => {
    // Arrange
    open = await openBoard(tickets);
    await pressed(buttonSaying(card('T-5'), 'Accept as done'));

    // Act
    const dropped = await dragged('T-7', 'Done');

    // Assert
    expect(dropped).toBe(false);
    expect(changesAsked(open.server)).toEqual(['POST /api/tickets/T-5/state']);
    await granted(moveAsked('T-5'));
  });

  it('is not taken up by the reader, whose columns take none', async () => {
    // Arrange
    open = await openBoard(tickets, {session: READER, projects: null});
    const carried = new Carried();

    // Act
    const dropped = await dragged('T-7', 'Done');
    await dragTold('dragstart', card('T-7'), carried);
    const over = await dragTold('dragover', column('Done'), carried);
    await dragTold('drop', column('Done'), carried);

    // Assert
    expect(dropped).toBe(false);
    expect(over.defaultPrevented).toBe(false);
    expect(changesAsked(open.server)).toEqual([]);
    expect(cardsIn('Ready')).toEqual(['T-7']);
  });
});

describe('"Hand to an agent" on the Board', () => {
  it('is on the cards in Ready alone, named by the ticket’s key', async () => {
    // Arrange
    const list = tickets;

    // Act
    open = await openBoard(list);

    // Assert
    expect(cardsOffering('Hand to an agent')).toEqual(['T-7']);
    expect(buttonsNamed(card('T-7'))).toContain('Hand to an agent: T-7');
  });

  it('opens a dialog with the command to run in a checkout, which names the ticket’s key', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await pressed(buttonSaying(card('T-7'), 'Hand to an agent'));

    // Assert
    expect(textsOf(dialogShown(), 'h2')).toEqual(['Hand T-7 to an agent']);
    expect(textsOf(dialogShown(), 'code')).toEqual([
      'lilcaddie start feature --goal "<what to build>" --ticket T-7',
    ]);
    expect(changesAsked(open.server)).toEqual([]);
  });

  it.each([
    ['copied', true, 'The command was copied.'],
    [
      'not copied',
      false,
      'The command could not be copied. Select it and copy it yourself.',
    ],
  ])(
    'says in that dialog that the command that names the ticket was %s',
    async (_how, copies, says) => {
      // Arrange
      const copied: string[] = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string): Promise<void> => {
            if (!copies) throw new Error('The browser refuses to copy.');
            copied.push(text);
            return Promise.resolve();
          },
        },
      });
      open = await openBoard(tickets);
      await pressed(buttonSaying(card('T-7'), 'Hand to an agent'));

      // Act
      await pressed(buttonSaying(dialogShown(), 'Copy'));

      // Assert
      Reflect.deleteProperty(navigator, 'clipboard');
      expect(copied).toEqual(
        copies
          ? ['lilcaddie start feature --goal "<what to build>" --ticket T-7']
          : []
      );
      expect(textsOf(dialogShown(), '[role=status]')).toEqual([says]);
    }
  );
});

describe('"New ticket" on the Board', () => {
  it('opens a dialog that takes a project, a title and a description', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await pressed(buttonNamed(page(), 'New ticket'));

    // Assert
    const dialog = dialogShown();
    expect(textsOf(dialog, 'h2')).toEqual(['New ticket']);
    expect(textsOf(dialog, 'label')).toEqual([
      'Project',
      'Title',
      'Description',
    ]);
    expect(await choicesOf(chooserIn(dialog))).toEqual(['Shop', 'Tools']);
  });

  it('makes the ticket in the first project where none other was chosen, closes the dialog, says where the ticket stands, and reads the list again', async () => {
    // Arrange
    open = await openBoard(tickets);
    await pressed(buttonNamed(page(), 'New ticket'));
    await done(() => {
      typeInto(dialogShown(), 'Title', 'Sweep the yard');
    });

    // Act
    await pressed(buttonSaying(dialogShown(), 'Make the ticket'));

    // Assert
    const asked = open.server.expectOne({method: 'POST', url: LIST});
    expect(asked.body).toEqual({
      project: 'p_1',
      title: 'Sweep the yard',
      description: '',
    });
    await done(() => {
      asked.flush({key: 'T-13'});
    });
    await open.answer(LIST, {
      tickets: [listed('T-13', 'Sweep the yard', 'open'), stock, sign],
      next: null,
    });
    expect(dialogs()).toEqual([]);
    expect(statuses()).toEqual(['T-13 was made. It stands in Ready.']);
    expect(cardsIn('Ready')).toEqual(['T-13', 'T-7']);
  });

  it('starts on the project the address names, and makes the ticket in it', async () => {
    // Arrange
    open = await openBoard(
      {tickets: [], next: null},
      {path: '/board?project=p_2', address: '/api/tickets?project=p_2'}
    );
    await pressed(buttonNamed(page(), 'New ticket'));
    await done(() => {
      typeInto(dialogShown(), 'Title', 'Sharpen the saw');
    });

    // Act
    await pressed(buttonSaying(dialogShown(), 'Make the ticket'));

    // Assert
    const asked = open.server.expectOne({method: 'POST', url: LIST});
    expect(asked.body).toEqual({
      project: 'p_2',
      title: 'Sharpen the saw',
      description: '',
    });
    await done(() => {
      asked.flush({key: 'T-13'});
    });
    await open.answer('/api/tickets?project=p_2', {tickets: [], next: null});
  });

  it('makes no ticket, says nothing and reads no list again where its dialog is left with Cancel', async () => {
    // Arrange
    open = await openBoard(tickets);
    await pressed(buttonNamed(page(), 'New ticket'));
    await done(() => {
      typeInto(dialogShown(), 'Title', 'Sweep the yard');
    });

    // Act
    await pressed(buttonSaying(dialogShown(), 'Cancel'));

    // Assert
    expect(dialogs()).toEqual([]);
    expect(open.server.requests()).toEqual([]);
    expect(statuses()).toEqual([]);
  });
});
