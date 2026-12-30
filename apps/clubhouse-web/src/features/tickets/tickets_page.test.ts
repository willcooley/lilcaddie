import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done, openPage, type OpenPage} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  textOf,
  textsOf,
  typeIn,
} from '../../testing/page_parts.js';
import {
  ADMINISTRATOR,
  alertsIn,
  buttonsIn,
  keysIn,
  linksIn,
  LIST,
  listed,
  MEMBER,
  NO_PROJECTS,
  OTHER_PROBLEM,
  press,
  READER,
  searchField,
  seek,
  SERVER_FAILED,
  SHOP_AND_TOOLS,
  sign,
  statusesIn,
  stock,
  THREE_TICKETS,
  ticketsPageIn,
  till,
} from '../../testing/ticket_list_fixtures.js';

const PROJECTS = '/api/projects';
const NEXT_PAGE = '/api/tickets?after=p2';
const OF_TOOLS = '/api/tickets?project=p_2';
const PROJECTS_NOT_LOADED = `The projects a ticket can be made in could not be loaded. ${OTHER_PROBLEM}`;
const MAKE_A_PROJECT_FIRST =
  'A ticket is made in a project, and no project is made yet. Make the first project on the Projects page.';
const NONE = {tickets: [], next: null};
/** What the page always offers to press. */
const FILTERS = ['Any state', 'Open', 'In progress', 'Done'];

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

/**
 * Opens the page at `path` and answers for the list of tickets at `address`; and, where `projects` is given, for the
 * projects a ticket can be made in, which the reader's page does not ask for.
 */
async function open(
  list: object,
  projects: object | null = SHOP_AND_TOOLS,
  path?: string,
  address = LIST
): Promise<void> {
  await visit(path);
  await page.answer(address, list);
  if (projects !== null) await page.answer(PROJECTS, projects);
}

const heading = (): HTMLElement | null => main().querySelector('h1');

const cells = (): string[][] =>
  [...main().querySelectorAll('tbody tr')].map(row => textsOf(row, 'td'));

/** What each paragraph shown on the page says; one in a part the page hides is not shown. */
const paragraphs = (): string[] =>
  [...main().querySelectorAll('p')]
    .filter(found => found.closest('[hidden]') === null)
    .map(textOf);

/** The states the list is narrowed to, as the filters mark them. */
const statesChosen = (): string[] =>
  textsOf(main(), '[role=group][aria-label=State] [aria-pressed=true]');

describe('the Tickets page', () => {
  it('shows the tickets the caller may read as a table, each key and title linking to the ticket’s page', async () => {
    // Arrange
    const list = THREE_TICKETS;

    // Act
    await open(list);

    // Assert
    expect(textsOf(main(), 'h1')).toEqual(['Tickets']);
    expect(document.title).toBe('Tickets – Clubhouse');
    expect(textsOf(main(), 'thead th')).toEqual([
      'Ticket',
      'State',
      'Latest run',
      'Overseen by',
      'Project',
    ]);
    expect(cells()).toEqual([
      [
        'T-12 Fix the till',
        'In progress',
        'No run yet',
        'ada@example.com',
        'Shop',
      ],
      ['T-7 Count the stock', 'Open', 'No run yet', 'Nobody', 'Shop'],
      [
        'T-3 Paint the sign',
        'Done',
        'No run yet',
        'grace@example.com',
        'Tools',
      ],
    ]);
    expect(linksIn(main(), 'tbody a')).toEqual([
      ['T-12 Fix the till', '/tickets/T-12'],
      ['T-7 Count the stock', '/tickets/T-7'],
      ['T-3 Paint the sign', '/tickets/T-3'],
    ]);
  });

  it('sets the table in a box named "Tickets" that Tab reaches, with the name of its column beside each cell', async () => {
    // Arrange
    session = READER;

    // Act
    await open({tickets: [till], next: null}, null);

    // Assert
    const box = main().querySelector<HTMLElement>('[role=region]');
    expect([box?.getAttribute('aria-label'), box?.tabIndex]).toEqual([
      'Tickets',
      0,
    ]);
    expect(
      [...main().querySelectorAll('tbody td')].map(cell =>
        cell.getAttribute('data-label')
      )
    ).toEqual(textsOf(main(), 'thead th'));
  });

  it('shows a title that holds markup as the characters written, making no element of it', async () => {
    // Arrange
    const written = '<img src=x onerror=alert(1)>';

    // Act
    await open({tickets: [listed('T-1', written, 'open')], next: null});

    // Assert
    expect(cells()[0]?.[0]).toBe(`T-1 ${written}`);
    expect(main().querySelectorAll('img, script')).toHaveLength(0);
  });

  it('shows a ticket’s latest run by its id, linking to the run’s page, with how the run stands', async () => {
    // Arrange
    const latestRun = {
      id: 'r_2',
      checkout: 'c1',
      repository: 'acme/shop',
      loop: 'ship',
      state: 'failed',
      mark: 'verified',
      receivedAt: '2026-03-01T11:00:00.000Z',
      checkedAt: '2026-03-01T11:00:00.000Z',
    };

    // Act
    await open({tickets: [{...till, latestRun}, stock], next: null});

    // Assert
    expect(textsOf(main(), 'td[data-label="Latest run"]')).toEqual([
      'r_2 failed',
      'No run yet',
    ]);
    expect(linksIn(main(), 'td[data-label="Latest run"] a')).toEqual([
      ['r_2', '/checkouts/c1/runs/r_2'],
    ]);
  });

  it('says "no longer in the project" after the address of an overseer the ticket’s project no longer names, and nothing after one it names', async () => {
    // Arrange
    const former = {
      ...listed('T-14', 'Mend the door', 'open', 'linus@example.com'),
      assigneeInProject: false,
    };

    // Act
    await open({tickets: [former, till], next: null});

    // Assert
    expect(textsOf(main(), 'td[data-label="Overseen by"]')).toEqual([
      'linus@example.com (no longer in the project)',
      'ada@example.com',
    ]);
  });

  it('explains under Help what a ticket is, and when a run started with a ticket’s key is listed on it', async () => {
    // Arrange
    await open(THREE_TICKETS);

    // Act
    await press(main(), 'Help');

    // Assert
    const help = buttonSaying(main(), 'Help');
    const explained = document.getElementById(
      help.getAttribute('aria-controls') ?? ''
    );
    expect(help.getAttribute('aria-expanded')).toBe('true');
    expect(explained?.hidden).toBe(false);
    expect(textsOf(explained ?? main(), 'p')).toEqual([
      'A ticket is a piece of work written down in one project: a title, a description, a state and at most one assignee, the person who oversees it. Its key is T- and a number.',
      'A run started with a ticket’s key is listed on the ticket once its record is received, where the ticket’s project lists the checkout’s repository and the ticket has fewer than 200 runs.',
    ]);
  });

  it('says "Loading the tickets…" as a status until the list has come', async () => {
    // Arrange
    session = READER;

    // Act
    await visit();

    // Assert
    const saidMeanwhile = statusesIn(main());
    await page.answer(LIST, THREE_TICKETS);
    expect(saidMeanwhile).toEqual(['Loading the tickets…']);
    expect(statusesIn(main())).toEqual([]);
  });

  it('can be used by keyboard and passes the accessibility check, with the search and the table shown', async () => {
    // Arrange
    await open(THREE_TICKETS);

    // Act
    const report = await axe.run(main(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controlsIn(main()).filter(({tabIndex}) => tabIndex !== 0)).toEqual(
      []
    );
  });
});

describe('the Tickets page of one project', () => {
  it.each([
    ['from the projects a ticket can be made in', ADMINISTRATOR, NONE],
    ['from its tickets', READER, {tickets: [sign], next: null}],
  ])(
    'asks for the tickets of the project the address names alone, and names that project %s',
    async (_where, signedIn, list) => {
      // Arrange
      session = signedIn;
      const projects = signedIn === READER ? null : SHOP_AND_TOOLS;

      // Act
      await open(list, projects, '/tickets?project=p_2', OF_TOOLS);

      // Assert
      expect(textsOf(main(), 'h1')).toEqual(['Tickets']);
      expect(textsOf(main(), 'header p')[0]).toBe(
        'These are the tickets of the project Tools alone. Show every project'
      );
    }
  );

  it('says that it shows the tickets of one project alone, and that none has been made in it, where the page knows no name of the project', async () => {
    // Arrange
    session = READER;

    // Act
    await open(NONE, null, '/tickets?project=p_2', OF_TOOLS);

    // Assert
    expect(paragraphs()).toEqual([
      'These are the tickets of one project alone. Show every project',
      'No ticket has been made in this project yet',
    ]);
  });

  it('shows the tickets of every project on "Show every project", keeping what was searched', async () => {
    // Arrange
    await open(
      {tickets: [sign], next: null},
      SHOP_AND_TOOLS,
      '/tickets?project=p_2&q=the',
      '/api/tickets?project=p_2&q=the'
    );
    const [link] = linksIn(main(), 'header a');

    // Act
    await page.go(link?.[1] ?? '');

    // Assert
    await page.answer('/api/tickets?q=the', THREE_TICKETS);
    expect(link?.[0]).toBe('Show every project');
    expect(keysIn(main())).toEqual(['T-12', 'T-7', 'T-3']);
    expect(searchField(main()).value).toBe('the');
  });

  it('shows every ticket where the address names a project with no characters', async () => {
    // Arrange
    const path = '/tickets?project=';

    // Act
    await open(THREE_TICKETS, SHOP_AND_TOOLS, path);

    // Assert
    expect(keysIn(main())).toEqual(['T-12', 'T-7', 'T-3']);
    expect(textOf(main())).not.toContain('one project alone');
  });

  it.each([
    ['of every project', '/tickets', LIST, '/board'],
    [
      'of that project alone',
      '/tickets?project=p_2',
      OF_TOOLS,
      '/board?project=p_2',
    ],
  ])(
    'leads "See as a board" to the board %s from %s',
    async (_which, path, address, board) => {
      // Arrange
      const list = {tickets: [sign], next: null};

      // Act
      await open(list, SHOP_AND_TOOLS, path, address);

      // Assert
      expect(linksIn(main())).toContainEqual(['See as a board', board]);
    }
  );
});

describe('the Tickets page with no ticket', () => {
  it('says that none has been made yet, and nothing of one project alone or of a search', async () => {
    // Arrange
    session = READER;

    // Act
    await open(NONE, null);

    // Assert
    expect(paragraphs()).toEqual(['No ticket has been made yet']);
    expect(main().querySelectorAll('table')).toHaveLength(0);
  });

  it('tells a person no project names that an administrator can add them to one, and offers no ticket to make', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open(NONE, NO_PROJECTS);

    // Assert
    expect(textOf(main())).toContain(
      'You are in no project yet. An administrator can add you to one.'
    );
    expect(textOf(main())).not.toContain(MAKE_A_PROJECT_FIRST);
    expect(buttonsIn(main())).toEqual(['Help', ...FILTERS]);
  });

  it('tells an administrator of a server that holds no project to make a project first, with a link to where, and offers no ticket to make', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open(NONE, NO_PROJECTS);

    // Assert
    expect(paragraphs()).toContain(MAKE_A_PROJECT_FIRST);
    expect(linksIn(main())).toContainEqual(['Projects page', '/projects']);
    expect(textOf(main())).not.toContain('You are in no project yet.');
    expect(buttonsIn(main())).toEqual(['Help', ...FILTERS]);
  });

  it('does not tell an administrator of a server that holds a project to make one first', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open(NONE, SHOP_AND_TOOLS);

    // Assert
    expect(paragraphs()).not.toContain(MAKE_A_PROJECT_FIRST);
    expect(buttonsIn(main())).toContain('New ticket');
  });
});

describe('the further pages of tickets', () => {
  it.each([
    ['of every project', '/tickets', LIST, NEXT_PAGE],
    [
      'of one project',
      '/tickets?project=p_1',
      '/api/tickets?project=p_1',
      '/api/tickets?project=p_1&after=p2',
    ],
  ])(
    'are added below on "Show more tickets", the next %s asked for by the place the server gave',
    async (_which, path, address, next) => {
      // Arrange
      await open(
        {tickets: [till, stock], next: 'p2'},
        SHOP_AND_TOOLS,
        path,
        address
      );

      // Act
      await press(main(), 'Show more tickets');

      // Assert
      const saidMeanwhile = buttonSaying(main(), 'Loading…');
      const marked = saidMeanwhile.getAttribute('aria-disabled');
      await page.answer(next, {tickets: [sign], next: null});
      expect(marked).toBe('true');
      expect(keysIn(main())).toEqual(['T-12', 'T-7', 'T-3']);
      expect(buttonsIn(main())).toContain('All tickets are shown');
      expect(buttonsIn(main())).not.toContain('Show more tickets');
    }
  );

  it('are not offered where the list is one page', async () => {
    // Arrange
    const list = THREE_TICKETS;

    // Act
    await open(list);

    // Assert
    expect(buttonsIn(main())).not.toContain('Show more tickets');
  });

  it('are offered again where one could not be loaded, saying why beside the button and keeping the tickets shown', async () => {
    // Arrange
    await open({tickets: [till, stock], next: 'p2'});
    await press(main(), 'Show more tickets');

    // Act
    await page.answer(NEXT_PAGE, null, SERVER_FAILED);

    // Assert
    const more = buttonSaying(main(), 'Show more tickets');
    expect(alertsIn(main())).toEqual([OTHER_PROBLEM]);
    expect(alertsIn(more.parentElement ?? main())).toEqual([OTHER_PROBLEM]);
    expect(keysIn(main())).toEqual(['T-12', 'T-7']);
    expect(more.type).toBe('button');
  });

  it.each([
    [
      'the address has gone to the tickets of one project',
      async (): Promise<void> => page.go('/tickets?project=p_2'),
      OF_TOOLS,
    ],
    [
      'another search was sent',
      async (): Promise<void> => seek(main(), 'sign'),
      '/api/tickets?q=sign',
    ],
  ])('add nothing where they come after %s', async (_what, leave, address) => {
    // Arrange
    await open({tickets: [till], next: 'p2'});
    await press(main(), 'Show more tickets');
    const more = page.server.expectOne(NEXT_PAGE);
    await leave();
    await page.answer(address, {tickets: [sign], next: null});

    // Act
    await done(() => {
      more.flush({tickets: [stock], next: null});
    });

    // Assert
    expect(keysIn(main())).toEqual(['T-3']);
    expect(alertsIn(main())).toEqual([]);
  });

  it('of the tickets searched for are asked for by the place the server gave, the state chosen and what was searched', async () => {
    // Arrange
    await open(
      {tickets: [stock], next: 'p2'},
      SHOP_AND_TOOLS,
      '/tickets?state=open&q=t',
      '/api/tickets?state=open&q=t'
    );

    // Act
    await press(main(), 'Show more tickets');

    // Assert
    await page.answer('/api/tickets?after=p2&state=open&q=t', {
      tickets: [listed('T-2', 'Sort the tools', 'open')],
      next: null,
    });
    expect(keysIn(main())).toEqual(['T-7', 'T-2']);
  });
});

describe('the Tickets page where the server fails', () => {
  it('says why the list could not be loaded, and on "Try again" asks for it again, shows it and moves the focus to the page’s heading', async () => {
    // Arrange
    await visit();
    await page.answer(PROJECTS, SHOP_AND_TOOLS);
    await page.answer(LIST, null, SERVER_FAILED);
    const saidBefore = alertsIn(main());

    // Act
    await press(main(), 'Try again');

    // Assert
    await page.answer(LIST, {tickets: [till], next: null});
    expect(saidBefore).toEqual([OTHER_PROBLEM]);
    expect(alertsIn(main())).toEqual([]);
    expect(keysIn(main())).toEqual(['T-12']);
    expect(buttonsIn(main())).not.toContain('Try again');
    expect(document.activeElement).toBe(heading());
  });

  it('leaves the focus on the button "Help", put there while the list was asked for again', async () => {
    // Arrange
    await visit();
    await page.answer(PROJECTS, SHOP_AND_TOOLS);
    await page.answer(LIST, null, SERVER_FAILED);
    await press(main(), 'Try again');
    buttonSaying(main(), 'Help').focus();

    // Act
    await page.answer(LIST, {tickets: [till], next: null});

    // Assert
    expect(keysIn(main())).toEqual(['T-12']);
    expect(document.activeElement).toBe(buttonSaying(main(), 'Help'));
  });

  it('says, where the projects a ticket can be made in could not be loaded, that it is those, and still lists the tickets', async () => {
    // Arrange
    await visit();
    await page.answer(LIST, {tickets: [till], next: null});

    // Act
    await page.answer(PROJECTS, null, SERVER_FAILED);

    // Assert
    expect(alertsIn(main())).toEqual([PROJECTS_NOT_LOADED]);
    expect(keysIn(main())).toEqual(['T-12']);
    expect(buttonsIn(main())).toEqual([
      'Help',
      'Load the projects again',
      ...FILTERS,
    ]);
    expect(buttonSaying(main(), 'Load the projects again').type).toBe('button');
  });

  it.each([
    ['holds projects, which then offers "New ticket"', SHOP_AND_TOOLS, true],
    ['holds no project', NO_PROJECTS, false],
  ])(
    'asks for the projects alone on "Load the projects again", also after that had failed once more, and moves the focus to the page’s heading where the server %s',
    async (_what, projects, offered) => {
      // Arrange
      await visit();
      await page.answer(LIST, {tickets: [till], next: null});
      await page.answer(PROJECTS, null, SERVER_FAILED);
      await press(main(), 'Load the projects again');
      await page.answer(PROJECTS, null, SERVER_FAILED);
      const saidBefore = alertsIn(main());

      // Act
      await press(main(), 'Load the projects again');

      // Assert
      await page.answer(PROJECTS, projects);
      page.server.expectNone(LIST);
      expect(saidBefore).toEqual([PROJECTS_NOT_LOADED]);
      expect(alertsIn(main())).toEqual([]);
      expect(buttonsIn(main()).includes('New ticket')).toBe(offered);
      expect(buttonsIn(main())).not.toContain('Load the projects again');
      expect(document.activeElement).toBe(heading());
    }
  );

  it('leaves the focus on the link of a ticket, put there while the projects were asked for again', async () => {
    // Arrange
    await visit();
    await page.answer(LIST, {tickets: [till], next: null});
    await page.answer(PROJECTS, null, SERVER_FAILED);
    await press(main(), 'Load the projects again');
    const link = main().querySelector<HTMLElement>('tbody a');
    link?.focus();

    // Act
    await page.answer(PROJECTS, SHOP_AND_TOOLS);

    // Assert
    expect(link).not.toBeNull();
    expect(buttonsIn(main())).toContain('New ticket');
    expect(document.activeElement).toBe(link);
  });

  it.each([
    [
      'Try again',
      LIST,
      {tickets: [till], next: null},
      PROJECTS,
      PROJECTS_NOT_LOADED,
      'Load the projects again',
    ],
    [
      'Load the projects again',
      PROJECTS,
      SHOP_AND_TOOLS,
      LIST,
      OTHER_PROBLEM,
      'Try again',
    ],
  ])(
    'names two buttons apart where both failed, and asks on "%s" for that part alone, leaving what it says of the other',
    async (pressed, address, given, other, left, stays) => {
      // Arrange
      await visit();
      await page.answer(LIST, null, SERVER_FAILED);
      await page.answer(PROJECTS, null, SERVER_FAILED);
      const saidBefore = alertsIn(main());
      const offeredBefore = buttonsIn(main());

      // Act
      await press(main(), pressed);

      // Assert
      await page.answer(address, given);
      page.server.expectNone(other);
      expect(saidBefore).toEqual([PROJECTS_NOT_LOADED, OTHER_PROBLEM]);
      expect(offeredBefore).toEqual([
        'Help',
        'Load the projects again',
        ...FILTERS,
        'Try again',
      ]);
      expect(alertsIn(main())).toEqual([left]);
      expect(buttonsIn(main())).toContain(stays);
      expect(buttonsIn(main())).not.toContain(pressed);
    }
  );

  it('says why the tickets searched for could not be loaded, still showing the search, and asks for the same search again on "Try again"', async () => {
    // Arrange
    await open(THREE_TICKETS);
    await seek(main(), 'till');
    await page.answer('/api/tickets?q=till', null, SERVER_FAILED);
    const saidBefore = alertsIn(main());
    const sought = searchField(main()).value;

    // Act
    await press(main(), 'Try again');

    // Assert
    await page.answer('/api/tickets?q=till', {tickets: [till], next: null});
    expect(saidBefore).toEqual([OTHER_PROBLEM]);
    expect(sought).toBe('till');
    expect(alertsIn(main())).toEqual([]);
    expect(keysIn(main())).toEqual(['T-12']);
  });
});

describe('the search of the Tickets page', () => {
  it('is named "Tickets" and stands above the tickets, with a field, and beside it the states to narrow the list to', async () => {
    // Arrange
    const list = THREE_TICKETS;

    // Act
    await open(list);

    // Assert
    const search = main().querySelector('form');
    const field = searchField(main());
    expect(search?.getAttribute('role')).toBe('search');
    expect(search?.getAttribute('aria-label')).toBe('Tickets');
    expect([field.type, field.value, field.form]).toEqual([
      'search',
      '',
      search,
    ]);
    expect(textsOf(main(), '[role=group][aria-label=State] button')).toEqual(
      FILTERS
    );
    expect(statesChosen()).toEqual(['Any state']);
    expect(
      [...main().querySelectorAll('form, [role=group], table')].map(
        found => found.tagName
      )
    ).toEqual(['FORM', 'DIV', 'TABLE']);
  });

  it('lets the browser offer no earlier searches', async () => {
    // Arrange
    const list = THREE_TICKETS;

    // Act
    await open(list);

    // Assert
    expect(searchField(main()).form?.getAttribute('autocomplete')).toBe('off');
  });

  it('is all that takes what the reader types, whose page asks for no project and offers no ticket to make, and asks as for anybody', async () => {
    // Arrange
    session = READER;
    await open(THREE_TICKETS, null);
    const offered = buttonsIn(main());
    await press(main(), 'Open');
    await page.answer('/api/tickets?state=open', {
      tickets: [stock],
      next: null,
    });

    // Act
    await seek(main(), 'stock');

    // Assert
    await page.answer('/api/tickets?state=open&q=stock', {
      tickets: [stock],
      next: null,
    });
    expect(offered).toEqual(['Help', ...FILTERS]);
    expect(main().querySelectorAll('input, select, textarea')).toHaveLength(1);
    expect(keysIn(main())).toEqual(['T-7']);
  });

  it('asks for the tickets that hold what was typed, without the spaces around it, at once when it is sent, and keeps it as typed', async () => {
    // Arrange
    await open(THREE_TICKETS);

    // Act
    await seek(main(), '  till ');

    // Assert
    await page.answer('/api/tickets?q=till', {tickets: [till], next: null});
    expect(keysIn(main())).toEqual(['T-12']);
    expect(searchField(main()).value).toBe('  till ');
    expect(window.location.search).toBe('?q=till');
  });

  it('asks for nothing while somebody types, and for what they typed once they pause', async () => {
    // Arrange
    await open(THREE_TICKETS);
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
    await done(() => {
      typeIn(searchField(main()), 'ti');
    });
    await done(() => {
      vi.advanceTimersByTime(299);
    });
    await done(() => {
      typeIn(searchField(main()), 'till');
    });
    await done(() => {
      vi.advanceTimersByTime(299);
    });
    const askedMeanwhile = page.server.requests();
    const shownMeanwhile = keysIn(main());

    // Act
    await done(() => {
      vi.advanceTimersByTime(1);
    });

    // Assert
    expect(askedMeanwhile).toEqual([]);
    expect(shownMeanwhile).toEqual(['T-12', 'T-7', 'T-3']);
    await page.answer('/api/tickets?q=till', {tickets: [till], next: null});
    expect(keysIn(main())).toEqual(['T-12']);
  });

  it('keeps the browser from sending the search itself, and asks the server once', async () => {
    // Arrange
    await open(THREE_TICKETS);
    await done(() => {
      typeIn(searchField(main()), 'till');
    });
    const sent = new Event('submit', {bubbles: true, cancelable: true});

    // Act
    await done(() => {
      searchField(main()).form?.dispatchEvent(sent);
    });

    // Assert
    expect(page.server.requests()).toEqual(['GET /api/tickets?q=till']);
    await page.answer('/api/tickets?q=till', {tickets: [till], next: null});
    expect(sent.defaultPrevented).toBe(true);
  });

  it('asks for the tickets in a state as soon as the state is chosen, shows those, and marks the state', async () => {
    // Arrange
    await open(THREE_TICKETS);

    // Act
    await press(main(), 'In progress');

    // Assert
    await page.answer('/api/tickets?state=in+progress', {
      tickets: [till],
      next: null,
    });
    expect(keysIn(main())).toEqual(['T-12']);
    expect(statesChosen()).toEqual(['In progress']);
  });

  it('asks for the state chosen and what was searched together, whichever came first, and of the one project the address names', async () => {
    // Arrange
    await open(
      {tickets: [till, stock], next: null},
      SHOP_AND_TOOLS,
      '/tickets?project=p_1',
      '/api/tickets?project=p_1'
    );
    const found = {tickets: [stock], next: null};

    // Act
    await press(main(), 'Done');
    await page.answer('/api/tickets?project=p_1&state=done', NONE);
    await seek(main(), 'stock');
    await page.answer('/api/tickets?project=p_1&state=done&q=stock', NONE);
    await press(main(), 'Open');
    await page.answer('/api/tickets?project=p_1&state=open&q=stock', found);

    // Assert
    expect(keysIn(main())).toEqual(['T-7']);
    expect(statesChosen()).toEqual(['Open']);
    expect(searchField(main()).value).toBe('stock');
  });

  it.each([
    ['emptied', ''],
    ['left with spaces alone', '   '],
  ])(
    'asks for the state chosen alone once the search is %s and sent',
    async (_how, typed) => {
      // Arrange
      await open(
        {tickets: [stock], next: null},
        SHOP_AND_TOOLS,
        '/tickets?state=open&q=stock',
        '/api/tickets?state=open&q=stock'
      );

      // Act
      await seek(main(), typed);

      // Assert
      await page.answer('/api/tickets?state=open', {
        tickets: [stock],
        next: null,
      });
      expect(keysIn(main())).toEqual(['T-7']);
    }
  );

  it.each([
    ['what was searched alone', '&q=the', '/api/tickets?q=the'],
    ['every ticket, where nothing is searched', '', LIST],
  ])(
    'asks for %s once "Any state" is chosen in place of a state',
    async (_what, sought, address) => {
      // Arrange
      await open(
        {tickets: [sign], next: null},
        SHOP_AND_TOOLS,
        `/tickets?state=done${sought}`,
        `/api/tickets?state=done${sought}`
      );

      // Act
      await press(main(), 'Any state');

      // Assert
      await page.answer(address, THREE_TICKETS);
      expect(keysIn(main())).toEqual(['T-12', 'T-7', 'T-3']);
      expect(statesChosen()).toEqual(['Any state']);
    }
  );

  it.each([
    ['a search', '/tickets?q=nothing', '/api/tickets?q=nothing'],
    ['a state', '/tickets?state=done', '/api/tickets?state=done'],
  ])(
    'says that no ticket is as the search asks, and what to do about it, where %s finds none, and shows every ticket and the focus in the search on "Clear the filters"',
    async (_what, path, address) => {
      // Arrange
      await open(NONE, SHOP_AND_TOOLS, path, address);
      const said = paragraphs();

      // Act
      await done(() => {
        const [clear] = [...main().querySelectorAll('button')].filter(
          found => textOf(found) === 'Clear the filters'
        );
        clear?.focus();
        clear?.click();
      });

      // Assert
      await page.answer(LIST, THREE_TICKETS);
      expect(said).toEqual([
        'No ticket is as the search asks',
        'Search for less, or choose Any state.',
      ]);
      expect(keysIn(main())).toEqual(['T-12', 'T-7', 'T-3']);
      expect(searchField(main()).value).toBe('');
      expect(document.activeElement).toBe(searchField(main()));
    }
  );

  it('keeps the focus in the field where the button in it empties it, which goes then', async () => {
    // Arrange
    await open(
      {tickets: [till], next: null},
      SHOP_AND_TOOLS,
      '/tickets?q=till',
      '/api/tickets?q=till'
    );
    const clear = main().querySelector<HTMLElement>(
      'form button[aria-label="Clear the search"]'
    );

    // Act
    await done(() => {
      clear?.focus();
      clear?.click();
    });

    // Assert
    expect(clear?.isConnected).toBe(false);
    expect(document.activeElement).toBe(searchField(main()));
  });

  it('says that no ticket has been made yet, and nothing of a search, once a search that found none is emptied and the server holds none', async () => {
    // Arrange
    session = READER;
    await open(NONE, null, '/tickets?q=till', '/api/tickets?q=till');

    // Act
    await seek(main(), '');

    // Assert
    await page.answer(LIST, NONE);
    expect(paragraphs()).toEqual(['No ticket has been made yet']);
  });

  it('is emptied, and not sent again, where a link leads to every ticket', async () => {
    // Arrange
    await open(THREE_TICKETS);
    await seek(main(), 'till');
    await page.answer('/api/tickets?q=till', {tickets: [till], next: null});
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});

    // Act
    await page.go('/tickets');

    // Assert
    await page.answer(LIST, THREE_TICKETS);
    await done(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(page.server.requests()).toEqual([]);
    expect(searchField(main()).value).toBe('');
    expect(window.location.search).toBe('');
    expect(keysIn(main())).toEqual(['T-12', 'T-7', 'T-3']);
  });
});
