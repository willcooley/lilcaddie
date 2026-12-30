import axe from 'axe-core';
import {afterEach, describe, expect, it, vi} from 'vitest';

import {whenWords} from '../../lib/when.js';
import {done, type OpenPage, openPage, settled} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  descriptionOf,
  fieldLabelled,
  textOf,
  textsOf,
  typeInto,
} from '../../testing/page_parts.js';

const ACCOUNTS = '/api/accounts';
const LIST = {method: 'GET', url: ACCOUNTS};
const ADDING = {method: 'POST', url: ACCOUNTS};
const LINK_FOR_ADA = {method: 'POST', url: `${ACCOUNTS}/a_1/setup-link`};
const ADA_OFF = {method: 'POST', url: `${ACCOUNTS}/a_1/off`};
const LINUS_ON = {method: 'POST', url: `${ACCOUNTS}/a_3/on`};

const NO_CONTENT = {status: 204, statusText: 'No Content'};
const REFUSED = {status: 400, statusText: 'Bad Request'};
const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const NOT_ALLOWED = {status: 403, statusText: 'Forbidden'};
const NOT_FOUND = {status: 404, statusText: 'Not Found'};
const CONFLICT = {status: 409, statusText: 'Conflict'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';
const NOT_UNDERSTOOD =
  'The server gave an answer this page does not understand.';
const TAKEN =
  'An account has this email address already. No account was added.';
const FULL =
  'The server keeps at most 1,000 accounts, and has them. No account was added.';
const IS_OFF = 'This account is off. Switch it on first. No link was made.';
const NOT_HELD = 'No account is held under this id.';
const ONES_OWN =
  'You cannot switch off the account you are signed in with. Nothing was changed.';
const ADDED_NOT_LOADED =
  'The account was added, but the list could not be loaded again.';
const SWITCHED_NOT_LOADED =
  'The account was switched, but the list could not be loaded again.';

/** Two made-up secrets of setup links, as long as the server's are. */
const SECRET = 'A'.repeat(43);
const ANOTHER_SECRET = 'B'.repeat(43);
const EXPIRES = '2026-03-04T11:00:00.000Z';
const ADDED = {id: 'a_1', secret: SECRET, expiresAt: EXPIRES};
const LINK_LABEL = 'Setup link for Ada Example';

/** What a server that takes keys answers `GET /api/session` with once an administrator signed in with an account. */
const ADMINISTRATOR = {
  way: 'keys',
  caller: {role: 'administrator', name: 'Grace Example', account: true},
};
/** What it answers once a member signed in with an account. */
const MEMBER = {
  way: 'keys',
  caller: {role: 'member', name: 'Ada Example', account: true},
};

const ada = {
  id: 'a_1',
  name: 'Ada Example',
  email: 'ada@example.com',
  on: true,
  passwordSet: true,
  lastSignedInAt: '2026-02-28T09:30:00.000Z',
  own: false,
};

/** The account of the administrator who is signed in. */
const grace = {
  id: 'a_2',
  name: 'Grace Example',
  email: 'grace@example.com',
  on: true,
  passwordSet: true,
  lastSignedInAt: '2026-03-01T11:00:00.000Z',
  own: true,
};

const linus = {
  id: 'a_3',
  name: 'Linus Example',
  email: 'linus@example.com',
  on: false,
  passwordSet: false,
  lastSignedInAt: null,
  own: false,
};

/** How often, and for how long, a test looks whether a dialog has opened or closed. */
const PATIENCE = {interval: 5, timeout: 3_000};

let opened: OpenPage;

/** Opens the People page, and leaves its request for the list waiting. */
async function openWaiting(session: object = ADMINISTRATOR): Promise<void> {
  opened = await openPage('/people', {session});
}

/** Opens the People page and lists `accounts`. */
async function open(...accounts: readonly object[]): Promise<void> {
  await openWaiting();
  await opened.answer(LIST, {accounts});
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
  opened.server.verify();
});

function page(): HTMLElement {
  const main = opened.root.querySelector('main');
  if (main === null) throw new Error('No page is shown.');
  return main;
}

const listGiven = (...accounts: readonly object[]): Promise<void> =>
  opened.answer(LIST, {accounts});
const listFails = (): Promise<void> => opened.answer(LIST, null, SERVER_FAILED);

const heading = (): HTMLElement | null => page().querySelector('h1');
/** What every alert says, on the page and then in a dialog over it. */
const alerts = (): string[] => textsOf(document.body, '[role=alert]');
const statuses = (): string[] => textsOf(page(), '[role=status]');
const labels = (): string[] => textsOf(document.body, 'label');

/** The row of each account listed, in order. */
const entries = (): HTMLElement[] => [
  ...page().querySelectorAll<HTMLElement>('tbody tr'),
];

/** The email address of each account listed, in order. */
const listed = (): string[] =>
  entries().map(entry => /\w+@example\.com/.exec(textOf(entry))?.[0] ?? '');

function entry(email: string): HTMLElement {
  const found = entries().find(row => row.textContent.includes(email));
  if (found === undefined) throw new Error(`No account of ${email} is listed.`);
  return found;
}

/** Whether the row of `email` says its account is on. */
const standing = (email: string): string[] =>
  textsOf(entry(email), '[data-label=Account]');

/** The button in the row of `email` that opens the menu of what may be done to the account. */
function actionsOf(email: string): HTMLButtonElement {
  const found = entry(email).querySelector('button');
  if (found === null) throw new Error(`The row of ${email} has no button.`);
  return found;
}

const menuItems = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=menuitem]'),
];

async function openActions(email: string): Promise<void> {
  const button = actionsOf(email);
  await done(() => {
    button.focus();
    button.click();
  });
}

/** What may be done to the account of `email`, as its menu names it to assistive technology. Leaves the menu closed. */
async function offered(email: string): Promise<string[]> {
  await openActions(email);
  const names = menuItems().map(item => item.getAttribute('aria-label') ?? '');
  await done(() => {
    actionsOf(email).click();
  });
  return names;
}

/** Chooses what the menu of `email` shows as `action`. */
async function act(action: string, email: string): Promise<void> {
  await openActions(email);
  const item = menuItems().find(candidate => textOf(candidate) === action);
  if (item === undefined) throw new Error(`Nothing of ${email}: ${action}.`);
  await done(() => {
    item.click();
  });
}

/** The dialog of `role` that is open. It is shown over the page, outside it. */
function dialogOf(role: 'alertdialog' | 'dialog'): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[role=${role}]`);
  if (found === null) throw new Error(`No ${role} is open.`);
  return found;
}
const asks = (): HTMLElement => dialogOf('alertdialog');
const adds = (): HTMLElement => dialogOf('dialog');
const dialogsOpen = (): number =>
  document.querySelectorAll('[role=alertdialog], [role=dialog]').length;

/** Lets a dialog that opens take the focus, which it does a frame after it is drawn. */
const dialogHasFocus = (): Promise<void> =>
  vi.waitFor(async () => {
    await settled();
    const holder = document.activeElement?.closest(
      '[role=alertdialog], [role=dialog]'
    );
    if (holder === null) throw new Error('No dialog has the focus.');
  }, PATIENCE);

/** Lets a dialog that closes go from the page, which takes it a frame or two, and what then takes the focus take it. */
async function dialogGone(): Promise<void> {
  await vi.waitFor(async () => {
    await settled();
    if (dialogsOpen() > 0) throw new Error('A dialog stays open.');
  }, PATIENCE);
  await settled();
}

const press = (within: () => ParentNode, label: string): Promise<void> =>
  done(() => {
    buttonSaying(within(), label).click();
  });

/** Opens the form that adds a person, and types in it. */
async function type(name: string, email: string): Promise<void> {
  const button = buttonSaying(page(), 'Add a person');
  await done(() => {
    button.focus();
    button.click();
  });
  await dialogHasFocus();
  await done(() => {
    typeInto(adds(), 'Name', name);
    typeInto(adds(), 'Email address', email);
  });
}

/** Asks for an account for `ada`, and leaves the request waiting. */
async function adaAsked(): Promise<void> {
  await type('Ada Example', 'ada@example.com');
  await press(adds, 'Add a person');
}

/** Chooses to switch the account of `ada` off, and lets the dialog that asks open. */
async function switchOffAsked(): Promise<void> {
  await act('Switch off', 'ada@example.com');
  await dialogHasFocus();
}

/** Whether each field of the form that adds a person, the name first, is marked as invalid. */
const marks = (): boolean[] =>
  ['Name', 'Email address'].map(
    name => fieldLabelled(adds(), name).getAttribute('aria-invalid') === 'true'
  );

/** Switches the account of `linus` on, and leaves the request for the list that follows it waiting. */
async function linusSwitchedOn(): Promise<void> {
  await act('Switch on', 'linus@example.com');
  await opened.answer(LINUS_ON, null, NO_CONTENT);
}

/** Makes a setup link for the account of `ada`, which the page then shows. */
async function linkMadeForAda(secret = SECRET): Promise<void> {
  await act('Make a setup link', 'ada@example.com');
  await opened.answer(LINK_FOR_ADA, {secret, expiresAt: EXPIRES});
}

/** Has the browser copy to a list the test reads, or refuse to; jsdom has no clipboard. */
function clipboardThat(copying: 'copies' | 'refuses'): string[] {
  const copies: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: (text: string): Promise<void> => {
        if (copying === 'refuses') {
          return Promise.reject(new Error('Copying is not allowed.'));
        }
        copies.push(text);
        return Promise.resolve();
      },
    },
  });
  return copies;
}

const linkTo = (secret: string): string =>
  `${window.location.origin}/set-password#${secret}`;

describe('the People page', () => {
  it('shows its heading while the accounts are on their way, and offers no way to add a person yet', async () => {
    // Act
    await openWaiting();

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['People']);
    expect(textOf(page())).toContain('Loading the accounts…');
    expect(textsOf(page(), 'button')).toEqual(['Help']);
    await listGiven(ada);
  });

  it('explains accounts, setup links and switching off behind Help', async () => {
    // Arrange
    await open(ada);

    // Act
    await press(page, 'Help');

    // Assert
    const help = document.getElementById(
      buttonSaying(page(), 'Help').getAttribute('aria-controls') ?? ''
    );
    expect(help?.hidden).toBe(false);
    expect(help === null ? [] : textsOf(help, 'p')).toEqual([
      'An account lets one person sign in to this server with their email address and a password that only they know.',
      'They choose the password themselves, by a setup link you send them. Make a new link for somebody who lost theirs or forgot their password.',
      'Switching an account off signs its person out and keeps them out. Switched on again, it takes the password it had.',
    ]);
  });

  it('shows of each account its name, its email address, whether it is on, whether its password is set and when the person last signed in', async () => {
    // Act
    await open(ada, grace, linus);

    // Assert
    expect(listed()).toEqual([
      'ada@example.com',
      'grace@example.com',
      'linus@example.com',
    ]);
    expect(textOf(entry('ada@example.com'))).toContain('Ada Example');
    expect(standing('ada@example.com')).toEqual(['On']);
    expect(textOf(entry('ada@example.com'))).toContain('Password set');
    expect(textOf(entry('ada@example.com'))).toContain(
      `Last signed in ${whenWords(ada.lastSignedInAt)}`
    );
    expect(textOf(entry('linus@example.com'))).toContain('Linus Example');
    expect(standing('linus@example.com')).toEqual(['Off']);
    expect(textOf(entry('linus@example.com'))).toContain('No password yet');
    expect(textOf(entry('linus@example.com'))).toContain('Never signed in');
  });

  it('names the actions of every account for its person, so that a screen reader tells them apart', async () => {
    // Act
    await open(ada, {...linus, on: true});

    // Assert
    expect(actionsOf('ada@example.com').getAttribute('aria-label')).toBe(
      'Actions for Ada Example'
    );
    expect(await offered('ada@example.com')).toEqual([
      'Make a setup link for Ada Example',
      'Switch off Ada Example',
    ]);
    expect(await offered('linus@example.com')).toEqual([
      'Make a setup link for Linus Example',
      'Switch off Linus Example',
    ]);
  });

  it('offers no way to switch off the account one is signed in with, and only to switch on one that is off', async () => {
    // Act
    await open(grace, linus);

    // Assert
    expect(await offered('grace@example.com')).toEqual([
      'Make a setup link for Grace Example',
    ]);
    expect(await offered('linus@example.com')).toEqual([
      'Switch on Linus Example',
    ]);
  });

  it('says why the list of accounts could not be loaded, and lists what the server gives on "Try again"', async () => {
    // Arrange
    await openWaiting();
    await listFails();
    const saidBefore = alerts();

    // Act
    await press(page, 'Try again');

    // Assert
    await listGiven(ada, grace);
    expect(saidBefore).toEqual([OTHER_PROBLEM]);
    expect(alerts()).toEqual([]);
    expect(listed()).toEqual(['ada@example.com', 'grace@example.com']);
  });

  it('says that nobody has an account yet and how to add the first person, with no table, where the server holds none', async () => {
    // Act
    await open();

    // Assert
    expect(textsOf(page(), 'p')).toEqual(
      expect.arrayContaining([
        'Nobody has an account yet',
        'Add the first person above.',
      ])
    );
    expect(page().querySelector('table')).toBeNull();
    expect(textsOf(page(), 'button')).toContain('Add a person');
  });

  it('refuses a list of accounts that does not say whether one is on, listing nobody', async () => {
    // Arrange
    const {on: _on, ...wrong} = ada;

    // Act
    await open(wrong);

    // Assert
    expect(alerts()).toEqual([NOT_UNDERSTOOD]);
    expect(listed()).toEqual([]);
  });

  it('says to a member who opens it, in the server’s words, that they may not, offering no way to add a person', async () => {
    // Arrange
    const reason = 'Only an administrator may see the accounts.';
    await openWaiting(MEMBER);

    // Act
    await opened.answer(LIST, {reason}, NOT_ALLOWED);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['People']);
    expect(alerts()).toEqual([reason]);
    expect(textsOf(page(), 'button')).not.toContain('Add a person');
  });

  it('shows the sign-in page where the sign-in of who opens it was ended', async () => {
    // Arrange
    await openWaiting();

    // Act
    await opened.answer(LIST, null, NOT_SIGNED_IN);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Sign in']);
  });
});

describe('adding a person', () => {
  it('asks in a dialog, with the focus in the field for the name', async () => {
    // Arrange
    await open(grace);

    // Act
    await press(page, 'Add a person');
    await dialogHasFocus();

    // Assert
    expect(textsOf(adds(), 'h2')).toEqual(['Add a person']);
    expect(document.activeElement).toBe(fieldLabelled(adds(), 'Name'));
  });

  it('adds nobody where Cancel is pressed, and gives the focus back to the button that asked', async () => {
    // Arrange
    await open(grace);
    await type('Ada Example', 'ada@example.com');

    // Act
    await press(adds, 'Cancel');

    // Assert
    await dialogGone();
    expect(document.activeElement).toBe(buttonSaying(page(), 'Add a person'));
    opened.server.expectNone(ADDING);
  });

  it('adds an account with the name and email address typed, says so, then lists it as the server now gives it', async () => {
    // Arrange
    await open(grace);
    await adaAsked();

    // Act
    const asked = opened.server.expectOne(ADDING);
    await done(() => {
      asked.flush(ADDED);
    });

    // Assert
    expect(asked.body).toEqual({
      name: 'Ada Example',
      email: 'ada@example.com',
    });
    await listGiven({...ada, passwordSet: false, lastSignedInAt: null}, grace);
    await dialogGone();
    expect(listed()).toEqual(['ada@example.com', 'grace@example.com']);
    expect(statuses()).toEqual(['Ada Example was added.']);
    expect(alerts()).toEqual([]);
  });

  it.each([
    [
      'whose name is 100 characters long and whose email address is 254',
      'n'.repeat(100),
      `${'a'.repeat(64)}@${'d'.repeat(61)}.${'d'.repeat(61)}.${'d'.repeat(61)}.com`,
      [100, 254],
    ],
    [
      'whose name of 100 characters a script counts as 200',
      '\u{20000}'.repeat(100),
      'ada@example.com',
      [200, 15],
    ],
  ])('adds an account %s', async (_kind, name, email, lengths) => {
    // Arrange
    await open(grace);
    await type(name, email);

    // Act
    await press(adds, 'Add a person');

    // Assert
    const asked = opened.server.expectOne(ADDING);
    expect([name.length, email.length]).toEqual(lengths);
    expect(asked.body).toEqual({name, email});
    expect(alerts()).toEqual([]);
  });

  it('takes the email address of a new person in a text field that asks for the keyboard for addresses, so that no browser refuses or rewrites accented letters', async () => {
    // Arrange
    await open(grace);

    // Act
    await press(page, 'Add a person');
    await dialogHasFocus();

    // Assert
    const field = fieldLabelled(adds(), 'Email address');
    expect(field.type).toBe('text');
    expect(field.getAttribute('inputmode')).toBe('email');
  });

  it.each([
    ['is empty', ''],
    ['is spaces alone', '   '],
    ['is 101 characters long', 'n'.repeat(101)],
  ])(
    'says "Give a name of 1 to 100 characters." by the Name field, describing it and marking it alone as invalid, where the name %s, keeping what was typed and sending no request',
    async (_kind, typed) => {
      // Arrange
      await open(grace);
      await type(typed, 'ada@example.com');

      // Act
      await press(adds, 'Add a person');

      // Assert
      const field = fieldLabelled(adds(), 'Name');
      expect(alerts()).toEqual(['Give a name of 1 to 100 characters.']);
      expect(descriptionOf(field)).toContain(
        'Give a name of 1 to 100 characters.'
      );
      expect(marks()).toEqual([true, false]);
      expect(field.value).toBe(typed);
      opened.server.expectNone(ADDING);
    }
  );

  it.each([
    ['is empty', ''],
    ['has no @', 'not-an-address'],
    ['has a zero-width space in it', 'ad\u200ba@example.com'],
    ['is 255 characters long', `${'a'.repeat(243)}@example.com`],
  ])(
    'says what an email address is by the Email address field, describing it and marking it alone as invalid, where the address %s, keeping what was typed and sending no request',
    async (_kind, typed) => {
      // Arrange
      const rule =
        'An email address is text, one @, text, with no space, and at most 254 characters.';
      await open(grace);
      await type('Ada Example', typed);

      // Act
      await press(adds, 'Add a person');

      // Assert
      const field = fieldLabelled(adds(), 'Email address');
      expect(alerts()).toEqual([rule]);
      expect(descriptionOf(field)).toContain(rule);
      expect(marks()).toEqual([false, true]);
      expect(field.value).toBe(typed);
      opened.server.expectNone(ADDING);
    }
  );

  it.each([
    ['as it was typed', 'ada@example.com'],
    ['typed in capital letters', 'ADA@Example.com'],
  ])(
    'says at the Email address field, marked as invalid, that an account has the address already, %s, and lists the accounts anew',
    async (_kind, typed) => {
      // Arrange
      await open(grace);
      await type('Ada Example', typed);
      await press(adds, 'Add a person');

      // Act
      await opened.answer(ADDING, {reason: TAKEN}, CONFLICT);

      // Assert
      await listGiven(ada, grace);
      expect(alerts()).toEqual([TAKEN]);
      expect(descriptionOf(fieldLabelled(adds(), 'Email address'))).toContain(
        TAKEN
      );
      expect(marks()).toEqual([false, true]);
      expect(listed()).toEqual(['ada@example.com', 'grace@example.com']);
    }
  );

  it('leaves the Email address field unmarked where the server keeps no more accounts, with status 409', async () => {
    // Arrange
    await open(grace);
    await adaAsked();

    // Act
    await opened.answer(ADDING, {reason: FULL}, CONFLICT);

    // Assert
    await listGiven(grace);
    expect(alerts()).toEqual([FULL]);
    expect(marks()).toEqual([false, false]);
    expect(descriptionOf(fieldLabelled(adds(), 'Email address'))).not.toContain(
      FULL
    );
  });

  it.each([
    [
      'the name, with status 400',
      REFUSED,
      'A name has 1 to 100 characters, and not spaces alone. No account was added.',
      0,
    ],
    [
      'the email address, with status 400',
      REFUSED,
      'That is not an email address of at most 254 characters. No account was added.',
      0,
    ],
    [
      'an email address an account has already, with status 409',
      CONFLICT,
      TAKEN,
      1,
    ],
    ['an account past the 1,000 it keeps, with status 409', CONFLICT, FULL, 1],
  ])(
    'says in the form, in the server’s words, why it refused %s, keeping what was typed and showing no setup link',
    async (_kind, status, reason, listsAsked) => {
      // Arrange
      await open(grace);
      await adaAsked();

      // Act
      await opened.answer(ADDING, {reason}, status);

      // Assert
      const lists = opened.server.match(LIST);
      await done(() => {
        for (const asked of lists) asked.flush({accounts: [grace]});
      });
      const {form} = buttonSaying(adds(), 'Add a person');
      expect(lists).toHaveLength(listsAsked);
      expect(alerts()).toEqual([reason]);
      expect(form === null ? [] : textsOf(form, '[role=alert]')).toEqual([
        reason,
      ]);
      expect(fieldLabelled(adds(), 'Name').value).toBe('Ada Example');
      expect(fieldLabelled(adds(), 'Email address').value).toBe(
        'ada@example.com'
      );
      expect(listed()).toEqual(['grace@example.com']);
      expect(labels()).not.toContain(LINK_LABEL);
    }
  );

  it('still says why a person was not added, beside the problem, where loading the list again failed, and moves the focus to the page’s heading once the dialog is closed', async () => {
    // Arrange
    await open(grace);
    await adaAsked();
    await opened.answer(ADDING, {reason: TAKEN}, CONFLICT);

    // Act
    await listFails();

    // Assert
    const saidWhileAdding = alerts();
    await press(adds, 'Cancel');
    await dialogGone();
    expect(saidWhileAdding).toEqual([OTHER_PROBLEM, TAKEN]);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(document.activeElement).toBe(heading());
  });

  it('sends one request to add an account where Add a person is clicked twice', async () => {
    // Arrange
    await open(grace);
    await adaAsked();

    // Act
    await press(adds, 'Add a person');

    // Assert
    expect(opened.server.match(ADDING)).toHaveLength(1);
  });

  it('stays open until the server has answered, so that its answer is seen', async () => {
    // Arrange
    await open(grace);
    await adaAsked();

    // Act
    await done(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})
      );
    });

    // Assert
    expect(dialogsOpen()).toBe(1);
    await opened.answer(ADDING, null, SERVER_FAILED);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });

  it('refuses an answer to adding an account that holds no secret, showing no setup link', async () => {
    // Arrange
    await open(grace);
    await adaAsked();

    // Act
    await opened.answer(ADDING, {id: 'a_1', expiresAt: EXPIRES});

    // Assert
    expect(alerts()).toEqual([NOT_UNDERSTOOD]);
    expect(labels()).not.toContain(LINK_LABEL);
  });

  it('shows the setup link of a new account in a field that cannot be changed and has the focus, saying it works once and for 72 hours', async () => {
    // Arrange
    await open(grace);
    await adaAsked();

    // Act
    await opened.answer(ADDING, ADDED);

    // Assert
    await listGiven(ada, grace);
    await dialogGone();
    const link = fieldLabelled(page(), LINK_LABEL);
    expect(link.value).toBe(linkTo(SECRET));
    expect(link.readOnly).toBe(true);
    expect(descriptionOf(link)).toBe(
      `It works once and for 72 hours, until ${whenWords(EXPIRES)}.`
    );
    expect(document.activeElement).toBe(link);
    expect(window.location.href).not.toContain(SECRET);
  });

  it('says that the account was added, and still shows its setup link, where only loading the list again failed', async () => {
    // Arrange
    await open(grace);
    await adaAsked();
    await opened.answer(ADDING, ADDED);

    // Act
    await listFails();

    // Assert
    expect(fieldLabelled(page(), LINK_LABEL).value).toBe(linkTo(SECRET));
    expect(alerts()).toEqual([ADDED_NOT_LOADED]);
  });
});

describe('a setup link', () => {
  it('takes the focus once it is made', async () => {
    // Arrange
    await open(ada, grace);

    // Act
    await linkMadeForAda();

    // Assert
    expect(document.activeElement).toBe(fieldLabelled(page(), LINK_LABEL));
  });

  it('is shown no more once the page was left and opened again', async () => {
    // Arrange
    await open(ada, grace);
    await linkMadeForAda();
    const labelsBefore = labels();
    await opened.go('/change-password');

    // Act
    await opened.go('/people');

    // Assert
    await listGiven(ada, grace);
    const values = [...page().querySelectorAll('input')].map(
      field => field.value
    );
    expect(labelsBefore).toContain(LINK_LABEL);
    expect(labels()).not.toContain(LINK_LABEL);
    expect(values).toEqual([]);
    expect(page().innerHTML).not.toContain(SECRET);
  });

  it('is put on the clipboard when Copy is pressed, which a status says', async () => {
    // Arrange
    const copies = clipboardThat('copies');
    await open(ada, grace);
    await linkMadeForAda();

    // Act
    await press(page, 'Copy');

    // Assert
    expect(copies).toEqual([linkTo(SECRET)]);
    expect(statuses()).toEqual(['The link is copied.']);
  });

  it('is said not to be copied, and what to do, where the browser refuses to copy it', async () => {
    // Arrange
    clipboardThat('refuses');
    await open(ada, grace);
    await linkMadeForAda();

    // Act
    await press(page, 'Copy');

    // Assert
    expect(alerts()).toEqual([
      'The link could not be copied. Select it and copy it yourself.',
    ]);
    expect(statuses()).toEqual([]);
  });

  it('is said again to be copied when Copy is pressed a second time, so that a screen reader reads it again', async () => {
    // Arrange
    clipboardThat('copies');
    await open(ada, grace);
    await linkMadeForAda();
    await press(page, 'Copy');
    const saidAnew: string[] = [];
    // A screen reader reads a status again only where what stands in it is written anew.
    const reader = new MutationObserver(changes => {
      for (const {target} of changes) saidAnew.push(target.textContent ?? '');
    });
    for (const region of page().querySelectorAll('[role=status]')) {
      reader.observe(region, {
        characterData: true,
        childList: true,
        subtree: true,
      });
    }

    // Act
    await press(page, 'Copy');

    // Assert
    reader.disconnect();
    expect(saidAnew.map(text => text.trim())).toContain('The link is copied.');
    expect(statuses()).toEqual(['The link is copied.']);
  });

  it('takes the place of the one shown before', async () => {
    // Arrange
    await open(ada, grace);
    await linkMadeForAda();

    // Act
    await linkMadeForAda(ANOTHER_SECRET);

    // Assert
    const links = [...page().querySelectorAll('input')].map(
      field => field.value
    );
    expect(labels()).toContain(LINK_LABEL);
    expect(links).toEqual([linkTo(ANOTHER_SECRET)]);
  });

  it.each([
    [
      'the account was switched off meanwhile, with status 409',
      IS_OFF,
      CONFLICT,
      [{...ada, on: false}, grace],
      ['ada@example.com', 'grace@example.com'],
    ],
    [
      'the server does not hold the account, with status 404',
      NOT_HELD,
      NOT_FOUND,
      [grace],
      ['grace@example.com'],
    ],
  ])(
    'is not shown where %s: the page says why in the server’s words, and asks for the list again',
    async (_kind, reason, status, accounts, emails) => {
      // Arrange
      await open(ada, grace);
      await act('Make a setup link', 'ada@example.com');

      // Act
      await opened.answer(LINK_FOR_ADA, {reason}, status);

      // Assert
      await listGiven(...accounts);
      expect(listed()).toEqual(emails);
      expect(alerts()).toEqual([reason]);
      expect(labels()).not.toContain(LINK_LABEL);
    }
  );

  it('is refused in the row of its account', async () => {
    // Arrange
    await open(ada, grace);
    await act('Make a setup link', 'ada@example.com');

    // Act
    await opened.answer(LINK_FOR_ADA, null, SERVER_FAILED);

    // Assert
    expect(textsOf(entry('ada@example.com'), '[role=alert]')).toEqual([
      OTHER_PROBLEM,
    ]);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });

  it('leaves the focus on the button of the account where none was made since it was switched off meanwhile, with status 409', async () => {
    // Arrange
    await open(ada, grace);
    await act('Make a setup link', 'ada@example.com');

    // Act
    await opened.answer(LINK_FOR_ADA, {reason: IS_OFF}, CONFLICT);

    // Assert
    await listGiven({...ada, on: false}, grace);
    expect(document.activeElement).toBe(actionsOf('ada@example.com'));
  });

  it('moves the focus to the page’s heading where none was made since the server does not hold the account, with status 404', async () => {
    // Arrange
    await open(ada, grace);
    const pressed = actionsOf('ada@example.com');
    await act('Make a setup link', 'ada@example.com');

    // Act
    await opened.answer(LINK_FOR_ADA, {reason: NOT_HELD}, NOT_FOUND);

    // Assert
    await listGiven(grace);
    expect(pressed.isConnected).toBe(false);
    expect(document.activeElement).toBe(heading());
  });

  it.each([
    ['the account is off, with status 409', IS_OFF, CONFLICT],
    [
      'the server does not hold the account, with status 404',
      NOT_HELD,
      NOT_FOUND,
    ],
  ])(
    'is still said why not to be made, beside the problem, where %s, and loading the list again failed',
    async (_kind, reason, status) => {
      // Arrange
      await open(ada, grace);
      await act('Make a setup link', 'ada@example.com');
      await opened.answer(LINK_FOR_ADA, {reason}, status);

      // Act
      await listFails();

      // Assert
      expect(alerts()).toEqual([reason, OTHER_PROBLEM]);
    }
  );

  it('is asked for once where Make a setup link is chosen twice', async () => {
    // Arrange
    await open(ada, grace);
    await act('Make a setup link', 'ada@example.com');

    // Act
    await act('Make a setup link', 'ada@example.com');

    // Assert
    expect(opened.server.match(LINK_FOR_ADA)).toHaveLength(1);
  });
});

describe('switching an account off and on', () => {
  it('asks before an account is switched off, saying what that ends, with the focus on Cancel, and sends nothing yet', async () => {
    // Arrange
    const ends =
      'Ada Example will be signed out everywhere, and cannot sign in until the account is switched on again. A setup link made for the account stops working, and so does every unused one its owner made for others.';
    await open(ada, grace);

    // Act
    await switchOffAsked();

    // Assert
    expect(textsOf(asks(), 'h2')).toEqual([
      'Switch off the account of Ada Example?',
    ]);
    expect(descriptionOf(asks())).toBe(ends);
    expect(textsOf(asks(), 'button')).toEqual(['Cancel', 'Switch off']);
    // The name is running text, and not set as an identifier.
    expect(textsOf(asks(), '.font-mono')).toEqual([]);
    expect(document.activeElement).toBe(buttonSaying(asks(), 'Cancel'));
    opened.server.expectNone(ADA_OFF);
  });

  it('switches nothing off where Cancel is pressed, and gives the focus back to the button that asked', async () => {
    // Arrange
    await open(ada, grace);
    await switchOffAsked();

    // Act
    await press(asks, 'Cancel');

    // Assert
    await dialogGone();
    expect(standing('ada@example.com')).toEqual(['On']);
    expect(document.activeElement).toBe(actionsOf('ada@example.com'));
    opened.server.expectNone(ADA_OFF);
  });

  it('switches the account off once it is confirmed, shows it as off, offers to switch it on, and leaves the focus on its button', async () => {
    // Arrange
    await open(ada, grace);
    await switchOffAsked();

    // Act
    await press(asks, 'Switch off');

    // Assert
    await opened.answer(ADA_OFF, null, NO_CONTENT);
    await listGiven({...ada, on: false}, grace);
    await dialogGone();
    expect(document.activeElement).toBe(actionsOf('ada@example.com'));
    expect(statuses()).toEqual(['Ada Example was switched off.']);
    expect(standing('ada@example.com')).toEqual(['Off']);
    expect(await offered('ada@example.com')).toEqual(['Switch on Ada Example']);
  });

  it('shows the setup link of an account no more once that account is switched off', async () => {
    // Arrange
    await open(ada, grace);
    await linkMadeForAda();
    const labelsBefore = labels();
    await switchOffAsked();
    await press(asks, 'Switch off');

    // Act
    await opened.answer(ADA_OFF, null, NO_CONTENT);

    // Assert
    await listGiven({...ada, on: false}, grace);
    expect(labelsBefore).toContain(LINK_LABEL);
    expect(labels()).not.toContain(LINK_LABEL);
  });

  it('shows in the end a list asked for after the second change, where an account is switched off while the list is loading again after another change', async () => {
    // Arrange
    await open(ada, linus);
    await linusSwitchedOn();
    const first = opened.server.expectOne(LIST);
    await switchOffAsked();
    await press(asks, 'Switch off');
    await opened.answer(ADA_OFF, null, NO_CONTENT);

    // Act
    await done(() => {
      first.flush({accounts: [ada, {...linus, on: true}]});
    });

    // Assert
    await listGiven({...ada, on: false}, {...linus, on: true});
    expect(standing('ada@example.com')).toEqual(['Off']);
    expect(standing('linus@example.com')).toEqual(['On']);
  });

  it.each([
    [
      'the server refuses it as one’s own, in the server’s words',
      {reason: ONES_OWN},
      CONFLICT,
      ONES_OWN,
      1,
    ],
    ['the server fails', null, SERVER_FAILED, OTHER_PROBLEM, 0],
  ])(
    'says why an account was not switched off, still showing it as on, where %s',
    async (_kind, answer, status, says, listsAsked) => {
      // Arrange
      await open(ada, grace);
      await switchOffAsked();
      await press(asks, 'Switch off');

      // Act
      await opened.answer(ADA_OFF, answer, status);

      // Assert
      const lists = opened.server.match(LIST);
      await done(() => {
        for (const asked of lists) asked.flush({accounts: [ada, grace]});
      });
      expect(lists).toHaveLength(listsAsked);
      expect(alerts()).toEqual([says]);
      expect(standing('ada@example.com')).toEqual(['On']);
    }
  );

  it('leaves the focus on the button of the account where it was not switched off since one is signed in with it by now, with status 409', async () => {
    // Arrange
    await open(ada, linus);
    await switchOffAsked();
    await press(asks, 'Switch off');

    // Act
    await opened.answer(ADA_OFF, {reason: ONES_OWN}, CONFLICT);

    // Assert
    await listGiven({...ada, own: true}, linus);
    expect(document.activeElement).toBe(actionsOf('ada@example.com'));
    expect(await offered('ada@example.com')).toEqual([
      'Make a setup link for Ada Example',
    ]);
  });

  it('switches an account on again without asking first, then shows it as on', async () => {
    // Arrange
    await open(grace, linus);

    // Act
    await act('Switch on', 'linus@example.com');

    // Assert
    expect(dialogsOpen()).toBe(0);
    await opened.answer(LINUS_ON, null, NO_CONTENT);
    await listGiven(grace, {...linus, on: true});
    expect(standing('linus@example.com')).toEqual(['On']);
    expect(statuses()).toEqual(['Linus Example was switched on.']);
  });

  it('sends one request to switch an account on where Switch on is chosen twice', async () => {
    // Arrange
    await open(grace, linus);
    await act('Switch on', 'linus@example.com');

    // Act
    await act('Switch on', 'linus@example.com');

    // Assert
    expect(opened.server.match(LINUS_ON)).toHaveLength(1);
  });

  it('says that the account was switched, moving the focus to the page’s heading, where only loading the list again failed', async () => {
    // Arrange
    await open(grace, linus);
    await linusSwitchedOn();

    // Act
    await listFails();

    // Assert
    expect(alerts()).toEqual([SWITCHED_NOT_LOADED]);
    expect(document.activeElement).toBe(heading());
  });

  it('leaves the focus on "Try again" where loading the list again failed, and trying again fails too', async () => {
    // Arrange
    await open(grace, linus);
    await linusSwitchedOn();
    await listFails();
    const tryAgain = buttonSaying(page(), 'Try again');
    tryAgain.focus();

    // Act
    await done(() => {
      tryAgain.click();
    });

    // Assert
    await listFails();
    expect(document.activeElement).toBe(buttonSaying(page(), 'Try again'));
  });
});

describe('the dialog that asks before an account is switched off, while the list loads again', () => {
  /** Has the dialog ask about `ada` while the list is on its way after another change. */
  async function askedMeanwhile(): Promise<void> {
    await open(ada, linus);
    await linusSwitchedOn();
    await switchOffAsked();
  }

  it('keeps the focus where the list fails to load', async () => {
    // Arrange
    await askedMeanwhile();

    // Act
    await listFails();

    // Assert
    expect(alerts()).toEqual([SWITCHED_NOT_LOADED]);
    expect(document.activeElement).toBe(buttonSaying(asks(), 'Cancel'));
  });

  it('has the page say again, once it is cancelled, that the list could not be loaded, the focus on the page’s heading', async () => {
    // Arrange
    await askedMeanwhile();
    await listFails();
    const saidWhileAsking = page().querySelector('[role=alert]');

    // Act
    await press(asks, 'Cancel');

    // Assert
    expect(saidWhileAsking?.textContent).toBe(SWITCHED_NOT_LOADED);
    expect(saidWhileAsking?.isConnected).toBe(false);
    await dialogGone();
    expect(alerts()).toEqual([SWITCHED_NOT_LOADED]);
    expect(document.activeElement).toBe(heading());
  });

  it('switches nothing off, and says so, where Switch off is pressed after the list failed to load', async () => {
    // Arrange
    await askedMeanwhile();
    await listFails();

    // Act
    await press(asks, 'Switch off');

    // Assert
    await dialogGone();
    expect(alerts()).toEqual([
      'Ada Example was not switched off: the list could not be loaded again.',
      SWITCHED_NOT_LOADED,
    ]);
    expect(document.activeElement).toBe(heading());
    opened.server.expectNone(ADA_OFF);
  });

  it('gives the focus to the button of the account once it is cancelled, where one is signed in with it by now', async () => {
    // Arrange
    await askedMeanwhile();
    await listGiven({...ada, own: true}, {...linus, on: true});

    // Act
    await press(asks, 'Cancel');

    // Assert
    await dialogGone();
    expect(document.activeElement).toBe(actionsOf('ada@example.com'));
  });
});

describe('the People page, by keyboard', () => {
  const problemsIn = async (within: HTMLElement): Promise<string[]> => {
    const report = await axe.run(within, {
      rules: {'color-contrast': {enabled: false}},
    });
    await settled();
    return report.violations.map(violation => violation.id);
  };

  it('can be used, a setup link shown', async () => {
    // Arrange
    await open(ada, grace, linus);
    await linkMadeForAda();

    // Act
    const problems = await problemsIn(page());

    // Assert
    const controls = controlsIn(page());
    expect(problems).toEqual([]);
    expect(controls).toContain(fieldLabelled(page(), LINK_LABEL));
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('can be used while the dialog asks before an account is switched off', async () => {
    // Arrange
    await open(ada, grace);
    await switchOffAsked();

    // Act
    const problems = await problemsIn(asks());

    // Assert
    const buttons = [...asks().querySelectorAll('button')];
    expect(problems).toEqual([]);
    expect(buttons.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('can be used while a person is added', async () => {
    // Arrange
    await open(ada, grace);
    await press(page, 'Add a person');
    await dialogHasFocus();

    // Act
    const problems = await problemsIn(adds());

    // Assert
    const controls = controlsIn(adds());
    expect(problems).toEqual([]);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});
