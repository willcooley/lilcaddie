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
import {ClubhouseApi} from './clubhouse_api.js';
import {routes} from './routes.js';

const LIST = '/api/projects';
const RECEIVED = '2026-03-01T11:00:00.000Z';

const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const NOT_ALLOWED = {status: 403, statusText: 'Forbidden'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';
const WHO_SEES_WHAT_BY_KEYS =
  'Administrators, and whoever signs in with a key, see every checkout. Anyone else with an account sees only those of the projects that name them.';
const WHAT_A_PROJECT_IS =
  'A project lists repositories and names people. Those people see the checkouts of those repositories, and of no others.';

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

let harness: RouterTestingHarness;
let server: HttpTestingController;
/** What the server says of how to sign in and who is signed in; a test sets it before the page asks. */
let session: object;

/** Answers the open address that says who is signed in, whenever a page asks it; every other request waits for the test. */
const sayingWhoIsSignedIn: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' && request.url === '/api/session'
    ? of(new HttpResponse({status: 200, body: session}))
    : next(request);

beforeEach(async () => {
  // A test that failed with a request still open leaves its page set up; the next one starts without it.
  TestBed.resetTestingModule();
  session = ADMINISTRATOR;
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

async function settled(): Promise<void> {
  await harness.fixture.whenStable();
  harness.detectChanges();
}

/** Lets an answer to a call the page made by itself reach it, which takes a task more than the page's own loading. */
async function drained(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await settled();
}

/**
 * Opens the projects page, as the page's frame does once it has asked who is signed in, and answers the page's one
 * request, for the list of projects.
 */
async function open(
  answer: object | null,
  status?: {status: number; statusText: string}
): Promise<void> {
  await TestBed.inject(ClubhouseApi).session();
  await harness.navigateByUrl('/projects');
  server.expectOne({method: 'GET', url: LIST}).flush(answer, status);
  await drained();
}

/** The request the page makes by itself for the list of projects, once it has made it. */
const askedForTheListAgain = (): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'GET', url: LIST}));

function button(name: string): HTMLButtonElement {
  const found = [...page().querySelectorAll('button')].find(
    candidate => candidate.textContent.trim() === name
  );
  if (found === undefined) throw new Error(`No button says "${name}".`);
  return found;
}

/** Presses "Make a project", which opens the form that asks for the name. */
function formOpened(): void {
  button('Make a project').click();
  harness.detectChanges();
}

/** The field whose label says `name`. */
function field(name: string): HTMLInputElement {
  const label = [...page().querySelectorAll('label')].find(
    candidate => candidate.textContent.trim() === name
  );
  if (label === undefined) throw new Error(`No field is labelled "${name}".`);
  const found = label.control;
  if (!(found instanceof HTMLInputElement)) {
    throw new Error(`The label "${name}" names no field.`);
  }
  return found;
}

function type(name: string, text: string): void {
  const found = field(name);
  found.value = text;
  found.dispatchEvent(new Event('input'));
  harness.detectChanges();
}

/** What every alert on the page says, in order. */
const alerts = (): string[] =>
  [...page().querySelectorAll('[role=alert]')].map(found =>
    found.textContent.replace(/\s+/g, ' ').trim()
  );

/** What the alerts say in the form that holds the button named `name`. */
const alertsOfTheFormWith = (name: string): string[] =>
  [...(button(name).form?.querySelectorAll('[role=alert]') ?? [])].map(found =>
    found.textContent.replace(/\s+/g, ' ').trim()
  );

/** What each paragraph shown on the page says, in order; one in a part the page hides is not shown. */
const paragraphs = (): string[] =>
  [...page().querySelectorAll('p')]
    .filter(found => found.closest('[hidden]') === null)
    .map(found => found.textContent.replace(/\s+/g, ' ').trim());

/** What the page says has happened, in order: each of its status lines that says anything. */
const statuses = (): string[] =>
  [...page().querySelectorAll('[role=status]')]
    .map(found => found.textContent.replace(/\s+/g, ' ').trim())
    .filter(said => said !== '');

const buttons = (): string[] =>
  [...page().querySelectorAll('button')].map(found => found.textContent.trim());

const headings = (): string[] =>
  [...page().querySelectorAll('h1')].map(found => found.textContent.trim());

/** Each project's entry in the list of projects, in order. */
const entries = (): HTMLElement[] => [
  ...page().querySelectorAll<HTMLElement>('ul[aria-label="Projects"] > li'),
];

/** The name of each project listed, as its entry's heading says it, in order. */
const listed = (): string[] =>
  entries().map(entry => entry.querySelector('h2')?.textContent.trim() ?? '');

/** Where the heading of each project's entry leads, in order. */
const projectLinks = (): Array<string | null> =>
  entries().map(
    entry => entry.querySelector('h2 a')?.getAttribute('href') ?? null
  );

/** The entry of the project named `name`. */
function entry(name: string): HTMLElement {
  const found = entries().find(
    candidate => candidate.querySelector('h2')?.textContent.trim() === name
  );
  if (found === undefined) throw new Error(`No project named "${name}".`);
  return found;
}

/** What the entry of the project named `name` says, with one space wherever it breaks. */
const entrySays = (name: string): string =>
  entry(name).textContent.replace(/\s+/g, ' ').trim();

/** Each link in the entry of the project named `name`: what it says and where it leads, in order. */
const entryLinks = (name: string): Array<[string, string | null]> =>
  [...entry(name).querySelectorAll('a')].map(link => [
    link.textContent.trim(),
    link.getAttribute('href'),
  ]);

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

/** A run of a project's repositories, as the list of projects gives it. */
const runOf = (
  id: string,
  checkout: string,
  state: string,
  mark: string
): object => ({
  id,
  checkout,
  repository: 'acme/shop',
  loop: 'ship',
  state,
  mark,
  receivedAt: RECEIVED,
  checkedAt: RECEIVED,
});

/** A project with two repositories, three people and two runs, the latest of which failed. */
const shop = {
  id: 'p_1',
  name: 'Shop',
  repositories: ['acme/shop', 'tools'],
  people: ['ada@example.com', 'grace@example.com', 'linus@example.com'],
  latestRuns: [
    runOf('r_2', 'c1', 'failed', 'verified'),
    runOf('r_1', 'c2', 'completed', 'signed'),
  ],
  attention: ['a run failed'],
};

/** A project with no repository, one person and no run. */
const tools = {
  id: 'p_2',
  name: 'Tools',
  repositories: [],
  people: ['ada@example.com'],
  latestRuns: [],
  attention: [],
};

/** A project as the server gives it just after it was made: nothing listed, nobody named, no run. */
const made = (id: string, name: string): object => ({
  id,
  name,
  repositories: [],
  people: [],
  latestRuns: [],
  attention: [],
});

describe('the projects page', () => {
  it('shows each project with the names of its repositories, its number of people, and its latest runs, each run linking to that run’s page', async () => {
    // Arrange
    const list = {projects: [shop, tools]};

    // Act
    await open(list);

    // Assert
    expect(headings()).toEqual(['Projects']);
    expect(listed()).toEqual(['Shop', 'Tools']);
    expect(projectLinks()).toEqual(['/projects/p_1', '/projects/p_2']);
    expect(entryLinks('Shop')).toEqual([
      ['Shop', '/projects/p_1'],
      ['r_2', '/checkouts/c1/runs/r_2'],
      ['r_1', '/checkouts/c2/runs/r_1'],
    ]);
    expect(
      [...entry('Shop').querySelectorAll('li')].map(run =>
        run.textContent.replace(/\s+/g, ' ').trim()
      )
    ).toEqual([
      'r_2 acme/shop: Failed, marked verified.',
      'r_1 acme/shop: Completed, marked signed.',
    ]);
    expect(entrySays('Shop')).toContain('acme/shop, tools');
    expect(entrySays('Shop')).toContain('3 people');
    expect(entrySays('Tools')).toContain('1 person');
    expect(entryLinks('Tools')).toEqual([['Tools', '/projects/p_2']]);
  });

  it('names the repositories of each project in one line, or says there are none yet', async () => {
    // Arrange
    await open({projects: [shop, tools]});

    // Act
    const lines = ['Shop', 'Tools'].map(name =>
      [...entry(name).querySelectorAll('p')]
        .map(line => line.textContent.replace(/\s+/g, ' ').trim())
        .filter(line => line.startsWith('Repositories'))
    );

    // Assert
    expect(lines).toEqual([
      ['Repositories: acme/shop, tools'],
      ['Repositories: none yet'],
    ]);
  });

  it('shows on the entry of a project that needs attention the reason in words', async () => {
    // Arrange
    const needing = {
      ...shop,
      attention: [
        'a run is waiting for a person',
        'a run failed',
        'a run could not be verified',
      ],
    };

    // Act
    await open({projects: [needing, tools]});

    // Assert
    expect(entrySays('Shop')).toContain('a run is waiting for a person');
    expect(entrySays('Shop')).toContain('a run failed');
    expect(entrySays('Shop')).toContain('a run could not be verified');
    expect(entrySays('Tools')).not.toContain('a run');
  });

  it('offers an administrator a Make a project button that opens the form for a name, with the focus in its field', async () => {
    // Arrange
    await open({projects: [shop]});
    const closed = button('Make a project').getAttribute('aria-expanded');
    const fieldsBefore = page().querySelectorAll('input').length;

    // Act
    button('Make a project').click();

    // Assert
    await settled();
    expect(closed).toBe('false');
    expect(fieldsBefore).toBe(0);
    expect(button('Make a project').getAttribute('aria-expanded')).toBe('true');
    expect(field('Name').value).toBe('');
    expect(document.activeElement).toBe(field('Name'));
    expect(button('Make the project').type).toBe('submit');
  });

  it('offers a member no way to make a project', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open({projects: [shop]});

    // Assert
    expect(listed()).toEqual(['Shop']);
    expect(buttons()).toEqual(['Help']);
    expect(page().querySelectorAll('input, form')).toHaveLength(0);
    expect(page().textContent).not.toContain('Make');
  });

  it('says to a member in no project that they are in none yet and that an administrator can add them, offering no way to make one', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open({projects: []});

    // Assert
    expect(listed()).toEqual([]);
    expect(paragraphs()).toContain(
      'You are in no project yet. An administrator can add you to one.'
    );
    expect(buttons()).toEqual(['Help']);
  });

  it('shows no paragraph defining a project above or within a list that has entries', async () => {
    // Arrange
    const list = {projects: [shop, tools]};

    // Act
    await open(list);

    // Assert
    expect(
      paragraphs().filter(line => line.startsWith('A project lists'))
    ).toEqual([]);
  });

  it('shows the page’s explanation of a project when the help button beside its heading is pressed', async () => {
    // Arrange
    await open({projects: [shop, tools]});
    const before = helpButton().getAttribute('aria-expanded');
    const shownBefore = helpSays();

    // Act
    helpButton().click();

    // Assert
    await settled();
    expect(before).toBe('false');
    expect(shownBefore).toBeNull();
    expect(helpButton().getAttribute('aria-expanded')).toBe('true');
    expect(helpSays()).toContain(WHAT_A_PROJECT_IS);
  });

  it('offers no way back to the checkouts, which the navigation bar leads to', async () => {
    // Arrange
    const list = {projects: [shop]};

    // Act
    await open(list);

    // Assert
    const links = [...page().querySelectorAll('a')].map(link =>
      link.getAttribute('href')
    );
    expect(links).not.toContain('/');
    expect(page().textContent).not.toContain('All checkouts');
  });

  it('offers to make the first project where there is none, and lists none', async () => {
    // Arrange
    const none = {projects: []};

    // Act
    await open(none);

    // Assert
    expect(headings()).toEqual(['Projects']);
    expect(listed()).toEqual([]);
    expect(buttons()).toEqual(['Help', 'Make a project']);
  });

  it('makes a project with the name typed, then lists it as the server now gives it', async () => {
    // Arrange
    await open({projects: []});
    formOpened();
    type('Name', 'Shop');

    // Act
    button('Make the project').click();

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(asked.request.body).toEqual({name: 'Shop'});
    asked.flush({id: 'p_1', name: 'Shop'});
    const again = await askedForTheListAgain();
    again.flush({projects: [made('p_1', 'Shop')]});
    await drained();
    expect(listed()).toEqual(['Shop']);
    expect(projectLinks()).toEqual(['/projects/p_1']);
    expect(alerts()).toEqual([]);
  });

  it('makes a project whose name is 100 characters long', async () => {
    // Arrange
    const longest = 'n'.repeat(100);
    await open({projects: []});
    formOpened();
    type('Name', longest);

    // Act
    button('Make the project').click();

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(asked.request.body).toEqual({name: longest});
    asked.flush({id: 'p_1', name: longest});
    const again = await askedForTheListAgain();
    again.flush({projects: [made('p_1', longest)]});
    await drained();
    expect(listed()).toEqual([longest]);
  });

  it.each([
    [
      'a name the page took and the server finds too long, with status 400',
      {status: 400, statusText: 'Bad Request'},
      'A project’s name has 1 to 100 characters.',
    ],
    [
      'the name of an existing project, with status 409',
      {status: 409, statusText: 'Conflict'},
      'A project named Shop already exists.',
    ],
    [
      'a new project where 200 exist, with status 409',
      {status: 409, statusText: 'Conflict'},
      'This server already holds 200 projects, the most it keeps.',
    ],
  ])(
    'says in the server’s words why it refused %s, keeping the name typed and listing no new project',
    async (_kind, status, reason) => {
      // Arrange
      await open({projects: [tools]});
      formOpened();
      type('Name', 'Shop');

      // Act
      button('Make the project').click();

      // Assert
      server.expectOne({method: 'POST', url: LIST}).flush({reason}, status);
      await drained();
      expect(alerts()).toEqual([reason]);
      expect(field('Name').value).toBe('Shop');
      expect(listed()).toEqual(['Tools']);
    }
  );

  it('shows no refusal of the attempt before while making the project again waits', async () => {
    // Arrange
    const reason = 'A project named Shop already exists.';
    await open({projects: [tools]});
    formOpened();
    type('Name', 'Shop');
    button('Make the project').click();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({reason}, {status: 409, statusText: 'Conflict'});
    await drained();

    // Act
    button('Make the project').click();

    // Assert
    harness.detectChanges();
    expect(alerts()).toEqual([]);
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({id: 'p_1', name: 'Shop'});
    const again = await askedForTheListAgain();
    again.flush({projects: [tools, made('p_1', 'Shop')]});
    await drained();
  });

  it('sends one request to make a project where Make the project is clicked twice', async () => {
    // Arrange
    await open({projects: []});
    formOpened();
    type('Name', 'Shop');
    button('Make the project').click();
    harness.detectChanges();

    // Act
    button('Make the project').click();

    // Assert
    const asked = server.match({method: 'POST', url: LIST});
    expect(asked).toHaveLength(1);
    for (const request of asked) {
      request.flush({id: 'p_1', name: 'Shop'});
    }
    const again = await askedForTheListAgain();
    again.flush({projects: [made('p_1', 'Shop')]});
    await drained();
  });

  it('says in the server’s words why the reader key is refused the list of projects, and keeps them signed in', async () => {
    // Arrange
    const reason = 'The reader’s key may not see the projects.';
    session = {
      way: 'keys',
      caller: {role: 'reader', name: null, account: false},
    };

    // Act
    await open({reason}, NOT_ALLOWED);

    // Assert
    expect(headings()).toEqual(['Projects']);
    expect(alerts()).toEqual([reason]);
    expect(listed()).toEqual([]);
  });

  it('shows the sign-in page where the list of projects is asked for by nobody signed in', async () => {
    // Arrange
    session = {way: 'company', caller: null};

    // Act
    await open(null, NOT_SIGNED_IN);

    // Assert
    expect(headings()).toEqual(['Sign in']);
    expect(page().textContent).not.toContain('Make a project');
  });

  it('says why the list of projects could not be loaded, and offers to try again', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/projects');

    // Act
    server.expectOne({method: 'GET', url: LIST}).flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(headings()).toEqual(['Projects']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttons()).toEqual(['Help', 'Try again']);
    expect(listed()).toEqual([]);
  });

  it('asks for the list of projects again on "Try again", and lists what the server then gives', async () => {
    // Arrange
    await open(null, SERVER_FAILED);

    // Act
    button('Try again').click();

    // Assert
    const again = await askedForTheListAgain();
    again.flush({projects: [shop, tools]});
    await drained();
    expect(alerts()).toEqual([]);
    expect(buttons()).toEqual(['Help', 'Make a project']);
    expect(listed()).toEqual(['Shop', 'Tools']);
  });

  it('says the project was made where only loading the list again failed', async () => {
    // Arrange
    await open({projects: [tools]});
    formOpened();
    type('Name', 'Shop');
    button('Make the project').click();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({id: 'p_1', name: 'Shop'});
    const again = await askedForTheListAgain();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([
      'The project was made, but the list could not be loaded again.',
    ]);
  });

  it('empties the field once the project is made, and sends its name without the spaces around it', async () => {
    // Arrange
    await open({projects: []});
    formOpened();
    type('Name', '  Shop  ');

    // Act
    button('Make the project').click();

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(asked.request.body).toEqual({name: 'Shop'});
    asked.flush({id: 'p_1', name: 'Shop'});
    const again = await askedForTheListAgain();
    again.flush({projects: [made('p_1', 'Shop')]});
    await drained();
    expect(field('Name').value).toBe('');
  });

  it.each([
    ['is empty', ''],
    ['is spaces alone', '   '],
    ['is 101 characters long', 'n'.repeat(101)],
    ['is 101 characters long between spaces', ` ${'n'.repeat(101)} `],
  ])(
    'says "A name has 1 to 100 characters." by the Name field where the name %s, keeping what was typed and sending no request',
    async (_kind, typed) => {
      // Arrange
      await open({projects: [tools]});
      formOpened();
      type('Name', typed);

      // Act
      button('Make the project').click();

      // Assert
      await drained();
      const asked = server.match({method: 'POST', url: LIST});
      expect(alertsOfTheFormWith('Make the project')).toEqual([
        'A name has 1 to 100 characters.',
      ]);
      expect(alerts()).toEqual(['A name has 1 to 100 characters.']);
      expect(field('Name').value).toBe(typed);
      expect(listed()).toEqual(['Tools']);
      expect(asked).toHaveLength(0);
    }
  );

  it('makes a project whose name is 100 characters long between spaces, sending it without them', async () => {
    // Arrange
    const longest = 'n'.repeat(100);
    await open({projects: []});
    formOpened();
    type('Name', `  ${longest}  `);

    // Act
    button('Make the project').click();

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(asked.request.body).toEqual({name: longest});
    asked.flush({id: 'p_1', name: longest});
    const again = await askedForTheListAgain();
    again.flush({projects: [made('p_1', longest)]});
    await drained();
    expect(alerts()).toEqual([]);
  });

  it('shows no refusal of the name before while a project with a name of 1 to 100 characters is being made', async () => {
    // Arrange
    await open({projects: []});
    formOpened();
    type('Name', '   ');
    button('Make the project').click();
    await drained();
    type('Name', 'Shop');

    // Act
    button('Make the project').click();

    // Assert
    harness.detectChanges();
    expect(alerts()).toEqual([]);
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({id: 'p_1', name: 'Shop'});
    const again = await askedForTheListAgain();
    again.flush({projects: [made('p_1', 'Shop')]});
    await drained();
  });

  it('says "Shop front was made." as a status, by the name the server gives, once a project is made, and still when the list has loaded again', async () => {
    // Arrange
    await open({projects: [tools]});
    formOpened();
    type('Name', '  Shop front  ');

    // Act
    button('Make the project').click();

    // Assert
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({id: 'p_1', name: 'Shop front'});
    const again = await askedForTheListAgain();
    harness.detectChanges();
    const saidWhileLoadingAgain = statuses();
    again.flush({projects: [made('p_1', 'Shop front'), tools]});
    await drained();
    expect(saidWhileLoadingAgain).toEqual(['Shop front was made.']);
    expect(statuses()).toEqual(['Shop front was made.']);
    expect(alerts()).toEqual([]);
    expect(listed()).toEqual(['Shop front', 'Tools']);
  });

  it('still says "Shop front was made." as a status where only loading the list again failed', async () => {
    // Arrange
    await open({projects: [tools]});
    formOpened();
    type('Name', '  Shop front  ');
    button('Make the project').click();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({id: 'p_1', name: 'Shop front'});
    const again = await askedForTheListAgain();

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(statuses()).toEqual(['Shop front was made.']);
    expect(alerts()).toEqual([
      'The project was made, but the list could not be loaded again.',
    ]);
  });

  it('says no longer that the project before was made while the next one is asked for', async () => {
    // Arrange
    await open({projects: []});
    formOpened();
    type('Name', 'Shop front');
    button('Make the project').click();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({id: 'p_1', name: 'Shop front'});
    const afterTheFirst = await askedForTheListAgain();
    afterTheFirst.flush({projects: [made('p_1', 'Shop front')]});
    await drained();
    const saidOfTheFirst = statuses();
    type('Name', 'Tools');

    // Act
    button('Make the project').click();

    // Assert
    harness.detectChanges();
    const saidWhileTheNextWaits = statuses();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({id: 'p_2', name: 'Tools'});
    const afterTheSecond = await askedForTheListAgain();
    afterTheSecond.flush({projects: [made('p_1', 'Shop front'), tools]});
    await drained();
    expect(saidOfTheFirst).toEqual(['Shop front was made.']);
    expect(saidWhileTheNextWaits).toEqual([]);
    expect(statuses()).toEqual(['Tools was made.']);
  });

  it('says of no project that it was made where the server refuses to make one', async () => {
    // Arrange
    await open({projects: [tools]});
    formOpened();
    type('Name', 'Tools');

    // Act
    button('Make the project').click();

    // Assert
    server
      .expectOne({method: 'POST', url: LIST})
      .flush(
        {reason: 'A project named Tools already exists.'},
        {status: 409, statusText: 'Conflict'}
      );
    await drained();
    expect(statuses()).toEqual([]);
  });

  it('moves the focus to the page’s heading where the list of projects loads after "Try again"', async () => {
    // Arrange
    await open(null, SERVER_FAILED);
    button('Try again').focus();

    // Act
    button('Try again').click();

    // Assert
    const again = await askedForTheListAgain();
    again.flush({projects: [shop, tools]});
    await drained();
    const focused = document.activeElement;
    expect(focused?.tagName).toBe('H1');
    expect(focused).toBe(page().querySelector('h1'));
  });

  it('leaves the focus off the page’s heading where the list of projects loads without "Try again"', async () => {
    // Arrange
    const list = {projects: [shop, tools]};

    // Act
    await open(list);

    // Assert
    expect(headings()).toEqual(['Projects']);
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves the focus off the page’s heading where the list of projects loads again after a project is made', async () => {
    // Arrange
    await open({projects: []});
    formOpened();
    type('Name', 'Shop');
    button('Make the project').focus();

    // Act
    button('Make the project').click();

    // Assert
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({id: 'p_1', name: 'Shop'});
    const again = await askedForTheListAgain();
    again.flush({projects: [made('p_1', 'Shop')]});
    await drained();
    expect(listed()).toEqual(['Shop']);
    expect(document.activeElement).toBe(button('Make the project'));
  });

  it('leaves the focus off the page’s heading where the list loads again after a project is made, "Try again" having been pressed before', async () => {
    // Arrange
    await open(null, SERVER_FAILED);
    button('Try again').click();
    const first = await askedForTheListAgain();
    first.flush({projects: []});
    await drained();
    formOpened();
    type('Name', 'Shop');
    button('Make the project').focus();

    // Act
    button('Make the project').click();

    // Assert
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({id: 'p_1', name: 'Shop'});
    const again = await askedForTheListAgain();
    again.flush({projects: [made('p_1', 'Shop')]});
    await drained();
    expect(listed()).toEqual(['Shop']);
    expect(document.activeElement).toBe(button('Make the project'));
  });

  it('says on a server that takes keys that administrators and a key see every checkout, and any other account those of the projects that name its person', async () => {
    // Arrange
    session = {
      way: 'keys',
      caller: {role: 'administrator', name: null, account: false},
    };

    // Act
    await open({projects: [shop, tools]});

    // Assert
    expect(
      paragraphs().filter(line => line === WHO_SEES_WHAT_BY_KEYS)
    ).toHaveLength(1);
  });

  it('says on a server that takes keys, where no project is made, not that only administrators see any checkout, since a key shows them all', async () => {
    // Arrange
    session = {
      way: 'keys',
      caller: {role: 'administrator', name: null, account: false},
    };

    // Act
    await open({projects: []});

    // Assert
    expect(page().textContent).not.toContain('only administrators see');
    expect(
      paragraphs().filter(line => line === WHO_SEES_WHAT_BY_KEYS)
    ).toHaveLength(1);
  });

  it('says on a server where company sign-in is set, where no project is made, that people see no other checkouts and that only administrators see any', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open({projects: []});

    // Assert
    expect(paragraphs()).toContain(WHAT_A_PROJECT_IS);
    expect(paragraphs()).toContain(
      'No project is made yet, so only administrators see any checkout. Make the first project below, then add its repositories and its people on its page.'
    );
  });

  it('says while the server has not said how people sign in, where no project is made, neither what projects limit nor that this server takes keys', async () => {
    // Arrange
    await harness.navigateByUrl('/projects');

    // Act
    server.expectOne({method: 'GET', url: LIST}).flush({projects: []});

    // Assert
    await drained();
    expect(TestBed.inject(ClubhouseApi).way()).toBeNull();
    expect(page().textContent).not.toContain('and of no others');
    expect(page().textContent).not.toContain('only administrators see');
    expect(paragraphs()).not.toContain(WHO_SEES_WHAT_BY_KEYS);
  });

  it('says nothing of keys on a server where company sign-in is set', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open({projects: [shop, tools]});

    // Assert
    expect(paragraphs()).not.toContain(WHO_SEES_WHAT_BY_KEYS);
    expect(page().textContent).not.toMatch(/\bkeys?\b/i);
  });

  it('says above the list only what keys and accounts show, on a server that takes keys', async () => {
    // Arrange
    session = {
      way: 'keys',
      caller: {role: 'administrator', name: null, account: false},
    };

    // Act
    await open({projects: [shop, tools]});

    // Assert
    const aboveTheList = [...page().querySelectorAll('p')]
      .filter(
        found =>
          found.closest('[hidden]') === null &&
          found.closest('ul[aria-label="Projects"]') === null
      )
      .map(found => found.textContent.replace(/\s+/g, ' ').trim());
    expect(listed()).toEqual(['Shop', 'Tools']);
    expect(aboveTheList).toEqual([
      'Administrators, and whoever signs in with a key, see every checkout. Anyone else with an account sees only those of the projects that name them.',
    ]);
  });

  it('says in its help, on a server that takes keys, what the people of a project see, and nothing of company sign-in', async () => {
    // Arrange
    session = {
      way: 'keys',
      caller: {role: 'administrator', name: null, account: false},
    };
    await open({projects: [shop, tools]});

    // Act
    helpButton().click();

    // Assert
    await settled();
    expect(helpButton().getAttribute('aria-expanded')).toBe('true');
    expect(helpSays()).toContain(WHAT_A_PROJECT_IS);
    expect(helpSays()).not.toContain('company sign-in');
  });

  it('can be used by keyboard, the form for a name open', async () => {
    // Arrange
    await open({projects: [shop, tools]});
    formOpened();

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
    expect(controls.map(control => control.tagName)).toContain('INPUT');
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});
