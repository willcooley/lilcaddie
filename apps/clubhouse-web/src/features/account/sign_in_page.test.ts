import {describe, expect, it, vi} from 'vitest';

import {done, type OpenPage, openPage} from '../../testing/page.js';
import {
  buttonSaying,
  fieldLabelled,
  textsOf,
  typeInto,
} from '../../testing/page_parts.js';

const WRONG = 'a-wrong-key-made-for-a-test';
/** A made-up password, its last space a part of it. */
const TYPED = 'some made up words ';

/** What a server answers `GET /api/session` with where nobody is signed in: by its keys, or by a company account. */
const BY_KEYS = {way: 'keys', caller: null};
const BY_COMPANY_ACCOUNT = {way: 'company', caller: null};

const SESSION = {method: 'GET', url: '/api/session'};
const SIGNING_IN = {method: 'POST', url: '/api/session'};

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
const NOT_COMPLETED =
  'The sign-in could not be completed. Try again, or ask whoever runs this server.';
const COMPANY = 'Sign in with your company account';

/**
 * Opens an address nobody is signed in for, where the sign-in page then stands. The page there asks for `request`,
 * which is refused; what the server says of how to sign in is `session`, or left to the test where that is null.
 */
async function opened(
  session: object | null,
  address = '/people',
  request = '/api/accounts'
): Promise<OpenPage> {
  const page = await openPage(address, {session});
  await page.answer({method: 'GET', url: request}, null, NOT_SIGNED_IN);
  return page;
}

function shownBy(page: OpenPage): HTMLElement {
  const main = page.root.querySelector('main');
  if (main === null) throw new Error('No page is shown.');
  return main;
}

const alerts = (page: OpenPage): string[] =>
  textsOf(shownBy(page), '[role=alert]');
const controls = (page: OpenPage): string[] =>
  textsOf(shownBy(page), 'button, a');

/** Types an email address and a password, and presses "Sign in". */
async function signInWithPassword(page: OpenPage): Promise<void> {
  await done(() => {
    typeInto(shownBy(page), 'Email address', 'ada@example.com');
    typeInto(shownBy(page), 'Password', TYPED);
  });
  await done(() => {
    buttonSaying(shownBy(page), 'Sign in').click();
  });
}

async function signInWithKey(page: OpenPage): Promise<void> {
  await done(() => {
    typeInto(shownBy(page), 'Key', WRONG);
  });
  await done(() => {
    buttonSaying(shownBy(page), 'Sign in with a key').click();
  });
}

/** What the alerts say in the form that holds the button that says `name`. */
function alertsOfTheFormWith(page: OpenPage, name: string): string[] {
  const {form} = buttonSaying(shownBy(page), name);
  if (form === null) throw new Error(`The button "${name}" is in no form.`);
  return textsOf(form, '[role=alert]');
}

describe('the sign-in page, where company sign-in is not set', () => {
  it('shows a form for an email address and a password', async () => {
    // Act
    const page = await opened(BY_KEYS);

    // Assert
    const {form} = buttonSaying(shownBy(page), 'Sign in');
    expect(form === null ? [] : textsOf(form, 'label')).toEqual([
      'Email address',
      'Password',
    ]);
    expect(fieldLabelled(shownBy(page), 'Password').type).toBe('password');
    expect(alerts(page)).toEqual([]);
  });

  it('takes the email address in a text field that asks for the keyboard for addresses', async () => {
    // Act
    const page = await opened(BY_KEYS);

    // Assert
    const field = fieldLabelled(shownBy(page), 'Email address');
    expect(field.type).toBe('text');
    expect(field.getAttribute('inputmode')).toBe('email');
  });

  it('offers signing in with a key in a second form, under a heading that says so', async () => {
    // Act
    const page = await opened(BY_KEYS);

    // Assert
    const {form} = buttonSaying(shownBy(page), 'Sign in with a key');
    const forms = [...shownBy(page).querySelectorAll('form')];
    expect(form === null ? [] : textsOf(form, 'label')).toEqual(['Key']);
    expect(forms).toHaveLength(2);
    expect(forms[1]).toBe(form);
    expect(textsOf(shownBy(page), 'h2')).toEqual(['Sign in with a key']);
  });

  it('signs in with the email address and the password as they were typed, both in the body and neither in the address, then shows anew what the address asked for', async () => {
    // Arrange
    const page = await opened(BY_KEYS);

    // Act
    await signInWithPassword(page);

    // Assert
    const asked = page.server.expectOne(SIGNING_IN);
    expect(asked.body).toEqual({email: 'ada@example.com', password: TYPED});
    await done(() => {
      asked.flush({role: 'administrator'});
    });
    page.server.expectOne({method: 'GET', url: '/api/accounts'});
    expect(textsOf(page.root, 'h1')).toEqual(['People']);
    expect(window.location.pathname).toBe('/people');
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
      const page = await opened(BY_KEYS);
      await signInWithPassword(page);

      // Act
      await page.answer(SIGNING_IN, answer, status);

      // Assert
      expect(alertsOfTheFormWith(page, 'Sign in')).toEqual([says]);
      expect(alerts(page)).toEqual([says]);
      expect(shownBy(page).textContent).not.toContain('some made up words');
    }
  );

  it('says in the form for a key alone in how many minutes to try again, where too many wrong tries were made', async () => {
    // Arrange
    const reason = 'Too many wrong tries. Try again in 1 minute.';
    const page = await opened(BY_KEYS);
    await signInWithKey(page);

    // Act
    await page.answer(SIGNING_IN, {reason}, TOO_MANY_REQUESTS);

    // Assert
    expect(alertsOfTheFormWith(page, 'Sign in with a key')).toEqual([reason]);
    expect(alerts(page)).toEqual([reason]);
  });

  it('sends one request to sign in where Sign in is clicked twice', async () => {
    // Arrange
    const page = await opened(BY_KEYS);
    await signInWithPassword(page);

    // Act
    await done(() => {
      buttonSaying(shownBy(page), 'Sign in').click();
    });

    // Assert
    expect(page.server.match(SIGNING_IN)).toHaveLength(1);
  });

  it('says a key was refused, without showing it', async () => {
    // Arrange
    const page = await opened(BY_KEYS);
    await signInWithKey(page);

    // Act
    await page.answer(SIGNING_IN, null, NOT_SIGNED_IN);

    // Assert
    expect(alerts(page)).toEqual([
      'The server did not take that key. Check it and try again.',
    ]);
    expect(shownBy(page).textContent).not.toContain(WRONG);
    expect(shownBy(page).textContent).not.toContain('neither');
  });
});

describe('the sign-in page', () => {
  it('says signing in needs HTTPS where the page was opened without it', async () => {
    // Arrange
    vi.stubGlobal('isSecureContext', false);

    // Act
    const page = await opened(BY_KEYS);

    // Assert
    expect(alerts(page)).toEqual([NEEDS_HTTPS]);
    expect(shownBy(page).querySelector('input')).toBeNull();
  });

  it('says signing in needs HTTPS without a word of a key, where company sign-in is set and the page was opened without it', async () => {
    // Arrange
    vi.stubGlobal('isSecureContext', false);

    // Act
    const page = await opened(BY_COMPANY_ACCOUNT);

    // Assert
    expect(alerts(page)).toEqual([NEEDS_HTTPS]);
    expect(shownBy(page).textContent).not.toMatch(/\bkey\b/i);
    expect(controls(page)).toEqual([]);
  });

  it('says it is loading how to sign in while the server has not said, its heading shown', async () => {
    // Act
    const page = await opened(null);

    // Assert
    expect(textsOf(shownBy(page), 'h1')).toEqual(['Sign in']);
    expect(shownBy(page).textContent).toContain('Loading how to sign in…');
    expect(controls(page)).toEqual([]);
    expect(shownBy(page).querySelector('input')).toBeNull();
  });

  it('says why where the server fails to say how to sign in, and offers to try again', async () => {
    // Arrange
    const page = await opened(null);

    // Act
    await page.answer(SESSION, null, SERVER_FAILED);

    // Assert
    expect(alerts(page)).toEqual([OTHER_PROBLEM]);
    expect(controls(page)).toEqual(['Try again']);
    expect(shownBy(page).querySelector('input')).toBeNull();
  });

  it('asks how to sign in again on "Try again", shows the way the server then gives, and moves the focus to the page’s heading', async () => {
    // Arrange
    const page = await opened(null);
    await page.answer(SESSION, null, SERVER_FAILED);
    const tryAgain = buttonSaying(shownBy(page), 'Try again');
    tryAgain.focus();

    // Act
    await done(() => {
      tryAgain.click();
    });

    // Assert
    await page.answer(SESSION, BY_COMPANY_ACCOUNT);
    expect(alerts(page)).toEqual([]);
    expect(controls(page)).toEqual([COMPANY]);
    expect(document.activeElement).toBe(shownBy(page).querySelector('h1'));
  });

  it('leaves the focus where it is where the way to sign in loads without "Try again"', async () => {
    // Arrange
    const page = await opened(null);
    const elsewhere = page.root.querySelector('header button');
    if (!(elsewhere instanceof HTMLElement)) throw new Error('No button.');
    elsewhere.focus();

    // Act
    await page.answer(SESSION, BY_COMPANY_ACCOUNT);

    // Assert
    expect(controls(page)).toEqual([COMPANY]);
    expect(document.activeElement).toBe(elsewhere);
  });

  it('shows a link named "Sign in with your company account" in place of the forms, without a word of a key, where company sign-in is set', async () => {
    // Act
    const page = await opened(BY_COMPANY_ACCOUNT);

    // Assert
    expect(controls(page)).toEqual([COMPANY]);
    expect(shownBy(page).querySelector('input')).toBeNull();
    expect(textsOf(page.root, 'h1')).toEqual(['Sign in']);
    expect(shownBy(page).textContent).not.toMatch(/\bkey\b/i);
    expect(alerts(page)).toEqual([]);
  });

  it('has the browser itself go to the organisation’s identity provider when the link is followed', async () => {
    // Arrange
    const page = await opened(BY_COMPANY_ACCOUNT);
    const link = shownBy(page).querySelector('a');
    const leftToTheBrowser: boolean[] = [];
    const heard = (click: MouseEvent): void => {
      leftToTheBrowser.push(!click.defaultPrevented);
      // jsdom goes to no other document.
      click.preventDefault();
    };
    window.addEventListener('click', heard);

    // Act
    await done(() => {
      link?.click();
    });

    // Assert
    window.removeEventListener('click', heard);
    expect(link?.getAttribute('href')).toBe('/oauth2/authorization/company');
    expect(leftToTheBrowser).toEqual([true]);
    page.server.expectNone('/api/session');
  });
});

describe('the sign-in page after the identity provider refused', () => {
  it.each([
    ['the sign-in could not be completed', 'refused', NOT_COMPLETED],
    [
      'the account has no verified email address',
      'no-verified-email',
      'Your company account has no verified email address, so Clubhouse cannot tell who you are.',
    ],
  ])(
    'signs nobody in, showing the sign-in page with a line saying %s',
    async (_kind, mark, line) => {
      // Act
      const page = await opened(BY_COMPANY_ACCOUNT, `/people?sign-in=${mark}`);

      // Assert
      expect(alerts(page)).toEqual([line]);
      expect(textsOf(page.root, 'h1')).toEqual(['Sign in']);
      expect(controls(page)).toEqual([COMPANY]);
    }
  );

  it('says nothing of a mark it does not know, and takes it out of the address', async () => {
    // Act
    const page = await opened(BY_COMPANY_ACCOUNT, '/people?sign-in=other');

    // Assert
    expect(alerts(page)).toEqual([]);
    expect(window.location.search).toBe('');
  });

  it('takes the mark of the refused sign-in out of the address once it is read, the line still shown', async () => {
    // Act
    const page = await opened(BY_COMPANY_ACCOUNT, '/people?sign-in=refused');

    // Assert
    expect(alerts(page)).toEqual([NOT_COMPLETED]);
    expect(window.location.href).not.toContain('sign-in');
  });

  it('takes only the mark of the refused sign-in out of the address, keeping the path and what else it asks, the line still shown', async () => {
    // Act
    const page = await opened(
      BY_COMPANY_ACCOUNT,
      '/people?x=1&sign-in=refused'
    );

    // Assert
    expect(alerts(page)).toEqual([NOT_COMPLETED]);
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      '/people?x=1'
    );
  });
});
