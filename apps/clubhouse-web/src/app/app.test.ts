import axe from 'axe-core';
import {act} from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done, openPage, type OpenPage, settled} from '../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  nameOf,
  textOf,
  textsOf,
  typeInto,
} from '../testing/page_parts.js';
import type {AnswerStatus, Asking} from '../testing/server.js';
import {isDrawn, windowIs} from '../testing/window_width.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';

const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const NOT_ALLOWED = {status: 403, statusText: 'Forbidden'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const TOO_MANY_REQUESTS = {status: 429, statusText: 'Too Many Requests'};
const NO_CONTENT = {status: 204, statusText: 'No Content'};

/** What a server that takes keys answers `GET /api/session` with where nobody is signed in. */
const BY_KEYS = {way: 'keys', caller: null};
/** What it answers once an administrator signed in with a company account. */
const ADMINISTRATOR = {
  way: 'company',
  caller: {role: 'administrator', name: 'Grace Hopper', account: false},
};
/** What it answers once a member signed in with a company account. */
const MEMBER = {
  way: 'company',
  caller: {role: 'member', name: 'Ada Lovelace', account: false},
};
/** What it answers once the reader's key signed in: a role and no name. */
const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};
/** What it answers once a member signed in with an account of the server's own. */
const WITH_AN_ACCOUNT = {
  way: 'keys',
  caller: {role: 'member', name: 'Ada Example', account: true},
};
/** What it answers once an administrator signed in with an account of the server's own. */
const ADMINISTRATOR_WITH_AN_ACCOUNT = {
  way: 'keys',
  caller: {role: 'administrator', name: 'Grace Example', account: true},
};
/** What it answers once the administrator's key signed in. */
const ADMINISTRATOR_BY_KEY = {
  way: 'keys',
  caller: {role: 'administrator', name: null, account: false},
};
/** An answer in another shape than agreed. */
const NOT_UNDERSTOOD = {way: 'other', caller: null};

const CHECKOUTS = {
  role: 'administrator',
  repositories: [
    {
      name: 'shop',
      checkouts: [
        {id: 'c1', level: 'results', lastRecordAt: RECEIVED, revoked: false},
      ],
    },
  ],
  projects: null,
  next: null,
};

const PROJECT = {
  id: 'p_1',
  name: 'Shop',
  repositories: ['shop'],
  people: ['ada@example.com'],
  latestRuns: [],
  attention: [],
};
const PROJECTS = {projects: [PROJECT]};

const NO_TICKETS = {tickets: [], next: null};

const TICKET = {
  key: 'T-12',
  title: 'Fix the till',
  description: '',
  state: 'open',
  assignee: null,
  assigneeInProject: false,
  project: {id: 'p_1', name: 'Shop'},
  madeBy: 'grace@example.com',
  madeAt: RECEIVED,
  changedAt: RECEIVED,
  version: 1,
  runs: [],
};

const RUN_ROW = {
  id: 'r_1',
  loop: 'ship',
  state: 'completed',
  mark: 'signed',
  receivedAt: RECEIVED,
  checkedAt: RECEIVED,
};

/** The runs of every checkout, as `GET /api/runs` gives them. */
const RUNS_EVERYWHERE = {
  runs: [{...RUN_ROW, checkout: 'c1', repository: 'shop'}],
  next: null,
};

const RUNS_OF_A_CHECKOUT = {
  role: 'administrator',
  checkout: {id: 'c1', repository: 'shop', revoked: false},
  runs: [RUN_ROW],
  refusals: [],
  next: null,
};

const RUN = {
  ...RUN_ROW,
  level: 'results',
  mark: 'verified',
  phases: [{name: 'build', checks: [{name: 'command:test', passed: true}]}],
};

const ACCOUNTS = {
  accounts: [
    {
      id: 'a_1',
      name: 'Ada Example',
      email: 'ada@example.com',
      on: true,
      passwordSet: true,
      lastSignedInAt: RECEIVED,
      own: false,
    },
  ],
};

/** Each page that asks the server for one thing as it opens: its address, what it asks, the answer, its area and its heading. */
const PAGES = [
  [
    '/repositories',
    '/api/checkouts',
    CHECKOUTS,
    'Repositories',
    'Repositories',
  ],
  [
    '/checkouts/c1',
    '/api/checkouts/c1/runs',
    RUNS_OF_A_CHECKOUT,
    'Repositories',
    'Checkout c1',
  ],
  [
    '/checkouts/c1/runs/r_1',
    '/api/checkouts/c1/runs/r_1',
    RUN,
    'Runs',
    'Run r_1',
  ],
  ['/projects', '/api/projects', PROJECTS, 'Projects', 'Projects'],
  ['/projects/p_1', '/api/projects/p_1', PROJECT, 'Projects', 'Project Shop'],
  ['/runs', '/api/runs', RUNS_EVERYWHERE, 'Runs', 'Runs'],
  ['/people', '/api/accounts', ACCOUNTS, 'People', 'People'],
] as const;

/** The links of the sidebar, as an administrator or a member with a company account is offered them. */
const EVERY_AREA = [
  ['Needs you', '/needs-you'],
  ['Board', '/board'],
  ['Projects', '/projects'],
  ['Tickets', '/tickets'],
  ['Repositories', '/repositories'],
  ['Runs', '/runs'],
];
/** Those the reader's key is offered, and anybody whose role the server has not named. */
const ALL_BUT_PROJECTS = EVERY_AREA.filter(([name]) => name !== 'Projects');

const WHO_IS_SIGNED_IN = {method: 'GET', url: '/api/session'};

let page: OpenPage;

/** Shows the whole page at an address, and answers the one request it makes. */
async function opened(
  path: string,
  request: string,
  answer: object | null,
  {
    session = BY_KEYS,
    status,
  }: {
    readonly session?: object | null;
    readonly status?: AnswerStatus;
  } = {}
): Promise<void> {
  page = await openPage(path, {session});
  await page.answer(request, answer, status);
}

const openedAsAdministrator = (): Promise<void> =>
  opened('/repositories', '/api/checkouts', CHECKOUTS, {
    session: ADMINISTRATOR,
  });

const headings = (): string[] => textsOf(page.root, 'h1');
const alerts = (): string[] => textsOf(page.root, '[role=alert]');

/** Each link `selector` finds: what it says and where it leads, in order. */
const linksIn = (selector: string): Array<[string, string | null]> =>
  [...page.root.querySelectorAll(selector)].map(link => [
    textOf(link),
    link.getAttribute('href'),
  ]);

/** Each link of the sidebar: what it says and where it leads, in order. */
const navigationLinks = (): Array<[string, string | null]> =>
  linksIn('aside nav a');

/** What each link of the sidebar marked as the current page says. */
const currentAreas = (): string[] =>
  textsOf(page.root, 'aside nav a[aria-current="page"]');

/** The bar along the bottom of a narrow window. */
function bottomBar(): HTMLElement {
  const found = page.root.querySelector<HTMLElement>('nav:not(aside nav)');
  if (found === null) throw new Error('The page has no bar at its bottom.');
  return found;
}

/** What each button of the frame around the page is named, in order. */
const frameButtons = (): string[] =>
  [...page.root.querySelectorAll('button')]
    .filter(button => button.closest('main') === null)
    .map(nameOf);

/** The button of the sidebar that opens the account menu. */
function accountButton(): HTMLButtonElement {
  const found = [
    ...page.root.querySelectorAll<HTMLButtonElement>('aside button'),
  ].find(candidate => nameOf(candidate).startsWith('Account'));
  if (found === undefined) throw new Error('No button is named "Account".');
  return found;
}

/** Whether the frame offers the account menu. */
const offersTheAccount = (): boolean =>
  frameButtons().some(name => name.startsWith('Account'));

/** Presses a control as a reader does, who has the focus on it then. */
const press = (control: HTMLElement): Promise<void> =>
  done(() => {
    control.focus();
    control.click();
  });

const accountMenuOpened = (): Promise<void> => press(accountButton());
const moreButton = (): HTMLButtonElement => buttonSaying(bottomBar(), 'More');

/** What the open menu says, its items among it; undefined where none is open. */
const menuSays = (): string | undefined => {
  const menu = document.querySelector('[role=menu]');
  return menu === null ? undefined : textOf(menu);
};

const menuItems = (): string[] => textsOf(document, '[role=menuitem]');

function saying(
  within: ParentNode,
  selector: string,
  name: string
): HTMLElement {
  const found = [...within.querySelectorAll<HTMLElement>(selector)].find(
    candidate => textOf(candidate) === name
  );
  if (found === undefined) throw new Error(`No ${selector} says "${name}".`);
  return found;
}

/** The item of the open menu that says `name`. */
const menuItem = (name: string): HTMLElement =>
  saying(document, '[role=menuitem]', name);

const violations = async (within: Element): Promise<string[]> => {
  const report = await axe.run(within, {
    // Nothing here has a colour: jsdom loads no style sheet.
    rules: {'color-contrast': {enabled: false}},
  });
  return report.violations.map(({id}) => id);
};

afterEach(() => {
  page.server.verify();
});

describe('App', () => {
  it('names the product in a link to the start page, and in no heading', async () => {
    // Act
    await opened('/repositories', '/api/checkouts', CHECKOUTS);

    // Assert
    const product = page.root.querySelector('header a[aria-label="Clubhouse"]');
    expect(product?.getAttribute('href')).toBe('/');
    expect(linksIn('aside > a')).toEqual([['Clubhouse', '/']]);
    expect(
      textsOf(page.root, 'h1, h2, h3, h4, h5, h6, [role=heading]')
    ).not.toContain('Clubhouse');
  });

  it('shows the product’s name beside its mark where nobody is signed in, and no way to other pages', async () => {
    // Act
    await opened('/runs', '/api/runs', null, {status: NOT_SIGNED_IN});

    // Assert
    expect(textsOf(page.root, 'header a')).toEqual(['Clubhouse']);
    expect(page.root.querySelector('nav')).toBeNull();
    expect(frameButtons()).toEqual(['Use the dark scheme']);
  });

  it.each(PAGES)(
    'has exactly one main heading, the page’s own: %s',
    async (path, request, answer, _area, title) => {
      // Act
      await opened(path, request, answer);

      // Assert
      expect(headings()).toEqual([title]);
    }
  );

  it('has exactly one main heading on the page a setup link opens', async () => {
    // Act
    await opened('/set-password#a-made-up-link', '/api/setup-links/opening', {
      name: 'Ada Example',
      email: 'ada@example.com',
    });

    // Assert
    expect(headings()).toEqual(['Set your password']);
  });

  it('has exactly one main heading on the sign-in page', async () => {
    // Act
    await opened('/', '/api/checkouts', null, {status: NOT_SIGNED_IN});

    // Assert
    expect(headings()).toEqual(['Sign in']);
  });

  it('moves the focus to the heading of the page it shows next, and not to that of the first', async () => {
    // Arrange
    await opened('/repositories', '/api/checkouts', CHECKOUTS);
    const atFirst = document.activeElement;

    // Act
    await page.go('/checkouts/c1');

    // Assert
    await page.answer('/api/checkouts/c1/runs', RUNS_OF_A_CHECKOUT);
    expect(atFirst).toBe(document.body);
    expect(document.activeElement).toBe(page.root.querySelector('h1'));
    expect(headings()).toEqual(['Checkout c1']);
  });
});

describe('the line that says where the reader is', () => {
  const line = '[aria-label="You are here"] li';

  it('names the page alone where it is an area’s own', async () => {
    // Act
    await openedAsAdministrator();

    // Assert
    expect(textsOf(page.root, line)).toEqual(['Repositories']);
    expect(textsOf(page.root, `${line}[aria-current=page]`)).toEqual([
      'Repositories',
    ]);
  });

  it('leads from a page back to the area it belongs to', async () => {
    // Act
    await opened('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', RUN, {
      session: ADMINISTRATOR,
    });

    // Assert
    expect(linksIn(`${line} a`)).toEqual([['Runs', '/runs']]);
    expect(textsOf(page.root, `${line}[aria-current=page]`)).toEqual([
      'Run r_1',
    ]);
    expect(document.title).toBe('Run r_1 – Clubhouse');
  });
});

describe('the sidebar', () => {
  it.each([
    ['a member', MEMBER, EVERY_AREA],
    ['an administrator', ADMINISTRATOR, EVERY_AREA],
    [
      'a member who signed in with an account of the server’s own',
      WITH_AN_ACCOUNT,
      EVERY_AREA,
    ],
    [
      'an administrator who signed in with an account of the server’s own',
      ADMINISTRATOR_WITH_AN_ACCOUNT,
      [...EVERY_AREA, ['People', '/people']],
    ],
    [
      'an administrator who signed in with the administrator’s key',
      ADMINISTRATOR_BY_KEY,
      [...EVERY_AREA, ['People', '/people']],
    ],
    ['the reader key', READER, ALL_BUT_PROJECTS],
  ])(
    'links the areas %s may see, in their order, and holds no "Sign out"',
    async (_who, session, links) => {
      // Act
      await opened('/repositories', '/api/checkouts', CHECKOUTS, {session});

      // Assert
      expect(navigationLinks()).toEqual(links);
      expect(offersTheAccount()).toBe(true);
      expect(frameButtons()).not.toContain('Sign out');
      expect(page.root.textContent).not.toContain('Sign out');
    }
  );

  it.each(PAGES)(
    'marks the link of the area the page belongs to as the current page, and no other: %s',
    async (path, request, answer, area) => {
      // Act
      await opened(path, request, answer, {
        session: ADMINISTRATOR_WITH_AN_ACCOUNT,
      });

      // Assert
      expect(currentAreas()).toEqual([area]);
    }
  );

  it.each([
    ['/tickets', '/api/tickets', NO_TICKETS],
    ['/tickets/T-12', '/api/tickets/T-12', TICKET],
  ])(
    'marks the link Tickets as the current page, and no other, where the reader key opens %s',
    async (path, request, answer) => {
      // Arrange
      page = await openPage(path, {session: READER});

      // Act
      await page.answer(request, answer);

      // Assert
      expect(currentAreas()).toEqual(['Tickets']);
      // What a ticket's page asks for beside the ticket is for its own tests.
      page.server.match(`${request}/activity`);
      page.server.match('/api/projects/p_1');
    }
  );

  it.each([
    [
      'an administrator',
      'Projects',
      ADMINISTRATOR,
      '/projects',
      '/api/projects',
      PROJECTS,
    ],
    [
      'the reader key',
      'Tickets',
      READER,
      '/tickets',
      '/api/tickets',
      NO_TICKETS,
    ],
  ])(
    'shows the page when %s uses the link %s',
    async (_who, name, session, path, request, answer) => {
      // Arrange
      await opened('/repositories', '/api/checkouts', CHECKOUTS, {session});

      // Act
      await press(saying(page.root, 'aside nav a', name));

      // Assert
      await page.answer(request, answer);
      expect(headings()).toEqual([name]);
      expect(window.location.pathname).toBe(path);
    }
  );
});

describe('the bar along the bottom of a narrow window', () => {
  const AT_HAND = [
    ['Needs you', '/needs-you'],
    ['Board', '/board'],
    ['Tickets', '/tickets'],
    ['Runs', '/runs'],
  ];
  const linksAtHand = (): Array<[string, string | null]> =>
    linksIn('nav:not(aside nav) a');

  it.each([
    ['an administrator', ADMINISTRATOR, ['Projects', 'Repositories']],
    [
      'an administrator who signed in with an account of the server’s own',
      ADMINISTRATOR_WITH_AN_ACCOUNT,
      ['Projects', 'Repositories', 'People'],
    ],
    ['the reader key', READER, ['Repositories']],
  ])(
    'links four areas at once, and the others %s may see behind More',
    async (_who, session, others) => {
      // Arrange
      await opened('/repositories', '/api/checkouts', CHECKOUTS, {session});
      const atHand = linksAtHand();

      // Act
      await press(moreButton());

      // Assert
      expect(atHand).toEqual(AT_HAND);
      expect(menuItems()).toEqual(others);
    }
  );

  it('says of the More button that it opens a menu, and whether the menu is open', async () => {
    // Arrange
    await openedAsAdministrator();
    const closed = moreButton().getAttribute('aria-expanded');

    // Act
    await press(moreButton());

    // Assert
    expect(moreButton().getAttribute('aria-haspopup')).toBe('menu');
    expect(closed).toBe('false');
    expect(moreButton().getAttribute('aria-expanded')).toBe('true');
  });

  it('closes More when Escape is pressed, giving the focus back to its button', async () => {
    // Arrange
    await openedAsAdministrator();
    await press(moreButton());

    // Act
    await done(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})
      );
    });

    // Assert
    await vi.waitFor(() => {
      expect(menuSays()).toBeUndefined();
      expect(document.activeElement).toBe(moreButton());
    });
    expect(moreButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('marks the area behind More as the current page, and no link at hand', async () => {
    // Arrange
    await openedAsAdministrator();

    // Act
    await press(moreButton());

    // Assert
    expect(textsOf(document, '[role=menuitem][aria-current=page]')).toEqual([
      'Repositories',
    ]);
    expect(textsOf(bottomBar(), 'a[aria-current=page]')).toEqual([]);
  });

  it('marks the area at hand as the current page, and none behind More', async () => {
    // Arrange
    await opened('/runs', '/api/runs', RUNS_EVERYWHERE, {
      session: ADMINISTRATOR,
    });

    // Act
    await press(moreButton());

    // Assert
    expect(textsOf(bottomBar(), 'a[aria-current=page]')).toEqual(['Runs']);
    expect(document.querySelector('[role=menu] [aria-current]')).toBeNull();
  });

  it('shows the page chosen behind More, closes the menu, and gives the focus to the page’s heading', async () => {
    // Arrange
    await openedAsAdministrator();
    await press(moreButton());

    // Act
    await press(menuItem('Projects'));

    // Assert
    await page.answer('/api/projects', PROJECTS);
    expect(headings()).toEqual(['Projects']);
    expect(menuSays()).toBeUndefined();
    expect(document.activeElement).toBe(page.root.querySelector('h1'));
  });

  it('closes the open menu when another page is shown by a means other than its links', async () => {
    // Arrange
    await openedAsAdministrator();
    await press(moreButton());

    // Act
    await page.go('/runs');

    // Assert
    await page.answer('/api/runs', RUNS_EVERYWHERE);
    expect(headings()).toEqual(['Runs']);
    expect(menuSays()).toBeUndefined();
    expect(moreButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(page.root.querySelector('h1'));
  });
});

describe('the account menu', () => {
  it.each([
    ['the name the server gives', ADMINISTRATOR, 'Grace Hopper'],
    ['the role where the server gives no name', READER, 'reader'],
  ])(
    'says who is signed in, by %s, and offers Sign out',
    async (_kind, session, who) => {
      // Arrange
      await opened('/repositories', '/api/checkouts', CHECKOUTS, {session});

      // Act
      await accountMenuOpened();

      // Assert
      expect(nameOf(accountButton())).toBe(`Account: ${who}`);
      expect(menuSays()).toBe(`Signed in as ${who}Sign out`);
      expect(menuItems()).toEqual(['Sign out']);
    }
  );

  it('is offered at the top of the page as well, for a narrow window', async () => {
    // Arrange
    await openedAsAdministrator();
    const atTheTop = [
      ...page.root.querySelectorAll<HTMLButtonElement>('header button'),
    ].filter(button => nameOf(button) === 'Account: Grace Hopper');

    // Act
    for (const button of atTheTop) await press(button);

    // Assert
    expect(atTheTop).toHaveLength(1);
    expect(menuItems()).toEqual(['Sign out']);
  });

  it('offers a person signed in with an account Change password, beside their name and Sign out', async () => {
    // Arrange
    await opened('/projects', '/api/projects', PROJECTS, {
      session: WITH_AN_ACCOUNT,
    });

    // Act
    await accountMenuOpened();

    // Assert
    expect(menuSays()).toContain('Signed in as Ada Example');
    expect(menuItems()).toEqual(['Change password', 'Sign out']);
  });

  it.each([
    ['a member', MEMBER],
    ['an administrator', ADMINISTRATOR],
  ])(
    'offers %s no Change password where people sign in with their company account',
    async (_who, session) => {
      // Arrange
      await opened('/projects', '/api/projects', PROJECTS, {session});

      // Act
      await accountMenuOpened();

      // Assert
      expect(menuItems()).toEqual(['Sign out']);
    }
  );

  it('shows the page that changes a password where Change password is chosen, with the focus on its heading', async () => {
    // Arrange
    await opened('/projects', '/api/projects', PROJECTS, {
      session: WITH_AN_ACCOUNT,
    });
    await accountMenuOpened();

    // Act
    await press(menuItem('Change password'));

    // Assert
    expect(headings()).toEqual(['Change your password']);
    expect(window.location.pathname).toBe('/change-password');
    expect(currentAreas()).toEqual([]);
    expect(menuSays()).toBeUndefined();
    expect(document.activeElement).toBe(page.root.querySelector('h1'));
  });

  it('shows the name of who signed in with an email address and a password, on the page that was asked for', async () => {
    // Arrange
    await opened('/projects', '/api/projects', null, {status: NOT_SIGNED_IN});
    await done(() => {
      typeInto(page.root, 'Email address', 'ada@example.com');
      typeInto(page.root, 'Password', 'some made up words');
    });
    page.says(WITH_AN_ACCOUNT);

    // Act
    await press(buttonSaying(page.root, 'Sign in'));

    // Assert
    await page.answer('/api/session', {role: 'member'});
    await page.answer('/api/projects', PROJECTS);
    await accountMenuOpened();
    expect(headings()).toEqual(['Projects']);
    expect(menuSays()).toContain('Signed in as Ada Example');
  });

  it('says of its button that it opens a menu, and whether the menu is open', async () => {
    // Arrange
    await openedAsAdministrator();
    const closed = accountButton().getAttribute('aria-expanded');

    // Act
    await accountMenuOpened();

    // Assert
    expect(accountButton().getAttribute('aria-haspopup')).toBe('menu');
    expect(closed).toBe('false');
    expect(accountButton().getAttribute('aria-expanded')).toBe('true');
  });
});

describe('the frame, where a request fails', () => {
  it('shows the sidebar and the account menu where the session names them and the page’s own first request fails', async () => {
    // Act
    await opened('/repositories', '/api/checkouts', null, {
      session: ADMINISTRATOR,
      status: SERVER_FAILED,
    });

    // Assert
    expect(navigationLinks()).toEqual(EVERY_AREA);
    expect(offersTheAccount()).toBe(true);
    expect(frameButtons()).not.toContain('Sign out');
  });

  it('shows the reader key, who opens the projects page, the server’s reason and the sidebar without Projects, and no sign-in page', async () => {
    // Arrange
    const reason = 'The reader’s key may not see the projects.';

    // Act
    await opened(
      '/projects',
      '/api/projects',
      {reason},
      {session: READER, status: NOT_ALLOWED}
    );

    // Assert
    expect(navigationLinks()).toEqual(ALL_BUT_PROJECTS);
    expect(offersTheAccount()).toBe(true);
    expect(alerts()).toEqual([reason]);
    expect(headings()).toEqual(['Projects']);
  });

  it('shows the sign-in page at the next request once the session is lost, the list of runs', async () => {
    // Arrange
    await openedAsAdministrator();
    page.says(BY_KEYS);
    await page.go('/runs');

    // Act
    await page.answer('/api/runs', null, NOT_SIGNED_IN);

    // Assert
    expect(headings()).toEqual(['Sign in']);
    expect(page.root.querySelector('nav')).toBeNull();
    expect(offersTheAccount()).toBe(false);
  });
});

describe('the frame, used by keyboard and read by a screen reader', () => {
  /** What the keyboard has to reach of the frame, as far as it is drawn. */
  const reached = (): HTMLElement[] =>
    controlsIn(page.root)
      .filter(control => control.closest('main') === null)
      .filter(isDrawn);

  it('has the sidebar, the account menu and the scheme in reach in a wide window, with nothing amiss', async () => {
    // Arrange
    windowIs('wide');

    // Act
    await openedAsAdministrator();

    // Assert
    expect(await violations(document.body)).toEqual([]);
    expect(reached().filter(control => control.tabIndex !== 0)).toEqual([]);
    expect(
      reached()
        .filter(control => control instanceof HTMLAnchorElement)
        .map(textOf)
    ).toEqual(['Clubhouse', ...EVERY_AREA.map(([name]) => name)]);
    expect(
      reached()
        .filter(control => control instanceof HTMLButtonElement)
        .map(nameOf)
    ).toEqual(['Account: Grace Hopper', 'Use the dark scheme']);
  });

  it('has the bar at the bottom, the account menu and the scheme in reach in a narrow window, with nothing amiss', async () => {
    // Arrange
    windowIs('narrow');

    // Act
    await openedAsAdministrator();

    // Assert
    expect(await violations(document.body)).toEqual([]);
    expect(reached().filter(control => control.tabIndex !== 0)).toEqual([]);
    expect(textsOf(bottomBar(), 'a, button')).toEqual([
      'Needs you',
      'Board',
      'Tickets',
      'Runs',
      'More',
    ]);
    expect(
      reached()
        .filter(control => control instanceof HTMLButtonElement)
        .map(nameOf)
    ).toEqual(['Account: Grace Hopper', 'Use the dark scheme', 'More']);
  });

  it.each([
    ['the account menu', 'wide', accountButton],
    ['the More menu', 'narrow', moreButton],
  ] as const)(
    'has nothing amiss with %s open',
    async (_menu, width, button) => {
      // Arrange
      windowIs(width);
      await openedAsAdministrator();

      // Act
      await press(button());

      // Assert
      expect(await violations(document.body)).toEqual([]);
      expect(menuItems()).not.toEqual([]);
    }
  );
});

describe('signing out from the account menu', () => {
  beforeEach(async () => {
    await openedAsAdministrator();
    await accountMenuOpened();
  });

  /** Chooses Sign out, and gives the one request that makes. */
  async function signingOut(): Promise<Asking> {
    await press(menuItem('Sign out'));
    return page.server.expectOne({method: 'DELETE', url: '/api/session'});
  }

  it('ends the session, then loads the start page anew', async () => {
    // Arrange
    const request = await signingOut();
    const before = [...page.loaded];

    // Act
    await done(() => {
      request.flush(null, NO_CONTENT);
    });

    // Assert
    expect(before).toEqual([]);
    expect(page.loaded).toEqual(['/']);
    expect(alerts()).toEqual([]);
  });

  it('says the person is still signed in, and why, where signing out fails, until another page is shown', async () => {
    // Arrange
    const request = await signingOut();

    // Act
    await done(() => {
      request.flush(null, SERVER_FAILED);
    });

    // Assert
    const said = alerts();
    await page.go('/runs');
    await page.answer('/api/runs', RUNS_EVERYWHERE);
    expect(said).toEqual([
      'You are still signed in. The server could not do this. Try again, and tell whoever runs it if it keeps happening.',
    ]);
    expect(page.loaded).toEqual([]);
    expect(offersTheAccount()).toBe(true);
    expect(alerts()).toEqual([]);
  });

  it('takes a session the server had already lost as signed out, with no problem shown', async () => {
    // Arrange
    const request = await signingOut();

    // Act
    await done(() => {
      request.flush(null, NOT_SIGNED_IN);
    });

    // Assert
    expect(alerts()).toEqual([]);
    expect(page.root.textContent).not.toContain('still signed in');
    expect(page.loaded).toEqual(['/']);
  });
});

describe('the first page after signing in', () => {
  it.each([
    [
      'the server failed',
      (asked: Asking): void => {
        asked.flush(null, SERVER_FAILED);
      },
    ],
    [
      'the server did not answer',
      (asked: Asking): void => {
        asked.error();
      },
    ],
  ])(
    'still offers the account menu where it fails: %s',
    async (_kind, fail) => {
      // Arrange
      await opened('/repositories', '/api/checkouts', null, {
        status: NOT_SIGNED_IN,
      });
      await done(() => {
        typeInto(page.root, 'Key', 'a-key-made-for-a-test');
      });
      await press(buttonSaying(page.root, 'Sign in with a key'));
      await page.answer('/api/session', {role: 'reader'});

      // Act
      await done(() => {
        fail(page.server.expectOne('/api/checkouts'));
      });

      // Assert
      expect(headings()).toEqual(['Repositories']);
      expect(offersTheAccount()).toBe(true);
      expect(frameButtons()).not.toContain('Sign out');
    }
  );
});

describe('asking who is signed in', () => {
  /** How long the page waits before each asking again of a round. */
  const WAITS = [250, 500, 1000];

  beforeEach(async () => {
    vi.useFakeTimers();
    await opened('/repositories', '/api/checkouts', CHECKOUTS, {session: null});
  });

  /** Lets time pass, and what the page does then happen. */
  async function passed(ms: number): Promise<void> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
    await settled();
  }

  /** Answers each asking that waits, and says how many did. */
  async function answerEach(
    answer: object | null,
    status?: AnswerStatus
  ): Promise<number> {
    const waiting = page.server.match(WHO_IS_SIGNED_IN);
    await done(() => {
      for (const asked of waiting) asked.flush(answer, status);
    });
    return waiting.length;
  }

  /** Answers the one asking that waits. */
  const answerIt = (
    answer: object | null,
    status?: AnswerStatus
  ): Promise<void> => page.answer(WHO_IS_SIGNED_IN, answer, status);

  /** Fails each asking again of a round; says how many waited a millisecond before each was due and once it was, and how many came after them. */
  async function askedAgain(): Promise<{
    readonly rounds: ReadonlyArray<readonly [number, number]>;
    readonly after: number;
  }> {
    const rounds: Array<readonly [number, number]> = [];
    for (const wait of WAITS) {
      await passed(wait - 1);
      const oneMillisecondShort = await answerEach(null, SERVER_FAILED);
      await passed(1);
      rounds.push([oneMillisecondShort, await answerEach(null, SERVER_FAILED)]);
    }
    await passed(2000);
    return {rounds, after: await answerEach(null, SERVER_FAILED)};
  }

  const THREE_TIMES = {
    rounds: [
      [0, 1],
      [0, 1],
      [0, 1],
    ],
    after: 0,
  };

  const wentToRuns = async (
    answer: object | null = RUNS_EVERYWHERE,
    status?: AnswerStatus
  ): Promise<void> => {
    await page.go('/runs');
    await page.answer('/api/runs', answer, status);
  };
  const lostTheSession = (): Promise<void> => wentToRuns(null, NOT_SIGNED_IN);
  const wentToRepositories = async (): Promise<void> => {
    await page.go('/repositories');
    await page.answer('/api/checkouts', CHECKOUTS);
  };

  it('shows only the links every role sees while the server fails to say, and the account menu', async () => {
    // Act
    await answerIt(null, SERVER_FAILED);

    // Assert
    expect(navigationLinks()).toEqual(ALL_BUT_PROJECTS);
    expect(nameOf(accountButton())).toBe('Account');
  });

  it('asks again where the server failed to say, then shows every link and the administrator’s name', async () => {
    // Arrange
    await answerIt(null, SERVER_FAILED);
    await passed(250);

    // Act
    await answerIt(ADMINISTRATOR);

    // Assert
    expect(navigationLinks()).toEqual(EVERY_AREA);
    expect(nameOf(accountButton())).toBe('Account: Grace Hopper');
    await passed(2000);
    expect(await answerEach(ADMINISTRATOR)).toBe(0);
  });

  it('asks three more times where the server fails to say every time, after 250, 500 and 1000 ms, and then no more', async () => {
    // Arrange
    await answerIt(null, SERVER_FAILED);

    // Act
    const asked = await askedAgain();

    // Assert
    expect(asked).toEqual(THREE_TIMES);
  });

  it.each([
    ['says to wait, with status 429', null, TOO_MANY_REQUESTS],
    ['answers in another shape than agreed', NOT_UNDERSTOOD, undefined],
  ])(
    'does not ask again, nor on the next page shown, where the server %s, and asks once where the session is lost',
    async (_kind, answer, status) => {
      // Arrange
      await answerIt(answer, status);
      await passed(2000);
      const again = await answerEach(BY_KEYS);
      await wentToRuns();
      await passed(2000);
      const onTheNextPage = await answerEach(BY_KEYS);
      await page.go('/repositories');

      // Act
      await page.answer('/api/checkouts', null, NOT_SIGNED_IN);

      // Assert
      expect([again, onTheNextPage]).toEqual([0, 0]);
      expect(await answerEach(BY_KEYS)).toBe(1);
    }
  );

  it('asks again on the next page shown once the server failed to say four times in a row, and links Projects once it names an administrator', async () => {
    // Arrange
    await answerIt(null, SERVER_FAILED);
    await askedAgain();
    const linkedBefore = navigationLinks();
    await wentToRuns();

    // Act
    await answerIt(ADMINISTRATOR);

    // Assert
    expect(linkedBefore).toEqual(ALL_BUT_PROJECTS);
    expect(navigationLinks()).toEqual(EVERY_AREA);
  });

  it('asks three more times where the session is lost after an earlier round failed twice and then was answered', async () => {
    // Arrange
    await answerIt(null, SERVER_FAILED);
    await passed(250);
    await answerIt(null, SERVER_FAILED);
    await passed(500);
    await answerIt(ADMINISTRATOR);
    await lostTheSession();

    // Act
    const askedOnceLost = await answerEach(null, SERVER_FAILED);

    // Assert
    expect(askedOnceLost).toBe(1);
    expect(await askedAgain()).toEqual(THREE_TIMES);
  });

  it('asks three more times where the session is lost after an earlier round used up its own', async () => {
    // Arrange
    await answerIt(null, SERVER_FAILED);
    await askedAgain();
    await lostTheSession();

    // Act
    const askedOnceLost = await answerEach(null, SERVER_FAILED);

    // Assert
    expect(askedOnceLost).toBe(1);
    expect(await askedAgain()).toEqual(THREE_TIMES);
  });

  it('asks three more times where the next page shown starts a new round after an earlier round used up its own, and the new round’s first asking fails', async () => {
    // Arrange
    await answerIt(null, SERVER_FAILED);
    await askedAgain();
    await wentToRuns();

    // Act
    const askedOnThePageShown = await answerEach(null, SERVER_FAILED);

    // Assert
    expect(askedOnThePageShown).toBe(1);
    expect(await askedAgain()).toEqual(THREE_TIMES);
  });

  it.each([
    ['not on a page shown 59,999 ms', 59_999, 0],
    ['once on a page shown a minute', 60_000, 1],
  ])(
    'asks %s after the server said to wait, with status 429',
    async (_kind, wait, times) => {
      // Arrange
      await answerIt(null, TOO_MANY_REQUESTS);
      await passed(wait);

      // Act
      await wentToRuns();

      // Assert
      expect(await answerEach(ADMINISTRATOR)).toBe(times);
    }
  );

  it.each([
    ['not on a page shown 31 s', 31_000, 0],
    ['once on a page shown a minute', 60_000, 1],
  ])(
    'asks %s after the server said again to wait, with status 429, for a session lost and gained',
    async (_kind, wait, times) => {
      // Arrange
      await answerIt(null, TOO_MANY_REQUESTS);
      await passed(29_000);
      await lostTheSession();
      await answerIt(null, TOO_MANY_REQUESTS);
      await wentToRepositories();
      await answerIt(null, TOO_MANY_REQUESTS);
      await passed(wait);

      // Act
      await wentToRuns();

      // Assert
      expect(await answerEach(ADMINISTRATOR)).toBe(times);
    }
  );

  it('starts no new round on a page shown while the server is still being asked, so the round asks no more once its third asking again fails', async () => {
    // Arrange
    await answerIt(null, SERVER_FAILED);
    for (const wait of [250, 500]) {
      await passed(wait);
      await answerIt(null, SERVER_FAILED);
    }
    await passed(1000);
    await wentToRuns();

    // Act
    const askedThirdTime = await answerEach(null, SERVER_FAILED);

    // Assert
    await passed(2000);
    expect(askedThirdTime).toBe(1);
    expect(await answerEach(null, SERVER_FAILED)).toBe(0);
  });

  it('asks nothing on the way to another page while the sign-in page is shown and the server names nobody, and once for the sign-in page shown in its place', async () => {
    // Arrange
    await answerIt(BY_KEYS);
    await lostTheSession();
    await answerEach(BY_KEYS);
    const before = headings();
    await page.go('/repositories');
    const askedOnTheWay = await answerEach(BY_KEYS);

    // Act
    await page.answer('/api/checkouts', null, NOT_SIGNED_IN);

    // Assert
    expect(before).toEqual(['Sign in']);
    expect(askedOnTheWay).toBe(0);
    expect(await answerEach(BY_KEYS)).toBe(1);
  });

  it('asks nothing more once the page is gone', async () => {
    // Arrange
    await answerIt(null, SERVER_FAILED);
    page = await openPage('/set-password', {session: null});
    await answerIt(READER);

    // Act
    await passed(2000);

    // Assert
    expect(page.server.requests()).toEqual([]);
  });
});
