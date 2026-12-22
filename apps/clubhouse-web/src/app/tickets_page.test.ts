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

const LIST = '/api/tickets';
const PROJECTS = '/api/projects';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

/** What an administrator is told where the form for a ticket would stand, on a server that holds no project. */
const MAKE_A_PROJECT_FIRST =
  'A ticket is made in a project, and no project is made yet. Make the first project on the Projects page.';

/** One character outside the basic plane: one code point, which JavaScript holds as two units. */
const FACE = '\u{1F600}';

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

/** What a server that takes keys answers `GET /api/session` with once the reader's key signed in. */
const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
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

/** Draws what the page now says while a request it made still waits. */
async function drawnWhileWaiting(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  harness.detectChanges();
}

/** How long the test waits, in milliseconds, for the focus to go where the page sends it after it has drawn what came. */
const LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE = 50;

/** Draws what the page says once `milliseconds` have passed. */
async function drawnAfter(milliseconds: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, milliseconds));
  harness.detectChanges();
}

/** The request the page makes by itself to read `address`, once it has made it. */
const askedFor = (address: string): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'GET', url: address}));

/**
 * Opens the Tickets page at `path`, as the page's frame does once it has asked who is signed in, and answers its
 * request for the list of tickets at `address`. Where `projects` is given it also answers the request an
 * administrator's or a member's page makes for the projects a ticket can be made in; the reader's page makes none.
 */
async function open(
  tickets: object,
  projects: object | null,
  path = '/tickets',
  address = LIST
): Promise<void> {
  await TestBed.inject(ClubhouseApi).session();
  await harness.navigateByUrl(path);
  const list = await askedFor(address);
  list.flush(tickets);
  if (projects !== null) {
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
  }
  await drained();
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

/** What the label named `name` is the label of. */
function labelled(name: string): HTMLElement | null {
  const label = [...page().querySelectorAll('label')].find(
    candidate => candidate.textContent.trim() === name
  );
  if (label === undefined) throw new Error(`No field is labelled "${name}".`);
  return label.control;
}

/** The field of one line or of several whose label says `name`. */
function field(name: string): HTMLInputElement | HTMLTextAreaElement {
  const found = labelled(name);
  if (
    !(found instanceof HTMLInputElement) &&
    !(found instanceof HTMLTextAreaElement)
  ) {
    throw new Error(`The label "${name}" names no field to type in.`);
  }
  return found;
}

/** The chooser whose label says `name`. */
function chooser(name: string): HTMLSelectElement {
  const found = labelled(name);
  if (!(found instanceof HTMLSelectElement)) {
    throw new Error(`The label "${name}" names no chooser.`);
  }
  return found;
}

/** What each choice of the chooser labelled `name` says, in order. */
const choices = (name: string): string[] =>
  [...chooser(name).options].map(choice => choice.textContent.trim());

/** What the choice now made in the chooser labelled `name` says. */
const chosen = (name: string): string | undefined =>
  chooser(name).selectedOptions[0]?.textContent.trim();

function type(name: string, text: string): void {
  const found = field(name);
  found.value = text;
  found.dispatchEvent(new Event('input', {bubbles: true}));
  harness.detectChanges();
}

/** Makes the choice that says `choice` in the chooser labelled `name`, as a browser does it. */
function choose(name: string, choice: string): void {
  const found = chooser(name);
  found.selectedIndex = choices(name).indexOf(choice);
  found.dispatchEvent(new Event('input', {bubbles: true}));
  found.dispatchEvent(new Event('change', {bubbles: true}));
  harness.detectChanges();
}

/** What every alert on the page says, in order. */
const alerts = (): string[] =>
  [...page().querySelectorAll('[role=alert]')].map(found => {
    // An alert is drawn as a problem; one that is not is a fault of the page, whatever it says.
    if (!found.classList.contains('problem')) {
      throw new Error('An alert is not drawn as a problem.');
    }
    return found.textContent.replace(/\s+/g, ' ').trim();
  });

/** What the alerts say in the form that holds the button named `name`. */
const alertsOfTheFormWith = (name: string): string[] =>
  [...(button(name).form?.querySelectorAll('[role=alert]') ?? [])].map(found =>
    found.textContent.replace(/\s+/g, ' ').trim()
  );

/** What the page says has happened, in order: each of its status lines that says anything. */
const statuses = (): string[] =>
  [...page().querySelectorAll('[role=status]')]
    .map(found => found.textContent.replace(/\s+/g, ' ').trim())
    .filter(said => said !== '');

/** What the page says, with one space wherever it breaks. */
const said = (): string => page().textContent.replace(/\s+/g, ' ');

/** What each paragraph shown on the page says, in order; one in a part the page hides is not shown. */
const paragraphs = (): string[] =>
  [...page().querySelectorAll('p')]
    .filter(found => found.closest('[hidden]') === null)
    .map(found => found.textContent.replace(/\s+/g, ' ').trim());

const headings = (): string[] =>
  [...page().querySelectorAll('h1')].map(found => found.textContent.trim());

/** What each heading below the page's own says, in order. */
const sectionHeadings = (): string[] =>
  [...page().querySelectorAll('h2')].map(found => found.textContent.trim());

/** What each header of the page's table says, in order. */
const columnHeaders = (): string[] =>
  [...page().querySelectorAll('thead th')].map(header =>
    header.textContent.replace(/\s+/g, ' ').trim()
  );

/** What each cell of each row of the page's table says, with one space wherever it breaks, row by row. */
const rowCells = (): string[][] =>
  [...page().querySelectorAll('tbody tr')].map(row =>
    [...row.querySelectorAll('td')].map(cell =>
      cell.textContent.replace(/\s+/g, ' ').trim()
    )
  );

/** Each link in the rows of the page's table: what it says and where it leads, in order. */
const rowLinks = (): Array<[string, string | null]> =>
  [...page().querySelectorAll('tbody tr a')].map(link => [
    link.textContent.trim(),
    link.getAttribute('href'),
  ]);

/** Each form, field and chooser on the page, in order: a form by its role, a field or a chooser by its name. */
const formsAndFields = (): string[] =>
  [...page().querySelectorAll('form, input, select, textarea')].map(found =>
    found instanceof HTMLFormElement
      ? `form ${found.getAttribute('role') ?? ''}`
      : `${found.tagName.toLowerCase()} ${found.getAttribute('name') ?? ''}`
  );

/** Every field and chooser on the page that is not in its search: one that makes or changes something would be. */
const fieldsOutsideTheSearch = (): Element[] =>
  [...page().querySelectorAll('input, select, textarea')].filter(
    found => found.closest('form[role=search]') === null
  );

/** Each link in the page's search: what it says and where it leads, in order. */
const searchLinks = (): Array<[string, string | null]> =>
  [...page().querySelectorAll('form[role=search] a')].map(link => [
    link.textContent.trim(),
    link.getAttribute('href'),
  ]);

/** A run of the repository acme/shop, as the list of tickets gives the latest run on a ticket. */
const runOn = (id: string, checkout: string, state: string): object => ({
  id,
  checkout,
  repository: 'acme/shop',
  loop: 'ship',
  state,
  mark: 'verified',
  receivedAt: '2026-03-01T11:00:00.000Z',
  checkedAt: '2026-03-01T11:00:00.000Z',
});

/** A ticket of the project Shop, as the list of tickets gives it. */
const listed = (
  key: string,
  title: string,
  state: string,
  assignee: string | null
): object => ({
  key,
  title,
  state,
  assignee,
  assigneeInProject: assignee !== null,
  project: {id: 'p_1', name: 'Shop'},
});

const till = listed('T-12', 'Fix the till', 'in progress', 'ada@example.com');
const stock = listed('T-7', 'Count the stock', 'open', null);
const sign = {
  ...listed('T-3', 'Paint the sign', 'done', 'grace@example.com'),
  project: {id: 'p_2', name: 'Tools'},
};

/** Three tickets of two projects, newest key first, with no further page. */
const tickets = {tickets: [till, stock, sign], next: null};

/** A project as the list of projects gives it. */
const projectOf = (id: string, name: string): object => ({
  id,
  name,
  repositories: [],
  people: ['ada@example.com'],
  latestRuns: [],
  attention: [],
});

/** The two projects a ticket can be made in. */
const projects = {
  projects: [projectOf('p_1', 'Shop'), projectOf('p_2', 'Tools')],
};

describe('the Tickets page', () => {
  it('shows the tickets the caller may read as a table of key, title, state, latest run, assignee and project, each key linking to the ticket’s page', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list, projects);

    // Assert
    expect(headings()).toEqual(['Tickets']);
    expect(columnHeaders()).toEqual([
      'Key',
      'Title',
      'State',
      'Latest run',
      'Assignee',
      'Project',
    ]);
    expect(rowCells()).toEqual([
      [
        'T-12',
        'Fix the till',
        'In progress',
        'No run yet',
        'ada@example.com',
        'Shop',
      ],
      ['T-7', 'Count the stock', 'Open', 'No run yet', 'Nobody', 'Shop'],
      [
        'T-3',
        'Paint the sign',
        'Done',
        'No run yet',
        'grace@example.com',
        'Tools',
      ],
    ]);
    expect(rowLinks()).toEqual([
      ['T-12', '/tickets/T-12'],
      ['T-7', '/tickets/T-7'],
      ['T-3', '/tickets/T-3'],
    ]);
  });

  it('shows a title that holds markup as the characters written, making no element of it', async () => {
    // Arrange
    const written = '<img src=x onerror=alert(1)>';
    const list = {
      tickets: [listed('T-1', written, 'open', null)],
      next: null,
    };

    // Act
    await open(list, projects);

    // Assert
    expect(rowCells()).toEqual([
      ['T-1', written, 'Open', 'No run yet', 'Nobody', 'Shop'],
    ]);
    expect(page().querySelectorAll('img, script')).toHaveLength(0);
  });

  it('asks the server for the tickets of one project alone where the address names a project, and shows those', async () => {
    // Arrange
    const ofTools = {tickets: [sign], next: null};

    // Act
    await open(
      ofTools,
      projects,
      '/tickets?project=p_2',
      '/api/tickets?project=p_2'
    );

    // Assert
    expect(headings()).toEqual(['Tickets']);
    expect(rowCells()).toEqual([
      [
        'T-3',
        'Paint the sign',
        'Done',
        'No run yet',
        'grace@example.com',
        'Tools',
      ],
    ]);
  });

  it('shows a "Show more tickets" button where the list holds more than one page, which adds the next page below', async () => {
    // Arrange
    await open({tickets: [till, stock], next: 'p2'}, projects);

    // Act
    button('Show more tickets').click();

    // Assert
    const more = server.expectOne({
      method: 'GET',
      url: '/api/tickets?after=p2',
    });
    more.flush({tickets: [sign], next: null});
    await drained();
    expect(rowLinks()).toEqual([
      ['T-12', '/tickets/T-12'],
      ['T-7', '/tickets/T-7'],
      ['T-3', '/tickets/T-3'],
    ]);
    expect(buttons()).toContain('All tickets are shown');
    expect(buttons()).not.toContain('Show more tickets');
  });

  it('asks for the next page of one project’s tickets by the project and the place the server gave', async () => {
    // Arrange
    await open(
      {tickets: [till], next: 'p2'},
      projects,
      '/tickets?project=p_1',
      '/api/tickets?project=p_1'
    );

    // Act
    button('Show more tickets').click();

    // Assert
    const more = server.expectOne({
      method: 'GET',
      url: '/api/tickets?project=p_1&after=p2',
    });
    more.flush({tickets: [stock], next: null});
    await drained();
    expect(rowLinks()).toEqual([
      ['T-12', '/tickets/T-12'],
      ['T-7', '/tickets/T-7'],
    ]);
  });

  it('offers no "Show more tickets" button where the list is one page', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list, projects);

    // Assert
    expect(headings()).toEqual(['Tickets']);
    expect(buttons()).not.toContain('Show more tickets');
  });

  it('shows an administrator a "Make a ticket" form that takes a project, a title and a description', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open(tickets, projects);

    // Assert
    expect(sectionHeadings()).toContain('Make a ticket');
    expect(choices('Project')).toEqual(['Shop', 'Tools']);
    expect(field('Title').tagName).toBe('INPUT');
    expect(field('Title').value).toBe('');
    expect(field('Description').tagName).toBe('TEXTAREA');
    expect(field('Description').value).toBe('');
    expect(button('Make the ticket').type).toBe('submit');
  });

  it('shows a person one project names a "Make a ticket" form whose only project is theirs', async () => {
    // Arrange
    session = MEMBER;
    const theirs = {projects: [projectOf('p_2', 'Tools')]};

    // Act
    await open({tickets: [sign], next: null}, theirs);

    // Assert
    expect(sectionHeadings()).toContain('Make a ticket');
    expect(choices('Project')).toEqual(['Tools']);
    expect(button('Make the ticket').type).toBe('submit');
  });

  it('shows the reader the tickets and no form for making one, the search alone taking what is typed, asking the server for no project', async () => {
    // Arrange
    session = READER;

    // Act
    await open(tickets, null);

    // Assert
    expect(headings()).toEqual(['Tickets']);
    expect(rowLinks()).toEqual([
      ['T-12', '/tickets/T-12'],
      ['T-7', '/tickets/T-7'],
      ['T-3', '/tickets/T-3'],
    ]);
    expect(sectionHeadings()).not.toContain('Make a ticket');
    expect(page().querySelectorAll('form:not([role=search])')).toHaveLength(0);
    expect(fieldsOutsideTheSearch()).toEqual([]);
    expect(formsAndFields()).toEqual([
      'form search',
      'input q',
      'select state',
    ]);
    expect(buttons().filter(name => name !== 'Help')).toEqual(['Search']);
  });

  it('shows a person no project names no form for making a ticket, the search alone taking what is typed', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open({tickets: [], next: null}, {projects: []});

    // Assert
    expect(headings()).toEqual(['Tickets']);
    expect(sectionHeadings()).not.toContain('Make a ticket');
    expect(page().querySelectorAll('form:not([role=search])')).toHaveLength(0);
    expect(fieldsOutsideTheSearch()).toEqual([]);
    expect(formsAndFields()).toEqual([
      'form search',
      'input q',
      'select state',
    ]);
    expect(buttons().filter(name => name !== 'Help')).toEqual(['Search']);
  });

  it('makes a ticket in the project chosen with the title and the description typed, line break and all, then lists the tickets as the server now gives them', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    choose('Project', 'Tools');
    type('Title', 'Oil the hinges');
    type('Description', 'The back door squeaks.\nUse the thin oil.');

    // Act
    button('Make the ticket').click();

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(asked.request.body).toEqual({
      project: 'p_2',
      title: 'Oil the hinges',
      description: 'The back door squeaks.\nUse the thin oil.',
    });
    asked.flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [
        {
          ...listed('T-13', 'Oil the hinges', 'open', null),
          project: {id: 'p_2', name: 'Tools'},
        },
        till,
      ],
      next: null,
    });
    await drained();
    expect(rowCells()).toEqual([
      ['T-13', 'Oil the hinges', 'Open', 'No run yet', 'Nobody', 'Tools'],
      [
        'T-12',
        'Fix the till',
        'In progress',
        'No run yet',
        'ada@example.com',
        'Shop',
      ],
    ]);
    expect(statuses()).toEqual(['T-13 was made.']);
    expect(alerts()).toEqual([]);
    expect(field('Title').value).toBe('');
    expect(field('Description').value).toBe('');
  });

  it('makes a ticket in the first project listed where none other was chosen', async () => {
    // Arrange
    await open({tickets: [], next: null}, projects);
    type('Title', 'Sweep the yard');

    // Act
    button('Make the ticket').click();

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Sweep the yard',
      description: '',
    });
    asked.flush({key: 'T-1'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-1', 'Sweep the yard', 'open', null)],
      next: null,
    });
    await drained();
    expect(rowLinks()).toEqual([['T-1', '/tickets/T-1']]);
  });

  it.each([
    [
      'a title the page took and the server does not, with status 400',
      {status: 400, statusText: 'Bad Request'},
      'A ticket’s title has 1 to 200 characters, on one line.',
    ],
    [
      'a description the page took and the server does not, with status 400',
      {status: 400, statusText: 'Bad Request'},
      'A ticket’s description has at most 10,000 characters.',
    ],
    [
      'a ticket in a project that holds 5,000, with status 409',
      {status: 409, statusText: 'Conflict'},
      'This project already holds 5,000 tickets, the most it keeps.',
    ],
    [
      'a request larger than it reads, with status 413',
      {status: 413, statusText: 'Payload Too Large'},
      'A ticket is sent in at most 64 KiB.',
    ],
  ])(
    'says in the server’s words, in an alert in the form, why it refused %s, keeping the project chosen and what was typed, and listing no new ticket',
    async (_kind, status, reason) => {
      // Arrange
      await open({tickets: [till], next: null}, projects);
      choose('Project', 'Tools');
      type('Title', 'Oil the hinges');
      type('Description', 'The back door squeaks.\nUse the thin oil.');

      // Act
      button('Make the ticket').click();

      // Assert
      server.expectOne({method: 'POST', url: LIST}).flush({reason}, status);
      await drained();
      expect(alertsOfTheFormWith('Make the ticket')).toEqual([reason]);
      expect(alerts()).toEqual([reason]);
      expect(chosen('Project')).toBe('Tools');
      expect(field('Title').value).toBe('Oil the hinges');
      expect(field('Description').value).toBe(
        'The back door squeaks.\nUse the thin oil.'
      );
      expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
      expect(statuses()).toEqual([]);
    }
  );

  it('says "no longer in the project" after the address of an assignee the ticket’s project no longer names, and nothing after one it names', async () => {
    // Arrange
    const former = {
      ...listed('T-14', 'Mend the door', 'open', 'linus@example.com'),
      assigneeInProject: false,
    };

    // Act
    await open({tickets: [former, till], next: null}, projects);

    // Assert
    expect(rowCells()).toEqual([
      [
        'T-14',
        'Mend the door',
        'Open',
        'No run yet',
        'linus@example.com (no longer in the project)',
        'Shop',
      ],
      [
        'T-12',
        'Fix the till',
        'In progress',
        'No run yet',
        'ada@example.com',
        'Shop',
      ],
    ]);
  });

  it('says which project’s tickets it shows, by the project’s name, where the address names a project', async () => {
    // Arrange
    const ofTools = {tickets: [sign], next: null};

    // Act
    await open(
      ofTools,
      projects,
      '/tickets?project=p_2',
      '/api/tickets?project=p_2'
    );

    // Assert
    expect(paragraphs()).toEqual([
      'These are the tickets of the project Tools alone.',
    ]);
  });

  it('says that it shows the tickets of one project alone, and that none has been made in it, where the address names a project the page knows no name of', async () => {
    // Arrange
    session = READER;

    // Act
    await open(
      {tickets: [], next: null},
      null,
      '/tickets?project=p_2',
      '/api/tickets?project=p_2'
    );

    // Assert
    expect(paragraphs()).toEqual([
      'These are the tickets of one project alone.',
      'No ticket has been made in this project yet.',
    ]);
  });

  it('says "No ticket has been made yet." where the list is empty and the address names no project, and nothing of one project alone', async () => {
    // Arrange
    session = READER;

    // Act
    await open({tickets: [], next: null}, null);

    // Assert
    expect(paragraphs()).toEqual(['No ticket has been made yet.']);
    expect(page().querySelectorAll('table')).toHaveLength(0);
  });

  it('tells a person no project names, where the list is empty, that an administrator can add them to a project', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open({tickets: [], next: null}, {projects: []});

    // Assert
    expect(said()).toContain(
      'No ticket has been made yet. You are in no project yet. An administrator can add you to one.'
    );
  });

  it('tells an administrator of a server that holds no project, where the form would stand, to make a project first', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open({tickets: [], next: null}, {projects: []});

    // Assert
    expect(sectionHeadings()).not.toContain('Make a ticket');
    expect(page().querySelectorAll('form:not([role=search])')).toHaveLength(0);
    expect(fieldsOutsideTheSearch()).toEqual([]);
    expect(formsAndFields()).toEqual([
      'form search',
      'input q',
      'select state',
    ]);
    expect(said()).toContain(MAKE_A_PROJECT_FIRST);
    expect(said()).not.toContain('You are in no project yet.');
  });

  it.each([
    [
      'an administrator of a server that holds a project',
      ADMINISTRATOR,
      projects,
    ],
    ['a person no project names', MEMBER, {projects: []}],
  ])(
    'does not tell %s to make a project first',
    async (_who, signedIn, choice) => {
      // Arrange
      session = signedIn;

      // Act
      await open({tickets: [], next: null}, choice);

      // Assert
      expect(headings()).toEqual(['Tickets']);
      expect(said()).not.toContain(MAKE_A_PROJECT_FIRST);
    }
  );

  it('explains under Help what a ticket is, and when a run started with a ticket’s key is listed on it', async () => {
    // Arrange
    await open(tickets, projects);

    // Act
    button('Help').click();
    harness.detectChanges();

    // Assert
    const explained = [...page().querySelectorAll('clubhouse-page-help p')].map(
      found => found.textContent.replace(/\s+/g, ' ').trim()
    );
    expect(explained).toEqual([
      'A ticket is a piece of work written down in one project: a title, a description, a state and at most one assignee, the person it is given to. Its key is T- and a number.',
      'A run started with a ticket’s key is listed on the ticket once its record is received, where the ticket’s project lists the checkout’s repository and the ticket has fewer than 200 runs.',
    ]);
    expect(button('Help').getAttribute('aria-expanded')).toBe('true');
  });

  it('says why the list of tickets could not be loaded, and offers to try again', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);

    // Act
    list.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(headings()).toEqual(['Tickets']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(button('Try again').type).toBe('button');
    expect(rowLinks()).toEqual([]);
  });

  it('asks for the list of tickets again on "Try again", shows what the server then gives, and moves the focus to the page’s heading', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    list.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').focus();

    // Act
    button('Try again').click();

    // Assert
    const again = await askedFor(LIST);
    again.flush({tickets: [till], next: null});
    await drained();
    expect(alerts()).toEqual([]);
    expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
    expect(buttons()).not.toContain('Try again');
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('says, where the projects a ticket can be made in could not be loaded, that it is those that could not be, and still lists the tickets', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    list.flush({tickets: [till], next: null});
    const choice = await askedFor(PROJECTS);

    // Act
    choice.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([
      `The projects a ticket can be made in could not be loaded. ${OTHER_PROBLEM}`,
    ]);
    expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
    expect(sectionHeadings()).not.toContain('Make a ticket');
    expect(buttons().filter(name => name !== 'Help')).toEqual([
      'Search',
      'Load the projects again',
    ]);
  });

  it('asks for the projects again on "Load the projects again" beside that alert, then shows the form for a ticket and moves the focus to its heading', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    list.flush({tickets: [till], next: null});
    const choice = await askedFor(PROJECTS);
    choice.flush(null, SERVER_FAILED);
    await drained();
    button('Load the projects again').focus();

    // Act
    button('Load the projects again').click();

    // Assert
    const again = await askedFor(PROJECTS);
    again.flush(projects);
    await drained();
    server.expectNone({method: 'GET', url: LIST});
    expect(alerts()).toEqual([]);
    expect(sectionHeadings()).toContain('Make a ticket');
    expect(choices('Project')).toEqual(['Shop', 'Tools']);
    expect(buttons()).not.toContain('Load the projects again');
    expect(document.activeElement?.tagName).toBe('H2');
    expect(document.activeElement?.textContent.trim()).toBe('Make a ticket');
  });

  it('names the two buttons apart where the list of tickets and the projects both could not be loaded: "Try again" and "Load the projects again"', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    list.flush(null, SERVER_FAILED);

    // Act
    choice.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([
      OTHER_PROBLEM,
      `The projects a ticket can be made in could not be loaded. ${OTHER_PROBLEM}`,
    ]);
    expect(buttons().filter(name => name !== 'Help')).toEqual([
      'Search',
      'Try again',
      'Load the projects again',
    ]);
  });

  it('asks for the projects alone on "Load the projects again" where the list of tickets could not be loaded either, leaving what it says of the list', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    list.flush(null, SERVER_FAILED);
    choice.flush(null, SERVER_FAILED);
    await drained();
    button('Load the projects again').focus();

    // Act
    button('Load the projects again').click();

    // Assert
    const again = await askedFor(PROJECTS);
    again.flush(projects);
    await drained();
    server.expectNone({method: 'GET', url: LIST});
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttons().filter(name => name !== 'Help')).toEqual([
      'Search',
      'Try again',
      'Make the ticket',
    ]);
  });

  it('asks for the list of tickets alone on "Try again" where the projects could not be loaded either, leaving what it says of the projects', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    list.flush(null, SERVER_FAILED);
    choice.flush(null, SERVER_FAILED);
    await drained();

    // Act
    button('Try again').click();

    // Assert
    const again = await askedFor(LIST);
    again.flush({tickets: [till], next: null});
    await drained();
    server.expectNone({method: 'GET', url: PROJECTS});
    expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
    expect(alerts()).toEqual([
      `The projects a ticket can be made in could not be loaded. ${OTHER_PROBLEM}`,
    ]);
    expect(buttons().filter(name => name !== 'Help')).toEqual([
      'Search',
      'Load the projects again',
    ]);
  });

  it('sends a title with a tab at its end as typed, for the server to refuse, taking away the spaces alone', async () => {
    // Arrange
    const reason = 'A ticket’s title has 1 to 200 characters, on one line.';
    await open({tickets: [], next: null}, projects);
    type('Title', '  Oil the hinges\t ');

    // Act
    button('Make the ticket').click();

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges\t',
      description: '',
    });
    asked.flush({reason}, {status: 400, statusText: 'Bad Request'});
    await drained();
    expect(alerts()).toEqual([reason]);
  });

  it('keeps what was typed in the title and the description while the ticket was being made, where the server then makes it', async () => {
    // Arrange
    await open({tickets: [], next: null}, projects);
    type('Title', 'Oil the hinges');
    type('Description', 'The back door squeaks.');
    button('Make the ticket').click();
    const asked = server.expectOne({method: 'POST', url: LIST});
    type('Title', 'Sweep the yard');
    type('Description', 'Before the delivery.');

    // Act
    asked.flush({key: 'T-13'});

    // Assert
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null)],
      next: null,
    });
    await drained();
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: 'The back door squeaks.',
    });
    expect(statuses()).toEqual(['T-13 was made.']);
    expect(field('Title').value).toBe('Sweep the yard');
    expect(field('Description').value).toBe('Before the delivery.');
  });

  it('empties the description that still holds what was sent and keeps a title typed while the ticket was being made', async () => {
    // Arrange
    await open({tickets: [], next: null}, projects);
    type('Title', 'Oil the hinges');
    type('Description', 'The back door squeaks.');
    button('Make the ticket').click();
    const asked = server.expectOne({method: 'POST', url: LIST});
    type('Title', 'Sweep the yard');

    // Act
    asked.flush({key: 'T-13'});

    // Assert
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null)],
      next: null,
    });
    await drained();
    expect(field('Title').value).toBe('Sweep the yard');
    expect(field('Description').value).toBe('');
  });

  it('says why a further page of tickets could not be loaded, keeps the tickets shown, and offers "Show more tickets" again', async () => {
    // Arrange
    await open({tickets: [till, stock], next: 'p2'}, projects);

    // Act
    button('Show more tickets').click();

    // Assert
    server
      .expectOne({method: 'GET', url: '/api/tickets?after=p2'})
      .flush(null, SERVER_FAILED);
    await drained();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(rowLinks()).toEqual([
      ['T-12', '/tickets/T-12'],
      ['T-7', '/tickets/T-7'],
    ]);
    expect(button('Show more tickets').type).toBe('button');
  });

  it('shows six lines of a description in its field', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list, projects);

    // Assert
    const description = field('Description');
    expect(description instanceof HTMLTextAreaElement && description.rows).toBe(
      6
    );
  });

  it('starts the form on the project the address names, and makes the ticket in it', async () => {
    // Arrange
    await open(
      {tickets: [sign], next: null},
      projects,
      '/tickets?project=p_2',
      '/api/tickets?project=p_2'
    );
    const startedOn = chosen('Project');
    type('Title', 'Oil the hinges');

    // Act
    button('Make the ticket').click();

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(startedOn).toBe('Tools');
    expect(asked.request.body).toEqual({
      project: 'p_2',
      title: 'Oil the hinges',
      description: '',
    });
    asked.flush({key: 'T-13'});
    const again = await askedFor('/api/tickets?project=p_2');
    again.flush({tickets: [sign], next: null});
    await drained();
    expect(statuses()).toEqual(['T-13 was made.']);
  });

  it.each([
    ['no title', ''],
    ['a title of spaces alone', '   '],
    ['a title of 201 characters', 'a'.repeat(201)],
    ['a title of 201 characters outside the basic plane', FACE.repeat(201)],
  ])(
    'refuses %s itself, in an alert in the form, sending nothing and keeping what was typed',
    async (_kind, title) => {
      // Arrange
      await open({tickets: [till], next: null}, projects);
      type('Title', title);
      type('Description', 'The back door squeaks.');

      // Act
      button('Make the ticket').click();

      // Assert
      await drained();
      server.expectNone({method: 'POST', url: LIST});
      expect(alertsOfTheFormWith('Make the ticket')).toEqual([
        'A title has 1 to 200 characters, on one line.',
      ]);
      expect(field('Title').value).toBe(title);
      expect(field('Description').value).toBe('The back door squeaks.');
      expect(statuses()).toEqual([]);
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'refuses a description of 10,001 %s itself, in an alert in the form, sending nothing and keeping what was typed',
    async (_kind, character) => {
      // Arrange
      const description = character.repeat(10_001);
      await open({tickets: [till], next: null}, projects);
      type('Title', 'Oil the hinges');
      type('Description', description);

      // Act
      button('Make the ticket').click();

      // Assert
      await drained();
      server.expectNone({method: 'POST', url: LIST});
      expect(alertsOfTheFormWith('Make the ticket')).toEqual([
        'A description has at most 10,000 characters.',
      ]);
      expect(field('Title').value).toBe('Oil the hinges');
      expect(field('Description').value).toBe(description);
      expect(statuses()).toEqual([]);
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'sends a title of 200 and a description of 10,000 %s, the most a ticket has, counted as the server counts them',
    async (_kind, character) => {
      // Arrange
      const title = character.repeat(200);
      const description = character.repeat(10_000);
      await open({tickets: [], next: null}, projects);
      type('Title', title);
      type('Description', description);

      // Act
      button('Make the ticket').click();

      // Assert
      await drawnWhileWaiting();
      expect(alerts()).toEqual([]);
      const asked = server.expectOne({method: 'POST', url: LIST});
      expect(asked.request.body).toEqual({project: 'p_1', title, description});
      asked.flush({key: 'T-1'});
      const again = await askedFor(LIST);
      again.flush({tickets: [], next: null});
      await drained();
      expect(statuses()).toEqual(['T-1 was made.']);
    }
  );

  it('sends one request where "Make the ticket" is pressed again while the first is on its way, and shows the button as disabled meanwhile', async () => {
    // Arrange
    await open({tickets: [], next: null}, projects);
    type('Title', 'Sweep the yard');
    button('Make the ticket').click();
    harness.detectChanges();
    const disabledMeanwhile =
      button('Make the ticket').getAttribute('aria-disabled');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    const asked = server.match({method: 'POST', url: LIST});
    expect(asked).toHaveLength(1);
    expect(disabledMeanwhile).toBe('true');
    asked[0]?.flush({key: 'T-1'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-1', 'Sweep the yard', 'open', null)],
      next: null,
    });
    await drained();
    expect(rowLinks()).toEqual([['T-1', '/tickets/T-1']]);
    expect(button('Make the ticket').getAttribute('aria-disabled')).not.toBe(
      'true'
    );
  });

  it('says the ticket was made beside why the list could not be loaded again, where only loading the list again failed', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    server.expectOne({method: 'POST', url: LIST}).flush({key: 'T-13'});
    const again = await askedFor(LIST);

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(statuses()).toEqual(['T-13 was made.']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(button('Try again').type).toBe('button');
  });

  it('asks for no further page on "Show more tickets" while the list loads again after a ticket was made, so that the ticket made is listed', async () => {
    // Arrange
    await open({tickets: [till], next: 'p2'}, projects);
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    server.expectOne({method: 'POST', url: LIST}).flush({key: 'T-13'});
    const again = await askedFor(LIST);
    harness.detectChanges();

    // Act
    button('Show more tickets').click();

    // Assert
    await drawnWhileWaiting();
    server.expectNone({method: 'GET', url: '/api/tickets?after=p2'});
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    expect(rowLinks()).toEqual([
      ['T-13', '/tickets/T-13'],
      ['T-12', '/tickets/T-12'],
    ]);
    expect(statuses()).toEqual(['T-13 was made.']);
    expect(alerts()).toEqual([]);
  });

  it('gives the focus to the page’s heading where the projects come after "Load the projects again" and no form follows, the server holding no project', async () => {
    // Arrange
    session = ADMINISTRATOR;
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    list.flush({tickets: [], next: null});
    const choice = await askedFor(PROJECTS);
    choice.flush(null, SERVER_FAILED);
    await drained();

    // Act
    button('Load the projects again').click();

    // Assert
    const again = await askedFor(PROJECTS);
    again.flush({projects: []});
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(alerts()).toEqual([]);
    expect(sectionHeadings()).not.toContain('Make a ticket');
    expect(buttons()).not.toContain('Load the projects again');
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('gives the focus to the heading "Make a ticket" where a second "Load the projects again" brings the projects after the first had failed', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    list.flush({tickets: [till], next: null});
    const choice = await askedFor(PROJECTS);
    choice.flush(null, SERVER_FAILED);
    await drained();
    button('Load the projects again').click();
    const failing = await askedFor(PROJECTS);
    failing.flush(null, SERVER_FAILED);
    await drained();
    const saidOnceItFailedAgain = alerts();

    // Act
    button('Load the projects again').click();

    // Assert
    const again = await askedFor(PROJECTS);
    again.flush(projects);
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(saidOnceItFailedAgain).toEqual([
      `The projects a ticket can be made in could not be loaded. ${OTHER_PROBLEM}`,
    ]);
    expect(alerts()).toEqual([]);
    expect(document.activeElement?.tagName).toBe('H2');
    expect(document.activeElement?.textContent.trim()).toBe('Make a ticket');
  });

  it('leaves the focus on the link of a ticket, put there while the projects were asked for again, once the projects come after "Load the projects again"', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    list.flush({tickets: [till], next: null});
    const choice = await askedFor(PROJECTS);
    choice.flush(null, SERVER_FAILED);
    await drained();
    const pressed = button('Load the projects again');
    pressed.focus();
    pressed.click();
    const again = await askedFor(PROJECTS);
    await drawnWhileWaiting();
    const link = page().querySelector<HTMLAnchorElement>(
      'a[href="/tickets/T-12"]'
    );
    link?.focus();

    // Act
    again.flush(projects);

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(link).not.toBeNull();
    expect(sectionHeadings()).toContain('Make a ticket');
    expect(document.activeElement).toBe(link);
  });

  it('leaves the focus on the button "Help", put there while the list of tickets was asked for again, once the list comes after "Try again"', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    list.flush(null, SERVER_FAILED);
    await drained();
    const pressed = button('Try again');
    pressed.focus();
    pressed.click();
    const again = await askedFor(LIST);
    await drawnWhileWaiting();
    button('Help').focus();

    // Act
    again.flush({tickets: [till], next: null});

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
    expect(document.activeElement).toBe(button('Help'));
  });

  it('reads the list of tickets again once its first read has come, where a ticket was made while that read was on its way, and shows the ticket made', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const first = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    await drawnWhileWaiting();
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    const made = server.expectOne({method: 'POST', url: LIST});
    made.flush({key: 'T-13'});
    await drawnWhileWaiting();
    await drawnWhileWaiting();
    server.expectNone({method: 'GET', url: LIST});

    // Act
    first.flush({tickets: [till], next: null});

    // Assert
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    expect(rowLinks()).toEqual([
      ['T-13', '/tickets/T-13'],
      ['T-12', '/tickets/T-12'],
    ]);
    expect(statuses()).toEqual(['T-13 was made.']);
    expect(alerts()).toEqual([]);
  });

  it('reads the list of tickets again once the read after a first ticket made has come, where a second ticket was made while that read was on its way, and shows both', async () => {
    // Arrange
    await open({tickets: [], next: null}, projects);
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    const firstMade = server.expectOne({method: 'POST', url: LIST});
    firstMade.flush({key: 'T-13'});
    const afterTheFirst = await askedFor(LIST);
    await drawnWhileWaiting();
    type('Title', 'Sweep the yard');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    const secondMade = server.expectOne({method: 'POST', url: LIST});
    secondMade.flush({key: 'T-14'});
    await drawnWhileWaiting();
    await drawnWhileWaiting();
    server.expectNone({method: 'GET', url: LIST});

    // Act
    afterTheFirst.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null)],
      next: null,
    });

    // Assert
    const again = await askedFor(LIST);
    again.flush({
      tickets: [
        listed('T-14', 'Sweep the yard', 'open', null),
        listed('T-13', 'Oil the hinges', 'open', null),
      ],
      next: null,
    });
    await drained();
    expect(secondMade.request.body).toEqual({
      project: 'p_1',
      title: 'Sweep the yard',
      description: '',
    });
    expect(rowLinks()).toEqual([
      ['T-14', '/tickets/T-14'],
      ['T-13', '/tickets/T-13'],
    ]);
    expect(statuses()).toEqual(['T-14 was made.']);
    expect(alerts()).toEqual([]);
  });

  it('reads the list of tickets once, and not again when that read has come, where a ticket is made while no read of the list is on its way', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    const made = server.expectOne({method: 'POST', url: LIST});
    made.flush({key: 'T-13'});
    const again = await askedFor(LIST);

    // Act
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    server.expectNone({method: 'GET', url: LIST});
    expect(rowLinks()).toEqual([
      ['T-13', '/tickets/T-13'],
      ['T-12', '/tickets/T-12'],
    ]);
  });

  it('reads the list of tickets once more, and shows what that gives, where a ticket was made while the first read was on its way and that read then failed', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const first = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    await drawnWhileWaiting();
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    const made = server.expectOne({method: 'POST', url: LIST});
    made.flush({key: 'T-13'});
    await drawnWhileWaiting();

    // Act
    first.flush(null, SERVER_FAILED);

    // Assert
    const again = await askedFor(LIST);
    await drawnWhileWaiting();
    server.expectNone({method: 'GET', url: LIST});
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    server.expectNone({method: 'GET', url: LIST});
    expect(rowLinks()).toEqual([
      ['T-13', '/tickets/T-13'],
      ['T-12', '/tickets/T-12'],
    ]);
    expect(statuses()).toEqual(['T-13 was made.']);
    expect(alerts()).toEqual([]);
  });

  it('reads the list of the project the address then names once, and no list again, where a ticket was made while the first read of every ticket was on its way', async () => {
    // Arrange
    const OF_TOOLS = '/api/tickets?project=p_2';
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    await drawnWhileWaiting();
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    const made = server.expectOne({method: 'POST', url: LIST});
    made.flush({key: 'T-13'});
    await drawnWhileWaiting();

    // Act
    await harness.navigateByUrl('/tickets?project=p_2');

    // Assert
    const ofTools = await askedFor(OF_TOOLS);
    await drawnWhileWaiting();
    server.expectNone({method: 'GET', url: LIST});
    server.expectNone({method: 'GET', url: OF_TOOLS});
    ofTools.flush({tickets: [sign], next: null});
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    server.expectNone({method: 'GET', url: LIST});
    server.expectNone({method: 'GET', url: OF_TOOLS});
    expect(rowLinks()).toEqual([['T-3', '/tickets/T-3']]);
  });

  it('shows every ticket, asking for those of no one project, where the address names a project with no characters', async () => {
    // Arrange
    const everyTicket = LIST;

    // Act
    await open(tickets, projects, '/tickets?project=', everyTicket);

    // Assert
    expect(rowLinks().map(([key]) => key)).toEqual(['T-12', 'T-7', 'T-3']);
    expect(paragraphs()).not.toContain(
      'These are the tickets of one project alone.'
    );
  });

  it('names the one project whose tickets it shows from the projects a ticket can be made in, where that project has no ticket', async () => {
    // Arrange
    const none = {tickets: [], next: null};

    // Act
    await open(
      none,
      projects,
      '/tickets?project=p_2',
      '/api/tickets?project=p_2'
    );

    // Assert
    expect(paragraphs()).toContain(
      'These are the tickets of the project Tools alone.'
    );
  });

  it('names the one project whose tickets it shows from its tickets, where the page of a reader asks for no projects', async () => {
    // Arrange
    session = READER;

    // Act
    await open(
      {tickets: [sign], next: null},
      null,
      '/tickets?project=p_2',
      '/api/tickets?project=p_2'
    );

    // Assert
    expect(paragraphs()).toContain(
      'These are the tickets of the project Tools alone.'
    );
  });

  it('says no longer why a further page of tickets could not be loaded once the list is read again after a ticket was made', async () => {
    // Arrange
    await open({tickets: [till], next: 'p2'}, projects);
    button('Show more tickets').click();
    server
      .expectOne({method: 'GET', url: '/api/tickets?after=p2'})
      .flush(null, SERVER_FAILED);
    await drained();
    const saidBefore = alerts();
    type('Title', 'Oil the hinges');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    server.expectOne({method: 'POST', url: LIST}).flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: 'p2',
    });
    await drained();
    expect(saidBefore).toEqual([OTHER_PROBLEM]);
    expect(alerts()).toEqual([]);
    expect(statuses()).toEqual(['T-13 was made.']);
  });

  it('says no longer why the last ticket was not made while the next is being made', async () => {
    // Arrange
    const reason = 'This project is closed.';
    await open({tickets: [till], next: null}, projects);
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({reason}, {status: 409, statusText: 'Conflict'});
    await drained();
    const saidBefore = alerts();

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    const asked = server.expectOne({method: 'POST', url: LIST});
    const saidMeanwhile = alerts();
    asked.flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    expect(saidBefore).toEqual([reason]);
    expect(saidMeanwhile).toEqual([]);
    expect(alerts()).toEqual([]);
  });

  it('says no longer that the last ticket was made once the next is refused', async () => {
    // Arrange
    const reason = 'This project is closed.';
    await open({tickets: [till], next: null}, projects);
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    server.expectOne({method: 'POST', url: LIST}).flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    const saidBefore = statuses();
    type('Title', 'Sweep the yard');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({reason}, {status: 409, statusText: 'Conflict'});
    await drained();
    expect(saidBefore).toEqual(['T-13 was made.']);
    expect(statuses()).toEqual([]);
    expect(alerts()).toEqual([reason]);
  });

  it('makes the ticket in the project picked in the form, where the address names another', async () => {
    // Arrange
    await open(
      {tickets: [sign], next: null},
      projects,
      '/tickets?project=p_2',
      '/api/tickets?project=p_2'
    );
    const startedOn = chosen('Project');
    choose('Project', 'Shop');
    type('Title', 'Oil the hinges');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(startedOn).toBe('Tools');
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: '',
    });
    asked.flush({key: 'T-13'});
    const again = await askedFor('/api/tickets?project=p_2');
    again.flush({tickets: [sign], next: null});
    await drained();
    expect(chosen('Project')).toBe('Shop');
  });

  it('adds no further page that comes after the address has gone to the tickets of one project', async () => {
    // Arrange
    await open({tickets: [till], next: 'p2'}, projects);
    button('Show more tickets').click();
    const more = server.expectOne({
      method: 'GET',
      url: '/api/tickets?after=p2',
    });
    await harness.navigateByUrl('/tickets?project=p_2');
    const ofTools = await askedFor('/api/tickets?project=p_2');
    ofTools.flush({tickets: [sign], next: null});
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

    // Act
    more.flush({tickets: [stock], next: null});

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(rowLinks()).toEqual([['T-3', '/tickets/T-3']]);
    expect(alerts()).toEqual([]);
  });

  it('titles the browser’s tab "Tickets – Clubhouse"', async () => {
    // Arrange
    session = READER;

    // Act
    await open(tickets, null);

    // Assert
    expect(document.title).toBe('Tickets – Clubhouse');
  });

  it('starts the form on the first project, and makes the ticket in it, where the address names a project that is not among those a ticket can be made in', async () => {
    // Arrange
    await open(
      {tickets: [], next: null},
      projects,
      '/tickets?project=p_9',
      '/api/tickets?project=p_9'
    );
    const startedOn = chosen('Project');
    type('Title', 'Oil the hinges');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(startedOn).toBe('Shop');
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: '',
    });
    asked.flush({key: 'T-13'});
    const again = await askedFor('/api/tickets?project=p_9');
    again.flush({tickets: [], next: null});
    await drained();
  });

  it('says "Loading the tickets…" as a status until the list has come', async () => {
    // Arrange
    session = READER;
    await TestBed.inject(ClubhouseApi).session();

    // Act
    await harness.navigateByUrl('/tickets');

    // Assert
    const list = await askedFor(LIST);
    await drawnWhileWaiting();
    const saidMeanwhile = statuses();
    list.flush(tickets);
    await drained();
    expect(saidMeanwhile).toEqual(['Loading the tickets…']);
    expect(statuses()).toEqual([]);
  });

  it('sets the table of tickets in a box named "Tickets" that Tab reaches, so that it can be scrolled sideways by keyboard', async () => {
    // Arrange
    session = READER;

    // Act
    await open(tickets, null);

    // Assert
    expect(
      [...page().querySelectorAll('table')].map(table => {
        const box = table.parentElement;
        return [
          box?.getAttribute('role'),
          box?.getAttribute('aria-label'),
          box?.tabIndex,
        ];
      })
    ).toEqual([['region', 'Tickets', 0]]);
  });

  it('heads each cell of a ticket on a narrow screen with the header of its column', async () => {
    // Arrange
    session = READER;
    await open(tickets, null);

    // Act
    const headed = [...page().querySelectorAll('tbody tr')].map(row =>
      [...row.querySelectorAll('td')].map(cell =>
        cell.getAttribute('data-label')
      )
    );

    // Assert
    expect(columnHeaders()).toEqual([
      'Key',
      'Title',
      'State',
      'Latest run',
      'Assignee',
      'Project',
    ]);
    expect(headed).toEqual([columnHeaders(), columnHeaders(), columnHeaders()]);
  });

  it('keeps the roles of a table, of its groups of rows, its rows, its headers and its cells, which the layout as cards would take from it, and scopes each header to its column', async () => {
    // Arrange
    session = READER;

    // Act
    await open({tickets: [till], next: null}, null);

    // Assert
    const table = page().querySelector('table');
    expect(table?.getAttribute('role')).toBe('table');
    expect(
      [...(table?.querySelectorAll('thead, tbody') ?? [])].map(group =>
        group.getAttribute('role')
      )
    ).toEqual(['rowgroup', 'rowgroup']);
    expect(
      [...(table?.querySelectorAll('tr') ?? [])].map(row =>
        row.getAttribute('role')
      )
    ).toEqual(['row', 'row']);
    expect(
      [...(table?.querySelectorAll('th') ?? [])].map(header => [
        header.getAttribute('role'),
        header.getAttribute('scope'),
      ])
    ).toEqual([
      ['columnheader', 'col'],
      ['columnheader', 'col'],
      ['columnheader', 'col'],
      ['columnheader', 'col'],
      ['columnheader', 'col'],
      ['columnheader', 'col'],
    ]);
    expect(
      [...(table?.querySelectorAll('td') ?? [])].map(cell =>
        cell.getAttribute('role')
      )
    ).toEqual(['cell', 'cell', 'cell', 'cell', 'cell', 'cell']);
  });

  it('draws the table of tickets as the viewer’s rows in the viewer’s box for a table, and a ticket’s key as an identifier', async () => {
    // Arrange
    session = READER;

    // Act
    await open({tickets: [till], next: null}, null);

    // Assert
    const table = page().querySelector('table');
    expect([...(table?.classList ?? [])]).toEqual(['rows']);
    expect([...(table?.parentElement?.classList ?? [])]).toEqual([
      'table-area',
    ]);
    expect(
      [...page().querySelectorAll('tbody .identifier')].map(found =>
        found.textContent.trim()
      )
    ).toEqual(['T-12']);
  });

  it('says "Loading…" on the button for more tickets, marked as not available, while a further page is on its way', async () => {
    // Arrange
    await open({tickets: [till], next: 'p2'}, projects);

    // Act
    button('Show more tickets').click();

    // Assert
    const more = server.expectOne({
      method: 'GET',
      url: '/api/tickets?after=p2',
    });
    await drawnWhileWaiting();
    const saidMeanwhile = buttons().filter(name => name !== 'Help');
    const marked = button('Loading…').getAttribute('aria-disabled');
    more.flush({tickets: [stock], next: null});
    await drained();
    expect(saidMeanwhile).toEqual(['Search', 'Loading…', 'Make the ticket']);
    expect(marked).toBe('true');
    expect(buttons()).toContain('All tickets are shown');
  });

  it('makes "Load the projects again" a plain button', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    list.flush({tickets: [till], next: null});
    const choice = await askedFor(PROJECTS);

    // Act
    choice.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(button('Load the projects again').type).toBe('button');
  });

  it('names the chooser and each field of the form for the browser, requires the project and the title, and lets the browser offer no earlier titles', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);

    // Act
    const controls = [
      chooser('Project'),
      field('Title'),
      field('Description'),
    ].map(control => [
      control.name,
      control.required,
      control.getAttribute('autocomplete'),
    ]);

    // Assert
    expect(controls).toEqual([
      ['project', true, null],
      ['title', true, 'off'],
      ['description', false, null],
    ]);
  });

  it('keeps the browser from sending the form for a ticket itself, and asks for the ticket once', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', 'Oil the hinges');
    const sent = new Event('submit', {bubbles: true, cancelable: true});

    // Act
    button('Make the ticket').form?.dispatchEvent(sent);

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    asked.flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    expect(sent.defaultPrevented).toBe(true);
    expect(statuses()).toEqual(['T-13 was made.']);
  });

  it('keeps the browser from sending the form for a ticket itself where the page refuses the title', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    const sent = new Event('submit', {bubbles: true, cancelable: true});

    // Act
    button('Make the ticket').form?.dispatchEvent(sent);

    // Assert
    await drained();
    server.expectNone({method: 'POST', url: LIST});
    expect(sent.defaultPrevented).toBe(true);
    expect(alertsOfTheFormWith('Make the ticket')).toEqual([
      'A title has 1 to 200 characters, on one line.',
    ]);
  });

  it('says why a further page of tickets could not be loaded beside "Show more tickets", and not in the form for a ticket', async () => {
    // Arrange
    await open({tickets: [till, stock], next: 'p2'}, projects);

    // Act
    button('Show more tickets').click();

    // Assert
    server
      .expectOne({method: 'GET', url: '/api/tickets?after=p2'})
      .flush(null, SERVER_FAILED);
    await drained();
    const beside = [
      ...(page()
        .querySelector('clubhouse-show-more')
        ?.querySelectorAll('[role=alert]') ?? []),
    ].map(found => found.textContent.replace(/\s+/g, ' ').trim());
    expect(beside).toEqual([OTHER_PROBLEM]);
    expect(alertsOfTheFormWith('Make the ticket')).toEqual([]);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });

  it('reads the list of tickets again once its first read has come, where a ticket was made in a project picked in the form while that read was on its way', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const first = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    await drawnWhileWaiting();
    choose('Project', 'Tools');
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    const made = server.expectOne({method: 'POST', url: LIST});
    made.flush({key: 'T-13'});
    await drawnWhileWaiting();
    await drawnWhileWaiting();

    // Act
    first.flush({tickets: [till], next: null});

    // Assert
    const again = await askedFor(LIST);
    again.flush({
      tickets: [
        {
          ...listed('T-13', 'Oil the hinges', 'open', null),
          project: {id: 'p_2', name: 'Tools'},
        },
        till,
      ],
      next: null,
    });
    await drained();
    expect(made.request.body).toEqual({
      project: 'p_2',
      title: 'Oil the hinges',
      description: '',
    });
    expect(rowLinks()).toEqual([
      ['T-13', '/tickets/T-13'],
      ['T-12', '/tickets/T-12'],
    ]);
  });

  it('gives the focus to nothing when the list comes after a ticket was made, where the list asked for again on "Try again" had failed', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    list.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').click();
    const again = await askedFor(LIST);
    again.flush(null, SERVER_FAILED);
    await drained();
    type('Title', 'Oil the hinges');

    // Act
    button('Make the ticket').click();
    await drawnWhileWaiting();
    server.expectOne({method: 'POST', url: LIST}).flush({key: 'T-13'});
    const afterwards = await askedFor(LIST);
    afterwards.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null)],
      next: null,
    });

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(rowLinks()).toEqual([['T-13', '/tickets/T-13']]);
    expect(document.activeElement).toBe(document.body);
  });

  it('adds no further page that comes after a ticket was made, so that the list read again is shown with the ticket made', async () => {
    // Arrange
    await open({tickets: [till], next: 'p2'}, projects);
    button('Show more tickets').click();
    const more = server.expectOne({
      method: 'GET',
      url: '/api/tickets?after=p2',
    });
    type('Title', 'Oil the hinges');
    button('Make the ticket').click();
    await drawnWhileWaiting();
    server.expectOne({method: 'POST', url: LIST}).flush({key: 'T-13'});
    const again = await askedFor(LIST);

    // Act
    more.flush({tickets: [stock], next: null});
    await drawnWhileWaiting();

    // Assert
    expect(again.cancelled).toBe(false);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: 'p2',
    });
    await drained();
    expect(rowLinks()).toEqual([
      ['T-13', '/tickets/T-13'],
      ['T-12', '/tickets/T-12'],
    ]);
    expect(alerts()).toEqual([]);
  });

  it('empties the title once the ticket is made, where spaces were typed around it', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', '  Oil the hinges  ');

    // Act
    button('Make the ticket').click();

    // Assert
    const asked = server.expectOne({method: 'POST', url: LIST});
    asked.flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: '',
    });
    expect(field('Title').value).toBe('');
  });

  it('can be used by keyboard, the search, the table of tickets and the form for a ticket shown', async () => {
    // Arrange
    await open(tickets, projects);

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
    expect(
      controls
        .map(control => control.tagName)
        .filter(tag => tag !== 'A' && tag !== 'BUTTON' && tag !== 'DIV')
    ).toEqual(['INPUT', 'SELECT', 'SELECT', 'INPUT', 'TEXTAREA']);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('shows above the tickets a search named "Tickets": a field "Search by title or key", a chooser "State" of any state and of each state, a button "Search" and a link "See as a board"', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list, projects);

    // Assert
    const search = page().querySelector('form[role=search]');
    const sought = field('Search by title or key');
    expect(search?.getAttribute('aria-label')).toBe('Tickets');
    expect([sought.type, sought.name, sought.value, sought.form]).toEqual([
      'search',
      'q',
      '',
      search,
    ]);
    expect(choices('State')).toEqual([
      'Any state',
      'Open',
      'In progress',
      'Done',
    ]);
    expect(chosen('State')).toBe('Any state');
    expect(chooser('State').form).toBe(search);
    expect([button('Search').type, button('Search').form]).toEqual([
      'submit',
      search,
    ]);
    expect(searchLinks()).toEqual([['See as a board', '/board']]);
    expect(
      [...page().querySelectorAll('form[role=search], table')].map(
        found => found.tagName
      )
    ).toEqual(['FORM', 'TABLE']);
  });

  it('leads "See as a board" to the board of the one project whose tickets the page shows, where the address names a project', async () => {
    // Arrange
    const ofTools = {tickets: [sign], next: null};

    // Act
    await open(
      ofTools,
      projects,
      '/tickets?project=p_2',
      '/api/tickets?project=p_2'
    );

    // Assert
    expect(searchLinks()).toEqual([['See as a board', '/board?project=p_2']]);
  });

  it('shows a ticket’s latest run by its id, linking to the run’s page, with how the run stands, and "No run yet" for a ticket with none', async () => {
    // Arrange
    const worked = {...till, latestRun: runOn('r_2', 'c1', 'failed')};

    // Act
    await open({tickets: [worked, stock], next: null}, projects);

    // Assert
    expect(rowCells()).toEqual([
      [
        'T-12',
        'Fix the till',
        'In progress',
        'r_2 failed',
        'ada@example.com',
        'Shop',
      ],
      ['T-7', 'Count the stock', 'Open', 'No run yet', 'Nobody', 'Shop'],
    ]);
    expect(rowLinks()).toEqual([
      ['T-12', '/tickets/T-12'],
      ['r_2', '/checkouts/c1/runs/r_2'],
      ['T-7', '/tickets/T-7'],
    ]);
  });

  it('asks the server for the tickets whose title or key holds what was typed, without the spaces around it, once the search is sent, and shows those', async () => {
    // Arrange
    await open(tickets, projects);
    type('Search by title or key', '  till ');

    // Act
    button('Search').click();

    // Assert
    const asked = await askedFor('/api/tickets?q=till');
    asked.flush({tickets: [till], next: null});
    await drained();
    expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
    expect(alerts()).toEqual([]);
  });

  it('asks the server for the tickets in a state as soon as the state is chosen, and shows those', async () => {
    // Arrange
    await open(tickets, projects);

    // Act
    choose('State', 'In progress');

    // Assert
    const asked = await askedFor('/api/tickets?state=in%20progress');
    asked.flush({tickets: [till], next: null});
    await drained();
    expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
    expect(chosen('State')).toBe('In progress');
  });

  it('asks for the state chosen and what was searched together, where a search is sent after a state was chosen', async () => {
    // Arrange
    await open(tickets, projects);
    choose('State', 'Done');
    const inState = await askedFor('/api/tickets?state=done');
    inState.flush({tickets: [sign], next: null});
    await drained();
    type('Search by title or key', 'sign');

    // Act
    button('Search').click();

    // Assert
    const asked = await askedFor('/api/tickets?state=done&q=sign');
    asked.flush({tickets: [sign], next: null});
    await drained();
    expect(rowLinks()).toEqual([['T-3', '/tickets/T-3']]);
  });

  it('asks for what was searched and the state chosen together, where a state is chosen after a search was sent', async () => {
    // Arrange
    await open(tickets, projects);
    type('Search by title or key', 'stock');
    button('Search').click();
    const sought = await askedFor('/api/tickets?q=stock');
    sought.flush({tickets: [stock], next: null});
    await drained();

    // Act
    choose('State', 'Open');

    // Assert
    const asked = await askedFor('/api/tickets?state=open&q=stock');
    asked.flush({tickets: [stock], next: null});
    await drained();
    expect(rowLinks()).toEqual([['T-7', '/tickets/T-7']]);
  });

  it.each([
    ['emptied', ''],
    ['left with spaces alone', '   '],
  ])(
    'asks for the state chosen alone once the search is %s and sent',
    async (_how, typed) => {
      // Arrange
      await open(tickets, projects);
      choose('State', 'Open');
      const inState = await askedFor('/api/tickets?state=open');
      inState.flush({tickets: [stock], next: null});
      await drained();
      type('Search by title or key', 'stock');
      button('Search').click();
      const both = await askedFor('/api/tickets?state=open&q=stock');
      both.flush({tickets: [stock], next: null});
      await drained();
      type('Search by title or key', typed);

      // Act
      button('Search').click();

      // Assert
      const asked = await askedFor('/api/tickets?state=open');
      asked.flush({tickets: [stock], next: null});
      await drained();
      expect(rowLinks()).toEqual([['T-7', '/tickets/T-7']]);
    }
  );

  it('asks for what was searched alone once "Any state" is chosen in place of a state', async () => {
    // Arrange
    await open(tickets, projects);
    type('Search by title or key', 'the');
    button('Search').click();
    const sought = await askedFor('/api/tickets?q=the');
    sought.flush(tickets);
    await drained();
    choose('State', 'Done');
    const both = await askedFor('/api/tickets?state=done&q=the');
    both.flush({tickets: [sign], next: null});
    await drained();

    // Act
    choose('State', 'Any state');

    // Assert
    const asked = await askedFor('/api/tickets?q=the');
    asked.flush(tickets);
    await drained();
    expect(rowLinks()).toEqual([
      ['T-12', '/tickets/T-12'],
      ['T-7', '/tickets/T-7'],
      ['T-3', '/tickets/T-3'],
    ]);
  });

  it('asks for every ticket again, naming no state and no search, once "Any state" is chosen where nothing is searched', async () => {
    // Arrange
    await open(tickets, projects);
    choose('State', 'Done');
    const inState = await askedFor('/api/tickets?state=done');
    inState.flush({tickets: [sign], next: null});
    await drained();

    // Act
    choose('State', 'Any state');

    // Assert
    const asked = await askedFor(LIST);
    asked.flush(tickets);
    await drained();
    expect(rowLinks()).toEqual([
      ['T-12', '/tickets/T-12'],
      ['T-7', '/tickets/T-7'],
      ['T-3', '/tickets/T-3'],
    ]);
  });

  it('asks for the tickets searched for of the one project the address names', async () => {
    // Arrange
    await open(
      {tickets: [till, stock], next: null},
      projects,
      '/tickets?project=p_1',
      '/api/tickets?project=p_1'
    );
    type('Search by title or key', 'till');

    // Act
    button('Search').click();

    // Assert
    const asked = await askedFor('/api/tickets?project=p_1&q=till');
    asked.flush({tickets: [till], next: null});
    await drained();
    expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
  });

  it('asks for the next page of the tickets searched for by the place the server gave, the state chosen and what was searched', async () => {
    // Arrange
    await open(tickets, projects);
    choose('State', 'Open');
    const inState = await askedFor('/api/tickets?state=open');
    inState.flush({tickets: [stock], next: null});
    await drained();
    type('Search by title or key', 't');
    button('Search').click();
    const both = await askedFor('/api/tickets?state=open&q=t');
    both.flush({tickets: [stock], next: 'p2'});
    await drained();

    // Act
    button('Show more tickets').click();

    // Assert
    const more = server.expectOne({
      method: 'GET',
      url: '/api/tickets?after=p2&state=open&q=t',
    });
    more.flush({
      tickets: [listed('T-2', 'Sort the tools', 'open', null)],
      next: null,
    });
    await drained();
    expect(rowLinks()).toEqual([
      ['T-7', '/tickets/T-7'],
      ['T-2', '/tickets/T-2'],
    ]);
    expect(buttons()).toContain('All tickets are shown');
  });

  it('adds no further page that comes after another search was sent', async () => {
    // Arrange
    await open({tickets: [till], next: 'p2'}, projects);
    button('Show more tickets').click();
    const more = server.expectOne({
      method: 'GET',
      url: '/api/tickets?after=p2',
    });
    type('Search by title or key', 'sign');
    button('Search').click();
    const sought = await askedFor('/api/tickets?q=sign');
    sought.flush({tickets: [sign], next: null});
    await drained();

    // Act
    more.flush({tickets: [stock], next: null});

    // Assert
    await drained();
    expect(rowLinks()).toEqual([['T-3', '/tickets/T-3']]);
    expect(alerts()).toEqual([]);
  });

  it.each([
    [
      'a search',
      (): void => {
        type('Search by title or key', 'nothing like it');
        button('Search').click();
      },
      '/api/tickets?q=nothing%20like%20it',
    ],
    [
      'a state',
      (): void => {
        choose('State', 'Done');
      },
      '/api/tickets?state=done',
    ],
  ])(
    'says that no ticket is as the search asks, and what to do about it, where %s finds none',
    async (_what, ask, address) => {
      // Arrange
      await open(tickets, projects);

      // Act
      ask();

      // Assert
      const asked = await askedFor(address);
      asked.flush({tickets: [], next: null});
      await drained();
      expect(paragraphs()).toContain(
        'No ticket is as the search asks. Search for less, or choose Any state.'
      );
      expect(said()).not.toContain('No ticket has been made');
      expect(page().querySelectorAll('table')).toHaveLength(0);
    }
  );

  it('says that no ticket has been made yet, and nothing of a search, once a search that found none is emptied and the server holds none', async () => {
    // Arrange
    session = READER;
    await open({tickets: [], next: null}, null);
    type('Search by title or key', 'till');
    button('Search').click();
    const sought = await askedFor('/api/tickets?q=till');
    sought.flush({tickets: [], next: null});
    await drained();
    type('Search by title or key', '');

    // Act
    button('Search').click();

    // Assert
    const asked = await askedFor(LIST);
    asked.flush({tickets: [], next: null});
    await drained();
    expect(paragraphs()).toEqual(['No ticket has been made yet.']);
  });

  it('keeps what was typed in the search and the state chosen once the tickets asked for have come', async () => {
    // Arrange
    await open(tickets, projects);
    choose('State', 'In progress');
    const inState = await askedFor('/api/tickets?state=in%20progress');
    inState.flush({tickets: [till], next: null});
    await drained();
    type('Search by title or key', ' till ');

    // Act
    button('Search').click();

    // Assert
    const asked = await askedFor('/api/tickets?state=in%20progress&q=till');
    asked.flush({tickets: [till], next: null});
    await drained();
    expect(field('Search by title or key').value).toBe(' till ');
    expect(chosen('State')).toBe('In progress');
  });

  it('asks for nothing while a search is only typed and not sent', async () => {
    // Arrange
    await open(tickets, projects);

    // Act
    type('Search by title or key', 'till');

    // Assert
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    server.expectNone({method: 'GET', url: '/api/tickets?q=till'});
    expect(rowLinks()).toEqual([
      ['T-12', '/tickets/T-12'],
      ['T-7', '/tickets/T-7'],
      ['T-3', '/tickets/T-3'],
    ]);
  });

  it('shows the reader the search, which asks the server for the reader as for anybody', async () => {
    // Arrange
    session = READER;
    await open(tickets, null);
    choose('State', 'Open');
    const inState = await askedFor('/api/tickets?state=open');
    inState.flush({tickets: [stock], next: null});
    await drained();
    type('Search by title or key', 'stock');

    // Act
    button('Search').click();

    // Assert
    const asked = await askedFor('/api/tickets?state=open&q=stock');
    asked.flush({tickets: [stock], next: null});
    await drained();
    expect(rowLinks()).toEqual([['T-7', '/tickets/T-7']]);
    expect(searchLinks()).toEqual([['See as a board', '/board']]);
    server.expectNone({method: 'GET', url: PROJECTS});
  });

  it('keeps the browser from sending the search itself, and asks the server once', async () => {
    // Arrange
    await open(tickets, projects);
    type('Search by title or key', 'till');
    const sent = new Event('submit', {bubbles: true, cancelable: true});

    // Act
    button('Search').form?.dispatchEvent(sent);

    // Assert
    const asked = await askedFor('/api/tickets?q=till');
    asked.flush({tickets: [till], next: null});
    await drained();
    expect(sent.defaultPrevented).toBe(true);
    expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
  });

  it('says why the tickets searched for could not be loaded, still showing the search, and asks for the same search again on "Try again"', async () => {
    // Arrange
    await open(tickets, projects);
    type('Search by title or key', 'till');
    button('Search').click();
    const sought = await askedFor('/api/tickets?q=till');
    sought.flush(null, SERVER_FAILED);
    await drained();
    const saidOfTheFailure = alerts();
    const searchesWithIt = page().querySelectorAll('form[role=search]').length;

    // Act
    button('Try again').click();

    // Assert
    const again = await askedFor('/api/tickets?q=till');
    again.flush({tickets: [till], next: null});
    await drained();
    expect(saidOfTheFailure).toEqual([OTHER_PROBLEM]);
    expect(searchesWithIt).toBe(1);
    expect(alerts()).toEqual([]);
    expect(rowLinks()).toEqual([['T-12', '/tickets/T-12']]);
  });

  it('reads the tickets searched for again, by the same search, once a ticket is made', async () => {
    // Arrange
    await open(tickets, projects);
    type('Search by title or key', 'till');
    button('Search').click();
    const sought = await askedFor('/api/tickets?q=till');
    sought.flush({tickets: [till], next: null});
    await drained();
    type('Title', 'Oil the till');

    // Act
    button('Make the ticket').click();

    // Assert
    const made = server.expectOne({method: 'POST', url: LIST});
    made.flush({key: 'T-13'});
    const again = await askedFor('/api/tickets?q=till');
    again.flush({
      tickets: [listed('T-13', 'Oil the till', 'open', null), till],
      next: null,
    });
    await drained();
    expect(rowLinks()).toEqual([
      ['T-13', '/tickets/T-13'],
      ['T-12', '/tickets/T-12'],
    ]);
    expect(statuses()).toEqual(['T-13 was made.']);
  });

  it('names the field and the chooser of the search for the browser, and lets the browser offer no earlier searches', async () => {
    // Arrange
    await open(tickets, projects);

    // Act
    const controls = [field('Search by title or key'), chooser('State')].map(
      control => [
        control.name,
        control.required,
        control.getAttribute('autocomplete'),
      ]
    );

    // Assert
    expect(controls).toEqual([
      ['q', false, 'off'],
      ['state', false, null],
    ]);
  });
});
