import {DOCUMENT} from '@angular/common';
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
import {TestBed, type ComponentFixture} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  buttonSaying,
  fieldLabelled,
  textsOf,
  typeInto,
} from '../testing/page_parts.js';
import {SignInPage} from './sign_in_page.js';

const WRONG = 'a-wrong-key-made-for-a-test';
/** A made-up password, its last space a part of it. */
const TYPED = 'some made up words ';

/** What a server answers `GET /api/session` with where nobody is signed in: by its keys, or by a company account. */
const BY_KEYS = {way: 'keys', caller: null};
const BY_COMPANY_ACCOUNT = {way: 'company', caller: null};

const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const TOO_MANY_REQUESTS = {status: 429, statusText: 'Too Many Requests'};
const SERVER_BUSY = {status: 503, statusText: 'Service Unavailable'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';
const NOT_UNDERSTOOD =
  'The server gave an answer this page does not understand.';
const NEEDS_HTTPS =
  'Signing in needs HTTPS. This page was opened without it, so what you send could be read on its way to the server. Open the address that starts with https:// instead, or ask whoever runs this server for it.';

let server: HttpTestingController;
/** What the server says of how to sign in and who is signed in; a test sets it before the page asks. Null leaves the request for the test to answer. */
let session: object | null;
/** The addresses the page asked the browser to load anew, in order. */
let loaded: string[];

/** Answers the open address that says how to sign in, whenever the page asks it while `session` is set; every other request waits for the test. */
const sayingHowToSignIn: HttpInterceptorFn = (request, next) =>
  session !== null && request.method === 'GET' && request.url === '/api/session'
    ? of(new HttpResponse({status: 200, body: session}))
    : next(request);

beforeEach(() => {
  session = BY_KEYS;
  loaded = [];
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sayingHowToSignIn])),
      provideHttpClientTesting(),
      provideRouter([]),
    ],
  });
  TestBed.overrideComponent(SignInPage, {
    add: {providers: [{provide: DOCUMENT, useValue: recordingLoads()}]},
  });
  server = TestBed.inject(HttpTestingController);
});

afterEach(() => {
  // A test that says the page was opened without HTTPS leaves the next one a page as the browser gives it.
  vi.unstubAllGlobals();
});

/** The page's document, except that loading an address records it instead. */
function recordingLoads(): Document {
  const location = {
    origin: document.location.origin,
    assign: (address: string): void => {
      loaded.push(address);
    },
  };
  return new Proxy(document, {
    get(target, key): unknown {
      if (key === 'location') return location;
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

function shownBy(fixture: ComponentFixture<SignInPage>): HTMLElement {
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/** The page once the server has said how to sign in, which it learns a task after it is made. */
async function shownOnceAnswered(
  fixture: ComponentFixture<SignInPage>
): Promise<HTMLElement> {
  fixture.detectChanges();
  await new Promise(resolve => setTimeout(resolve, 0));
  await fixture.whenStable();
  return shownBy(fixture);
}

/** The request the page makes by itself for how to sign in, once it has made it. */
const askedHowToSignIn = (): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'GET', url: '/api/session'}));

/** What every alert on the page says, in order. */
const alerts = (shown: HTMLElement): string[] =>
  [...shown.querySelectorAll('[role=alert]')].map(found =>
    found.textContent.replace(/\s+/g, ' ').trim()
  );

const buttons = (shown: HTMLElement): string[] =>
  [...shown.querySelectorAll('button')].map(found => found.textContent.trim());

function button(shown: HTMLElement, name: string): HTMLButtonElement {
  const found = [...shown.querySelectorAll('button')].find(
    candidate => candidate.textContent.trim() === name
  );
  if (found === undefined) throw new Error(`No button says "${name}".`);
  return found;
}

/** Types an email address and a password, and presses "Sign in". */
function signInWithPassword(
  fixture: ComponentFixture<SignInPage>,
  shown: HTMLElement
): void {
  typeInto(shown, 'Email address', 'ada@example.com');
  typeInto(shown, 'Password', TYPED);
  fixture.detectChanges();
  buttonSaying(shown, 'Sign in').click();
}

/** What the alerts say in the form that holds the button that says `name`. */
function alertsOfTheFormWith(shown: HTMLElement, name: string): string[] {
  const {form} = buttonSaying(shown, name);
  if (form === null) throw new Error(`The button "${name}" is in no form.`);
  return textsOf(form, '[role=alert]');
}

describe('SignInPage, where company sign-in is not set', () => {
  it('shows a form for an email address and a password', async () => {
    // Arrange
    const fixture = TestBed.createComponent(SignInPage);

    // Act
    const shown = await shownOnceAnswered(fixture);

    // Assert
    const {form} = buttonSaying(shown, 'Sign in');
    expect(form === null ? [] : textsOf(form, 'label')).toEqual([
      'Email address',
      'Password',
    ]);
    expect(fieldLabelled(shown, 'Password').type).toBe('password');
    expect(alerts(shown)).toEqual([]);
  });

  it('offers signing in with a key in a second form, under a heading that says so', async () => {
    // Arrange
    const fixture = TestBed.createComponent(SignInPage);

    // Act
    const shown = await shownOnceAnswered(fixture);

    // Assert
    const {form} = buttonSaying(shown, 'Sign in with a key');
    const forms = [...shown.querySelectorAll('form')];
    expect(form === null ? [] : textsOf(form, 'label')).toEqual(['Key']);
    expect(forms).toHaveLength(2);
    expect(forms[1]).toBe(form);
    expect(textsOf(shown, 'h2')).toEqual(['Sign in with a key']);
  });

  it('signs in with the email address and the password as they were typed, both in the body and neither in the address', async () => {
    // Arrange
    const fixture = TestBed.createComponent(SignInPage);
    const shown = await shownOnceAnswered(fixture);

    // Act
    signInWithPassword(fixture, shown);

    // Assert
    const asked = server.expectOne({method: 'POST', url: '/api/session'});
    expect(asked.request.body).toEqual({
      email: 'ada@example.com',
      password: TYPED,
    });
    expect(asked.request.urlWithParams).toBe('/api/session');
    asked.flush({role: 'member'});
    await shownOnceAnswered(fixture);
    expect(alerts(shown)).toEqual([]);
  });

  it.each([
    [
      'the email address or the password is not right, or the account is off',
      null,
      NOT_SIGNED_IN,
      'The email address or the password is not right, or the account is off.',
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
    [
      'the answer names a role the page does not know',
      {role: 'owner'},
      {status: 200, statusText: 'OK'},
      NOT_UNDERSTOOD,
    ],
  ])(
    'says in the form for a password alone why nobody was signed in, without showing the password, where %s',
    async (_kind, answer, status, says) => {
      // Arrange
      const fixture = TestBed.createComponent(SignInPage);
      const shown = await shownOnceAnswered(fixture);

      // Act
      signInWithPassword(fixture, shown);

      // Assert
      server
        .expectOne({method: 'POST', url: '/api/session'})
        .flush(answer, status);
      await shownOnceAnswered(fixture);
      expect(alertsOfTheFormWith(shown, 'Sign in')).toEqual([says]);
      expect(alerts(shown)).toEqual([says]);
      expect(shown.textContent).not.toContain('some made up words');
    }
  );

  it('says in the form for a key alone in how many minutes to try again, where too many wrong tries were made', async () => {
    // Arrange
    const reason = 'Too many wrong tries. Try again in 1 minute.';
    const fixture = TestBed.createComponent(SignInPage);
    const shown = await shownOnceAnswered(fixture);
    typeInto(shown, 'Key', WRONG);
    fixture.detectChanges();

    // Act
    buttonSaying(shown, 'Sign in with a key').click();

    // Assert
    server
      .expectOne({method: 'POST', url: '/api/session'})
      .flush({reason}, TOO_MANY_REQUESTS);
    await shownOnceAnswered(fixture);
    expect(alertsOfTheFormWith(shown, 'Sign in with a key')).toEqual([reason]);
    expect(alerts(shown)).toEqual([reason]);
  });

  it('sends one request to sign in where Sign in is clicked twice', async () => {
    // Arrange
    const fixture = TestBed.createComponent(SignInPage);
    const shown = await shownOnceAnswered(fixture);
    signInWithPassword(fixture, shown);
    fixture.detectChanges();

    // Act
    buttonSaying(shown, 'Sign in').click();

    // Assert
    const asked = server.match({method: 'POST', url: '/api/session'});
    expect(asked).toHaveLength(1);
    for (const request of asked) request.flush(null, NOT_SIGNED_IN);
    await shownOnceAnswered(fixture);
  });
});

describe('SignInPage', () => {
  it('says a key was refused, without showing it', async () => {
    // Arrange
    const fixture = TestBed.createComponent(SignInPage);
    const shown = await shownOnceAnswered(fixture);
    typeInto(shown, 'Key', WRONG);
    fixture.detectChanges();

    // Act
    buttonSaying(shown, 'Sign in with a key').click();

    // Assert
    server
      .expectOne('/api/session')
      .flush(null, {status: 401, statusText: 'Unauthorized'});
    await fixture.whenStable();
    fixture.detectChanges();
    expect(shown.querySelector('[role=alert]')?.textContent.trim()).toBe(
      'The server did not take that key. Check it and try again.'
    );
    expect(shown.textContent).not.toContain(WRONG);
    expect(shown.textContent).not.toContain('neither');
  });

  it('says signing in needs HTTPS where the page was opened without it', () => {
    // Arrange
    vi.stubGlobal('isSecureContext', false);
    const fixture = TestBed.createComponent(SignInPage);

    // Act
    const shown = shownBy(fixture);

    // Assert
    expect(alerts(shown)).toEqual([NEEDS_HTTPS]);
  });

  it('says signing in needs HTTPS without a word of a key, where company sign-in is set and the page was opened without it', async () => {
    // Arrange
    session = BY_COMPANY_ACCOUNT;
    vi.stubGlobal('isSecureContext', false);
    const fixture = TestBed.createComponent(SignInPage);

    // Act
    const shown = await shownOnceAnswered(fixture);

    // Assert
    expect(alerts(shown)).toEqual([NEEDS_HTTPS]);
    expect(shown.textContent).not.toMatch(/\bkey\b/i);
    expect(buttons(shown)).toEqual([]);
  });

  it('says it is loading how to sign in while the server has not said', async () => {
    // Arrange
    session = null;
    const fixture = TestBed.createComponent(SignInPage);

    // Act
    const shown = shownBy(fixture);

    // Assert
    const asked = await askedHowToSignIn();
    const statuses = [...shown.querySelectorAll('[role=status]')].map(found =>
      found.textContent.trim()
    );
    expect(statuses).toEqual(['Loading how to sign in…']);
    expect(buttons(shown)).toEqual([]);
    expect(shown.querySelector('input')).toBeNull();
    asked.flush(BY_KEYS);
    await fixture.whenStable();
  });

  it('says why where the server fails to say how to sign in, and offers to try again', async () => {
    // Arrange
    session = null;
    const fixture = TestBed.createComponent(SignInPage);
    fixture.detectChanges();
    const asked = await askedHowToSignIn();

    // Act
    asked.flush(null, SERVER_FAILED);

    // Assert
    const shown = await shownOnceAnswered(fixture);
    expect(alerts(shown)).toEqual([OTHER_PROBLEM]);
    expect(buttons(shown)).toEqual(['Try again']);
    expect(shown.querySelector('input')).toBeNull();
  });

  it('asks how to sign in again on "Try again", and shows the way the server then gives', async () => {
    // Arrange
    session = null;
    const fixture = TestBed.createComponent(SignInPage);
    fixture.detectChanges();
    const failed = await askedHowToSignIn();
    failed.flush(null, SERVER_FAILED);
    const shown = await shownOnceAnswered(fixture);

    // Act
    button(shown, 'Try again').click();

    // Assert
    const again = await askedHowToSignIn();
    again.flush(BY_COMPANY_ACCOUNT);
    await shownOnceAnswered(fixture);
    expect(alerts(shown)).toEqual([]);
    expect(buttons(shown)).toEqual(['Sign in with your company account']);
  });

  it('moves the focus to the page’s heading where the way to sign in loads after "Try again"', async () => {
    // Arrange
    session = null;
    const fixture = TestBed.createComponent(SignInPage);
    fixture.detectChanges();
    const failed = await askedHowToSignIn();
    failed.flush(null, SERVER_FAILED);
    const shown = await shownOnceAnswered(fixture);
    button(shown, 'Try again').focus();

    // Act
    button(shown, 'Try again').click();

    // Assert
    const again = await askedHowToSignIn();
    again.flush(BY_COMPANY_ACCOUNT);
    await shownOnceAnswered(fixture);
    const focused = document.activeElement;
    expect(buttons(shown)).toEqual(['Sign in with your company account']);
    expect(focused?.tagName).toBe('H1');
    expect(focused).toBe(shown.querySelector('h1'));
  });

  it('leaves the focus off the page’s heading where the way to sign in loads without "Try again"', async () => {
    // Arrange
    session = BY_COMPANY_ACCOUNT;
    const fixture = TestBed.createComponent(SignInPage);

    // Act
    const shown = await shownOnceAnswered(fixture);

    // Assert
    expect(buttons(shown)).toEqual(['Sign in with your company account']);
    expect(document.activeElement).toBe(document.body);
  });

  it('shows a control named "Sign in with your company account" in place of the field for a key, where company sign-in is set', async () => {
    // Arrange
    session = BY_COMPANY_ACCOUNT;
    const fixture = TestBed.createComponent(SignInPage);

    // Act
    const shown = await shownOnceAnswered(fixture);

    // Assert
    expect(buttons(shown)).toEqual(['Sign in with your company account']);
    expect(shown.querySelector('input')).toBeNull();
    expect(shown.querySelector('h1')?.textContent.trim()).toBe('Sign in');
  });

  it('says nothing of a key where company sign-in is set', async () => {
    // Arrange
    session = BY_COMPANY_ACCOUNT;
    const fixture = TestBed.createComponent(SignInPage);

    // Act
    const shown = await shownOnceAnswered(fixture);

    // Assert
    expect(shown.textContent).not.toMatch(/\bkey\b/i);
    expect(shown.querySelector('[role=alert]')).toBeNull();
  });

  it('sends the person to the organisation’s identity provider when they use the control', async () => {
    // Arrange
    session = BY_COMPANY_ACCOUNT;
    const fixture = TestBed.createComponent(SignInPage);
    const shown = await shownOnceAnswered(fixture);

    // Act
    button(shown, 'Sign in with your company account').click();

    // Assert
    expect(loaded).toEqual(['/oauth2/authorization/company']);
    server.expectNone('/api/session');
  });
});
