import {Location} from '@angular/common';
import {
  HttpErrorResponse,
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
import {provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import axe from 'axe-core';
import {of, throwError} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  buttonSaying,
  controlsIn,
  descriptionOf,
  fieldLabelled,
  textsOf,
  typeInto,
} from '../testing/page_parts.js';
import {ClubhouseApi} from './clubhouse_api.js';
import {routes} from './routes.js';

const PASSWORD = '/api/session/password';

const NO_CONTENT = {status: 204, statusText: 'No Content'};
const REFUSED = {status: 400, statusText: 'Bad Request'};
const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const NOT_ALLOWED = {status: 403, statusText: 'Forbidden'};
const TOO_LARGE = {status: 413, statusText: 'Payload Too Large'};
const TOO_MANY_REQUESTS = {status: 429, statusText: 'Too Many Requests'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const SERVER_BUSY = {status: 503, statusText: 'Service Unavailable'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

/** Two made-up passwords, the last space of each a part of it. */
const PRESENT = 'the words used so far ';
const NEXT = 'some other made up words ';

let harness: RouterTestingHarness;
let server: HttpTestingController;
/** What the server says of how to sign in and who is signed in, or null where it fails to say; a test sets it before the page asks. */
let session: object | null;

/** Answers the open address that says who is signed in, whenever a page asks it; every other request waits for the test. */
const sayingWhoIsSignedIn: HttpInterceptorFn = (request, next) => {
  if (request.method !== 'GET' || request.url !== '/api/session') {
    return next(request);
  }
  return session === null
    ? throwError(() => new HttpErrorResponse(SERVER_FAILED))
    : of(new HttpResponse({status: 200, body: session}));
};

beforeEach(async () => {
  // A test that failed with a request still open leaves its page set up; the next one starts without it.
  TestBed.resetTestingModule();
  session = {
    way: 'keys',
    caller: {role: 'member', name: 'Ada Example', account: true},
  };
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

/** Opens the page, as the page's frame does once it has asked who is signed in. */
async function open(): Promise<void> {
  await TestBed.inject(ClubhouseApi).session();
  await harness.navigateByUrl('/change-password');
  const [heading] = textsOf(page(), 'h1');
  if (heading !== 'Change your password') {
    throw new Error(
      `"/change-password" shows the page headed "${heading ?? ''}".`
    );
  }
  await drained();
}

/** Types the present password and a new one, and presses the button that changes it. */
function changePassword(): void {
  typeInto(page(), 'Present password', PRESENT);
  typeInto(page(), 'New password', NEXT);
  harness.detectChanges();
  buttonSaying(page(), 'Change password').click();
}

/** The request that changes the password, once the page has made it. */
const askedToChangeIt = (): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'POST', url: PASSWORD}));

const alerts = (): string[] => textsOf(page(), '[role=alert]');
const statuses = (): string[] => textsOf(page(), '[role=status]');

describe('the page that changes a password', () => {
  it('shows the sign-in page in its place where nobody is signed in, at the same address', async () => {
    // Arrange
    session = {way: 'keys', caller: null};
    TestBed.inject(Location).go('/change-password');

    // Act
    await harness.navigateByUrl('/change-password');

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Sign in']);
    expect(TestBed.inject(Location).path()).toBe('/change-password');
  });

  it('is shown where the server fails to say who is signed in', async () => {
    // Arrange
    session = null;

    // Act
    await harness.navigateByUrl('/change-password');

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Change your password']);
    expect(fieldLabelled(page(), 'Present password').value).toBe('');
  });

  it('asks for the present password and a new one, showing neither as it is typed', async () => {
    // Act
    await open();

    // Assert
    expect(fieldLabelled(page(), 'Present password').type).toBe('password');
    expect(fieldLabelled(page(), 'New password').type).toBe('password');
    expect(buttonSaying(page(), 'Change password').type).toBe('submit');
  });

  it('states the rules for a password by the field for the new one before one is typed', async () => {
    // Act
    await open();

    // Assert
    const rules = descriptionOf(fieldLabelled(page(), 'New password'));
    expect(rules).toContain('15 to 128 characters');
    expect(rules).toContain('commonly used');
    expect(rules).toContain('email address');
    expect(rules).toContain('name');
  });

  it('changes the password, sending both in the body as they were typed, then says so as a status', async () => {
    // Arrange
    await open();

    // Act
    changePassword();

    // Assert
    const asked = await askedToChangeIt();
    expect(asked.request.body).toEqual({present: PRESENT, password: NEXT});
    expect(asked.request.urlWithParams).toBe(PASSWORD);
    asked.flush(null, NO_CONTENT);
    await drained();
    expect(statuses().join(' ')).toMatch(/password (?:is|was) changed/i);
    expect(alerts()).toEqual([]);
  });

  it('holds neither password any more once the password is changed', async () => {
    // Arrange
    await open();
    changePassword();
    const asked = await askedToChangeIt();

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    await drained();
    const filled = [...page().querySelectorAll('input')].filter(
      field => field.value !== ''
    );
    expect(filled).toEqual([]);
    expect(page().innerHTML).not.toContain('the words used so far');
    expect(page().innerHTML).not.toContain('some other made up words');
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
    'says beside the field for the new password which rule a refused one breaks, and marks the field invalid: %s',
    async (_rule, reason) => {
      // Arrange
      await open();

      // Act
      changePassword();

      // Assert
      const asked = await askedToChangeIt();
      asked.flush({reason}, REFUSED);
      await drained();
      const field = fieldLabelled(page(), 'New password');
      expect(alerts()).toEqual([reason]);
      expect(descriptionOf(field)).toContain(reason);
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(statuses()).toEqual([]);
    }
  );

  it.each([
    [
      'the present password is wrong',
      {reason: 'The present password is not right. Nothing was changed.'},
      NOT_ALLOWED,
      'The present password is not right. Nothing was changed.',
    ],
    [
      'too many wrong tries were made, with the minutes to wait',
      {reason: 'Too many wrong tries. Try again in 15 minutes.'},
      TOO_MANY_REQUESTS,
      'Too many wrong tries. Try again in 15 minutes.',
    ],
    [
      'the server is busy',
      {
        reason:
          'The server is busy with other sign-ins. Try again in a moment.',
      },
      SERVER_BUSY,
      'The server is busy with other sign-ins. Try again in a moment.',
    ],
    ['the server fails', null, SERVER_FAILED, OTHER_PROBLEM],
  ])(
    'says why the password was not changed, and not that it was, where %s',
    async (_kind, answer, status, says) => {
      // Arrange
      await open();

      // Act
      changePassword();

      // Assert
      const asked = await askedToChangeIt();
      asked.flush(answer, status);
      await drained();
      expect(alerts()).toEqual([says]);
      expect(statuses()).toEqual([]);
      expect(textsOf(page(), 'h1')).toEqual(['Change your password']);
    }
  );

  it('says why the password was not changed, and not that it was, at neither field, where who is signed in used a key', async () => {
    // Arrange
    const reason =
      "You signed in with no account of this server's, so there is no password to change.";
    session = {
      way: 'keys',
      caller: {role: 'reader', name: null, account: false},
    };
    await open();

    // Act
    changePassword();

    // Assert
    const asked = await askedToChangeIt();
    asked.flush({reason}, NOT_ALLOWED);
    await drained();
    const fields = ['Present password', 'New password'].map(name =>
      fieldLabelled(page(), name)
    );
    expect(alerts()).toEqual([reason]);
    expect(statuses()).toEqual([]);
    expect(textsOf(page(), 'h1')).toEqual(['Change your password']);
    expect(fields.map(field => field.getAttribute('aria-invalid'))).toEqual([
      'false',
      'false',
    ]);
    expect(
      fields.filter(field => descriptionOf(field).includes(reason))
    ).toEqual([]);
  });

  it('says at the field for the present password, marking it alone as invalid, that it is not right', async () => {
    // Arrange
    const reason = 'The present password is not right. Nothing was changed.';
    await open();

    // Act
    changePassword();

    // Assert
    const asked = await askedToChangeIt();
    asked.flush({reason}, NOT_ALLOWED);
    await drained();
    const marks = ['Present password', 'New password'].map(name =>
      fieldLabelled(page(), name).getAttribute('aria-invalid')
    );
    expect(alerts()).toEqual([reason]);
    expect(descriptionOf(fieldLabelled(page(), 'Present password'))).toContain(
      reason
    );
    expect(marks).toEqual(['true', 'false']);
  });

  it('says the rule of length beside the field for the new password, and marks the field invalid, where the server finds the request too large, with status 413', async () => {
    // Arrange
    await open();
    typeInto(page(), 'Present password', PRESENT);
    typeInto(page(), 'New password', 'a'.repeat(9_000));
    harness.detectChanges();

    // Act
    buttonSaying(page(), 'Change password').click();

    // Assert
    const asked = await askedToChangeIt();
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

  it('says the rule of length at the field for the present password, marking it alone as invalid, where that one is too long and the server finds the request too large, with status 413', async () => {
    // Arrange
    await open();
    typeInto(page(), 'Present password', 'a'.repeat(9_000));
    typeInto(page(), 'New password', NEXT);
    harness.detectChanges();

    // Act
    buttonSaying(page(), 'Change password').click();

    // Assert
    const asked = await askedToChangeIt();
    asked.flush(null, TOO_LARGE);
    await drained();
    const marks = ['Present password', 'New password'].map(name =>
      fieldLabelled(page(), name).getAttribute('aria-invalid')
    );
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]).toContain('A password has 15 to 128 characters.');
    expect(descriptionOf(fieldLabelled(page(), 'Present password'))).toContain(
      'A password has 15 to 128 characters.'
    );
    expect(marks).toEqual(['true', 'false']);
  });

  it('shows the sign-in page where the sign-in was ended before the password is changed', async () => {
    // Arrange
    await open();
    changePassword();
    const asked = await askedToChangeIt();
    session = {way: 'keys', caller: null};

    // Act
    asked.flush(null, NOT_SIGNED_IN);

    // Assert
    await drained();
    expect(textsOf(page(), 'h1')).toEqual(['Sign in']);
  });

  it('sends one request to change the password where Change password is clicked twice', async () => {
    // Arrange
    await open();
    changePassword();
    harness.detectChanges();

    // Act
    buttonSaying(page(), 'Change password').click();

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
    expect(controls).toContain(fieldLabelled(page(), 'Present password'));
    expect(controls).toContain(fieldLabelled(page(), 'New password'));
    expect(controls).toContain(buttonSaying(page(), 'Change password'));
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});
