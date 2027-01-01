import axe from 'axe-core';
import {afterEach, describe, expect, it} from 'vitest';

import {done, type OpenPage, openPage} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  descriptionOf,
  fieldLabelled,
  textOf,
  textsOf,
  typeInto,
} from '../../testing/page_parts.js';

const OPENING = {method: 'POST', url: '/api/setup-links/opening'};
const PASSWORD = {method: 'POST', url: '/api/setup-links/password'};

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

const NOBODY = {way: 'keys', caller: null};

/** Whose account the setup link is for, as the server says it. */
const ada = {name: 'Ada Example', email: 'ada@example.com'};
/** Whose account another setup link is for. */
const linus = {name: 'Linus Example', email: 'linus@example.com'};

let shown: OpenPage;

/** Opens the setup link, and leaves the request that asks whose it is waiting. */
async function opened(session: object = NOBODY): Promise<void> {
  shown = await openPage(`/set-password#${SECRET}`, {session});
}

/** Opens the setup link, and says it is for the account `ada`. */
async function open(session: object = NOBODY): Promise<void> {
  await opened(session);
  await shown.answer(OPENING, ada);
}

/** Opens another setup link over the page, and says it is for the account `linus`. */
async function openAnother(): Promise<void> {
  await shown.go(`/set-password#${ANOTHER_SECRET}`);
  await shown.answer(OPENING, linus);
}

afterEach(() => {
  shown.server.verify();
});

function page(): HTMLElement {
  const main = shown.root.querySelector('main');
  if (main === null) throw new Error('No page is shown.');
  return main;
}

/** Types a new password, and presses the button that sets it. */
async function setPassword(password = TYPED): Promise<void> {
  await done(() => {
    typeInto(page(), 'New password', password);
  });
  await done(() => {
    buttonSaying(page(), 'Set password').click();
  });
}

/** The address, with what follows its `#`. */
const address = (): string =>
  `${window.location.pathname}${window.location.search}${window.location.hash}`;

/** Goes through the browser's history, which jsdom does in a later task. */
async function travel(by: number): Promise<void> {
  const arrived = new Promise(resolve => {
    window.addEventListener('popstate', resolve, {once: true});
  });
  window.history.go(by);
  await arrived;
  await done(() => undefined);
}

const alerts = (): string[] => textsOf(page(), '[role=alert]');

describe('the page a setup link opens', () => {
  it('shows the name and email address of the account, with a field for a new password', async () => {
    // Arrange
    await opened();

    // Act
    await shown.answer(OPENING, ada);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Set your password']);
    expect(textOf(page())).toContain(
      'This is the account of Ada Example, who signs in with the email address ada@example.com.'
    );
    expect(fieldLabelled(page(), 'New password').type).toBe('password');
    expect(buttonSaying(page(), 'Set password').type).toBe('submit');
    expect(alerts()).toEqual([]);
  });

  it('sends the secret of the link in the body of its request, and not in its address', async () => {
    // Act
    await opened();

    // Assert
    expect(shown.server.requests()).toEqual(['POST /api/setup-links/opening']);
    expect(shown.server.expectOne(OPENING).body).toEqual({secret: SECRET});
  });

  it('takes the secret out of the address before the server has answered', async () => {
    // Act
    await opened();

    // Assert
    expect(address()).toBe('/set-password');
    await shown.answer(OPENING, ada);
  });

  it('takes the secret of a link followed over another page out of the browser’s history too', async () => {
    // Arrange
    shown = await openPage('/set-password', {session: NOBODY});

    // Act
    await shown.go(`/set-password#${SECRET}`);

    // Assert
    await shown.answer(OPENING, ada);
    const now = address();
    await travel(-1);
    const before = address();
    await travel(1);
    expect([before, now, address()]).toEqual([
      '/set-password',
      '/set-password',
      '/set-password',
    ]);
  });

  it('takes nothing of another page’s address for a secret as it is left', async () => {
    // Arrange
    await open();

    // Act
    await shown.go('/change-password#a-part');

    // Assert
    expect(address()).toBe('/change-password#a-part');
    shown.server.expectNone(OPENING);
  });

  it('says where it is loaded anew, with no secret in its address, that the link cannot be used and to open it again from where it was sent, asking the server nothing', async () => {
    // Act
    shown = await openPage('/set-password', {session: NOBODY});

    // Assert
    shown.server.expectNone(OPENING);
    expect(alerts()).toEqual([
      'This link cannot be used. Ask an administrator for a new one. If you loaded this page anew, open the link again from where it was sent: it works while it is unused.',
    ]);
    expect(page().querySelector('input')).toBeNull();
  });

  it('takes the secret out of the address again where the same setup link is opened a second time over the page', async () => {
    // Arrange
    await open();
    const heard = new Promise(resolve => {
      window.addEventListener('hashchange', resolve, {once: true});
    });

    // Act
    window.location.hash = SECRET;

    // Assert
    const writtenByTheBrowser = address();
    await heard;
    await done(() => {
      // A browser tells of it as of any other step in its history, as jsdom does not.
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(writtenByTheBrowser).toBe(`/set-password#${SECRET}`);
    expect(address()).toBe('/set-password');
    expect(textOf(page())).toContain('ada@example.com');
  });

  it('shows whose account another setup link opened over the page is for, holding neither the password typed for the first nor its refusal', async () => {
    // Arrange
    await open();
    await setPassword();
    await shown.answer(
      PASSWORD,
      {reason: 'A password has 15 to 128 characters. Nothing was changed.'},
      REFUSED
    );
    const saidOfTheFirst = alerts();

    // Act
    await openAnother();

    // Assert
    expect(saidOfTheFirst).toHaveLength(1);
    expect(textOf(page())).toContain('linus@example.com');
    expect(textOf(page())).not.toContain('ada@example.com');
    expect(fieldLabelled(page(), 'New password').value).toBe('');
    expect(alerts()).toEqual([]);
    expect(address()).toBe('/set-password');
  });

  it('sets the password by another setup link opened while the first was still being used, and does not take the first’s answer for its own', async () => {
    // Arrange
    await open();
    await setPassword();
    const first = shown.server.expectOne(PASSWORD);
    await openAnother();

    // Act
    await setPassword();

    // Assert
    const second = shown.server.expectOne(PASSWORD);
    await done(() => {
      first.flush(null, NO_CONTENT);
    });
    const saidAfterTheFirst = textOf(page());
    await done(() => {
      second.flush(null, NO_CONTENT);
    });
    expect(second.body).toEqual({secret: ANOTHER_SECRET, password: TYPED});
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
    expect(shown.root.innerHTML).not.toContain(SECRET);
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
    await setPassword();

    // Assert
    const asked = shown.server.expectOne(PASSWORD);
    expect(asked.body).toEqual({secret: SECRET, password: TYPED});
    await done(() => {
      asked.flush(null, NO_CONTENT);
    });
    const links = [...page().querySelectorAll('a')].map(link => [
      textOf(link),
      link.getAttribute('href'),
    ]);
    expect(textsOf(page(), '[role=status]')).toEqual([
      'Your password is set. You can sign in with it now.',
    ]);
    expect(links).toEqual([['Go to the sign-in form', '/']]);
    expect(alerts()).toEqual([]);
  });

  it('moves the focus to the page’s heading once the password is set', async () => {
    // Arrange
    await open();
    buttonSaying(page(), 'Set password').focus();
    await setPassword();

    // Act
    await shown.answer(PASSWORD, null, NO_CONTENT);

    // Assert
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('says to sign out first, and leads to no sign-in form, once the password is set where somebody else is signed in', async () => {
    // Arrange
    await open({
      way: 'keys',
      caller: {role: 'member', name: 'Grace Example', account: true},
    });
    await setPassword();

    // Act
    await shown.answer(PASSWORD, null, NO_CONTENT);

    // Assert
    expect(textsOf(page(), '[role=status]')).toEqual([
      'Your password is set. Sign out, then sign in with it.',
    ]);
    expect(textsOf(page(), 'a')).toEqual([]);
  });

  it('holds the password no more once it is set', async () => {
    // Arrange
    await open();
    await setPassword();

    // Act
    await shown.answer(PASSWORD, null, NO_CONTENT);

    // Assert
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
      await setPassword();

      // Act
      await shown.answer(PASSWORD, {reason}, REFUSED);

      // Assert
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
    await setPassword('a'.repeat(9_000));

    // Act
    await shown.answer(PASSWORD, null, TOO_LARGE);

    // Assert
    const field = fieldLabelled(page(), 'New password');
    const describedBy = field.getAttribute('aria-describedby') ?? '';
    const refusal = page().querySelector('[role=alert]');
    expect(alerts()).toEqual(['A password has 15 to 128 characters.']);
    // The rules that always describe the field say its length too, so what the words are is not enough.
    expect(describedBy.split(' ')).toContain(refusal?.id);
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('shows no refusal of the password before while another one is being set', async () => {
    // Arrange
    const reason = 'A password has 15 to 128 characters. Nothing was changed.';
    await open();
    await setPassword();
    await shown.answer(PASSWORD, {reason}, REFUSED);
    const saidOfTheFirst = alerts();

    // Act
    await setPassword();

    // Assert
    expect(saidOfTheFirst).toEqual([reason]);
    expect(alerts()).toEqual([]);
    await shown.answer(PASSWORD, null, NO_CONTENT);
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
      await opened();

      // Act
      await shown.answer(OPENING, answer, status);

      // Assert
      expect(alerts()).toEqual([says]);
      expect(page().querySelector('input')).toBeNull();
    }
  );

  it('offers no "Try again" where the link cannot be used, with status 404', async () => {
    // Arrange
    await opened();

    // Act
    await shown.answer(OPENING, {reason: CANNOT_BE_USED}, NOT_FOUND);

    // Assert
    expect(alerts()).toEqual([CANNOT_BE_USED]);
    expect(textsOf(page(), 'button')).toEqual([]);
  });

  it('asks again whose the link is on "Try again" where the server failed to say, and then shows the field for a password', async () => {
    // Arrange
    await opened();
    await shown.answer(OPENING, null, SERVER_FAILED);

    // Act
    await done(() => {
      buttonSaying(page(), 'Try again').click();
    });

    // Assert
    await shown.answer(OPENING, ada);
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
      await setPassword();

      // Act
      await shown.answer(PASSWORD, answer, status);

      // Assert
      expect(alerts()).toEqual([says]);
      expect(textOf(page())).not.toMatch(/password is set/i);
    }
  );

  it('sends one request to set the password where Set password is clicked twice', async () => {
    // Arrange
    await open();
    await setPassword();

    // Act
    await done(() => {
      buttonSaying(page(), 'Set password').click();
    });

    // Assert
    expect(shown.server.match(PASSWORD)).toHaveLength(1);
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
