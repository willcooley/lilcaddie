import {Location} from '@angular/common';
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
import {TestBed} from '@angular/core/testing';
import {provideRouter, Router} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import axe from 'axe-core';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  buttonSaying,
  controlsIn,
  descriptionOf,
  fieldLabelled,
  textOf,
  textsOf,
  typeInto,
} from '../testing/page_parts.js';
import {ClubhouseApi} from './clubhouse_api.js';
import {routes} from './routes.js';

const OPENING = '/api/setup-links/opening';
const PASSWORD = '/api/setup-links/password';

const DONE = {status: 200, statusText: 'OK'};
const NO_CONTENT = {status: 204, statusText: 'No Content'};
const REFUSED = {status: 400, statusText: 'Bad Request'};
const NOT_FOUND = {status: 404, statusText: 'Not Found'};
const TOO_LARGE = {status: 413, statusText: 'Payload Too Large'};
const TOO_MANY_REQUESTS = {status: 429, statusText: 'Too Many Requests'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';
const NOT_UNDERSTOOD =
  'The server gave an answer this page does not understand.';
const CANNOT_BE_USED =
  'This link cannot be used. Ask an administrator for a new one.';

/** Two made-up secrets of setup links, as long as the server's are. */
const SECRET = 'A'.repeat(43);
const ANOTHER_SECRET = 'B'.repeat(43);
/** A made-up password, its last space a part of it. */
const TYPED = 'some made up words ';

/** Whose account the setup link is for, as the server says it. */
const ada = {name: 'Ada Example', email: 'ada@example.com'};
/** Whose account another setup link is for. */
const linus = {name: 'Linus Example', email: 'linus@example.com'};

let harness: RouterTestingHarness;
let server: HttpTestingController;
/** What the server says of how to sign in and who is signed in; a test sets it before the page asks. */
let session: object;

/** Answers the open address that says who is signed in, whenever a page asks it; every other request waits for the test. */
const sayingWhoIsSignedIn: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' && request.url === '/api/session'
    ? of(new HttpResponse({status: 200, body: session}))
    : next(request);

beforeEach(async () => {
  // A test that failed with a request still open leaves its page set up; the next one starts without it.
  TestBed.resetTestingModule();
  session = {way: 'keys', caller: null};
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sayingWhoIsSignedIn])),
      provideHttpClientTesting(),
      provideRouter(routes),
    ],
  });
  server = TestBed.inject(HttpTestingController);
  harness = await RouterTestingHarness.create();
});

afterEach(() => {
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

/** Opens the setup link, and leaves the request that asks whose it is waiting. */
async function opened(): Promise<TestRequest> {
  await harness.navigateByUrl(`/set-password#${SECRET}`);
  const [heading] = textsOf(page(), 'h1');
  if (heading !== 'Set your password') {
    throw new Error(
      `"/set-password" shows the page headed "${heading ?? ''}".`
    );
  }
  return vi.waitFor(() => server.expectOne({method: 'POST', url: OPENING}));
}

/** Opens the setup link, and says it is for the account `ada`. */
async function open(): Promise<void> {
  const asked = await opened();
  asked.flush(ada);
  await drained();
}

/** Draws what the page now says while a request it made still waits. */
async function drawnWhileWaiting(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  harness.detectChanges();
}

/** Opens another setup link over the page, and says it is for the account `linus`. */
async function openAnother(): Promise<void> {
  await harness.navigateByUrl(`/set-password#${ANOTHER_SECRET}`);
  const asked = await vi.waitFor(() =>
    server.expectOne({method: 'POST', url: OPENING})
  );
  asked.flush(linus);
  await drawnWhileWaiting();
}

/** Types a new password, and presses the button that sets it. */
function setPassword(): void {
  typeInto(page(), 'New password', TYPED);
  harness.detectChanges();
  buttonSaying(page(), 'Set password').click();
}

/** The request that sets the password, once the page has made it. */
const askedToSetIt = (): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'POST', url: PASSWORD}));

const alerts = (): string[] => textsOf(page(), '[role=alert]');

describe('the page a setup link opens', () => {
  it('shows the name and email address of the account, with a field for a new password', async () => {
    // Arrange
    const asked = await opened();

    // Act
    asked.flush(ada);

    // Assert
    await drained();
    expect(textOf(page())).toContain('Ada Example');
    expect(textOf(page())).toContain('ada@example.com');
    expect(fieldLabelled(page(), 'New password').type).toBe('password');
    expect(buttonSaying(page(), 'Set password').type).toBe('submit');
    expect(alerts()).toEqual([]);
  });

  it('sends the secret of the link in the body of its request, and not in its address', async () => {
    // Act
    const asked = await opened();

    // Assert
    expect(asked.request.body).toEqual({secret: SECRET});
    expect(asked.request.urlWithParams).toBe(OPENING);
    asked.flush(ada);
    await drained();
  });

  it('takes the secret out of the address and out of the browser’s history before the server has answered', async () => {
    // Arrange
    const location = TestBed.inject(Location);

    // Act
    const asked = await opened();

    // Assert
    const now = location.path(true);
    location.back();
    const before = location.path(true);
    location.forward();
    const again = location.path(true);
    expect(now).toBe('/set-password');
    expect(before).not.toContain(SECRET);
    expect(again).toBe('/set-password');
    asked.flush(ada);
    await drained();
  });

  it('keeps the secret out of the address where leaving the page is cancelled', async () => {
    // Arrange
    const router = TestBed.inject(Router);
    router.resetConfig([
      {path: 'elsewhere', canActivate: [() => false], children: []},
      ...routes,
    ]);
    await open();

    // Act
    const left = await router.navigateByUrl('/elsewhere');

    // Assert
    expect(left).toBe(false);
    expect(TestBed.inject(Location).path(true)).toBe('/set-password');
  });

  it('keeps the secret out of the address where leaving the page fails', async () => {
    // Arrange
    const router = TestBed.inject(Router);
    const failing = (): boolean => {
      throw new Error('The page elsewhere cannot be shown.');
    };
    router.resetConfig([
      {path: 'elsewhere', canActivate: [failing], children: []},
      ...routes,
    ]);
    await open();

    // Act
    const leaving = router.navigateByUrl('/elsewhere');

    // Assert
    await expect(leaving).rejects.toThrow(
      'The page elsewhere cannot be shown.'
    );
    expect(TestBed.inject(Location).path(true)).toBe('/set-password');
  });

  it('says where it is loaded anew, with no secret in its address, that the link cannot be used and to open it again from where it was sent, asking the server nothing', async () => {
    // Arrange
    const withoutSecret = '/set-password';

    // Act
    await harness.navigateByUrl(withoutSecret);

    // Assert
    await drawnWhileWaiting();
    server.expectNone({method: 'POST', url: OPENING});
    expect(alerts()).toEqual([
      'This link cannot be used. Ask an administrator for a new one. If you loaded this page anew, open the link again from where it was sent: it works while it is unused.',
    ]);
    expect(page().querySelector('input')).toBeNull();
  });

  it('takes the secret out of the address again where the same setup link is opened a second time over the page', async () => {
    // Arrange
    const link = `/set-password#${SECRET}`;
    const location = TestBed.inject(Location);
    await open();
    // A browser has written the address of a link before the router hears of it.
    location.go(link);
    const writtenByTheBrowser = location.path(true);

    // Act
    await TestBed.inject(Router).navigateByUrl(link);

    // Assert
    await drained();
    expect(writtenByTheBrowser).toBe(link);
    expect(location.path(true)).toBe('/set-password');
    expect(textOf(page())).toContain('ada@example.com');
  });

  it('shows whose account another setup link opened over the page is for, holding neither the password typed for the first nor its refusal', async () => {
    // Arrange
    await open();
    setPassword();
    const refused = await askedToSetIt();
    refused.flush(
      {reason: 'A password has 15 to 128 characters. Nothing was changed.'},
      REFUSED
    );
    await drained();
    const saidOfTheFirst = alerts();

    // Act
    await openAnother();

    // Assert
    expect(saidOfTheFirst).toHaveLength(1);
    expect(textOf(page())).toContain('linus@example.com');
    expect(textOf(page())).not.toContain('ada@example.com');
    expect(fieldLabelled(page(), 'New password').value).toBe('');
    expect(alerts()).toEqual([]);
    expect(TestBed.inject(Location).path(true)).toBe('/set-password');
  });

  it('sets the password by another setup link opened while the first was still being used, and does not take the first’s answer for its own', async () => {
    // Arrange
    await open();
    setPassword();
    const first = await askedToSetIt();
    await openAnother();

    // Act
    setPassword();

    // Assert
    const second = await askedToSetIt();
    first.flush(null, NO_CONTENT);
    await drawnWhileWaiting();
    const saidAfterTheFirst = textOf(page());
    second.flush(null, NO_CONTENT);
    await drained();
    expect(second.request.body).toEqual({
      secret: ANOTHER_SECRET,
      password: TYPED,
    });
    expect(saidAfterTheFirst).not.toMatch(/password is set/i);
    expect(textOf(page())).toMatch(/password is set/i);
  });

  it('writes the secret nowhere on the page', async () => {
    // Act
    await open();

    // Assert
    const values = [...page().querySelectorAll('input')].map(
      field => field.value
    );
    expect(page().innerHTML).not.toContain(SECRET);
    expect(values).toEqual(['']);
  });

  it('states the rules for a password by its field before one is typed', async () => {
    // Act
    await open();

    // Assert
    const rules = descriptionOf(fieldLabelled(page(), 'New password'));
    expect(rules).toContain('15 to 128 characters');
    expect(rules).toContain('commonly used');
    expect(rules).toContain('email address');
    expect(rules).toContain('name');
  });

  it('sets the password as it was typed, the secret beside it in the body, then says so and leads to the sign-in form', async () => {
    // Arrange
    await open();

    // Act
    setPassword();

    // Assert
    const asked = await askedToSetIt();
    expect(asked.request.body).toEqual({secret: SECRET, password: TYPED});
    expect(asked.request.urlWithParams).toBe(PASSWORD);
    asked.flush(null, NO_CONTENT);
    await drained();
    const links = [...page().querySelectorAll('a')].map(link =>
      link.getAttribute('href')
    );
    expect(textOf(page())).toMatch(/password is set/i);
    expect(links).toContain('/');
    expect(alerts()).toEqual([]);
  });

  it('moves the focus to the page’s heading once the password is set', async () => {
    // Arrange
    await open();
    buttonSaying(page(), 'Set password').focus();

    // Act
    setPassword();

    // Assert
    const asked = await askedToSetIt();
    asked.flush(null, NO_CONTENT);
    await drained();
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('says to sign out first, and leads to no sign-in form, once the password is set where somebody else is signed in', async () => {
    // Arrange
    session = {
      way: 'keys',
      caller: {role: 'member', name: 'Grace Example', account: true},
    };
    await TestBed.inject(ClubhouseApi).session();
    await open();

    // Act
    setPassword();

    // Assert
    const asked = await askedToSetIt();
    asked.flush(null, NO_CONTENT);
    await drained();
    expect(textsOf(page(), '[role=status]')).toEqual([
      'Your password is set. Sign out, then sign in with it.',
    ]);
    expect(textsOf(page(), 'a')).not.toContain('Go to the sign-in form');
  });

  it('holds the password no more once it is set', async () => {
    // Arrange
    await open();
    setPassword();
    const asked = await askedToSetIt();

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    await drained();
    const filled = [...page().querySelectorAll('input')].filter(
      field => field.value !== ''
    );
    expect(filled).toEqual([]);
    expect(page().innerHTML).not.toContain('some made up words');
  });

  it.each([
    ['its length', 'A password has 15 to 128 characters. Nothing was changed.'],
    [
      'being commonly used',
      'This password is commonly used, so it is easy to guess. Choose another. Nothing was changed.',
    ],
    [
      'being the email address or the name',
      'A password cannot be your email address or your name. Choose another. Nothing was changed.',
    ],
  ])(
    'says beside the field which rule a refused password breaks, and marks the field invalid: %s',
    async (_rule, reason) => {
      // Arrange
      await open();
      const markedBefore = fieldLabelled(page(), 'New password').getAttribute(
        'aria-invalid'
      );

      // Act
      setPassword();

      // Assert
      const asked = await askedToSetIt();
      asked.flush({reason}, REFUSED);
      await drained();
      const field = fieldLabelled(page(), 'New password');
      expect(markedBefore).not.toBe('true');
      expect(alerts()).toEqual([reason]);
      expect(descriptionOf(field)).toContain(reason);
      expect(field.getAttribute('aria-invalid')).toBe('true');
    }
  );

  it('says the rule of length beside the field, and marks the field invalid, where the server finds the request too large, with status 413', async () => {
    // Arrange
    await open();
    typeInto(page(), 'New password', 'a'.repeat(9_000));
    harness.detectChanges();

    // Act
    buttonSaying(page(), 'Set password').click();

    // Assert
    const asked = await askedToSetIt();
    asked.flush(null, TOO_LARGE);
    await drained();
    const field = fieldLabelled(page(), 'New password');
    const describedBy = field.getAttribute('aria-describedby') ?? '';
    const refusal = page().querySelector('[role=alert]');
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]).toContain('A password has 15 to 128 characters.');
    // The rules that always describe the field say its length too, so what the words are is not enough.
    expect(describedBy.split(' ')).toContain(refusal?.id);
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('shows no refusal of the password before while another one is being set', async () => {
    // Arrange
    const reason = 'A password has 15 to 128 characters. Nothing was changed.';
    await open();
    setPassword();
    const refused = await askedToSetIt();
    refused.flush({reason}, REFUSED);
    await drained();
    const saidOfTheFirst = alerts();

    // Act
    setPassword();

    // Assert
    harness.detectChanges();
    const saidWhileTheNextWaits = alerts();
    const asked = await askedToSetIt();
    asked.flush(null, NO_CONTENT);
    await drained();
    expect(saidOfTheFirst).toEqual([reason]);
    expect(saidWhileTheNextWaits).toEqual([]);
  });

  it.each([
    [
      'the link cannot be used',
      {reason: CANNOT_BE_USED},
      NOT_FOUND,
      CANNOT_BE_USED,
    ],
    [
      'too many wrong tries were made, with the minutes to wait',
      {reason: 'Too many wrong tries. Try again in 15 minutes.'},
      TOO_MANY_REQUESTS,
      'Too many wrong tries. Try again in 15 minutes.',
    ],
    ['the server fails', null, SERVER_FAILED, OTHER_PROBLEM],
    [
      'the answer leaves out the email address',
      {name: 'Ada Example'},
      DONE,
      NOT_UNDERSTOOD,
    ],
  ])(
    'says why a setup link opens no field for a password, where %s',
    async (_kind, answer, status, says) => {
      // Arrange
      const asked = await opened();

      // Act
      asked.flush(answer, status);

      // Assert
      await drained();
      expect(alerts()).toEqual([says]);
      expect(page().querySelector('input')).toBeNull();
    }
  );

  it('offers no "Try again" where the link cannot be used, with status 404', async () => {
    // Arrange
    const asked = await opened();

    // Act
    asked.flush({reason: CANNOT_BE_USED}, NOT_FOUND);

    // Assert
    await drained();
    expect(alerts()).toEqual([CANNOT_BE_USED]);
    expect(textsOf(page(), 'button')).toEqual([]);
  });

  it('asks again whose the link is on "Try again" where the server failed to say, and then shows the field for a password', async () => {
    // Arrange
    const failed = await opened();
    failed.flush(null, SERVER_FAILED);
    await drained();

    // Act
    buttonSaying(page(), 'Try again').click();

    // Assert
    const again = await vi.waitFor(() =>
      server.expectOne({method: 'POST', url: OPENING})
    );
    again.flush(ada);
    await drained();
    expect(alerts()).toEqual([]);
    expect(fieldLabelled(page(), 'New password').value).toBe('');
  });

  it.each([
    [
      'the link was used meanwhile',
      {reason: CANNOT_BE_USED},
      NOT_FOUND,
      CANNOT_BE_USED,
    ],
    [
      'too many wrong tries were made, with the minutes to wait',
      {reason: 'Too many wrong tries. Try again in 1 minute.'},
      TOO_MANY_REQUESTS,
      'Too many wrong tries. Try again in 1 minute.',
    ],
    ['the server fails', null, SERVER_FAILED, OTHER_PROBLEM],
  ])(
    'says why the password was not set, and not that it was, where %s',
    async (_kind, answer, status, says) => {
      // Arrange
      await open();

      // Act
      setPassword();

      // Assert
      const asked = await askedToSetIt();
      asked.flush(answer, status);
      await drained();
      expect(alerts()).toEqual([says]);
      expect(textOf(page())).not.toMatch(/password is set/i);
    }
  );

  it('sends one request to set the password where Set password is clicked twice', async () => {
    // Arrange
    await open();
    setPassword();
    harness.detectChanges();

    // Act
    buttonSaying(page(), 'Set password').click();

    // Assert
    const asked = server.match({method: 'POST', url: PASSWORD});
    expect(asked).toHaveLength(1);
    for (const request of asked) request.flush(null, NO_CONTENT);
    await drained();
  });

  it('can be used by keyboard', async () => {
    // Arrange
    await open();

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = controlsIn(page());
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls).toContain(fieldLabelled(page(), 'New password'));
    expect(controls).toContain(buttonSaying(page(), 'Set password'));
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});
