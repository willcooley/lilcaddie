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
import {provideRouter, Router} from '@angular/router';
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
  it('shows the tickets the caller may read as a table of key, title, state, assignee and project, each key linking to the ticket’s page', async () => {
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
      'Assignee',
      'Project',
    ]);
    expect(rowCells()).toEqual([
      ['T-12', 'Fix the till', 'In progress', 'ada@example.com', 'Shop'],
      ['T-7', 'Count the stock', 'Open', 'Nobody', 'Shop'],
      ['T-3', 'Paint the sign', 'Done', 'grace@example.com', 'Tools'],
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
    expect(rowCells()).toEqual([['T-1', written, 'Open', 'Nobody', 'Shop']]);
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
      ['T-3', 'Paint the sign', 'Done', 'grace@example.com', 'Tools'],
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

  it('shows the reader the tickets and no form for making one, asking the server for no project', async () => {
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
    expect(
      page().querySelectorAll('form, input, select, textarea')
    ).toHaveLength(0);
    expect(buttons().filter(name => name !== 'Help')).toEqual([]);
  });

  it('shows a person no project names no form for making a ticket', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open({tickets: [], next: null}, {projects: []});

    // Assert
    expect(headings()).toEqual(['Tickets']);
    expect(sectionHeadings()).not.toContain('Make a ticket');
    expect(
      page().querySelectorAll('form, input, select, textarea')
    ).toHaveLength(0);
    expect(buttons().filter(name => name !== 'Help')).toEqual([]);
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
      ['T-13', 'Oil the hinges', 'Open', 'Nobody', 'Tools'],
      ['T-12', 'Fix the till', 'In progress', 'ada@example.com', 'Shop'],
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
        'linus@example.com (no longer in the project)',
        'Shop',
      ],
      ['T-12', 'Fix the till', 'In progress', 'ada@example.com', 'Shop'],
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
    expect(page().querySelectorAll('form')).toHaveLength(0);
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
      'Load the projects again',
    ]);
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
        'A title has 1 to 200 characters, on one line, and none that does not show.',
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
        'A description has at most 10,000 characters, and none that does not show but a line break or a tab.',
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
    ]);
    expect(
      [...(table?.querySelectorAll('td') ?? [])].map(cell =>
        cell.getAttribute('role')
      )
    ).toEqual(['cell', 'cell', 'cell', 'cell', 'cell']);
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
    expect(saidMeanwhile).toEqual(['Loading…', 'Make the ticket']);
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
      'A title has 1 to 200 characters, on one line, and none that does not show.',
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

  /** What the page says where it refuses a title itself. */
  const NOT_A_TITLE =
    'A title has 1 to 200 characters, on one line, and none that does not show.';

  /** How the Title field is marked for assistive technology: whether as invalid, and what it says describes it. */
  const markOfTheTitle = (): Array<boolean | string | null> => [
    field('Title').getAttribute('aria-invalid') === 'true',
    field('Title').getAttribute('aria-describedby'),
  ];

  /** The element the Title field says describes it, where it names one. */
  function describingTheTitle(): Element | null {
    const named = field('Title').getAttribute('aria-describedby');
    return named === null ? null : document.getElementById(named);
  }

  /** The link on the page that says "Make a ticket"; none where the page has none. */
  const toTheForm = (): HTMLElement | null =>
    [...page().querySelectorAll<HTMLElement>('a[href]')].find(
      found => found.textContent.trim() === 'Make a ticket'
    ) ?? null;

  /** Whether `later` comes after `earlier` in the page, and not inside it. */
  const follows = (earlier: Element | null, later: Element | null): boolean =>
    earlier !== null &&
    later !== null &&
    (earlier.compareDocumentPosition(later) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
      0 &&
    !earlier.contains(later);

  it.each([
    ['a tab at its end', '  Oil the hinges\t '],
    ['a zero-width space inside it', 'Oil the\u200B hinges'],
    ['a soft hyphen inside it', 'Oil the hin\u00ADges'],
    ['a byte order mark before it', '\uFEFFOil the hinges'],
  ])(
    'refuses a title with %s itself, in its own words in the form, sending nothing and keeping what was typed',
    async (_what, typed) => {
      // Arrange
      await open({tickets: [], next: null}, projects);
      type('Title', typed);

      // Act
      button('Make the ticket').click();

      // Assert
      await drained();
      server.expectNone({method: 'POST', url: LIST});
      expect(alertsOfTheFormWith('Make the ticket')).toEqual([NOT_A_TITLE]);
      expect(alerts()).toEqual([NOT_A_TITLE]);
      expect(field('Title').value).toBe(typed);
    }
  );

  it.each([
    ['no title', ''],
    ['a title of spaces alone', '   '],
    ['a title of 201 characters', 'a'.repeat(201)],
    ['a title that holds a zero-width space', 'Oil the\u200B hinges'],
  ])(
    'ties the Title field to the alert that says why it refuses %s',
    async (_kind, typed) => {
      // Arrange
      await open({tickets: [till], next: null}, projects);
      type('Title', typed);

      // Act
      button('Make the ticket').click();

      // Assert
      await drained();
      const said =
        button('Make the ticket').form?.querySelector('[role=alert]');
      expect(said?.textContent.trim()).toBe(NOT_A_TITLE);
      expect(describingTheTitle()).toBe(said);
    }
  );

  it.each([
    ['a title of spaces alone', '   '],
    ['a title of 201 characters', 'a'.repeat(201)],
    ['a title that holds a zero-width space', 'Oil the\u200B hinges'],
  ])(
    'marks the Title field as invalid while its refusal of %s is shown',
    async (_kind, typed) => {
      // Arrange
      await open({tickets: [till], next: null}, projects);
      type('Title', typed);

      // Act
      button('Make the ticket').click();

      // Assert
      await drained();
      expect(alerts()).toEqual([NOT_A_TITLE]);
      expect(field('Title').getAttribute('aria-invalid')).toBe('true');
    }
  );

  it('marks the Title field neither as invalid nor as described by anything while nothing is refused, a title typed', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    const markEmpty = markOfTheTitle();

    // Act
    type('Title', 'Oil the hinges');
    await drained();

    // Assert
    expect(markEmpty).toEqual([false, null]);
    expect(markOfTheTitle()).toEqual([false, null]);
  });

  it('marks the Title field no longer once the next ticket is asked for after a refused title, and after it is made', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', '   ');
    button('Make the ticket').click();
    await drained();
    const markBefore = markOfTheTitle()[0];
    type('Title', 'Oil the hinges');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    const markMeanwhile = markOfTheTitle();
    server.expectOne({method: 'POST', url: LIST}).flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    expect(markBefore).toBe(true);
    expect(markMeanwhile).toEqual([false, null]);
    expect(markOfTheTitle()).toEqual([false, null]);
    expect(alerts()).toEqual([]);
  });

  it('leaves the Title field unmarked where the server refuses the ticket, which the form says in the server’s words', async () => {
    // Arrange
    const reason = 'This project holds 5,000 tickets, the most it keeps.';
    await open({tickets: [till], next: null}, projects);
    type('Title', 'Oil the hinges');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({reason}, {status: 409, statusText: 'Conflict'});
    await drained();
    expect(alertsOfTheFormWith('Make the ticket')).toEqual([reason]);
    expect(markOfTheTitle()).toEqual([false, null]);
  });

  it('leaves the Title field unmarked where the page refuses the description', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', 'Oil the hinges');
    type('Description', 'a'.repeat(10_001));

    // Act
    button('Make the ticket').click();

    // Assert
    await drained();
    server.expectNone({method: 'POST', url: LIST});
    expect(alertsOfTheFormWith('Make the ticket')).toEqual([
      'A description has at most 10,000 characters, and none that does not show but a line break or a tab.',
    ]);
    expect(markOfTheTitle()).toEqual([false, null]);
  });

  it('offers "Make a ticket" under the page’s heading, before the table of tickets, which gives the focus to the heading of the form', async () => {
    // Arrange
    await open(tickets, projects);
    const offered = toTheForm();
    const formHeading = [...page().querySelectorAll('h2')].find(
      found => found.textContent.trim() === 'Make a ticket'
    );
    if (offered === null) throw new Error('Nothing leads to the form.');

    // Act
    offered.click();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

    // Assert
    expect(follows(page().querySelector('h1'), offered)).toBe(true);
    expect(follows(offered, page().querySelector('[role=region]'))).toBe(true);
    expect(offered.closest('form')).toBeNull();
    expect(formHeading?.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(formHeading);
    expect(rowLinks()).toHaveLength(3);
  });

  it('offers "Make a ticket" under the page’s heading while the list of tickets is still being read', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);

    // Act
    choice.flush(projects);
    await drawnWhileWaiting();

    // Assert
    expect(follows(page().querySelector('h1'), toTheForm())).toBe(true);
    list.flush(tickets);
    await drained();
    expect(follows(page().querySelector('h1'), toTheForm())).toBe(true);
  });

  it.each([
    ['the reader, whom the page shows no form', READER, null],
    ['a person no project names', MEMBER, {projects: []}],
    [
      'an administrator of a server that holds no project',
      ADMINISTRATOR,
      {projects: []},
    ],
  ])(
    'offers no "Make a ticket" under the page’s heading to %s',
    async (_who, signedIn, held) => {
      // Arrange
      session = signedIn;

      // Act
      await open(tickets, held);

      // Assert
      expect(headings()).toEqual(['Tickets']);
      expect(sectionHeadings()).not.toContain('Make a ticket');
      expect(toTheForm()).toBeNull();
    }
  );

  /** The id both forms give the page's own refusal of a title, which the Title field names as what describes it. */
  const TITLE_REFUSAL = 'clubhouse-title-refusal';

  /** The heading of the form that makes a ticket. */
  const formHeading = (): HTMLElement | undefined =>
    [...page().querySelectorAll('h2')].find(
      found => found.textContent.trim() === 'Make a ticket'
    );

  it.each([
    ['names no project', '/tickets', LIST, '/tickets#make-a-ticket'],
    [
      'names a project',
      '/tickets?project=p_2',
      '/api/tickets?project=p_2',
      '/tickets?project=p_2#make-a-ticket',
    ],
  ])(
    'leads with "Make a ticket" to the page’s own address, which %s, with the id of the form’s heading as its fragment',
    async (_kind, path, address, led) => {
      // Arrange
      await open({tickets: [sign], next: null}, projects, path, address);

      // Act
      const href = toTheForm()?.getAttribute('href');

      // Assert
      expect(href).toBe(led);
      expect(formHeading()?.id).toBe('make-a-ticket');
    }
  );

  it('leaves the address as it is where "Make a ticket" is pressed, and keeps the browser from following the link', async () => {
    // Arrange
    await open(
      {tickets: [sign], next: null},
      projects,
      '/tickets?project=p_2',
      '/api/tickets?project=p_2'
    );
    const pressed = new MouseEvent('click', {bubbles: true, cancelable: true});

    // Act
    toTheForm()?.dispatchEvent(pressed);
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

    // Assert
    expect(pressed.defaultPrevented).toBe(true);
    expect(TestBed.inject(Router).url).toBe('/tickets?project=p_2');
    expect(document.activeElement).toBe(formHeading());
  });

  it('sets the link "Make a ticket" off from what stands above it, in a part of its own that is no paragraph', async () => {
    // Arrange
    await open(tickets, projects);

    // Act
    const part = toTheForm()?.parentElement;

    // Assert
    expect(part?.tagName).toBe('DIV');
    expect(part?.className).toBe('set-off');
  });

  it('marks the key of a ticket as one that stays whole, and its title as text somebody typed', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);

    // Act
    const key = page().querySelector('td[data-label="Key"] a');
    const title = page().querySelector('td[data-label="Title"]');

    // Assert
    expect(key?.className).toBe('identifier whole');
    expect(title?.className).toBe('typed');
    expect(title?.textContent.trim()).toBe('Fix the till');
  });

  it('gives its refusal of a title the id "clubhouse-title-refusal", which the Title field names as what describes it', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', '   ');

    // Act
    button('Make the ticket').click();

    // Assert
    await drained();
    const said = button('Make the ticket').form?.querySelector('[role=alert]');
    expect(said?.id).toBe(TITLE_REFUSAL);
    expect(field('Title').getAttribute('aria-describedby')).toBe(TITLE_REFUSAL);
  });

  it('gives no id to what it says where the server refuses the ticket', async () => {
    // Arrange
    const reason = 'This project holds 5,000 tickets, the most it keeps.';
    await open({tickets: [till], next: null}, projects);
    type('Title', 'Oil the hinges');
    type('Description', 'The back door squeaks.');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({reason}, {status: 409, statusText: 'Conflict'});
    await drained();
    const said = button('Make the ticket').form?.querySelector('[role=alert]');
    expect(said?.textContent.trim()).toBe(reason);
    expect(said?.getAttribute('id')).toBeNull();
  });

  it('marks the Title field no longer where the server refuses the ticket after the page had refused its title', async () => {
    // Arrange
    const reason = 'This project holds 5,000 tickets, the most it keeps.';
    await open({tickets: [till], next: null}, projects);
    type('Title', '   ');
    button('Make the ticket').click();
    await drained();
    const markBefore = markOfTheTitle();
    type('Title', 'Oil the hinges');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({reason}, {status: 409, statusText: 'Conflict'});
    await drained();
    expect(markBefore).toEqual([true, TITLE_REFUSAL]);
    expect(markOfTheTitle()).toEqual([false, null]);
    expect(alertsOfTheFormWith('Make the ticket')).toEqual([reason]);
  });

  it('leads with "Make a ticket" to the address the page has now, where the address came to name a project while the page was shown', async () => {
    // Arrange
    await open(tickets, projects);
    const ledBefore = toTheForm()?.getAttribute('href');

    // Act
    await harness.navigateByUrl('/tickets?project=p_2');

    // Assert
    const ofTools = await askedFor('/api/tickets?project=p_2');
    ofTools.flush({tickets: [sign], next: null});
    await drained();
    expect(ledBefore).toBe('/tickets#make-a-ticket');
    expect(toTheForm()?.getAttribute('href')).toBe(
      '/tickets?project=p_2#make-a-ticket'
    );
  });

  it('offers "Make a ticket" under the page’s heading to a person one project names', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open(
      {tickets: [sign], next: null},
      {projects: [projectOf('p_2', 'Tools')]}
    );

    // Assert
    expect(choices('Project')).toEqual(['Tools']);
    expect(toTheForm()?.getAttribute('href')).toBe('/tickets#make-a-ticket');
  });

  /**
   * Presses the link "Make a ticket" as `how` says, and gives whether the page kept the browser from following it.
   * The test then keeps the browser from following it itself, since the test's browser cannot go to another page.
   */
  function pressedTheLink(how: MouseEventInit): boolean {
    const kept: boolean[] = [];
    const seen = (pressed: Event): void => {
      kept.push(pressed.defaultPrevented);
      pressed.preventDefault();
    };
    document.addEventListener('click', seen, {once: true});
    toTheForm()?.dispatchEvent(
      new MouseEvent('click', {bubbles: true, cancelable: true, ...how})
    );
    document.removeEventListener('click', seen);
    const [first] = kept;
    if (first === undefined) {
      throw new Error('No link "Make a ticket" was pressed.');
    }
    return first;
  }

  it.each([
    ['Ctrl held', {ctrlKey: true}],
    ['the Meta key held', {metaKey: true}],
    ['Shift held', {shiftKey: true}],
    ['Alt held', {altKey: true}],
    ['the middle button', {button: 1}],
    ['the second button', {button: 2}],
  ])(
    'leaves a click on "Make a ticket" with %s to the browser, and moves no focus',
    async (_how, how) => {
      // Arrange
      await open(tickets, projects);

      // Act
      const kept = pressedTheLink(how);
      await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

      // Assert
      expect(kept).toBe(false);
      expect(document.activeElement).toBe(document.body);
      expect(formHeading()?.getAttribute('tabindex')).toBeNull();
    }
  );

  it('keeps a plain click on "Make a ticket", with the first button and no key held, from the browser and gives the focus to the form’s heading', async () => {
    // Arrange
    await open(tickets, projects);

    // Act
    const kept = pressedTheLink({button: 0});
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

    // Assert
    expect(kept).toBe(true);
    expect(document.activeElement).toBe(formHeading());
  });

  it.each([
    ['names no project', '/tickets#make-a-ticket', LIST],
    [
      'names a project',
      '/tickets?project=p_2#make-a-ticket',
      '/api/tickets?project=p_2',
    ],
  ])(
    'gives the focus to the form’s heading where the page is opened at the address of the link "Make a ticket", which %s',
    async (_kind, path, address) => {
      // Arrange
      const shown = {tickets: [sign], next: null};

      // Act
      await open(shown, projects, path, address);
      await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

      // Assert
      expect(formHeading()?.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(formHeading());
    }
  );

  it('gives the focus to the form’s heading once the projects have come, where the page is opened at the link’s address and the projects come after the tickets', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets#make-a-ticket');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    list.flush(tickets);
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    const focusedBefore = document.activeElement;

    // Act
    choice.flush(projects);

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(focusedBefore).toBe(document.body);
    expect(document.activeElement).toBe(formHeading());
  });

  it('gives the focus to the form’s heading as soon as the form is shown, where the page is opened at the link’s address and the tickets have not come yet', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets#make-a-ticket');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);

    // Act
    choice.flush(projects);
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

    // Assert
    expect(document.activeElement).toBe(formHeading());
    list.flush(tickets);
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(document.activeElement).toBe(formHeading());
  });

  it('takes the focus once only for the address of the link "Make a ticket": not again when the tickets are read again after one is made', async () => {
    // Arrange
    await open(tickets, projects, '/tickets#make-a-ticket');
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    const focusedBefore = document.activeElement;
    type('Title', 'Oil the hinges');
    field('Title').focus();

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    server.expectOne({method: 'POST', url: LIST}).flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(focusedBefore).toBe(formHeading());
    expect(statuses()).toEqual(['T-13 was made.']);
    expect(document.activeElement).toBe(field('Title'));
  });

  it('takes the focus once only for the address of the link "Make a ticket": not again when the tickets are read again on "Try again"', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets#make-a-ticket');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    list.flush(null, SERVER_FAILED);
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    const focusedBefore = document.activeElement;
    field('Title').focus();

    // Act
    button('Try again').click();

    // Assert
    const again = await askedFor(LIST);
    again.flush(tickets);
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(focusedBefore).toBe(formHeading());
    expect(rowLinks()).toHaveLength(3);
    expect(document.activeElement).toBe(field('Title'));
  });

  it('gives the focus to the form’s heading where the projects come on "Load the projects again", the page opened at the link’s address, and takes it no second time', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets#make-a-ticket');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    list.flush(tickets);
    choice.flush(null, SERVER_FAILED);
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    const focusedBefore = document.activeElement;

    // Act
    button('Load the projects again').click();

    // Assert
    const again = await askedFor(PROJECTS);
    again.flush(projects);
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    const focusedThen = document.activeElement;
    field('Title').focus();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(focusedBefore).toBe(document.body);
    expect(focusedThen).toBe(formHeading());
    expect(document.activeElement).toBe(field('Title'));
  });

  it.each([
    ['no fragment', '/tickets'],
    ['another fragment than the form’s', '/tickets#make-a-project'],
  ])(
    'takes no focus where the page is opened at an address with %s',
    async (_kind, path) => {
      // Arrange
      const shown = {tickets: [till], next: null};

      // Act
      await open(shown, projects, path);
      await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

      // Assert
      expect(sectionHeadings()).toContain('Make a ticket');
      expect(formHeading()?.getAttribute('tabindex')).toBeNull();
      expect(document.activeElement).toBe(document.body);
    }
  );

  it.each([
    ['the reader, who is shown no form', READER, null],
    ['a person no project names', MEMBER, {projects: []}],
  ])(
    'takes no focus, and shows the tickets, where the page is opened at the address of the link "Make a ticket" by %s',
    async (_who, signedIn, held) => {
      // Arrange
      session = signedIn;

      // Act
      await open(tickets, held, '/tickets#make-a-ticket');
      await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

      // Assert
      expect(headings()).toEqual(['Tickets']);
      expect(sectionHeadings()).not.toContain('Make a ticket');
      expect(rowLinks()).toHaveLength(3);
      expect(alerts()).toEqual([]);
      expect(document.activeElement).toBe(document.body);
    }
  );

  it('gives the focus to the form’s heading where the address of a page already shown comes to be the address of the link "Make a ticket"', async () => {
    // Arrange
    await open(tickets, projects);
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    const focusedBefore = document.activeElement;

    // Act
    await harness.navigateByUrl('/tickets#make-a-ticket');
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

    // Assert
    server.expectNone({method: 'GET', url: LIST});
    expect(focusedBefore).toBe(document.body);
    expect(document.activeElement).toBe(formHeading());
  });

  /** What the page says where it refuses a description itself. */
  const NOT_A_DESCRIPTION =
    'A description has at most 10,000 characters, and none that does not show but a line break or a tab.';

  /** The id both forms give the page's own refusal of a description, which the Description field names as what describes it. */
  const DESCRIPTION_REFUSAL = 'clubhouse-description-refusal';

  /** A description with a control character in it, which lays nothing out. */
  const WITH_A_CONTROL = `The back door${String.fromCharCode(1)}squeaks.`;

  /** A description that ends in half a surrogate pair. */
  const WITH_HALF_A_PAIR = `The back door squeaks ${String.fromCharCode(0xd83d)}`;

  /** The element right under the field labelled `name`: the next one after the field's own part of the form. */
  const under = (name: string): Element | null =>
    field(name).closest('mat-form-field')?.nextElementSibling ?? null;

  /** What the alert right under the field labelled `name` says and its id; nothing where no alert stands there. */
  function refusalUnder(name: string): Array<string | null> {
    const found = under(name);
    if (found?.getAttribute('role') !== 'alert') return [];
    if (!found.classList.contains('problem')) {
      throw new Error('An alert is not drawn as a problem.');
    }
    return [found.textContent.trim(), found.getAttribute('id')];
  }

  /** How the field labelled `name` is marked for assistive technology: whether as invalid, and what it says describes it. */
  const markOf = (name: string): Array<boolean | string | null> => [
    field(name).getAttribute('aria-invalid') === 'true',
    field(name).getAttribute('aria-describedby'),
  ];

  it.each([
    ['holds a control character', WITH_A_CONTROL],
    ['ends in half a surrogate pair', WITH_HALF_A_PAIR],
    ['has 10,001 characters', 'a'.repeat(10_001)],
  ])(
    'refuses a description that %s itself, right under the Description field, which it marks as invalid and ties to that alert, sending nothing and keeping what was typed',
    async (_kind, description) => {
      // Arrange
      await open({tickets: [till], next: null}, projects);
      type('Title', 'Oil the hinges');
      type('Description', description);

      // Act
      button('Make the ticket').click();

      // Assert
      await drained();
      server.expectNone({method: 'POST', url: LIST});
      expect(refusalUnder('Description')).toEqual([
        NOT_A_DESCRIPTION,
        DESCRIPTION_REFUSAL,
      ]);
      expect(alerts()).toEqual([NOT_A_DESCRIPTION]);
      expect(follows(under('Description'), button('Make the ticket'))).toBe(
        true
      );
      expect(markOf('Description')).toEqual([true, DESCRIPTION_REFUSAL]);
      expect(markOf('Title')).toEqual([false, null]);
      expect(field('Title').value).toBe('Oil the hinges');
      expect(field('Description').value).toBe(description);
      expect(statuses()).toEqual([]);
    }
  );

  it('says its refusal of a title right under the Title field, and nothing under the Description field, which it leaves unmarked', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', '   ');
    type('Description', 'The back door squeaks.');

    // Act
    button('Make the ticket').click();

    // Assert
    await drained();
    server.expectNone({method: 'POST', url: LIST});
    expect(refusalUnder('Title')).toEqual([NOT_A_TITLE, TITLE_REFUSAL]);
    expect(refusalUnder('Description')).toEqual([]);
    expect(alerts()).toEqual([NOT_A_TITLE]);
    expect(markOf('Title')).toEqual([true, TITLE_REFUSAL]);
    expect(markOf('Description')).toEqual([false, null]);
  });

  it('says both where it refuses the title and the description, each right under its field, each field marked and tied to its own alert, and sends nothing', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', 'a'.repeat(201));
    type('Description', WITH_A_CONTROL);

    // Act
    button('Make the ticket').click();

    // Assert
    await drained();
    server.expectNone({method: 'POST', url: LIST});
    expect(refusalUnder('Title')).toEqual([NOT_A_TITLE, TITLE_REFUSAL]);
    expect(refusalUnder('Description')).toEqual([
      NOT_A_DESCRIPTION,
      DESCRIPTION_REFUSAL,
    ]);
    expect(alerts()).toEqual([NOT_A_TITLE, NOT_A_DESCRIPTION]);
    expect(markOf('Title')).toEqual([true, TITLE_REFUSAL]);
    expect(markOf('Description')).toEqual([true, DESCRIPTION_REFUSAL]);
    expect(field('Title').value).toBe('a'.repeat(201));
    expect(field('Description').value).toBe(WITH_A_CONTROL);
  });

  it('says of the description alone that it is refused once the title is put right, where both were refused before', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', '   ');
    type('Description', WITH_A_CONTROL);
    button('Make the ticket').click();
    await drained();
    const saidBefore = alerts();
    type('Title', 'Oil the hinges');

    // Act
    button('Make the ticket').click();

    // Assert
    await drained();
    server.expectNone({method: 'POST', url: LIST});
    expect(saidBefore).toEqual([NOT_A_TITLE, NOT_A_DESCRIPTION]);
    expect(alerts()).toEqual([NOT_A_DESCRIPTION]);
    expect(refusalUnder('Title')).toEqual([]);
    expect(markOf('Title')).toEqual([false, null]);
    expect(markOf('Description')).toEqual([true, DESCRIPTION_REFUSAL]);
  });

  it('marks the Description field no longer, and says nothing under it, once the next ticket is asked for after a refused description, and after it is made', async () => {
    // Arrange
    await open({tickets: [till], next: null}, projects);
    type('Title', 'Oil the hinges');
    type('Description', WITH_A_CONTROL);
    button('Make the ticket').click();
    await drained();
    const markBefore = markOf('Description');
    type('Description', 'The back door squeaks.');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    const markMeanwhile = markOf('Description');
    const saidMeanwhile = alerts();
    const asked = server.expectOne({method: 'POST', url: LIST});
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: 'The back door squeaks.',
    });
    asked.flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Oil the hinges', 'open', null), till],
      next: null,
    });
    await drained();
    expect(markBefore).toEqual([true, DESCRIPTION_REFUSAL]);
    expect(markMeanwhile).toEqual([false, null]);
    expect(saidMeanwhile).toEqual([]);
    expect(markOf('Description')).toEqual([false, null]);
    expect(alerts()).toEqual([]);
    expect(statuses()).toEqual(['T-13 was made.']);
  });

  it('leaves the Description field unmarked while nothing is refused, and where the server refuses the ticket, which carries no id of a field’s refusal', async () => {
    // Arrange
    const reason = 'This project holds 5,000 tickets, the most it keeps.';
    await open({tickets: [till], next: null}, projects);
    const markEmpty = markOf('Description');
    type('Title', 'Oil the hinges');
    type('Description', 'The back door squeaks.');

    // Act
    button('Make the ticket').click();

    // Assert
    await drawnWhileWaiting();
    server
      .expectOne({method: 'POST', url: LIST})
      .flush({reason}, {status: 409, statusText: 'Conflict'});
    await drained();
    const said = button('Make the ticket').form?.querySelector('[role=alert]');
    expect(markEmpty).toEqual([false, null]);
    expect(alerts()).toEqual([reason]);
    expect(said?.getAttribute('id')).toBeNull();
    expect(markOf('Description')).toEqual([false, null]);
    expect(markOf('Title')).toEqual([false, null]);
  });

  it('takes no focus where the address names the form no longer when the projects come, the page opened at the address of the link "Make a ticket"', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets#make-a-ticket');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    list.flush(tickets);
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    await harness.navigateByUrl('/tickets');
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);

    // Act
    choice.flush(projects);

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(sectionHeadings()).toContain('Make a ticket');
    expect(formHeading()?.getAttribute('tabindex')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('can be used by keyboard, the table of tickets and the form for a ticket shown', async () => {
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
    ).toEqual(['SELECT', 'INPUT', 'TEXTAREA']);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});
