import {InteractivityChecker} from '@angular/cdk/a11y';
import {DATE_PIPE_DEFAULT_OPTIONS, Location} from '@angular/common';
import {
  HttpResponse,
  provideHttpClient,
  withInterceptors,
  type HttpInterceptorFn,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import {Injectable} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {MATERIAL_ANIMATIONS} from '@angular/material/core';
import {provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import axe from 'axe-core';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  buttonSaying,
  controlsIn,
  descriptionOf,
  fieldLabelled,
  nameOf,
  textOf,
  textsOf,
  typeInto,
} from '../testing/page_parts.js';
import {DATE_FORMAT} from './app.js';
import {ClubhouseApi} from './clubhouse_api.js';
import {routes} from './routes.js';

const ACCOUNTS = '/api/accounts';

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

/** Two made-up secrets of setup links, as long as the server's are. */
const SECRET = 'A'.repeat(43);
const ANOTHER_SECRET = 'B'.repeat(43);
const EXPIRES = '2026-03-04T11:00:00.000Z';

/** What a server that takes keys answers `GET /api/session` with once an administrator signed in with an account. */
const ADMINISTRATOR = {
  way: 'keys',
  caller: {role: 'administrator', name: 'Grace Example', account: true},
};

/** What a server that takes keys answers `GET /api/session` with once a member signed in with an account. */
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

let harness: RouterTestingHarness;
let server: HttpTestingController;
/** What the server says of how to sign in and who is signed in; a test sets it before the page asks. */
let session: object;

/** Answers the open address that says who is signed in, whenever a page asks it; every other request waits for the test. */
const sayingWhoIsSignedIn: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' && request.url === '/api/session'
    ? of(new HttpResponse({status: 200, body: session}))
    : next(request);

/** Takes every element as laid out, which jsdom lays none of, so that the dialog can tell which of its controls takes the focus. */
@Injectable()
class EveryElementLaidOut extends InteractivityChecker {
  override isVisible(): boolean {
    return true;
  }
}

beforeEach(async () => {
  // A test that failed with a request still open leaves its page set up; the next one starts without it.
  TestBed.resetTestingModule();
  session = ADMINISTRATOR;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sayingWhoIsSignedIn])),
      provideHttpClientTesting(),
      provideRouter(routes),
      // The dialog opens and closes at once, with no animation to wait for.
      {provide: MATERIAL_ANIMATIONS, useValue: {animationsDisabled: true}},
      {provide: InteractivityChecker, useClass: EveryElementLaidOut},
      // The app's own format, in UTC so that a time reads the same on every machine.
      {
        provide: DATE_PIPE_DEFAULT_OPTIONS,
        useValue: {dateFormat: DATE_FORMAT, timezone: 'UTC'},
      },
    ],
  });
  server = TestBed.inject(HttpTestingController);
  harness = await RouterTestingHarness.create();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(document, 'execCommand');
  server.verify();
});

function page(): HTMLElement {
  const shown = harness.routeNativeElement;
  if (shown === null) throw new Error('No page is shown.');
  return shown;
}

/** Lets an answer reach the page, and what the page then does by itself happen. */
async function drained(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await harness.fixture.whenStable();
  harness.detectChanges();
}

const headings = (): string[] => textsOf(page(), 'h1');

/** Opens the People page, as the page's frame does once it has asked who is signed in, and leaves its request for the list waiting. */
async function opened(): Promise<TestRequest> {
  await TestBed.inject(ClubhouseApi).session();
  await harness.navigateByUrl('/people');
  const [heading] = headings();
  if (heading !== 'People') {
    throw new Error(`"/people" shows the page headed "${heading ?? ''}".`);
  }
  return askedForTheList();
}

/** Opens the People page and answers its one request, for the list of accounts. */
async function open(
  answer: object | null,
  status?: {status: number; statusText: string}
): Promise<void> {
  const asked = await opened();
  asked.flush(answer, status);
  await drained();
}

/** The request the page makes by itself for the list of accounts, once it has made it. */
const askedForTheList = (): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'GET', url: ACCOUNTS}));

/** Draws what the page now says while a request it made still waits. */
async function drawnWhileWaiting(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  harness.detectChanges();
}

/** Answers with `accounts` each request for the list that the page has made and nothing has answered yet. */
async function listGivenWhereAsked(accounts: object[]): Promise<void> {
  for (const asked of server.match({method: 'GET', url: ACCOUNTS})) {
    asked.flush({accounts});
  }
  await drained();
}

/** The request that changes something at `address`, once the page has made it. */
const askedToChange = (address: string): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'POST', url: address}));

function type(name: string, text: string): void {
  typeInto(page(), name, text);
  harness.detectChanges();
}

/** Types a name and an email address in the form that adds a person. */
function typeAda(): void {
  type('Name', 'Ada Example');
  type('Email address', 'ada@example.com');
}

const alerts = (): string[] => textsOf(page(), '[role=alert]');
const statuses = (): string[] => textsOf(page(), '[role=status]');

/** What each field on the page is labelled, in order. */
const labels = (): string[] => textsOf(page(), 'label');

/** Each account's entry in the list, in order: a row of a table or an item of a list that holds an email address. */
const entries = (): HTMLElement[] =>
  [...page().querySelectorAll<HTMLElement>('tr, li')].filter(found =>
    found.textContent.includes('@example.com')
  );

/** The email address of each account listed, in order. */
const listed = (): string[] =>
  entries().map(entry => /\w+@example\.com/.exec(textOf(entry))?.[0] ?? '');

/** The entry of the account with the address `email`. */
function entry(email: string): HTMLElement {
  const found = entries().find(candidate =>
    candidate.textContent.includes(email)
  );
  if (found === undefined) throw new Error(`No account of ${email} is listed.`);
  return found;
}

/** Which of "On" and "Off" the entry of `email` says, as words of their own and not as part of a button's. */
const standing = (email: string): string[] =>
  textOf(entry(email)).match(/\b(?:On|Off)\b/g) ?? [];

/** What each button in the entry of `email` is named to assistive technology, in order. */
const buttonsOf = (email: string): string[] =>
  [...entry(email).querySelectorAll('button')].map(nameOf);

/** The button in the entry of `email` whose name to assistive technology starts with `action`. */
function buttonFor(action: string, email: string): HTMLButtonElement {
  const found = [...entry(email).querySelectorAll('button')].find(candidate =>
    nameOf(candidate).startsWith(action)
  );
  if (found === undefined) {
    throw new Error(`No button of ${email} is named "${action}".`);
  }
  return found;
}

/** The dialog that asks before an account is switched off, where one is open. It is shown over the page, outside it. */
const dialog = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[role=alertdialog]');

function openDialog(): HTMLElement {
  const found = dialog();
  if (found === null) throw new Error('No dialog asks.');
  return found;
}

/** Presses "Switch off" of the account with the address `email`, and lets the dialog it asks in open. */
async function switchOffAsked(email: string): Promise<void> {
  const pressed = buttonFor('Switch off', email);
  pressed.focus();
  pressed.click();
  harness.detectChanges();
  await vi.waitFor(openDialog);
  // The dialog takes the focus a task after it is drawn.
  await new Promise(resolve => setTimeout(resolve, 0));
  harness.detectChanges();
}

/** Switches the account of `linus` on, and leaves the request for the list that follows it waiting. */
async function linusSwitchedOn(): Promise<TestRequest> {
  buttonFor('Switch on', 'linus@example.com').click();
  const asked = await askedToChange(`${ACCOUNTS}/a_3/on`);
  asked.flush(null, NO_CONTENT);
  const again = await askedForTheList();
  await drawnWhileWaiting();
  return again;
}

/** Makes a setup link for the account of `ada`, which the page then shows. */
async function linkMadeForAda(): Promise<void> {
  buttonFor('Make a setup link', 'ada@example.com').click();
  const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);
  asked.flush({secret: SECRET, expiresAt: EXPIRES});
  await drained();
}

/** Every text the page puts on the clipboard from now on, by either way a browser offers; jsdom has neither. */
function recordedCopies(): string[] {
  const copies: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: (text: string): Promise<void> => {
        copies.push(text);
        return Promise.resolve();
      },
    },
  });
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: (command: string): boolean => {
      // A browser copies what is selected, which jsdom gives no focus with it.
      const selected = [
        ...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
          'input, textarea'
        ),
      ].find(
        field =>
          field.value !== '' &&
          field.selectionStart === 0 &&
          field.selectionEnd === field.value.length
      );
      if (command !== 'copy' || selected === undefined) return false;
      copies.push(selected.value);
      return true;
    },
  });
  return copies;
}

describe('the People page', () => {
  it('shows of each account its name, its email address, whether it is on, whether its password is set and when the person last signed in', async () => {
    // Arrange
    const list = {accounts: [ada, grace, linus]};

    // Act
    await open(list);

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
      'Last signed in 28 Feb 2026, 09:30 GMT+0'
    );
    expect(textOf(entry('linus@example.com'))).toContain('Linus Example');
    expect(standing('linus@example.com')).toEqual(['Off']);
    expect(textOf(entry('linus@example.com'))).toContain('No password yet');
    expect(textOf(entry('linus@example.com'))).toContain('Never signed in');
  });

  it('adds an account with the name and email address typed, then lists it as the server now gives it', async () => {
    // Arrange
    const added = {...ada, passwordSet: false, lastSignedInAt: null};
    await open({accounts: [grace]});
    typeAda();

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    const asked = await askedToChange(ACCOUNTS);
    expect(asked.request.body).toEqual({
      name: 'Ada Example',
      email: 'ada@example.com',
    });
    asked.flush({id: 'a_1', secret: SECRET, expiresAt: EXPIRES});
    const again = await askedForTheList();
    again.flush({accounts: [added, grace]});
    await drained();
    expect(listed()).toEqual(['ada@example.com', 'grace@example.com']);
    expect(alerts()).toEqual([]);
  });

  it('adds an account whose name is 100 characters long and whose email address is 254', async () => {
    // Arrange
    const name = 'n'.repeat(100);
    const label = 'd'.repeat(61);
    const email = `${'a'.repeat(64)}@${label}.${label}.${label}.com`;
    await open({accounts: [grace]});
    type('Name', name);
    type('Email address', email);

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    const asked = await askedToChange(ACCOUNTS);
    expect(email).toHaveLength(254);
    expect(asked.request.body).toEqual({name, email});
    asked.flush({id: 'a_1', secret: SECRET, expiresAt: EXPIRES});
    const again = await askedForTheList();
    again.flush({accounts: [grace]});
    await drained();
    expect(alerts()).toEqual([]);
  });

  it('takes the email address of a new person in a text field that asks for the keyboard for addresses, so that no browser refuses or rewrites accented letters', async () => {
    // Arrange, Act
    await open({accounts: [grace]});

    // Assert
    const field = fieldLabelled(page(), 'Email address');
    expect(field.type).toBe('text');
    expect(field.getAttribute('inputmode')).toBe('email');
  });

  it('takes a name of 100 characters that a script counts as 200', async () => {
    // Arrange
    const name = '\u{20000}'.repeat(100);
    await open({accounts: [grace]});
    type('Name', name);
    type('Email address', 'ada@example.com');

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    const asked = await askedToChange(ACCOUNTS);
    expect(name).toHaveLength(200);
    expect(asked.request.body).toEqual({name, email: 'ada@example.com'});
    asked.flush({id: 'a_1', secret: SECRET, expiresAt: EXPIRES});
    const again = await askedForTheList();
    again.flush({accounts: [ada, grace]});
    await drained();
  });

  it.each([
    ['is empty', ''],
    ['is spaces alone', '   '],
    ['is 101 characters long', 'n'.repeat(101)],
  ])(
    'says "Give a name of 1 to 100 characters." by the Name field, describing it, where the name %s, keeping what was typed and sending no request',
    async (_kind, typed) => {
      // Arrange
      await open({accounts: [grace]});
      type('Name', typed);
      type('Email address', 'ada@example.com');

      // Act
      buttonSaying(page(), 'Add a person').click();

      // Assert
      await drawnWhileWaiting();
      const asked = server.match({method: 'POST', url: ACCOUNTS});
      const field = fieldLabelled(page(), 'Name');
      expect(alerts()).toEqual(['Give a name of 1 to 100 characters.']);
      expect(descriptionOf(field)).toContain(
        'Give a name of 1 to 100 characters.'
      );
      expect(field.value).toBe(typed);
      expect(asked).toHaveLength(0);
    }
  );

  it('marks the Name field alone as invalid where the name is 101 characters long', async () => {
    // Arrange
    await open({accounts: [grace]});
    type('Name', 'n'.repeat(101));
    type('Email address', 'ada@example.com');

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    await drained();
    const marks = ['Name', 'Email address'].map(name =>
      fieldLabelled(page(), name).getAttribute('aria-invalid')
    );
    expect(marks).toEqual(['true', 'false']);
  });

  it.each([
    ['is empty', ''],
    ['has no @', 'not-an-address'],
    ['has a zero-width space in it', 'ad\u200ba@example.com'],
    ['is 255 characters long', `${'a'.repeat(243)}@example.com`],
  ])(
    'says "An email address is text, one @, text, with no space, and at most 254 characters." by the Email address field, describing it, where the address %s, keeping what was typed and sending no request',
    async (_kind, typed) => {
      // Arrange
      await open({accounts: [grace]});
      type('Name', 'Ada Example');
      type('Email address', typed);

      // Act
      buttonSaying(page(), 'Add a person').click();

      // Assert
      await drawnWhileWaiting();
      const asked = server.match({method: 'POST', url: ACCOUNTS});
      const field = fieldLabelled(page(), 'Email address');
      expect(alerts()).toEqual([
        'An email address is text, one @, text, with no space, and at most 254 characters.',
      ]);
      expect(descriptionOf(field)).toContain(
        'An email address is text, one @, text, with no space, and at most 254 characters.'
      );
      expect(field.value).toBe(typed);
      expect(asked).toHaveLength(0);
    }
  );

  it('marks the Email address field alone as invalid, described by what is wrong with it, where the address has no @, sending no request', async () => {
    // Arrange
    await open({accounts: [grace]});
    type('Name', 'Ada Example');
    type('Email address', 'not-an-address');

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    await drawnWhileWaiting();
    const asked = server.match({method: 'POST', url: ACCOUNTS});
    const marks = ['Name', 'Email address'].map(name =>
      fieldLabelled(page(), name).getAttribute('aria-invalid')
    );
    expect(marks).toEqual(['false', 'true']);
    expect(alerts()).toHaveLength(1);
    expect(descriptionOf(fieldLabelled(page(), 'Email address'))).toContain(
      alerts()[0]
    );
    expect(asked).toHaveLength(0);
  });

  it('says at the Email address field, marked as invalid, that an account has the address already', async () => {
    // Arrange
    const reason =
      'An account has this email address already. No account was added.';
    await open({accounts: [grace]});
    typeAda();

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    const asked = await askedToChange(ACCOUNTS);
    asked.flush({reason}, CONFLICT);
    await drawnWhileWaiting();
    await listGivenWhereAsked([ada, grace]);
    const field = fieldLabelled(page(), 'Email address');
    expect(alerts()).toEqual([reason]);
    expect(descriptionOf(field)).toContain(reason);
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('marks the Email address field as invalid where the address typed in capital letters is one an account has already', async () => {
    // Arrange
    const reason =
      'An account has this email address already. No account was added.';
    await open({accounts: [grace]});
    type('Name', 'Ada Example');
    type('Email address', 'ADA@Example.com');

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    const asked = await askedToChange(ACCOUNTS);
    asked.flush({reason}, CONFLICT);
    const again = await askedForTheList();
    again.flush({accounts: [ada, grace]});
    await drained();
    const field = fieldLabelled(page(), 'Email address');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(descriptionOf(field)).toContain(reason);
  });

  it('leaves the Email address field unmarked where the server keeps no more accounts, with status 409', async () => {
    // Arrange
    const reason =
      'The server keeps at most 1,000 accounts, and has them. No account was added.';
    await open({accounts: [grace]});
    typeAda();

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    const asked = await askedToChange(ACCOUNTS);
    asked.flush({reason}, CONFLICT);
    const again = await askedForTheList();
    again.flush({accounts: [grace]});
    await drained();
    const field = fieldLabelled(page(), 'Email address');
    expect(alerts()).toEqual([reason]);
    expect(field.getAttribute('aria-invalid')).toBe('false');
    expect(descriptionOf(field)).not.toContain(reason);
  });

  it('shows the setup link of a new account in a field that cannot be changed, saying it works once and for 72 hours', async () => {
    // Arrange
    await open({accounts: [grace]});
    typeAda();

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    const asked = await askedToChange(ACCOUNTS);
    asked.flush({id: 'a_1', secret: SECRET, expiresAt: EXPIRES});
    const again = await askedForTheList();
    again.flush({accounts: [ada, grace]});
    await drained();
    const link = fieldLabelled(page(), 'Setup link for Ada Example');
    expect(link.value).toBe(`${location.origin}/set-password#${SECRET}`);
    expect(link.readOnly).toBe(true);
    expect(textOf(page())).toMatch(/\bonce\b/);
    expect(textOf(page())).toContain('72 hours');
    expect(TestBed.inject(Location).path(true)).toBe('/people');
  });

  it('still shows the setup link of a new account where loading the list again fails', async () => {
    // Arrange
    await open({accounts: [grace]});
    typeAda();
    buttonSaying(page(), 'Add a person').click();
    const asked = await askedToChange(ACCOUNTS);
    asked.flush({id: 'a_1', secret: SECRET, expiresAt: EXPIRES});
    const again = await askedForTheList();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(fieldLabelled(page(), 'Setup link for Ada Example').value).toBe(
      `${location.origin}/set-password#${SECRET}`
    );
    expect(alerts()).toHaveLength(1);
  });

  it('says that the account was added where only loading the list again failed', async () => {
    // Arrange
    await open({accounts: [grace]});
    typeAda();
    buttonSaying(page(), 'Add a person').click();
    const asked = await askedToChange(ACCOUNTS);
    asked.flush({id: 'a_1', secret: SECRET, expiresAt: EXPIRES});
    const again = await askedForTheList();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([
      'The account was added, but the list could not be loaded again.',
    ]);
  });

  it('moves the focus to a new setup link', async () => {
    // Arrange
    await open({accounts: [ada, grace]});
    const pressed = buttonFor('Make a setup link', 'ada@example.com');
    pressed.focus();

    // Act
    pressed.click();

    // Assert
    const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);
    asked.flush({secret: SECRET, expiresAt: EXPIRES});
    await drained();
    expect(document.activeElement).toBe(
      fieldLabelled(page(), 'Setup link for Ada Example')
    );
  });

  it('shows a setup link no more once the page was left and opened again', async () => {
    // Arrange
    await open({accounts: [ada, grace]});
    buttonFor('Make a setup link', 'ada@example.com').click();
    const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);
    asked.flush({secret: SECRET, expiresAt: EXPIRES});
    await drained();
    const labelsBefore = labels();
    await harness.navigateByUrl('/runs');
    server.expectOne('/api/runs').flush({runs: [], next: null});
    await drained();

    // Act
    await open({accounts: [ada, grace]});

    // Assert
    const values = [...page().querySelectorAll('input')].map(
      field => field.value
    );
    expect(labelsBefore).toContain('Setup link for Ada Example');
    expect(labels()).not.toContain('Setup link for Ada Example');
    expect(values.filter(value => value.includes(SECRET))).toEqual([]);
    expect(page().innerHTML).not.toContain(SECRET);
  });

  it('puts the setup link on the clipboard when Copy is pressed', async () => {
    // Arrange
    const copies = recordedCopies();
    await open({accounts: [ada, grace]});
    buttonFor('Make a setup link', 'ada@example.com').click();
    const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);
    asked.flush({secret: SECRET, expiresAt: EXPIRES});
    await drained();

    // Act
    buttonSaying(page(), 'Copy').click();

    // Assert
    await drained();
    expect(copies).toEqual([`${location.origin}/set-password#${SECRET}`]);
  });

  it('says as a status that the link is copied when Copy is pressed', async () => {
    // Arrange
    recordedCopies();
    await open({accounts: [ada, grace]});
    await linkMadeForAda();

    // Act
    buttonSaying(page(), 'Copy').click();

    // Assert
    await drained();
    expect(statuses()).toEqual(['The link is copied.']);
  });

  it('says as a status that the link could not be copied, and what to do, where the browser refuses to copy it', async () => {
    // Arrange
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: () => false,
    });
    await open({accounts: [ada, grace]});
    await linkMadeForAda();

    // Act
    buttonSaying(page(), 'Copy').click();

    // Assert
    await drained();
    expect(statuses()).toEqual([
      'The link could not be copied. Select it and copy it yourself.',
    ]);
  });

  it('says again that the link is copied when Copy is pressed a second time, so that a screen reader reads it again', async () => {
    // Arrange
    recordedCopies();
    await open({accounts: [ada, grace]});
    await linkMadeForAda();
    buttonSaying(page(), 'Copy').click();
    await drained();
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
    buttonSaying(page(), 'Copy').click();

    // Assert
    await drained();
    reader.disconnect();
    expect(saidAnew.map(text => text.trim())).toContain('The link is copied.');
    expect(statuses()).toEqual(['The link is copied.']);
  });

  it.each([
    [
      'the name, with status 400',
      REFUSED,
      'A name has 1 to 100 characters, and not spaces alone. No account was added.',
    ],
    [
      'the email address, with status 400',
      REFUSED,
      'That is not an email address of at most 254 characters. No account was added.',
    ],
    [
      'an email address an account has already, with status 409',
      CONFLICT,
      'An account has this email address already. No account was added.',
    ],
    [
      'an account past the 1,000 it keeps, with status 409',
      CONFLICT,
      'The server keeps at most 1,000 accounts, and has them. No account was added.',
    ],
  ])(
    'says in the form, in the server’s words, why it refused %s, keeping what was typed and showing no setup link',
    async (_kind, status, reason) => {
      // Arrange
      await open({accounts: [grace]});
      typeAda();

      // Act
      buttonSaying(page(), 'Add a person').click();

      // Assert
      const asked = await askedToChange(ACCOUNTS);
      asked.flush({reason}, status);
      await drawnWhileWaiting();
      await listGivenWhereAsked([grace]);
      const {form} = buttonSaying(page(), 'Add a person');
      expect(alerts()).toEqual([reason]);
      expect(form === null ? [] : textsOf(form, '[role=alert]')).toEqual([
        reason,
      ]);
      expect(fieldLabelled(page(), 'Name').value).toBe('Ada Example');
      expect(fieldLabelled(page(), 'Email address').value).toBe(
        'ada@example.com'
      );
      expect(listed()).toEqual(['grace@example.com']);
      expect(labels()).not.toContain('Setup link for Ada Example');
    }
  );

  it('sends one request to add an account where Add a person is clicked twice', async () => {
    // Arrange
    await open({accounts: [grace]});
    typeAda();
    buttonSaying(page(), 'Add a person').click();
    harness.detectChanges();

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    const asked = server.match({method: 'POST', url: ACCOUNTS});
    expect(asked).toHaveLength(1);
    for (const request of asked) {
      request.flush({id: 'a_1', secret: SECRET, expiresAt: EXPIRES});
    }
    const again = await askedForTheList();
    again.flush({accounts: [ada, grace]});
    await drained();
  });

  it('refuses an answer to adding an account that holds no secret, showing no setup link', async () => {
    // Arrange
    await open({accounts: [grace]});
    typeAda();

    // Act
    buttonSaying(page(), 'Add a person').click();

    // Assert
    const asked = await askedToChange(ACCOUNTS);
    asked.flush({id: 'a_1', expiresAt: EXPIRES});
    await drained();
    expect(alerts()).toEqual([NOT_UNDERSTOOD]);
    expect(labels()).not.toContain('Setup link for Ada Example');
  });

  it('shows a new setup link for an account that is on, in place of the one shown before', async () => {
    // Arrange
    await open({accounts: [ada, grace]});
    buttonFor('Make a setup link', 'ada@example.com').click();
    const first = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);
    first.flush({secret: SECRET, expiresAt: EXPIRES});
    await drained();

    // Act
    buttonFor('Make a setup link', 'ada@example.com').click();

    // Assert
    const second = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);
    second.flush({secret: ANOTHER_SECRET, expiresAt: EXPIRES});
    await drained();
    const links = [...page().querySelectorAll('input')]
      .map(field => field.value)
      .filter(value => value.includes('#'));
    expect(labels()).toContain('Setup link for Ada Example');
    expect(links).toEqual([
      `${location.origin}/set-password#${ANOTHER_SECRET}`,
    ]);
  });

  it('says in the server’s words why it made no setup link for an account that was switched off meanwhile', async () => {
    // Arrange
    const reason = 'This account is off. Switch it on first. No link was made.';
    await open({accounts: [ada, grace]});

    // Act
    buttonFor('Make a setup link', 'ada@example.com').click();

    // Assert
    const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);
    asked.flush({reason}, CONFLICT);
    await drawnWhileWaiting();
    await listGivenWhereAsked([ada, grace]);
    expect(alerts()).toEqual([reason]);
    expect(labels()).not.toContain('Setup link for Ada Example');
  });

  it.each([
    [
      'no setup link was made for an account switched off meanwhile, with status 409',
      'This account is off. Switch it on first. No link was made.',
      CONFLICT,
      [{...ada, on: false}, grace],
      ['ada@example.com', 'grace@example.com'],
    ],
    [
      'no setup link was made for an account the server does not hold, with status 404',
      'No account is held under this id.',
      NOT_FOUND,
      [grace],
      ['grace@example.com'],
    ],
  ])(
    'asks for the list again, still saying why, where %s',
    async (_kind, reason, status, accounts, emails) => {
      // Arrange
      await open({accounts: [ada, grace]});
      buttonFor('Make a setup link', 'ada@example.com').click();
      const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);

      // Act
      asked.flush({reason}, status);

      // Assert
      const again = await askedForTheList();
      again.flush({accounts});
      await drained();
      const offered = entries()
        .flatMap(found => [...found.querySelectorAll('button')])
        .map(nameOf);
      expect(listed()).toEqual(emails);
      expect(offered).not.toContain('Make a setup link for Ada Example');
      expect(alerts()).toEqual([reason]);
    }
  );

  it('asks for the list again, still saying why, where a person was not added since an account has the address already, with status 409', async () => {
    // Arrange
    const reason =
      'An account has this email address already. No account was added.';
    await open({accounts: [grace]});
    typeAda();
    buttonSaying(page(), 'Add a person').click();
    const asked = await askedToChange(ACCOUNTS);

    // Act
    asked.flush({reason}, CONFLICT);

    // Assert
    const again = await askedForTheList();
    again.flush({accounts: [ada, grace]});
    await drained();
    expect(listed()).toEqual(['ada@example.com', 'grace@example.com']);
    expect(alerts()).toEqual([reason]);
  });

  it('moves the focus to the button left for the account where no setup link was made since it was switched off meanwhile, with status 409', async () => {
    // Arrange
    const reason = 'This account is off. Switch it on first. No link was made.';
    await open({accounts: [ada, grace]});
    const pressed = buttonFor('Make a setup link', 'ada@example.com');
    pressed.focus();
    pressed.click();
    const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);

    // Act
    asked.flush({reason}, CONFLICT);

    // Assert
    const again = await askedForTheList();
    again.flush({accounts: [{...ada, on: false}, grace]});
    await drained();
    expect(pressed.isConnected).toBe(false);
    expect(document.activeElement).toBe(
      buttonFor('Switch on', 'ada@example.com')
    );
  });

  it('moves the focus to the page’s heading where no setup link was made since the server does not hold the account, with status 404', async () => {
    // Arrange
    const reason = 'No account is held under this id.';
    await open({accounts: [ada, grace]});
    const pressed = buttonFor('Make a setup link', 'ada@example.com');
    pressed.focus();
    pressed.click();
    const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);

    // Act
    asked.flush({reason}, NOT_FOUND);

    // Assert
    const again = await askedForTheList();
    again.flush({accounts: [grace]});
    await drained();
    expect(pressed.isConnected).toBe(false);
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('moves the focus to the button left for the account where it was not switched off since one is signed in with it by now, with status 409', async () => {
    // Arrange
    const reason =
      'You cannot switch off the account you are signed in with. Nothing was changed.';
    await open({accounts: [ada, linus]});
    const pressed = buttonFor('Switch off', 'ada@example.com');
    await switchOffAsked('ada@example.com');
    buttonSaying(openDialog(), 'Switch off').click();
    const asked = await askedToChange(`${ACCOUNTS}/a_1/off`);

    // Act
    asked.flush({reason}, CONFLICT);

    // Assert
    const again = await askedForTheList();
    again.flush({accounts: [{...ada, own: true}, linus]});
    await drained();
    expect(pressed.isConnected).toBe(false);
    expect(document.activeElement).toBe(
      buttonFor('Make a setup link', 'ada@example.com')
    );
  });

  it.each([
    [
      'the account is off, with status 409',
      'This account is off. Switch it on first. No link was made.',
      CONFLICT,
    ],
    [
      'the server does not hold the account, with status 404',
      'No account is held under this id.',
      NOT_FOUND,
    ],
  ])(
    'still says why no setup link was made, beside the problem, where %s, and loading the list again failed',
    async (_kind, reason, status) => {
      // Arrange
      await open({accounts: [ada, grace]});
      buttonFor('Make a setup link', 'ada@example.com').click();
      const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);
      asked.flush({reason}, status);
      const again = await askedForTheList();

      // Act
      again.flush(null, SERVER_FAILED);

      // Assert
      await drained();
      expect(alerts()).toEqual([reason, OTHER_PROBLEM]);
    }
  );

  it('still says why a person was not added, beside the problem, where an account has the address already, with status 409, and loading the list again failed', async () => {
    // Arrange
    const reason =
      'An account has this email address already. No account was added.';
    await open({accounts: [grace]});
    typeAda();
    buttonSaying(page(), 'Add a person').click();
    const asked = await askedToChange(ACCOUNTS);
    asked.flush({reason}, CONFLICT);
    const again = await askedForTheList();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([reason, OTHER_PROBLEM]);
  });

  it('sends one request for a setup link where Make a setup link is clicked twice', async () => {
    // Arrange
    const address = `${ACCOUNTS}/a_1/setup-link`;
    await open({accounts: [ada, grace]});
    buttonFor('Make a setup link', 'ada@example.com').click();
    harness.detectChanges();

    // Act
    buttonFor('Make a setup link', 'ada@example.com').click();

    // Assert
    const asked = server.match({method: 'POST', url: address});
    expect(asked).toHaveLength(1);
    for (const request of asked) {
      request.flush({secret: SECRET, expiresAt: EXPIRES});
    }
    await drained();
  });

  it('asks before an account is switched off, naming the person and sending nothing yet', async () => {
    // Arrange
    await open({accounts: [ada, grace]});

    // Act
    await switchOffAsked('ada@example.com');

    // Assert
    expect(textOf(openDialog())).toContain('Ada Example');
    expect(textsOf(openDialog(), 'button')).toEqual(['Cancel', 'Switch off']);
    server.expectNone({method: 'POST', url: `${ACCOUNTS}/a_1/off`});
  });

  it('says in the dialog that asks what switching off ends, the setup links its owner made for others included', async () => {
    // Arrange
    await open({accounts: [ada, grace]});

    // Act
    await switchOffAsked('ada@example.com');

    // Assert
    expect(textOf(openDialog())).toContain(
      'A setup link made for the account stops working, and so does every unused one its owner made for others.'
    );
  });

  it('asks in the dialog, described by its sentences, whether to switch off the account of the person it names, whose name it shows as running text', async () => {
    // Arrange
    await open({accounts: [ada, grace]});

    // Act
    await switchOffAsked('ada@example.com');

    // Assert
    const described = openDialog().getAttribute('aria-describedby') ?? '';
    const describing = document.getElementById(described);
    expect(textOf(openDialog())).toBe(
      'Switch off the account of Ada Example? Ada Example will be signed out everywhere, and cannot sign in until the account is switched on again. A setup link made for the account stops working, and so does every unused one its owner made for others. Cancel Switch off'
    );
    expect(describing === null ? null : textOf(describing)).toBe(
      'Ada Example will be signed out everywhere, and cannot sign in until the account is switched on again. A setup link made for the account stops working, and so does every unused one its owner made for others.'
    );
    expect(textsOf(openDialog(), 'h2')).toEqual([
      'Switch off the account of Ada Example?',
    ]);
    expect(textsOf(openDialog(), '.identifier')).toEqual([]);
  });

  it('moves the focus to Cancel in the dialog that asks before an account is switched off', async () => {
    // Arrange
    await open({accounts: [ada, grace]});

    // Act
    await switchOffAsked('ada@example.com');

    // Assert
    expect(document.activeElement).toBe(buttonSaying(openDialog(), 'Cancel'));
  });

  it('switches nothing off where Cancel is pressed, and gives the focus back to the button that asked', async () => {
    // Arrange
    await open({accounts: [ada, grace]});
    await switchOffAsked('ada@example.com');

    // Act
    buttonSaying(openDialog(), 'Cancel').click();

    // Assert
    await drained();
    expect(dialog()).toBeNull();
    expect(standing('ada@example.com')).toEqual(['On']);
    expect(document.activeElement).toBe(
      buttonFor('Switch off', 'ada@example.com')
    );
    server.expectNone({method: 'POST', url: `${ACCOUNTS}/a_1/off`});
  });

  it('gives the focus to the button that asked once Cancel is pressed, in a browser that does not focus a button that is clicked', async () => {
    // Arrange
    await open({accounts: [ada, grace]});
    const pressed = buttonFor('Switch off', 'ada@example.com');
    pressed.click();
    harness.detectChanges();
    await vi.waitFor(openDialog);

    // Act
    buttonSaying(openDialog(), 'Cancel').click();

    // Assert
    await drained();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(pressed);
  });

  it('switches the account off once it is confirmed, then shows it as off and offers to switch it on', async () => {
    // Arrange
    await open({accounts: [ada, grace]});
    await switchOffAsked('ada@example.com');

    // Act
    buttonSaying(openDialog(), 'Switch off').click();

    // Assert
    const asked = await askedToChange(`${ACCOUNTS}/a_1/off`);
    asked.flush(null, NO_CONTENT);
    const again = await askedForTheList();
    again.flush({accounts: [{...ada, on: false}, grace]});
    await drained();
    const names = buttonsOf('ada@example.com');
    expect(dialog()).toBeNull();
    expect(standing('ada@example.com')).toEqual(['Off']);
    expect(names.filter(name => name.startsWith('Switch on'))).toHaveLength(1);
    expect(names.filter(name => name.startsWith('Switch off'))).toEqual([]);
  });

  it('leaves the focus on the button of the account that was switched off, which now offers to switch it on', async () => {
    // Arrange
    await open({accounts: [ada, grace]});
    await switchOffAsked('ada@example.com');

    // Act
    buttonSaying(openDialog(), 'Switch off').click();

    // Assert
    const asked = await askedToChange(`${ACCOUNTS}/a_1/off`);
    asked.flush(null, NO_CONTENT);
    const again = await askedForTheList();
    again.flush({accounts: [{...ada, on: false}, grace]});
    await drained();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(
      buttonFor('Switch on', 'ada@example.com')
    );
  });

  it('shows the setup link of an account no more once that account is switched off', async () => {
    // Arrange
    await open({accounts: [ada, grace]});
    await linkMadeForAda();
    const labelsBefore = labels();
    await switchOffAsked('ada@example.com');

    // Act
    buttonSaying(openDialog(), 'Switch off').click();

    // Assert
    const asked = await askedToChange(`${ACCOUNTS}/a_1/off`);
    asked.flush(null, NO_CONTENT);
    const again = await askedForTheList();
    again.flush({accounts: [{...ada, on: false}, grace]});
    await drained();
    expect(labelsBefore).toContain('Setup link for Ada Example');
    expect(labels()).not.toContain('Setup link for Ada Example');
  });

  it('shows in the end a list asked for after the second change, where an account is switched off while the list is loading again after another change', async () => {
    // Arrange
    await open({accounts: [ada, linus]});
    const first = await linusSwitchedOn();
    await switchOffAsked('ada@example.com');

    // Act
    buttonSaying(openDialog(), 'Switch off').click();

    // Assert
    const asked = await askedToChange(`${ACCOUNTS}/a_1/off`);
    asked.flush(null, NO_CONTENT);
    await drawnWhileWaiting();
    first.flush({accounts: [ada, {...linus, on: true}]});
    const second = await askedForTheList();
    second.flush({
      accounts: [
        {...ada, on: false},
        {...linus, on: true},
      ],
    });
    await drained();
    expect(standing('ada@example.com')).toEqual(['Off']);
    expect(standing('linus@example.com')).toEqual(['On']);
  });

  it('says that the account was switched, moving the focus to the page’s heading, where only loading the list again failed', async () => {
    // Arrange
    await open({accounts: [grace, linus]});
    buttonFor('Switch on', 'linus@example.com').focus();
    const again = await linusSwitchedOn();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([
      'The account was switched, but the list could not be loaded again.',
    ]);
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('leaves the focus on "Try again" where an account was switched, loading the list again failed, and trying again fails too', async () => {
    // Arrange
    await open({accounts: [grace, linus]});
    const again = await linusSwitchedOn();
    again.flush(null, SERVER_FAILED);
    await drained();
    buttonSaying(page(), 'Try again').focus();

    // Act
    buttonSaying(page(), 'Try again').click();

    // Assert
    const triedAgain = await askedForTheList();
    triedAgain.flush(null, SERVER_FAILED);
    await drained();
    expect(document.activeElement).toBe(buttonSaying(page(), 'Try again'));
  });

  it('keeps the focus inside the dialog where loading the list again fails while the dialog asks', async () => {
    // Arrange
    await open({accounts: [ada, linus]});
    const again = await linusSwitchedOn();
    await switchOffAsked('ada@example.com');

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([
      'The account was switched, but the list could not be loaded again.',
    ]);
    expect(document.activeElement).toBe(buttonSaying(openDialog(), 'Cancel'));
  });

  it('says again that the list could not be loaded once the dialog has closed, where loading it again failed while the dialog asked', async () => {
    // Arrange
    await open({accounts: [ada, linus]});
    const again = await linusSwitchedOn();
    await switchOffAsked('ada@example.com');
    again.flush(null, SERVER_FAILED);
    await drained();
    const saidWhileAsking = page().querySelector('[role=alert]');

    // Act
    buttonSaying(openDialog(), 'Cancel').click();

    // Assert
    await drained();
    expect(saidWhileAsking?.textContent.trim()).toBe(
      'The account was switched, but the list could not be loaded again.'
    );
    expect(saidWhileAsking?.isConnected).toBe(false);
    expect(alerts()).toEqual([
      'The account was switched, but the list could not be loaded again.',
    ]);
  });

  it('moves the focus to the button left for the account once the dialog is cancelled, where one is signed in with it by now', async () => {
    // Arrange
    await open({accounts: [ada, linus]});
    const pressed = buttonFor('Switch off', 'ada@example.com');
    const again = await linusSwitchedOn();
    await switchOffAsked('ada@example.com');
    again.flush({
      accounts: [
        {...ada, own: true},
        {...linus, on: true},
      ],
    });
    await drained();

    // Act
    buttonSaying(openDialog(), 'Cancel').click();

    // Assert
    await drained();
    expect(pressed.isConnected).toBe(false);
    expect(document.activeElement).toBe(
      buttonFor('Make a setup link', 'ada@example.com')
    );
  });

  it('switches nothing off, and says so, where Switch off is pressed in the dialog after loading the list again failed while it asked', async () => {
    // Arrange
    await open({accounts: [ada, linus]});
    const again = await linusSwitchedOn();
    await switchOffAsked('ada@example.com');
    again.flush(null, SERVER_FAILED);
    await drained();

    // Act
    buttonSaying(openDialog(), 'Switch off').click();

    // Assert
    await drained();
    expect(dialog()).toBeNull();
    expect(statuses()).toEqual([
      'Ada Example was not switched off: the list could not be loaded again.',
    ]);
    expect(document.activeElement).toBe(page().querySelector('h1'));
    server.expectNone({method: 'POST', url: `${ACCOUNTS}/a_1/off`});
  });

  it('moves the focus to the page’s heading once the dialog is cancelled, where loading the list again failed while it asked', async () => {
    // Arrange
    await open({accounts: [ada, linus]});
    const again = await linusSwitchedOn();
    await switchOffAsked('ada@example.com');
    again.flush(null, SERVER_FAILED);
    await drained();

    // Act
    buttonSaying(openDialog(), 'Cancel').click();

    // Assert
    await drained();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('switches an account on again without asking first, then shows it as on', async () => {
    // Arrange
    await open({accounts: [grace, linus]});

    // Act
    buttonFor('Switch on', 'linus@example.com').click();

    // Assert
    const asked = await askedToChange(`${ACCOUNTS}/a_3/on`);
    const askedFirst = dialog() !== null;
    asked.flush(null, NO_CONTENT);
    const again = await askedForTheList();
    again.flush({accounts: [grace, {...linus, on: true}]});
    await drained();
    expect(askedFirst).toBe(false);
    expect(standing('linus@example.com')).toEqual(['On']);
  });

  it('sends one request to switch an account on where Switch on is clicked twice', async () => {
    // Arrange
    await open({accounts: [grace, linus]});
    buttonFor('Switch on', 'linus@example.com').click();
    harness.detectChanges();

    // Act
    buttonFor('Switch on', 'linus@example.com').click();

    // Assert
    const asked = server.match({method: 'POST', url: `${ACCOUNTS}/a_3/on`});
    expect(asked).toHaveLength(1);
    for (const request of asked) request.flush(null, NO_CONTENT);
    const again = await askedForTheList();
    again.flush({accounts: [grace, {...linus, on: true}]});
    await drained();
  });

  it('offers no way to switch off the account one is signed in with, and offers it for the others', async () => {
    // Arrange
    const list = {accounts: [ada, grace]};

    // Act
    await open(list);

    // Assert
    const offered = ['ada@example.com', 'grace@example.com'].map(email =>
      buttonsOf(email).some(name => name.startsWith('Switch off'))
    );
    expect(offered).toEqual([true, false]);
  });

  it.each([
    [
      'the server refuses it as one’s own, in the server’s words',
      {
        reason:
          'You cannot switch off the account you are signed in with. Nothing was changed.',
      },
      CONFLICT,
      'You cannot switch off the account you are signed in with. Nothing was changed.',
    ],
    ['the server fails', null, SERVER_FAILED, OTHER_PROBLEM],
  ])(
    'says why an account was not switched off, still showing it as on, where %s',
    async (_kind, answer, status, says) => {
      // Arrange
      await open({accounts: [ada, grace]});
      await switchOffAsked('ada@example.com');

      // Act
      buttonSaying(openDialog(), 'Switch off').click();

      // Assert
      const asked = await askedToChange(`${ACCOUNTS}/a_1/off`);
      asked.flush(answer, status);
      await drawnWhileWaiting();
      await listGivenWhereAsked([ada, grace]);
      expect(alerts()).toEqual([says]);
      expect(standing('ada@example.com')).toEqual(['On']);
    }
  );

  it('names every button of an account for its person, so that a screen reader tells them apart', async () => {
    // Arrange
    const list = {accounts: [ada, {...linus, on: true}]};

    // Act
    await open(list);

    // Assert
    const ofAda = buttonsOf('ada@example.com');
    const ofLinus = buttonsOf('linus@example.com');
    expect(ofAda.map(name => name.includes('Ada Example'))).toEqual([
      true,
      true,
    ]);
    expect(ofLinus.map(name => name.includes('Linus Example'))).toEqual([
      true,
      true,
    ]);
  });

  it('says why the list of accounts could not be loaded, and lists what the server gives on "Try again"', async () => {
    // Arrange
    await open(null, SERVER_FAILED);
    const saidBefore = alerts();

    // Act
    buttonSaying(page(), 'Try again').click();

    // Assert
    const again = await askedForTheList();
    again.flush({accounts: [ada, grace]});
    await drained();
    expect(saidBefore).toEqual([OTHER_PROBLEM]);
    expect(alerts()).toEqual([]);
    expect(listed()).toEqual(['ada@example.com', 'grace@example.com']);
  });

  it('says that nobody has an account yet and how to add the first person, with no table, where the server holds none', async () => {
    // Arrange
    const list = {accounts: []};

    // Act
    await open(list);

    // Assert
    expect(textsOf(page(), 'p')).toContain(
      'Nobody has an account yet. Add the first person above.'
    );
    expect(page().querySelector('table')).toBeNull();
    expect(textsOf(page(), 'button')).toContain('Add a person');
  });

  it('refuses a list of accounts that does not say whether one is on, listing nobody', async () => {
    // Arrange
    const wrong = {
      id: 'a_1',
      name: 'Ada Example',
      email: 'ada@example.com',
      passwordSet: true,
      lastSignedInAt: null,
      own: false,
    };

    // Act
    await open({accounts: [wrong]});

    // Assert
    expect(alerts()).toEqual([NOT_UNDERSTOOD]);
    expect(listed()).toEqual([]);
  });

  it('says to a member who opens it, in the server’s words, that they may not, offering no way to add a person', async () => {
    // Arrange
    const reason = 'Only an administrator may see the accounts.';
    session = MEMBER;

    // Act
    await open({reason}, NOT_ALLOWED);

    // Assert
    expect(headings()).toEqual(['People']);
    expect(alerts()).toEqual([reason]);
    expect(textsOf(page(), 'button')).not.toContain('Add a person');
  });

  it('shows the sign-in page where the sign-in of who opens it was ended', async () => {
    // Arrange
    const asked = await opened();
    session = {way: 'keys', caller: null};

    // Act
    asked.flush(null, NOT_SIGNED_IN);

    // Assert
    await drained();
    expect(headings()).toEqual(['Sign in']);
  });

  it('can be used by keyboard, a setup link shown', async () => {
    // Arrange
    await open({accounts: [ada, grace, linus]});
    buttonFor('Make a setup link', 'ada@example.com').click();
    const asked = await askedToChange(`${ACCOUNTS}/a_1/setup-link`);
    asked.flush({secret: SECRET, expiresAt: EXPIRES});
    await drained();

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = controlsIn(page());
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls).toContain(
      fieldLabelled(page(), 'Setup link for Ada Example')
    );
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('can be used by keyboard while the dialog asks before an account is switched off', async () => {
    // Arrange
    await open({accounts: [ada, grace]});
    await switchOffAsked('ada@example.com');

    // Act
    const report = await axe.run(document.body, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const buttons = [...openDialog().querySelectorAll('button')];
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(buttons.map(textOf)).toEqual(['Cancel', 'Switch off']);
    expect(buttons.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});
