import {DATE_PIPE_DEFAULT_OPTIONS} from '@angular/common';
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
import {provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import axe from 'axe-core';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {fieldLabelled, typeInto} from '../testing/page_parts.js';
import {DATE_FORMAT} from './app.js';
import {ClubhouseApi} from './clubhouse_api.js';
import {routes} from './routes.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

/** What a server that takes keys answers `GET /api/session` with where nobody is signed in. */
const BY_KEYS = {way: 'keys', caller: null};

/** What a server that takes keys answers `GET /api/session` with once the administrator's key signed in. */
const ADMINISTRATOR = {
  way: 'keys',
  caller: {role: 'administrator', name: null, account: false},
};

/** What the server answers `GET /api/session` with once a member signed in with a company account. */
const MEMBER = {
  way: 'company',
  caller: {role: 'member', name: 'Ada Lovelace', account: false},
};

/** What a server that takes keys answers `GET /api/session` with once the reader's key signed in. */
const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

let harness: RouterTestingHarness;
let server: HttpTestingController;
/** What the server says of how to sign in and who is signed in; a test sets it before the page asks. */
let session: object;

/** Answers the open address that says how to sign in, whenever a page asks it; every other request waits for the test. */
const sayingHowToSignIn: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' && request.url === '/api/session'
    ? of(new HttpResponse({status: 200, body: session}))
    : next(request);

beforeEach(async () => {
  // A test that failed with a request still open leaves its page set up; the next one starts without it.
  TestBed.resetTestingModule();
  session = BY_KEYS;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sayingHowToSignIn])),
      provideHttpClientTesting(),
      provideRouter(routes),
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
  server.verify();
});

function page(): HTMLElement {
  const shown = harness.routeNativeElement;
  if (shown === null) throw new Error('No page is shown.');
  return shown;
}

const said = (): string => page().textContent.replace(/\s+/g, ' ');

/** Opens a page and answers the one request it makes. */
async function open(
  path: string,
  request: string,
  answer: object
): Promise<void> {
  await harness.navigateByUrl(path);
  server.expectOne(request).flush(answer);
  await settled();
}

async function settled(): Promise<void> {
  await harness.fixture.whenStable();
  harness.detectChanges();
}

/** Lets an answer to a call the page made by itself reach it, which takes a task more than the page's own loading. */
async function drained(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await settled();
}

function button(name: string): HTMLButtonElement {
  const found = [...page().querySelectorAll('button')].find(
    candidate => candidate.textContent.trim() === name
  );
  if (found === undefined) throw new Error(`No button says "${name}".`);
  return found;
}

const buttons = (): string[] =>
  [...page().querySelectorAll('button')].map(found => found.textContent.trim());

/** Whether a button turns a click away: the page keeps a busy one focusable, so it is marked rather than disabled. */
const refusesClicks = (found: HTMLButtonElement): boolean =>
  found.disabled || found.getAttribute('aria-disabled') === 'true';

/** What every alert on the page says, in order. */
const alerts = (): string[] =>
  [...page().querySelectorAll('[role=alert]')].map(found =>
    found.textContent.replace(/\s+/g, ' ').trim()
  );

/** What each paragraph shown on the page says, in order; one in a part the page hides is not shown. */
const paragraphs = (): string[] =>
  [...page().querySelectorAll('p')]
    .filter(found => found.closest('[hidden]') === null)
    .map(found => found.textContent.replace(/\s+/g, ' ').trim());

/** The button beside the page's heading that shows the page's explanation. */
const helpButton = (): HTMLButtonElement => button('Help');

/** What the explanation the help button shows says, where it is shown. */
function helpSays(): string | null {
  const shows = helpButton().getAttribute('aria-controls');
  if (shows === null)
    throw new Error('The help button names nothing it shows.');
  const explanation = document.getElementById(shows);
  if (explanation === null || explanation.hidden) return null;
  return explanation.textContent.replace(/\s+/g, ' ').trim();
}

/** Each link of the page's way back: what it says and where it leads, in order. */
const waysBack = (): Array<[string, string | null]> =>
  [...page().querySelectorAll('nav[aria-label="Way back"] a')].map(link => [
    link.textContent.trim(),
    link.getAttribute('href'),
  ]);

const WHAT_A_CHECKOUT_IS =
  'A checkout is one working copy of a repository. Each one linked here sends this server the records of the work done in it.';
const WHAT_A_RUN_IS =
  'A run is one piece of work done through lilcaddie. Its mark says how far the record of it can be trusted.';

const NO_PROJECT_YET =
  'You are in no project yet. An administrator can add you to one.';

/** Where each link in the rows of the page's tables leads, in order. */
const rowLinks = (): Array<string | null> =>
  [...page().querySelectorAll('tbody tr a')].map(link =>
    link.getAttribute('href')
  );

/** What each header of the page's tables says, in order. */
const columnHeaders = (): string[] =>
  [...page().querySelectorAll('thead th')].map(header =>
    header.textContent.replace(/\s+/g, ' ').trim()
  );

/** What each cell of each row of the page's tables says, with one space wherever it breaks, row by row. */
const rowCells = (): string[][] =>
  [...page().querySelectorAll('tbody tr')].map(row =>
    [...row.querySelectorAll('td')].map(cell =>
      cell.textContent.replace(/\s+/g, ' ').trim()
    )
  );

/** The time the cell under "Received" of each row gives, as the machine reads it, in order. */
const receivedCellTimes = (): Array<string | null> => {
  const received = columnHeaders().indexOf('Received');
  return [...page().querySelectorAll('tbody tr')].map(
    row =>
      row
        .querySelectorAll('td')
        [received]?.querySelector('time')
        ?.getAttribute('datetime') ?? null
  );
};

/** Each fact the page lists: what it is and what it says, in order. */
const facts = (): Array<[string, string]> =>
  [...page().querySelectorAll('dl.facts dt')].map(term => [
    term.textContent.replace(/\s+/g, ' ').trim(),
    term.nextElementSibling?.tagName === 'DD'
      ? term.nextElementSibling.textContent.replace(/\s+/g, ' ').trim()
      : '',
  ]);

/** How many sentences explaining a mark the page's tables hold. */
const markSentencesInTables = (): number =>
  page().querySelectorAll('table .mark-says').length;

/** Has the server say who is signed in, as the page's frame asks it before a page is shown. */
async function signedInAs(who: object): Promise<void> {
  session = who;
  await TestBed.inject(ClubhouseApi).session();
}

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

const run = {
  id: 'r_1',
  loop: 'ship',
  level: 'full',
  goal: '<b>Ship it</b>',
  state: 'completed',
  mark: 'verified',
  receivedAt: RECEIVED,
  checkedAt: RECEIVED,
  phases: [
    {
      name: 'build',
      checks: [
        {name: 'command:test', passed: true},
        {name: 'evidence:built', passed: false},
      ],
    },
  ],
};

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
    button('Link a checkout').click();
    harness.detectChanges();
    const name = page().querySelector('input');
    if (name === null) throw new Error('No field asks for the repository.');
    name.value = 'shop';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();

    // Act
    button('Make a link code').click();

    // Assert
    const request = server.expectOne('/api/link-codes');
    expect(request.request.body).toEqual({repository: 'shop'});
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
    button('Link a checkout').click();
    harness.detectChanges();
    const name = page().querySelector('input');
    if (name === null) throw new Error('No field asks for the repository.');
    name.value = 'shop';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();

    // Act
    button('Make a link code').click();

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
    await harness.navigateByUrl('/repositories');

    // Act
    server
      .expectOne('/api/checkouts')
      .flush(null, {status: 401, statusText: 'Unauthorized'});
    await settled();

    // Assert
    expect(fieldLabelled(page(), 'Key').type).toBe('password');
    expect(buttons()).toEqual(['Sign in', 'Sign in with a key']);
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
    button('Link a checkout').click();
    harness.detectChanges();
    const name = page().querySelector('input');
    if (name === null) throw new Error('No field asks for the repository.');
    name.value = 'shop';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();

    // Act
    button('Make a link code').click();

    // Assert
    server
      .expectOne('/api/link-codes')
      .flush({code: 'A'.repeat(22), expiresAt: expires});
    await settled();
    expect(page().querySelector('[role=status] time')?.textContent.trim()).toBe(
      '1 Mar 2026, 11:15 GMT+0'
    );
  });

  it('says why a link code was not made, and shows no code', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    button('Link a checkout').click();
    harness.detectChanges();
    const name = page().querySelector('input');
    if (name === null) throw new Error('No field asks for the repository.');
    name.value = 'shop';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();

    // Act
    button('Make a link code').click();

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
    button('Link a checkout').click();
    harness.detectChanges();
    const name = page().querySelector('input');
    if (name === null) throw new Error('No field asks for the repository.');
    name.value = 'shop';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();
    button('Make a link code').click();
    server
      .expectOne('/api/link-codes')
      .flush({code: 'A'.repeat(22), expiresAt: RECEIVED});
    await settled();
    button('Link a checkout').click();
    harness.detectChanges();

    // Act
    button('Link a checkout').click();

    // Assert
    harness.detectChanges();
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
    button('Link a checkout').click();
    harness.detectChanges();
    const name = page().querySelector('input');
    if (name === null) throw new Error('No field asks for the repository.');
    name.value = 'shop';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();
    button('Make a link code').click();
    server
      .expectOne('/api/link-codes')
      .flush(null, {status: 400, statusText: 'Bad Request'});
    await settled();
    const refusedWith = alerts();
    button('Link a checkout').click();
    harness.detectChanges();

    // Act
    button('Link a checkout').click();

    // Assert
    harness.detectChanges();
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
    button('Show more checkouts').click();

    // Assert
    const request = server.expectOne('/api/checkouts?after=p2');
    expect(request.request.params.get('after')).toBe('p2');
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
    button('Show more checkouts').click();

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
    button('Show more checkouts').click();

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
    button('Link a checkout').click();
    harness.detectChanges();
    const name = page().querySelector('input');
    if (name === null) throw new Error('No field asks for the repository.');
    name.value = 'shop';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();

    // Act
    button('Make a link code').click();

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
    button('Link a checkout').click();

    // Assert
    harness.detectChanges();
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
    helpButton().click();

    // Assert
    harness.detectChanges();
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
      [
        'r_1',
        'fix',
        'waiting for a person',
        'verified',
        '1 Mar 2026, 11:00 GMT+0',
      ],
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
    expect(markSentencesInTables()).toBe(0);
  });
});

const LATER = '2026-03-02T09:30:00.000Z';

/** The runs of every checkout, newest first, as `GET /api/runs` gives them. */
const everyRun = (next: string | null): object => ({
  role: 'reader',
  runs: [
    {
      id: 'r_2',
      checkout: 'c2',
      repository: 'tools',
      loop: 'fix',
      state: 'escalated',
      mark: 'not verified',
      receivedAt: LATER,
      checkedAt: LATER,
    },
    {
      id: 'r_1',
      checkout: 'c1',
      repository: 'shop',
      loop: 'ship',
      state: 'completed',
      mark: 'verified',
      receivedAt: RECEIVED,
      checkedAt: RECEIVED,
    },
  ],
  next,
});

/** The next page of runs, after the mark `p2`. */
const olderRuns = {
  role: 'reader',
  runs: [
    {
      id: 'r_0',
      checkout: 'c1',
      repository: 'shop',
      loop: 'ship',
      state: 'aborted',
      mark: 'signed',
      receivedAt: '2026-02-28T08:00:00.000Z',
      checkedAt: '2026-02-28T08:00:00.000Z',
    },
  ],
  next: null,
};

/** The time each row of the page's tables gives, as written and as the machine reads it, in order. */
const rowTimes = (): Array<[string, string | null]> =>
  [...page().querySelectorAll('tbody tr time')].map(time => [
    time.textContent.trim(),
    time.getAttribute('datetime'),
  ]);

describe('the runs page', () => {
  it('lists the runs the server gives, each with its repository, loop, outcome, mark and time received, and each linking to its run page', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await open('/runs', '/api/runs', list);

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Runs');
    expect(rowLinks()).toEqual([
      '/checkouts/c2/runs/r_2',
      '/checkouts/c1/runs/r_1',
    ]);
    expect(rowCells()).toEqual([
      [
        'r_2',
        'tools',
        'fix',
        'waiting for a person',
        'not verified',
        '2 Mar 2026, 09:30 GMT+0',
      ],
      [
        'r_1',
        'shop',
        'ship',
        'completed',
        'verified',
        '1 Mar 2026, 11:00 GMT+0',
      ],
    ]);
    expect(receivedCellTimes()).toEqual([LATER, RECEIVED]);
    expect(rowTimes().find(([, at]) => at === LATER)).toEqual([
      '2 Mar 2026, 09:30 GMT+0',
      LATER,
    ]);
    expect(rowTimes().find(([, at]) => at === RECEIVED)).toEqual([
      '1 Mar 2026, 11:00 GMT+0',
      RECEIVED,
    ]);
  });

  it('offers Show more where the server gives a mark for the next page, and adds the next page below', async () => {
    // Arrange
    await open('/runs', '/api/runs', everyRun('p2'));

    // Act
    button('Show more runs').click();

    // Assert
    const request = server.expectOne('/api/runs?after=p2');
    expect(request.request.params.get('after')).toBe('p2');
    request.flush(olderRuns);
    await settled();
    expect(rowLinks()).toEqual([
      '/checkouts/c2/runs/r_2',
      '/checkouts/c1/runs/r_1',
      '/checkouts/c1/runs/r_0',
    ]);
    expect(buttons()).toContain('All runs are shown');
    expect(buttons()).not.toContain('Show more runs');
  });

  it('offers no Show more where the server gives no mark for a next page', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await open('/runs', '/api/runs', list);

    // Assert
    expect(rowLinks()).toHaveLength(2);
    expect(buttons()).toEqual(['Help']);
  });

  it('says where no run was received what belongs there and what to do first', async () => {
    // Arrange
    const none = {role: 'reader', runs: [], next: null};

    // Act
    await open('/runs', '/api/runs', none);

    // Assert
    expect(rowLinks()).toEqual([]);
    expect(paragraphs()).toContain(
      'No run has been received yet. Ask an administrator for a link code to link a checkout; each run done in it is listed here once it ends.'
    );
  });

  it.each([
    [
      'an administrator',
      ADMINISTRATOR,
      'administrator',
      'No run has been received yet. Link a checkout on the Repositories page; each run done in it is listed here once it ends.',
    ],
    [
      'a member',
      MEMBER,
      'member',
      'No run has been received yet. Ask an administrator for a link code to link a checkout; each run done in it is listed here once it ends.',
    ],
    [
      'the reader key',
      READER,
      'reader',
      'No run has been received yet. Ask whoever holds the administrator’s key for a link code to link a checkout; each run done in it is listed here once it ends.',
    ],
  ])(
    'tells %s where no run was received how they get a checkout linked',
    async (_who, who, role, text) => {
      // Arrange
      await signedInAs(who);

      // Act
      await open('/runs', '/api/runs', {role, runs: [], next: null});

      // Assert
      expect(rowLinks()).toEqual([]);
      expect(paragraphs()).toContain(text);
    }
  );

  it('shows no paragraph defining a run above or within the list of runs that has entries', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await open('/runs', '/api/runs', list);

    // Assert
    expect(paragraphs()).toEqual([]);
  });

  it('heads its table Run, Repository, Kind of work, Outcome, Mark and Received', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await open('/runs', '/api/runs', list);

    // Assert
    expect(columnHeaders()).toEqual([
      'Run',
      'Repository',
      'Kind of work',
      'Outcome',
      'Mark',
      'Received',
    ]);
  });

  it('explains no mark in its table', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await open('/runs', '/api/runs', list);

    // Assert
    expect(rowLinks()).toHaveLength(2);
    expect(markSentencesInTables()).toBe(0);
  });

  it('moves the focus to the page’s heading where the list of runs loads after "Try again"', async () => {
    // Arrange
    await harness.navigateByUrl('/runs');
    server.expectOne('/api/runs').flush(null, SERVER_FAILED);
    await settled();
    button('Try again').focus();

    // Act
    button('Try again').click();

    // Assert
    const again = await vi.waitFor(() => server.expectOne('/api/runs'));
    again.flush(everyRun(null));
    await drained();
    const focused = document.activeElement;
    expect(focused?.tagName).toBe('H1');
    expect(focused).toBe(page().querySelector('h1'));
  });

  it.each([
    ['/runs', '/api/runs', everyRun(null), 'Runs'],
    ['/repositories', '/api/checkouts', checkouts('reader'), 'Repositories'],
    [
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('reader'),
      'Checkout c1',
    ],
    ['/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run, 'Run r_1'],
  ])(
    'moves the focus to the page’s heading where the page loads after "Try again": %s',
    async (path, request, answer, heading) => {
      // Arrange
      await harness.navigateByUrl(path);
      server.expectOne(request).flush(null, SERVER_FAILED);
      await settled();
      button('Try again').focus();

      // Act
      button('Try again').click();

      // Assert
      const again = await vi.waitFor(() => server.expectOne(request));
      again.flush(answer);
      await drained();
      const focused = document.activeElement;
      expect(focused?.tagName).toBe('H1');
      expect(focused?.textContent.trim()).toBe(heading);
      expect(focused).toBe(page().querySelector('h1'));
    }
  );

  it('shows the page’s explanation of a run’s outcome and mark when the help button beside its heading is pressed', async () => {
    // Arrange
    await open('/runs', '/api/runs', everyRun(null));
    const before = helpButton().getAttribute('aria-expanded');

    // Act
    helpButton().click();

    // Assert
    harness.detectChanges();
    expect(before).toBe('false');
    expect(helpButton().getAttribute('aria-expanded')).toBe('true');
    expect(helpSays()).toContain(WHAT_A_RUN_IS);
  });

  it('shows the sign-in page where the session was lost before the list of runs is asked for', async () => {
    // Arrange
    await harness.navigateByUrl('/runs');

    // Act
    server
      .expectOne('/api/runs')
      .flush(null, {status: 401, statusText: 'Unauthorized'});
    await settled();

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Sign in');
    expect(fieldLabelled(page(), 'Key').type).toBe('password');
  });
});

describe('the page of one run, its outcome first', () => {
  it.each([
    ['active', 'verified', 'Active, marked verified.'],
    ['paused', 'signed', 'Paused, marked signed.'],
    ['escalated', 'verified', 'Waiting for a person, marked verified.'],
    ['completed', 'verified', 'Completed, marked verified.'],
    ['failed', 'not verified', 'Failed, marked not verified.'],
    ['aborted', 'signed', 'Aborted, marked signed.'],
  ])(
    'states its outcome and its mark in one sentence directly under the page’s heading: %s, %s',
    async (state, mark, sentence) => {
      // Arrange
      const answer = {...run, state, mark};

      // Act
      await open(
        '/checkouts/c1/runs/r_1',
        '/api/checkouts/c1/runs/r_1',
        answer
      );

      // Assert
      const heading = page().querySelector('h1');
      const next = heading?.nextElementSibling;
      expect(next?.tagName).toBe('P');
      expect(next?.textContent.replace(/\s+/g, ' ').trim()).toBe(sentence);
    }
  );

  it('states the outcome before the goal and the phases', async () => {
    // Arrange
    const answer = run;

    // Act
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', answer);

    // Assert
    const order = [
      ...page().querySelectorAll('h1, h1 + p, blockquote, h2'),
    ].map(found =>
      found.tagName === 'P'
        ? found.textContent.replace(/\s+/g, ' ').trim()
        : found.tagName
    );
    expect(order).toEqual([
      'H1',
      'Completed, marked verified.',
      'BLOCKQUOTE',
      'H2',
    ]);
  });

  it('leads the way back to the Runs page and to its checkout', async () => {
    // Arrange
    const answer = run;

    // Act
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', answer);

    // Assert
    expect(waysBack()).toEqual([
      ['Runs', '/runs'],
      ['Checkout c1', '/checkouts/c1'],
    ]);
  });
});

describe('a page whose content the server did not give', () => {
  it.each([
    ['/repositories', '/api/checkouts', ['Help', 'Try again']],
    ['/checkouts/c1', '/api/checkouts/c1/runs', ['Try again']],
    ['/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', ['Try again']],
    ['/runs', '/api/runs', ['Help', 'Try again']],
  ])(
    'says why, and offers to try again: %s',
    async (path, request, offered) => {
      // Arrange
      await harness.navigateByUrl(path);

      // Act
      server.expectOne(request).flush(null, SERVER_FAILED);

      // Assert
      await settled();
      expect(alerts()).toEqual([OTHER_PROBLEM]);
      expect(buttons()).toEqual(offered);
    }
  );

  it.each([
    ['/repositories', '/api/checkouts', checkouts('reader'), 'shop'],
    [
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('reader'),
      'Event 4 does not agree.',
    ],
    [
      '/checkouts/c1/runs/r_1',
      '/api/checkouts/c1/runs/r_1',
      run,
      'command:test passed',
    ],
  ])(
    'asks again on "Try again", and shows what the server then gives: %s',
    async (path, request, answer, shownText) => {
      // Arrange
      await harness.navigateByUrl(path);
      server.expectOne(request).flush(null, SERVER_FAILED);
      await settled();

      // Act
      button('Try again').click();

      // Assert
      const asked = await vi.waitFor(() => server.expectOne(request));
      asked.flush(answer);
      await settled();
      expect(alerts()).toEqual([]);
      expect(buttons()).not.toContain('Try again');
      expect(said()).toContain(shownText);
    }
  );

  it.each([
    [
      'no answer at all',
      (asked: TestRequest): void => {
        asked.error(new ProgressEvent('error'));
      },
      'The server did not answer. Check that you can reach it, then try again.',
    ],
    [
      '404',
      (asked: TestRequest): void => {
        asked.flush(null, {status: 404, statusText: 'Not Found'});
      },
      'The server holds nothing at this address.',
    ],
    [
      '429',
      (asked: TestRequest): void => {
        asked.flush(null, {status: 429, statusText: 'Too Many Requests'});
      },
      'The server was asked too often. Wait a minute, then try again.',
    ],
  ])(
    'says why in the words for what the server did: %s',
    async (_kind, fail, text) => {
      // Arrange
      await harness.navigateByUrl('/checkouts/c1');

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
    button('Revoke').click();
    harness.detectChanges();

    // Act
    button('Yes, revoke this checkout').click();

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
    const shown = page().querySelector('.refusals li > span');
    expect(shown?.textContent).toBe(reason);
  });

  it('revokes only once an administrator confirmed', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    button('Revoke').click();
    harness.detectChanges();
    server.expectNone('/api/checkouts/c1/revocation');

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    const request = server.expectOne('/api/checkouts/c1/revocation');
    expect(request.request.method).toBe('POST');
    request.flush({});
    server.expectOne('/api/checkouts/c1/runs').flush(checkout('administrator'));
  });

  it('shows the checkout as revoked, with the focus on saying so, once revoking is confirmed', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    button('Revoke').click();
    harness.detectChanges();
    const revoked = {
      ...checkout('administrator'),
      checkout: {id: 'c1', repository: 'shop', revoked: true},
    };

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    server.expectOne('/api/checkouts/c1/runs').flush(revoked);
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
    button('Show more runs').click();

    // Assert
    const request = server.expectOne('/api/checkouts/c1/runs?after=p2');
    expect(request.request.params.get('after')).toBe('p2');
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
    button('Show more runs').click();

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
    button('Revoke').click();
    harness.detectChanges();

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(said()).not.toContain('This checkout is revoked.');
    expect(button('Yes, revoke this checkout').disabled).toBe(false);
  });

  it('shows no failure of the attempt before while revoking the checkout again waits', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    server.expectOne('/api/checkouts/c1/revocation').flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    harness.detectChanges();
    const again = server.expectOne('/api/checkouts/c1/revocation');
    expect(alerts()).toEqual([]);
    expect(refusesClicks(button('Yes, revoke this checkout'))).toBe(true);
    again.flush(null, SERVER_FAILED);
    await drained();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });

  it('says the checkout was revoked where only loading it again failed', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    button('Revoke').click();
    harness.detectChanges();

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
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
    button('Revoke').click();
    harness.detectChanges();

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    reload.flush(null, {status: 401, statusText: 'Unauthorized'});
    await settled();
    expect(fieldLabelled(page(), 'Key').type).toBe('password');
    expect(buttons()).toEqual(['Sign in', 'Sign in with a key']);
  });

  it('says the checkout was revoked where loading it again gives an answer the page does not understand', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    button('Revoke').click();
    harness.detectChanges();

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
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
    button('Show more runs').click();
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await harness.navigateByUrl('/checkouts/c2');
    const shown = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c2/runs')
    );
    shown.flush(other);
    await settled();

    // Act
    more.flush(late);

    // Assert
    await drained();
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
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    const revocation = server.expectOne('/api/checkouts/c1/revocation');
    await harness.navigateByUrl('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush(other);
    await settled();

    // Act
    revocation.flush({});

    // Assert
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    reload.flush(revoked);
    await drained();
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
    button('Show more runs').click();
    server
      .expectOne('/api/checkouts/c1/runs?after=p2')
      .flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);

    // Act
    await harness.navigateByUrl('/checkouts/c2');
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
    button('Show more runs').click();
    const pending = server.expectOne('/api/checkouts/c1/runs?after=p2');

    // Act
    await harness.navigateByUrl('/checkouts/c2');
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
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    server.expectOne('/api/checkouts/c1/revocation').flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);

    // Act
    await harness.navigateByUrl('/checkouts/c2');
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
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    const pending = server.expectOne('/api/checkouts/c1/revocation');
    await harness.navigateByUrl('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();

    // Act
    button('Revoke').click();
    harness.detectChanges();

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(refusesClicks(button('Yes, revoke this checkout'))).toBe(false);
    pending.flush({});
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    reload.flush(checkout('administrator'));
  });

  it('shows no failure to load more runs of the checkout before where it arrives after the page moved on', async () => {
    // Arrange
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    button('Show more runs').click();
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await harness.navigateByUrl('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      next: 'q2',
    });
    await settled();

    // Act
    more.flush(null, SERVER_FAILED);

    // Assert
    await drained();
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
    button('Show more runs').click();
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await harness.navigateByUrl('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
      next: 'q2',
    });
    await settled();
    button('Show more runs').click();
    const loading = server.expectOne('/api/checkouts/c2/runs?after=q2');

    // Act
    more.flush(late);

    // Assert
    await drained();
    expect(buttons()).toEqual(['Loading…']);
    expect(refusesClicks(button('Loading…'))).toBe(true);
    loading.flush(own);
    await drained();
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
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    const revocation = server.expectOne('/api/checkouts/c1/revocation');
    await harness.navigateByUrl('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();

    // Act
    revocation.flush(null, SERVER_FAILED);

    // Assert
    await drained();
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
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    const before = server.expectOne('/api/checkouts/c1/revocation');
    await harness.navigateByUrl('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('administrator'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    const own = server.expectOne('/api/checkouts/c2/revocation');

    // Act
    before.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c2');
    expect(refusesClicks(button('Yes, revoke this checkout'))).toBe(true);
    own.flush({});
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c2/runs')
    );
    reload.flush(revoked);
    await drained();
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
    button('Show more runs').click();
    server.expectOne('/api/checkouts/c1/runs?after=p2').flush(rest);
    await drained();
    expect(buttons()).toEqual(['All runs are shown']);

    // Act
    await harness.navigateByUrl('/checkouts/c2');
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
    button('Show more runs').click();
    server.expectOne('/api/checkouts/c1/runs?after=p2').flush(rest);
    await drained();
    expect(buttons()).toEqual(['All runs are shown', 'Revoke']);
    button('Revoke').click();
    harness.detectChanges();

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    reload.flush(revoked);
    await drained();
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
    button('Show more runs').click();
    server.expectOne('/api/checkouts/c1/runs?after=p2').flush(second);
    await drained();
    button('Show more runs').click();
    harness.detectChanges();
    const late = server.expectOne('/api/checkouts/c1/runs?after=p3');
    expect(rowLinks()).toEqual([
      '/checkouts/c1/runs/r_1',
      '/checkouts/c1/runs/r_2',
    ]);
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    reload.flush(revoked);
    await drained();
    expect(said()).toContain('This checkout is revoked.');

    // Act
    late.flush(third);

    // Assert
    await drained();
    expect(rowLinks()).toEqual(['/checkouts/c1/runs/r_1']);
    expect(buttons()).toEqual(['Show more runs']);
    button('Show more runs').click();
    server
      .expectOne('/api/checkouts/c1/runs?after=p2')
      .flush({...second, next: null});
    await drained();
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
    button('Show more runs').click();
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await harness.navigateByUrl('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();
    await harness.navigateByUrl('/checkouts/c1');
    const again = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );

    // Act
    more.flush(late);

    // Assert
    // The page is still loading, so it never settles: give the late answer a task to arrive, then look.
    await new Promise(resolve => setTimeout(resolve, 0));
    harness.detectChanges();
    expect(rowLinks()).toEqual([]);
    expect(said()).toContain('Loading the runs…');
    again.flush({...checkout('reader'), next: 'p2'});
    await drained();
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
    const asked = {...late, next: null};
    await open('/checkouts/c1', '/api/checkouts/c1/runs', {
      ...checkout('reader'),
      next: 'p2',
    });
    button('Show more runs').click();
    const more = server.expectOne('/api/checkouts/c1/runs?after=p2');
    await harness.navigateByUrl('/checkouts/c2');
    server.expectOne('/api/checkouts/c2/runs').flush({
      ...checkout('reader'),
      checkout: {id: 'c2', repository: 'shop', revoked: false},
    });
    await settled();
    await harness.navigateByUrl('/checkouts/c1');
    const again = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    again.flush({...checkout('reader'), next: 'p2'});
    await drained();
    button('Show more runs').click();
    const own = server.expectOne('/api/checkouts/c1/runs?after=p2');

    // Act
    more.flush(late);

    // Assert
    await drained();
    expect(rowLinks()).toEqual(['/checkouts/c1/runs/r_1']);
    expect(buttons()).toEqual(['Loading…']);
    expect(refusesClicks(button('Loading…'))).toBe(true);
    own.flush(asked);
    await drained();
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
    button('Show more runs').click();
    server
      .expectOne('/api/checkouts/c1/runs?after=p2')
      .flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    button('Revoke').click();
    harness.detectChanges();

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    server.expectOne('/api/checkouts/c1/revocation').flush({});
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    reload.flush(revoked);
    await drained();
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
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    const revocation = server.expectOne('/api/checkouts/c1/revocation');
    await open('/checkouts/c2', '/api/checkouts/c2/runs', other);
    await harness.navigateByUrl('/checkouts/c1');
    server.expectOne('/api/checkouts/c1/runs').flush(checkout('administrator'));
    await settled();

    // Act
    revocation.flush(null, SERVER_FAILED);

    // Assert
    await drained();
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
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    const revocation = server.expectOne('/api/checkouts/c1/revocation');
    await open('/checkouts/c2', '/api/checkouts/c2/runs', other);
    await harness.navigateByUrl('/checkouts/c1');
    server.expectOne('/api/checkouts/c1/runs').flush(checkout('administrator'));
    await settled();

    // Act
    revocation.flush({});

    // Assert
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    reload.flush(revoked);
    await drained();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c1');
    expect(said()).toContain('This checkout is revoked.');
    expect(buttons()).not.toContain('Revoke');
  });
});

describe('the sign-in page', () => {
  it('returns to the page that was asked for once signed in', async () => {
    // Arrange
    await harness.navigateByUrl('/checkouts/c1');
    server
      .expectOne('/api/checkouts/c1/runs')
      .flush(null, {status: 401, statusText: 'Unauthorized'});
    await settled();
    typeInto(page(), 'Key', 'a-key-made-for-a-test');
    harness.detectChanges();

    // Act
    button('Sign in with a key').click();

    // Assert
    server.expectOne('/api/session').flush({role: 'reader'});
    const asked = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    asked.flush(checkout('reader'));
    await settled();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Checkout c1');
    expect(said()).toContain('Event 4 does not agree.');
  });
});

describe('the page of one run', () => {
  it('shows its phases and the result of each check', async () => {
    // Arrange
    const answer = run;

    // Act
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', answer);

    // Assert
    const checks = [...page().querySelectorAll('li')].map(item =>
      item.textContent.replace(/\s+/g, ' ').trim()
    );
    expect(page().querySelector('h2')?.textContent.trim()).toBe('build');
    expect(checks).toEqual(['command:test passed', 'evidence:built failed']);
  });

  it('shows the goal as text somebody wrote', async () => {
    // Arrange
    const answer = run;

    // Act
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', answer);

    // Assert
    expect(page().querySelector('blockquote')?.textContent).toBe(
      '<b>Ship it</b>'
    );
    expect(said()).toContain('written by the agent or developer');
  });

  it('says the goal is not shown for a record sent at results', async () => {
    // Arrange
    const answer = {...run, level: 'results', goal: null};

    // Act
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', answer);

    // Assert
    expect(page().querySelector('blockquote')).toBeNull();
    expect(said()).toContain(
      'The goal is not shown, because this record was sent without the text people and agents wrote.'
    );
  });

  it('shows no goal and says nothing of one for a record sent at full without one', async () => {
    // Arrange
    const answer = {...run, level: 'full', goal: null};

    // Act
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', answer);

    // Assert
    expect(page().querySelector('blockquote')).toBeNull();
    expect(said()).not.toContain('The goal is not shown');
    expect(said()).not.toContain('What this run set out to do:');
    expect(said()).toContain(
      'The work went through these phases, each with its checks:'
    );
  });

  it('keeps the mark of the run now shown where checking the one before answers late', async () => {
    // Arrange
    const other = {...run, id: 'r_2', mark: 'signed'};
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run);
    button('Check again').click();
    const check = server.expectOne('/api/checkouts/c1/runs/r_1/check');
    await harness.navigateByUrl('/checkouts/c1/runs/r_2');
    const shown = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs/r_2')
    );
    shown.flush(other);
    await settled();

    // Act
    check.flush({mark: 'not verified', checkedAt: '2026-03-02T09:00:00.000Z'});

    // Assert
    await drained();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Run r_2');
    expect(
      page().querySelector('clubhouse-trust-mark strong')?.textContent.trim()
    ).toBe('signed');
    expect(
      page().querySelector('[role=status] time')?.getAttribute('datetime')
    ).toBe(RECEIVED);
    expect(said()).toContain('Last checked');
    expect(said()).not.toContain('Checked again');
  });

  it('shows no failure to check the run before on the run now shown', async () => {
    // Arrange
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run);
    button('Check again').click();
    server
      .expectOne('/api/checkouts/c1/runs/r_1/check')
      .flush(null, SERVER_FAILED);
    await settled();
    expect(alerts()).toEqual([OTHER_PROBLEM]);

    // Act
    await harness.navigateByUrl('/checkouts/c1/runs/r_2');
    server.expectOne('/api/checkouts/c1/runs/r_2').flush({...run, id: 'r_2'});
    await settled();

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Run r_2');
    expect(alerts()).toEqual([]);
  });

  it('offers to check the run now shown while checking the one before is still waiting', async () => {
    // Arrange
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run);
    button('Check again').click();
    const pending = server.expectOne('/api/checkouts/c1/runs/r_1/check');

    // Act
    await harness.navigateByUrl('/checkouts/c1/runs/r_2');
    server.expectOne('/api/checkouts/c1/runs/r_2').flush({...run, id: 'r_2'});
    await settled();

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Run r_2');
    expect(refusesClicks(button('Check again'))).toBe(false);
    pending.flush({mark: 'not verified', checkedAt: RECEIVED});
  });

  it('shows no failure to check the run before where it arrives after the page moved on', async () => {
    // Arrange
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run);
    button('Check again').click();
    const check = server.expectOne('/api/checkouts/c1/runs/r_1/check');
    await harness.navigateByUrl('/checkouts/c1/runs/r_2');
    server.expectOne('/api/checkouts/c1/runs/r_2').flush({...run, id: 'r_2'});
    await settled();

    // Act
    check.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Run r_2');
    expect(alerts()).toEqual([]);
    expect(refusesClicks(button('Check again'))).toBe(false);
  });

  it('keeps the run now shown being checked where checking the one before ends late', async () => {
    // Arrange
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run);
    button('Check again').click();
    const before = server.expectOne('/api/checkouts/c1/runs/r_1/check');
    await harness.navigateByUrl('/checkouts/c1/runs/r_2');
    server.expectOne('/api/checkouts/c1/runs/r_2').flush({...run, id: 'r_2'});
    await settled();
    button('Check again').click();
    const own = server.expectOne('/api/checkouts/c1/runs/r_2/check');

    // Act
    before.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Run r_2');
    expect(refusesClicks(button('Check again'))).toBe(true);
    own.flush({mark: 'signed', checkedAt: '2026-03-02T09:00:00.000Z'});
    await drained();
    expect(
      page().querySelector('clubhouse-trust-mark strong')?.textContent.trim()
    ).toBe('signed');
    expect(refusesClicks(button('Check again'))).toBe(false);
  });

  it('says when the run now shown was last checked, though the one before was just checked again', async () => {
    // Arrange
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run);
    button('Check again').click();
    server
      .expectOne('/api/checkouts/c1/runs/r_1/check')
      .flush({mark: 'verified', checkedAt: RECEIVED});
    await drained();
    expect(said()).toContain('Checked again');

    // Act
    await harness.navigateByUrl('/checkouts/c1/runs/r_2');
    server.expectOne('/api/checkouts/c1/runs/r_2').flush({...run, id: 'r_2'});
    await settled();

    // Assert
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Run r_2');
    expect(said()).toContain('Last checked');
    expect(said()).not.toContain('Checked again');
  });

  it('shows the new answer in place of the mark when it is checked again', async () => {
    // Arrange
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run);

    // Act
    button('Check again').click();

    // Assert
    server
      .expectOne('/api/checkouts/c1/runs/r_1/check')
      .flush({mark: 'not verified', checkedAt: RECEIVED});
    await settled();
    expect(page().querySelector('clubhouse-trust-mark')?.textContent).toContain(
      'not verified'
    );
  });
});

describe('every page', () => {
  it.each([
    ['/repositories', '/api/checkouts', checkouts('administrator')],
    ['/checkouts/c1', '/api/checkouts/c1/runs', checkout('administrator')],
    ['/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run],
    ['/runs', '/api/runs', everyRun('p2')],
  ])('can be used by keyboard: %s', async (path, request, answer) => {
    // Arrange
    await open(path, request, answer);

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = [
      ...page().querySelectorAll<HTMLElement>(
        'a, button, input, select, textarea, [role=button], [tabindex]'
      ),
    ];
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('can be used by keyboard: the sign-in page', async () => {
    // Arrange
    await harness.navigateByUrl('/repositories');
    server
      .expectOne('/api/checkouts')
      .flush(null, {status: 401, statusText: 'Unauthorized'});
    await settled();

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = [
      ...page().querySelectorAll<HTMLElement>(
        'a, button, input, select, textarea, [role=button], [tabindex]'
      ),
    ];
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.map(control => control.tagName)).toEqual([
      'INPUT',
      'INPUT',
      'BUTTON',
      'INPUT',
      'BUTTON',
    ]);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('can be used by keyboard: the sign-in page where company sign-in is set', async () => {
    // Arrange
    session = {way: 'company', caller: null};
    await harness.navigateByUrl('/repositories');
    server
      .expectOne('/api/checkouts')
      .flush(null, {status: 401, statusText: 'Unauthorized'});
    await drained();

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = [
      ...page().querySelectorAll<HTMLElement>(
        'a, button, input, select, textarea, [role=button], [tabindex]'
      ),
    ];
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.map(control => control.textContent.trim())).toEqual([
      'Sign in with your company account',
    ]);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('can be used by keyboard: the revoke confirmation', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    button('Revoke').click();
    harness.detectChanges();

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = [
      ...page().querySelectorAll<HTMLElement>(
        'a, button, input, select, textarea, [role=button], [tabindex]'
      ),
    ];
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(buttons()).toEqual([
      'Revoke',
      'Yes, revoke this checkout',
      'No, keep it linked',
    ]);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});

describe('a button that is busy', () => {
  it('sends one request to revoke a checkout where Yes is clicked twice', async () => {
    // Arrange
    await open(
      '/checkouts/c1',
      '/api/checkouts/c1/runs',
      checkout('administrator')
    );
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    harness.detectChanges();

    // Act
    button('Yes, revoke this checkout').click();

    // Assert
    const asked = server.match('/api/checkouts/c1/revocation');
    expect(asked).toHaveLength(1);
    for (const request of asked) request.flush({});
    const reload = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    reload.flush(checkout('administrator'));
    await drained();
  });

  it('sends one request to check a run again where Check again is clicked twice', async () => {
    // Arrange
    await open('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run);
    button('Check again').click();
    harness.detectChanges();

    // Act
    button('Check again').click();

    // Assert
    const asked = server.match('/api/checkouts/c1/runs/r_1/check');
    expect(asked).toHaveLength(1);
    for (const request of asked) {
      request.flush({mark: 'verified', checkedAt: RECEIVED});
    }
    await drained();
  });

  it('sends no request to make a link code for a repository whose name is spaces alone', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    button('Link a checkout').click();
    harness.detectChanges();
    const name = page().querySelector('input');
    if (name === null) throw new Error('No field asks for the repository.');
    name.value = '   ';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();

    // Act
    button('Make a link code').click();

    // Assert
    const asked = server.match('/api/link-codes');
    expect(asked).toHaveLength(0);
  });

  it('sends one request for a link code where Make a link code is clicked twice', async () => {
    // Arrange
    await open('/repositories', '/api/checkouts', checkouts('administrator'));
    button('Link a checkout').click();
    harness.detectChanges();
    const name = page().querySelector('input');
    if (name === null) throw new Error('No field asks for the repository.');
    name.value = 'shop';
    name.dispatchEvent(new Event('input'));
    harness.detectChanges();
    button('Make a link code').click();
    harness.detectChanges();

    // Act
    button('Make a link code').click();

    // Assert
    const asked = server.match('/api/link-codes');
    expect(asked).toHaveLength(1);
    for (const request of asked) {
      request.flush({code: 'A'.repeat(22), expiresAt: RECEIVED});
    }
    await drained();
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
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    await open('/checkouts/c2', '/api/checkouts/c2/runs', other);
    await harness.navigateByUrl('/checkouts/c1');
    server.expectOne('/api/checkouts/c1/runs').flush(checkout('administrator'));
    await settled();
    button('Revoke').click();
    harness.detectChanges();
    button('Yes, revoke this checkout').click();
    const [first, second] = server.match('/api/checkouts/c1/revocation');
    if (first === undefined || second === undefined) {
      throw new Error('Two revocations were not asked for.');
    }

    // Act
    first.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(refusesClicks(button('Yes, revoke this checkout'))).toBe(true);
    expect(alerts()).toEqual([]);
    second.flush(null, SERVER_FAILED);
    await drained();
    expect(refusesClicks(button('Yes, revoke this checkout'))).toBe(false);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });
});
