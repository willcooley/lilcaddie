/** Making a ticket from the Tickets page; the dialog itself is tested in new_ticket_dialog.test.tsx. */
import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {choicesOf, choose, chooserIn} from '../../testing/chooser.js';
import {done, openPage, type OpenPage} from '../../testing/page.js';
import {
  textOf,
  buttonSaying,
  fieldLabelled,
  textsOf,
  typeInto,
} from '../../testing/page_parts.js';
import {
  ADMINISTRATOR,
  alertsIn,
  buttonsIn,
  CONFLICT,
  dialog,
  focusReaches,
  keysIn,
  LIST,
  listed,
  MAKING,
  MEMBER,
  noDialog,
  OTHER_PROBLEM,
  press,
  seek,
  SERVER_FAILED,
  SHOP_AND_TOOLS,
  sign,
  statusesIn,
  stock,
  ticketsPageIn,
  till,
  TOOLS_ALONE,
} from '../../testing/ticket_list_fixtures.js';

const PROJECTS = '/api/projects';
const NEXT_PAGE = '/api/tickets?after=p2';
const OF_TOOLS = '/api/tickets?project=p_2';

const oil = listed('T-13', 'Oil the hinges', 'open');
const TILL_ALONE = {tickets: [till], next: null};
const WITH_THE_NEW = {tickets: [oil, till], next: null};

let session: object;
let page: OpenPage;

beforeEach(() => {
  session = ADMINISTRATOR;
});

afterEach(() => {
  page.server.verify();
});

const main = (): HTMLElement => ticketsPageIn(page.root);

const visit = async (path = '/tickets'): Promise<void> => {
  page = await openPage(path, {session});
};

async function open(
  list: object,
  projects = SHOP_AND_TOOLS,
  path?: string,
  address = LIST
): Promise<void> {
  await visit(path);
  await page.answer(address, list);
  await page.answer(PROJECTS, projects);
}

const project = (): HTMLButtonElement => chooserIn(dialog());

/** Asks for a ticket titled `title` in the dialog that is open. */
async function ask(title = 'Oil the hinges'): Promise<void> {
  await done(() => {
    typeInto(dialog(), 'Title', title);
  });
  await press(dialog(), 'Make the ticket');
}

/** Opens the dialog, asks for a ticket, and has the server make it under `key`. */
async function make(key = 'T-13'): Promise<void> {
  await press(main(), 'New ticket');
  await ask();
  await page.answer(MAKING, {key});
  await noDialog();
}

describe('making a ticket from the Tickets page', () => {
  it.each([
    [
      'an administrator every project',
      ADMINISTRATOR,
      SHOP_AND_TOOLS,
      ['Shop', 'Tools'],
    ],
    [
      'a person one project names that project alone',
      MEMBER,
      TOOLS_ALONE,
      ['Tools'],
    ],
  ])('offers %s', async (_who, signedIn, projects, offered) => {
    // Arrange
    session = signedIn;
    await open(TILL_ALONE, projects);

    // Act
    await press(main(), 'New ticket');

    // Assert
    expect(textsOf(dialog(), 'h2')).toEqual(['New ticket']);
    expect(await choicesOf(project())).toEqual(offered);
  });

  it('closes the dialog, says so, gives the focus back to "New ticket" and lists the tickets as the server now gives them, once and no more', async () => {
    // Arrange
    await open(TILL_ALONE);

    // Act
    await make();

    // Assert
    expect(page.server.requests()).toEqual([`GET ${LIST}`]);
    await page.answer(LIST, WITH_THE_NEW);
    await focusReaches(() => buttonSaying(main(), 'New ticket'));
    expect(page.server.requests()).toEqual([]);
    expect(keysIn(main())).toEqual(['T-13', 'T-12']);
    expect(statusesIn(main())).toEqual(['T-13 was made.']);
    expect(alertsIn(main())).toEqual([]);
  });

  it('starts empty for the next ticket', async () => {
    // Arrange
    await open(TILL_ALONE);
    await make();
    await page.answer(LIST, WITH_THE_NEW);

    // Act
    await press(main(), 'New ticket');

    // Assert
    expect(fieldLabelled(dialog(), 'Title').value).toBe('');
    expect(dialog().querySelector('textarea')?.value).toBe('');
  });

  it('asks for nothing, says nothing and gives the focus back where it is cancelled', async () => {
    // Arrange
    await open(TILL_ALONE);
    await press(main(), 'New ticket');

    // Act
    await press(dialog(), 'Cancel');

    // Assert
    await noDialog();
    await focusReaches(() => buttonSaying(main(), 'New ticket'));
    expect(page.server.requests()).toEqual([]);
    expect(statusesIn(main())).toEqual([]);
  });

  it.each([
    ['the project the address names', 'p_2', null, 'Tools', 'p_2'],
    ['the project picked in its place', 'p_2', 'Shop', 'Tools', 'p_1'],
    [
      'the first project, where the one the address names is not offered',
      'p_9',
      null,
      'Shop',
      'p_1',
    ],
  ])(
    'makes it in %s, and reads the list of the project the address names again',
    async (_which, named, picked, startsOn, sent) => {
      // Arrange
      const address = `/api/tickets?project=${named}`;
      const list = {tickets: [sign], next: null};
      await open(list, SHOP_AND_TOOLS, `/tickets?project=${named}`, address);
      await press(main(), 'New ticket');
      const startedOn = textOf(project());
      if (picked !== null) {
        await choose(project(), picked);
      }

      // Act
      await ask();

      // Assert
      const asked = page.server.expectOne(MAKING);
      await done(() => {
        asked.flush({key: 'T-13'});
      });
      await page.answer(address, list);
      expect(startedOn).toBe(startsOn);
      expect(asked.body).toEqual({
        project: sent,
        title: 'Oil the hinges',
        description: '',
      });
      expect(statusesIn(main())).toEqual(['T-13 was made.']);
    }
  );

  it('says why it was refused in the dialog alone, listing no new ticket', async () => {
    // Arrange
    const reason =
      'This project already holds 5,000 tickets, the most it keeps.';
    await open(TILL_ALONE);
    await press(main(), 'New ticket');
    await ask();

    // Act
    await page.answer(MAKING, {reason}, CONFLICT);

    // Assert
    expect(alertsIn(dialog())).toEqual([reason]);
    expect(alertsIn(main())).toEqual([]);
    expect(statusesIn(main())).toEqual([]);
    expect(keysIn(main())).toEqual(['T-12']);
  });

  it('says no longer that the last ticket was made once the next is refused', async () => {
    // Arrange
    await open(TILL_ALONE);
    await make();
    await page.answer(LIST, WITH_THE_NEW);
    const saidBefore = statusesIn(main());
    await press(main(), 'New ticket');
    await ask('Sweep the yard');

    // Act
    await page.answer(MAKING, null, SERVER_FAILED);

    // Assert
    expect(saidBefore).toEqual(['T-13 was made.']);
    expect(statusesIn(main())).toEqual([]);
    expect(alertsIn(dialog())).toEqual([OTHER_PROBLEM]);
  });

  it('says the ticket was made beside why the list could not be loaded again, where only loading the list again failed', async () => {
    // Arrange
    await open(TILL_ALONE);
    await make();

    // Act
    await page.answer(LIST, null, SERVER_FAILED);

    // Assert
    expect(statusesIn(main())).toEqual(['T-13 was made.']);
    expect(alertsIn(main())).toEqual([OTHER_PROBLEM]);
    expect(buttonsIn(main())).toContain('Try again');
  });

  it('reads the tickets searched for again, by the same search', async () => {
    // Arrange
    await open(TILL_ALONE);
    await seek(main(), 'till');
    await page.answer('/api/tickets?q=till', TILL_ALONE);

    // Act
    await make();

    // Assert
    await page.answer('/api/tickets?q=till', WITH_THE_NEW);
    expect(keysIn(main())).toEqual(['T-13', 'T-12']);
  });

  it('gives the focus to "New ticket" and not to the page’s heading when the list comes, where the list asked for on "Try again" had failed', async () => {
    // Arrange
    await visit();
    await page.answer(PROJECTS, SHOP_AND_TOOLS);
    await page.answer(LIST, null, SERVER_FAILED);
    await press(main(), 'Try again');
    await page.answer(LIST, null, SERVER_FAILED);
    await make();

    // Act
    await page.answer(LIST, WITH_THE_NEW);

    // Assert
    expect(keysIn(main())).toEqual(['T-13', 'T-12']);
    await focusReaches(() => buttonSaying(main(), 'New ticket'));
  });

  it('passes the accessibility check with the dialog open over the page', async () => {
    // Arrange
    await open(TILL_ALONE);
    await press(main(), 'New ticket');

    // Act
    const report = await axe.run(dialog(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
  });
});

describe('a ticket made while the list is being read', () => {
  it.each([
    [
      'comes',
      (first: ReturnType<OpenPage['server']['expectOne']>): void => {
        first.flush(TILL_ALONE);
      },
    ],
    [
      'fails',
      (first: ReturnType<OpenPage['server']['expectOne']>): void => {
        first.flush(null, SERVER_FAILED);
      },
    ],
  ])(
    'has the list read anew once, and is listed also where the read from before it %s late',
    async (_how, end) => {
      // Arrange
      await visit();
      await page.answer(PROJECTS, SHOP_AND_TOOLS);
      const first = page.server.expectOne(LIST);
      await make();
      const again = page.server.expectOne(LIST);

      // Act
      await done(() => {
        end(first);
      });

      // Assert
      const shownMeanwhile = [...keysIn(main()), ...alertsIn(main())];
      await done(() => {
        again.flush(WITH_THE_NEW);
      });
      expect(shownMeanwhile).toEqual([]);
      expect(page.server.requests()).toEqual([]);
      expect(keysIn(main())).toEqual(['T-13', 'T-12']);
      expect(statusesIn(main())).toEqual(['T-13 was made.']);
      expect(alertsIn(main())).toEqual([]);
    }
  );

  it('is listed with the one made just before it', async () => {
    // Arrange
    await open({tickets: [], next: null});
    await make();
    const afterTheFirst = page.server.expectOne(LIST);

    // Act
    await make('T-14');

    // Assert
    const afterBoth = page.server.expectOne(LIST);
    await done(() => {
      afterBoth.flush({
        tickets: [listed('T-14', 'Oil the hinges', 'open'), oil],
        next: null,
      });
    });
    await done(() => {
      afterTheFirst.flush({tickets: [oil], next: null});
    });
    expect(keysIn(main())).toEqual(['T-14', 'T-13']);
    expect(statusesIn(main())).toEqual(['T-14 was made.']);
  });

  it('has only the list of the project the address then names read, once', async () => {
    // Arrange
    await visit();
    await page.answer(PROJECTS, SHOP_AND_TOOLS);
    const first = page.server.expectOne(LIST);
    await make();
    const again = page.server.expectOne(LIST);

    // Act
    await page.go('/tickets?project=p_2');

    // Assert
    expect(page.server.requests()).toEqual([`GET ${OF_TOOLS}`]);
    await page.answer(OF_TOOLS, {tickets: [sign], next: null});
    await done(() => {
      first.flush(TILL_ALONE);
      again.flush(WITH_THE_NEW);
    });
    expect(page.server.requests()).toEqual([]);
    expect(keysIn(main())).toEqual(['T-3']);
  });
});

describe('a ticket made where the list has a further page', () => {
  it('leaves no further page to ask for until the list is read again, so that the ticket made is listed', async () => {
    // Arrange
    await open({tickets: [till], next: 'p2'});

    // Act
    await make();

    // Assert
    const offeredMeanwhile = buttonsIn(main());
    await page.answer(LIST, {tickets: [oil, till], next: 'p2'});
    expect(offeredMeanwhile).not.toContain('Show more tickets');
    expect(buttonsIn(main())).toContain('Show more tickets');
    expect(keysIn(main())).toEqual(['T-13', 'T-12']);
  });

  it('has a page asked for before it add nothing', async () => {
    // Arrange
    await open({tickets: [till], next: 'p2'});
    await press(main(), 'Show more tickets');
    const more = page.server.expectOne(NEXT_PAGE);
    await make();

    // Act
    await done(() => {
      more.flush({tickets: [stock], next: null});
    });

    // Assert
    await page.answer(LIST, {tickets: [oil, till], next: 'p2'});
    expect(keysIn(main())).toEqual(['T-13', 'T-12']);
    expect(alertsIn(main())).toEqual([]);
  });

  it('has the page say no longer why one could not be loaded', async () => {
    // Arrange
    await open({tickets: [till], next: 'p2'});
    await press(main(), 'Show more tickets');
    await page.answer(NEXT_PAGE, null, SERVER_FAILED);
    const saidBefore = alertsIn(main());

    // Act
    await make();

    // Assert
    await page.answer(LIST, {tickets: [oil, till], next: 'p2'});
    expect(saidBefore).toEqual([OTHER_PROBLEM]);
    expect(alertsIn(main())).toEqual([]);
    expect(statusesIn(main())).toEqual(['T-13 was made.']);
  });

  it('keeps a further page that is on its way, and that all are shown, where "New ticket" is pressed again', async () => {
    // Arrange
    await open(TILL_ALONE);
    await make();
    await page.answer(LIST, {tickets: [oil, till], next: 'p2'});
    await press(main(), 'Show more tickets');
    await press(main(), 'New ticket');

    // Act
    await page.answer(NEXT_PAGE, {tickets: [stock], next: null});

    // Assert
    expect(keysIn(main())).toEqual(['T-13', 'T-12', 'T-7']);
    expect(buttonsIn(main())).toContain('All tickets are shown');
  });
});
