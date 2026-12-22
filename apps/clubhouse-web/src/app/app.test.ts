import {
  DATE_PIPE_DEFAULT_OPTIONS,
  DatePipe,
  DOCUMENT,
  Location,
  ViewportScroller,
} from '@angular/common';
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
import {ApplicationRef, ErrorHandler} from '@angular/core';
import {TestBed, type ComponentFixture} from '@angular/core/testing';
import {provideRouter, Router} from '@angular/router';
import axe from 'axe-core';
import {of, throwError} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {buttonSaying, textsOf, typeInto} from '../testing/page_parts.js';
import {systemPrefers} from '../testing/system_preference.js';
import {App, appProviders, DATE_FORMAT} from './app.js';
import {routes} from './routes.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';

/** What a server that takes keys answers `GET /api/session` with where nobody is signed in. */
const BY_KEYS = {way: 'keys', caller: null};

let server: HttpTestingController;
/** The addresses the page asked the browser to load anew, in order. */
let loaded: string[];
/** What the server says of how to sign in and who is signed in; a test sets it before the page asks. Null leaves each such request for the test to answer. */
let session: object | null;
/** Whether the server fails, with status 500, every time it is asked who is signed in; it then answers no such asking with `session`. */
let sessionFails: boolean;

beforeEach(() => {
  // A test that failed with a request still open leaves its page set up; the next one starts without it.
  TestBed.resetTestingModule();
  systemPrefers('light');
  session = BY_KEYS;
  sessionFails = false;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * Answers the open address that says who is signed in, whenever the page asks it while `session` is set, or fails it
 * while `sessionFails` is set; every other request waits for the test.
 */
const sayingWhoIsSignedIn: HttpInterceptorFn = (request, next) => {
  const asksWhoIsSignedIn =
    request.method === 'GET' && request.url === '/api/session';
  if (asksWhoIsSignedIn && sessionFails) {
    return throwError(
      () =>
        new HttpErrorResponse({
          status: 500,
          statusText: 'Internal Server Error',
          url: request.url,
        })
    );
  }
  return session !== null && asksWhoIsSignedIn
    ? of(new HttpResponse({status: 200, body: session}))
    : next(request);
};

/** The whole page, with a server the test answers; the providers' own tests set up the app's providers instead. */
function setUpPage(): void {
  loaded = [];
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sayingWhoIsSignedIn])),
      provideHttpClientTesting(),
      provideRouter(routes),
    ],
  });
  TestBed.overrideComponent(App, {
    add: {providers: [{provide: DOCUMENT, useValue: recordingLoads()}]},
  });
  server = TestBed.inject(HttpTestingController);
}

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

const checkouts = {
  role: 'administrator',
  repositories: [
    {
      name: 'shop',
      checkouts: [
        {id: 'c1', level: 'results', lastRecordAt: RECEIVED, revoked: false},
      ],
    },
  ],
  projects: null,
  next: null,
};

const project = {
  id: 'p_1',
  name: 'Shop',
  repositories: ['shop'],
  people: ['ada@example.com'],
  latestRuns: [],
  attention: [],
};

const projects = {projects: [project]};

/** What the server answers `GET /api/tickets` with where it has no ticket to list. */
const NO_TICKETS = {tickets: [], next: null};

/** The runs of every checkout, as `GET /api/runs` gives them. */
const runsEverywhere = {
  role: 'administrator',
  runs: [
    {
      id: 'r_1',
      checkout: 'c1',
      repository: 'shop',
      loop: 'ship',
      state: 'completed',
      mark: 'signed',
      receivedAt: RECEIVED,
      checkedAt: RECEIVED,
    },
  ],
  next: null,
};

/** The accounts, as `GET /api/accounts` gives them. */
const accounts = {
  accounts: [
    {
      id: 'a_1',
      name: 'Ada Example',
      email: 'ada@example.com',
      on: true,
      passwordSet: true,
      lastSignedInAt: RECEIVED,
      own: false,
    },
  ],
};

const runs = {
  role: 'administrator',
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
  refusals: [],
  next: null,
};

const run = {
  id: 'r_1',
  loop: 'ship',
  level: 'results',
  state: 'completed',
  mark: 'verified',
  receivedAt: RECEIVED,
  checkedAt: RECEIVED,
  phases: [{name: 'build', checks: [{name: 'command:test', passed: true}]}],
};

const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const NOT_ALLOWED = {status: 403, statusText: 'Forbidden'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const TOO_MANY_REQUESTS = {status: 429, statusText: 'Too Many Requests'};

/** What the server answers `GET /api/session` with once an administrator signed in with a company account. */
const ADMINISTRATOR = {
  way: 'company',
  caller: {role: 'administrator', name: 'Grace Hopper', account: false},
};

/** What the server answers `GET /api/session` with once a member signed in with a company account. */
const MEMBER = {
  way: 'company',
  caller: {role: 'member', name: 'Ada Lovelace', account: false},
};

/** What a server that takes keys answers `GET /api/session` with once the reader's key signed in: a role and no name. */
const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

/** What a server that takes keys answers `GET /api/session` with once a member signed in with an account of the server's own. */
const WITH_AN_ACCOUNT = {
  way: 'keys',
  caller: {role: 'member', name: 'Ada Example', account: true},
};

/** What a server that takes keys answers `GET /api/session` with once an administrator signed in with an account of the server's own. */
const ADMINISTRATOR_WITH_AN_ACCOUNT = {
  way: 'keys',
  caller: {role: 'administrator', name: 'Grace Example', account: true},
};

/** What a server that takes keys answers `GET /api/session` with once the administrator's key signed in. */
const ADMINISTRATOR_BY_KEY = {
  way: 'keys',
  caller: {role: 'administrator', name: null, account: false},
};

/** The six links of the navigation bar, as an administrator or a member with a company account is offered them. */
const EVERY_AREA: Array<[string, string]> = [
  ['Needs you', '/needs-you'],
  ['Board', '/board'],
  ['Projects', '/projects'],
  ['Tickets', '/tickets'],
  ['Repositories', '/repositories'],
  ['Runs', '/runs'],
];

/** Asking who is signed in, as the testing server matches it. */
const WHO_IS_SIGNED_IN = {method: 'GET', url: '/api/session'};

function shown(fixture: ComponentFixture<App>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

async function settled(fixture: ComponentFixture<App>): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
}

/** Shows the whole page at an address, and answers the one request it makes. */
async function opened(
  path: string,
  request: string,
  answer: object | null,
  status?: {status: number; statusText: string}
): Promise<ComponentFixture<App>> {
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  await TestBed.inject(Router).navigateByUrl(path);
  const asked = await vi.waitFor(() => server.expectOne(request));
  asked.flush(answer, status);
  await settled(fixture);
  return fixture;
}

/** Lets what the page does by itself after an answer happen, while a request of its own may still wait. */
async function turned(fixture: ComponentFixture<App>): Promise<void> {
  for (let turn = 0; turn < 3; turn++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
  }
}

/**
 * Shows the start page with its own request answered and each asking of who is signed in left for the test.
 * Where the time is held, it is held from before the page is made, and passes only as the test moves it.
 */
async function openedWithEachAskingLeft(
  time: 'held' | 'passing'
): Promise<ComponentFixture<App>> {
  session = null;
  if (time === 'held') vi.useFakeTimers();
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  await TestBed.inject(Router).navigateByUrl('/repositories');
  const own = await vi.waitFor(() => server.expectOne('/api/checkouts'));
  own.flush(checkouts);
  if (time === 'held') {
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  } else {
    await turned(fixture);
  }
  return fixture;
}

/** Answers each asking of who is signed in that waits, and says how many did. */
function answerEachAsking(
  answer: object | null,
  status?: {status: number; statusText: string}
): number {
  const waiting = server.match(WHO_IS_SIGNED_IN);
  for (const asked of waiting) {
    asked.flush(answer, status);
  }
  return waiting.length;
}

/** Answers the page's first asking of who is signed in, however often it has asked by then. */
function answerTheFirstAsking(
  answer: object | null,
  status?: {status: number; statusText: string}
): void {
  if (answerEachAsking(answer, status) === 0) {
    throw new Error('The page did not ask who is signed in.');
  }
}

/** What each button of the page itself says, in order, without those of its header. */
const buttons = (fixture: ComponentFixture<App>): string[] =>
  [...shown(fixture).querySelectorAll('main button')].map(found =>
    found.textContent.trim()
  );

/** What the header says, with one space wherever it breaks. */
const headerSays = (fixture: ComponentFixture<App>): string | undefined =>
  shown(fixture)
    .querySelector('header')
    ?.textContent.replace(/\s+/g, ' ')
    .trim();

/** Each link in the header: what it says and where it leads, in order. */
const headerLinks = (
  fixture: ComponentFixture<App>
): Array<[string, string | null]> =>
  [...shown(fixture).querySelectorAll('header a')].map(link => [
    link.textContent.trim(),
    link.getAttribute('href'),
  ]);

/** Each link of the navigation bar: what it says and where it leads, in order. */
const navigationLinks = (
  fixture: ComponentFixture<App>
): Array<[string, string | null]> =>
  [...shown(fixture).querySelectorAll('header nav a')].map(link => [
    link.textContent.trim(),
    link.getAttribute('href'),
  ]);

/** What each link of the navigation bar marked as the current page says, to assistive technology as well. */
const currentAreas = (fixture: ComponentFixture<App>): string[] =>
  [...shown(fixture).querySelectorAll('header nav a[aria-current="page"]')].map(
    link => link.textContent.trim()
  );

/** What each button in the header says, in order. */
const headerButtons = (fixture: ComponentFixture<App>): string[] =>
  [...shown(fixture).querySelectorAll('header button')].map(found =>
    found.textContent.trim()
  );

/** The button in the header that opens the account menu. */
function accountButton(fixture: ComponentFixture<App>): HTMLButtonElement {
  const found = [
    ...shown(fixture).querySelectorAll<HTMLButtonElement>('header button'),
  ].find(candidate => candidate.textContent.trim() === 'Account');
  if (found === undefined) throw new Error('No button says "Account".');
  return found;
}

/** Opens the account menu, which is shown over the page, outside it. */
async function accountMenuOpened(
  fixture: ComponentFixture<App>
): Promise<void> {
  accountButton(fixture).click();
  await settled(fixture);
}

/** What the open menu says, its items among it, with one space wherever it breaks. */
const menuSays = (): string | undefined =>
  document
    .querySelector('[role=menu]')
    ?.textContent.replace(/\s+/g, ' ')
    .trim();

/** The item of the open menu that says `name`. */
function menuItem(name: string): HTMLElement {
  const found = [
    ...document.querySelectorAll<HTMLElement>('[role=menuitem]'),
  ].find(candidate => candidate.textContent.trim() === name);
  if (found === undefined) throw new Error(`No menu item says "${name}".`);
  return found;
}

/** The navigation bar in the header. */
function navigation(fixture: ComponentFixture<App>): HTMLElement {
  const found = shown(fixture).querySelector<HTMLElement>('header nav');
  if (found === null) throw new Error('The header has no navigation.');
  return found;
}

/** The button that folds the navigation bar away at narrow widths: it names the navigation as what it opens. */
function foldingButton(fixture: ComponentFixture<App>): HTMLButtonElement {
  const navigation = shown(fixture).querySelector('header nav');
  if (navigation === null) throw new Error('The header has no navigation.');
  const found = shown(fixture).querySelector<HTMLButtonElement>(
    `header button[aria-controls="${navigation.id}"]`
  );
  if (navigation.id === '' || found === null) {
    throw new Error('No button in the header opens the navigation.');
  }
  return found;
}

describe('App', () => {
  beforeEach(setUpPage);

  afterEach(() => {
    server.verify();
  });

  it('names the product', () => {
    // Arrange
    const fixture = TestBed.createComponent(App);

    // Act
    fixture.detectChanges();

    // Assert
    expect(shown(fixture).querySelector('header')?.textContent.trim()).toBe(
      'Clubhouse'
    );
  });

  it('shows the product’s name as no heading', () => {
    // Arrange
    const fixture = TestBed.createComponent(App);

    // Act
    fixture.detectChanges();

    // Assert
    const headings = [
      ...shown(fixture).querySelectorAll(
        'h1, h2, h3, h4, h5, h6, [role=heading]'
      ),
    ].map(heading => heading.textContent.trim());
    expect(headings).not.toContain('Clubhouse');
  });

  it.each([
    ['/repositories', '/api/checkouts', checkouts, 'Repositories'],
    ['/checkouts/c1', '/api/checkouts/c1/runs', runs, 'Checkout c1'],
    ['/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run, 'Run r_1'],
    ['/projects', '/api/projects', projects, 'Projects'],
    ['/projects/p_1', '/api/projects/p_1', project, 'Project Shop'],
    ['/runs', '/api/runs', runsEverywhere, 'Runs'],
    ['/people', '/api/accounts', accounts, 'People'],
    [
      '/set-password#a-made-up-link',
      '/api/setup-links/opening',
      {name: 'Ada Example', email: 'ada@example.com'},
      'Set your password',
    ],
  ])(
    'has exactly one main heading, the page’s own: %s',
    async (path, request, answer, title) => {
      // Arrange
      const address = path;

      // Act
      const fixture = await opened(address, request, answer);

      // Assert
      const headings = [...shown(fixture).querySelectorAll('h1')].map(heading =>
        heading.textContent.trim()
      );
      expect(headings).toEqual([title]);
    }
  );

  it('has exactly one main heading on the sign-in page', async () => {
    // Arrange
    const address = '/';

    // Act
    const fixture = await opened(
      address,
      '/api/checkouts',
      null,
      NOT_SIGNED_IN
    );

    // Assert
    const headings = [...shown(fixture).querySelectorAll('h1')].map(heading =>
      heading.textContent.trim()
    );
    expect(headings).toEqual(['Sign in']);
  });

  it('moves the focus to the heading of the page it shows next', async () => {
    // Arrange
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);

    // Act
    await TestBed.inject(Router).navigateByUrl('/checkouts/c1');

    // Assert
    const asked = await vi.waitFor(() =>
      server.expectOne('/api/checkouts/c1/runs')
    );
    asked.flush(runs);
    await settled(fixture);
    const focused = document.activeElement;
    expect(focused?.tagName).toBe('H1');
    expect(focused?.textContent.trim()).toBe('Checkout c1');
  });
});

describe('the sign-in page after the identity provider refused', () => {
  beforeEach(setUpPage);

  afterEach(() => {
    server.verify();
  });

  it.each([
    [
      'the sign-in could not be completed',
      'refused',
      'The sign-in could not be completed. Try again, or ask whoever runs this server.',
    ],
    [
      'the account has no verified email address',
      'no-verified-email',
      'Your company account has no verified email address, so Clubhouse cannot tell who you are.',
    ],
  ])(
    'signs nobody in, showing the sign-in page with a line saying %s',
    async (_kind, mark, line) => {
      // Arrange
      session = {way: 'company', caller: null};

      // Act
      const fixture = await opened(
        `/?sign-in=${mark}`,
        '/api/checkouts',
        null,
        NOT_SIGNED_IN
      );

      // Assert
      const alerts = [...shown(fixture).querySelectorAll('[role=alert]')].map(
        alert => alert.textContent.replace(/\s+/g, ' ').trim()
      );
      expect(alerts).toEqual([line]);
      expect(shown(fixture).querySelector('h1')?.textContent.trim()).toBe(
        'Sign in'
      );
      expect(buttons(fixture)).toEqual(['Sign in with your company account']);
    }
  );

  it('takes the mark of the refused sign-in out of the address once it is read, the line still shown', async () => {
    // Arrange
    session = {way: 'company', caller: null};

    // Act
    const fixture = await opened(
      '/?sign-in=refused',
      '/api/checkouts',
      null,
      NOT_SIGNED_IN
    );

    // Assert
    const alerts = [...shown(fixture).querySelectorAll('[role=alert]')].map(
      alert => alert.textContent.replace(/\s+/g, ' ').trim()
    );
    expect(alerts).toEqual([
      'The sign-in could not be completed. Try again, or ask whoever runs this server.',
    ]);
    expect(TestBed.inject(Location).path()).not.toContain('sign-in');
  });

  it('takes only the mark of the refused sign-in out of the address, keeping the path and what else it asks, the line still shown', async () => {
    // Arrange
    session = {way: 'company', caller: null};

    // Act
    const fixture = await opened(
      '/checkouts/c1?x=1&sign-in=refused',
      '/api/checkouts/c1/runs',
      null,
      NOT_SIGNED_IN
    );

    // Assert
    const alerts = [...shown(fixture).querySelectorAll('[role=alert]')].map(
      alert => alert.textContent.replace(/\s+/g, ' ').trim()
    );
    expect(alerts).toEqual([
      'The sign-in could not be completed. Try again, or ask whoever runs this server.',
    ]);
    expect(TestBed.inject(Location).path()).toBe('/checkouts/c1?x=1');
  });
});

describe('the navigation bar and the account menu', () => {
  beforeEach(setUpPage);

  afterEach(() => {
    // A test that moved the time by itself leaves the next one the time as it passes.
    vi.useRealTimers();
    server.verify();
  });

  it('shows a member a navigation bar with the links Needs you, Board, Projects, Tickets, Repositories and Runs, and no "Sign out" in the header', async () => {
    // Arrange
    session = MEMBER;

    // Act
    const fixture = await opened('/repositories', '/api/checkouts', {
      ...checkouts,
      role: 'member',
      projects: 1,
    });

    // Assert
    expect(navigationLinks(fixture)).toEqual(EVERY_AREA);
    expect(headerButtons(fixture)).toContain('Account');
    expect(headerButtons(fixture)).not.toContain('Sign out');
    expect(headerSays(fixture)).not.toContain('Sign out');
  });

  it('offers an administrator a navigation bar with the links Needs you, Board, Projects, Tickets, Repositories and Runs', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);

    // Assert
    expect(navigationLinks(fixture)).toEqual(EVERY_AREA);
    expect(headerLinks(fixture)).toEqual(EVERY_AREA);
  });

  it.each([
    ['an account of the server’s own', ADMINISTRATOR_WITH_AN_ACCOUNT],
    ['the administrator’s key', ADMINISTRATOR_BY_KEY],
  ])(
    'offers an administrator who signed in with %s the link People after Runs',
    async (_way, signedIn) => {
      // Arrange
      session = signedIn;

      // Act
      const fixture = await opened(
        '/repositories',
        '/api/checkouts',
        checkouts
      );

      // Assert
      expect(navigationLinks(fixture)).toEqual([
        ['Needs you', '/needs-you'],
        ['Board', '/board'],
        ['Projects', '/projects'],
        ['Tickets', '/tickets'],
        ['Repositories', '/repositories'],
        ['Runs', '/runs'],
        ['People', '/people'],
      ]);
    }
  );

  it('offers an administrator no link People where people sign in with their company account', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);

    // Assert
    const names = navigationLinks(fixture).map(([name]) => name);
    expect(names).toContain('Runs');
    expect(names).not.toContain('People');
  });

  it('offers a member who signed in with an account of the server’s own the links Needs you, Board, Projects, Tickets, Repositories and Runs, and no link People', async () => {
    // Arrange
    session = WITH_AN_ACCOUNT;

    // Act
    const fixture = await opened('/projects', '/api/projects', projects);

    // Assert
    expect(navigationLinks(fixture)).toEqual(EVERY_AREA);
  });

  it('leaves the Projects link out of the navigation bar for the reader key', async () => {
    // Arrange
    session = READER;

    // Act
    const fixture = await opened('/repositories', '/api/checkouts', {
      ...checkouts,
      role: 'reader',
    });

    // Assert
    expect(navigationLinks(fixture)).toEqual([
      ['Needs you', '/needs-you'],
      ['Board', '/board'],
      ['Tickets', '/tickets'],
      ['Repositories', '/repositories'],
      ['Runs', '/runs'],
    ]);
  });

  it.each([
    [
      'an administrator, after Projects',
      ADMINISTRATOR,
      'administrator',
      ['Needs you', 'Board', 'Projects', 'Tickets', 'Repositories', 'Runs'],
    ],
    [
      'a member, after Projects',
      MEMBER,
      'member',
      ['Needs you', 'Board', 'Projects', 'Tickets', 'Repositories', 'Runs'],
    ],
    [
      'the reader key, after Board, since the reader key is shown no Projects',
      READER,
      'reader',
      ['Needs you', 'Board', 'Tickets', 'Repositories', 'Runs'],
    ],
  ])(
    'shows "Tickets" in the navigation bar, leading to the Tickets page, to %s',
    async (_who, signedIn, role, names) => {
      // Arrange
      session = signedIn;

      // Act
      const fixture = await opened('/repositories', '/api/checkouts', {
        ...checkouts,
        role,
      });

      // Assert
      const links = navigationLinks(fixture);
      expect(links.map(([name]) => name)).toEqual(names);
      expect(links.filter(([name]) => name === 'Tickets')).toEqual([
        ['Tickets', '/tickets'],
      ]);
    }
  );

  it.each([
    ['/tickets', '/api/tickets', {tickets: [], next: null}],
    [
      '/tickets/T-12',
      '/api/tickets/T-12',
      {
        key: 'T-12',
        title: 'Fix the till',
        description: '',
        state: 'open',
        assignee: null,
        assigneeInProject: false,
        project: {id: 'p_1', name: 'Shop'},
        madeBy: 'grace@example.com',
        madeAt: RECEIVED,
        changedAt: RECEIVED,
        version: 1,
        runs: [],
      },
    ],
  ])(
    'marks the link Tickets as the current page, and no other, where the reader key opens %s',
    async (path, request, answer) => {
      // Arrange
      session = READER;

      // Act
      const fixture = await opened(path, request, answer);

      // Assert
      expect(currentAreas(fixture)).toEqual(['Tickets']);
    }
  );

  it('shows the Tickets page when the reader key uses the link Tickets', async () => {
    // Arrange
    session = READER;
    const fixture = await opened('/repositories', '/api/checkouts', {
      ...checkouts,
      role: 'reader',
    });
    const link = [
      ...shown(fixture).querySelectorAll<HTMLElement>('header nav a'),
    ].find(candidate => candidate.textContent.trim() === 'Tickets');
    if (link === undefined) throw new Error('No link says "Tickets".');

    // Act
    link.click();

    // Assert
    const asked = await vi.waitFor(() => server.expectOne('/api/tickets'));
    asked.flush({tickets: [], next: null});
    await settled(fixture);
    expect(shown(fixture).querySelector('h1')?.textContent.trim()).toBe(
      'Tickets'
    );
    expect(TestBed.inject(Location).path()).toBe('/tickets');
  });

  it.each([
    ['/projects', '/api/projects', projects, 'Projects'],
    ['/projects/p_1', '/api/projects/p_1', project, 'Projects'],
    ['/repositories', '/api/checkouts', checkouts, 'Repositories'],
    ['/checkouts/c1', '/api/checkouts/c1/runs', runs, 'Repositories'],
    ['/runs', '/api/runs', runsEverywhere, 'Runs'],
    ['/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', run, 'Runs'],
  ])(
    'marks the link of the area the page belongs to as the current page, and no other: %s',
    async (path, request, answer, area) => {
      // Arrange
      session = ADMINISTRATOR;

      // Act
      const fixture = await opened(path, request, answer);

      // Assert
      expect(currentAreas(fixture)).toEqual([area]);
    }
  );

  it('marks the link People as the current page, and no other, on the page of accounts', async () => {
    // Arrange
    session = ADMINISTRATOR_WITH_AN_ACCOUNT;

    // Act
    const fixture = await opened('/people', '/api/accounts', accounts);

    // Assert
    expect(currentAreas(fixture)).toEqual(['People']);
  });

  it('shows the projects page when an administrator uses the link', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);
    const link = [
      ...shown(fixture).querySelectorAll<HTMLElement>('header a'),
    ].find(candidate => candidate.textContent.trim() === 'Projects');
    if (link === undefined) throw new Error('No link says "Projects".');

    // Act
    link.click();

    // Assert
    const asked = await vi.waitFor(() => server.expectOne('/api/projects'));
    asked.flush(projects);
    await settled(fixture);
    expect(shown(fixture).querySelector('h1')?.textContent.trim()).toBe(
      'Projects'
    );
    expect(TestBed.inject(Location).path()).toBe('/projects');
  });

  it('shows in the account menu the name the server gives for who is signed in, and Sign out', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);

    // Act
    await accountMenuOpened(fixture);

    // Assert
    expect(menuSays()).toBe('Signed in as Grace Hopper Sign out');
    expect(menuItem('Sign out').tagName).toBe('BUTTON');
  });

  it('shows in the account menu the role where the server gives no name', async () => {
    // Arrange
    session = READER;
    const fixture = await opened('/repositories', '/api/checkouts', {
      ...checkouts,
      role: 'reader',
    });

    // Act
    await accountMenuOpened(fixture);

    // Assert
    expect(menuSays()).toBe('Signed in as reader Sign out');
  });

  it('offers a person signed in with an account Change password in the account menu, beside their name and Sign out', async () => {
    // Arrange
    session = WITH_AN_ACCOUNT;
    const fixture = await opened('/projects', '/api/projects', projects);

    // Act
    await accountMenuOpened(fixture);

    // Assert
    const items = textsOf(document, '[role=menuitem]');
    expect(menuSays()).toContain('Signed in as Ada Example');
    expect(items).toHaveLength(2);
    expect(items).toContain('Change password');
    expect(items).toContain('Sign out');
  });

  it.each([
    ['a member', MEMBER],
    ['an administrator', ADMINISTRATOR],
  ])(
    'offers %s no Change password in the account menu where people sign in with their company account',
    async (_who, signedIn) => {
      // Arrange
      session = signedIn;
      const fixture = await opened('/projects', '/api/projects', projects);

      // Act
      await accountMenuOpened(fixture);

      // Assert
      expect(textsOf(document, '[role=menuitem]')).toEqual(['Sign out']);
    }
  );

  it('shows the page that changes a password where Change password is chosen in the account menu', async () => {
    // Arrange
    session = WITH_AN_ACCOUNT;
    const fixture = await opened('/projects', '/api/projects', projects);
    await accountMenuOpened(fixture);

    // Act
    menuItem('Change password').click();

    // Assert
    await turned(fixture);
    await settled(fixture);
    expect(textsOf(shown(fixture), 'h1')).toEqual(['Change your password']);
    expect(TestBed.inject(Location).path()).toBe('/change-password');
    expect(currentAreas(fixture)).toEqual([]);
  });

  it('shows the name of who signed in with an email address and a password in the account menu, on the page that was asked for', async () => {
    // Arrange
    const fixture = await opened(
      '/projects',
      '/api/projects',
      null,
      NOT_SIGNED_IN
    );
    typeInto(shown(fixture), 'Email address', 'ada@example.com');
    typeInto(shown(fixture), 'Password', 'some made up words');
    fixture.detectChanges();
    session = WITH_AN_ACCOUNT;

    // Act
    buttonSaying(shown(fixture), 'Sign in').click();

    // Assert
    server.expectOne('/api/session').flush({role: 'member'});
    const asked = await vi.waitFor(() => server.expectOne('/api/projects'));
    asked.flush(projects);
    await settled(fixture);
    await accountMenuOpened(fixture);
    expect(textsOf(shown(fixture), 'h1')).toEqual(['Projects']);
    expect(menuSays()).toContain('Signed in as Ada Example');
  });

  it('says of the account button that it opens a menu, and whether the menu is open', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);
    const closed = accountButton(fixture).getAttribute('aria-expanded');

    // Act
    await accountMenuOpened(fixture);

    // Assert
    expect(accountButton(fixture).getAttribute('aria-haspopup')).toBe('menu');
    expect(closed).toBe('false');
    expect(accountButton(fixture).getAttribute('aria-expanded')).toBe('true');
  });

  it('folds the navigation behind one button that says whether it is open, and opens it when pressed', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);
    const folded = foldingButton(fixture).getAttribute('aria-expanded');

    // Act
    foldingButton(fixture).click();

    // Assert
    await settled(fixture);
    expect(folded).toBe('false');
    expect(foldingButton(fixture).getAttribute('aria-expanded')).toBe('true');
    expect(navigationLinks(fixture)).toEqual(EVERY_AREA);
  });

  it('marks the navigation as unfolded when the button that folds it is pressed', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);

    // Act
    foldingButton(fixture).click();

    // Assert
    await settled(fixture);
    expect(navigation(fixture).classList.contains('unfolded')).toBe(true);
  });

  it('folds the navigation again when the button that folds it is pressed a second time', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);
    foldingButton(fixture).click();
    await settled(fixture);

    // Act
    foldingButton(fixture).click();

    // Assert
    await settled(fixture);
    expect(navigation(fixture).classList.contains('unfolded')).toBe(false);
    expect(foldingButton(fixture).getAttribute('aria-expanded')).toBe('false');
  });

  it('folds the unfolded navigation when another page is shown by a means other than its links', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);
    foldingButton(fixture).click();
    await settled(fixture);

    // Act
    await TestBed.inject(Router).navigateByUrl('/runs');

    // Assert
    const asked = await vi.waitFor(() => server.expectOne('/api/runs'));
    asked.flush(runsEverywhere);
    await settled(fixture);
    expect(shown(fixture).querySelector('h1')?.textContent.trim()).toBe('Runs');
    expect(navigation(fixture).classList.contains('unfolded')).toBe(false);
    expect(foldingButton(fixture).getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the account menu inside the page’s main landmark', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);

    // Act
    await accountMenuOpened(fixture);

    // Assert
    const panel = document.querySelector('[role=menu]');
    const main = shown(fixture).querySelector('main');
    expect(menuSays()).toBe('Signed in as Grace Hopper Sign out');
    expect(panel === null || main === null ? false : main.contains(panel)).toBe(
      true
    );
  });

  it('shows the menu on a row of a project’s page inside the page’s main landmark', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/projects/p_1', '/api/projects/p_1', project);
    const rowMenu = shown(fixture).querySelector<HTMLButtonElement>(
      'button[aria-label="Actions for shop"]'
    );
    if (rowMenu === null) throw new Error('No row menu is offered for "shop".');

    // Act
    rowMenu.click();

    // Assert
    await settled(fixture);
    const panel = document.querySelector('[role=menu]');
    const main = shown(fixture).querySelector('main');
    expect(menuSays()).toBe('Remove');
    expect(panel === null || main === null ? false : main.contains(panel)).toBe(
      true
    );
  });

  it('shows only the links Needs you, Board, Tickets, Repositories and Runs where the server fails every time to say who is signed in and the page’s own request succeeds', async () => {
    // Arrange
    sessionFails = true;

    // Act
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);

    // Assert
    expect(headerButtons(fixture)).toContain('Account');
    expect(navigationLinks(fixture)).toEqual([
      ['Needs you', '/needs-you'],
      ['Board', '/board'],
      ['Tickets', '/tickets'],
      ['Repositories', '/repositories'],
      ['Runs', '/runs'],
    ]);
  });

  it('asks who is signed in again where the server failed to say, then shows the navigation bar and the account menu with the administrator’s name', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('passing');

    // Act
    answerTheFirstAsking(null, SERVER_FAILED);

    // Assert
    const again = await vi.waitFor(() => server.expectOne(WHO_IS_SIGNED_IN));
    session = ADMINISTRATOR;
    again.flush(ADMINISTRATOR);
    await settled(fixture);
    expect(navigationLinks(fixture)).toEqual(EVERY_AREA);
    await accountMenuOpened(fixture);
    expect(menuSays()).toBe('Signed in as Grace Hopper Sign out');
  });

  it('asks who is signed in three more times where the server fails to say every time, after 250, 500 and 1000 ms, and then no more', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, SERVER_FAILED);
    const askedAgain: Array<[number, number]> = [];

    // Act
    for (const wait of [250, 500, 1000]) {
      await vi.advanceTimersByTimeAsync(wait - 1);
      fixture.detectChanges();
      const oneMillisecondShort = answerEachAsking(null, SERVER_FAILED);
      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      askedAgain.push([
        oneMillisecondShort,
        answerEachAsking(null, SERVER_FAILED),
      ]);
    }
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const askedAfterTheThird = answerEachAsking(null, SERVER_FAILED);

    // Assert
    expect(askedAgain).toEqual([
      [0, 1],
      [0, 1],
      [0, 1],
    ]);
    expect(askedAfterTheThird).toBe(0);
  });

  it('does not ask who is signed in again where the server says to wait, with status 429', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');

    // Act
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);

    // Assert
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(0);
  });

  it('does not ask who is signed in again where the server answers in another shape than agreed', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');

    // Act
    answerTheFirstAsking({way: 'other', caller: null});

    // Assert
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(0);
  });

  it('asks who is signed in again on the next page shown once the server failed to say four times in a row, and links Projects once it names an administrator', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, SERVER_FAILED);
    for (const wait of [250, 500, 1000]) {
      await vi.advanceTimersByTimeAsync(wait);
      fixture.detectChanges();
      answerEachAsking(null, SERVER_FAILED);
    }
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const askedAfterTheFourth = answerEachAsking(null, SERVER_FAILED);
    const linkedBefore = navigationLinks(fixture);

    // Act
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    // Assert
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    own.flush(runsEverywhere);
    const again = await vi.waitFor(() => server.expectOne(WHO_IS_SIGNED_IN));
    again.flush(ADMINISTRATOR);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(askedAfterTheFourth).toBe(0);
    expect(linkedBefore).toEqual([
      ['Needs you', '/needs-you'],
      ['Board', '/board'],
      ['Tickets', '/tickets'],
      ['Repositories', '/repositories'],
      ['Runs', '/runs'],
    ]);
    expect(navigationLinks(fixture)).toEqual(EVERY_AREA);
  });

  it('asks who is signed in three more times, after 250, 500 and 1000 ms, where the session is lost after an earlier round failed twice and then was answered', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, SERVER_FAILED);
    await vi.advanceTimersByTimeAsync(250);
    fixture.detectChanges();
    answerEachAsking(null, SERVER_FAILED);
    await vi.advanceTimersByTimeAsync(500);
    fixture.detectChanges();
    answerEachAsking(ADMINISTRATOR);
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    const askedAgain: Array<[number, number]> = [];

    // Act
    own.flush(null, NOT_SIGNED_IN);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const askedOnceLost = answerEachAsking(null, SERVER_FAILED);
    for (const wait of [250, 500, 1000]) {
      await vi.advanceTimersByTimeAsync(wait - 1);
      fixture.detectChanges();
      const oneMillisecondShort = answerEachAsking(null, SERVER_FAILED);
      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      askedAgain.push([
        oneMillisecondShort,
        answerEachAsking(null, SERVER_FAILED),
      ]);
    }
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const askedAfterTheThird = answerEachAsking(null, SERVER_FAILED);

    // Assert
    expect(askedOnceLost).toBe(1);
    expect(askedAgain).toEqual([
      [0, 1],
      [0, 1],
      [0, 1],
    ]);
    expect(askedAfterTheThird).toBe(0);
  });

  it('asks who is signed in three more times, after 250, 500 and 1000 ms, where the session is lost after an earlier round used up its own', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, SERVER_FAILED);
    for (const wait of [250, 500, 1000]) {
      await vi.advanceTimersByTimeAsync(wait);
      fixture.detectChanges();
      answerEachAsking(null, SERVER_FAILED);
    }
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    const askedAgain: Array<[number, number]> = [];

    // Act
    own.flush(null, NOT_SIGNED_IN);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const askedOnceLost = answerEachAsking(null, SERVER_FAILED);
    for (const wait of [250, 500, 1000]) {
      await vi.advanceTimersByTimeAsync(wait - 1);
      fixture.detectChanges();
      const oneMillisecondShort = answerEachAsking(null, SERVER_FAILED);
      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      askedAgain.push([
        oneMillisecondShort,
        answerEachAsking(null, SERVER_FAILED),
      ]);
    }
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const askedAfterTheThird = answerEachAsking(null, SERVER_FAILED);

    // Assert
    expect(askedOnceLost).toBe(1);
    expect(askedAgain).toEqual([
      [0, 1],
      [0, 1],
      [0, 1],
    ]);
    expect(askedAfterTheThird).toBe(0);
  });

  it('asks who is signed in three more times, after 250, 500 and 1000 ms, where the next page shown starts a new round after an earlier round used up its own, and the new round’s first asking fails', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, SERVER_FAILED);
    for (const wait of [250, 500, 1000]) {
      await vi.advanceTimersByTimeAsync(wait);
      fixture.detectChanges();
      answerEachAsking(null, SERVER_FAILED);
    }
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    own.flush(runsEverywhere);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const askedAgain: Array<[number, number]> = [];

    // Act
    const askedOnThePageShown = answerEachAsking(null, SERVER_FAILED);
    for (const wait of [250, 500, 1000]) {
      await vi.advanceTimersByTimeAsync(wait - 1);
      fixture.detectChanges();
      const oneMillisecondShort = answerEachAsking(null, SERVER_FAILED);
      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      askedAgain.push([
        oneMillisecondShort,
        answerEachAsking(null, SERVER_FAILED),
      ]);
    }
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const askedAfterTheThird = answerEachAsking(null, SERVER_FAILED);

    // Assert
    expect(askedOnThePageShown).toBe(1);
    expect(askedAgain).toEqual([
      [0, 1],
      [0, 1],
      [0, 1],
    ]);
    expect(askedAfterTheThird).toBe(0);
  });

  it('does not ask who is signed in on the next page shown where the server said to wait, with status 429', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();

    // Act
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    own.flush(runsEverywhere);
    await navigated;
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();

    // Assert
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(0);
  });

  it('does not ask who is signed in on a page shown 59,999 ms after the server said to wait, with status 429', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    await vi.advanceTimersByTimeAsync(59_999);
    fixture.detectChanges();

    // Act
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    own.flush(runsEverywhere);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    // Assert
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(0);
  });

  it('asks who is signed in once on a page shown a minute after the server said to wait, with status 429', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    await vi.advanceTimersByTimeAsync(60_000);
    fixture.detectChanges();

    // Act
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    own.flush(runsEverywhere);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    // Assert
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(1);
  });

  it('does not ask who is signed in on a page shown 31 s after the server said again to wait, with status 429, for a session lost and gained', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    await vi.advanceTimersByTimeAsync(29_000);
    fixture.detectChanges();
    const lost = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    (await vi.waitFor(() => server.expectOne('/api/runs'))).flush(
      null,
      NOT_SIGNED_IN
    );
    await lost;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    const gained = TestBed.inject(Router).navigateByUrl('/repositories');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    (await vi.waitFor(() => server.expectOne('/api/checkouts'))).flush(
      checkouts
    );
    await gained;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    await vi.advanceTimersByTimeAsync(31_000);
    fixture.detectChanges();

    // Act
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    own.flush(runsEverywhere);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    // Assert
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(0);
  });

  it('asks who is signed in once on a page shown a minute after the server said again to wait, with status 429, for a session lost and gained', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    await vi.advanceTimersByTimeAsync(29_000);
    fixture.detectChanges();
    const lost = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    (await vi.waitFor(() => server.expectOne('/api/runs'))).flush(
      null,
      NOT_SIGNED_IN
    );
    await lost;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    const gained = TestBed.inject(Router).navigateByUrl('/repositories');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    (await vi.waitFor(() => server.expectOne('/api/checkouts'))).flush(
      checkouts
    );
    await gained;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    await vi.advanceTimersByTimeAsync(60_000);
    fixture.detectChanges();

    // Act
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    own.flush(runsEverywhere);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    // Assert
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(1);
  });

  it('asks who is signed in once where the session is lost after the server said to wait, with status 429', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, TOO_MANY_REQUESTS);
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));

    // Act
    own.flush(null, NOT_SIGNED_IN);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    // Assert
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(1);
  });

  it('asks who is signed in once where the session is lost after the server answered in another shape than agreed', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking({way: 'other', caller: null});
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));

    // Act
    own.flush(null, NOT_SIGNED_IN);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    // Assert
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(1);
  });

  it('does not ask who is signed in on the next page shown where the server answered in another shape than agreed', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking({way: 'other', caller: null});
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();

    // Act
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    own.flush(runsEverywhere);
    await navigated;
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();

    // Assert
    expect(server.match(WHO_IS_SIGNED_IN)).toHaveLength(0);
  });

  it('starts no new round of asking who is signed in on a page shown while the server is still being asked, so the round asks no more once its third asking again fails', async () => {
    // Arrange
    const fixture = await openedWithEachAskingLeft('held');
    answerTheFirstAsking(null, SERVER_FAILED);
    for (const wait of [250, 500]) {
      await vi.advanceTimersByTimeAsync(wait);
      fixture.detectChanges();
      answerEachAsking(null, SERVER_FAILED);
    }
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    const navigated = TestBed.inject(Router).navigateByUrl('/runs');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const own = await vi.waitFor(() => server.expectOne('/api/runs'));
    own.flush(runsEverywhere);
    await navigated;
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    // Act
    const askedThirdTime = answerEachAsking(null, SERVER_FAILED);
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    const askedAfterTheThird = answerEachAsking(null, SERVER_FAILED);

    // Assert
    expect(askedThirdTime).toBe(1);
    expect(askedAfterTheThird).toBe(0);
  });

  it('does not ask who is signed in on the way to another page while the sign-in page is shown and the server names nobody, and asks once for the sign-in page shown in its place', async () => {
    // Arrange
    const fixture = await opened('/runs', '/api/runs', null, NOT_SIGNED_IN);
    await turned(fixture);
    const headingsBefore = [...shown(fixture).querySelectorAll('h1')].map(
      heading => heading.textContent.trim()
    );
    session = null;

    // Act
    const navigated = TestBed.inject(Router).navigateByUrl('/repositories');
    const own = await vi.waitFor(() => server.expectOne('/api/checkouts'));
    await turned(fixture);
    const askedOnTheWay = answerEachAsking(BY_KEYS);
    own.flush(null, NOT_SIGNED_IN);
    await navigated;
    await turned(fixture);
    const askedForTheSignInPage = answerEachAsking(BY_KEYS);
    await settled(fixture);

    // Assert
    expect(headingsBefore).toEqual(['Sign in']);
    expect([askedOnTheWay, askedForTheSignInPage]).toEqual([0, 1]);
  });

  it('shows the navigation bar and the account menu, and no "Sign out" in the header, where the session names them and the page’s own first request fails', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    const fixture = await opened(
      '/repositories',
      '/api/checkouts',
      null,
      SERVER_FAILED
    );

    // Assert
    expect(navigationLinks(fixture)).toEqual(EVERY_AREA);
    expect(headerButtons(fixture)).toContain('Account');
    expect(headerButtons(fixture)).not.toContain('Sign out');
  });

  it('shows the reader key, who opens the projects page, the server’s reason and the navigation bar without Projects, and no sign-in page', async () => {
    // Arrange
    const reason = 'The reader’s key may not see the projects.';
    session = READER;

    // Act
    const fixture = await opened(
      '/projects',
      '/api/projects',
      {reason},
      NOT_ALLOWED
    );

    // Assert
    const alerts = [...shown(fixture).querySelectorAll('[role=alert]')].map(
      alert => alert.textContent.replace(/\s+/g, ' ').trim()
    );
    const headings = [...shown(fixture).querySelectorAll('h1')].map(heading =>
      heading.textContent.trim()
    );
    expect(navigationLinks(fixture)).toEqual([
      ['Needs you', '/needs-you'],
      ['Board', '/board'],
      ['Tickets', '/tickets'],
      ['Repositories', '/repositories'],
      ['Runs', '/runs'],
    ]);
    expect(headerButtons(fixture)).toContain('Account');
    expect(alerts).toEqual([reason]);
    expect(headings).toEqual(['Projects']);
  });

  it('can be used by keyboard, the links of the navigation bar and the account menu with the page', async () => {
    // Arrange
    session = ADMINISTRATOR;
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);

    // Act
    const report = await axe.run(shown(fixture), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = [
      ...shown(fixture).querySelectorAll<HTMLElement>(
        'header a, header button, header [role=button], header [tabindex]'
      ),
    ];
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(
      controls
        .filter(control => control.tagName === 'A')
        .map(control => control.textContent.trim())
    ).toEqual([
      'Needs you',
      'Board',
      'Projects',
      'Tickets',
      'Repositories',
      'Runs',
    ]);
    expect(controls).toContain(accountButton(fixture));
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});

describe('the home address', () => {
  beforeEach(setUpPage);

  afterEach(() => {
    server.verify();
  });

  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a member', MEMBER],
  ])('shows %s the Board at the home address', async (_who, signedIn) => {
    // Arrange
    session = signedIn;
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    // Act
    await TestBed.inject(Router).navigateByUrl('/');

    // Assert
    const listed = await vi.waitFor(() => server.expectOne('/api/tickets'));
    listed.flush(NO_TICKETS);
    const chosenFrom = await vi.waitFor(() =>
      server.expectOne('/api/projects')
    );
    chosenFrom.flush(projects);
    await settled(fixture);
    expect(shown(fixture).querySelector('h1')?.textContent.trim()).toBe(
      'Board'
    );
    expect(TestBed.inject(Location).path()).toBe('/board');
    expect(currentAreas(fixture)).toEqual(['Board']);
  });

  it('shows the reader key the Repositories page at the home address', async () => {
    // Arrange
    session = READER;

    // Act
    const fixture = await opened('/', '/api/checkouts', {
      ...checkouts,
      role: 'reader',
    });

    // Assert
    expect(shown(fixture).querySelector('h1')?.textContent.trim()).toBe(
      'Repositories'
    );
    expect(TestBed.inject(Location).path()).toBe('/repositories');
    expect(currentAreas(fixture)).toEqual(['Repositories']);
  });

  it('shows the Repositories page at the home address where the server fails every time to say who is signed in', async () => {
    // Arrange
    sessionFails = true;

    // Act
    const fixture = await opened('/', '/api/checkouts', checkouts);

    // Assert
    expect(shown(fixture).querySelector('h1')?.textContent.trim()).toBe(
      'Repositories'
    );
  });

  it('asks who is signed in exactly once on the first load of the home address by an administrator', async () => {
    // Arrange
    session = null;
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    // Act
    const navigated = TestBed.inject(Router).navigateByUrl('/');

    // Assert
    let askedBeforeThePage = 0;
    const own = await vi.waitFor(() => {
      askedBeforeThePage += answerEachAsking(ADMINISTRATOR);
      return server.expectOne('/api/tickets');
    });
    own.flush(NO_TICKETS);
    const chosenFrom = await vi.waitFor(() => {
      askedBeforeThePage += answerEachAsking(ADMINISTRATOR);
      return server.expectOne('/api/projects');
    });
    chosenFrom.flush(projects);
    await navigated;
    // A page that asks again is not stable until it is answered, so only turns are waited for here.
    await turned(fixture);
    const askedOnceThePageLoaded = answerEachAsking(ADMINISTRATOR);
    await settled(fixture);
    expect(shown(fixture).querySelector('h1')?.textContent.trim()).toBe(
      'Board'
    );
    expect([askedBeforeThePage, askedOnceThePageLoaded]).toEqual([1, 0]);
  });
});

describe('a session lost while the page is open', () => {
  beforeEach(setUpPage);

  afterEach(() => {
    server.verify();
  });

  it('shows the sign-in page at the next request, the list of runs', async () => {
    // Arrange
    session = {way: 'keys', caller: null};

    // Act
    const fixture = await opened('/runs', '/api/runs', null, NOT_SIGNED_IN);

    // Assert
    const headings = [...shown(fixture).querySelectorAll('h1')].map(heading =>
      heading.textContent.trim()
    );
    expect(headings).toEqual(['Sign in']);
  });
});

describe('signing out from the account menu', () => {
  beforeEach(setUpPage);

  afterEach(() => {
    server.verify();
  });

  it('offers to sign out in the account menu once signed in, and not in the header itself', async () => {
    // Arrange
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);

    // Act
    await accountMenuOpened(fixture);

    // Assert
    expect(menuItem('Sign out').textContent.trim()).toBe('Sign out');
    expect(headerButtons(fixture)).not.toContain('Sign out');
  });

  it('ends the session, then loads the start page anew', async () => {
    // Arrange
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);
    await accountMenuOpened(fixture);

    // Act
    menuItem('Sign out').click();

    // Assert
    const request = server.expectOne('/api/session');
    expect(request.request.method).toBe('DELETE');
    request.flush(null, {status: 204, statusText: 'No Content'});
    await settled(fixture);
    expect(loaded).toEqual(['/']);
    expect(shown(fixture).querySelector('[role=alert]')).toBeNull();
  });

  it('says the person is still signed in, and why, where signing out fails', async () => {
    // Arrange
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);
    await accountMenuOpened(fixture);

    // Act
    menuItem('Sign out').click();

    // Assert
    server
      .expectOne('/api/session')
      .flush(null, {status: 500, statusText: 'Internal Server Error'});
    await settled(fixture);
    expect(
      shown(fixture).querySelector('[role=alert]')?.textContent.trim()
    ).toBe(
      'You are still signed in. The server could not do this. Try again, and tell whoever runs it if it keeps happening.'
    );
    expect(loaded).toEqual([]);
    expect(headerButtons(fixture)).toContain('Account');
  });

  it.each([
    [
      'the server failed',
      (asked: TestRequest): void => {
        asked.flush(null, {status: 500, statusText: 'Internal Server Error'});
      },
    ],
    [
      'the server did not answer',
      (asked: TestRequest): void => {
        asked.error(new ProgressEvent('error'));
      },
    ],
  ])(
    'still offers the account menu where the first page after signing in fails: %s',
    async (_kind, fail) => {
      // Arrange
      const fixture = await opened(
        '/repositories',
        '/api/checkouts',
        null,
        NOT_SIGNED_IN
      );
      typeInto(shown(fixture), 'Key', 'a-key-made-for-a-test');
      fixture.detectChanges();

      // Act
      buttonSaying(shown(fixture), 'Sign in with a key').click();

      // Assert
      server.expectOne('/api/session').flush({role: 'reader'});
      const asked = await vi.waitFor(() => server.expectOne('/api/checkouts'));
      fail(asked);
      await settled(fixture);
      expect(shown(fixture).querySelector('h1')?.textContent.trim()).toBe(
        'Repositories'
      );
      expect(headerButtons(fixture)).toContain('Account');
      expect(headerButtons(fixture)).not.toContain('Sign out');
    }
  );

  it('takes a session the server had already lost as signed out, with no problem shown', async () => {
    // Arrange
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);
    await accountMenuOpened(fixture);

    // Act
    menuItem('Sign out').click();

    // Assert
    server.expectOne('/api/session').flush(null, NOT_SIGNED_IN);
    await settled(fixture);
    expect(shown(fixture).querySelector('[role=alert]')).toBeNull();
    expect(shown(fixture).textContent).not.toContain('still signed in');
    expect(loaded).toEqual(['/']);
  });

  it('can be used by keyboard, the account menu with Sign out in it', async () => {
    // Arrange
    const fixture = await opened('/repositories', '/api/checkouts', checkouts);
    await accountMenuOpened(fixture);

    // Act
    const report = await axe.run(document.body, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const items = [
      ...document.querySelectorAll<HTMLElement>('[role=menu] [role=menuitem]'),
    ];
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(items.map(item => item.textContent.trim())).toEqual(['Sign out']);
  });
});

/** Records each error the app hands its error handler, in order. */
class RecordingErrorHandler extends ErrorHandler {
  readonly handled: unknown[] = [];

  override handleError(error: unknown): void {
    this.handled.push(error);
  }
}

/** A window that is never scrolled by itself: it reports where it was put, and records where it is asked to go. */
class RecordingScroller extends ViewportScroller {
  position: [number, number] = [0, 0];
  restoration: 'auto' | 'manual' | null = null;
  readonly scrolledTo: Array<[number, number]> = [];

  override setOffset(): void {
    // The page sets no offset; nothing to record.
  }

  override getScrollPosition(): [number, number] {
    return [...this.position];
  }

  override scrollToPosition(position: [number, number]): void {
    this.scrolledTo.push([...position]);
  }

  override scrollToAnchor(): void {
    // The page links to no anchor; nothing to record.
  }

  override setHistoryScrollRestoration(restoration: 'auto' | 'manual'): void {
    this.restoration = restoration;
  }
}

describe('the providers the app starts with', () => {
  afterEach(() => {
    for (const host of document.querySelectorAll('body > clubhouse-root')) {
      host.remove();
    }
  });

  it('give every date the one format, as day, month, year, then time with its zone', () => {
    // Arrange
    TestBed.configureTestingModule({providers: [...appProviders]});

    // Act
    const options = TestBed.inject(DATE_PIPE_DEFAULT_OPTIONS);

    // Assert
    expect(options).toEqual({dateFormat: DATE_FORMAT});
    expect(DATE_FORMAT).toBe('d MMM y, HH:mm z');
  });

  it('make a date pipe write a time in that format', () => {
    // Arrange
    TestBed.configureTestingModule({
      providers: [...appProviders, DatePipe],
    });
    const pipe = TestBed.inject(DatePipe);

    // Act
    const written = pipe.transform(
      '2026-03-01T11:15:00.000Z',
      undefined,
      'UTC'
    );

    // Assert
    expect(written).toBe('1 Mar 2026, 11:15 GMT+0');
  });

  it('hand an error nothing caught to the app’s error handler, and keep the browser from reporting it again', () => {
    // Arrange
    const handler = new RecordingErrorHandler();
    TestBed.configureTestingModule({
      providers: [...appProviders, {provide: ErrorHandler, useValue: handler}],
      rethrowApplicationErrors: false,
    });
    TestBed.inject(ApplicationRef);
    const uncaught = new ErrorEvent('error', {
      message: 'Something broke.',
      cancelable: true,
    });

    // Act
    const reportedOn = window.dispatchEvent(uncaught);

    // Assert
    expect(handler.handled).toHaveLength(1);
    const [handled] = handler.handled;
    expect(handled).toBeInstanceOf(Error);
    expect(handled instanceof Error ? handled.cause : undefined).toBe(uncaught);
    expect(reportedOn).toBe(false);
  });

  it('hand a rejection nothing handled to the app’s error handler, and keep the browser from reporting it again', () => {
    // Arrange
    const handler = new RecordingErrorHandler();
    TestBed.configureTestingModule({
      providers: [...appProviders, {provide: ErrorHandler, useValue: handler}],
      rethrowApplicationErrors: false,
    });
    TestBed.inject(ApplicationRef);
    const reason = new Error('Nothing waited for this promise.');
    const unhandled = Object.assign(
      new Event('unhandledrejection', {cancelable: true}),
      {reason}
    );

    // Act
    const reportedOn = window.dispatchEvent(unhandled);

    // Assert
    expect(handler.handled).toEqual([reason]);
    expect(reportedOn).toBe(false);
  });

  it('take the reader back to where the page was scrolled on going back, and a new page to its top', async () => {
    // Arrange
    const scroller = new RecordingScroller();
    TestBed.configureTestingModule({
      providers: [
        ...appProviders,
        provideHttpClient(withInterceptors([sayingWhoIsSignedIn])),
        provideHttpClientTesting(),
        {provide: ViewportScroller, useValue: scroller},
      ],
    });
    const answers = TestBed.inject(HttpTestingController);
    const host = document.createElement('clubhouse-root');
    document.body.append(host);
    TestBed.inject(ApplicationRef).bootstrap(App, host);
    const start = await vi.waitFor(() => answers.expectOne('/api/checkouts'));
    start.flush(checkouts);
    await vi.waitFor(() => {
      expect(scroller.scrolledTo).toHaveLength(1);
    });
    scroller.position = [0, 480];
    await TestBed.inject(Router).navigateByUrl('/checkouts/c1');
    const next = await vi.waitFor(() =>
      answers.expectOne('/api/checkouts/c1/runs')
    );
    next.flush(runs);
    await vi.waitFor(() => {
      expect(scroller.scrolledTo).toHaveLength(2);
    });
    scroller.position = [0, 0];

    // Act
    TestBed.inject(Location).back();

    // Assert
    const back = await vi.waitFor(() => answers.expectOne('/api/checkouts'));
    back.flush(checkouts);
    await vi.waitFor(() => {
      expect(scroller.scrolledTo).toHaveLength(3);
    });
    expect(scroller.scrolledTo).toEqual([
      [0, 0],
      [0, 0],
      [0, 480],
    ]);
    expect(scroller.restoration).toBe('manual');
    answers.verify();
  });
});
