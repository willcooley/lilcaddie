import axe from 'axe-core';
import {afterEach, describe, expect, it} from 'vitest';

import {done, type OpenPage, openPage} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  descriptionOf,
  fieldLabelled,
  textsOf,
  typeInto,
} from '../../testing/page_parts.js';

const PASSWORD = {method: 'POST', url: '/api/session/password'};
const SESSION = {method: 'GET', url: '/api/session'};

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

const MEMBER = {
  way: 'keys',
  caller: {role: 'member', name: 'Ada Example', account: true},
};
const NOBODY = {way: 'keys', caller: null};

let opened: OpenPage;

async function open(session: object | null = MEMBER): Promise<void> {
  opened = await openPage('/change-password', {session});
}

afterEach(() => {
  opened.server.verify();
});

function page(): HTMLElement {
  const main = opened.root.querySelector('main');
  if (main === null) throw new Error('No page is shown.');
  return main;
}

/** Types the present password and a new one, and presses the button that changes it. */
async function changePassword(present = PRESENT, next = NEXT): Promise<void> {
  await done(() => {
    typeInto(page(), 'Present password', present);
    typeInto(page(), 'New password', next);
  });
  await done(() => {
    buttonSaying(page(), 'Change password').click();
  });
}

const headings = (): string[] => textsOf(page(), 'h1');
const alerts = (): string[] => textsOf(page(), '[role=alert]');
const statuses = (): string[] => textsOf(page(), '[role=status]');
/** Whether each password field, the present one first, is marked as invalid. */
const marks = (): boolean[] =>
  ['Present password', 'New password'].map(
    name => fieldLabelled(page(), name).getAttribute('aria-invalid') === 'true'
  );

describe('the page that changes a password', () => {
  it('shows the sign-in page in its place where nobody is signed in, at the same address', async () => {
    // Act
    await open(NOBODY);

    // Assert
    expect(headings()).toEqual(['Sign in']);
    expect(window.location.pathname).toBe('/change-password');
  });

  it('is shown once somebody signed in on the sign-in page that stood in its place', async () => {
    // Arrange
    await open(null);
    await opened.answer(SESSION, NOBODY);
    await opened.answer(SESSION, NOBODY);
    await done(() => {
      typeInto(page(), 'Key', 'a-key-made-for-a-test');
    });
    await done(() => {
      buttonSaying(page(), 'Sign in with a key').click();
    });

    // Act
    await opened.answer(
      {method: 'POST', url: '/api/session'},
      {role: 'reader', name: 'reader'}
    );

    // Assert
    await opened.answer(SESSION, MEMBER);
    expect(headings()).toEqual(['Change your password']);
    expect(fieldLabelled(page(), 'Present password').value).toBe('');
  });

  it('shows its heading and no field while the server has yet to say who is signed in', async () => {
    // Act
    await open(null);

    // Assert
    expect(headings()).toEqual(['Change your password']);
    expect(page().querySelector('input')).toBeNull();
    await opened.answer(SESSION, MEMBER);
    expect(fieldLabelled(page(), 'Present password').value).toBe('');
  });

  it('is shown where the server fails to say who is signed in', async () => {
    // Arrange
    await open(null);

    // Act
    await opened.answer(SESSION, null, SERVER_FAILED);

    // Assert
    expect(headings()).toEqual(['Change your password']);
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
    await changePassword();

    // Assert
    const asked = opened.server.expectOne(PASSWORD);
    expect(asked.body).toEqual({present: PRESENT, password: NEXT});
    await done(() => {
      asked.flush(null, NO_CONTENT);
    });
    expect(statuses()).toEqual(['Your password was changed.']);
    expect(alerts()).toEqual([]);
  });

  it('holds neither password any more once the password is changed', async () => {
    // Arrange
    await open();
    await changePassword();

    // Act
    await opened.answer(PASSWORD, null, NO_CONTENT);

    // Assert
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
      await changePassword();

      // Act
      await opened.answer(PASSWORD, {reason}, REFUSED);

      // Assert
      expect(alerts()).toEqual([reason]);
      expect(descriptionOf(fieldLabelled(page(), 'New password'))).toContain(
        reason
      );
      expect(marks()).toEqual([false, true]);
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
      await changePassword();

      // Act
      await opened.answer(PASSWORD, answer, status);

      // Assert
      expect(alerts()).toEqual([says]);
      expect(statuses()).toEqual([]);
      expect(headings()).toEqual(['Change your password']);
    }
  );

  it('says why the password was not changed, and not that it was, at neither field, where who is signed in used a key', async () => {
    // Arrange
    const reason =
      "You signed in with no account of this server's, so there is no password to change.";
    await open({
      way: 'keys',
      caller: {role: 'reader', name: null, account: false},
    });
    await changePassword();

    // Act
    await opened.answer(PASSWORD, {reason}, NOT_ALLOWED);

    // Assert
    const described = ['Present password', 'New password'].filter(name =>
      descriptionOf(fieldLabelled(page(), name)).includes(reason)
    );
    expect(alerts()).toEqual([reason]);
    expect(statuses()).toEqual([]);
    expect(headings()).toEqual(['Change your password']);
    expect(marks()).toEqual([false, false]);
    expect(described).toEqual([]);
  });

  it('says at the field for the present password, marking it alone as invalid, that it is not right', async () => {
    // Arrange
    const reason = 'The present password is not right. Nothing was changed.';
    await open();
    await changePassword();

    // Act
    await opened.answer(PASSWORD, {reason}, NOT_ALLOWED);

    // Assert
    expect(alerts()).toEqual([reason]);
    expect(descriptionOf(fieldLabelled(page(), 'Present password'))).toContain(
      reason
    );
    expect(marks()).toEqual([true, false]);
  });

  it('says the rule of length beside the field for the new password, and marks the field invalid, where the server finds the request too large, with status 413', async () => {
    // Arrange
    await open();
    await changePassword(PRESENT, 'a'.repeat(9_000));

    // Act
    await opened.answer(PASSWORD, null, TOO_LARGE);

    // Assert
    const describedBy =
      fieldLabelled(page(), 'New password').getAttribute('aria-describedby') ??
      '';
    const refusal = page().querySelector('[role=alert]');
    expect(alerts()).toEqual(['A password has 15 to 128 characters.']);
    // The rules that always describe the field say its length too, so what the words are is not enough.
    expect(describedBy.split(' ')).toContain(refusal?.id);
    expect(marks()).toEqual([false, true]);
  });

  it('says the rule of length at the field for the present password, marking it alone as invalid, where that one is too long and the server finds the request too large, with status 413', async () => {
    // Arrange
    await open();
    await changePassword('a'.repeat(9_000), NEXT);

    // Act
    await opened.answer(PASSWORD, null, TOO_LARGE);

    // Assert
    expect(alerts()).toEqual(['A password has 15 to 128 characters.']);
    expect(descriptionOf(fieldLabelled(page(), 'Present password'))).toContain(
      'A password has 15 to 128 characters.'
    );
    expect(marks()).toEqual([true, false]);
  });

  it('shows the sign-in page where the sign-in was ended before the password is changed', async () => {
    // Arrange
    await open();
    await changePassword();

    // Act
    await opened.answer(PASSWORD, null, NOT_SIGNED_IN);

    // Assert
    expect(headings()).toEqual(['Sign in']);
  });

  it('sends one request to change the password where Change password is clicked twice', async () => {
    // Arrange
    await open();
    await changePassword();

    // Act
    await done(() => {
      buttonSaying(page(), 'Change password').click();
    });

    // Assert
    expect(opened.server.match(PASSWORD)).toHaveLength(1);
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
