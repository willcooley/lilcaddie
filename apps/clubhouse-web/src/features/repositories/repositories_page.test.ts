import axe from 'axe-core';
import {afterEach, describe, expect, it} from 'vitest';

import {whenWords} from '../../lib/when.js';
import {done, openPage, settled} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  textOf,
  textsOf,
  typeInto,
} from '../../testing/page_parts.js';
import type {StandInServer} from '../../testing/server.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';
const WHAT_A_CHECKOUT_IS =
  'A checkout is one working copy of a repository. Each one linked here sends this server the records of the work done in it.';
const NO_PROJECT_YET =
  'You are in no project yet. An administrator can add you to one.';

let server: StandInServer;

afterEach(() => {
  server.verify();
});

function page(): HTMLElement {
  const shown = document.querySelector('main');
  if (shown === null) throw new Error('No page is shown.');
  return shown;
}

/** Opens the whole page at `path`, on a server that takes keys and has yet to be told one. */
async function goTo(path: string): Promise<void> {
  ({server} = await openPage(path, {session: {way: 'keys', caller: null}}));
}

/** Opens a page and answers the one request it makes. */
async function open(
  path: string,
  request: string,
  answer: object
): Promise<void> {
  await goTo(path);
  server.expectOne(request).flush(answer);
  await settled();
}

const press = (pressed: HTMLElement): Promise<void> =>
  done(() => {
    pressed.click();
  });

const type = (name: string, text: string): Promise<void> =>
  done(() => {
    typeInto(page(), name, text);
  });

const said = (): string => textOf(page());

const button = (name: string): HTMLButtonElement => buttonSaying(page(), name);

const buttons = (): string[] => textsOf(page(), 'button');

/** What every alert on the page says, in order. */
const alerts = (): string[] => textsOf(page(), '[role=alert]');

/** What each paragraph shown on the page says, in order; one in a part the page hides is not shown. */
const paragraphs = (): string[] =>
  [...page().querySelectorAll('p')]
    .filter(found => found.closest('[hidden]') === null)
    .map(textOf);

/** The button beside the page's heading that shows the page's explanation. */
const helpButton = (): HTMLButtonElement => button('Help');

/** What the explanation the help button shows says, where it is shown. */
function helpSays(): string | null {
  const shows = helpButton().getAttribute('aria-controls');
  if (shows === null) {
    throw new Error('The help button names nothing it shows.');
  }
  const explanation = document.getElementById(shows);
  if (explanation === null || explanation.hidden) return null;
  return textOf(explanation);
}

/** Where each link in the rows of the page's tables leads, in order. */
const rowLinks = (): Array<string | null> =>
  [...page().querySelectorAll('tbody tr a')].map(link =>
    link.getAttribute('href')
  );

const checkouts = (role: 'reader' | 'administrator'): object => ({
  role,
  repositories: [
    {
      name: 'shop',
      checkouts: [
        {id: 'c1', level: 'results', lastRecordAt: RECEIVED, revoked: false},
        {id: 'c2', level: null, lastRecordAt: null, revoked: false},
      ],
    },
  ],
  projects: null,
  next: null,
});

describe('the repositories page, asked for and used', () => {
  it('says that it is loading the checkouts, under its heading, until they come', async () => {
    // Act
    await goTo('/repositories');

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Repositories']);
    expect(said()).toContain('Loading the checkouts…');
    server.expectOne('/api/checkouts').flush(checkouts('reader'));
    await settled();
    expect(said()).not.toContain('Loading');
  });

  it('says why the checkouts did not come, and offers to try again', async () => {
    // Arrange
    await goTo('/repositories');

    // Act
    server.expectOne('/api/checkouts').flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttons()).toEqual(['Help', 'Try again']);
  });

  it('asks again on "Try again", shows what the server then gives, and moves the focus to its heading', async () => {
    // Arrange
    await goTo('/repositories');
    server.expectOne('/api/checkouts').flush(null, SERVER_FAILED);
    await settled();
    await done(() => {
      button('Try again').focus();
    });

    // Act
    await press(button('Try again'));

    // Assert
    server.expectOne('/api/checkouts').flush(checkouts('reader'));
    await settled();
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain('Try again');
    expect(said()).toContain('shop');
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('says of each checkout what it last sent, when, and whether it is revoked', async () => {
    // Arrange
    const list = {
      role: 'reader',
      repositories: [
        {
          name: 'shop',
          checkouts: [
            {
              id: 'c1',
              level: 'results',
              lastRecordAt: RECEIVED,
              revoked: false,
            },
            {id: 'c2', level: 'full', lastRecordAt: RECEIVED, revoked: true},
            {id: 'c3', level: null, lastRecordAt: null, revoked: false},
          ],
        },
      ],
      projects: null,
      next: null,
    };

    // Act
    await open('/repositories', '/api/checkouts', list);

    // Assert
    expect(textsOf(page(), 'thead th')).toEqual([
      'Checkout',
      'What it last sent',
      'Last record',
    ]);
    expect(
      [...page().querySelectorAll('tbody tr')].map(row => textsOf(row, 'td'))
    ).toEqual([
      [
        'c1',
        'results: what ran and what passed, without written text',
        whenWords(RECEIVED),
      ],
      [
        'c2revoked nothing more is taken from it',
        'full: every event, with the text written in it',
        whenWords(RECEIVED),
      ],
      ['c3', 'nothing yet', 'none received'],
    ]);
  });

  it('gives the command that links the checkout, with this server’s address and the code, and what to run after it', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    await press(button('Link a checkout'));
    await type('Repository', '  shop ');

    // Act
    await press(button('Make a link code'));

    // Assert
    const asked = server.expectOne('/api/link-codes');
    expect(asked.body).toEqual({repository: 'shop'});
    asked.flush({code: 'A'.repeat(22), expiresAt: RECEIVED});
    await settled();
    expect(textsOf(page(), '[role=status] code')).toEqual([
      `lilcaddie clubhouse link ${window.location.origin} ${'A'.repeat(22)}`,
      'lilcaddie trust',
    ]);
    expect(said()).toContain('The code is shown only once.');
  });

  it('shows no code where Link a checkout was folded and unfolded again before the code came', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    await press(button('Link a checkout'));
    await type('Repository', 'shop');
    await press(button('Make a link code'));
    const asked = server.expectOne('/api/link-codes');
    await press(button('Link a checkout'));
    await press(button('Link a checkout'));

    // Act
    asked.flush({code: 'A'.repeat(22), expiresAt: RECEIVED});

    // Assert
    await settled();
    expect(said()).not.toContain('A'.repeat(22));
  });

  it.each([
    ['its checkouts listed', checkouts('administrator')],
    [
      'no checkout linked yet',
      {role: 'administrator', repositories: [], projects: null, next: null},
    ],
  ])('can be used by keyboard: %s, the form open', async (_what, answer) => {
    // Arrange
    await open('/repositories', '/api/checkouts', answer);
    await press(button('Link a checkout'));

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = controlsIn(page());
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.map(control => control.tagName)).toContain('INPUT');
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});

describe('the page of checkouts', () => {
  it('lists each repository with its checkouts, their level and last record', async () => {
    // Arrange
    const list = checkouts('reader');

    // Act
    await open('/repositories', '/api/checkouts', list);

    // Assert
    const rows = [...page().querySelectorAll('tbody tr')].map(row => [
      row.querySelector('a')?.getAttribute('href'),
      row.querySelector('time')?.getAttribute('datetime'),
      row.textContent.includes('results'),
    ]);
    expect(page().querySelector('h2')?.textContent.trim()).toBe('shop');
    expect(rows).toEqual([
      ['/checkouts/c1', RECEIVED, true],
      ['/checkouts/c2', undefined, false],
    ]);
  });

  it('says how to link a checkout where none is linked', async () => {
    // Arrange
    const empty = {
      role: 'reader',
      repositories: [],
      projects: null,
      next: null,
    };

    // Act
    await open('/repositories', '/api/checkouts', empty);

    // Assert
    expect(page().querySelector('code')?.textContent).toBe(
      'lilcaddie clubhouse link <address> <code>'
    );
  });

  it('shows an administrator the code they asked for', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    await press(button('Link a checkout'));
    await type('Repository', 'shop');

    // Act
    await press(button('Make a link code'));

    // Assert
    const request = server.expectOne('/api/link-codes');
    expect(request.body).toEqual({repository: 'shop'});
    request.flush({code: 'A'.repeat(22), expiresAt: RECEIVED});
    await settled();
    expect(said()).toContain('A'.repeat(22));
  });

  it('says until when a link code works from the time the server gives, not as 15 minutes', async () => {
    // Arrange
    const expires = '2026-03-01T11:15:00.000Z';
    const empty = {
      role: 'administrator',
      repositories: [],
      projects: null,
      next: null,
    };
    await open('/repositories', '/api/checkouts', empty);
    await press(button('Link a checkout'));
    await type('Repository', 'shop');

    // Act
    await press(button('Make a link code'));

    // Assert
    server
      .expectOne('/api/link-codes')
      .flush({code: 'A'.repeat(22), expiresAt: expires});
    await settled();
    const until = page().querySelector('[role=status] time');
    expect(until?.getAttribute('datetime')).toBe(expires);
    expect(said()).toContain('A'.repeat(22));
    expect(said()).not.toContain('15 minutes');
  });

  it('offers a reader no link code', async () => {
    // Arrange
    const list = checkouts('reader');

    // Act
    await open('/repositories', '/api/checkouts', list);

    // Assert
    expect(buttons()).not.toContain('Make a link code');
    expect(buttons()).not.toContain('Link a checkout');
    expect(said()).toContain('shop');
  });

  it('asks for a key where nobody signed in', async () => {
    // Arrange
    await goTo('/repositories');

    // Act
    server
      .expectOne('/api/checkouts')
      .flush(null, {status: 401, statusText: 'Unauthorized'});
    await settled();

    // Assert
    expect(document.title).toBe('Sign in – Clubhouse');
    expect(textsOf(page(), 'h1')).not.toContain('Repositories');
  });

  it('shows until when a link code works in the page’s own date format, as every other time', async () => {
    // Arrange
    const expires = '2026-03-01T11:15:00.000Z';
    const empty = {
      role: 'administrator',
      repositories: [],
      projects: null,
      next: null,
    };
    await open('/repositories', '/api/checkouts', empty);
    await press(button('Link a checkout'));
    await type('Repository', 'shop');

    // Act
    await press(button('Make a link code'));

    // Assert
    server
      .expectOne('/api/link-codes')
      .flush({code: 'A'.repeat(22), expiresAt: expires});
    await settled();
    expect(textsOf(page(), '[role=status] time')).toEqual([whenWords(expires)]);
  });

  it('says why a link code was not made, and shows no code', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    await press(button('Link a checkout'));
    await type('Repository', 'shop');

    // Act
    await press(button('Make a link code'));

    // Assert
    server
      .expectOne('/api/link-codes')
      .flush(null, {status: 400, statusText: 'Bad Request'});
    await settled();
    expect(alerts()).toEqual([
      'The server did not accept what was typed. Change it, then try again.',
    ]);
    expect(page().querySelector('[role=status] code')).toBeNull();
  });

  it('shows no code and an empty Repository field where Link a checkout is folded after a code was made and unfolded again', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    await press(button('Link a checkout'));
    await type('Repository', 'shop');
    await press(button('Make a link code'));
    server
      .expectOne('/api/link-codes')
      .flush({code: 'A'.repeat(22), expiresAt: RECEIVED});
    await settled();
    await press(button('Link a checkout'));

    // Act
    await press(button('Link a checkout'));

    // Assert
    expect(button('Link a checkout').getAttribute('aria-expanded')).toBe(
      'true'
    );
    expect(said()).not.toContain('A'.repeat(22));
    expect(page().querySelector('[role=status] code')).toBeNull();
    expect(page().querySelector('input')?.value).toBe('');
  });

  it('shows no refusal where Link a checkout is folded after a link code was refused and unfolded again', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    await press(button('Link a checkout'));
    await type('Repository', 'shop');
    await press(button('Make a link code'));
    server
      .expectOne('/api/link-codes')
      .flush(null, {status: 400, statusText: 'Bad Request'});
    await settled();
    const refusedWith = alerts();
    await press(button('Link a checkout'));

    // Act
    await press(button('Link a checkout'));

    // Assert
    expect(refusedWith).toEqual([
      'The server did not accept what was typed. Change it, then try again.',
    ]);
    expect(button('Link a checkout').getAttribute('aria-expanded')).toBe(
      'true'
    );
    expect(alerts()).toEqual([]);
  });

  it('asks for the next checkouts after the last one shown, and adds them below', async () => {
    // Arrange
    const first = {
      role: 'reader',
      repositories: [
        {
          name: 'shop',
          checkouts: [
            {
              id: 'c1',
              level: 'results',
              lastRecordAt: RECEIVED,
              revoked: false,
            },
            {id: 'c2', level: null, lastRecordAt: null, revoked: false},
          ],
        },
      ],
      projects: null,
      next: 'p2',
    };
    const second = {
      role: 'reader',
      repositories: [
        {
          name: 'tools',
          checkouts: [
            {id: 'c3', level: 'full', lastRecordAt: RECEIVED, revoked: false},
          ],
        },
      ],
      projects: null,
      next: null,
    };
    await open('/repositories', '/api/checkouts', first);

    // Act
    await press(button('Show more checkouts'));

    // Assert
    const request = server.expectOne('/api/checkouts?after=p2');
    request.flush(second);
    await settled();
    expect(
      [...page().querySelectorAll('h2')].map(heading =>
        heading.textContent.trim()
      )
    ).toEqual(['shop', 'tools']);
    expect(rowLinks()).toEqual([
      '/checkouts/c1',
      '/checkouts/c2',
      '/checkouts/c3',
    ]);
    expect(buttons()).toEqual(['Help', 'All checkouts are shown']);
  });

  it('shows a repository whose checkouts fall on two pages as one, in the order they came', async () => {
    // Arrange
    const first = {
      role: 'reader',
      repositories: [
        {
          name: 'shop',
          checkouts: [
            {
              id: 'c1',
              level: 'results',
              lastRecordAt: RECEIVED,
              revoked: false,
            },
            {id: 'c2', level: null, lastRecordAt: null, revoked: false},
          ],
        },
      ],
      projects: null,
      next: 'p2',
    };
    const second = {
      role: 'reader',
      repositories: [
        {
          name: 'shop',
          checkouts: [
            {id: 'c3', level: 'full', lastRecordAt: RECEIVED, revoked: false},
          ],
        },
        {
          name: 'tools',
          checkouts: [
            {id: 'c4', level: null, lastRecordAt: null, revoked: false},
          ],
        },
      ],
      projects: null,
      next: null,
    };
    await open('/repositories', '/api/checkouts', first);

    // Act
    await press(button('Show more checkouts'));

    // Assert
    server.expectOne('/api/checkouts?after=p2').flush(second);
    await settled();
    const sections = [...page().querySelectorAll('section')].map(section => [
      section.querySelector('h2')?.textContent.trim(),
      [...section.querySelectorAll('tbody tr a')].map(link =>
        link.getAttribute('href')
      ),
    ]);
    expect(sections).toEqual([
      ['shop', ['/checkouts/c1', '/checkouts/c2', '/checkouts/c3']],
      ['tools', ['/checkouts/c4']],
    ]);
  });

  it('says why no more checkouts were shown, and still offers them', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', {
      ...checkouts('reader'),
      next: 'p2',
    });

    // Act
    await press(button('Show more checkouts'));

    // Assert
    server.expectOne('/api/checkouts?after=p2').flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(rowLinks()).toEqual(['/checkouts/c1', '/checkouts/c2']);
    expect(button('Show more checkouts').disabled).toBe(false);
  });

  it('shows a member who is named in no project a line saying they are in no project yet and that an administrator can add them', async () => {
    // Arrange
    const none = {role: 'member', repositories: [], projects: 0, next: null};

    // Act
    await open('/repositories', '/api/checkouts', none);

    // Assert
    expect(paragraphs()).toContain(NO_PROJECT_YET);
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain('Make a link code');
    expect(buttons()).not.toContain('Link a checkout');
  });

  it('shows a member who is named in one project the checkouts of their own projects, without that line', async () => {
    // Arrange
    const own = {...checkouts('reader'), role: 'member', projects: 1};

    // Act
    await open('/repositories', '/api/checkouts', own);

    // Assert
    expect(rowLinks()).toEqual(['/checkouts/c1', '/checkouts/c2']);
    expect(said()).not.toContain('You are in no project yet.');
    expect(buttons()).not.toContain('Make a link code');
    expect(buttons()).not.toContain('Link a checkout');
  });

  it('says in the server’s words why a signed-in person may not make a link code, and keeps them signed in', async () => {
    // Arrange
    const reason = 'Only an administrator may make a link code.';
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    await press(button('Link a checkout'));
    await type('Repository', 'shop');

    // Act
    await press(button('Make a link code'));

    // Assert
    server
      .expectOne('/api/link-codes')
      .flush({reason}, {status: 403, statusText: 'Forbidden'});
    await settled();
    expect(alerts()).toEqual([reason]);
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Repositories');
    expect(page().querySelector('[role=status] code')).toBeNull();
  });
});

describe('the repositories page', () => {
  it('heads the page Repositories, and lists each repository with its checkouts beneath it, each checkout linking to its page', async () => {
    // Arrange
    const list = checkouts('reader');

    // Act
    await open('/repositories', '/api/checkouts', list);

    // Assert
    const sections = [...page().querySelectorAll('section')].map(section => [
      section.querySelector('h2')?.textContent.trim(),
      [...section.querySelectorAll('tbody tr a')].map(link =>
        link.getAttribute('href')
      ),
    ]);
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Repositories');
    expect(sections).toEqual([['shop', ['/checkouts/c1', '/checkouts/c2']]]);
  });

  it('offers an administrator a Link a checkout button that asks for the repository', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    const closed = button('Link a checkout').getAttribute('aria-expanded');
    const fieldsBefore = page().querySelectorAll('input').length;

    // Act
    await press(button('Link a checkout'));

    // Assert
    expect(closed).toBe('false');
    expect(fieldsBefore).toBe(0);
    expect(button('Link a checkout').getAttribute('aria-expanded')).toBe(
      'true'
    );
    expect(page().querySelector('input')?.name).toBe('repository');
    expect(button('Make a link code').type).toBe('submit');
  });

  it.each([
    ['the reader key', 'reader', 1],
    ['a member', 'member', 1],
  ])(
    'shows %s the repositories with no Link a checkout button',
    async (_who, role, projects) => {
      // Arrange
      const list = {...checkouts('reader'), role, projects};

      // Act
      await open('/repositories', '/api/checkouts', list);

      // Assert
      expect(page().querySelector('h1')?.textContent.trim()).toBe(
        'Repositories'
      );
      expect(buttons()).toEqual(['Help']);
      expect(page().querySelectorAll('input, form')).toHaveLength(0);
    }
  );

  it('shows no paragraph defining a checkout above or within a list that has entries', async () => {
    // Arrange
    const list = checkouts('reader');

    // Act
    await open('/repositories', '/api/checkouts', list);

    // Assert
    expect(paragraphs()).not.toContain(WHAT_A_CHECKOUT_IS);
    expect(
      paragraphs().filter(line => line.startsWith('A checkout is'))
    ).toEqual([]);
  });

  it('shows the page’s explanation of a checkout when the help button beside its heading is pressed', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('reader'));
    const before = helpButton().getAttribute('aria-expanded');
    const shownBefore = helpSays();

    // Act
    await press(helpButton());

    // Assert
    expect(before).toBe('false');
    expect(shownBefore).toBeNull();
    expect(helpButton().getAttribute('aria-expanded')).toBe('true');
    expect(helpSays()).toContain(WHAT_A_CHECKOUT_IS);
  });

  it('says where no checkout is linked what belongs there and what to do first', async () => {
    // Arrange
    const empty = {
      role: 'administrator',
      repositories: [],
      projects: null,
      next: null,
    };

    // Act
    await open('/repositories', '/api/checkouts', empty);

    // Assert
    expect(paragraphs()).toContain(
      'No checkout is linked yet, so there is nothing to show.'
    );
    expect(said()).toContain('Make a link code with Link a checkout.');
  });
});

describe('the form for a link code', () => {
  it('sends no request to make a link code for a repository whose name is spaces alone', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    await press(button('Link a checkout'));
    await type('Repository', '   ');

    // Act
    await press(button('Make a link code'));

    // Assert
    const asked = server.match('/api/link-codes');
    expect(asked).toHaveLength(0);
  });

  it('sends one request for a link code where Make a link code is clicked twice', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    await press(button('Link a checkout'));
    await type('Repository', 'shop');
    await press(button('Make a link code'));

    // Act
    await press(button('Make a link code'));

    // Assert
    const asked = server.match('/api/link-codes');
    expect(asked).toHaveLength(1);
    for (const request of asked) {
      request.flush({code: 'A'.repeat(22), expiresAt: RECEIVED});
    }
    await settled();
  });
});
