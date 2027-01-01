import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done, openPage, type OpenPage, settled} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  descriptionOf,
  fieldLabelled,
  nameOf,
  textOf,
  textsOf,
  typeInto,
} from '../../testing/page_parts.js';
import type {
  AnswerStatus,
  Asking,
  StandInServer,
} from '../../testing/server.js';

const PROJECT = '/api/projects/p_1';
const REPOSITORIES = `${PROJECT}/repositories`;
const PEOPLE = `${PROJECT}/people`;

const NO_CONTENT = {status: 204, statusText: 'No Content'};
const REFUSED = {status: 400, statusText: 'Bad Request'};
const TAKEN = {status: 409, statusText: 'Conflict'};
const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const NOT_ALLOWED = {status: 403, statusText: 'Forbidden'};
const NOT_FOUND = {status: 404, statusText: 'Not Found'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';
const WHO_SEES_WHAT_BY_KEYS =
  'Administrators, and whoever signs in with a key, see every checkout. Anyone else with an account sees only those of the projects that name them.';

/** What the server answers `GET /api/session` with once an administrator signed in with a company account. */
const ADMINISTRATOR = {
  way: 'company',
  caller: {role: 'administrator', name: 'Grace Hopper', account: false},
};

let opened: OpenPage | null;
let server: StandInServer;
/** What the server says of how to sign in and who is signed in, null where it has not said; a test sets it before the page asks. */
let session: object | null;

beforeEach(() => {
  opened = null;
  session = ADMINISTRATOR;
});

afterEach(() => {
  server.verify();
});

function page(): HTMLElement {
  const shown = document.querySelector('main');
  if (shown === null) throw new Error('No page is shown.');
  return shown;
}

/** Opens the whole page at `path`, or goes there where it is open. */
async function goTo(path: string): Promise<void> {
  if (opened === null) {
    opened = await openPage(path, {session});
    ({server} = opened);
  } else {
    await opened.go(path);
  }
}

/** Opens the page of the project p_1, and answers the page's one request, for that project. */
async function open(
  answer: object | null,
  status?: AnswerStatus
): Promise<void> {
  await goTo('/projects/p_1');
  server.expectOne({method: 'GET', url: PROJECT}).flush(answer, status);
  await settled();
}

const press = (pressed: HTMLElement): Promise<void> =>
  done(() => {
    pressed.click();
  });

const focus = (focused: HTMLElement): Promise<void> =>
  done(() => {
    focused.focus();
  });

/** The request the page makes by itself for the project, once it has made it. */
async function askedForTheProjectAgain(): Promise<Asking> {
  await settled();
  return server.expectOne({method: 'GET', url: PROJECT});
}

const button = (name: string): HTMLButtonElement => buttonSaying(page(), name);

/** What each button on the page is named, in order: what its label says to assistive technology, or else what it shows. */
const buttons = (): string[] =>
  [...page().querySelectorAll('button')].map(nameOf);

/** Every dialog that asks before a removal and is open. A dialog is shown over the page, outside it. */
const dialogs = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=alertdialog]'),
];

/** The dialog that asks before a removal, where one is open. */
const dialog = (): HTMLElement | null => dialogs()[0] ?? null;

const dialogButtons = (): string[] => {
  const asking = dialog();
  return asking === null ? [] : textsOf(asking, 'button');
};

/** The button named `name` in the dialog `asking`, or in the open one. */
function inDialog(
  name: string,
  asking: HTMLElement | null = dialog()
): HTMLButtonElement {
  if (asking === null) throw new Error('No dialog asks before a removal.');
  return buttonSaying(asking, name);
}

/** The button that opens the menu on the row of `item`. */
function rowMenu(item: string): HTMLButtonElement {
  const found = page().querySelector<HTMLButtonElement>(
    `button[aria-label="Actions for ${item}"]`
  );
  if (found === null) throw new Error(`No row menu is offered for "${item}".`);
  return found;
}

/** What each item of the open menu says, in order. A menu is shown over the page, outside it. */
const menuItems = (): string[] => textsOf(document, '[role=menuitem]');

/** Opens the menu on the row of `item`, and gives its item Remove. */
async function removeOffered(item: string): Promise<HTMLElement> {
  await press(rowMenu(item));
  const remove = [
    ...document.querySelectorAll<HTMLElement>('[role=menuitem]'),
  ].find(candidate => textOf(candidate) === 'Remove');
  if (remove === undefined) throw new Error('No menu item says "Remove".');
  return remove;
}

/** Chooses Remove from the menu on the row of `item`, and lets the dialog it asks in open. */
async function removeAsked(item: string): Promise<void> {
  await press(await removeOffered(item));
  // The dialog takes the focus a frame after it is drawn.
  await vi.waitFor(async () => {
    await settled();
    expect(dialog()?.contains(document.activeElement)).toBe(true);
  });
}

/** Lets the dialog go, which it does a frame or two after it was answered. */
const dialogGone = (): Promise<void> =>
  vi.waitFor(async () => {
    await settled();
    expect(dialogs()).toEqual([]);
  });

/** Presses the button named `name` in the open dialog, and lets the dialog go. */
async function answerDialog(name: string): Promise<void> {
  await press(inDialog(name));
  await dialogGone();
}

/** Chooses Remove from the menu on the row of `item`, then Remove in the dialog that asks. */
async function removeConfirmed(item: string): Promise<void> {
  await removeAsked(item);
  await answerDialog('Remove');
}

/** What the button of each section that opens its form says. */
const ADD = {
  Repositories: 'Add a repository',
  People: 'Add a person',
} as const;

/** The button of the section headed `section` that opens its form. */
const addButton = (section: keyof typeof ADD): HTMLButtonElement =>
  button(ADD[section]);

/** Opens the form of the section headed `section`. */
const formOpened = (section: keyof typeof ADD): Promise<void> =>
  press(addButton(section));

/** The request the page makes to `address` once a dialog has closed, once it has made it. */
async function askedToChange(address: string): Promise<Asking> {
  await settled();
  return server.expectOne({method: 'POST', url: address});
}

/** Presses Cancel in the open dialog, and lets it close. */
const pressCancel = (): Promise<void> => answerDialog('Cancel');

/** Presses Escape where the focus is, in the open dialog, and lets it close. */
async function pressEscape(): Promise<void> {
  await done(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})
    );
  });
  await dialogGone();
}

/** The field whose label says `name`. */
const field = (name: string): HTMLInputElement => fieldLabelled(page(), name);

const type = (name: string, text: string): Promise<void> =>
  done(() => {
    typeInto(page(), name, text);
  });

/** What every alert on the page says, in order. */
const alerts = (): string[] => textsOf(page(), '[role=alert]');

/** What the alerts say in the form that holds the button named `name`. */
function alertsOfTheFormWith(name: string): string[] {
  const {form} = button(name);
  return form === null ? [] : textsOf(form, '[role=alert]');
}

/** What each paragraph shown on the page says, in order; one in a part the page hides is not shown. */
const paragraphs = (): string[] =>
  [...page().querySelectorAll('p')]
    .filter(found => found.closest('[hidden]') === null)
    .map(textOf);

/** What each item of the project's lists says, its controls left out, in order. */
const itemsListed = (): string[] =>
  [...page().querySelectorAll('section li')].map(item => {
    const words = item.cloneNode(true);
    if (!(words instanceof Element)) throw new Error('An item is no element.');
    for (const control of words.querySelectorAll('button')) control.remove();
    return textOf(words);
  });

/** What the heading of each section of the page says, in order. */
const sectionHeadings = (): string[] => textsOf(page(), 'section h2');

/** What each paragraph of the section headed `heading` says, in order. */
const sectionSays = (heading: string): string[] =>
  [...page().querySelectorAll('section')]
    .filter(section => section.querySelector('h2')?.textContent === heading)
    .flatMap(section => textsOf(section, 'p'));

/** Each link of the line above the page that says where the reader is: what it says and where it leads, in order. */
const waysBack = (): Array<[string, string | null]> =>
  [...document.querySelectorAll('ol[aria-label="You are here"] a')].map(
    link => [textOf(link), link.getAttribute('href')]
  );

/** What the page says has happened, in order: each of its status lines that says anything. */
const statuses = (): string[] => textsOf(page(), '[role=status]');

/** The page's main heading as it is written, with whatever space is around it. */
const mainHeading = (): string | undefined =>
  page().querySelector('h1')?.textContent;

const headings = (): string[] => textsOf(page(), 'h1');

/** What the help button beside the page's heading shows, where it is shown. */
function helpSays(): string | null {
  const shows = button('Help').getAttribute('aria-controls');
  const explanation = shows === null ? null : document.getElementById(shows);
  return explanation === null || explanation.hidden
    ? null
    : textOf(explanation);
}

/** A project with two repositories, one named with a slash, and two people. */
const project = {
  id: 'p_1',
  name: 'Shop',
  repositories: ['acme/shop', 'tools'],
  people: ['ada@example.com', 'grace@example.com'],
  latestRuns: [],
  attention: [],
};

/** The buttons that open the menu on each row of the project as given. */
const REPOSITORY_ROWS = ['Actions for acme/shop', 'Actions for tools'];
const PERSON_ROWS = [
  'Actions for ada@example.com',
  'Actions for grace@example.com',
];

/** Every button an administrator is offered on the project as given, its forms closed. */
const EVERY_BUTTON = [
  'Help',
  ADD.Repositories,
  ...REPOSITORY_ROWS,
  ADD.People,
  ...PERSON_ROWS,
];

/** Every button, the form that adds a repository open. */
const WITH_THE_REPOSITORY_FORM = [
  'Help',
  ADD.Repositories,
  'Add the repository',
  ...REPOSITORY_ROWS,
  ADD.People,
  ...PERSON_ROWS,
];

/** Every button, the form that adds a person open. */
const WITH_THE_PERSON_FORM = [
  'Help',
  ADD.Repositories,
  ...REPOSITORY_ROWS,
  ADD.People,
  'Add the person',
  ...PERSON_ROWS,
];

/** What the server answers `GET /api/session` with once a member signed in with a company account. */
const MEMBER = {
  way: 'company',
  caller: {role: 'member', name: 'Ada Lovelace', account: false},
};

/** A run of one of the project's repositories, as the project gives it among its latest runs. */
const runOf = (id: string, checkout: string, state: string): object => ({
  id,
  checkout,
  repository: 'acme/shop',
  loop: 'ship',
  state,
  mark: 'verified',
  receivedAt: '2026-03-01T11:00:00.000Z',
  checkedAt: '2026-03-01T11:00:00.000Z',
});

describe('the page of one project', () => {
  it('names the project, and lists its repositories and its people, each with a menu on its row, and an Add button for each list', async () => {
    // Arrange
    const shown = project;

    // Act
    await open(shown);

    // Assert
    expect(headings()).toEqual(['Project Shop']);
    expect(buttons()).toEqual(EVERY_BUTTON);
    expect(itemsListed()).toEqual([
      'acme/shop',
      'tools',
      'ada@example.com',
      'grace@example.com',
    ]);
    expect(rowMenu('acme/shop').getAttribute('aria-haspopup')).toBe('menu');
  });

  it('offers to add the first repository and the first person where the project has none, with no form open', async () => {
    // Arrange
    const empty = {...project, repositories: [], people: []};

    // Act
    await open(empty);

    // Assert
    expect(headings()).toEqual(['Project Shop']);
    expect(buttons()).toEqual(['Help', ADD.Repositories, ADD.People]);
    expect(page().querySelectorAll('input')).toHaveLength(0);
  });

  it('shows its repositories, its people and its latest runs each under a heading of its own, each run linking to its page', async () => {
    // Arrange
    const withRuns = {
      ...project,
      latestRuns: [
        runOf('r_2', 'c1', 'failed'),
        runOf('r_1', 'c2', 'completed'),
      ],
    };

    // Act
    await open(withRuns);

    // Assert
    const runLinks = [
      ...page().querySelectorAll('section a[href^="/checkouts/"]'),
    ].map(link => [link.textContent.trim(), link.getAttribute('href')]);
    expect(sectionHeadings()).toEqual([
      'Repositories',
      'People',
      'Latest runs',
    ]);
    expect(runLinks).toEqual([
      ['r_2', '/checkouts/c1/runs/r_2'],
      ['r_1', '/checkouts/c2/runs/r_1'],
    ]);
  });

  it('says where the project has no run yet what belongs there and what to do first', async () => {
    // Arrange
    const shown = project;

    // Act
    await open(shown);

    // Assert
    expect(sectionSays('Latest runs')).toEqual([
      'No run has been received from this project’s repositories yet.',
      'Link a checkout of one of them on the Repositories page; its runs are listed here as they end.',
    ]);
  });

  it.each([
    ['Repositories', 'Repository'],
    ['People', 'Email address'],
  ] as const)(
    'shows the form of the section %s, with the focus in its field, when an administrator presses its Add button',
    async (section, label) => {
      // Arrange
      await open(project);
      const closed = addButton(section).getAttribute('aria-expanded');

      // Act
      await press(addButton(section));

      // Assert
      expect(closed).toBe('false');
      expect(addButton(section).getAttribute('aria-expanded')).toBe('true');
      expect(field(label).value).toBe('');
      expect(document.activeElement).toBe(field(label));
    }
  );

  it.each([
    ['a repository', 'acme/shop'],
    ['a person', 'grace@example.com'],
  ])(
    'offers Remove, and only Remove, in the menu on the row of %s',
    async (_kind, item) => {
      // Arrange
      await open(project);

      // Act
      await press(rowMenu(item));

      // Assert
      expect(menuItems()).toEqual(['Remove']);
      expect(rowMenu(item).getAttribute('aria-expanded')).toBe('true');
      expect(dialogs()).toEqual([]);
    }
  );

  it('shows a member the project’s repositories, people and latest runs, with no Add button and no row menu', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open(project);

    // Assert
    expect(headings()).toEqual(['Project Shop']);
    expect(sectionHeadings()).toEqual([
      'Repositories',
      'People',
      'Latest runs',
    ]);
    expect(itemsListed()).toEqual([
      'acme/shop',
      'tools',
      'ada@example.com',
      'grace@example.com',
    ]);
    expect(buttons()).toEqual(['Help']);
    expect(page().querySelectorAll('[aria-haspopup]')).toHaveLength(0);
    expect(page().querySelectorAll('input, form')).toHaveLength(0);
  });

  it('shows no paragraph defining a repository or a person above or within lists that have entries', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const withRuns = {...project, latestRuns: [runOf('r_1', 'c1', 'failed')]};

    // Act
    await open(withRuns);

    // Assert
    expect(paragraphs()).toEqual([]);
  });

  it('tells a member, where the project has no run yet, to ask an administrator for a link code', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open(project);

    // Assert
    expect(sectionSays('Latest runs')).toEqual([
      'No run has been received from this project’s repositories yet.',
      'Ask an administrator for a link code to link a checkout of one of them; its runs are listed here as they end.',
    ]);
  });

  it('explains what a repository and a person are in a project when the help button beside its heading is pressed', async () => {
    // Arrange
    await open(project);
    const before = button('Help').getAttribute('aria-expanded');

    // Act
    await press(button('Help'));

    // Assert
    const says = helpSays();
    expect(before).toBe('false');
    expect(button('Help').getAttribute('aria-expanded')).toBe('true');
    expect(says).toContain(
      'Every checkout of a repository listed here belongs to this project. A repository is in one project at most.'
    );
    expect(says).toContain(
      'The people named here see the checkouts of this project’s repositories. A person can be added before they first sign in.'
    );
  });

  it('leads the way back to the projects, and no longer to all checkouts', async () => {
    // Arrange
    const shown = project;

    // Act
    await open(shown);

    // Assert
    expect(waysBack()).toEqual([['Projects', '/projects']]);
  });

  it('adds the repository whose name was typed to the project, then asks for the project again', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');

    // Act
    await press(button('Add the repository'));

    // Assert
    const added = server.expectOne({method: 'POST', url: REPOSITORIES});
    expect(added.body).toEqual({name: 'acme/api'});
    added.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush({
      ...project,
      repositories: ['acme/api', 'acme/shop', 'tools'],
    });
    await settled();
    expect(buttons()).toEqual([
      'Help',
      ADD.Repositories,
      'Add the repository',
      'Actions for acme/api',
      ...REPOSITORY_ROWS,
      ADD.People,
      ...PERSON_ROWS,
    ]);
    expect(alerts()).toEqual([]);
  });

  it.each([
    [
      'a repository already listed in a project, with status 409',
      TAKEN,
      'The repository acme/api is already in the project Tools.',
    ],
    [
      'a name the page took and the server finds too long, with status 400',
      REFUSED,
      'A repository’s name has 1 to 200 characters.',
    ],
    [
      'a repository where the project lists 200, with status 400',
      REFUSED,
      'A project lists at most 200 repositories.',
    ],
  ])(
    'says in the server’s words, by the form, why it refused %s, changing nothing',
    async (_kind, status, reason) => {
      // Arrange
      await open(project);
      await formOpened('Repositories');
      await type('Repository', 'acme/api');

      // Act
      await press(button('Add the repository'));

      // Assert
      server
        .expectOne({method: 'POST', url: REPOSITORIES})
        .flush({reason}, status);
      await settled();
      expect(alertsOfTheFormWith('Add the repository')).toEqual([reason]);
      expect(alerts()).toEqual([reason]);
      expect(buttons()).toEqual(WITH_THE_REPOSITORY_FORM);
    }
  );

  it('removes a repository from the project by its name, a slash in it and all, then asks for the project again', async () => {
    // Arrange
    await open(project);
    await removeAsked('acme/shop');

    // Act
    await answerDialog('Remove');

    // Assert
    const removed = await askedToChange(`${REPOSITORIES}/removal`);
    expect(removed.body).toEqual({name: 'acme/shop'});
    removed.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush({...project, repositories: ['tools']});
    await settled();
    expect(buttons()).toEqual([
      'Help',
      ADD.Repositories,
      'Actions for tools',
      ADD.People,
      ...PERSON_ROWS,
    ]);
    expect(alerts()).toEqual([]);
    expect(dialog()).toBeNull();
  });

  it('adds the person whose email address was typed to the project, then asks for the project again', async () => {
    // Arrange
    await open(project);
    await formOpened('People');
    await type('Email address', 'linus@example.com');

    // Act
    await press(button('Add the person'));

    // Assert
    const added = server.expectOne({method: 'POST', url: PEOPLE});
    expect(added.body).toEqual({email: 'linus@example.com'});
    added.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush({
      ...project,
      people: ['ada@example.com', 'grace@example.com', 'linus@example.com'],
    });
    await settled();
    expect(buttons()).toEqual([
      'Help',
      ADD.Repositories,
      ...REPOSITORY_ROWS,
      ADD.People,
      'Add the person',
      ...PERSON_ROWS,
      'Actions for linus@example.com',
    ]);
    expect(alerts()).toEqual([]);
  });

  it.each([
    [
      'what the page took for an address and the server does not',
      'That is not an email address.',
    ],
    [
      'an address the page took and the server finds too long',
      'An email address has at most 254 characters.',
    ],
    [
      'a person where the project names 500',
      'A project names at most 500 people.',
    ],
  ])(
    'says in the server’s words, by the form, why it refused %s with status 400, changing nothing',
    async (_kind, reason) => {
      // Arrange
      await open(project);
      await formOpened('People');
      await type('Email address', 'linus@example.com');

      // Act
      await press(button('Add the person'));

      // Assert
      server.expectOne({method: 'POST', url: PEOPLE}).flush({reason}, REFUSED);
      await settled();
      expect(alertsOfTheFormWith('Add the person')).toEqual([reason]);
      expect(alerts()).toEqual([reason]);
      expect(buttons()).toEqual(WITH_THE_PERSON_FORM);
    }
  );

  it('removes a person from the project by their email address, then asks for the project again', async () => {
    // Arrange
    await open(project);
    await removeAsked('ada@example.com');

    // Act
    await answerDialog('Remove');

    // Assert
    const removed = await askedToChange(`${PEOPLE}/removal`);
    expect(removed.body).toEqual({email: 'ada@example.com'});
    removed.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush({...project, people: ['grace@example.com']});
    await settled();
    expect(buttons()).toEqual([
      'Help',
      ADD.Repositories,
      ...REPOSITORY_ROWS,
      ADD.People,
      'Actions for grace@example.com',
    ]);
    expect(alerts()).toEqual([]);
    expect(dialog()).toBeNull();
  });

  it('sends one request to add a repository where Add the repository is clicked twice', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');
    await press(button('Add the repository'));

    // Act
    await press(button('Add the repository'));

    // Assert
    const asked = server.match({method: 'POST', url: REPOSITORIES});
    expect(asked).toHaveLength(1);
    for (const request of asked) {
      request.flush(null, NO_CONTENT);
    }
    const again = await askedForTheProjectAgain();
    again.flush(project);
    await settled();
  });

  it('says in the server’s words why the reader key is refused a project’s people, and keeps them signed in', async () => {
    // Arrange
    const reason = 'The reader’s key may not see a project.';
    session = {
      way: 'keys',
      caller: {role: 'reader', name: null, account: false},
    };

    // Act
    await open({reason}, NOT_ALLOWED);

    // Assert
    expect(alerts()).toEqual([reason]);
    expect(headings()).not.toContain('Sign in');
    expect(buttons()).toEqual(['Help', 'Try again']);
    expect(page().textContent).not.toContain('ada@example.com');
  });

  it('shows the sign-in page where a project is asked for by nobody signed in', async () => {
    // Arrange
    session = {way: 'company', caller: null};

    // Act
    await open(null, NOT_SIGNED_IN);

    // Assert
    expect(document.title).toBe('Sign in – Clubhouse');
    expect(document.body.textContent).not.toContain('Project');
  });

  it.each([
    [
      'adding a repository',
      async (): Promise<void> => {
        await formOpened('Repositories');
        await type('Repository', 'acme/api');
        await settled();
      },
      (): Promise<void> => press(button('Add the repository')),
      REPOSITORIES,
      'acme/api was added to this project.',
    ],
    [
      'removing a repository',
      async (): Promise<void> => {
        await removeAsked('acme/shop');
      },
      (): Promise<void> => answerDialog('Remove'),
      `${REPOSITORIES}/removal`,
      'acme/shop was removed from this project.',
    ],
    [
      'adding a person',
      async (): Promise<void> => {
        await formOpened('People');
        await type('Email address', 'linus@example.com');
        await settled();
      },
      (): Promise<void> => press(button('Add the person')),
      PEOPLE,
      'linus@example.com was added to this project.',
    ],
    [
      'removing a person',
      async (): Promise<void> => {
        await removeAsked('ada@example.com');
      },
      (): Promise<void> => answerDialog('Remove'),
      `${PEOPLE}/removal`,
      'ada@example.com was removed from this project.',
    ],
  ])(
    'says what was changed, as a status and no alert, after %s',
    async (_kind, madeReady, change, address, line) => {
      // Arrange
      await open(project);
      await madeReady();

      // Act
      await change();

      // Assert
      const asked = await askedToChange(address);
      asked.flush(null, NO_CONTENT);
      const again = await askedForTheProjectAgain();
      again.flush(project);
      await settled();
      expect(statuses()).toEqual([line]);
      expect(alerts()).toEqual([]);
    }
  );

  it.each([
    [
      'a repository, with status 409 and a reason',
      'acme/shop',
      `${REPOSITORIES}/removal`,
      {reason: 'The project is being changed by somebody else. Try again.'},
      TAKEN,
      'The project is being changed by somebody else. Try again.',
    ],
    [
      'a repository, with status 500',
      'acme/shop',
      `${REPOSITORIES}/removal`,
      null,
      SERVER_FAILED,
      OTHER_PROBLEM,
    ],
    [
      'a person, with status 409 and a reason',
      'ada@example.com',
      `${PEOPLE}/removal`,
      {reason: 'The project is being changed by somebody else. Try again.'},
      TAKEN,
      'The project is being changed by somebody else. Try again.',
    ],
    [
      'a person, with status 500',
      'ada@example.com',
      `${PEOPLE}/removal`,
      null,
      SERVER_FAILED,
      OTHER_PROBLEM,
    ],
  ])(
    'says why the server did not remove %s, still listing it and saying nothing was removed',
    async (_kind, control, address, answer, status, said) => {
      // Arrange
      await open(project);
      await removeAsked(control);

      // Act
      await answerDialog('Remove');

      // Assert
      const asked = await askedToChange(address);
      asked.flush(answer, status);
      await settled();
      expect(alerts()).toEqual([said]);
      expect(buttons()).toEqual(EVERY_BUTTON);
      expect(statuses()).toEqual([]);
      server.expectNone({method: 'GET', url: PROJECT});
    }
  );

  it.each([
    ['a repository', 'acme/shop', `${REPOSITORIES}/removal`, 'Repositories'],
    ['a person', 'ada@example.com', `${PEOPLE}/removal`, 'People'],
  ])(
    'moves the focus to the heading of the list once %s is removed from it',
    async (_kind, control, address, heading) => {
      // Arrange
      await open(project);
      await focus(rowMenu(control));
      await removeAsked(control);

      // Act
      await answerDialog('Remove');

      // Assert
      const asked = await askedToChange(address);
      asked.flush(null, NO_CONTENT);
      const again = await askedForTheProjectAgain();
      again.flush({
        ...project,
        repositories: ['tools'],
        people: ['grace@example.com'],
      });
      await settled();
      const focused = document.activeElement;
      expect(focused?.tagName).toBe('H2');
      expect(focused?.textContent.trim()).toBe(heading);
    }
  );

  it('empties the field once the repository is added, and sends its name without the spaces around it', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', '  acme/api  ');

    // Act
    await press(button('Add the repository'));

    // Assert
    const added = server.expectOne({method: 'POST', url: REPOSITORIES});
    expect(added.body).toEqual({name: 'acme/api'});
    added.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush({...project, repositories: ['acme/api', 'acme/shop', 'tools']});
    await settled();
    expect(field('Repository').value).toBe('');
  });

  it('empties the field once the person is added', async () => {
    // Arrange
    await open(project);
    await formOpened('People');
    await type('Email address', 'linus@example.com');

    // Act
    await press(button('Add the person'));

    // Assert
    server.expectOne({method: 'POST', url: PEOPLE}).flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush({
      ...project,
      people: ['ada@example.com', 'grace@example.com', 'linus@example.com'],
    });
    await settled();
    expect(field('Email address').value).toBe('');
  });

  it('keeps what was typed where the server refuses to add it', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');

    // Act
    await press(button('Add the repository'));

    // Assert
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush({reason: 'A project lists at most 200 repositories.'}, REFUSED);
    await settled();
    expect(field('Repository').value).toBe('acme/api');
    expect(statuses()).toEqual([]);
  });

  it.each([
    ['a repository', 'acme/shop', `${REPOSITORIES}/removal`],
    ['a person', 'ada@example.com', `${PEOPLE}/removal`],
  ])(
    'sends one request to remove %s where Remove is chosen from its row’s menu twice',
    async (_kind, control, address) => {
      // Arrange
      await open(project);
      const remove = await removeOffered(control);

      // Act
      await done(() => {
        remove.click();
        remove.click();
      });

      // Assert
      const asking = dialogs();
      for (const each of asking) await press(inDialog('Remove', each));
      const asked = server.match({method: 'POST', url: address});
      expect(asking).toHaveLength(1);
      expect(asked).toHaveLength(1);
      for (const request of asked) {
        request.flush(null, NO_CONTENT);
      }
      const again = await askedForTheProjectAgain();
      again.flush(project);
      await settled();
    }
  );

  it.each([
    ['is empty', ''],
    ['is spaces alone', '   '],
    ['is 201 characters long', 'r'.repeat(201)],
    ['is 201 characters long between spaces', ` ${'r'.repeat(201)} `],
  ])(
    'says "A repository\'s name has 1 to 200 characters." by the Repository field where the name %s, keeping what was typed and sending no request',
    async (_kind, typed) => {
      // Arrange
      await open(project);
      await formOpened('Repositories');
      await type('Repository', typed);

      // Act
      await press(button('Add the repository'));

      // Assert
      const asked = server.match({method: 'POST', url: REPOSITORIES});
      expect(alertsOfTheFormWith('Add the repository')).toEqual([
        "A repository's name has 1 to 200 characters.",
      ]);
      expect(alerts()).toEqual([
        "A repository's name has 1 to 200 characters.",
      ]);
      expect(field('Repository').value).toBe(typed);
      expect(statuses()).toEqual([]);
      expect(buttons()).toEqual(WITH_THE_REPOSITORY_FORM);
      expect(asked).toHaveLength(0);
    }
  );

  it('adds a repository whose name is 200 characters long between spaces, sending it without them', async () => {
    // Arrange
    const longest = 'r'.repeat(200);
    await open(project);
    await formOpened('Repositories');
    await type('Repository', `  ${longest}  `);

    // Act
    await press(button('Add the repository'));

    // Assert
    const added = server.expectOne({method: 'POST', url: REPOSITORIES});
    expect(added.body).toEqual({name: longest});
    added.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush({...project, repositories: ['acme/shop', longest, 'tools']});
    await settled();
    expect(alerts()).toEqual([]);
    expect(statuses()).toEqual([`${longest} was added to this project.`]);
  });

  it.each([
    ['is empty', ''],
    ['has no @', 'not-an-address'],
    ['has two @', 'a@b@c'],
    ['has a space in it', 'a b@example.com'],
    ['has nothing before its @', '@example.com'],
    ['has nothing after its @', 'a@'],
    ['has a zero-width space in it', 'gra\u200bce@example.com'],
    ['has a no-break space in it', 'grace\u00a0hopper@example.com'],
    ['is 255 characters long', `${'a'.repeat(243)}@example.com`],
  ])(
    'says "An email address is text, one @, text, with no space, and at most 254 characters." by the Email address field where the address %s, keeping what was typed and sending no request',
    async (_kind, typed) => {
      // Arrange
      await open(project);
      await formOpened('People');
      await type('Email address', typed);

      // Act
      await press(button('Add the person'));

      // Assert
      const asked = server.match({method: 'POST', url: PEOPLE});
      expect(alertsOfTheFormWith('Add the person')).toEqual([
        'An email address is text, one @, text, with no space, and at most 254 characters.',
      ]);
      expect(alerts()).toEqual([
        'An email address is text, one @, text, with no space, and at most 254 characters.',
      ]);
      expect(field('Email address').value).toBe(typed);
      expect(statuses()).toEqual([]);
      expect(buttons()).toEqual(WITH_THE_PERSON_FORM);
      expect(asked).toHaveLength(0);
    }
  );

  it('says "An email address is text, one @, text, with no space, and at most 254 characters." where the Email address field is given spaces alone, sending no request', async () => {
    // Arrange
    await open(project);
    await formOpened('People');
    await type('Email address', '   ');

    // Act
    await press(button('Add the person'));

    // Assert
    const asked = server.match({method: 'POST', url: PEOPLE});
    expect(alertsOfTheFormWith('Add the person')).toEqual([
      'An email address is text, one @, text, with no space, and at most 254 characters.',
    ]);
    expect(asked).toHaveLength(0);
  });

  it('adds a person whose email address is 254 characters long', async () => {
    // Arrange
    const longest = `${'a'.repeat(242)}@example.com`;
    await open(project);
    await formOpened('People');
    await type('Email address', longest);

    // Act
    await press(button('Add the person'));

    // Assert
    const added = server.expectOne({method: 'POST', url: PEOPLE});
    expect(longest).toHaveLength(254);
    expect(added.body).toEqual({email: longest});
    added.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush(project);
    await settled();
    expect(alerts()).toEqual([]);
  });

  it('adds a person whose email address has capital letters, sending it as it was typed', async () => {
    // Arrange
    await open(project);
    await formOpened('People');
    await type('Email address', 'Grace@Example.com');

    // Act
    await press(button('Add the person'));

    // Assert
    const added = server.expectOne({method: 'POST', url: PEOPLE});
    expect(added.body).toEqual({email: 'Grace@Example.com'});
    added.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush(project);
    await settled();
    expect(alerts()).toEqual([]);
  });

  it('takes the email address of a person in a text field that asks for the keyboard for addresses, so that no browser refuses or rewrites accented letters', async () => {
    // Arrange
    await open(project);

    // Act
    await formOpened('People');

    // Assert
    expect(field('Email address').type).toBe('text');
    expect(field('Email address').getAttribute('inputmode')).toBe('email');
  });

  it.each([
    ['repository', 'Repositories', 'Repository'],
    ['person', 'People', 'Email address'],
  ] as const)(
    'asks the browser neither to begin with a capital letter nor to check the spelling in the field for a %s',
    async (_kind, section, name) => {
      // Arrange
      await open(project);

      // Act
      await formOpened(section);

      // Assert
      expect(field(name).getAttribute('autocapitalize')).toBe('none');
      expect(field(name).getAttribute('spellcheck')).toBe('false');
    }
  );

  it('adds a person whose email address has accented letters, sending it as it was typed', async () => {
    // Arrange
    await open(project);
    await formOpened('People');
    await type('Email address', 'zoë@exämple.com');

    // Act
    await press(button('Add the person'));

    // Assert
    const added = server.expectOne({method: 'POST', url: PEOPLE});
    expect(added.body).toEqual({email: 'zoë@exämple.com'});
    added.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush(project);
    await settled();
    expect(alerts()).toEqual([]);
  });

  it('shows no refusal of what was typed before while what is now typed is being added', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', '   ');
    await press(button('Add the repository'));
    await settled();
    await type('Repository', 'acme/api');

    // Act
    await press(button('Add the repository'));

    // Assert
    expect(alerts()).toEqual([]);
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush(project);
    await settled();
  });

  it('says in the server’s words, by the Email address field, that the project names this person already, keeping what was typed and saying nothing was added', async () => {
    // Arrange
    await open(project);
    await formOpened('People');
    await type('Email address', 'Grace@example.com');

    // Act
    await press(button('Add the person'));

    // Assert
    server.expectOne({method: 'POST', url: PEOPLE}).flush(
      {
        reason: 'This project names this person already. Nothing was changed.',
      },
      TAKEN
    );
    await settled();
    expect(alertsOfTheFormWith('Add the person')).toEqual([
      'This project names this person already. Nothing was changed.',
    ]);
    expect(alerts()).toEqual([
      'This project names this person already. Nothing was changed.',
    ]);
    expect(field('Email address').value).toBe('Grace@example.com');
    expect(statuses()).toEqual([]);
    expect(buttons()).toEqual(WITH_THE_PERSON_FORM);
    server.expectNone({method: 'GET', url: PROJECT});
  });

  it.each([
    ['a repository', 'acme/shop', 'acme/shop', `${REPOSITORIES}/removal`],
    ['a person', 'grace@example.com', 'grace@example.com', `${PEOPLE}/removal`],
  ])(
    'asks before removing %s, in a dialog that names it and offers Cancel and Remove, sending no request yet',
    async (_kind, control, named, address) => {
      // Arrange
      await open(project);

      // Act
      await removeAsked(control);

      // Assert
      expect(dialogs()).toHaveLength(1);
      const asking = dialog();
      if (asking === null) throw new Error('No dialog asks.');
      expect(textsOf(asking, 'h2')).toEqual([`Remove ${named}?`]);
      expect(descriptionOf(asking)).toBe(
        `${named} will be removed from this project.`
      );
      expect(dialogButtons()).toEqual(['Cancel', 'Remove']);
      expect(buttons()).toEqual(EVERY_BUTTON);
      expect(statuses()).toEqual([]);
      server.expectNone({method: 'POST', url: address});
    }
  );

  it.each([
    ['a repository', 'tools'],
    ['a person', 'grace@example.com'],
  ])(
    'puts the focus on Cancel, inside the dialog, when it asks before removing %s',
    async (_kind, control) => {
      // Arrange
      await open(project);
      await focus(rowMenu(control));

      // Act
      await removeAsked(control);

      // Assert
      const focused = document.activeElement;
      expect(focused?.tagName).toBe('BUTTON');
      expect(focused).toBe(inDialog('Cancel'));
      expect(dialog()?.contains(focused)).toBe(true);
    }
  );

  it.each([
    [
      'a repository',
      'Cancel is pressed',
      'acme/shop',
      `${REPOSITORIES}/removal`,
      pressCancel,
    ],
    [
      'a repository',
      'Escape is pressed',
      'acme/shop',
      `${REPOSITORIES}/removal`,
      pressEscape,
    ],
    [
      'a person',
      'Cancel is pressed',
      'grace@example.com',
      `${PEOPLE}/removal`,
      pressCancel,
    ],
    [
      'a person',
      'Escape is pressed',
      'grace@example.com',
      `${PEOPLE}/removal`,
      pressEscape,
    ],
  ])(
    'closes the dialog that asks before removing %s where %s, removing nothing and giving the focus back to the control that was pressed',
    async (_kind, _way, control, address, decline) => {
      // Arrange
      await open(project);
      await focus(rowMenu(control));
      await removeAsked(control);

      // Act
      await decline();

      // Assert
      await settled();
      expect(dialogs()).toEqual([]);
      expect(buttons()).toEqual(EVERY_BUTTON);
      expect(statuses()).toEqual([]);
      expect(alerts()).toEqual([]);
      expect(document.activeElement?.tagName).toBe('BUTTON');
      expect(document.activeElement).toBe(rowMenu(control));
      server.expectNone({method: 'POST', url: address});
    }
  );

  it('asks again, and removes on Remove, where the same control is pressed after Cancel', async () => {
    // Arrange
    await open(project);
    await removeAsked('acme/shop');
    await answerDialog('Cancel');
    await settled();
    await removeAsked('acme/shop');

    // Act
    await answerDialog('Remove');

    // Assert
    const removed = await askedToChange(`${REPOSITORIES}/removal`);
    expect(removed.body).toEqual({name: 'acme/shop'});
    removed.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush({...project, repositories: ['tools']});
    await settled();
    expect(statuses()).toEqual(['acme/shop was removed from this project.']);
  });

  it('sends one request to remove a repository where Remove is pressed twice in the dialog', async () => {
    // Arrange
    await open(project);
    await removeAsked('acme/shop');
    const confirming = inDialog('Remove');

    // Act
    await press(confirming);
    await press(confirming);

    // Assert
    const asked = server.match({
      method: 'POST',
      url: `${REPOSITORIES}/removal`,
    });
    expect(asked).toHaveLength(1);
    for (const request of asked) {
      request.flush(null, NO_CONTENT);
    }
    const again = await askedForTheProjectAgain();
    again.flush(project);
    await settled();
  });

  it('moves the focus to the heading of the list where Cancel is pressed and the control that was pressed is no longer there', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');
    await press(button('Add the repository'));
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    await settled();
    await focus(rowMenu('acme/shop'));
    await removeAsked('acme/shop');
    again.flush({...project, repositories: ['acme/api', 'tools']});
    await settled();

    // Act
    await answerDialog('Cancel');

    // Assert
    const focused = document.activeElement;
    expect(dialogs()).toEqual([]);
    expect(buttons()).toEqual([
      'Help',
      ADD.Repositories,
      'Add the repository',
      'Actions for acme/api',
      'Actions for tools',
      ADD.People,
      ...PERSON_ROWS,
    ]);
    expect(focused?.tagName).toBe('H2');
    expect(focused?.textContent.trim()).toBe('Repositories');
    server.expectNone({method: 'POST', url: `${REPOSITORIES}/removal`});
  });

  it('closes the dialog and removes nothing where the page is left while it asks', async () => {
    // Arrange
    await open(project);
    await removeAsked('acme/shop');
    const asking = dialogs().length;

    // Act
    await goTo('/projects');

    // Assert
    server
      .expectOne({method: 'GET', url: '/api/projects'})
      .flush({projects: []});
    await settled();
    expect(asking).toBe(1);
    expect(headings()).toEqual(['Projects']);
    expect(dialogs()).toEqual([]);
    server.expectNone({method: 'POST', url: `${REPOSITORIES}/removal`});
  });

  it('closes the dialog and removes nothing from either project where another project is shown while it asks', async () => {
    // Arrange
    await open(project);
    await removeAsked('acme/shop');

    // Act
    await goTo('/projects/p_2');
    server
      .expectOne({method: 'GET', url: '/api/projects/p_2'})
      .flush({...project, id: 'p_2', name: 'Tools'});
    await settled();

    // Assert
    expect(headings()).toEqual(['Project Tools']);
    expect(buttons()).toEqual(EVERY_BUTTON);
    expect(statuses()).toEqual([]);
    expect(dialogs()).toEqual([]);
    server.expectNone({method: 'POST', url: `${REPOSITORIES}/removal`});
    server.expectNone({
      method: 'POST',
      url: '/api/projects/p_2/repositories/removal',
    });
  });

  it('still says the repository was added, beside the problem, where only loading the project again failed', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');
    await press(button('Add the repository'));
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(statuses()).toEqual(['acme/api was added to this project.']);
    expect(alerts()).toHaveLength(1);
  });

  it('still says the person was removed, beside the problem, where only loading the project again failed', async () => {
    // Arrange
    await open(project);
    await removeConfirmed('ada@example.com');
    const asked = await askedToChange(`${PEOPLE}/removal`);
    asked.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(statuses()).toEqual([
      'ada@example.com was removed from this project.',
    ]);
    expect(alerts()).toHaveLength(1);
  });

  it('says in the server’s words that no project is held under an id it does not know', async () => {
    // Arrange
    const reason = 'No project is held under this id.';
    await goTo('/projects/unknown');

    // Act
    server
      .expectOne({method: 'GET', url: '/api/projects/unknown'})
      .flush({reason}, NOT_FOUND);

    // Assert
    await settled();
    expect(alerts()).toEqual([reason]);
    expect(buttons()).toEqual(['Help', 'Try again']);
    expect(page().querySelectorAll('li')).toHaveLength(0);
  });

  it('says why the project could not be loaded, and offers to try again', async () => {
    // Arrange
    await goTo('/projects/p_1');

    // Act
    server.expectOne({method: 'GET', url: PROJECT}).flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttons()).toEqual(['Help', 'Try again']);
  });

  it('asks for the project again on "Try again", and shows what the server then gives', async () => {
    // Arrange
    await open(null, SERVER_FAILED);

    // Act
    await press(button('Try again'));

    // Assert
    const again = await askedForTheProjectAgain();
    again.flush(project);
    await settled();
    expect(alerts()).toEqual([]);
    expect(headings()).toEqual(['Project Shop']);
    expect(buttons()).toEqual(EVERY_BUTTON);
  });

  it('heads the page "Project" alone while the project is loading', async () => {
    // Arrange
    await goTo('/projects/p_1');
    await settled();

    // Act
    const heading = mainHeading();

    // Assert
    const saidWhileLoading = paragraphs();
    server.expectOne({method: 'GET', url: PROJECT}).flush(project);
    await settled();
    expect(saidWhileLoading).toEqual(['Loading the project…']);
    expect(heading).toBe('Project');
  });

  it('heads the page "Project" alone where no project is held under the id', async () => {
    // Arrange
    const reason = 'No project is held under this id.';

    // Act
    await open({reason}, NOT_FOUND);

    // Assert
    expect(mainHeading()).toBe('Project');
  });

  it('says on a server that takes keys that administrators and a key see every checkout, and any other account those of the projects that name its person', async () => {
    // Arrange
    session = {
      way: 'keys',
      caller: {role: 'administrator', name: null, account: false},
    };

    // Act
    await open(project);

    // Assert
    expect(
      paragraphs().filter(line => line === WHO_SEES_WHAT_BY_KEYS)
    ).toHaveLength(1);
  });

  it('says on a server that takes keys, of a project with no repository and nobody named, not that only administrators see its checkouts, since a key shows them all', async () => {
    // Arrange
    session = {
      way: 'keys',
      caller: {role: 'administrator', name: null, account: false},
    };

    // Act
    await open({...project, repositories: [], people: []});

    // Assert
    expect(page().textContent).not.toContain('only administrators see');
    expect(
      paragraphs().filter(line => line === WHO_SEES_WHAT_BY_KEYS)
    ).toHaveLength(1);
  });

  it('says on a server where company sign-in is set, of a project with no repository and nobody named, who sees its checkouts', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open({...project, repositories: [], people: []});

    // Assert
    expect(paragraphs()).toContain(
      'No repository is listed yet, so this project shows its people no checkout.'
    );
    expect(paragraphs()).toContain('Add the first one with Add a repository.');
    expect(paragraphs()).toContain(
      'The people named here see the checkouts of this project’s repositories. A person can be added before they first sign in.'
    );
    expect(paragraphs()).toContain(
      'Nobody is named yet, so only administrators see this project’s checkouts.'
    );
    expect(paragraphs()).toContain('Add the first person with Add a person.');
  });

  it('says while the server has not said how people sign in, of a project with no repository and nobody named, neither who sees its checkouts nor that this server takes keys', async () => {
    // Arrange
    const empty = {...project, repositories: [], people: []};
    session = null;
    await goTo('/projects/p_1');

    // Act
    server.expectOne({method: 'GET', url: PROJECT}).flush(empty);

    // Assert
    await settled();
    server.expectOne('/api/session');
    expect(page().textContent).not.toContain('shows its people no checkout');
    expect(page().textContent).not.toContain('The people named here see');
    expect(page().textContent).not.toContain('only administrators see');
    expect(paragraphs()).not.toContain(WHO_SEES_WHAT_BY_KEYS);
  });

  it('moves the focus to the page’s heading where a repository was removed and only loading the project again failed', async () => {
    // Arrange
    await open(project);
    await removeConfirmed('acme/shop');
    const asked = await askedToChange(`${REPOSITORIES}/removal`);
    asked.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    const focused = document.activeElement;
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(focused?.tagName).toBe('H1');
    expect(focused).toBe(page().querySelector('h1'));
  });

  it('leaves the focus on "Try again" where a repository was removed, loading the project again failed, and trying again fails too', async () => {
    // Arrange
    await open(project);
    await removeConfirmed('acme/shop');
    const asked = await askedToChange(`${REPOSITORIES}/removal`);
    asked.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    again.flush(null, SERVER_FAILED);
    await settled();
    const headingTookTheFocus =
      document.activeElement === page().querySelector('h1');
    await focus(button('Try again'));

    // Act
    await press(button('Try again'));

    // Assert
    const oncePressed = await askedForTheProjectAgain();
    oncePressed.flush(null, SERVER_FAILED);
    await settled();
    const focused = document.activeElement;
    expect(headingTookTheFocus).toBe(true);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(focused?.tagName).toBe('BUTTON');
    expect(focused).toBe(button('Try again'));
  });

  it('moves the focus to the page’s heading where a repository was added and only loading the project again failed', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');
    await focus(button('Add the repository'));
    await press(button('Add the repository'));
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    const focused = document.activeElement;
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(focused?.tagName).toBe('H1');
    expect(focused).toBe(page().querySelector('h1'));
  });

  it('keeps the focus inside the dialog where loading the project again fails while the dialog asks', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');
    await press(button('Add the repository'));
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    await removeAsked('acme/shop');

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    const focused = document.activeElement;
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(dialogs()).toHaveLength(1);
    expect(focused).toBe(inDialog('Cancel'));
    server.expectNone({method: 'POST', url: `${REPOSITORIES}/removal`});
  });

  it('removes nothing where Remove is pressed in the dialog after loading the project again failed while it asked, still saying what was added', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');
    await press(button('Add the repository'));
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    await removeAsked('acme/shop');
    again.flush(null, SERVER_FAILED);
    await settled();

    // Act
    await answerDialog('Remove');

    // Assert
    const focused = document.activeElement;
    expect(dialogs()).toEqual([]);
    expect(statuses()).toEqual([
      'acme/api was added to this project.',
      'acme/shop was not removed: the project could not be loaded again.',
    ]);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(focused).toBe(page().querySelector('h1'));
    server.expectNone({method: 'POST', url: `${REPOSITORIES}/removal`});
  });

  it('says again that the project could not be loaded once the dialog has closed, where loading it again failed while the dialog asked', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');
    await press(button('Add the repository'));
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    await removeAsked('acme/shop');
    again.flush(null, SERVER_FAILED);
    await settled();
    const saidWhileAsking = page().querySelector('[role="alert"]');

    // Act
    await answerDialog('Cancel');

    // Assert
    const said = page().querySelector('[role="alert"]');
    expect(said?.textContent.trim()).toBe(OTHER_PROBLEM);
    expect(saidWhileAsking?.isConnected).toBe(false);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });

  it('no longer says an item was not removed where loading the project fails again after "Try again" brought it back', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');
    await press(button('Add the repository'));
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    await removeAsked('acme/shop');
    again.flush(null, SERVER_FAILED);
    await settled();
    await answerDialog('Remove');
    await settled();
    await press(button('Try again'));
    const back = await askedForTheProjectAgain();
    back.flush(project);
    await settled();
    await type('Repository', 'acme/web');

    // Act
    await press(button('Add the repository'));

    // Assert
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const failedAgain = await askedForTheProjectAgain();
    failedAgain.flush(null, SERVER_FAILED);
    await settled();
    expect(statuses()).toEqual(['acme/web was added to this project.']);
  });

  it('moves the focus to the page’s heading once the dialog is cancelled, where loading the project again failed while it asked', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await type('Repository', 'acme/api');
    await press(button('Add the repository'));
    server
      .expectOne({method: 'POST', url: REPOSITORIES})
      .flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    await removeAsked('acme/shop');
    again.flush(null, SERVER_FAILED);
    await settled();

    // Act
    await answerDialog('Cancel');

    // Assert
    const focused = document.activeElement;
    expect(dialogs()).toEqual([]);
    expect(statuses()).toEqual(['acme/api was added to this project.']);
    expect(focused?.tagName).toBe('H1');
    expect(focused).toBe(page().querySelector('h1'));
    server.expectNone({method: 'POST', url: `${REPOSITORIES}/removal`});
  });

  it('moves the focus to the page’s heading where a person was removed while the project was loading again after a repository was removed, and that loading failed', async () => {
    // Arrange
    await open(project);
    await removeConfirmed('acme/shop');
    const asked = await askedToChange(`${REPOSITORIES}/removal`);
    asked.flush(null, NO_CONTENT);
    const again = await askedForTheProjectAgain();
    await focus(rowMenu('ada@example.com'));
    await removeConfirmed('ada@example.com');
    const askedNext = await askedToChange(`${PEOPLE}/removal`);
    askedNext.flush(null, NO_CONTENT);
    await settled();
    expect(statuses()).toEqual([
      'acme/shop was removed from this project.',
      'ada@example.com was removed from this project.',
    ]);

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    const focused = document.activeElement;
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(focused?.tagName).toBe('H1');
    expect(focused).toBe(page().querySelector('h1'));
  });

  it('says nothing of keys on a server where company sign-in is set', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open(project);

    // Assert
    expect(paragraphs()).not.toContain(WHO_SEES_WHAT_BY_KEYS);
    expect(page().textContent).not.toMatch(/\bkeys?\b/i);
  });

  it('says above the lists only what keys and accounts show, on a server that takes keys', async () => {
    // Arrange
    session = {
      way: 'keys',
      caller: {role: 'administrator', name: null, account: false},
    };
    const withRuns = {...project, latestRuns: [runOf('r_1', 'c1', 'failed')]};

    // Act
    await open(withRuns);

    // Assert
    expect(paragraphs()).toEqual([
      'Administrators, and whoever signs in with a key, see every checkout. Anyone else with an account sees only those of the projects that name them.',
    ]);
  });

  it('says in its help, on a server that takes keys, what the people of a project see, and nothing of company sign-in', async () => {
    // Arrange
    session = {
      way: 'keys',
      caller: {role: 'administrator', name: null, account: false},
    };
    await open(project);

    // Act
    await press(button('Help'));

    // Assert
    const says = helpSays();
    expect(button('Help').getAttribute('aria-expanded')).toBe('true');
    expect(says).toContain(
      'The people named here see the checkouts of this project’s repositories.'
    );
    expect(says).not.toContain('company sign-in');
  });

  it('moves the focus to the page’s heading where the project loads after "Try again"', async () => {
    // Arrange
    await open(null, SERVER_FAILED);
    await focus(button('Try again'));

    // Act
    await press(button('Try again'));

    // Assert
    const again = await askedForTheProjectAgain();
    again.flush(project);
    await settled();
    const focused = document.activeElement;
    expect(focused?.tagName).toBe('H1');
    expect(focused?.textContent.trim()).toBe('Project Shop');
    expect(focused).toBe(page().querySelector('h1'));
  });

  it('can be used by keyboard, both forms open', async () => {
    // Arrange
    await open(project);
    await formOpened('Repositories');
    await formOpened('People');

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = controlsIn(page());
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(
      controls.filter(control => control.tagName === 'INPUT')
    ).toHaveLength(2);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('can be used by keyboard while the dialog asks before a removal', async () => {
    // Arrange
    await open(project);
    await removeAsked('acme/shop');

    // Act
    const report = await axe.run(document.body, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const asking = dialog();
    const controls = [
      ...(asking?.querySelectorAll<HTMLElement>(
        'a, button, input, select, textarea, [role=button]'
      ) ?? []),
    ];
    expect(asking).not.toBeNull();
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.map(control => control.textContent.trim())).toEqual([
      'Cancel',
      'Remove',
    ]);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});

describe('the page of one project, its tickets', () => {
  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a member', MEMBER],
  ])(
    'shows %s a link "Tickets of this project" that leads to that project’s tickets',
    async (_who, signedIn) => {
      // Arrange
      session = signedIn;

      // Act
      await open(project);

      // Assert
      const links = [...page().querySelectorAll('a')]
        .filter(link => link.textContent.trim() === 'Tickets of this project')
        .map(link => link.getAttribute('href'));
      expect(links).toEqual(['/tickets?project=p_1']);
    }
  );

  it('goes to the Tickets page for that project’s tickets alone when the link "Tickets of this project" is used', async () => {
    // Arrange
    await open(project);
    const link = [...page().querySelectorAll('a')].find(
      candidate => candidate.textContent.trim() === 'Tickets of this project'
    );
    if (link === undefined) {
      throw new Error('No link says "Tickets of this project".');
    }

    // Act
    await press(link);

    // Assert
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      '/tickets?project=p_1'
    );
    // What the Tickets page asks for is its own to test.
    server.match('/api/tickets?project=p_1');
    server.match('/api/projects');
  });
});
