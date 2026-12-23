import {InteractivityChecker} from '@angular/cdk/a11y';
import {DATE_PIPE_DEFAULT_OPTIONS, Location} from '@angular/common';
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
import {Injectable} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {MATERIAL_ANIMATIONS} from '@angular/material/core';
import {MatDialog} from '@angular/material/dialog';
import {provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import axe from 'axe-core';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {nameOf} from '../testing/page_parts.js';
import {DATE_FORMAT} from './app.js';
import {ClubhouseApi} from './clubhouse_api.js';
import {routes} from './routes.js';

const TICKET = '/api/tickets/T-12';
const ASSIGNEE = `${TICKET}/assignee`;
const DELETION = `${TICKET}/deletion`;
const ADDABLE = `${TICKET}/runs/addable`;
const RUNS = `${TICKET}/runs`;
const REMOVAL = `${TICKET}/runs/removal`;
const PROJECT = '/api/projects/p_1';

const RECEIVED = '2026-03-01T11:00:00.000Z';
const LATER = '2026-03-02T09:30:00.000Z';

const NO_CONTENT = {status: 204, statusText: 'No Content'};
const REFUSED = {status: 400, statusText: 'Bad Request'};
const CONFLICT = {status: 409, statusText: 'Conflict'};
const TOO_LARGE = {status: 413, statusText: 'Payload Too Large'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

/** What the page says in the form where the ticket loaded after a save is not the ticket as it was saved. */
const CHANGED_SINCE_SAVED =
  'Your change was saved, and somebody has changed this ticket since. Load it again, then make your next change.';

/** What the status of the assignee's form says where a choice was put back because a change was on its way. */
const NOT_ASSIGNED_MEANWHILE =
  'That choice was not sent, because another change was being made. Choose again.';

/** What the status beside the chooser of the assignee says, with one space wherever it breaks. */
const statusesOfTheAssigneeForm = (): string[] =>
  [
    ...(chooser('Assignee')
      .closest('.short-form')
      ?.querySelectorAll('[role=status]') ?? []),
  ]
    .map(found => found.textContent.replace(/\s+/g, ' ').trim())
    .filter(line => line !== '');

/** One character outside the basic plane: one code point, which JavaScript holds as two units. */
const FACE = '\u{1F600}';

/** How long the test waits, in milliseconds, for the page to go to another page where it would. */
const LONG_ENOUGH_TO_GO_TO_A_PAGE = 50;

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

/** Takes every element as laid out, which jsdom lays none of, so that the dialog can tell which of its controls takes the focus. */
@Injectable()
class EveryElementLaidOut extends InteractivityChecker {
  override isVisible(): boolean {
    return true;
  }
}

beforeEach(async () => {
  // A test that failed with a request still open leaves its page set up; the next one starts without it.
  TestBed.resetTestingModule();
  session = ADMINISTRATOR;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sayingWhoIsSignedIn])),
      provideHttpClientTesting(),
      provideRouter(routes),
      // The dialog opens and closes at once, with no animation to wait for.
      {provide: MATERIAL_ANIMATIONS, useValue: {animationsDisabled: true}},
      {provide: InteractivityChecker, useClass: EveryElementLaidOut},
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

/** Draws what the page says once `milliseconds` have passed, whatever still waits. */
async function drawnAfter(milliseconds: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, milliseconds));
  harness.detectChanges();
}

/**
 * Answers with the ticket's project each request for it that the page has made by now and nothing has answered,
 * whether or not the page asks for the project again when its ticket comes back, and lets the answers reach it.
 */
async function peopleGivenWhereAsked(): Promise<void> {
  await drawnWhileWaiting();
  for (const asked of server.match({method: 'GET', url: PROJECT})) {
    asked.flush(project);
  }
  await drained();
}

/** The request the page makes by itself to read `address`, once it has made it. */
const askedFor = (address: string): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'GET', url: address}));

/** The request the page makes to change something at `address`, once it has made it. */
const askedToChange = (address: string): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'POST', url: address}));

/**
 * Opens the page of the ticket T-12, as the page's frame does once it has asked who is signed in, and answers its
 * request for that ticket. Where `people` is given it also answers the request an administrator's or a member's page
 * then makes for the ticket's project, whose people the assignee is chosen from; the reader's page makes none.
 */
async function open(answer: object, people: object | null): Promise<void> {
  await TestBed.inject(ClubhouseApi).session();
  await harness.navigateByUrl('/tickets/T-12');
  const own = await askedFor(TICKET);
  own.flush(answer);
  if (people !== null) {
    const named = await askedFor(PROJECT);
    named.flush(people);
  }
  await drained();
}

function button(name: string): HTMLButtonElement {
  const found = [...page().querySelectorAll('button')].find(
    candidate => nameOf(candidate) === name
  );
  if (found === undefined) throw new Error(`No button is named "${name}".`);
  return found;
}

/** What each button on the page is named to assistive technology, in order. */
const buttons = (): string[] =>
  [...page().querySelectorAll('button')].map(nameOf);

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

/** What the page says has happened, in order: each of its status lines that says anything. */
const statuses = (): string[] =>
  [...page().querySelectorAll('[role=status]')]
    .map(found => found.textContent.replace(/\s+/g, ' ').trim())
    .filter(line => line !== '');

/** What each paragraph shown on the page says, in order; one in a part the page hides is not shown. */
const paragraphs = (): string[] =>
  [...page().querySelectorAll('p')]
    .filter(found => found.closest('[hidden]') === null)
    .map(found => found.textContent.replace(/\s+/g, ' ').trim());

/** What the alerts say in the form that holds the button named `name`. */
const alertsOfTheFormWith = (name: string): string[] =>
  [...(button(name).form?.querySelectorAll('[role=alert]') ?? [])].map(found =>
    found.textContent.replace(/\s+/g, ' ').trim()
  );

/** What each label of a field or a chooser on the page says, in order. */
const labels = (): string[] =>
  [...page().querySelectorAll('label')].map(found => found.textContent.trim());

/** What each header of the page's table of runs says, in order. */
const columnHeaders = (): string[] =>
  [...page().querySelectorAll('thead th')].map(header =>
    header.textContent.replace(/\s+/g, ' ').trim()
  );

const headings = (): string[] =>
  [...page().querySelectorAll('h1')].map(found => found.textContent.trim());

/** What the page gives as the fact named `name`, with one space wherever it breaks. */
function fact(name: string): string {
  const term = [...page().querySelectorAll('dt')].find(
    candidate => candidate.textContent.replace(/\s+/g, ' ').trim() === name
  );
  const given = term?.nextElementSibling;
  if (given?.tagName !== 'DD') {
    throw new Error(`The page gives no fact named "${name}".`);
  }
  return given.textContent.replace(/\s+/g, ' ').trim();
}

/** Where each link to a run in the rows of the page's table of runs leads, in order. */
const runLinks = (): Array<string | null> =>
  [...page().querySelectorAll('tbody tr a')].map(link =>
    link.getAttribute('href')
  );

/** How many cells of a row of runs say what the run is; a cell after them holds what an editor may do with it. */
const CELLS_OF_A_RUN = 6;

/** What the cells that say what each run is say, with one space wherever it breaks, row by row. */
const runCells = (): string[][] =>
  [...page().querySelectorAll('tbody tr')].map(row =>
    [...row.querySelectorAll('td')]
      .slice(0, CELLS_OF_A_RUN)
      .map(cell => cell.textContent.replace(/\s+/g, ' ').trim())
  );

/** Every dialog that asks before a deletion and is open. A dialog is shown over the page, outside it. */
const dialogs = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=alertdialog]'),
];

/** The dialog that asks before a deletion, where one is open. */
const dialog = (): HTMLElement | null => dialogs()[0] ?? null;

/** What the open dialog says, its buttons' words among it. */
const dialogText = (): string | undefined =>
  dialog()?.textContent.replace(/\s+/g, ' ').trim();

const dialogButtons = (): string[] =>
  [...(dialog()?.querySelectorAll('button') ?? [])].map(found =>
    found.textContent.trim()
  );

/** The button named `name` in the open dialog. */
function inDialog(name: string): HTMLButtonElement {
  const found = [...(dialog()?.querySelectorAll('button') ?? [])].find(
    candidate => candidate.textContent.trim() === name
  );
  if (found === undefined) {
    throw new Error(`No open dialog has a button that says "${name}".`);
  }
  return found;
}

/** Presses Delete, and lets the dialog it asks in open. */
async function deleteAsked(): Promise<void> {
  button('Delete').click();
  harness.detectChanges();
  await vi.waitFor(() => {
    if (dialog() === null) throw new Error('No dialog asks before a deletion.');
  });
  // The dialog takes the focus a task after it is drawn.
  await new Promise(resolve => setTimeout(resolve, 0));
  harness.detectChanges();
}

/** Presses "Add a run", and answers the request it makes for the runs that can be added. */
async function addableShown(answer: object): Promise<void> {
  button('Add a run').click();
  const asked = await askedFor(ADDABLE);
  asked.flush(answer);
  await drained();
}

/** A run of the project's repository acme/shop, as a ticket gives it. */
const runOf = (
  id: string,
  checkout: string,
  state: string,
  mark: string,
  receivedAt: string
): object => ({
  id,
  checkout,
  repository: 'acme/shop',
  loop: 'ship',
  state,
  mark,
  receivedAt,
  checkedAt: receivedAt,
});

const failed = runOf('r_2', 'c1', 'failed', 'verified', LATER);
const completed = runOf('r_1', 'c2', 'completed', 'signed', RECEIVED);

/** The ticket T-12 of the project Shop, in progress, given to Ada, with two runs on it, the most recently received first. */
const ticket = {
  key: 'T-12',
  title: 'Fix the till',
  description: 'It adds wrongly.\nSee the receipt.',
  state: 'in progress',
  assignee: 'ada@example.com',
  assigneeInProject: true,
  project: {id: 'p_1', name: 'Shop'},
  madeBy: 'grace@example.com',
  madeAt: RECEIVED,
  changedAt: LATER,
  version: 3,
  runs: [failed, completed],
};

/** The ticket's project, which names two people. */
const project = {
  id: 'p_1',
  name: 'Shop',
  repositories: ['acme/shop'],
  people: ['ada@example.com', 'grace@example.com'],
  latestRuns: [],
  attention: [],
};

/** Two runs of the project that are not on the ticket. */
const addable = {
  runs: [
    runOf('r_9', 'c3', 'completed', 'verified', LATER),
    runOf('r_8', 'c1', 'active', 'signed', RECEIVED),
  ],
};

describe('the page of one ticket', () => {
  it('shows the reader the ticket’s key, title, state, assignee, project, who made it, when, and when it was last changed', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(headings()).toEqual(['Ticket T-12']);
    expect(fact('Title')).toBe('Fix the till');
    expect(fact('State')).toBe('In progress');
    expect(fact('Assignee')).toBe('ada@example.com');
    expect(fact('Project')).toBe('Shop');
    expect(fact('Made by')).toBe('grace@example.com');
    expect(fact('Made')).toBe('1 Mar 2026, 11:00 GMT+0');
    expect(fact('Last changed')).toBe('2 Mar 2026, 09:30 GMT+0');
  });

  it.each([
    ['open', 'Open'],
    ['in progress', 'In progress'],
    ['done', 'Done'],
  ])('shows the state "%s" as "%s"', async (state, shown) => {
    // Arrange
    session = READER;

    // Act
    await open({...ticket, state}, null);

    // Assert
    expect(fact('State')).toBe(shown);
  });

  it('shows the reader the ticket and its runs without any control that changes them, asking the server for no project', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(headings()).toEqual(['Ticket T-12']);
    expect(runLinks()).toEqual([
      '/checkouts/c1/runs/r_2',
      '/checkouts/c2/runs/r_1',
    ]);
    expect(
      page().querySelectorAll('form, input, select, textarea')
    ).toHaveLength(0);
    expect(buttons().filter(name => name !== 'Help')).toEqual([]);
  });

  it('shows the runs on the ticket in the order the server gives them, each with its repository, kind of work, outcome, trust mark and when it was received, linking to its checkout’s run page', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(runCells()).toEqual([
      [
        'r_2',
        'acme/shop',
        'ship',
        'failed',
        'verified',
        '2 Mar 2026, 09:30 GMT+0',
      ],
      [
        'r_1',
        'acme/shop',
        'ship',
        'completed',
        'signed',
        '1 Mar 2026, 11:00 GMT+0',
      ],
    ]);
    expect(runLinks()).toEqual([
      '/checkouts/c1/runs/r_2',
      '/checkouts/c2/runs/r_1',
    ]);
  });

  it('says "No runs work on this ticket yet." where the ticket has no run, and shows no table of runs', async () => {
    // Arrange
    session = READER;

    // Act
    await open({...ticket, runs: []}, null);

    // Assert
    expect(paragraphs()).toContain('No runs work on this ticket yet.');
    expect(page().querySelectorAll('table')).toHaveLength(0);
  });

  it('says "no longer in the project" beside the address of an assignee the project no longer names', async () => {
    // Arrange
    session = READER;
    const former = {
      ...ticket,
      assignee: 'linus@example.com',
      assigneeInProject: false,
    };

    // Act
    await open(former, null);

    // Assert
    expect(fact('Assignee')).toContain('linus@example.com');
    expect(fact('Assignee')).toContain('no longer in the project');
  });

  it('says nothing of leaving the project beside an assignee the project names', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(fact('Assignee')).toBe('ada@example.com');
    expect(said()).not.toContain('no longer in the project');
  });

  it('says "Nobody" as the assignee of a ticket given to nobody', async () => {
    // Arrange
    session = READER;
    const unassigned = {...ticket, assignee: null, assigneeInProject: false};

    // Act
    await open(unassigned, null);

    // Assert
    expect(fact('Assignee')).toBe('Nobody');
  });

  it('shows an editor, as the assignee chosen, a former member’s address with "no longer in the project" on the page', async () => {
    // Arrange
    const former = {
      ...ticket,
      assignee: 'linus@example.com',
      assigneeInProject: false,
    };

    // Act
    await open(former, project);

    // Assert
    expect(chosen('Assignee')).toBe('linus@example.com');
    expect(said()).toContain('no longer in the project');
  });

  it('shows the description as plain text with its line breaks', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(page().querySelector('blockquote')?.textContent).toBe(
      'It adds wrongly.\nSee the receipt.'
    );
  });

  it('shows the reader a description that holds a script and an image with a handler as those characters, making no element of them', async () => {
    // Arrange
    session = READER;
    const written = '<script>alert(1)</script>\n<img src=x onerror=alert(1)>';

    // Act
    await open({...ticket, description: written}, null);

    // Assert
    expect(page().querySelector('blockquote')?.textContent).toBe(written);
    expect(page().querySelectorAll('script, img')).toHaveLength(0);
  });

  it('shows an editor a description that holds a script and an image with a handler as those characters in its field, making no element of them', async () => {
    // Arrange
    const written = '<script>alert(1)</script>\n<img src=x onerror=alert(1)>';

    // Act
    await open({...ticket, description: written}, project);

    // Assert
    expect(field('Description').value).toBe(written);
    expect(page().querySelectorAll('script, img')).toHaveLength(0);
  });

  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a person the ticket’s project names', MEMBER],
  ])(
    'shows %s controls to change its title, description and state, holding what the ticket holds, and a chooser of the assignee from the project’s people with "Nobody" first',
    async (_who, signedIn) => {
      // Arrange
      session = signedIn;

      // Act
      await open(ticket, project);

      // Assert
      expect(field('Title').tagName).toBe('INPUT');
      expect(field('Title').value).toBe('Fix the till');
      expect(field('Description').tagName).toBe('TEXTAREA');
      expect(field('Description').value).toBe(
        'It adds wrongly.\nSee the receipt.'
      );
      expect(choices('State')).toEqual(['Open', 'In progress', 'Done']);
      expect(chosen('State')).toBe('In progress');
      expect(button('Save').type).toBe('submit');
      expect(choices('Assignee')).toEqual([
        'Nobody',
        'ada@example.com',
        'grace@example.com',
      ]);
      expect(chosen('Assignee')).toBe('ada@example.com');
    }
  );

  it('shows "Nobody" as the assignee chosen for a ticket given to nobody', async () => {
    // Arrange
    const unassigned = {...ticket, assignee: null, assigneeInProject: false};

    // Act
    await open(unassigned, project);

    // Assert
    expect(chosen('Assignee')).toBe('Nobody');
  });

  it('saves the title, description and state as changed, with the version the server gave, then keeps the form as typed, at the version the server gave', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', '  Mend the till  ');
    type('Description', 'It adds wrongly on Mondays.\nSee both receipts.');
    choose('State', 'Done');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    expect(asked.request.body).toEqual({
      version: 3,
      title: 'Mend the till',
      description: 'It adds wrongly on Mondays.\nSee both receipts.',
      state: 'done',
    });
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({
      ...ticket,
      title: 'Mend the till',
      description: 'It adds wrongly on Mondays.\nSee both receipts.',
      state: 'done',
      version: 4,
    });
    await drained();
    expect(field('Title').value).toBe('  Mend the till  ');
    expect(field('Description').value).toBe(
      'It adds wrongly on Mondays.\nSee both receipts.'
    );
    expect(chosen('State')).toBe('Done');
    expect(statuses()).toEqual(['T-12 was saved.']);
    expect(alerts()).toEqual([]);
    button('Save').click();
    const next = await askedToChange(TICKET);
    expect(next.request.body).toEqual({
      version: 4,
      title: 'Mend the till',
      description: 'It adds wrongly on Mondays.\nSee both receipts.',
      state: 'done',
    });
    next.flush(null, NO_CONTENT);
    const afterTheNext = await askedFor(TICKET);
    afterTheNext.flush({
      ...ticket,
      title: 'Mend the till',
      description: 'It adds wrongly on Mondays.\nSee both receipts.',
      state: 'done',
      version: 5,
    });
    await drained();
  });

  it.each([
    ['Open', 'open'],
    ['In progress', 'in progress'],
    ['Done', 'done'],
  ])(
    'sends the state shown as "%s" to the server as "%s"',
    async (shown, sent) => {
      // Arrange
      await open({...ticket, state: 'open'}, project);
      choose('State', shown);

      // Act
      button('Save').click();

      // Assert
      const asked = await askedToChange(TICKET);
      expect(asked.request.body).toEqual({
        version: 3,
        title: 'Fix the till',
        description: 'It adds wrongly.\nSee the receipt.',
        state: sent,
      });
      asked.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);
      again.flush({...ticket, state: sent, version: 4});
      await drained();
      expect(chosen('State')).toBe(shown);
    }
  );

  it('sends the next change with the version the server gave after the change before', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const first = await askedToChange(TICKET);
    first.flush(null, NO_CONTENT);
    const afterTheFirst = await askedFor(TICKET);
    afterTheFirst.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();
    type('Title', 'Mend the old till');

    // Act
    button('Save').click();

    // Assert
    const second = await askedToChange(TICKET);
    expect(second.request.body).toEqual({
      version: 4,
      title: 'Mend the old till',
      description: 'It adds wrongly.\nSee the receipt.',
      state: 'in progress',
    });
    second.flush(null, NO_CONTENT);
    const afterTheSecond = await askedFor(TICKET);
    afterTheSecond.flush({...ticket, title: 'Mend the old till', version: 5});
    await drained();
    expect(field('Title').value).toBe('Mend the old till');
  });

  it.each([
    [
      'a title the page took and the server does not, with status 400',
      REFUSED,
      'A ticket’s title has 1 to 200 characters, on one line.',
    ],
    [
      'a description the page took and the server does not, with status 400',
      REFUSED,
      'A ticket’s description has at most 10,000 characters.',
    ],
    [
      'a request larger than it reads, with status 413',
      TOO_LARGE,
      'A ticket is sent in at most 64 KiB.',
    ],
  ])(
    'says in the server’s words, in an alert in the form, why it refused to save %s, keeping what was typed and the state chosen',
    async (_kind, status, reason) => {
      // Arrange
      await open(ticket, project);
      type('Title', 'Mend the till');
      type('Description', 'It adds wrongly on Mondays.\nSee both receipts.');
      choose('State', 'Done');

      // Act
      button('Save').click();

      // Assert
      const asked = await askedToChange(TICKET);
      asked.flush({reason}, status);
      await drained();
      const inTheForm = [
        ...(button('Save').form?.querySelectorAll('[role=alert]') ?? []),
      ].map(found => found.textContent.replace(/\s+/g, ' ').trim());
      expect(inTheForm).toEqual([reason]);
      expect(alerts()).toEqual([reason]);
      expect(field('Title').value).toBe('Mend the till');
      expect(field('Description').value).toBe(
        'It adds wrongly on Mondays.\nSee both receipts.'
      );
      expect(chosen('State')).toBe('Done');
      expect(statuses()).toEqual([]);
    }
  );

  it('says in the server’s words, where saving is refused with status 409, that somebody changed the ticket meanwhile, keeps what was typed, and offers to load the ticket again', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';
    await open(ticket, project);
    const offeredBefore = buttons().includes('Load the ticket again');
    type('Title', 'Mend the till');
    type('Description', 'It adds wrongly on Mondays.\nSee both receipts.');
    choose('State', 'Done');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    asked.flush({reason}, CONFLICT);
    await drained();
    expect(offeredBefore).toBe(false);
    expect(alerts()).toEqual([reason]);
    expect(field('Title').value).toBe('Mend the till');
    expect(field('Description').value).toBe(
      'It adds wrongly on Mondays.\nSee both receipts.'
    );
    expect(chosen('State')).toBe('Done');
    expect(button('Load the ticket again').type).toBe('button');
  });

  it('loads the ticket again on "Load the ticket again", then holds what the server now gives and says no longer that it was changed meanwhile', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const refused = await askedToChange(TICKET);
    refused.flush({reason}, CONFLICT);
    await drained();

    // Act
    button('Load the ticket again').click();

    // Assert
    const again = await askedFor(TICKET);
    again.flush({
      ...ticket,
      title: 'Fix the till by Friday',
      state: 'done',
      version: 4,
    });
    await drained();
    expect(field('Title').value).toBe('Fix the till by Friday');
    expect(chosen('State')).toBe('Done');
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain('Load the ticket again');
  });

  it('assigns the ticket to the person chosen from the project’s people, then shows the ticket as the server now gives it', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    choose('Assignee', 'grace@example.com');

    // Assert
    const asked = await askedToChange(ASSIGNEE);
    expect(asked.request.body).toEqual({email: 'grace@example.com'});
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, assignee: 'grace@example.com'});
    await drained();
    expect(chosen('Assignee')).toBe('grace@example.com');
    expect(alerts()).toEqual([]);
  });

  it('assigns the ticket to nobody where "Nobody" is chosen', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    choose('Assignee', 'Nobody');

    // Assert
    const asked = await askedToChange(ASSIGNEE);
    expect(asked.request.body).toEqual({email: null});
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, assignee: null, assigneeInProject: false});
    await drained();
    expect(chosen('Assignee')).toBe('Nobody');
    expect(alerts()).toEqual([]);
  });

  it('says in the server’s words why it refused to assign the ticket, with status 409, and puts the chooser back to the ticket’s assignee', async () => {
    // Arrange
    const reason = 'This project does not name grace@example.com.';
    await open(ticket, project);

    // Act
    choose('Assignee', 'grace@example.com');

    // Assert
    const asked = await askedToChange(ASSIGNEE);
    asked.flush({reason}, CONFLICT);
    await drained();
    expect(alerts()).toEqual([reason]);
    expect(chosen('Assignee')).toBe('ada@example.com');
    expect(chooser('Assignee').value).toBe('ada@example.com');
  });

  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a person the ticket’s project names', MEMBER],
  ])(
    'shows %s an "Add a run" button, closed, and a "Remove" button beside each run on the ticket, named for its run',
    async (_who, signedIn) => {
      // Arrange
      session = signedIn;

      // Act
      await open(ticket, project);

      // Assert
      expect(button('Add a run').getAttribute('aria-expanded')).toBe('false');
      expect(buttons().filter(name => name.startsWith('Remove '))).toEqual([
        'Remove r_2',
        'Remove r_1',
      ]);
      expect(button('Remove r_2').closest('tr')).toBe(
        page().querySelectorAll('tbody tr')[0]
      );
      expect(button('Remove r_1').closest('tr')).toBe(
        page().querySelectorAll('tbody tr')[1]
      );
    }
  );

  it('lists on "Add a run" the runs the server says can be added, each with a button named for it', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    await addableShown(addable);

    // Assert
    expect(button('Add a run').getAttribute('aria-expanded')).toBe('true');
    expect(buttons().filter(name => name.startsWith('Add r_'))).toEqual([
      'Add r_9',
      'Add r_8',
    ]);
  });

  it('adds the run chosen to the ticket by its checkout and its id, then shows the ticket as the server now gives it and lists the runs that can be added no longer', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);

    // Act
    button('Add r_9').click();

    // Assert
    const asked = await askedToChange(RUNS);
    expect(asked.request.body).toEqual({checkout: 'c3', run: 'r_9'});
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({
      ...ticket,
      runs: [
        runOf('r_9', 'c3', 'completed', 'verified', LATER),
        failed,
        completed,
      ],
    });
    await drained();
    expect(runLinks()).toEqual([
      '/checkouts/c3/runs/r_9',
      '/checkouts/c1/runs/r_2',
      '/checkouts/c2/runs/r_1',
    ]);
    expect(button('Add a run').getAttribute('aria-expanded')).toBe('false');
    expect(buttons().filter(name => name.startsWith('Add r_'))).toEqual([]);
    expect(alerts()).toEqual([]);
  });

  it.each([
    ['a run that is on the ticket already', 'This run is on the ticket.'],
    [
      'another run on a ticket that has 200',
      'This ticket already has 200 runs, the most it keeps.',
    ],
  ])(
    'says in the server’s words why it refused to add %s, with status 409, still listing the runs that can be added',
    async (_kind, reason) => {
      // Arrange
      await open(ticket, project);
      await addableShown(addable);

      // Act
      button('Add r_9').click();

      // Assert
      const asked = await askedToChange(RUNS);
      asked.flush({reason}, CONFLICT);
      await drained();
      expect(alerts()).toEqual([reason]);
      expect(buttons().filter(name => name.startsWith('Add r_'))).toEqual([
        'Add r_9',
        'Add r_8',
      ]);
      expect(runLinks()).toEqual([
        '/checkouts/c1/runs/r_2',
        '/checkouts/c2/runs/r_1',
      ]);
    }
  );

  it('removes a run from the ticket by its checkout and its id, then shows the ticket as the server now gives it', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    button('Remove r_2').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    expect(asked.request.body).toEqual({checkout: 'c1', run: 'r_2'});
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: [completed]});
    await drained();
    expect(runLinks()).toEqual(['/checkouts/c2/runs/r_1']);
    expect(buttons().filter(name => name.startsWith('Remove '))).toEqual([
      'Remove r_1',
    ]);
    expect(alerts()).toEqual([]);
  });

  it('shows an administrator a "Delete" button', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open(ticket, project);

    // Assert
    expect(button('Delete').type).toBe('button');
    expect(dialogs()).toEqual([]);
  });

  it('shows a person the ticket’s project names no "Delete" button, beside the controls that change the ticket', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open(ticket, project);

    // Assert
    expect(buttons().filter(name => name !== 'Help')).toEqual([
      'Save',
      'Add a run',
      'Remove r_2',
      'Remove r_1',
    ]);
  });

  it('asks on "Delete", in a dialog that names the ticket and offers Cancel and "Delete the ticket", sending no request yet', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    await deleteAsked();

    // Assert
    expect(dialogs()).toHaveLength(1);
    expect(dialogText()).toContain('T-12');
    expect(dialogButtons()).toEqual(['Cancel', 'Delete the ticket']);
    server.expectNone({method: 'POST', url: DELETION});
  });

  it('deletes the ticket once "Delete the ticket" is pressed, saying nothing in the body, then shows the Tickets page', async () => {
    // Arrange
    await open(ticket, project);
    await deleteAsked();

    // Act
    inDialog('Delete the ticket').click();

    // Assert
    const asked = await askedToChange(DELETION);
    expect(asked.request.body).toEqual({});
    asked.flush(null, NO_CONTENT);
    const list = await askedFor('/api/tickets');
    list.flush({tickets: [], next: null});
    const choice = await askedFor('/api/projects');
    choice.flush({projects: [project]});
    await drained();
    expect(headings()).toEqual(['Tickets']);
    expect(TestBed.inject(Location).path()).toBe('/tickets');
    expect(dialog()).toBeNull();
  });

  it('deletes nothing where Cancel is pressed in the dialog, and stays on the ticket’s page', async () => {
    // Arrange
    await open(ticket, project);
    await deleteAsked();

    // Act
    inDialog('Cancel').click();

    // Assert
    await settled();
    server.expectNone({method: 'POST', url: DELETION});
    expect(dialog()).toBeNull();
    expect(headings()).toEqual(['Ticket T-12']);
    expect(TestBed.inject(Location).path()).toBe('/tickets/T-12');
  });

  it('says in the server’s words why it refused to delete the ticket, and stays on the ticket’s page', async () => {
    // Arrange
    const reason = 'Only an administrator may delete a ticket.';
    await open(ticket, project);
    await deleteAsked();

    // Act
    inDialog('Delete the ticket').click();

    // Assert
    const asked = await askedToChange(DELETION);
    asked.flush({reason}, {status: 403, statusText: 'Forbidden'});
    await drained();
    expect(alerts()).toEqual([reason]);
    expect(headings()).toEqual(['Ticket T-12']);
  });

  it('says why the ticket could not be loaded, and offers to try again', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);

    // Act
    own.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(headings()).toEqual(['Ticket T-12']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttons()).toEqual(['Try again']);
  });

  it('asks for the ticket again on "Try again", shows what the server then gives, and moves the focus to the page’s heading', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);
    own.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').focus();

    // Act
    button('Try again').click();

    // Assert
    const again = await askedFor(TICKET);
    again.flush(ticket);
    const named = await askedFor(PROJECT);
    named.flush(project);
    await drained();
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain('Try again');
    expect(field('Title').value).toBe('Fix the till');
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('says "This ticket has no description." to the reader of a ticket that has none, and shows no text set apart', async () => {
    // Arrange
    session = READER;

    // Act
    await open({...ticket, description: ''}, null);

    // Assert
    expect(paragraphs()).toContain('This ticket has no description.');
    expect(page().querySelectorAll('blockquote, figure')).toHaveLength(0);
  });

  it('says above the description that an editor of the ticket wrote it', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(
      [...page().querySelectorAll('figcaption')].map(found =>
        found.textContent.trim()
      )
    ).toEqual(['written by an editor of the ticket']);
  });

  it('shows an editor six lines of the description in its field', async () => {
    // Arrange
    const held = ticket;

    // Act
    await open(held, project);

    // Assert
    const description = field('Description');
    expect(description instanceof HTMLTextAreaElement && description.rows).toBe(
      6
    );
  });

  it('heads the cell of each run that holds its "Remove" button "Change" for an editor', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open(ticket, project);

    // Assert
    expect(columnHeaders()).toEqual([
      'Run',
      'Repository',
      'Kind of work',
      'Outcome',
      'Mark',
      'Received',
      'Change',
    ]);
  });

  it('shows the reader no column "Change" in the table of runs', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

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

  it.each([
    ['no title', ''],
    ['a title of spaces alone', '   '],
    ['a title of 201 characters', 'a'.repeat(201)],
    ['a title of 201 characters outside the basic plane', FACE.repeat(201)],
  ])(
    'refuses to save %s itself, in an alert in the form, sending nothing and keeping what was typed',
    async (_kind, title) => {
      // Arrange
      await open(ticket, project);
      type('Title', title);
      type('Description', 'It adds wrongly on Mondays.');

      // Act
      button('Save').click();

      // Assert
      await drained();
      server.expectNone({method: 'POST', url: TICKET});
      expect(alertsOfTheFormWith('Save')).toEqual([
        'A title has 1 to 200 characters, on one line, and none that does not show.',
      ]);
      expect(alerts()).toEqual([
        'A title has 1 to 200 characters, on one line, and none that does not show.',
      ]);
      expect(field('Title').value).toBe(title);
      expect(field('Description').value).toBe('It adds wrongly on Mondays.');
      expect(statuses()).toEqual([]);
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'refuses to save a description of 10,001 %s itself, in an alert in the form, sending nothing and keeping what was typed',
    async (_kind, character) => {
      // Arrange
      const description = character.repeat(10_001);
      await open(ticket, project);
      type('Description', description);

      // Act
      button('Save').click();

      // Assert
      await drained();
      server.expectNone({method: 'POST', url: TICKET});
      expect(alertsOfTheFormWith('Save')).toEqual([
        'A description has at most 10,000 characters, and none that does not show but a line break or a tab.',
      ]);
      expect(field('Title').value).toBe('Fix the till');
      expect(field('Description').value).toBe(description);
      expect(statuses()).toEqual([]);
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'saves a title of 200 and a description of 10,000 %s, the most a ticket has, counted as the server counts them',
    async (_kind, character) => {
      // Arrange
      const title = character.repeat(200);
      const description = character.repeat(10_000);
      await open(ticket, project);
      type('Title', title);
      type('Description', description);

      // Act
      button('Save').click();

      // Assert
      await drawnWhileWaiting();
      expect(alerts()).toEqual([]);
      const asked = await askedToChange(TICKET);
      expect(asked.request.body).toEqual({
        version: 3,
        title,
        description,
        state: 'in progress',
      });
      asked.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);
      again.flush({...ticket, title, description, version: 4});
      await drained();
      expect(statuses()).toEqual(['T-12 was saved.']);
    }
  );

  it('sends no second save where Save is pressed again before the ticket saved has loaded again, and shows Save as disabled until it has', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const first = await askedToChange(TICKET);
    first.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    await drawnWhileWaiting();
    const disabledMeanwhile = button('Save').getAttribute('aria-disabled');

    // Act
    button('Save').click();

    // Assert
    await drawnWhileWaiting();
    server.expectNone({method: 'POST', url: TICKET});
    expect(disabledMeanwhile).toBe('true');
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();
    expect(button('Save').getAttribute('aria-disabled')).not.toBe('true');
    expect(statuses()).toEqual(['T-12 was saved.']);
    expect(alerts()).toEqual([]);
  });

  it('keeps what was typed while the ticket saved loads again', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const first = await askedToChange(TICKET);
    first.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    await drawnWhileWaiting();
    type('Description', 'Typed while the ticket loads again.');
    choose('State', 'Done');

    // Act
    again.flush({...ticket, title: 'Mend the till', version: 4});

    // Assert
    await drained();
    expect(field('Title').value).toBe('Mend the till');
    expect(field('Description').value).toBe(
      'Typed while the ticket loads again.'
    );
    expect(chosen('State')).toBe('Done');
  });

  it('sends what was typed while the ticket saved loaded again with the version that ticket gave', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const first = await askedToChange(TICKET);
    first.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    await drawnWhileWaiting();
    type('Description', 'Typed while the ticket loads again.');
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();

    // Act
    button('Save').click();

    // Assert
    const second = await askedToChange(TICKET);
    expect(second.request.body).toEqual({
      version: 4,
      title: 'Mend the till',
      description: 'Typed while the ticket loads again.',
      state: 'in progress',
    });
    second.flush(null, NO_CONTENT);
    const afterTheSecond = await askedFor(TICKET);
    afterTheSecond.flush({
      ...ticket,
      title: 'Mend the till',
      description: 'Typed while the ticket loads again.',
      version: 5,
    });
    await drained();
    expect(statuses()).toEqual(['T-12 was saved.']);
  });

  it.each([
    [
      'a save',
      TICKET,
      (): void => {
        button('Save').click();
      },
      'The change was saved, but the ticket could not be loaded again.',
    ],
    [
      'an assignment',
      ASSIGNEE,
      (): void => {
        choose('Assignee', 'grace@example.com');
      },
      'The assignee was changed, but the ticket could not be loaded again.',
    ],
    [
      'an added run',
      RUNS,
      (): void => {
        button('Add r_9').click();
      },
      'The run was added, but the ticket could not be loaded again.',
    ],
    [
      'a removed run',
      REMOVAL,
      (): void => {
        button('Remove r_2').click();
      },
      'The run was removed, but the ticket could not be loaded again.',
    ],
  ])(
    'says after %s the server made that it was made, where only loading the ticket again failed, and offers to try again',
    async (_kind, address, change, words) => {
      // Arrange
      await open(ticket, project);
      await addableShown(addable);
      change();
      const asked = await askedToChange(address);
      asked.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);

      // Act
      again.flush(null, SERVER_FAILED);

      // Assert
      await drained();
      expect(alerts()).toEqual([words]);
      expect(buttons()).toEqual(['Try again']);
    }
  );

  it('shows every control that changes the ticket as disabled while a change is on its way, the chooser of the assignee staying in the keyboard’s reach, and sends nothing more where one is pressed', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);
    button('Save').click();
    const saving = await askedToChange(TICKET);
    await drawnWhileWaiting();
    const disabledMeanwhile = buttons().filter(
      name => button(name).getAttribute('aria-disabled') === 'true'
    );
    const chooserMeanwhile = [
      chooser('Assignee').getAttribute('aria-disabled'),
      chooser('Assignee').disabled,
    ];

    // Act
    button('Remove r_2').click();

    // Assert
    await drawnWhileWaiting();
    server.expectNone({method: 'POST', url: REMOVAL});
    expect(disabledMeanwhile).toEqual([
      'Save',
      'Add r_9',
      'Add r_8',
      'Remove r_2',
      'Remove r_1',
      'Delete',
    ]);
    expect(chooserMeanwhile).toEqual(['true', false]);
    saving.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, version: 4});
    await drained();
    expect(
      buttons().filter(
        name => button(name).getAttribute('aria-disabled') === 'true'
      )
    ).toEqual([]);
    expect(chooser('Assignee').getAttribute('aria-disabled')).not.toBe('true');
    expect(chooser('Assignee').disabled).toBe(false);
  });

  it('moves the focus to the title’s field on "Load the ticket again", whose button goes', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const refused = await askedToChange(TICKET);
    refused.flush({reason}, CONFLICT);
    await drained();

    // Act
    button('Load the ticket again').click();

    // Assert
    const again = await askedFor(TICKET);
    again.flush({...ticket, version: 4});
    await drained();
    expect(document.activeElement).toBe(field('Title'));
  });

  it('says in the server’s words why it refused to remove a run, still showing the run on the ticket', async () => {
    // Arrange
    const reason = 'No ticket has the key T-12.';
    await open(ticket, project);

    // Act
    button('Remove r_2').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    asked.flush({reason}, {status: 404, statusText: 'Not Found'});
    await drained();
    expect(alerts()).toEqual([reason]);
    expect(runLinks()).toEqual([
      '/checkouts/c1/runs/r_2',
      '/checkouts/c2/runs/r_1',
    ]);
    expect(buttons().filter(name => name.startsWith('Remove '))).toEqual([
      'Remove r_2',
      'Remove r_1',
    ]);
  });

  it('moves the focus to "Add a run" once a run is added, whose button goes with the list it was in', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);
    button('Add r_9').focus();

    // Act
    button('Add r_9').click();

    // Assert
    const asked = await askedToChange(RUNS);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({
      ...ticket,
      runs: [
        runOf('r_9', 'c3', 'completed', 'verified', LATER),
        failed,
        completed,
      ],
    });
    await drained();
    expect(document.activeElement).toBe(button('Add a run'));
  });

  it('says that the runs that can be added are loading until the server has given them', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    button('Add a run').click();

    // Assert
    const asked = await askedFor(ADDABLE);
    await drawnWhileWaiting();
    expect(statuses()).toEqual(['Loading the runs that can be added…']);
    asked.flush(addable);
    await drained();
    expect(statuses()).toEqual([]);
  });

  it('says that no run is left to add where the server gives none that can be added', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    await addableShown({runs: []});

    // Assert
    expect(paragraphs()).toContain(
      'No run of this project’s repositories is left to add. A run is listed here once its record is received.'
    );
    expect(buttons().filter(name => name.startsWith('Add r_'))).toEqual([]);
  });

  it('says, where the runs that can be added could not be loaded, that it is those that could not be', async () => {
    // Arrange
    await open(ticket, project);
    button('Add a run').click();
    const asked = await askedFor(ADDABLE);

    // Act
    asked.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([
      `The runs that can be added could not be loaded. ${OTHER_PROBLEM}`,
    ]);
    expect(button('Add a run').getAttribute('aria-expanded')).toBe('true');
    expect(runLinks()).toEqual([
      '/checkouts/c1/runs/r_2',
      '/checkouts/c2/runs/r_1',
    ]);
  });

  it('names with "Add a run" the list of runs it shows, which holds the buttons that add one', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    await addableShown(addable);

    // Assert
    const named = button('Add a run').getAttribute('aria-controls') ?? '';
    const list = document.getElementById(named);
    expect(list?.contains(button('Add r_9'))).toBe(true);
    expect(list?.contains(button('Add r_8'))).toBe(true);
    expect(list?.contains(button('Add a run'))).toBe(false);
  });

  it('says, where the project’s people could not be loaded, that it is the people an assignee is chosen from that could not be, and still shows the ticket’s form', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);
    own.flush(ticket);
    const named = await askedFor(PROJECT);

    // Act
    named.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([
      `The people an assignee is chosen from could not be loaded. ${OTHER_PROBLEM}`,
    ]);
    expect(field('Title').value).toBe('Fix the till');
    expect(labels()).toEqual(['Title', 'Description', 'State']);
    expect(button('Try again').type).toBe('button');
  });

  it('asks for the project’s people again on "Try again" beside that alert, then shows the chooser of the assignee and moves the focus to it', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);
    own.flush(ticket);
    const named = await askedFor(PROJECT);
    named.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').focus();

    // Act
    button('Try again').click();

    // Assert
    const again = await askedFor(PROJECT);
    again.flush(project);
    await drained();
    server.expectNone({method: 'GET', url: TICKET});
    expect(alerts()).toEqual([]);
    expect(choices('Assignee')).toEqual([
      'Nobody',
      'ada@example.com',
      'grace@example.com',
    ]);
    expect(buttons()).not.toContain('Try again');
    expect(document.activeElement).toBe(chooser('Assignee'));
    expect(chooser('Assignee').tabIndex).toBe(0);
  });

  it.each([
    [
      'the ticket is assigned',
      ASSIGNEE,
      (): void => {
        choose('Assignee', 'grace@example.com');
      },
      {assignee: 'grace@example.com'},
    ],
    [
      'a run is added',
      RUNS,
      (): void => {
        button('Add r_9').click();
      },
      {
        runs: [
          runOf('r_9', 'c3', 'completed', 'verified', LATER),
          failed,
          completed,
        ],
      },
    ],
  ])(
    'keeps what was typed in the form where %s',
    async (_kind, address, change, changed) => {
      // Arrange
      await open(ticket, project);
      await addableShown(addable);
      type('Title', 'Mend the till');
      type('Description', 'Not saved yet.');
      choose('State', 'Done');

      // Act
      change();

      // Assert
      const asked = await askedToChange(address);
      asked.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);
      again.flush({...ticket, ...changed});
      await drained();
      expect(field('Title').value).toBe('Mend the till');
      expect(field('Description').value).toBe('Not saved yet.');
      expect(chosen('State')).toBe('Done');
    }
  );

  it('starts anew where another ticket is opened: what the page said of the last change, what was typed, and the list of runs that can be added', async () => {
    // Arrange
    const other = {
      ...ticket,
      key: 'T-13',
      title: 'Count the stock',
      description: '',
      state: 'open',
      assignee: null,
      assigneeInProject: false,
      project: {id: 'p_2', name: 'Tools'},
      version: 1,
      runs: [],
    };
    await open(ticket, project);
    await addableShown(addable);
    type('Title', '');
    button('Save').click();
    await drained();
    const saidBefore = alerts();

    // Act
    await harness.navigateByUrl('/tickets/T-13');

    // Assert
    const own = await askedFor('/api/tickets/T-13');
    own.flush(other);
    const named = await askedFor('/api/projects/p_2');
    named.flush({...project, id: 'p_2', name: 'Tools', people: []});
    await drained();
    expect(saidBefore).toEqual([
      'A title has 1 to 200 characters, on one line, and none that does not show.',
    ]);
    expect(headings()).toEqual(['Ticket T-13']);
    expect(alerts()).toEqual([]);
    expect(field('Title').value).toBe('Count the stock');
    expect(field('Description').value).toBe('');
    expect(chosen('State')).toBe('Open');
    expect(chosen('Assignee')).toBe('Nobody');
    expect(button('Add a run').getAttribute('aria-expanded')).toBe('false');
    expect(buttons().filter(name => name.startsWith('Add r_'))).toEqual([]);
  });

  it('asks in the dialog, described by its sentences, whether to delete the ticket, naming it by its key as an identifier in its title and in its sentences', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    await deleteAsked();

    // Assert
    const described = dialog()?.getAttribute('aria-describedby') ?? '';
    expect(dialogText()).toBe(
      'Delete ticket T-12? T-12 will be deleted with its description and its list of runs, and cannot be brought back. The runs themselves are kept. Cancel Delete the ticket'
    );
    expect(
      document
        .getElementById(described)
        ?.textContent.replace(/\s+/g, ' ')
        .trim()
    ).toBe(
      'T-12 will be deleted with its description and its list of runs, and cannot be brought back. The runs themselves are kept.'
    );
    expect(
      [...(dialog()?.querySelectorAll('.identifier') ?? [])].map(found =>
        found.textContent.trim()
      )
    ).toEqual(['T-12', 'T-12']);
  });

  it('closes the dialog that asks before a deletion where the page is left, deleting nothing', async () => {
    // Arrange
    await open(ticket, project);
    await deleteAsked();

    // Act
    await harness.navigateByUrl('/runs');

    // Assert
    const runs = await askedFor('/api/runs');
    runs.flush({runs: [], next: null});
    await drained();
    await vi.waitFor(() => {
      expect(dialogs()).toEqual([]);
    });
    server.expectNone({method: 'POST', url: DELETION});
    expect(headings()).toEqual(['Runs']);
  });

  it('stays on the page somebody went to while the deletion was on its way, once the server has deleted the ticket', async () => {
    // Arrange
    await open(ticket, project);
    await deleteAsked();
    inDialog('Delete the ticket').click();
    const asked = await askedToChange(DELETION);
    await harness.navigateByUrl('/runs');
    const runs = await askedFor('/api/runs');
    runs.flush({runs: [], next: null});

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(TestBed.inject(Location).path()).toBe('/runs');
    expect(headings()).toEqual(['Runs']);
    server.expectNone({method: 'GET', url: '/api/tickets'});
  });

  it.each([
    [
      'two versions on and another description',
      {description: 'Somebody else’s words.', version: 5},
    ],
    ['two versions on and the words that were saved', {version: 5}],
    ['one version on and another title', {title: 'Sell the till', version: 4}],
    ['one version on and another state', {state: 'done', version: 4}],
    [
      'one version on and another description',
      {description: 'Somebody else’s words.', version: 4},
    ],
    ['the version the save was made on', {version: 3}],
  ])(
    'says, where the ticket loaded after a save is %s, that somebody changed it meanwhile, keeps what was typed, and offers to load the ticket again',
    async (_kind, changedByAnother) => {
      // Arrange
      await open(ticket, project);
      type('Title', 'Mend the till');
      button('Save').click();
      const asked = await askedToChange(TICKET);
      asked.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);

      // Act
      again.flush({...ticket, title: 'Mend the till', ...changedByAnother});

      // Assert
      await drained();
      expect(alertsOfTheFormWith('Save')).toEqual([CHANGED_SINCE_SAVED]);
      expect(alerts()).toEqual([CHANGED_SINCE_SAVED]);
      expect(button('Load the ticket again').type).toBe('button');
      expect(field('Title').value).toBe('Mend the till');
      expect(field('Description').value).toBe(
        'It adds wrongly.\nSee the receipt.'
      );
      expect(chosen('State')).toBe('In progress');
    }
  );

  it('sends the next Save with the version the form was filled from, not the one somebody else’s change gave, where the ticket loaded after a save was changed meanwhile', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const first = await askedToChange(TICKET);
    first.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({
      ...ticket,
      title: 'Mend the till',
      description: 'Somebody else’s words.',
      version: 5,
    });
    await drained();

    // Act
    button('Save').click();

    // Assert
    const second = await askedToChange(TICKET);
    expect(second.request.body).toEqual({
      version: 3,
      title: 'Mend the till',
      description: 'It adds wrongly.\nSee the receipt.',
      state: 'in progress',
    });
    second.flush({reason}, CONFLICT);
    await drained();
    expect(alerts()).toEqual([reason]);
    expect(field('Description').value).toBe(
      'It adds wrongly.\nSee the receipt.'
    );
  });

  it('holds what the server gives, at its version, once "Load the ticket again" is pressed where the ticket loaded after a save was changed meanwhile', async () => {
    // Arrange
    const changed = {
      ...ticket,
      title: 'Mend the till',
      description: 'Somebody else’s words.',
      version: 5,
    };
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const first = await askedToChange(TICKET);
    first.flush(null, NO_CONTENT);
    const afterTheSave = await askedFor(TICKET);
    afterTheSave.flush(changed);
    await drained();
    button('Load the ticket again').click();
    const again = await askedFor(TICKET);
    again.flush(changed);
    await drained();
    const saidOnceLoaded = alerts();
    const heldOnceLoaded = field('Description').value;

    // Act
    button('Save').click();

    // Assert
    const second = await askedToChange(TICKET);
    expect(saidOnceLoaded).toEqual([]);
    expect(heldOnceLoaded).toBe('Somebody else’s words.');
    expect(second.request.body).toEqual({
      version: 5,
      title: 'Mend the till',
      description: 'Somebody else’s words.',
      state: 'in progress',
    });
    second.flush(null, NO_CONTENT);
    const afterTheSecond = await askedFor(TICKET);
    afterTheSecond.flush({...changed, version: 6});
    await drained();
    expect(alerts()).toEqual([]);
    expect(statuses()).toEqual(['T-12 was saved.']);
  });

  it('says that somebody changed the ticket meanwhile, and sends the next Save with the version the form was filled from, where the ticket saved could not be loaded again and "Try again" then gives another’s change', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const first = await askedToChange(TICKET);
    first.flush(null, NO_CONTENT);
    const failing = await askedFor(TICKET);
    failing.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').click();
    const again = await askedFor(TICKET);
    again.flush({
      ...ticket,
      title: 'Mend the till',
      description: 'Somebody else’s words.',
      version: 5,
    });
    await peopleGivenWhereAsked();
    const saidOnceLoaded = alerts();

    // Act
    button('Save').click();

    // Assert
    const second = await askedToChange(TICKET);
    expect(saidOnceLoaded).toEqual([CHANGED_SINCE_SAVED]);
    expect(second.request.body).toEqual({
      version: 3,
      title: 'Mend the till',
      description: 'It adds wrongly.\nSee the receipt.',
      state: 'in progress',
    });
    second.flush({reason}, CONFLICT);
    await drained();
    expect(alerts()).toEqual([reason]);
  });

  it('sends the next Save with the version the saved ticket gave, where the ticket saved could not be loaded again and "Try again" then gives it as it was saved', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const first = await askedToChange(TICKET);
    first.flush(null, NO_CONTENT);
    const failing = await askedFor(TICKET);
    failing.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').click();
    const again = await askedFor(TICKET);
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await peopleGivenWhereAsked();
    const saidOnceLoaded = alerts();

    // Act
    button('Save').click();

    // Assert
    const second = await askedToChange(TICKET);
    expect(saidOnceLoaded).toEqual([]);
    expect(second.request.body).toEqual({
      version: 4,
      title: 'Mend the till',
      description: 'It adds wrongly.\nSee the receipt.',
      state: 'in progress',
    });
    second.flush(null, NO_CONTENT);
    const afterTheSecond = await askedFor(TICKET);
    afterTheSecond.flush({...ticket, title: 'Mend the till', version: 5});
    await drained();
    expect(statuses()).toEqual(['T-12 was saved.']);
  });

  it('puts a choice of assignee made while another change is on its way back to what the chooser held, sending nothing', async () => {
    // Arrange
    await open(ticket, project);
    button('Save').click();
    const saving = await askedToChange(TICKET);
    await drawnWhileWaiting();

    // Act
    choose('Assignee', 'grace@example.com');

    // Assert
    await drawnWhileWaiting();
    server.expectNone({method: 'POST', url: ASSIGNEE});
    expect(chosen('Assignee')).toBe('ada@example.com');
    expect(chooser('Assignee').value).toBe('ada@example.com');
    expect(statusesOfTheAssigneeForm()).toEqual([NOT_ASSIGNED_MEANWHILE]);
    expect(statuses()).toEqual([NOT_ASSIGNED_MEANWHILE]);
    saving.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, version: 4});
    await drained();
    expect(chosen('Assignee')).toBe('ada@example.com');
    expect(statusesOfTheAssigneeForm()).toEqual([NOT_ASSIGNED_MEANWHILE]);
    expect(statuses()).toEqual(['T-12 was saved.', NOT_ASSIGNED_MEANWHILE]);
    expect(alerts()).toEqual([]);
  });

  it('keeps the focus on the chooser of the assignee, which stays in the keyboard’s reach, through an assignment the server makes', async () => {
    // Arrange
    await open(ticket, project);
    chooser('Assignee').focus();

    // Act
    choose('Assignee', 'grace@example.com');

    // Assert
    const asked = await askedToChange(ASSIGNEE);
    await drawnWhileWaiting();
    const reachableMeanwhile = !chooser('Assignee').disabled;
    const focusedMeanwhile = document.activeElement === chooser('Assignee');
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, assignee: 'grace@example.com'});
    await drained();
    expect(reachableMeanwhile).toBe(true);
    expect(focusedMeanwhile).toBe(true);
    expect(document.activeElement).toBe(chooser('Assignee'));
    expect(chosen('Assignee')).toBe('grace@example.com');
  });

  it('keeps the focus on the chooser of the assignee, which stays in the keyboard’s reach, through an assignment the server refuses', async () => {
    // Arrange
    const reason = 'This project does not name grace@example.com.';
    await open(ticket, project);
    chooser('Assignee').focus();

    // Act
    choose('Assignee', 'grace@example.com');

    // Assert
    const asked = await askedToChange(ASSIGNEE);
    await drawnWhileWaiting();
    const reachableMeanwhile = !chooser('Assignee').disabled;
    asked.flush({reason}, CONFLICT);
    await drained();
    expect(reachableMeanwhile).toBe(true);
    expect(document.activeElement).toBe(chooser('Assignee'));
    expect(alerts()).toEqual([reason]);
  });

  it('asks again for the runs that can be added once a run is removed while their list is open, and offers the run removed', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);

    // Act
    button('Remove r_2').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: [completed]});
    const addableAgain = await askedFor(ADDABLE);
    addableAgain.flush({runs: [failed, ...addable.runs]});
    await drained();
    expect(button('Add a run').getAttribute('aria-expanded')).toBe('true');
    expect(buttons().filter(name => name.startsWith('Add r_'))).toEqual([
      'Add r_2',
      'Add r_9',
      'Add r_8',
    ]);
    expect(runLinks()).toEqual(['/checkouts/c2/runs/r_1']);
  });

  it('asks for no runs that can be added once a run is removed while their list is closed', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    button('Remove r_2').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: [completed]});
    await drained();
    server.expectNone({method: 'GET', url: ADDABLE});
    expect(button('Add a run').getAttribute('aria-expanded')).toBe('false');
  });

  it('shows every control that changes the ticket as disabled while the ticket is read again after a change, the chooser of the assignee staying in the keyboard’s reach, until the ticket read again has come', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);
    button('Save').click();
    const saving = await askedToChange(TICKET);
    saving.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    await drawnWhileWaiting();
    const disabledMeanwhile = buttons().filter(
      name => button(name).getAttribute('aria-disabled') === 'true'
    );
    const chooserMeanwhile = [
      chooser('Assignee').getAttribute('aria-disabled'),
      chooser('Assignee').disabled,
    ];

    // Act
    again.flush({...ticket, version: 4});

    // Assert
    await drained();
    expect(disabledMeanwhile).toEqual([
      'Save',
      'Add r_9',
      'Add r_8',
      'Remove r_2',
      'Remove r_1',
      'Delete',
    ]);
    expect(chooserMeanwhile).toEqual(['true', false]);
    expect(
      buttons().filter(
        name => button(name).getAttribute('aria-disabled') === 'true'
      )
    ).toEqual([]);
    expect(chooser('Assignee').getAttribute('aria-disabled')).not.toBe('true');
    expect(chooser('Assignee').disabled).toBe(false);
  });

  it('sends nothing where "Remove" of another run is pressed while the ticket is read again after a removal', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').click();
    const first = await askedToChange(REMOVAL);
    first.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    await drawnWhileWaiting();

    // Act
    button('Remove r_1').click();

    // Assert
    await drawnWhileWaiting();
    server.expectNone({method: 'POST', url: REMOVAL});
    again.flush({...ticket, runs: [completed]});
    await drained();
    expect(runLinks()).toEqual(['/checkouts/c2/runs/r_1']);
    expect(alerts()).toEqual([]);
  });

  it('removes another run once the ticket read again after a removal has come', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').click();
    const first = await askedToChange(REMOVAL);
    first.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: [completed]});
    await drained();

    // Act
    button('Remove r_1').click();

    // Assert
    const second = await askedToChange(REMOVAL);
    expect(second.request.body).toEqual({checkout: 'c2', run: 'r_1'});
    second.flush(null, NO_CONTENT);
    const afterTheSecond = await askedFor(TICKET);
    afterTheSecond.flush({...ticket, runs: []});
    await drained();
    expect(paragraphs()).toContain('No runs work on this ticket yet.');
    expect(alerts()).toEqual([]);
  });

  it('puts a choice of assignee made while the ticket is read again after a save back to what the chooser held, sending nothing', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const saving = await askedToChange(TICKET);
    saving.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    await drawnWhileWaiting();

    // Act
    choose('Assignee', 'grace@example.com');

    // Assert
    await drawnWhileWaiting();
    server.expectNone({method: 'POST', url: ASSIGNEE});
    expect(chosen('Assignee')).toBe('ada@example.com');
    expect(chooser('Assignee').value).toBe('ada@example.com');
    expect(statusesOfTheAssigneeForm()).toEqual([NOT_ASSIGNED_MEANWHILE]);
    expect(statuses()).toEqual(['T-12 was saved.', NOT_ASSIGNED_MEANWHILE]);
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();
    expect(chosen('Assignee')).toBe('ada@example.com');
    expect(statusesOfTheAssigneeForm()).toEqual([NOT_ASSIGNED_MEANWHILE]);
    expect(statuses()).toEqual(['T-12 was saved.', NOT_ASSIGNED_MEANWHILE]);
    expect(alerts()).toEqual([]);
  });

  it('shows the controls that change the ticket as available again, and sends a change, once "Try again" has given the ticket that could not be read again after a change', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').click();
    const first = await askedToChange(REMOVAL);
    first.flush(null, NO_CONTENT);
    const failing = await askedFor(TICKET);
    failing.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').click();
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: [completed]});
    await peopleGivenWhereAsked();
    const disabledOnceLoaded = buttons().filter(
      name => button(name).getAttribute('aria-disabled') === 'true'
    );
    const chooserOnceLoaded = chooser('Assignee').getAttribute('aria-disabled');

    // Act
    button('Remove r_1').click();

    // Assert
    const second = await askedToChange(REMOVAL);
    expect(disabledOnceLoaded).toEqual([]);
    expect(chooserOnceLoaded).not.toBe('true');
    expect(second.request.body).toEqual({checkout: 'c2', run: 'r_1'});
    second.flush(null, NO_CONTENT);
    const afterTheSecond = await askedFor(TICKET);
    afterTheSecond.flush({...ticket, runs: []});
    await drained();
    expect(paragraphs()).toContain('No runs work on this ticket yet.');
  });

  it('leaves the focus where the page’s own "Try again" put it, on the heading, once the people come with the ticket read again, where a second try for the people had failed before', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);
    own.flush(ticket);
    const named = await askedFor(PROJECT);
    named.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').click();
    const namedAgain = await askedFor(PROJECT);
    namedAgain.flush(null, SERVER_FAILED);
    await drained();
    button('Remove r_2').click();
    const removal = await askedToChange(REMOVAL);
    removal.flush(null, NO_CONTENT);
    const failing = await askedFor(TICKET);
    failing.flush(null, SERVER_FAILED);
    await drained();
    const offeredOnceTheTicketFailed = buttons();

    // Act
    button('Try again').click();

    // Assert
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: [completed]});
    const people = await askedFor(PROJECT);
    people.flush(project);
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(offeredOnceTheTicketFailed).toEqual(['Try again']);
    expect(chosen('Assignee')).toBe('ada@example.com');
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('gives the focus to no chooser of the assignee where another ticket is opened and its project’s people come, where a second try for the people of the ticket before had failed', async () => {
    // Arrange
    const other = {
      ...ticket,
      key: 'T-13',
      title: 'Count the stock',
      project: {id: 'p_2', name: 'Tools'},
      assignee: null,
      assigneeInProject: false,
      runs: [],
    };
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);
    own.flush(ticket);
    const named = await askedFor(PROJECT);
    named.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').click();
    const namedAgain = await askedFor(PROJECT);
    namedAgain.flush(null, SERVER_FAILED);
    await drained();

    // Act
    await harness.navigateByUrl('/tickets/T-13');

    // Assert
    const next = await askedFor('/api/tickets/T-13');
    next.flush(other);
    const people = await askedFor('/api/projects/p_2');
    people.flush({...project, id: 'p_2', name: 'Tools'});
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(headings()).toEqual(['Ticket T-13']);
    expect(chosen('Assignee')).toBe('Nobody');
    expect(document.activeElement).not.toBe(chooser('Assignee'));
  });

  it('gives the focus to the chooser of the assignee where a second "Try again" for the people brings them after the first had failed', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);
    own.flush(ticket);
    const named = await askedFor(PROJECT);
    named.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').click();
    const namedAgain = await askedFor(PROJECT);
    namedAgain.flush(null, SERVER_FAILED);
    await drained();

    // Act
    button('Try again').click();

    // Assert
    const people = await askedFor(PROJECT);
    people.flush(project);
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(alerts()).toEqual([]);
    expect(document.activeElement).toBe(chooser('Assignee'));
    expect(chooser('Assignee').tabIndex).toBe(0);
  });

  /** Shows T-12 with a choice of assignee put back while a save was on its way, the save made and the ticket read again. */
  async function choicePutBackAndTheSaveEnded(): Promise<void> {
    await open(ticket, project);
    await addableShown(addable);
    button('Save').click();
    const saving = await askedToChange(TICKET);
    await drawnWhileWaiting();
    choose('Assignee', 'grace@example.com');
    await drawnWhileWaiting();
    saving.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, version: 4});
    await drained();
  }

  it('still says that the choice of assignee was put back once the save it waited for is refused', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';
    await open(ticket, project);
    button('Save').click();
    const saving = await askedToChange(TICKET);
    await drawnWhileWaiting();
    choose('Assignee', 'grace@example.com');
    await drawnWhileWaiting();

    // Act
    saving.flush({reason}, CONFLICT);

    // Assert
    await drained();
    expect(alerts()).toEqual([reason]);
    expect(statusesOfTheAssigneeForm()).toEqual([NOT_ASSIGNED_MEANWHILE]);
    expect(statuses()).toEqual([NOT_ASSIGNED_MEANWHILE]);
  });

  it.each([
    [
      '"Save" is pressed',
      TICKET,
      (): void => {
        button('Save').click();
      },
    ],
    [
      'an assignee is chosen',
      ASSIGNEE,
      (): void => {
        choose('Assignee', 'grace@example.com');
      },
    ],
    [
      'a run is added',
      RUNS,
      (): void => {
        button('Add r_9').click();
      },
    ],
    [
      'a run is removed',
      REMOVAL,
      (): void => {
        button('Remove r_2').click();
      },
    ],
  ])(
    'says no longer that a choice of assignee was put back once %s',
    async (_change, address, change) => {
      // Arrange
      const reason = 'Not now.';
      await choicePutBackAndTheSaveEnded();
      const saidBefore = statusesOfTheAssigneeForm();

      // Act
      change();

      // Assert
      const asked = await askedToChange(address);
      await drawnWhileWaiting();
      const saidMeanwhile = statusesOfTheAssigneeForm();
      asked.flush({reason}, CONFLICT);
      await drained();
      expect(saidBefore).toEqual([NOT_ASSIGNED_MEANWHILE]);
      expect(saidMeanwhile).toEqual([]);
      expect(statusesOfTheAssigneeForm()).toEqual([]);
    }
  );

  it('says nothing of a choice of assignee put back on the ticket before, where another ticket is opened', async () => {
    // Arrange
    const other = {
      ...ticket,
      key: 'T-13',
      title: 'Count the stock',
      project: {id: 'p_2', name: 'Tools'},
      assignee: null,
      assigneeInProject: false,
      runs: [],
    };
    await choicePutBackAndTheSaveEnded();
    const saidBefore = statusesOfTheAssigneeForm();

    // Act
    await harness.navigateByUrl('/tickets/T-13');

    // Assert
    const next = await askedFor('/api/tickets/T-13');
    next.flush(other);
    const people = await askedFor('/api/projects/p_2');
    people.flush({...project, id: 'p_2', name: 'Tools'});
    await drained();
    expect(saidBefore).toEqual([NOT_ASSIGNED_MEANWHILE]);
    expect(headings()).toEqual(['Ticket T-13']);
    expect(statusesOfTheAssigneeForm()).toEqual([]);
    expect(statuses()).toEqual([]);
  });

  it('leaves the focus in the field "Description", put there while the people were asked for again, once the people come after "Try again"', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);
    own.flush(ticket);
    const named = await askedFor(PROJECT);
    named.flush(null, SERVER_FAILED);
    await drained();
    const pressed = button('Try again');
    pressed.focus();
    pressed.click();
    const again = await askedFor(PROJECT);
    await drawnWhileWaiting();
    field('Description').focus();

    // Act
    again.flush(project);

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(choices('Assignee')).toEqual([
      'Nobody',
      'ada@example.com',
      'grace@example.com',
    ]);
    expect(document.activeElement).toBe(field('Description'));
  });

  /** The ticket T-13 of the project Tools, open, given to nobody, with one run on it. */
  const another = {
    ...ticket,
    key: 'T-13',
    title: 'Count the stock',
    description: '',
    state: 'open',
    project: {id: 'p_2', name: 'Tools'},
    assignee: null,
    assigneeInProject: false,
    runs: [completed],
  };
  const ANOTHER = '/api/tickets/T-13';

  /** Goes to the page of T-13 and answers what it asks for; a request of the page before may still wait. */
  async function anotherOpened(): Promise<void> {
    await harness.navigateByUrl('/tickets/T-13');
    const next = await askedFor(ANOTHER);
    next.flush(another);
    const people = await askedFor('/api/projects/p_2');
    people.flush({...project, id: 'p_2', name: 'Tools'});
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
  }

  const REFUSED_NOW = 'Not now.';

  /** The changes other than a save, each asked for and refused by the server with status 409. */
  const REFUSALS: ReadonlyArray<readonly [string, () => Promise<void>]> = [
    [
      'an assignment was refused',
      async (): Promise<void> => {
        choose('Assignee', 'grace@example.com');
        const asked = await askedToChange(ASSIGNEE);
        asked.flush({reason: REFUSED_NOW}, CONFLICT);
        await drained();
      },
    ],
    [
      'a run was not added',
      async (): Promise<void> => {
        await addableShown(addable);
        button('Add r_9').click();
        const asked = await askedToChange(RUNS);
        asked.flush({reason: REFUSED_NOW}, CONFLICT);
        await drained();
      },
    ],
    [
      'a run was not removed',
      async (): Promise<void> => {
        button('Remove r_2').click();
        const asked = await askedToChange(REMOVAL);
        asked.flush({reason: REFUSED_NOW}, CONFLICT);
        await drained();
      },
    ],
    [
      'the ticket was not deleted',
      async (): Promise<void> => {
        await deleteAsked();
        inDialog('Delete the ticket').click();
        const asked = await askedToChange(DELETION);
        asked.flush({reason: REFUSED_NOW}, CONFLICT);
        await drained();
      },
    ],
  ];

  it('gives an editor, beside the form, the facts the form does not hold: the project, who made the ticket, when, and when it was last changed', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    const named = [...page().querySelectorAll('dt')].map(term =>
      term.textContent.replace(/\s+/g, ' ').trim()
    );

    // Assert
    expect(named).toEqual(['Project', 'Made by', 'Made', 'Last changed']);
  });

  it.each([
    ['an assignee its project names', {}],
    ['no assignee', {assignee: null, assigneeInProject: false}],
  ])(
    'gives no hint under the chooser of the assignee where the ticket has %s',
    async (_kind, held) => {
      // Arrange
      const shown = {...ticket, ...held};

      // Act
      await open(shown, project);

      // Assert
      expect(page().querySelector('mat-hint')).toBeNull();
      expect(page().textContent).not.toContain('no longer in the project');
    }
  );

  it('closes the list of the runs that can be added on a second press of "Add a run"', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);
    const offeredWhileOpen = buttons().filter(name =>
      name.startsWith('Add r_')
    );

    // Act
    button('Add a run').click();

    // Assert
    await drained();
    expect(offeredWhileOpen).toEqual(['Add r_9', 'Add r_8']);
    expect(button('Add a run').getAttribute('aria-expanded')).toBe('false');
    expect(buttons().filter(name => name.startsWith('Add r_'))).toEqual([]);
  });

  it('says nothing of a title left empty where the form is sent, as Enter in a field sends it, while another change is on its way', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').click();
    const removal = await askedToChange(REMOVAL);
    await drawnWhileWaiting();
    type('Title', '');

    // Act
    button('Save').form?.dispatchEvent(
      new Event('submit', {bubbles: true, cancelable: true})
    );

    // Assert
    await drawnWhileWaiting();
    server.expectNone({method: 'POST', url: TICKET});
    expect(alerts()).toEqual([]);
    removal.flush({reason: REFUSED_NOW}, CONFLICT);
    await drained();
    expect(alerts()).toEqual([REFUSED_NOW]);
  });

  it('says no longer that the ticket was saved once a save with the title left empty is refused by the page', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const saving = await askedToChange(TICKET);
    saving.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();
    const saidBefore = statuses();
    type('Title', '');

    // Act
    button('Save').click();

    // Assert
    await drained();
    server.expectNone({method: 'POST', url: TICKET});
    expect(saidBefore).toEqual(['T-12 was saved.']);
    expect(statuses()).toEqual([]);
    expect(alerts()).toEqual([
      'A title has 1 to 200 characters, on one line, and none that does not show.',
    ]);
  });

  it('opens no dialog where "Delete" is pressed while another change is on its way', async () => {
    // Arrange
    await open(ticket, project);
    button('Save').click();
    const saving = await askedToChange(TICKET);
    await drawnWhileWaiting();

    // Act
    button('Delete').click();

    // Assert
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(dialogs()).toEqual([]);
    saving.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, version: 4});
    await drained();
    expect(dialogs()).toEqual([]);
  });

  it('opens one dialog where "Delete" is pressed twice', async () => {
    // Arrange
    await open(ticket, project);
    await deleteAsked();

    // Act
    button('Delete').click();

    // Assert
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(dialogs()).toHaveLength(1);
    server.expectNone({method: 'POST', url: DELETION});
  });

  it('asks again on "Delete" after the dialog was declined with "Cancel"', async () => {
    // Arrange
    await open(ticket, project);
    await deleteAsked();
    inDialog('Cancel').click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(dialogs()).toEqual([]);
    });

    // Act
    await deleteAsked();

    // Assert
    expect(dialogs()).toHaveLength(1);
    expect(dialogButtons()).toEqual(['Cancel', 'Delete the ticket']);
    server.expectNone({method: 'POST', url: DELETION});
  });

  it('deletes nothing where the dialog is closed with no answer, as Escape closes it', async () => {
    // Arrange
    await open(ticket, project);
    await deleteAsked();

    // Act
    TestBed.inject(MatDialog).closeAll();

    // Assert
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(dialogs()).toEqual([]);
    });
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    server.expectNone({method: 'POST', url: DELETION});
    expect(headings()).toEqual(['Ticket T-12']);
    expect(alerts()).toEqual([]);
  });

  it('says only why the ticket could not be loaded where "Load the ticket again" fails, a change made before it having been read since', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';
    await open(ticket, project);
    button('Remove r_2').click();
    const removal = await askedToChange(REMOVAL);
    removal.flush(null, NO_CONTENT);
    const afterTheRemoval = await askedFor(TICKET);
    afterTheRemoval.flush({...ticket, runs: [completed]});
    await drained();
    type('Title', 'Mend the till');
    button('Save').click();
    const refused = await askedToChange(TICKET);
    refused.flush({reason}, CONFLICT);
    await drained();
    button('Load the ticket again').click();
    const failing = await askedFor(TICKET);

    // Act
    failing.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });

  it('says only why another ticket could not be loaded, where the ticket before could not be read again after a change made to it', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').click();
    const removal = await askedToChange(REMOVAL);
    removal.flush(null, NO_CONTENT);
    const afterTheRemoval = await askedFor(TICKET);
    afterTheRemoval.flush(null, SERVER_FAILED);
    await drained();
    const saidOfTheTicketBefore = alerts();
    await harness.navigateByUrl('/tickets/T-13');
    const next = await askedFor(ANOTHER);

    // Act
    next.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(saidOfTheTicketBefore).toEqual([
      'The run was removed, but the ticket could not be loaded again.',
    ]);
    expect(headings()).toEqual(['Ticket T-13']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
  });

  it('says nothing on another ticket, and reads it once, where a save of the ticket before is made after the other was opened', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const saving = await askedToChange(TICKET);
    await anotherOpened();

    // Act
    saving.flush(null, NO_CONTENT);

    // Assert
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    server.expectNone({method: 'GET', url: ANOTHER});
    server.expectNone({method: 'GET', url: TICKET});
    await drained();
    expect(headings()).toEqual(['Ticket T-13']);
    expect(statuses()).toEqual([]);
    expect(alerts()).toEqual([]);
    expect(field('Title').value).toBe('Count the stock');
  });

  it('says nothing on another ticket where a save of the ticket before is refused after the other was opened', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const saving = await askedToChange(TICKET);
    await anotherOpened();

    // Act
    saving.flush({reason}, CONFLICT);

    // Assert
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    await drained();
    expect(headings()).toEqual(['Ticket T-13']);
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain('Load the ticket again');
  });

  it('offers the controls of another ticket at once while a change of the ticket before is on its way, and holds a change of the other until that one ends', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').click();
    const removal = await askedToChange(REMOVAL);
    await anotherOpened();
    const disabledOnArrival = buttons().filter(
      name => button(name).getAttribute('aria-disabled') === 'true'
    );
    type('Title', 'Count all the stock');
    button('Save').click();
    const saving = await askedToChange(ANOTHER);
    await drawnWhileWaiting();

    // Act
    removal.flush(null, NO_CONTENT);

    // Assert
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    server.expectNone({method: 'GET', url: ANOTHER});
    server.expectNone({method: 'GET', url: TICKET});
    expect(disabledOnArrival).toEqual([]);
    expect(button('Save').getAttribute('aria-disabled')).toBe('true');
    expect(chooser('Assignee').getAttribute('aria-disabled')).toBe('true');
    saving.flush({reason: REFUSED_NOW}, CONFLICT);
    await drained();
    expect(button('Save').getAttribute('aria-disabled')).not.toBe('true');
    expect(alerts()).toEqual([REFUSED_NOW]);
  });

  it.each(REFUSALS)(
    'says no longer that %s once the next change is asked for',
    async (_kind, refused) => {
      // Arrange
      await open(ticket, project);
      await refused();
      const saidBefore = alerts();

      // Act
      button('Save').click();

      // Assert
      const saving = await askedToChange(TICKET);
      await drawnWhileWaiting();
      const saidMeanwhile = alerts();
      saving.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);
      again.flush({...ticket, version: 4});
      await drained();
      expect(saidBefore).toEqual([REFUSED_NOW]);
      expect(saidMeanwhile).toEqual([]);
      expect(alerts()).toEqual([]);
    }
  );

  it('says no longer that the ticket was saved once the next change is asked for', async () => {
    // Arrange
    await open(ticket, project);
    button('Save').click();
    const saving = await askedToChange(TICKET);
    saving.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, version: 4});
    await drained();
    const saidBefore = statuses();

    // Act
    button('Remove r_2').click();

    // Assert
    const removal = await askedToChange(REMOVAL);
    await drawnWhileWaiting();
    const saidMeanwhile = statuses();
    removal.flush({reason: REFUSED_NOW}, CONFLICT);
    await drained();
    expect(saidBefore).toEqual(['T-12 was saved.']);
    expect(saidMeanwhile).toEqual([]);
    expect(statuses()).toEqual([]);
  });

  it.each([
    ...REFUSALS,
    [
      'a save was refused as made on a version no longer the ticket’s',
      async (): Promise<void> => {
        type('Title', 'Mend the till');
        button('Save').click();
        const asked = await askedToChange(TICKET);
        asked.flush({reason: REFUSED_NOW}, CONFLICT);
        await drained();
      },
    ],
  ] satisfies typeof REFUSALS)(
    'says nothing on another ticket of what the ticket before said: that %s',
    async (_kind, refused) => {
      // Arrange
      await open(ticket, project);
      await refused();
      const saidBefore = alerts();

      // Act
      await anotherOpened();

      // Assert
      await drained();
      expect(saidBefore).toEqual([REFUSED_NOW]);
      expect(headings()).toEqual(['Ticket T-13']);
      expect(alerts()).toEqual([]);
      expect(buttons()).not.toContain('Load the ticket again');
    }
  );

  it('asks for the runs that can be added once after a removal while their list is open, and not again when the ticket is next read', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);
    button('Remove r_2').click();
    const removal = await askedToChange(REMOVAL);
    removal.flush(null, NO_CONTENT);
    const afterTheRemoval = await askedFor(TICKET);
    afterTheRemoval.flush({...ticket, runs: [completed]});
    const addableAgain = await askedFor(ADDABLE);
    addableAgain.flush({runs: [failed, ...addable.runs]});
    await drained();

    // Act
    button('Save').click();

    // Assert
    const saving = await askedToChange(TICKET);
    saving.flush(null, NO_CONTENT);
    const afterTheSave = await askedFor(TICKET);
    afterTheSave.flush({...ticket, runs: [completed], version: 4});
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    server.expectNone({method: 'GET', url: ADDABLE});
    expect(buttons().filter(name => name.startsWith('Add r_'))).toEqual([
      'Add r_2',
      'Add r_9',
      'Add r_8',
    ]);
  });

  it('says nothing of a change by somebody else where the ticket read after a removal is not as an earlier save, read since, left it', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const saving = await askedToChange(TICKET);
    saving.flush(null, NO_CONTENT);
    const afterTheSave = await askedFor(TICKET);
    afterTheSave.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();
    button('Remove r_2').click();
    const removal = await askedToChange(REMOVAL);
    removal.flush(null, NO_CONTENT);
    const afterTheRemoval = await askedFor(TICKET);

    // Act
    afterTheRemoval.flush({
      ...ticket,
      title: 'Sell the till',
      version: 5,
      runs: [completed],
    });

    // Assert
    await drained();
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain('Load the ticket again');
    expect(field('Title').value).toBe('Mend the till');
    expect(runLinks()).toEqual(['/checkouts/c2/runs/r_1']);
  });

  it('keeps what is typed after "Load the ticket again" where the ticket is read once more after a later change', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';
    await open(ticket, project);
    type('Title', 'Mend the till');
    button('Save').click();
    const refused = await askedToChange(TICKET);
    refused.flush({reason}, CONFLICT);
    await drained();
    button('Load the ticket again').click();
    const loadedAgain = await askedFor(TICKET);
    loadedAgain.flush({...ticket, title: 'Fix the door', version: 4});
    await drained();
    const filledOnLoadingAgain = field('Title').value;
    type('Title', 'Sweep the yard');
    button('Remove r_2').click();
    const removal = await askedToChange(REMOVAL);
    removal.flush(null, NO_CONTENT);
    const afterTheRemoval = await askedFor(TICKET);

    // Act
    afterTheRemoval.flush({
      ...ticket,
      title: 'Fix the door',
      version: 4,
      runs: [completed],
    });

    // Assert
    await drained();
    expect(filledOnLoadingAgain).toBe('Fix the door');
    expect(field('Title').value).toBe('Sweep the yard');
  });

  it('titles the browser’s tab "Ticket T-12 – Clubhouse"', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(document.title).toBe('Ticket T-12 – Clubhouse');
  });

  it('offers no "Load the ticket again" where a save is refused for another reason than a change by somebody else', async () => {
    // Arrange
    const reason = 'A title has no line break.';
    await open(ticket, project);
    type('Title', 'Mend the till');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    asked.flush({reason}, REFUSED);
    await drained();
    expect(alerts()).toEqual([reason]);
    expect(buttons()).not.toContain('Load the ticket again');
  });

  it('deletes no ticket where the dialog that asked about the ticket before is confirmed after another ticket was opened', async () => {
    // Arrange
    await open(ticket, project);
    await deleteAsked();
    await anotherOpened();
    const askedStill = dialogs().length;

    // Act
    inDialog('Delete the ticket').click();

    // Assert
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(askedStill).toBe(1);
    server.expectNone({method: 'POST', url: `${ANOTHER}/deletion`});
    server.expectNone({method: 'POST', url: DELETION});
    await drained();
    expect(headings()).toEqual(['Ticket T-13']);
    expect(alerts()).toEqual([]);
  });

  it('links back to the Tickets page with "All tickets", in the navigation named "Way back"', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(
      [...page().querySelectorAll('nav[aria-label="Way back"] a')].map(link => [
        link.textContent.trim(),
        link.getAttribute('href'),
      ])
    ).toEqual([['All tickets', '/tickets']]);
  });

  it('says "Loading the ticket…" as a status until the ticket has come', async () => {
    // Arrange
    session = READER;
    await TestBed.inject(ClubhouseApi).session();

    // Act
    await harness.navigateByUrl('/tickets/T-12');

    // Assert
    const own = await askedFor(TICKET);
    await drawnWhileWaiting();
    const saidMeanwhile = statuses();
    own.flush(ticket);
    await drained();
    expect(saidMeanwhile).toEqual(['Loading the ticket…']);
    expect(statuses()).toEqual([]);
  });

  it('names under the chooser of the assignee the assignee the project names no longer, in one whole sentence', async () => {
    // Arrange
    const former = {
      ...ticket,
      assignee: 'zed@example.com',
      assigneeInProject: false,
    };

    // Act
    await open(former, project);

    // Assert
    expect(
      [...page().querySelectorAll('mat-hint')].map(hint =>
        hint.textContent.replace(/\s+/g, ' ').trim()
      )
    ).toEqual(['zed@example.com is no longer in the project.']);
  });

  it('gives the time the ticket was made and the time it was last changed each to a machine as the server gave it, in that order', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(
      [...page().querySelectorAll('dl.facts time')].map(time => [
        time.closest('div')?.querySelector('dt')?.textContent.trim(),
        time.getAttribute('datetime'),
      ])
    ).toEqual([
      ['Made', RECEIVED],
      ['Last changed', LATER],
    ]);
  });

  it('heads each cell of a run on a narrow screen with the header of its column, the cell of "Remove" with "Change"', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    const headed = [...page().querySelectorAll('tbody tr')].map(row =>
      [...row.querySelectorAll('td')].map(cell =>
        cell.getAttribute('data-label')
      )
    );

    // Assert
    expect(columnHeaders()).toEqual([
      'Run',
      'Repository',
      'Kind of work',
      'Outcome',
      'Mark',
      'Received',
      'Change',
    ]);
    expect(headed).toEqual([columnHeaders(), columnHeaders()]);
  });

  it('asks for no runs that can be added while "Add a run" has not been pressed', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);

    // Act
    own.flush(ticket);

    // Assert
    const named = await askedFor(PROJECT);
    named.flush(project);
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    server.expectNone({method: 'GET', url: ADDABLE});
    expect(button('Add a run').getAttribute('aria-expanded')).toBe('false');
  });

  it('lists each run that can be added by its id, linking to the run’s page, its repository and its outcome with its mark, each id and repository as an identifier, with a button that says "Add"', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    await addableShown(addable);

    // Assert
    const list = page().querySelector(
      `#${button('Add a run').getAttribute('aria-controls') ?? ''} ul`
    );
    const items = [...(list?.querySelectorAll('li') ?? [])];
    expect(list?.getAttribute('role')).toBe('list');
    expect(
      items.map(item =>
        item.querySelector('span')?.textContent.replace(/\s+/g, ' ').trim()
      )
    ).toEqual([
      'r_9 acme/shop: Completed, marked verified.',
      'r_8 acme/shop: Active, marked signed.',
    ]);
    expect(
      items.map(item => {
        const link = item.querySelector('a');
        return [link?.textContent.trim(), link?.getAttribute('href')];
      })
    ).toEqual([
      ['r_9', '/checkouts/c3/runs/r_9'],
      ['r_8', '/checkouts/c1/runs/r_8'],
    ]);
    expect(
      items.map(item =>
        [...item.querySelectorAll('.identifier')].map(found =>
          found.textContent.trim()
        )
      )
    ).toEqual([
      ['r_9', 'acme/shop'],
      ['r_8', 'acme/shop'],
    ]);
    expect(
      items.map(item => item.querySelector('button')?.textContent.trim())
    ).toEqual(['Add', 'Add']);
  });

  it('makes every button of an editor’s page a plain button but "Save", which sends the form, and draws a sign in "Add a run"', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    await addableShown(addable);

    // Assert
    expect(
      [...page().querySelectorAll('button')].map(found => [
        found.getAttribute('aria-label') ?? found.textContent.trim(),
        found.type,
      ])
    ).toEqual([
      ['Save', 'submit'],
      ['Add a run', 'button'],
      ['Add r_9', 'button'],
      ['Add r_8', 'button'],
      ['Remove r_2', 'button'],
      ['Remove r_1', 'button'],
      ['Delete', 'button'],
    ]);
    expect(
      button('Add a run').querySelectorAll('clubhouse-icon svg')
    ).toHaveLength(1);
  });

  it('makes "Try again", offered where the ticket could not be loaded, a plain button', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);

    // Act
    own.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(button('Try again').type).toBe('button');
  });

  it('says "Remove" in the cell of each run that an editor may take off the ticket', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    const said = [
      ...page().querySelectorAll('tbody td[data-label="Change"]'),
    ].map(cell => cell.textContent.trim());

    // Assert
    expect(said).toEqual(['Remove', 'Remove']);
  });

  it('gives every header of the table of runs the role and the scope of a column’s header, and every cell the role of a cell, the column "Change" among them', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    const headers = [...page().querySelectorAll('thead th')].map(header => [
      header.textContent.trim(),
      header.getAttribute('role'),
      header.getAttribute('scope'),
    ]);
    const cells = [...page().querySelectorAll('tbody tr')].map(row =>
      [...row.querySelectorAll('td')].map(cell => cell.getAttribute('role'))
    );

    // Assert
    expect(headers).toEqual([
      ['Run', 'columnheader', 'col'],
      ['Repository', 'columnheader', 'col'],
      ['Kind of work', 'columnheader', 'col'],
      ['Outcome', 'columnheader', 'col'],
      ['Mark', 'columnheader', 'col'],
      ['Received', 'columnheader', 'col'],
      ['Change', 'columnheader', 'col'],
    ]);
    expect(cells).toEqual([
      ['cell', 'cell', 'cell', 'cell', 'cell', 'cell', 'cell'],
      ['cell', 'cell', 'cell', 'cell', 'cell', 'cell', 'cell'],
    ]);
  });

  it.each([
    ['a reader', READER, null, ['Description', 'Runs']],
    ['an editor', ADMINISTRATOR, project, ['Runs']],
  ])(
    'heads the parts of the page of %s with what they hold',
    async (_who, caller, people, parts) => {
      // Arrange
      session = caller;

      // Act
      await open(ticket, people);

      // Assert
      expect(
        [...page().querySelectorAll('h2')].map(heading =>
          heading.textContent.trim()
        )
      ).toEqual(parts);
    }
  );

  it('names each field and chooser of an editor’s page for the browser, requires the title and the state, and lets the browser offer no earlier titles', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    const controls = [
      field('Title'),
      field('Description'),
      chooser('State'),
      chooser('Assignee'),
    ].map(control => [
      control.name,
      control.required,
      control.getAttribute('autocomplete'),
    ]);

    // Assert
    expect(controls).toEqual([
      ['title', true, 'off'],
      ['description', false, null],
      ['state', true, null],
      ['assignee', false, null],
    ]);
  });

  it('shows the ticket’s key in the heading, and its assignee among the facts a reader is given, as identifiers', async () => {
    // Arrange
    session = READER;

    // Act
    await open(ticket, null);

    // Assert
    expect(
      [...page().querySelectorAll('h1 .identifier, dl .identifier')].map(
        found => found.textContent.trim()
      )
    ).toEqual(['T-12', 'ada@example.com']);
  });

  /** What an alert says, with one space wherever it breaks. */
  const saidBy = (found: Element): string =>
    found.textContent.replace(/\s+/g, ' ').trim();

  /** The alert that is the next element after `before`, where one is there. */
  const alertAfter = (before: Element | null): string[] => {
    const next = before?.nextElementSibling;
    return next?.getAttribute('role') === 'alert' ? [saidBy(next)] : [];
  };

  /**
   * What the alerts of an editor's page say, each by the control it stands beside: right after the Title field, elsewhere
   * in the form of "Save", in the part that holds the chooser of the assignee, right after the button "Add a run",
   * right after the table of runs, and in the part that holds "Delete". `elsewhere` counts the alerts that are in
   * none of those places.
   */
  function alertsByPlace(): Record<string, string[] | number> {
    const afterTheTitle =
      field('Title').closest('mat-form-field')?.nextElementSibling ?? null;
    const title = alertAfter(field('Title').closest('mat-form-field'));
    const afterTheDescription =
      field('Description').closest('mat-form-field')?.nextElementSibling ??
      null;
    const description = alertAfter(
      field('Description').closest('mat-form-field')
    );
    const save = [
      ...(button('Save').form?.querySelectorAll('[role=alert]') ?? []),
    ]
      .filter(found => found !== afterTheTitle && found !== afterTheDescription)
      .map(saidBy);
    const assignee = [
      ...(chooser('Assignee')
        .closest('.short-form')
        ?.querySelectorAll('[role=alert]') ?? []),
    ].map(saidBy);
    const addition = alertAfter(button('Add a run'));
    const removal = alertAfter(page().querySelector('clubhouse-run-rows'));
    const deletion = [
      ...(button('Delete')
        .closest('section')
        ?.querySelectorAll('[role=alert]') ?? []),
    ].map(saidBy);
    const placed =
      title.length +
      description.length +
      save.length +
      assignee.length +
      addition.length +
      removal.length +
      deletion.length;
    return {
      title,
      description,
      save,
      assignee,
      addition,
      removal,
      deletion,
      elsewhere: page().querySelectorAll('[role=alert]').length - placed,
    };
  }

  /** The refused change at place `which` of `REFUSALS`. */
  function refusal(which: number): () => Promise<void> {
    const found = REFUSALS[which];
    if (found === undefined) {
      throw new Error('no refusal at ' + String(which));
    }
    return found[1];
  }

  const NOWHERE = {
    title: [],
    description: [],
    save: [],
    assignee: [],
    addition: [],
    removal: [],
    deletion: [],
    elsewhere: 0,
  };

  it.each([
    ['an assignment', 0, 'assignee'],
    ['an addition', 1, 'addition'],
    ['a removal', 2, 'removal'],
    ['a deletion', 3, 'deletion'],
  ] as const)(
    'says why the server refused %s beside the control that asked for it, and nowhere else on the page',
    async (_kind, which, place) => {
      // Arrange
      const refused = refusal(which);
      await open(ticket, project);

      // Act
      await refused();

      // Assert
      expect(alertsByPlace()).toEqual({...NOWHERE, [place]: [REFUSED_NOW]});
    }
  );

  it('says why the server refused a save in the form of "Save", and nowhere else on the page', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    asked.flush({reason: REFUSED_NOW}, REFUSED);
    await drained();
    expect(alertsByPlace()).toEqual({...NOWHERE, save: [REFUSED_NOW]});
  });

  it.each([
    ['an addition', 1, 'addition'],
    ['a deletion', 3, 'deletion'],
  ] as const)(
    'says why the server refused %s on a ticket that has no runs, beside the control that asked for it',
    async (_kind, which, place) => {
      // Arrange
      const refused = refusal(which);
      await open({...ticket, runs: []}, project);

      // Act
      await refused();

      // Assert
      expect(paragraphs()).toContain('No runs work on this ticket yet.');
      expect(alertsByPlace()).toEqual({...NOWHERE, [place]: [REFUSED_NOW]});
    }
  );

  it('keeps the browser from sending the form of "Save" itself, and sends the change once', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');
    const sent = new Event('submit', {bubbles: true, cancelable: true});

    // Act
    button('Save').form?.dispatchEvent(sent);

    // Assert
    const asked = await askedToChange(TICKET);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();
    expect(sent.defaultPrevented).toBe(true);
    expect(statuses()).toEqual(['T-12 was saved.']);
  });

  /** The ticket's page asked for, its ticket come and its project still being read: the request for the project. */
  async function openedWhileThePeopleAreRead(): Promise<TestRequest> {
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/tickets/T-12');
    const own = await askedFor(TICKET);
    own.flush(ticket);
    const named = await askedFor(PROJECT);
    await drawnWhileWaiting();
    return named;
  }

  /** "Save" pressed with another title and the server's yes come: the request that reads the ticket again, not yet answered. */
  async function readAgainAfterASave(): Promise<TestRequest> {
    type('Title', 'Mend the till');
    button('Save').click();
    const asked = await askedToChange(TICKET);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    await drawnWhileWaiting();
    return again;
  }

  it('gives a person the ticket’s project names, who is no administrator, the four facts the form does not hold and no others', async () => {
    // Arrange
    session = MEMBER;

    // Act
    await open(ticket, project);

    // Assert
    const named = [...page().querySelectorAll('dt')].map(term =>
      term.textContent.replace(/\s+/g, ' ').trim()
    );
    expect(named).toEqual(['Project', 'Made by', 'Made', 'Last changed']);
  });

  it('asks again for the runs that can be added once a person who is no administrator removes a run while their list is open', async () => {
    // Arrange
    session = MEMBER;
    await open(ticket, project);
    await addableShown(addable);

    // Act
    button('Remove r_2').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: [completed]});
    const addableAgain = await askedFor(ADDABLE);
    addableAgain.flush({runs: [failed, ...addable.runs]});
    await drained();
    expect(buttons().filter(name => name.startsWith('Add r_'))).toEqual([
      'Add r_2',
      'Add r_9',
      'Add r_8',
    ]);
  });

  it('shows the form while the people an assignee is chosen from are still being read, and no chooser of the assignee until they come', async () => {
    // Arrange
    const named = await openedWhileThePeopleAreRead();

    // Act
    const title = field('Title').value;
    const chooserShown = page().querySelector('select[name=assignee]');

    // Assert
    expect(title).toBe('Fix the till');
    expect(chooserShown).toBeNull();
    named.flush(project);
    await drained();
    expect(choices('Assignee')).toEqual([
      'Nobody',
      'ada@example.com',
      'grace@example.com',
    ]);
    expect(chosen('Assignee')).toBe('ada@example.com');
  });

  it('says nothing new and sends nothing where the form is sent with no title while the ticket is being read again after a save', async () => {
    // Arrange
    await open(ticket, project);
    const again = await readAgainAfterASave();
    type('Title', '');

    // Act
    button('Save').form?.dispatchEvent(
      new Event('submit', {bubbles: true, cancelable: true})
    );
    await drawnWhileWaiting();

    // Assert
    expect(alerts()).toEqual([]);
    expect(statuses()).toEqual(['T-12 was saved.']);
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();
    expect(alerts()).toEqual([]);
    expect(statuses()).toEqual(['T-12 was saved.']);
  });

  it('asks nothing before a deletion where "Delete" is pressed while the ticket is being read again after a save', async () => {
    // Arrange
    await open(ticket, project);
    const again = await readAgainAfterASave();

    // Act
    button('Delete').click();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);

    // Assert
    expect(dialogs()).toEqual([]);
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();
    expect(dialogs()).toEqual([]);
  });

  it('saves on the version the ticket has after a save, where that ticket came while the runs that can be added were still being read', async () => {
    // Arrange
    await open(ticket, project);
    button('Add a run').click();
    const offered = await askedFor(ADDABLE);
    const again = await readAgainAfterASave();
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);

    // Act
    button('Save').click();

    // Assert
    const next = await askedToChange(TICKET);
    expect(next.request.body).toEqual({
      version: 4,
      title: 'Mend the till',
      description: 'It adds wrongly.\nSee the receipt.',
      state: 'in progress',
    });
    next.flush(null, NO_CONTENT);
    const third = await askedFor(TICKET);
    third.flush({...ticket, title: 'Mend the till', version: 5});
    offered.flush(addable);
    await drained();
    expect(statuses()).toEqual(['T-12 was saved.']);
  });

  /** What the server says where it refuses a change to a ticket's words and state as not valid: 553 characters. */
  const NOT_A_CHANGE =
    'Send a JSON object of at most 65536 bytes whose "version" is the whole number the ticket gave as its version, ' +
    'whose "state" is one of "open", "in progress", "done", whose "title" is a text of 1 to 200 characters, none of ' +
    'them a line break or another character a reader would not see, and whose "description" is a text of at most ' +
    '10000 characters, none of them a control character other than a line break or a tab, a carriage return being ' +
    'part of a line break only directly before a line feed, and none of them half a surrogate pair. Nothing was changed.';

  /** The element the Title field says describes it, where it names one. */
  function describingTheTitle(): Element | null {
    const named = field('Title').getAttribute('aria-describedby');
    return named === null ? null : document.getElementById(named);
  }

  /** How the Title field is marked for assistive technology: whether as invalid, and what it says describes it. */
  const markOfTheTitle = (): Array<boolean | string | null> => [
    field('Title').getAttribute('aria-invalid') === 'true',
    field('Title').getAttribute('aria-describedby'),
  ];

  /** The list of runs that "Add a run" opens and closes. */
  const listOfAddable = (): Element | null =>
    document.getElementById(
      button('Add a run').getAttribute('aria-controls') ?? ''
    );

  /** The status elements that stand between "Add a run" and the list it opens, whether or not they say anything. */
  function statusElementsOfTheRuns(): Element[] {
    const list = listOfAddable();
    const found: Element[] = [];
    let next = button('Add a run').nextElementSibling;
    while (next !== null && next !== list) {
      if (next.getAttribute('role') === 'status') found.push(next);
      next = next.nextElementSibling;
    }
    return found;
  }

  /** What the status between "Add a run" and its list says, where it says anything. */
  const statusesOfTheRuns = (): string[] =>
    statusElementsOfTheRuns()
      .map(saidBy)
      .filter(line => line !== '');

  /** A third run, which the ticket of most tests does not hold. */
  const third = runOf('r_7', 'c4', 'completed', 'signed', RECEIVED);

  /** Three changes the server makes, each with what the page then says of it, asked for and answered with the ticket read again. */
  const MADE: ReadonlyArray<readonly [string, string, () => Promise<void>]> = [
    [
      'the ticket was given to somebody',
      'The ticket was given to grace@example.com.',
      async (): Promise<void> => {
        choose('Assignee', 'grace@example.com');
        const asked = await askedToChange(ASSIGNEE);
        asked.flush(null, NO_CONTENT);
        const again = await askedFor(TICKET);
        again.flush({...ticket, assignee: 'grace@example.com'});
        await drained();
      },
    ],
    [
      'a run was added',
      'The run r_9 was added.',
      async (): Promise<void> => {
        await addableShown(addable);
        button('Add r_9').click();
        const asked = await askedToChange(RUNS);
        asked.flush(null, NO_CONTENT);
        const again = await askedFor(TICKET);
        again.flush({
          ...ticket,
          runs: [
            runOf('r_9', 'c3', 'completed', 'verified', LATER),
            failed,
            completed,
          ],
        });
        await drained();
      },
    ],
    [
      'a run was removed',
      'The run r_2 was removed.',
      async (): Promise<void> => {
        button('Remove r_2').click();
        const asked = await askedToChange(REMOVAL);
        asked.flush(null, NO_CONTENT);
        const again = await askedFor(TICKET);
        again.flush({...ticket, runs: [completed]});
        await drained();
      },
    ],
  ];

  /** The change at place `which` of `MADE`. */
  function madeAt(which: number): (typeof MADE)[number] {
    const found = MADE[which];
    if (found === undefined) throw new Error('no change at ' + String(which));
    return found;
  }

  it('says the server’s reason, all 553 characters of it, beside "Save" where the server refuses a save with status 400', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    asked.flush({reason: NOT_A_CHANGE}, REFUSED);
    await drained();
    expect(NOT_A_CHANGE).toHaveLength(553);
    expect(alertsByPlace()).toEqual({...NOWHERE, save: [NOT_A_CHANGE]});
    expect(field('Title').value).toBe('Mend the till');
    expect(buttons()).not.toContain('Load the ticket again');
  });

  it('says in its own words beside "Save" that the server did not accept what was typed, where the server refuses a save with status 400 and gives no reason', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    asked.flush(null, REFUSED);
    await drained();
    expect(alertsByPlace()).toEqual({
      ...NOWHERE,
      save: [
        'The server did not accept what was typed. Change it, then try again.',
      ],
    });
  });

  it.each([
    ['no title', ''],
    ['a title of spaces alone', '   '],
    ['a title of 201 characters', 'a'.repeat(201)],
    ['a title that holds a zero-width space', 'Fix the\u200B till'],
    ['a title with a tab at its end', 'Fix the till\t'],
  ])(
    'says right after the Title field that it refuses %s, and ties the field to that alert',
    async (_kind, title) => {
      // Arrange
      await open(ticket, project);
      type('Title', title);

      // Act
      button('Save').click();

      // Assert
      await drained();
      const after =
        field('Title').closest('mat-form-field')?.nextElementSibling;
      server.expectNone({method: 'POST', url: TICKET});
      expect(alertsByPlace()).toEqual({
        ...NOWHERE,
        title: [
          'A title has 1 to 200 characters, on one line, and none that does not show.',
        ],
      });
      expect(describingTheTitle()).toBe(after);
    }
  );

  it.each([
    ['a title of spaces alone', '   '],
    ['a title of 201 characters', 'a'.repeat(201)],
    ['a title that holds a zero-width space', 'Fix the\u200B till'],
  ])(
    'marks the Title field as invalid while its refusal of %s is shown',
    async (_kind, title) => {
      // Arrange
      await open(ticket, project);
      type('Title', title);

      // Act
      button('Save').click();

      // Assert
      await drained();
      expect(field('Title').getAttribute('aria-invalid')).toBe('true');
    }
  );

  it('marks the Title field of a ticket just opened neither as invalid nor as described by anything', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    const mark = markOfTheTitle();

    // Assert
    expect(field('Title').value).toBe('Fix the till');
    expect(mark).toEqual([false, null]);
  });

  it('marks the Title field no longer, and says nothing after it, once a save is made after a title was refused', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', '   ');
    button('Save').click();
    await drained();
    const markBefore = markOfTheTitle()[0];
    type('Title', 'Mend the till');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, title: 'Mend the till', version: 4});
    await drained();
    expect(markBefore).toBe(true);
    expect(markOfTheTitle()).toEqual([false, null]);
    expect(alertsByPlace()).toEqual(NOWHERE);
  });

  it('leaves the Title field unmarked where the server refuses a save, which it says beside "Save"', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', 'Mend the till');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    asked.flush({reason: REFUSED_NOW}, REFUSED);
    await drained();
    expect(alertsByPlace()).toEqual({...NOWHERE, save: [REFUSED_NOW]});
    expect(markOfTheTitle()).toEqual([false, null]);
  });

  it('leaves the Title field unmarked where the page refuses the description, which it says under the Description field', async () => {
    // Arrange
    await open(ticket, project);
    type('Description', 'a'.repeat(10_001));

    // Act
    button('Save').click();

    // Assert
    await drained();
    expect(alertsByPlace()).toEqual({
      ...NOWHERE,
      description: [
        'A description has at most 10,000 characters, and none that does not show but a line break or a tab.',
      ],
    });
    expect(markOfTheTitle()).toEqual([false, null]);
  });

  it('says why the server refused to add a run right under "Add a run", above the list of the runs that can be added, and gives the focus to the "Add" that was pressed', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);

    // Act
    button('Add r_8').click();

    // Assert
    const asked = await askedToChange(RUNS);
    asked.flush({reason: REFUSED_NOW}, CONFLICT);
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    const under = button('Add a run').nextElementSibling;
    const list = listOfAddable();
    expect(under?.getAttribute('role')).toBe('alert');
    expect(under?.textContent.trim()).toBe(REFUSED_NOW);
    expect(list?.contains(button('Add r_8'))).toBe(true);
    expect(list?.contains(under ?? null)).toBe(false);
    expect(document.activeElement).toBe(button('Add r_8'));
  });

  it('holds one status between "Add a run" and its list, which says nothing on a ticket just opened', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    const held = statusElementsOfTheRuns();

    // Assert
    expect(held).toHaveLength(1);
    expect(statusesOfTheRuns()).toEqual([]);
    expect(statuses()).toEqual([]);
  });

  it.each(MADE)(
    'says in a status, once %s, "%s"',
    async (_kind, said, made) => {
      // Arrange
      await open(ticket, project);

      // Act
      await made();

      // Assert
      expect(statuses()).toEqual([said]);
      expect(alerts()).toEqual([]);
    }
  );

  it('says that the ticket was given to somebody in the status beside the chooser of the assignee', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    choose('Assignee', 'grace@example.com');

    // Assert
    const asked = await askedToChange(ASSIGNEE);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, assignee: 'grace@example.com'});
    await drained();
    expect(statusesOfTheAssigneeForm()).toEqual([
      'The ticket was given to grace@example.com.',
    ]);
    expect(statusesOfTheRuns()).toEqual([]);
  });

  it('says "The ticket is given to nobody now." in the status beside the chooser of the assignee, once the ticket is given to nobody', async () => {
    // Arrange
    await open(ticket, project);

    // Act
    choose('Assignee', 'Nobody');

    // Assert
    const asked = await askedToChange(ASSIGNEE);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, assignee: null, assigneeInProject: false});
    await drained();
    expect(statusesOfTheAssigneeForm()).toEqual([
      'The ticket is given to nobody now.',
    ]);
    expect(statuses()).toEqual(['The ticket is given to nobody now.']);
  });

  it.each([
    ['added', 1],
    ['removed', 2],
  ] as const)(
    'says that a run was %s in the one status between "Add a run" and its list, and not beside the chooser of the assignee',
    async (_kind, which) => {
      // Arrange
      const [, said, made] = madeAt(which);
      await open(ticket, project);

      // Act
      await made();

      // Assert
      expect(statusElementsOfTheRuns()).toHaveLength(1);
      expect(statusesOfTheRuns()).toEqual([said]);
      expect(statusesOfTheAssigneeForm()).toEqual([]);
    }
  );

  it.each(MADE)(
    'says no longer that %s once the next change is asked for',
    async (_kind, said, made) => {
      // Arrange
      await open(ticket, project);
      await made();
      const saidBefore = statuses();

      // Act
      button('Save').click();

      // Assert
      const saving = await askedToChange(TICKET);
      await drawnWhileWaiting();
      const saidMeanwhile = statuses();
      saving.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);
      again.flush({...ticket, version: 4});
      await drained();
      expect(saidBefore).toEqual([said]);
      expect(saidMeanwhile).toEqual([]);
      expect(statuses()).toEqual(['T-12 was saved.']);
    }
  );

  it.each(MADE)(
    'says nothing on another ticket of what the ticket before said: that %s',
    async (_kind, said, made) => {
      // Arrange
      await open(ticket, project);
      await made();
      const saidBefore = statuses();

      // Act
      await anotherOpened();

      // Assert
      await drained();
      expect(saidBefore).toEqual([said]);
      expect(headings()).toEqual(['Ticket T-13']);
      expect(statuses()).toEqual([]);
    }
  );

  it('says why the server refused to remove a run, and no longer that the run before was removed', async () => {
    // Arrange
    await open(ticket, project);
    await madeAt(2)[2]();
    const saidBefore = statuses();

    // Act
    button('Remove r_1').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    asked.flush({reason: REFUSED_NOW}, CONFLICT);
    await drained();
    expect(saidBefore).toEqual(['The run r_2 was removed.']);
    expect(statuses()).toEqual([]);
    expect(alertsByPlace()).toEqual({...NOWHERE, removal: [REFUSED_NOW]});
  });

  it('says why the server refused to give the ticket to somebody, and no longer that it was given to the person before', async () => {
    // Arrange
    await open(ticket, project);
    await madeAt(0)[2]();
    const saidBefore = statuses();

    // Act
    choose('Assignee', 'ada@example.com');

    // Assert
    const asked = await askedToChange(ASSIGNEE);
    asked.flush({reason: REFUSED_NOW}, CONFLICT);
    await drained();
    expect(saidBefore).toEqual(['The ticket was given to grace@example.com.']);
    expect(statuses()).toEqual([]);
    expect(alertsByPlace()).toEqual({...NOWHERE, assignee: [REFUSED_NOW]});
  });

  it.each([
    ['the first of three', 0, 'r_2', 'Remove r_1'],
    ['the second of three', 1, 'r_1', 'Remove r_7'],
    ['the last of three', 2, 'r_7', 'Remove r_1'],
  ] as const)(
    'gives the focus, once a run that was %s is removed, to the "Remove" of the row that then stands at its place, or of the last row where none does',
    async (_kind, place, removed, focused) => {
      // Arrange
      const runs = [failed, completed, third];
      await open({...ticket, runs}, project);
      button(`Remove ${removed}`).focus();

      // Act
      button(`Remove ${removed}`).click();

      // Assert
      const asked = await askedToChange(REMOVAL);
      asked.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);
      again.flush({
        ...ticket,
        runs: runs.filter((_run, at) => at !== place),
      });
      await drained();
      await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
      expect(buttons().filter(name => name.startsWith('Remove '))).toHaveLength(
        2
      );
      expect(document.activeElement).toBe(button(focused));
    }
  );

  it('gives the focus to "Add a run" once the only run on the ticket is removed', async () => {
    // Arrange
    await open({...ticket, runs: [completed]}, project);
    button('Remove r_1').focus();

    // Act
    button('Remove r_1').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: []});
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(paragraphs()).toContain('No runs work on this ticket yet.');
    expect(document.activeElement).toBe(button('Add a run'));
  });

  /** The id both forms give the page's own refusal of a title, which the Title field names as what describes it. */
  const TITLE_REFUSAL = 'clubhouse-title-refusal';

  it('gives its refusal of a title the id "clubhouse-title-refusal", which the Title field names as what describes it', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', '   ');

    // Act
    button('Save').click();

    // Assert
    await drained();
    const said = field('Title').closest('mat-form-field')?.nextElementSibling;
    expect(said?.getAttribute('role')).toBe('alert');
    expect(said?.id).toBe(TITLE_REFUSAL);
    expect(field('Title').getAttribute('aria-describedby')).toBe(TITLE_REFUSAL);
  });

  it.each([
    ['an administrator', ADMINISTRATOR, true],
    ['a person the ticket’s project names', MEMBER, true],
    ['the reader, who is shown no "Add a run" above it', READER, false],
  ])(
    'sets the table of runs off from what stands above it for %s',
    async (_who, signedIn, setOff) => {
      // Arrange
      session = signedIn;

      // Act
      await open(ticket, signedIn === READER ? null : project);

      // Assert
      const table = page().querySelector('clubhouse-run-rows');
      expect(table?.classList.contains('set-off')).toBe(setOff);
    }
  );

  it('leaves the focus where somebody put it while the ticket was read again after a removal', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').focus();
    button('Remove r_2').click();
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);

    // Act
    field('Description').focus();
    again.flush({...ticket, runs: [completed]});

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(runLinks()).toEqual(['/checkouts/c2/runs/r_1']);
    expect(document.activeElement).toBe(field('Description'));
  });

  it('keeps the focus on the "Remove" that was pressed until the ticket read again has come', async () => {
    // Arrange
    await open({...ticket, runs: [failed, completed, third]}, project);
    button('Remove r_2').focus();

    // Act
    button('Remove r_2').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    const focusedMeanwhile = document.activeElement;
    const pressed = button('Remove r_2');
    again.flush({...ticket, runs: [completed, third]});
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(focusedMeanwhile).toBe(pressed);
    expect(document.activeElement).toBe(button('Remove r_1'));
  });

  it.each([
    ['in another order', [third, failed], 1, 'Remove r_2'],
    [
      'with a run received meanwhile before them',
      [runOf('r_9', 'c3', 'completed', 'verified', LATER), failed, third],
      1,
      'Remove r_2',
    ],
    [
      'in another order, the first of them removed',
      [third, completed],
      0,
      'Remove r_7',
    ],
  ] as const)(
    'gives the focus after a removal to the "Remove" at the removed row’s place as the page then shows the rows, where the server gives the runs %s',
    async (_kind, runsThen, place, focused) => {
      // Arrange
      const runs = [failed, completed, third];
      const removed = place === 0 ? 'r_2' : 'r_1';
      await open({...ticket, runs}, project);
      button(`Remove ${removed}`).focus();

      // Act
      button(`Remove ${removed}`).click();

      // Assert
      const asked = await askedToChange(REMOVAL);
      asked.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);
      again.flush({...ticket, runs: runsThen});
      await drained();
      await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
      const shown = buttons().filter(name => name.startsWith('Remove '));
      expect(shown[place]).toBe(focused);
      expect(document.activeElement).toBe(button(focused));
    }
  );

  it.each([
    [
      'the ticket was given to somebody',
      'The ticket was given to grace@example.com.',
      ASSIGNEE,
      async (): Promise<void> => {
        choose('Assignee', 'grace@example.com');
        await Promise.resolve();
      },
    ],
    [
      'a run was added',
      'The run r_9 was added.',
      RUNS,
      async (): Promise<void> => {
        await addableShown(addable);
        button('Add r_9').click();
      },
    ],
    [
      'a run was removed',
      'The run r_2 was removed.',
      REMOVAL,
      async (): Promise<void> => {
        button('Remove r_2').click();
        await Promise.resolve();
      },
    ],
  ])(
    'says that %s as soon as the server has made the change, while the ticket is read again, and not before',
    async (_kind, said, address, ask) => {
      // Arrange
      await open(ticket, project);
      await ask();
      const asked = await askedToChange(address);
      await drawnWhileWaiting();
      const saidBefore = statuses();

      // Act
      asked.flush(null, NO_CONTENT);

      // Assert
      const again = await askedFor(TICKET);
      await drawnWhileWaiting();
      const saidMeanwhile = statuses();
      again.flush(ticket);
      await drained();
      expect(saidBefore).toEqual([]);
      expect(saidMeanwhile).toEqual([said]);
    }
  );

  it.each(MADE)(
    'says no longer that %s once the page itself refuses a title',
    async (_kind, said, made) => {
      // Arrange
      await open(ticket, project);
      await made();
      const saidBefore = statuses();
      type('Title', '   ');

      // Act
      button('Save').click();

      // Assert
      await drained();
      expect(saidBefore).toEqual([said]);
      expect(statuses()).toEqual([]);
      expect(alertsByPlace()).toEqual({
        ...NOWHERE,
        title: [
          'A title has 1 to 200 characters, on one line, and none that does not show.',
        ],
      });
    }
  );

  it.each(MADE)(
    'says no longer that %s once the page itself refuses a description',
    async (_kind, said, made) => {
      // Arrange
      await open(ticket, project);
      await made();
      const saidBefore = statuses();
      type('Description', 'a'.repeat(10_001));

      // Act
      button('Save').click();

      // Assert
      await drained();
      expect(saidBefore).toEqual([said]);
      expect(statuses()).toEqual([]);
      expect(alertsByPlace()).toEqual({
        ...NOWHERE,
        description: [
          'A description has at most 10,000 characters, and none that does not show but a line break or a tab.',
        ],
      });
    }
  );

  it.each(MADE)(
    'says no longer that %s once a deletion is refused',
    async (_kind, said, made) => {
      // Arrange
      await open(ticket, project);
      await made();
      const saidBefore = statuses();

      // Act
      await refusal(3)();

      // Assert
      expect(saidBefore).toEqual([said]);
      expect(statuses()).toEqual([]);
      expect(alertsByPlace()).toEqual({...NOWHERE, deletion: [REFUSED_NOW]});
    }
  );

  it('says that a run was removed, and no longer that the ticket was given to somebody before', async () => {
    // Arrange
    await open(ticket, project);
    await madeAt(0)[2]();
    const saidBefore = statuses();

    // Act
    button('Remove r_2').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, assignee: 'grace@example.com', runs: [completed]});
    await drained();
    expect(saidBefore).toEqual(['The ticket was given to grace@example.com.']);
    expect(statuses()).toEqual(['The run r_2 was removed.']);
  });

  it('says that the ticket was given to somebody, and no longer that a run was removed before', async () => {
    // Arrange
    await open(ticket, project);
    await madeAt(2)[2]();
    const saidBefore = statuses();

    // Act
    choose('Assignee', 'grace@example.com');

    // Assert
    const asked = await askedToChange(ASSIGNEE);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, assignee: 'grace@example.com', runs: [completed]});
    await drained();
    expect(saidBefore).toEqual(['The run r_2 was removed.']);
    expect(statuses()).toEqual(['The ticket was given to grace@example.com.']);
  });

  it('says that a run was added, and no longer that another was removed before', async () => {
    // Arrange
    await open(ticket, project);
    await madeAt(2)[2]();
    const saidBefore = statuses();
    await addableShown(addable);

    // Act
    button('Add r_9').click();

    // Assert
    const asked = await askedToChange(RUNS);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({
      ...ticket,
      runs: [runOf('r_9', 'c3', 'completed', 'verified', LATER), completed],
    });
    await drained();
    expect(saidBefore).toEqual(['The run r_2 was removed.']);
    expect(statusesOfTheRuns()).toEqual(['The run r_9 was added.']);
    expect(statuses()).toEqual(['The run r_9 was added.']);
  });

  it('still says that a run was removed while the runs that can be added are listed, which is no change', async () => {
    // Arrange
    await open(ticket, project);
    await madeAt(2)[2]();

    // Act
    await addableShown(addable);

    // Assert
    expect(button('Add a run').getAttribute('aria-expanded')).toBe('true');
    expect(statusesOfTheRuns()).toEqual(['The run r_2 was removed.']);
  });

  it('says of an assignment to nobody "The ticket is given to nobody now." and of one to a person that it was given to them, each alone', async () => {
    // Arrange
    await open(ticket, project);
    choose('Assignee', 'Nobody');
    const first = await askedToChange(ASSIGNEE);
    first.flush(null, NO_CONTENT);
    const read = await askedFor(TICKET);
    read.flush({...ticket, assignee: null, assigneeInProject: false});
    await drained();
    const saidBefore = statuses();

    // Act
    choose('Assignee', 'ada@example.com');

    // Assert
    const second = await askedToChange(ASSIGNEE);
    second.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush(ticket);
    await drained();
    expect(saidBefore).toEqual(['The ticket is given to nobody now.']);
    expect(statuses()).toEqual(['The ticket was given to ada@example.com.']);
  });

  it('gives the focus back to the "Add" button itself where what was pressed is the wording inside it and the server refuses', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);
    const inside = button('Add r_8').querySelector('span');
    if (inside === null) throw new Error('The button holds no wording.');

    // Act
    inside.click();

    // Assert
    const asked = await askedToChange(RUNS);
    expect(asked.request.body).toEqual({checkout: 'c1', run: 'r_8'});
    asked.flush({reason: REFUSED_NOW}, CONFLICT);
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(document.activeElement).toBe(button('Add r_8'));
  });

  it('moves the focus no more for a removal once the ticket read after it has come, whatever is read later', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').focus();
    button('Remove r_2').click();
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: [completed]});
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    const focusedBefore = document.activeElement;
    button('Remove r_1').blur();

    // Act
    button('Save').click();

    // Assert
    const saving = await askedToChange(TICKET);
    saving.flush(null, NO_CONTENT);
    const later = await askedFor(TICKET);
    later.flush({...ticket, runs: [completed], version: 4});
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(focusedBefore).toBe(button('Remove r_1'));
    expect(document.activeElement).toBe(document.body);
  });

  /** The "Remove" buttons of the table of runs, in the order of its rows. */
  const removes = (): HTMLButtonElement[] => [
    ...page().querySelectorAll<HTMLButtonElement>(
      'button[aria-label^="Remove "]'
    ),
  ];

  it.each([
    [
      'three runs of one checkout',
      [
        runOf('r_5', 'c1', 'completed', 'signed', LATER),
        runOf('r_6', 'c1', 'completed', 'signed', LATER),
        runOf('r_7', 'c1', 'completed', 'signed', RECEIVED),
      ],
      {checkout: 'c1', run: 'r_6'},
    ],
    [
      'runs of several checkouts that have one id',
      [
        runOf('r_5', 'c1', 'completed', 'signed', LATER),
        runOf('r_5', 'c2', 'completed', 'signed', LATER),
        runOf('r_5', 'c3', 'completed', 'signed', RECEIVED),
      ],
      {checkout: 'c2', run: 'r_5'},
    ],
  ])(
    'gives the focus to the "Remove" of the row that took the place of the second of %s, once that one is removed',
    async (_kind, runs, sent) => {
      // Arrange
      await open({...ticket, runs}, project);
      const pressed = removes()[1];
      if (pressed === undefined) throw new Error('No second row is shown.');
      pressed.focus();

      // Act
      pressed.click();

      // Assert
      const asked = await askedToChange(REMOVAL);
      expect(asked.request.body).toEqual(sent);
      asked.flush(null, NO_CONTENT);
      const again = await askedFor(TICKET);
      again.flush({...ticket, runs: [runs[0], runs[2]]});
      await drained();
      await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
      expect(removes()).toHaveLength(2);
      expect(document.activeElement).toBe(removes()[1]);
    }
  );

  it('moves no focus on another ticket for a removal on the ticket before, where the ticket read after the removal did not come', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').click();
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush(null, SERVER_FAILED);
    await drained();
    const offered = buttons();

    // Act
    await anotherOpened();

    // Assert
    await drained();
    expect(offered).toEqual(['Try again']);
    expect(headings()).toEqual(['Ticket T-13']);
    expect(removes().map(nameOf)).toEqual(['Remove r_1']);
    expect(document.activeElement).toBe(document.body);
  });

  /** T-13 with no run on it. */
  const anotherWithoutRuns = {...another, runs: []};

  /** Removes r_2 from T-12, the server answering 204, and leaves the ticket's re-read unanswered. */
  async function removedAndNotReadAgain(): Promise<void> {
    button('Remove r_2').focus();
    button('Remove r_2').click();
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    await askedFor(TICKET);
  }

  /** Goes to the page of T-13, which the server gives as `given`, with the people of its project. */
  async function anotherOpenedAs(given: object): Promise<void> {
    await harness.navigateByUrl('/tickets/T-13');
    const next = await askedFor(ANOTHER);
    next.flush(given);
    const people = await askedFor('/api/projects/p_2');
    people.flush({...project, id: 'p_2', name: 'Tools'});
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
  }

  it.each([
    ['has a run', another, ['Remove r_1']],
    ['has no run', anotherWithoutRuns, []],
  ])(
    'moves no focus on another ticket, which %s, opened while the ticket before is read again after a removal',
    async (_kind, given, removable) => {
      // Arrange
      await open(ticket, project);
      await removedAndNotReadAgain();

      // Act
      await anotherOpenedAs(given);

      // Assert
      expect(headings()).toEqual(['Ticket T-13']);
      expect(removes().map(nameOf)).toEqual(removable);
      expect(buttons()).toContain('Add a run');
      expect(document.activeElement).toBe(document.body);
    }
  );

  it('moves no focus on going back to the ticket a run was removed from, where another ticket was opened while it was read again', async () => {
    // Arrange
    await open(ticket, project);
    await removedAndNotReadAgain();
    await anotherOpenedAs(another);
    const focusedOnTheOther = document.activeElement;

    // Act
    await harness.navigateByUrl('/tickets/T-12');

    // Assert
    const back = await askedFor(TICKET);
    back.flush({...ticket, runs: [completed]});
    const people = await askedFor(PROJECT);
    people.flush(project);
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(focusedOnTheOther).toBe(document.body);
    expect(headings()).toEqual(['Ticket T-12']);
    expect(removes().map(nameOf)).toEqual(['Remove r_1']);
    expect(statuses()).toEqual([]);
    expect(document.activeElement).toBe(document.body);
  });

  it('gives the focus after a removal on a ticket gone back to, where an earlier removal on it was left behind for another ticket', async () => {
    // Arrange
    await open({...ticket, runs: [failed, completed, third]}, project);
    await removedAndNotReadAgain();
    await anotherOpenedAs(another);
    await harness.navigateByUrl('/tickets/T-12');
    const back = await askedFor(TICKET);
    back.flush({...ticket, runs: [completed, third]});
    const people = await askedFor(PROJECT);
    people.flush(project);
    await drained();
    button('Remove r_7').focus();

    // Act
    button('Remove r_7').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    expect(asked.request.body).toEqual({checkout: 'c4', run: 'r_7'});
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({...ticket, runs: [completed]});
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(document.activeElement).toBe(button('Remove r_1'));
  });

  it.each([
    ['the Title field', (): HTMLElement => field('Title')],
    ['the chooser of the assignee', (): HTMLElement => chooser('Assignee')],
    ['"Add a run"', (): HTMLElement => button('Add a run')],
    ['the "Add" of another run', (): HTMLElement => button('Add r_9')],
  ])(
    'leaves the focus on %s, where somebody went on to it while the server was answering, and says why the "Add" was refused',
    async (_where, wentOnTo) => {
      // Arrange
      await open(ticket, project);
      await addableShown(addable);
      button('Add r_8').focus();
      button('Add r_8').click();
      const asked = await askedToChange(RUNS);

      // Act
      wentOnTo().focus();
      asked.flush({reason: REFUSED_NOW}, CONFLICT);

      // Assert
      await drained();
      await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
      expect(alertsByPlace()).toEqual({...NOWHERE, addition: [REFUSED_NOW]});
      expect(document.activeElement).toBe(wentOnTo());
    }
  );

  it('leaves the focus on the "Add" that was pressed where it is still there when the server refuses, and says why', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);
    button('Add r_8').focus();

    // Act
    button('Add r_8').click();

    // Assert
    const asked = await askedToChange(RUNS);
    asked.flush({reason: REFUSED_NOW}, CONFLICT);
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(alertsByPlace()).toEqual({...NOWHERE, addition: [REFUSED_NOW]});
    expect(document.activeElement).toBe(button('Add r_8'));
  });

  it('gives the focus to the "Add" that was pressed where nothing holds the focus when the server refuses', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);
    button('Add r_8').focus();
    button('Add r_8').click();
    const asked = await askedToChange(RUNS);

    // Act
    button('Add r_8').blur();
    const focusedMeanwhile = document.activeElement;
    asked.flush({reason: REFUSED_NOW}, CONFLICT);

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(focusedMeanwhile).toBe(document.body);
    expect(document.activeElement).toBe(button('Add r_8'));
  });

  /** What the page says where it refuses a description itself. */
  const NOT_A_DESCRIPTION =
    'A description has at most 10,000 characters, and none that does not show but a line break or a tab.';

  /** What the page says where it refuses a title itself. */
  const NOT_A_TITLE =
    'A title has 1 to 200 characters, on one line, and none that does not show.';

  /** The id both forms give the page's own refusal of a description, which the Description field names as what describes it. */
  const DESCRIPTION_REFUSAL = 'clubhouse-description-refusal';

  /** A description with a control character in it, which lays nothing out. */
  const WITH_A_CONTROL = `It adds${String.fromCharCode(1)}wrongly.`;

  /** A description that ends in half a surrogate pair. */
  const WITH_HALF_A_PAIR = `It adds wrongly ${String.fromCharCode(0xd83d)}`;

  /** How the field labelled `name` is marked for assistive technology: whether as invalid, and what it says describes it. */
  const markOf = (name: string): Array<boolean | string | null> => [
    field(name).getAttribute('aria-invalid') === 'true',
    field(name).getAttribute('aria-describedby'),
  ];

  /** The id of the alert right under the field labelled `name`; none where no alert stands there. */
  function idOfTheRefusalUnder(name: string): string | null {
    const found = field(name).closest('mat-form-field')?.nextElementSibling;
    return found?.getAttribute('role') === 'alert'
      ? found.getAttribute('id')
      : null;
  }

  it.each([
    ['holds a control character', WITH_A_CONTROL],
    ['ends in half a surrogate pair', WITH_HALF_A_PAIR],
    ['has 10,001 characters', 'a'.repeat(10_001)],
  ])(
    'refuses to save a description that %s itself, right under the Description field, which it marks as invalid and ties to that alert, sending nothing and keeping what was typed',
    async (_kind, description) => {
      // Arrange
      await open(ticket, project);
      type('Title', 'Mend the till');
      type('Description', description);

      // Act
      button('Save').click();

      // Assert
      await drained();
      server.expectNone({method: 'POST', url: TICKET});
      expect(alertsByPlace()).toEqual({
        ...NOWHERE,
        description: [NOT_A_DESCRIPTION],
      });
      expect(idOfTheRefusalUnder('Description')).toBe(DESCRIPTION_REFUSAL);
      expect(markOf('Description')).toEqual([true, DESCRIPTION_REFUSAL]);
      expect(markOf('Title')).toEqual([false, null]);
      expect(field('Title').value).toBe('Mend the till');
      expect(field('Description').value).toBe(description);
      expect(chosen('State')).toBe('In progress');
      expect(statuses()).toEqual([]);
    }
  );

  it('says both where it refuses the title and the description of a save, each right under its field, each field marked and tied to its own alert, and sends nothing', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', '   ');
    type('Description', WITH_A_CONTROL);

    // Act
    button('Save').click();

    // Assert
    await drained();
    server.expectNone({method: 'POST', url: TICKET});
    expect(alertsByPlace()).toEqual({
      ...NOWHERE,
      title: [NOT_A_TITLE],
      description: [NOT_A_DESCRIPTION],
    });
    expect(alerts()).toEqual([NOT_A_TITLE, NOT_A_DESCRIPTION]);
    expect(markOf('Title')).toEqual([true, TITLE_REFUSAL]);
    expect(markOf('Description')).toEqual([true, DESCRIPTION_REFUSAL]);
    expect(field('Title').value).toBe('   ');
    expect(field('Description').value).toBe(WITH_A_CONTROL);
  });

  it('says of the description alone that it is refused once the title is put right, where both were refused before', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', '   ');
    type('Description', WITH_A_CONTROL);
    button('Save').click();
    await drained();
    type('Title', 'Mend the till');

    // Act
    button('Save').click();

    // Assert
    await drained();
    server.expectNone({method: 'POST', url: TICKET});
    expect(alertsByPlace()).toEqual({
      ...NOWHERE,
      description: [NOT_A_DESCRIPTION],
    });
    expect(markOf('Title')).toEqual([false, null]);
    expect(markOf('Description')).toEqual([true, DESCRIPTION_REFUSAL]);
  });

  it('marks the Description field no longer, and says nothing under it, once a save is asked for after a description was refused, and after it is made', async () => {
    // Arrange
    await open(ticket, project);
    type('Description', WITH_A_CONTROL);
    button('Save').click();
    await drained();
    const markBefore = markOf('Description');
    type('Description', 'It adds wrongly on Mondays.');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    await drawnWhileWaiting();
    const markMeanwhile = markOf('Description');
    const saidMeanwhile = alerts();
    expect(asked.request.body).toEqual({
      version: 3,
      title: 'Fix the till',
      description: 'It adds wrongly on Mondays.',
      state: 'in progress',
    });
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush({
      ...ticket,
      description: 'It adds wrongly on Mondays.',
      version: 4,
    });
    await drained();
    expect(markBefore).toEqual([true, DESCRIPTION_REFUSAL]);
    expect(markMeanwhile).toEqual([false, null]);
    expect(saidMeanwhile).toEqual([]);
    expect(markOf('Description')).toEqual([false, null]);
    expect(alertsByPlace()).toEqual(NOWHERE);
    expect(statuses()).toEqual(['T-12 was saved.']);
  });

  it('leaves the Description field unmarked on a ticket just opened, and where the server refuses a save, which it says beside "Save"', async () => {
    // Arrange
    await open(ticket, project);
    const markOpened = markOf('Description');
    type('Description', 'It adds wrongly on Mondays.');

    // Act
    button('Save').click();

    // Assert
    const asked = await askedToChange(TICKET);
    asked.flush({reason: REFUSED_NOW}, REFUSED);
    await drained();
    expect(markOpened).toEqual([false, null]);
    expect(alertsByPlace()).toEqual({...NOWHERE, save: [REFUSED_NOW]});
    expect(markOf('Description')).toEqual([false, null]);
  });

  it('leaves the Description field unmarked where the page refuses the title alone', async () => {
    // Arrange
    await open(ticket, project);
    type('Title', '   ');

    // Act
    button('Save').click();

    // Assert
    await drained();
    expect(alertsByPlace()).toEqual({...NOWHERE, title: [NOT_A_TITLE]});
    expect(markOf('Description')).toEqual([false, null]);
  });

  it('says nothing of a refused description, and marks no field, on another ticket opened after it', async () => {
    // Arrange
    await open(ticket, project);
    type('Description', WITH_A_CONTROL);
    button('Save').click();
    await drained();
    const saidBefore = alerts();

    // Act
    await anotherOpenedAs(another);

    // Assert
    expect(saidBefore).toEqual([NOT_A_DESCRIPTION]);
    expect(headings()).toEqual(['Ticket T-13']);
    expect(alerts()).toEqual([]);
    expect(field('Description').value).toBe('');
    expect(markOf('Description')).toEqual([false, null]);
    expect(markOf('Title')).toEqual([false, null]);
  });

  it('says no longer that a description was refused once another change is asked for', async () => {
    // Arrange
    await open(ticket, project);
    type('Description', WITH_A_CONTROL);
    button('Save').click();
    await drained();
    const saidBefore = alerts();

    // Act
    button('Remove r_2').click();

    // Assert
    const asked = await askedToChange(REMOVAL);
    await drawnWhileWaiting();
    const saidMeanwhile = alerts();
    const markMeanwhile = markOf('Description');
    asked.flush({reason: REFUSED_NOW}, CONFLICT);
    await drained();
    expect(saidBefore).toEqual([NOT_A_DESCRIPTION]);
    expect(saidMeanwhile).toEqual([]);
    expect(markMeanwhile).toEqual([false, null]);
    expect(alertsByPlace()).toEqual({...NOWHERE, removal: [REFUSED_NOW]});
    expect(field('Description').value).toBe(WITH_A_CONTROL);
  });

  it('gives the focus after a removal on another ticket to the row at the removed row’s place, where the read of the ticket shown before fails meanwhile', async () => {
    // Arrange
    await open(ticket, project);
    button('Remove r_2').focus();
    button('Remove r_2').click();
    const first = await askedToChange(REMOVAL);
    first.flush(null, NO_CONTENT);
    const stale = await askedFor(TICKET);
    await anotherOpenedAs({...another, runs: [failed, completed]});
    button('Remove r_2').focus();
    button('Remove r_2').click();
    const second = await askedToChange(`${ANOTHER}/runs/removal`);
    second.flush(null, NO_CONTENT);
    const again = await askedFor(ANOTHER);

    // Act
    if (!stale.cancelled) stale.flush(null, SERVER_FAILED);
    await drawnWhileWaiting();
    again.flush({...another, runs: [completed]});

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(headings()).toEqual(['Ticket T-13']);
    expect(alerts()).toEqual([]);
    expect(removes().map(nameOf)).toEqual(['Remove r_1']);
    expect(document.activeElement).toBe(button('Remove r_1'));
  });

  it('gives the focus to the page’s heading on "Try again", and to no row, where the ticket read after a removal did not come', async () => {
    // Arrange
    await open({...ticket, runs: [failed, completed, third]}, project);
    button('Remove r_2').focus();
    button('Remove r_2').click();
    const asked = await askedToChange(REMOVAL);
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(TICKET);
    again.flush(null, SERVER_FAILED);
    await drained();
    button('Try again').focus();

    // Act
    button('Try again').click();

    // Assert
    const then = await askedFor(TICKET);
    then.flush({...ticket, runs: [completed, third]});
    await peopleGivenWhereAsked();
    await drained();
    await drawnAfter(LONG_ENOUGH_TO_GO_TO_A_PAGE);
    expect(removes().map(nameOf)).toEqual(['Remove r_1', 'Remove r_7']);
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('can be used by keyboard by an editor, its form, its chooser and the runs that can be added shown', async () => {
    // Arrange
    await open(ticket, project);
    await addableShown(addable);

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
        .filter(
          tag => tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
        )
    ).toEqual(['INPUT', 'TEXTAREA', 'SELECT', 'SELECT']);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('can be used by keyboard by the reader', async () => {
    // Arrange
    session = READER;
    await open(ticket, null);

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
    expect(headings()).toEqual(['Ticket T-12']);
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });

  it('can be used by keyboard while the dialog asks before a deletion', async () => {
    // Arrange
    await open(ticket, project);
    await deleteAsked();

    // Act
    const report = await axe.run(document.body, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = [
      ...(dialog()?.querySelectorAll<HTMLElement>(
        'a, button, input, select, textarea, [role=button]'
      ) ?? []),
    ];
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.map(control => control.textContent.trim())).toEqual([
      'Cancel',
      'Delete the ticket',
    ]);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});
