import {afterEach, describe, expect, it} from 'vitest';

import {done} from '../../testing/page.js';
import {
  descriptionOf,
  fieldLabelled,
  textsOf,
} from '../../testing/page_parts.js';
import {
  addableShown,
  ADDABLE,
  ADMINISTRATOR,
  alerts,
  another,
  anotherOpened,
  ASSIGNEE,
  button,
  buttons,
  CHANGED_MEANWHILE,
  choices,
  chooser,
  chosen,
  completed,
  CONFLICT,
  dialog,
  disabled,
  field,
  give,
  giveTicket,
  heading,
  isDisabled,
  isHeadingFocused,
  labels,
  latestRecordGiven,
  makeAt,
  MEMBER,
  nothingWaits,
  open,
  openForm,
  OTHER_PROBLEM,
  page,
  pick,
  press,
  project,
  PROJECT,
  refuseAt,
  REFUSED,
  REFUSED_NOW,
  REMOVAL,
  runLinks,
  RUNS,
  section,
  sentTo,
  SERVER_FAILED,
  shown,
  statuses,
  ticket,
  TICKET,
  TOO_LARGE,
  type,
  visit,
  waiting,
} from '../../testing/ticket_fixtures.js';

const NOT_A_TITLE =
  'A title has 1 to 200 characters, on one line, and none that does not show.';
const LOAD_AGAIN = 'Load the ticket again';
const SAVED = 'T-12 was saved.';

/** One character outside the basic plane: one code point, which JavaScript holds as two units. */
const FACE = '\u{1F600}';

/** What the alerts in the form say. */
const alertsInTheForm = (): string[] => textsOf(page(), 'form [role=alert]');

/** Sends the form as Enter in one of its fields does, and gives the event that sent it. */
async function sendForm(): Promise<Event> {
  const sent = new Event('submit', {bubbles: true, cancelable: true});
  await done(() => {
    button('Save').form?.dispatchEvent(sent);
  });
  return sent;
}

/** The form with another title, whose save the server refused since somebody else changed the ticket. */
async function refusedAsChanged(): Promise<void> {
  await openForm();
  await type('Title', 'Mend the till');
  await press('Save');
  await refuseAt(TICKET, CHANGED_MEANWHILE);
}

afterEach(nothingWaits);

describe('the form of a ticket, opened', () => {
  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a person the ticket’s project names', MEMBER],
  ])(
    'opens for %s on "Edit" in place of the description, holding what the ticket holds, the focus in the title',
    async (_who, session) => {
      // Arrange
      await open(ticket, project, session);
      const labelsBefore = labels();

      // Act
      await press('Edit');

      // Assert
      expect(labelsBefore).toEqual(['Overseen by']);
      expect(field('Title').value).toBe('Fix the till');
      expect(field('Description').value).toBe(
        'It adds wrongly.\nSee the receipt.'
      );
      expect(chosen('State')).toBe('In progress');
      expect(button('Save').type).toBe('submit');
      expect(page().querySelectorAll('blockquote')).toHaveLength(0);
      expect(textsOf(page(), 'h2')).toContain('Edit the ticket');
      expect(document.activeElement).toBe(field('Title'));
      expect(waiting()).toEqual([]);
      expect(await choices('State')).toEqual(['Open', 'In progress', 'Done']);
    }
  );

  it('takes away meanwhile the buttons that move the ticket on, and keeps those of its runs', async () => {
    // Act
    await openForm({...ticket, runs: [completed]});

    // Assert
    expect(buttons()).toEqual([
      'Save',
      'Cancel',
      'Add a run',
      'Remove r_1',
      'Show the phases of each run',
      'Show the activity',
    ]);
  });

  it('names each field for the browser, requires the title and the state, and lets the browser offer no earlier titles', async () => {
    // Act
    await openForm();

    // Assert
    expect(
      [field('Title'), field('Description')].map(control => [
        control.name,
        control.required,
        control.getAttribute('autocomplete'),
      ])
    ).toEqual([
      ['title', true, 'off'],
      ['description', false, null],
    ]);
    expect(
      [chooser('State'), chooser('Overseen by')].map(each =>
        each.getAttribute('aria-required')
      )
    ).toEqual(['true', null]);
    expect(
      ['state', 'assignee'].filter(
        name => page().querySelector(`input[name=${name}]`) === null
      )
    ).toEqual([]);
    expect(field('Description').getAttribute('rows')).toBe('6');
  });

  it('gives beside it the facts it does not hold', async () => {
    // Act
    await openForm();

    // Assert
    expect(textsOf(section('Details'), 'dt')).toEqual([
      'State',
      'Project',
      'Made by',
      'Made',
      'Last changed',
    ]);
  });

  it('drops what was typed on "Cancel", sending nothing, and gives the focus back to "Edit"', async () => {
    // Arrange
    await openForm();
    await type('Title', 'Mend the till');

    // Act
    await press('Cancel');

    // Assert
    expect(waiting()).toEqual([]);
    expect(heading()).toBe('T-12 Fix the till');
    expect(document.activeElement).toBe(button('Edit'));
    await press('Edit');
    expect(field('Title').value).toBe('Fix the till');
  });

  it('is closed, with nothing typed, where another ticket is opened', async () => {
    // Arrange
    await openForm();
    await type('Title', '');
    await press('Save');
    const before = alerts();

    // Act
    await anotherOpened();

    // Assert
    expect(before).toEqual([NOT_A_TITLE]);
    expect(heading()).toBe('T-13 Count the stock');
    expect(alerts()).toEqual([]);
    await press('Edit');
    expect(field('Title').value).toBe(another.title);
    expect(field('Description').value).toBe('');
    expect(chosen('State')).toBe('Open');
  });
});

describe('the form of a ticket, saved', () => {
  it('sends what was typed with the version the server gave, then closes, says so, and gives the focus back to "Edit"', async () => {
    // Arrange
    await openForm();
    await type('Title', '  Mend the till  ');
    await type(
      'Description',
      'It adds wrongly on Mondays.\nSee both receipts.'
    );
    await pick('State', 'Done');

    // Act
    await press('Save');
    const sent = await makeAt(TICKET);

    // Assert
    expect(sent).toEqual({
      version: 3,
      title: 'Mend the till',
      description: 'It adds wrongly on Mondays.\nSee both receipts.',
      state: 'done',
    });
    await giveTicket({
      ...ticket,
      title: 'Mend the till',
      description: 'It adds wrongly on Mondays.\nSee both receipts.',
      state: 'done',
      version: 4,
    });
    expect(labels()).toEqual(['Overseen by']);
    expect(heading()).toBe('T-12 Mend the till');
    expect(page().querySelector('blockquote')?.textContent).toBe(
      'It adds wrongly on Mondays.\nSee both receipts.'
    );
    expect(statuses()).toEqual([SAVED]);
    expect(alerts()).toEqual([]);
    expect(document.activeElement).toBe(button('Edit'));
  });

  it.each([
    ['Open', 'open'],
    ['In progress', 'in progress'],
    ['Done', 'done'],
  ])('sends the state shown as "%s" as "%s"', async (words, state) => {
    // Arrange
    await openForm({...ticket, state: 'open'});
    await pick('State', words);

    // Act
    await press('Save');
    const sent = await makeAt(TICKET);

    // Assert
    expect(sent).toEqual({
      version: 3,
      title: 'Fix the till',
      description: 'It adds wrongly.\nSee the receipt.',
      state,
    });
    await giveTicket({...ticket, state, version: 4});
  });

  it('shows what was saved at once, and what the server gives instead once it has come', async () => {
    // Arrange
    await openForm();
    await type('Title', 'Mend the till');
    await type('Description', 'On Mondays.');
    await press('Save');

    // Act
    await makeAt(TICKET);
    const atOnce = [heading(), page().querySelector('blockquote')?.textContent];
    await giveTicket({...ticket, title: 'Sell the till', version: 5});

    // Assert
    expect(atOnce).toEqual(['T-12 Mend the till', 'On Mondays.']);
    expect(heading()).toBe('T-12 Sell the till');
    expect(page().querySelector('blockquote')?.textContent).toBe(
      ticket.description
    );
  });

  it('offers no Edit until the ticket saved has come, so that the next form is filled from it, at its version', async () => {
    // Arrange
    await openForm();
    await type('Title', 'Mend the till');
    await press('Save');
    await makeAt(TICKET);

    // Act
    const disabledMeanwhile = isDisabled('Edit');
    await press('Edit');
    const labelsMeanwhile = labels();
    await giveTicket({
      ...ticket,
      title: 'Mend the till',
      description: 'Somebody else’s words.',
      version: 5,
    });
    await press('Edit');
    await press('Save');

    // Assert
    expect(disabledMeanwhile).toBe(true);
    expect(labelsMeanwhile).toEqual(['Overseen by']);
    expect(await makeAt(TICKET)).toEqual({
      version: 5,
      title: 'Mend the till',
      description: 'Somebody else’s words.',
      state: 'in progress',
    });
    await giveTicket({...ticket, version: 6});
    expect(alerts()).toEqual([]);
    expect(statuses()).toEqual([SAVED]);
  });

  it('keeps the browser from sending the form itself, and sends the change once', async () => {
    // Arrange
    await openForm();

    // Act
    const sent = await sendForm();

    // Assert
    expect(sent.defaultPrevented).toBe(true);
    await makeAt(TICKET);
    await giveTicket({...ticket, version: 4});
  });

  it('sends one change where the form is sent twice before the page is drawn again', async () => {
    // Arrange
    await openForm();

    // Act
    await done(() => {
      button('Save').click();
      button('Save').click();
    });

    // Assert
    expect(waiting()).toEqual([`POST ${TICKET}`]);
    await makeAt(TICKET);
    await giveTicket({...ticket, version: 4});
  });

  it('holds still while it is saved: Save and Cancel are disabled and nothing can be typed or chosen', async () => {
    // Arrange
    await openForm();
    await press('Save');

    // Act
    await press('Save');
    await press('Cancel');
    await pick('State', 'Done');

    // Assert
    expect(waiting()).toEqual([`POST ${TICKET}`]);
    expect(disabled()).toEqual(['Save', 'Cancel', 'Remove r_2', 'Remove r_1']);
    expect(
      [field('Title'), field('Description')].map(each => each.readOnly)
    ).toEqual([true, true]);
    expect(chooser('State').getAttribute('aria-disabled')).toBe('true');
    expect(chosen('State')).toBe('In progress');
    await refuseAt(TICKET);
    expect(alertsInTheForm()).toEqual([REFUSED_NOW]);
    expect(disabled()).toEqual([]);
    expect(field('Title').readOnly).toBe(false);
  });

  it('says that the change was saved where only loading the ticket again failed, and offers only to try again', async () => {
    // Arrange
    await openForm();
    await type('Title', 'Mend the till');
    await press('Save');
    await makeAt(TICKET);

    // Act
    await give(TICKET, null, SERVER_FAILED);

    // Assert
    expect(alerts()).toEqual([
      'The change was saved, but the ticket could not be loaded again.',
    ]);
    expect(statuses()).toEqual([]);
    expect(buttons()).toEqual(['Try again']);
  });

  it('saves on the version "Try again" gives, where the ticket saved could not be loaded again', async () => {
    // Arrange
    await openForm();
    await press('Save');
    await makeAt(TICKET);
    await give(TICKET, null, SERVER_FAILED);

    // Act
    await press('Try again');
    await giveTicket({...ticket, version: 4});
    await give(PROJECT, project);

    // Assert
    expect(isHeadingFocused()).toBe(true);
    expect(alerts()).toEqual([]);
    await press('Edit');
    await press('Save');
    expect(await makeAt(TICKET)).toMatchObject({version: 4});
    await giveTicket({...ticket, version: 5});
  });
});

describe('the form of a ticket, refused by the page itself', () => {
  it.each([
    ['no title', ''],
    ['a title of spaces alone', '   '],
    ['a title of 201 characters', 'a'.repeat(201)],
    ['a title of 201 characters outside the basic plane', FACE.repeat(201)],
  ])(
    'says so beside the title for %s, sending nothing and keeping what was typed',
    async (_kind, title) => {
      // Arrange
      await openForm();
      await type('Title', title);
      await type('Description', 'On Mondays.');

      // Act
      await press('Save');

      // Assert
      expect(waiting()).toEqual([]);
      expect(alerts()).toEqual([NOT_A_TITLE]);
      expect(alertsInTheForm()).toEqual([NOT_A_TITLE]);
      expect(field('Title').getAttribute('aria-invalid')).toBe('true');
      expect(descriptionOf(fieldLabelled(page(), 'Title'))).toBe(NOT_A_TITLE);
      expect(field('Title').value).toBe(title);
      expect(field('Description').value).toBe('On Mondays.');
      expect(statuses()).toEqual([]);
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'says so beside the description for one of 10,001 %s, sending nothing and keeping what was typed',
    async (_kind, character) => {
      // Arrange
      const description = character.repeat(10_001);
      await openForm();
      await type('Description', description);

      // Act
      await press('Save');

      // Assert
      expect(waiting()).toEqual([]);
      expect(alerts()).toEqual([
        'A description has at most 10,000 characters, and none that does not show but a line break or a tab.',
      ]);
      expect(descriptionOf(field('Description'))).toBe(
        'A description has at most 10,000 characters, and none that does not show but a line break or a tab.'
      );
      expect(field('Description').value).toBe(description);
      expect(field('Title').value).toBe('Fix the till');
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'never for a title of 200 and a description of 10,000 %s, counted as the server counts them',
    async (_kind, character) => {
      // Arrange
      const title = character.repeat(200);
      const description = character.repeat(10_000);
      await openForm();
      await type('Title', title);
      await type('Description', description);

      // Act
      await press('Save');

      // Assert
      expect(alerts()).toEqual([]);
      expect(await makeAt(TICKET)).toEqual({
        version: 3,
        title,
        description,
        state: 'in progress',
      });
      await giveTicket({...ticket, title, description, version: 4});
      expect(statuses()).toEqual([SAVED]);
    }
  );

  it('takes away what the server said of the save before', async () => {
    // Arrange
    await refusedAsChanged();
    await type('Title', '');

    // Act
    await press('Save');

    // Assert
    expect(alerts()).toEqual([NOT_A_TITLE]);
    expect(buttons()).not.toContain(LOAD_AGAIN);
  });

  it('says nothing of a title left empty where the form is sent while another change is on its way', async () => {
    // Arrange
    await openForm();
    await press('Remove r_2');
    await type('Title', '');

    // Act
    await sendForm();

    // Assert
    expect(field('Title').value).toBe('');
    expect(alerts()).toEqual([]);
    expect(waiting()).toEqual([`POST ${REMOVAL}`]);
    await refuseAt(REMOVAL);
    expect(alerts()).toEqual([REFUSED_NOW]);
  });
});

describe('the form of a ticket, refused by the server', () => {
  it.each([
    [
      'a title, with status 400',
      REFUSED,
      'A ticket’s title has 1 to 200 characters, on one line.',
    ],
    [
      'a description, with status 400',
      REFUSED,
      'A ticket’s description has at most 10,000 characters.',
    ],
    [
      'a request larger than it reads, with status 413',
      TOO_LARGE,
      'A ticket is sent in at most 64 KiB.',
    ],
  ])(
    'says why in the form in the server’s words, for %s, keeping what was typed and offering no other ticket',
    async (_kind, status, reason) => {
      // Arrange
      await openForm();
      await type('Title', 'Mend the till');
      await type('Description', 'On Mondays.');
      await pick('State', 'Done');
      await press('Save');

      // Act
      await refuseAt(TICKET, reason, status);

      // Assert
      expect(alertsInTheForm()).toEqual([reason]);
      expect(alerts()).toEqual([reason]);
      expect(field('Title').value).toBe('Mend the till');
      expect(field('Description').value).toBe('On Mondays.');
      expect(chosen('State')).toBe('Done');
      expect(statuses()).toEqual([]);
      expect(buttons()).not.toContain(LOAD_AGAIN);
    }
  );

  it('says that somebody changed the ticket meanwhile, keeps what was typed, and offers to load the ticket again', async () => {
    // Act
    await refusedAsChanged();

    // Assert
    expect(alertsInTheForm()).toEqual([CHANGED_MEANWHILE]);
    expect(alerts()).toEqual([CHANGED_MEANWHILE]);
    expect(field('Title').value).toBe('Mend the till');
    expect(button(LOAD_AGAIN).type).toBe('button');
    await press('Save');
    expect(sentTo(TICKET).body).toMatchObject({version: 3});
  });

  it('fills the form with what the server now gives on "Load the ticket again", at its version, the focus in the title', async () => {
    // Arrange
    await refusedAsChanged();

    // Act
    await press(LOAD_AGAIN);
    const saidMeanwhile = alerts();
    await giveTicket({
      ...ticket,
      title: 'Fix the till by Friday',
      state: 'done',
      version: 4,
    });

    // Assert
    expect(saidMeanwhile).toEqual([]);
    expect(field('Title').value).toBe('Fix the till by Friday');
    expect(chosen('State')).toBe('Done');
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain(LOAD_AGAIN);
    expect(document.activeElement).toBe(field('Title'));
    await press('Save');
    expect(await makeAt(TICKET)).toEqual({
      version: 4,
      title: 'Fix the till by Friday',
      description: ticket.description,
      state: 'done',
    });
    await giveTicket({...ticket, version: 5});
  });

  it('says only why the ticket could not be loaded where that fails, a change made before it having been read since', async () => {
    // Arrange
    await openForm();
    await press('Remove r_2');
    await makeAt(REMOVAL);
    await giveTicket({...ticket, runs: [completed]});
    await type('Title', 'Mend the till');
    await press('Save');
    await refuseAt(TICKET, CHANGED_MEANWHILE);

    // Act
    await press(LOAD_AGAIN);
    await give(TICKET, null, SERVER_FAILED);

    // Assert
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });

  it('fills the form with what "Try again" gives where "Load the ticket again" had failed', async () => {
    // Arrange
    await refusedAsChanged();
    await press(LOAD_AGAIN);
    await give(TICKET, null, SERVER_FAILED);

    // Act
    await press('Try again');
    await giveTicket({...ticket, title: 'Fix the door', version: 4});
    await give(PROJECT, project);

    // Assert
    expect(field('Title').value).toBe('Fix the door');
    await press('Save');
    expect(await makeAt(TICKET)).toMatchObject({version: 4});
    await giveTicket({...ticket, version: 5});
  });

  it('keeps what is typed after the ticket was loaded again where it is read once more after a later change', async () => {
    // Arrange
    await refusedAsChanged();
    await press(LOAD_AGAIN);
    await giveTicket({...ticket, title: 'Fix the door', version: 4});
    await type('Title', 'Sweep the yard');

    // Act
    await press('Remove r_2');
    await makeAt(REMOVAL);
    await giveTicket({
      ...ticket,
      title: 'Fix the door',
      version: 4,
      runs: [completed],
    });

    // Assert
    expect(field('Title').value).toBe('Sweep the yard');
  });

  it('still offers to load the ticket again once "Add a run" was opened and closed', async () => {
    // Arrange
    await refusedAsChanged();

    // Act
    await addableShown();
    await press('Close', dialog());

    // Assert
    expect(alertsInTheForm()).toEqual([CHANGED_MEANWHILE]);
    expect(buttons()).toContain(LOAD_AGAIN);
  });

  it('says nothing of it on another ticket opened since', async () => {
    // Arrange
    await refusedAsChanged();

    // Act
    await anotherOpened();

    // Assert
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain(LOAD_AGAIN);
  });
});

describe('the form of a ticket, while another change is made', () => {
  it.each([
    [
      'the ticket is assigned',
      ASSIGNEE,
      async (): Promise<void> => pick('Overseen by', 'grace@example.com'),
      {assignee: 'grace@example.com'},
    ],
    [
      'a run is removed',
      REMOVAL,
      async (): Promise<void> => press('Remove r_2'),
      {runs: [completed]},
    ],
    [
      'a run is added',
      RUNS,
      async (): Promise<void> => {
        await addableShown();
        await press('Add r_9', dialog());
      },
      {},
    ],
  ])(
    'keeps what was typed before and meanwhile where %s, and saves on the version the form was filled from',
    async (_kind, address, change, changed) => {
      // Arrange
      await openForm();
      await type('Title', 'Mend the till');

      // Act
      await change();
      await type('Description', 'Typed while it is on its way.');
      await makeAt(address);
      await pick('State', 'Done');
      const disabledMeanwhile = isDisabled('Save');
      await giveTicket({...ticket, ...changed, version: 7});

      // Assert
      expect(disabledMeanwhile).toBe(true);
      expect(alerts()).toEqual([]);
      await press('Save');
      expect(await makeAt(TICKET)).toEqual({
        version: 3,
        title: 'Mend the till',
        description: 'Typed while it is on its way.',
        state: 'done',
      });
      await giveTicket(ticket);
    }
  );

  it('comes back as typed once "Try again" gave the ticket that could not be read after that change', async () => {
    // Arrange
    await openForm();
    await type('Title', 'Mend the till');
    await press('Remove r_2');
    await makeAt(REMOVAL);
    await give(TICKET, null, SERVER_FAILED);

    // Act
    await press('Try again');
    await giveTicket({...ticket, runs: [completed]});
    await give(PROJECT, project);

    // Assert
    expect(field('Title').value).toBe('Mend the till');
    expect(runLinks()).toEqual(['/checkouts/c2/runs/r_1']);
  });
});

describe('the form of a ticket, left while it is saved', () => {
  it.each([
    ['made', async (): Promise<unknown> => makeAt(TICKET)],
    [
      'refused',
      async (): Promise<void> => refuseAt(TICKET, CHANGED_MEANWHILE, CONFLICT),
    ],
  ])(
    'says nothing on another ticket, and reads neither again, once the save is %s',
    async (_kind, answered) => {
      // Arrange
      await openForm();
      await type('Title', 'Mend the till');
      await press('Save');
      await anotherOpened();

      // Act
      await answered();

      // Assert
      expect(waiting()).toEqual([]);
      expect(heading()).toBe('T-13 Count the stock');
      expect(alerts()).toEqual([]);
      expect(statuses()).toEqual([]);
      expect(disabled()).toEqual([]);
    }
  );
});

describe('the form of a ticket, while the project’s people are read', () => {
  it('can be typed in, and offers no chooser of the overseer until they come', async () => {
    // Arrange
    await visit();
    await giveTicket(ticket);

    // Act
    await press('Edit');

    // Assert
    expect(labels()).toEqual(['Title', 'Description', 'State']);
    await give(PROJECT, project);
    expect(chosen('Overseen by')).toBe('ada@example.com');
    expect(document.activeElement).toBe(field('Title'));
  });

  it('saves on the version the ticket has after a save, where that ticket came while the runs that can be added were still being read', async () => {
    // Arrange
    await openForm();
    await press('Add a run');
    await press('Close', dialog());
    await press('Save');
    await makeAt(TICKET);
    await giveTicket({...ticket, version: 4});

    // Act
    await press('Edit');
    await press('Save');

    // Assert
    expect(await makeAt(TICKET)).toMatchObject({version: 4});
    await giveTicket({...ticket, version: 5});
    await done(() => {
      shown().server.match(ADDABLE);
    });
    await latestRecordGiven();
  });
});
