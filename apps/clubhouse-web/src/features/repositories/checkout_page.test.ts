import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {whenWords} from '../../lib/when.js';
import {done, openPage, type OpenPage, settled} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  descriptionOf,
  textOf,
  textsOf,
} from '../../testing/page_parts.js';
import type {Asking, StandInServer} from '../../testing/server.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

let opened: OpenPage | null;
let server: StandInServer;

beforeEach(() => {
  opened = null;
});

afterEach(() => {
  server.verify();
});

function page(): HTMLElement {
  const shown = document.querySelector('main');
  if (shown === null) throw new Error('No page is shown.');
  return shown;
}

/** Opens the whole page at `path`, on a server that takes keys and has yet to be told one, or goes there where it is open. */
async function goTo(path: string): Promise<void> {
  if (opened === null) {
    opened = await openPage(path, {session: {way: 'keys', caller: null}});
    ({server} = opened);
  } else {
    await opened.go(path);
  }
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

/** The request the page makes to `address` by itself, once it has made it. */
async function asked(address: string): Promise<Asking> {
  await settled();
  return server.expectOne(address);
}

const press = (pressed: HTMLElement): Promise<void> =>
  done(() => {
    pressed.click();
  });

const said = (): string => textOf(page());

const button = (name: string): HTMLButtonElement => buttonSaying(page(), name);

const buttons = (): string[] => textsOf(page(), 'button');

/** The dialog that asks before revoking, where it is open. It is shown over the page, outside it. */
const dialog = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[role=alertdialog]');

function inDialog(name: string): HTMLButtonElement {
  const asking = dialog();
  if (asking === null) throw new Error('No dialog asks before revoking.');
  return buttonSaying(asking, name);
}

/** Presses the button named `name` in the open dialog, and lets the dialog go, which it does a frame or two later. */
async function answerDialog(name: string): Promise<void> {
  await press(inDialog(name));
  await vi.waitFor(async () => {
    await settled();
    expect(dialog()).toBeNull();
  });
}

/** Presses Revoke, then confirms it in the dialog that asks. */
async function revokeConfirmed(): Promise<void> {
  await press(button('Revoke'));
  await answerDialog('Revoke this checkout');
}

/** Whether a button turns a click away: the page keeps a busy one focusable, so it is marked rather than disabled. */
const refusesClicks = (found: HTMLButtonElement): boolean =>
  found.disabled || found.getAttribute('aria-disabled') === 'true';

/** What every alert on the page says, in order. */
const alerts = (): string[] => textsOf(page(), '[role=alert]');

/** What each paragraph on the page says, in order. */
const paragraphs = (): string[] => textsOf(page(), 'p');

/** Each link of the line above the page that says where the reader is: what it says and where it leads, in order. */
const waysBack = (): Array<[string, string | null]> =>
  [...document.querySelectorAll('ol[aria-label="You are here"] a')].map(
    link => [textOf(link), link.getAttribute('href')]
  );

/** Where each link in the rows of the page's tables leads, in order. */
const rowLinks = (): Array<string | null> =>
  [...page().querySelectorAll('tbody tr a')].map(link =>
    link.getAttribute('href')
  );

/** What each header of the page's tables says, in order. */
const columnHeaders = (): string[] => textsOf(page(), 'thead th');

/** What each cell of each row of the page's tables says, with one space wherever it breaks, row by row. */
const rowCells = (): string[][] =>
  [...page().querySelectorAll('tbody tr')].map(row => textsOf(row, 'td'));

/** The time each row of the page's tables gives, as the machine reads it, in order. */
const receivedCellTimes = (): Array<string | null> =>
  [...page().querySelectorAll('tbody tr time')].map(time =>
    time.getAttribute('datetime')
  );

/** Each fact the page lists: what it is and what it says, in order. */
const facts = (): Array<[string, string]> =>
  [...page().querySelectorAll('dl dt')].map(term => [
    textOf(term),
    term.nextElementSibling?.tagName === 'DD'
      ? textOf(term.nextElementSibling)
      : '',
  ]);

const checkout = (role: 'reader' | 'administrator'): object => ({
  role,
  checkout: {id: 'c1', repository: 'shop', revoked: false},
  runs: [
    {
      id: 'r_1',
      loop: 'ship',
      state: 'completed',
      mark: 'signed',
      receivedAt: RECEIVED,
      checkedAt: RECEIVED,
    },
  ],
  refusals: [{at: RECEIVED, reason: 'Event 4 does not agree.'}],
  next: null,
});

describe('the page of one checkout, asked for and used', () => {
  it('says that it is loading the runs, under its heading, until they come', async () => {
    // Act
    await goTo('/checkouts/c1');

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Checkout c1']);
    expect(said()).toContain('Loading the runs…');
    server.expectOne('/api/checkouts/c1/runs').flush(checkout('reader'));
    await settled();
    expect(said()).not.toContain('Loading');
  });

  it('asks again on "Try again", shows what the server then gives, and moves the focus to its heading', async () => {
    // Arrange
    await goTo('/checkouts/c1');
    server.expectOne('/api/checkouts/c1/runs').flush(null, SERVER_FAILED);
    await settled();
    await done(() => {
      button('Try again').focus();
    });

    // Act
    await press(button('Try again'));

    // Assert
    server.expectOne('/api/checkouts/c1/runs').flush(checkout('reader'));
    await settled();
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain('Try again');
    expect(said()).toContain('Event 4 does not agree.');
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('says where no run was received when one is sent', async () => {
    // Arrange
    const none = {...checkout('reader'), runs: [], refusals: []};

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', none);

    // Assert
    expect(paragraphs()).toEqual([
      'No run was received from this checkout.',
      'A run is sent when it ends, once somebody chose in the checkout how much may be sent.',
    ]);
  });

  it('asks before revoking, in a dialog that names the checkout and says what follows, with the focus on Cancel', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );

    // Act
    await press(button('Revoke'));

    // Assert
    const asking = dialog();
    if (asking === null) throw new Error('No dialog asks before revoking.');
    expect(textsOf(asking, 'h2')).toEqual(['Revoke checkout c1?']);
    expect(descriptionOf(asking)).toBe(
      'c1 will be revoked. The server will refuse every later record from it.'
    );
    expect(textsOf(asking, 'button')).toEqual([
      'Cancel',
      'Revoke this checkout',
    ]);
    // The dialog takes the focus a frame after it is drawn.
    await vi.waitFor(async () => {
      await settled();
      expect(document.activeElement).toBe(inDialog('Cancel'));
    });
  });

  it('revokes nothing on Cancel, and gives the focus back to Revoke', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await done(() => {
      button('Revoke').focus();
    });
    await press(button('Revoke'));

    // Act
    await answerDialog('Cancel');

    // Assert
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button('Revoke'));
    server.expectNone('/api/checkouts/c1/revocation');
  });

  it.each(['reader', 'member'])(
    'offers a %s no way to revoke the checkout',
    async role => {
      // Arrange
      const list = {...checkout('reader'), role};

      // Act
      await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

      // Assert
      expect(buttons()).toEqual([]);
      expect(said()).not.toContain('Stop taking records');
    }
  );

  it('can be used by keyboard', async () => {
    // Arrange
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('administrator'),
      next: 'p2',
    });

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = controlsIn(page());
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});

describe('the page of one checkout, in the frame of the navigation bar', () => {
  it('leads the way back to the Repositories page', async () => {
    // Arrange
    const list = checkout('reader');

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

    // Assert
    expect(waysBack()).toEqual([['Repositories', '/repositories']]);
  });

  it('shows no paragraph defining a run above or within a list of runs that has entries, and still lists them', async () => {
    // Arrange
    const list = {...checkout('reader'), refusals: []};

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

    // Assert
    expect(paragraphs()).toEqual([]);
    expect(rowLinks()).toEqual(['/checkouts/c1/runs/r_1']);
  });

  it('gives its repository as a fact, as the run page gives its facts', async () => {
    // Arrange
    const list = {...checkout('reader'), refusals: []};

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

    // Assert
    expect(facts()).toEqual([['Repository', 'shop']]);
  });

  it('heads its table of runs Run, Kind of work, Outcome, Mark and Received', async () => {
    // Arrange
    const list = checkout('reader');

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

    // Assert
    expect(columnHeaders()).toEqual([
      'Run',
      'Kind of work',
      'Outcome',
      'Mark',
      'Received',
    ]);
  });

  it('gives in each row of its runs the run, its kind of work, its outcome in words, the word of its mark and when it was received', async () => {
    // Arrange
    const list = {
      ...checkout('reader'),
      runs: [
        {
          id: 'r_1',
          loop: 'fix',
          state: 'escalated',
          mark: 'verified',
          receivedAt: RECEIVED,
          checkedAt: '2026-03-01T12:30:00.000Z',
        },
      ],
      refusals: [],
    };

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

    // Assert
    expect(rowCells()).toEqual([
      ['r_1', 'fix', 'waiting for a person', 'verified', whenWords(RECEIVED)],
    ]);
    expect(receivedCellTimes()).toEqual([RECEIVED]);
  });

  it('explains no mark in its table of runs', async () => {
    // Arrange
    const list = checkout('reader');

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

    // Assert
    expect(rowLinks()).toEqual(['/checkouts/c1/runs/r_1']);
    expect(rowCells()[0]?.[3]).toBe('signed');
  });
});

describe('a checkout whose runs the server did not give', () => {
  it.each([
    [
      'no answer at all',
      (asked: Asking): void => {
        asked.error();
      },
      'The server did not answer. Check that you can reach it, then try again.',
    ],
    [
      '404',
      (asked: Asking): void => {
        asked.flush(null, {status: 404, statusText: 'Not Found'});
      },
      'The server holds nothing at this address.',
    ],
    [
      '429',
      (asked: Asking): void => {
        asked.flush(null, {status: 429, statusText: 'Too Many Requests'});
      },
      'The server was asked too often. Wait a minute, then try again.',
    ],
  ])(
    'says why in the words for what the server did: %s',
    async (_kind, fail, text) => {
      // Arrange
      await goTo('/checkouts/c1');

      // Act
      fail(server.expectOne('/api/checkouts/c1/runs'));

      // Assert
      await settled();
      expect(alerts()).toEqual([text]);
      expect(buttons()).toEqual(['Try again']);
    }
  );
});

describe('the page of one checkout', () => {
  it('says in the server’s words why a signed-in person may not revoke a checkout, and keeps them signed in', async () => {
    // Arrange
    const reason = 'Only an administrator may revoke a checkout.';
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await press(button('Revoke'));

    // Act
    await answerDialog('Revoke this checkout');

    // Assert
    server
      .expectOne('/api/checkouts/c1/revocation')
      .flush({reason}, {status: 403, statusText: 'Forbidden'});
    await settled();
    expect(alerts()).toEqual([reason]);
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c1');
  });

  it('lists its runs with state, mark and time received', async () => {
    // Arrange
    const list = checkout('reader');

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

    // Assert
    const row = page().querySelector('tbody tr');
    expect(row?.querySelector('a')?.getAttribute('href')).toBe(
      '/checkouts/c1/runs/r_1'
    );
    expect(row?.querySelector('time')?.getAttribute('datetime')).toBe(RECEIVED);
    expect(row?.textContent).toContain('completed');
    expect(row?.textContent).toContain('signed');
  });

  it('shows a refusal with its reason', async () => {
    // Arrange
    const list = checkout('reader');

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

    // Assert
    expect(said()).toContain('Event 4 does not agree.');
  });

  it('shows a refusal for another server’s address in the server’s words', async () => {
    // Arrange
    const reason =
      'This was signed for another server. This one is https://clubhouse.example:8443.';
    const list = {
      ...checkout('reader'),
      refusals: [{at: RECEIVED, reason}],
    };

    // Act
    await open('/checkouts/c1', '/api/checkouts/c1/runs', list);

    // Assert
    const [shown] = page().querySelectorAll(
      'ul[aria-label="Refused records"] > li'
    );
    if (shown === undefined) throw new Error('No refusal is shown.');
    expect(textOf(shown)).toBe(`${whenWords(RECEIVED)}${reason}`);
  });

  it('revokes only once an administrator confirmed', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await press(button('Revoke'));
    server.expectNone('/api/checkouts/c1/revocation');

    // Act
    await answerDialog('Revoke this checkout');

    // Assert
    const request = server.expectOne('/api/checkouts/c1/revocation');
    expect(request.method).toBe('POST');
    request.flush({});
    (await asked('/api/checkouts/c1/runs')).flush(checkout('administrator'));
    await settled();
  });

  it('shows the checkout as revoked, with the focus on saying so, once revoking is confirmed', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await press(button('Revoke'));
    const revoked = {
      ...checkout('administrator'),
      checkout: {id: 'c1', repository: 'shop', revoked: true},
    };

    // Act
    await answerDialog('Revoke this checkout');

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    (await asked('/api/checkouts/c1/runs')).flush(revoked);
    await settled();
    expect(buttons()).toEqual([]);
    expect(page().querySelector('tbody tr a')?.getAttribute('href')).toBe(
      '/checkouts/c1/runs/r_1'
    );
    expect(
      document.activeElement?.textContent.replace(/\s+/g, ' ').trim()
    ).toBe(
      'This checkout is revoked. The server takes no more records from it. What it received before stays below.'
    );
  });

  it('asks for the next runs after the last one shown, and adds them below', async () => {
    // Arrange
    const second = {
      role: 'reader',
      checkout: {id: 'c1', repository: 'shop', revoked: false},
      runs: [
        {
          id: 'r_2',
          loop: 'ship',
          state: 'failed',
          mark: 'not verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: null,
    };
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });

    // Act
    await press(button('Show more runs'));

    // Assert
    const request = server.expectOne('/api/checkouts/c1/runs?after=p2');
    request.flush(second);
    await settled();
    expect(rowLinks()).toEqual([
      '/checkouts/c1/runs/r_1',
      '/checkouts/c1/runs/r_2',
    ]);
    expect(buttons()).toEqual(['All runs are shown']);
  });

  it('says why no more runs were shown, and still offers them', async () => {
    // Arrange
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });

    // Act
    await press(button('Show more runs'));

    // Assert
    server
      .expectOne('/api/checkouts/c1/runs?after=p2')
      .flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(rowLinks()).toEqual(['/checkouts/c1/runs/r_1']);
    expect(button('Show more runs').disabled).toBe(false);
  });

  it('says why a checkout was not revoked, and still offers to revoke it', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await press(button('Revoke'));

    // Act
    await answerDialog('Revoke this checkout');

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(said()).not.toContain('This checkout is revoked.');
    expect(refusesClicks(button('Revoke'))).toBe(false);
  });

  it('shows no failure of the attempt before while revoking the checkout again waits', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await revokeConfirmed();
    server.expectOne('/api/checkouts/c1/revocation').flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);

    // Act
    await revokeConfirmed();

    // Assert
    const again = server.expectOne('/api/checkouts/c1/revocation');
    expect(alerts()).toEqual([]);
    expect(refusesClicks(button('Revoke'))).toBe(true);
    again.flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });

  it('says the checkout was revoked where only loading it again failed', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await press(button('Revoke'));

    // Act
    await answerDialog('Revoke this checkout');

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([
      'The checkout was revoked, but the page could not load it again. Reload the page to see it as it is now.',
    ]);
  });

  it('asks for a key where loading the checkout again after revoking it finds no session', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await press(button('Revoke'));

    // Act
    await answerDialog('Revoke this checkout');

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush(null, {status: 401, statusText: 'Unauthorized'});
    await settled();
    expect(document.title).toBe('Sign in – Clubhouse');
    expect(textsOf(page(), 'h1')).not.toContain('Checkout c1');
  });

  it('says the checkout was revoked where loading it again gives an answer the page does not understand', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await press(button('Revoke'));

    // Act
    await answerDialog('Revoke this checkout');

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush({role: 'administrator'});
    await settled();
    expect(alerts()).toEqual([
      'The checkout was revoked, but the page could not load it again. Reload the page to see it as it is now.',
    ]);
  });

  it('shows only the runs of the checkout now shown where more runs of the one before arrive late', async () => {
    // Arrange
    const other = {
      role: 'reader',
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      runs: [
        {
          id: 'r_9',
          loop: 'ship',
          state: 'completed',
          mark: 'verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: null,
    };
    const late = {
      role: 'reader',
      checkout: {id: 'c1', repository: 'shop', revoked: false},
      runs: [
        {
          id: 'r_2',
          loop: 'ship',
          state: 'failed',
          mark: 'not verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: null,
    };
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await goTo('/checkouts/c2');
    const shown = await asked('/api/checkouts/c2/runs');
    shown.flush(other);
    await settled();

    // Act
    more.flush(late);

    // Assert
    await settled();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(rowLinks()).toEqual(['/checkouts/c2/runs/r_9']);
    expect(buttons()).toEqual([]);
  });

  it('does not show the checkout now shown as revoked where the revocation of the one before is answered late', async () => {
    // Arrange
    const other = {
      role: 'administrator',
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      runs: [
        {
          id: 'r_9',
          loop: 'ship',
          state: 'completed',
          mark: 'verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: null,
    };
    const revoked = {
      ...checkout('administrator'),
      checkout: {id: 'c1', repository: 'shop', revoked: true},
    };
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await revokeConfirmed();
    const revocation = server.expectOne('/api/checkouts/c1/revocation');
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush(other);
    await settled();

    // Act
    revocation.flush({});

    // Assert
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush(revoked);
    await settled();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(rowLinks()).toEqual(['/checkouts/c2/runs/r_9']);
    expect(said()).not.toContain('This checkout is revoked.');
    expect(buttons()).toEqual(['Revoke']);
  });

  it('shows no failure to load more runs of the checkout before on the checkout now shown', async () => {
    // Arrange
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    server
      .expectOne('/api/checkouts/c1/runs?after=p2')
      .flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);

    // Act
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      next: 'q2',
    });
    await settled();

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(buttons()).toEqual(['Show more runs']);
    expect(alerts()).toEqual([]);
  });

  it('offers more runs of the checkout now shown while more runs of the one before are still loading', async () => {
    // Arrange
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    const pending = server.expectOne('/api/checkouts/c1/runs?after=p2');

    // Act
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      next: 'q2',
    });
    await settled();

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(buttons()).toEqual(['Show more runs']);
    expect(refusesClicks(button('Show more runs'))).toBe(false);
    pending.flush({...checkout('reader'), next: null});
  });

  it('shows no failure to revoke the checkout before on the checkout now shown', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await revokeConfirmed();
    server.expectOne('/api/checkouts/c1/revocation').flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);

    // Act
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(alerts()).toEqual([]);
  });

  it('offers to revoke the checkout now shown while revoking the one before is still waiting', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await revokeConfirmed();
    const pending = server.expectOne('/api/checkouts/c1/revocation');
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();

    // Act
    await press(button('Revoke'));

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(refusesClicks(button('Revoke'))).toBe(false);
    expect(refusesClicks(inDialog('Revoke this checkout'))).toBe(false);
    pending.flush({});
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush(checkout('administrator'));
  });

  it('shows no failure to load more runs of the checkout before where it arrives after the page moved on', async () => {
    // Arrange
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      next: 'q2',
    });
    await settled();

    // Act
    more.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(alerts()).toEqual([]);
    expect(buttons()).toEqual(['Show more runs']);
    expect(refusesClicks(button('Show more runs'))).toBe(false);
  });

  it('keeps the checkout now shown loading more runs where loading more of the one before ends late', async () => {
    // Arrange
    const late = {
      ...checkout('reader'),
      runs: [
        {
          id: 'r_2',
          loop: 'ship',
          state: 'failed',
          mark: 'not verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: null,
    };
    const own = {
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      runs: [
        {
          id: 'r_8',
          loop: 'ship',
          state: 'completed',
          mark: 'verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: null,
    };
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      next: 'q2',
    });
    await settled();
    await press(button('Show more runs'));
    const loading = server.expectOne('/api/checkouts/c2/runs?after=q2');

    // Act
    more.flush(late);

    // Assert
    await settled();
    expect(buttons()).toEqual(['Loading…']);
    expect(refusesClicks(button('Loading…'))).toBe(true);
    loading.flush(own);
    await settled();
    expect(rowLinks()).toEqual([
      '/checkouts/c2/runs/r_1',
      '/checkouts/c2/runs/r_8',
    ]);
    expect(buttons()).toEqual(['All runs are shown']);
  });

  it('shows no failure to revoke the checkout before where it arrives after the page moved on', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await revokeConfirmed();
    const revocation = server.expectOne('/api/checkouts/c1/revocation');
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();

    // Act
    revocation.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(alerts()).toEqual([]);
    expect(buttons()).toEqual(['Revoke']);
  });

  it('keeps the checkout now shown waiting to be revoked where revoking the one before ends late', async () => {
    // Arrange
    const revoked = {
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: true},
    };
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await revokeConfirmed();
    const before = server.expectOne('/api/checkouts/c1/revocation');
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();
    await revokeConfirmed();
    const own = server.expectOne('/api/checkouts/c2/revocation');

    // Act
    before.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(refusesClicks(button('Revoke'))).toBe(true);
    own.flush({});
    const reload = await asked('/api/checkouts/c2/runs');
    reload.flush(revoked);
    await settled();
    expect(said()).toContain('This checkout is revoked.');
  });

  it('offers no more runs of the checkout now shown where all runs of the one before were shown', async () => {
    // Arrange
    const rest = {
      ...checkout('reader'),
      runs: [
        {
          id: 'r_2',
          loop: 'ship',
          state: 'failed',
          mark: 'not verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: null,
    };
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    server.expectOne('/api/checkouts/c1/runs?after=p2').flush(rest);
    await settled();
    expect(buttons()).toEqual(['All runs are shown']);

    // Act
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(rowLinks()).toEqual(['/checkouts/c2/runs/r_1']);
    expect(buttons()).toEqual([]);
  });

  it('shows only the first runs once the checkout is revoked, saying nothing of all runs being shown', async () => {
    // Arrange
    const rest = {
      ...checkout('administrator'),
      runs: [
        {
          id: 'r_2',
          loop: 'ship',
          state: 'failed',
          mark: 'not verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: null,
    };
    const revoked = {
      ...checkout('administrator'),
      checkout: {id: 'c1', repository: 'shop', revoked: true},
    };
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('administrator'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    server.expectOne('/api/checkouts/c1/runs?after=p2').flush(rest);
    await settled();
    expect(buttons()).toEqual(['All runs are shown', 'Revoke']);
    await press(button('Revoke'));

    // Act
    await answerDialog('Revoke this checkout');

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush(revoked);
    await settled();
    expect(said()).toContain('This checkout is revoked.');
    expect(rowLinks()).toEqual(['/checkouts/c1/runs/r_1']);
    expect(buttons()).toEqual([]);
  });

  it('shows the runs as revoking loaded them anew where more runs asked for before revoking arrive after it', async () => {
    // Arrange
    const runOf = (id: string): object => ({
      id,
      loop: 'ship',
      state: 'completed',
      mark: 'signed',
      receivedAt: RECEIVED,
      checkedAt: RECEIVED,
    });
    const second = {
      ...checkout('administrator'),
      runs: [runOf('r_2')],
      refusals: [],
      next: 'p3',
    };
    const third = {
      ...checkout('administrator'),
      runs: [runOf('r_3')],
      refusals: [],
      next: 'p4',
    };
    const revoked = {
      ...checkout('administrator'),
      checkout: {id: 'c1', repository: 'shop', revoked: true},
      next: 'p2',
    };
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('administrator'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    server.expectOne('/api/checkouts/c1/runs?after=p2').flush(second);
    await settled();
    await press(button('Show more runs'));
    const late = server.expectOne('/api/checkouts/c1/runs?after=p3');
    expect(rowLinks()).toEqual([
      '/checkouts/c1/runs/r_1',
      '/checkouts/c1/runs/r_2',
    ]);
    await revokeConfirmed();
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush(revoked);
    await settled();
    expect(said()).toContain('This checkout is revoked.');

    // Act
    late.flush(third);

    // Assert
    await settled();
    expect(rowLinks()).toEqual(['/checkouts/c1/runs/r_1']);
    expect(buttons()).toEqual(['Show more runs']);
    await press(button('Show more runs'));
    server
      .expectOne('/api/checkouts/c1/runs?after=p2')
      .flush({...second, next: null});
    await settled();
    expect(rowLinks()).toEqual([
      '/checkouts/c1/runs/r_1',
      '/checkouts/c1/runs/r_2',
    ]);
    expect(buttons()).toEqual(['All runs are shown']);
  });

  it('shows the checkout as it loads anew where more runs asked for on an earlier visit arrive after coming back', async () => {
    // Arrange
    const late = {
      ...checkout('reader'),
      runs: [
        {
          id: 'r_2',
          loop: 'ship',
          state: 'failed',
          mark: 'not verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: null,
    };
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();
    await goTo('/checkouts/c1');
    const again = await asked('/api/checkouts/c1/runs');

    // Act
    more.flush(late);

    // Assert
    // The page is still loading, so it never settles: give the late answer a task to arrive, then look.
    await new Promise(resolve => setTimeout(resolve, 0));
    await settled();
    expect(rowLinks()).toEqual([]);
    expect(said()).toContain('Loading the runs…');
    again.flush({...checkout('reader'), next: 'p2'});
    await settled();
    expect(rowLinks()).toEqual(['/checkouts/c1/runs/r_1']);
    expect(buttons()).toEqual(['Show more runs']);
  });

  it('adds only the runs asked for on this visit, where more runs asked for on an earlier visit arrive late', async () => {
    // Arrange
    const late = {
      ...checkout('reader'),
      runs: [
        {
          id: 'r_2',
          loop: 'ship',
          state: 'failed',
          mark: 'not verified',
          receivedAt: RECEIVED,
          checkedAt: RECEIVED,
        },
      ],
      refusals: [],
      next: 'p3',
    };
    const ownRuns = {...late, next: null};
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await goTo('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();
    await goTo('/checkouts/c1');
    const again = await asked('/api/checkouts/c1/runs');
    again.flush({...checkout('reader'), next: 'p2'});
    await settled();
    await press(button('Show more runs'));
    const own = server.expectOne('/api/checkouts/c1/runs?after=p2');

    // Act
    more.flush(late);

    // Assert
    await settled();
    expect(rowLinks()).toEqual(['/checkouts/c1/runs/r_1']);
    expect(buttons()).toEqual(['Loading…']);
    expect(refusesClicks(button('Loading…'))).toBe(true);
    own.flush(ownRuns);
    await settled();
    expect(rowLinks()).toEqual([
      '/checkouts/c1/runs/r_1',
      '/checkouts/c1/runs/r_2',
    ]);
    expect(buttons()).toEqual(['All runs are shown']);
  });

  it('shows no failure to load more runs once the checkout is revoked', async () => {
    // Arrange
    const revoked = {
      ...checkout('administrator'),
      checkout: {id: 'c1', repository: 'shop', revoked: true},
      next: 'p2',
    };
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('administrator'),
      next: 'p2',
    });
    await press(button('Show more runs'));
    server
      .expectOne('/api/checkouts/c1/runs?after=p2')
      .flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    await press(button('Revoke'));

    // Act
    await answerDialog('Revoke this checkout');

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush(revoked);
    await settled();
    expect(said()).toContain('This checkout is revoked.');
    expect(alerts()).toEqual([]);
  });

  it('shows the failure of a revocation made before leaving the checkout on coming back to it', async () => {
    // Arrange
    const other = {
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    };
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await revokeConfirmed();
    const revocation = server.expectOne('/api/checkouts/c1/revocation');
    await open('/checkouts/c2', '/api/checkouts/c2/runs', other);
    await goTo('/checkouts/c1');
    server.expectOne('/api/checkouts/c1/runs').flush(checkout('administrator'));
    await settled();

    // Act
    revocation.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c1');
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttons()).toEqual(['Revoke']);
  });

  it('shows the checkout as revoked on coming back to it by its address while its revocation is answered', async () => {
    // Arrange
    const other = {
      role: 'administrator',
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      runs: [],
      refusals: [],
      next: null,
    };
    const revoked = {
      ...checkout('administrator'),
      checkout: {id: 'c1', repository: 'shop', revoked: true},
    };
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await revokeConfirmed();
    const revocation = server.expectOne('/api/checkouts/c1/revocation');
    await open('/checkouts/c2', '/api/checkouts/c2/runs', other);
    await goTo('/checkouts/c1');
    server.expectOne('/api/checkouts/c1/runs').flush(checkout('administrator'));
    await settled();

    // Act
    revocation.flush({});

    // Assert
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush(revoked);
    await settled();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c1');
    expect(said()).toContain('This checkout is revoked.');
    expect(buttons()).not.toContain('Revoke');
  });
});

describe('the question before revoking', () => {
  it('can be used by keyboard: the revoke confirmation', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await press(button('Revoke'));

    // Act
    const report = await axe.run(document.body, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const asking = dialog();
    if (asking === null) throw new Error('No dialog asks before revoking.');
    const controls = controlsIn(asking);
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.map(textOf)).toEqual(['Cancel', 'Revoke this checkout']);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});

describe('a button that is busy', () => {
  it('sends one request to revoke a checkout where the dialog’s button is clicked twice', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await press(button('Revoke'));
    const confirming = inDialog('Revoke this checkout');

    // Act
    await press(confirming);
    await press(confirming);

    // Assert
    const requests = server.match('/api/checkouts/c1/revocation');
    expect(requests).toHaveLength(1);
    for (const request of requests) request.flush({});
    const reload = await asked('/api/checkouts/c1/runs');
    reload.flush(checkout('administrator'));
    await settled();
  });

  it('keeps a second revocation on a return visit waiting where the first one, made before leaving, ends late', async () => {
    // Arrange
    const other = {
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    };
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    await revokeConfirmed();
    await open('/checkouts/c2', '/api/checkouts/c2/runs', other);
    await goTo('/checkouts/c1');
    server.expectOne('/api/checkouts/c1/runs').flush(checkout('administrator'));
    await settled();
    await revokeConfirmed();
    const [first, second] = server.match('/api/checkouts/c1/revocation');
    if (first === undefined || second === undefined) {
      throw new Error('Two revocations were not asked for.');
    }

    // Act
    first.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(refusesClicks(button('Revoke'))).toBe(true);
    expect(alerts()).toEqual([]);
    second.flush(null, SERVER_FAILED);
    await settled();
    expect(refusesClicks(button('Revoke'))).toBe(false);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });
});
