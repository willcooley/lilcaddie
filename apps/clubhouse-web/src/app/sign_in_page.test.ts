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
import {SignInPage} from './sign_in_page.js';

const WRONG = 'a-wrong-key-made-for-a-test';

/** What a server answers `GET /api/session` with where nobody is signed in: by its keys, or by a company account. */
const BY_KEYS = {way: 'keys', caller: null};
const BY_COMPANY_ACCOUNT = {way: 'company', caller: null};

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';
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

describe('SignInPage', () => {
  it('says a key was refused, without showing it', async () => {
    // Arrange
    const fixture = TestBed.createComponent(SignInPage);
    const shown = await shownOnceAnswered(fixture);
    const field = shown.querySelector('input');
    if (field === null) throw new Error('No field asks for a key.');
    field.value = WRONG;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // Act
    shown.querySelector('button')?.click();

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
