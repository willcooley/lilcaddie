import {InteractivityChecker} from '@angular/cdk/a11y';
import {
  HttpResponse,
  provideHttpClient,
  withInterceptors,
  type HttpInterceptorFn,
  type HttpRequest,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import {Injectable} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {MATERIAL_ANIMATIONS} from '@angular/material/core';
import {provideRouter, Router} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import axe from 'axe-core';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  buttonSaying,
  controlsIn,
  textOf,
  textsOf,
  typeInto,
} from '../testing/page_parts.js';
import {ClubhouseApi} from './clubhouse_api.js';
import {routes} from './routes.js';

const LIST = '/api/tickets';
const PROJECTS = '/api/projects';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const NO_CONTENT = {status: 204, statusText: 'No Content'};
const CONFLICT = {status: 409, statusText: 'Conflict'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

/** When every ticket and run of these tests was last heard of. */
const AT = '2026-12-01T10:00:00Z';

/** What the server answers `GET /api/session` with once an administrator signed in with a company account. */
const ADMINISTRATOR = {
  way: 'company',
  caller: {role: 'administrator', name: 'Grace Hopper', account: false},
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

/** jsdom lays nothing out, so every element counts as hidden to Material unless told otherwise. */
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
      // A menu and a dialog open and close at once, with no animation to wait for.
      {provide: MATERIAL_ANIMATIONS, useValue: {animationsDisabled: true}},
      {provide: InteractivityChecker, useClass: EveryElementLaidOut},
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

/** The request that changes something at `address`, once the page has made it. */
const askedToChange = (address: string): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'POST', url: address}));

const isForTheRecordOfARun = (request: HttpRequest<unknown>): boolean =>
  request.method === 'GET' && request.url.startsWith('/api/checkouts/');

/** A run's record as the server gives it, with the phases it has entered. */
const recordOf = (phases: readonly object[]): object => ({
  id: 'r_1',
  loop: 'feature',
  state: 'active',
  mark: 'verified',
  receivedAt: AT,
  checkedAt: AT,
  level: 'results',
  goal: 'Fix the till',
  phases,
  tickets: [],
});

/** The record of a run that has entered no phase, for which a card shows no bar. */
const NO_PHASE_YET = recordOf([]);

/**
 * Answers with `record` every request the cards have made for the record of a run, and gives the addresses they
 * asked, in order.
 */
async function recordsAnswered(
  record: object = NO_PHASE_YET
): Promise<string[]> {
  const asked = server.match(isForTheRecordOfARun);
  for (const each of asked) each.flush(record);
  await drained();
  return asked.map(each => each.request.url);
}

/** How a test opens the Board, where it is not as an administrator of two projects at `/board`. */
interface Opening {
  /** What the server answers the request for the projects with; null where the page makes none. */
  readonly projects?: object | null;
  readonly path?: string;
  readonly address?: string;
  /** What the server answers each request for the record of a run with. */
  readonly record?: object;
}

/**
 * Opens the Board, as the page's frame does once it has asked who is signed in, and answers its request for the list
 * of tickets, the one for the projects, and those its cards make for the records of their runs.
 */
async function open(tickets: object, opening: Opening = {}): Promise<void> {
  const {
    projects: choice = projects,
    path = '/board',
    address = LIST,
    record = NO_PHASE_YET,
  } = opening;
  await TestBed.inject(ClubhouseApi).session();
  await harness.navigateByUrl(path);
  const list = await askedFor(address);
  list.flush(tickets);
  if (choice !== null) {
    const asked = await askedFor(PROJECTS);
    asked.flush(choice);
  }
  await drawnWhileWaiting();
  await recordsAnswered(record);
}

/** What each button of the page shows, in order. */
const buttons = (): string[] => textsOf(page(), 'button');

/** The chooser of the page whose label says `name`. */
function chooser(name: string): HTMLSelectElement {
  const label = [...page().querySelectorAll('label')].find(
    candidate => textOf(candidate) === name
  );
  const found = label?.control;
  if (!(found instanceof HTMLSelectElement)) {
    throw new Error(`No chooser is labelled "${name}".`);
  }
  return found;
}

/** Makes the choice that says `choice` in the chooser labelled `name`, as a browser does it. */
function choose(name: string, choice: string): void {
  const found = chooser(name);
  found.selectedIndex = [...found.options].findIndex(
    each => textOf(each) === choice
  );
  found.dispatchEvent(new Event('input', {bubbles: true}));
  found.dispatchEvent(new Event('change', {bubbles: true}));
  harness.detectChanges();
}

/** The field the Board is searched with. */
function search(): HTMLInputElement {
  const found = page().querySelector<HTMLInputElement>('input[type=search]');
  if (found === null) throw new Error('The Board has no search field.');
  return found;
}

function searchFor(text: string): void {
  typeInto(page(), 'Search this board', text);
  harness.detectChanges();
}

/** What every alert on the page says, in order. */
const alerts = (): string[] =>
  [...page().querySelectorAll('[role=alert]')].map(found => {
    // An alert is drawn as a problem; one that is not is a fault of the page, whatever it says.
    if (!found.classList.contains('problem')) {
      throw new Error('An alert is not drawn as a problem.');
    }
    return textOf(found);
  });

/** What the page says has happened, in order: each of its status lines that says anything. */
const statuses = (): string[] => textsOf(page(), '[role=status]');

/** What the page says, with one space wherever it breaks. */
const said = (): string => textOf(page());

/** The columns of the Board, in order. */
const columns = (): HTMLElement[] => [
  ...page().querySelectorAll<HTMLElement>('section.board-column'),
];

/** How a column is named: its heading without the count of its cards. */
const nameOfColumn = (column: HTMLElement): string =>
  textsOf(column, 'h2')
    .join(' ')
    .replace(/\s\d+$/, '');

function column(name: string): HTMLElement {
  const found = columns().find(each => nameOfColumn(each) === name);
  if (found === undefined) throw new Error(`No column is named "${name}".`);
  return found;
}

/** The keys of the cards in the column named `name`, from the top. */
const cardsIn = (name: string): string[] =>
  textsOf(column(name), '.ticket-card a.identifier');

/** Where every ticket stands: each column's name with the keys of its cards, in order. */
const standing = (): Array<[string, string[]]> =>
  columns().map(each => [
    nameOfColumn(each),
    textsOf(each, '.ticket-card a.identifier'),
  ]);

/** The card of the ticket under `key`. */
function card(key: string): HTMLElement {
  const found = [...page().querySelectorAll<HTMLElement>('.ticket-card')].find(
    each => textsOf(each, 'a.identifier').includes(key)
  );
  if (found === undefined) throw new Error(`No card shows ${key}.`);
  return found;
}

/** The link on a card that says its ticket's key and leads to the ticket's page. */
function linkOf(key: string): HTMLAnchorElement {
  const found = card(key).querySelector<HTMLAnchorElement>('a.identifier');
  if (found === null) throw new Error(`The card of ${key} has no link.`);
  return found;
}

/** Presses a key with the focus on `on`, as a browser tells the page of it. */
function press(key: string, on: Element = document.body): KeyboardEvent {
  const pressed = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
  });
  on.dispatchEvent(pressed);
  harness.detectChanges();
  return pressed;
}

/** What each item of the open menu says, in order. A menu is shown over the page, outside it. */
const menuItems = (): string[] => textsOf(document, '[role=menuitem]');

/** Opens the Move menu on the card of `key`. */
function moveMenuOpened(key: string): void {
  buttonSaying(card(key), 'Move').click();
  harness.detectChanges();
}

/** Opens the Move menu on the card of `key` and chooses the item that says `item`. */
function moved(key: string, item: string): void {
  moveMenuOpened(key);
  const found = [
    ...document.querySelectorAll<HTMLElement>('[role=menuitem]'),
  ].find(candidate => textOf(candidate) === item);
  if (found === undefined) throw new Error(`No menu item says "${item}".`);
  found.click();
  harness.detectChanges();
}

/** Every dialog that is open. A dialog is shown over the page, outside it. */
const dialogs = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=dialog]'),
];

/** The one dialog that is open, once it is. */
const dialogShown = (): Promise<HTMLElement> =>
  vi.waitFor(() => {
    const [found] = dialogs();
    if (found === undefined) throw new Error('No dialog is open.');
    return found;
  });

/** A run as the list of tickets gives it with the ticket it is the latest run of. */
const runOf = (id: string, state: string, mark = 'verified'): object => ({
  checkout: 'c_1',
  repository: 'acme/shop',
  id,
  loop: 'feature',
  state,
  mark,
  receivedAt: AT,
  checkedAt: AT,
});

/** A ticket of the project Shop, given to nobody, as the list of tickets gives it. */
const listed = (
  key: string,
  title: string,
  state: string,
  latestRun: object | null = null
): object => ({
  key,
  title,
  state,
  assignee: null,
  assigneeInProject: false,
  project: {id: 'p_1', name: 'Shop'},
  changedAt: AT,
  latestRun,
});

/** A ticket nobody has started. */
const stock = listed('T-7', 'Count the stock', 'open');
/** A ticket an agent's run is under way on. */
const till = listed(
  'T-12',
  'Fix the till',
  'in progress',
  runOf('r_12', 'active')
);
/** A ticket whose run completed, which waits to be accepted. */
const hinges = listed(
  'T-5',
  'Oil the hinges',
  'in progress',
  runOf('r_5', 'completed')
);
/** A ticket a person accepted, whose run's record is verified. */
const sign = listed('T-3', 'Paint the sign', 'done', runOf('r_3', 'completed'));

/** One ticket in each column, with no further page. */
const tickets = {tickets: [till, stock, hinges, sign], next: null};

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

describe('the Board', () => {
  it('shows four columns in the order work moves through them, each saying what it holds', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Board']);
    expect(columns().map(each => [nameOfColumn(each), textOf(each)])).toEqual([
      ['Ready', expect.stringContaining('Written down, and no agent has')],
      [
        'Agent working',
        expect.stringContaining('An agent’s run is under way.'),
      ],
      ['Needs you', expect.stringContaining('The work stopped for a person')],
      ['Done', expect.stringContaining('A person accepted the work.')],
    ]);
  });

  it.each([
    ['open and has no run', listed('T-1', 'Sweep', 'open'), 'Ready'],
    [
      'open and has a run that completed',
      listed('T-1', 'Sweep', 'open', runOf('r_1', 'completed')),
      'Ready',
    ],
    [
      'in progress and has no run',
      listed('T-1', 'Sweep', 'in progress'),
      'Agent working',
    ],
    [
      'in progress with an active run',
      listed('T-1', 'Sweep', 'in progress', runOf('r_1', 'active')),
      'Agent working',
    ],
    [
      'in progress with a paused run',
      listed('T-1', 'Sweep', 'in progress', runOf('r_1', 'paused')),
      'Agent working',
    ],
    ['done and has no run', listed('T-1', 'Sweep', 'done'), 'Done'],
    [
      'done with a run that failed',
      listed('T-1', 'Sweep', 'done', runOf('r_1', 'failed')),
      'Done',
    ],
  ])(
    'puts a ticket that is %s in one column alone, and says nothing of why it waits',
    async (_kind, ticket, name) => {
      // Arrange
      const list = {tickets: [ticket], next: null};

      // Act
      await open(list);

      // Assert
      expect(standing().filter(([, cards]) => cards.length > 0)).toEqual([
        [name, ['T-1']],
      ]);
      expect(textsOf(page(), '.card-needs')).toEqual([]);
    }
  );

  it.each([
    [
      'is escalated',
      runOf('r_1', 'escalated'),
      'Its run is waiting for a person.',
    ],
    ['failed', runOf('r_1', 'failed'), 'Its run failed.'],
    ['was aborted', runOf('r_1', 'aborted'), 'Its run was aborted.'],
    [
      'completed',
      runOf('r_1', 'completed'),
      'Its run completed. Look at what it did, then accept it as done or send it back.',
    ],
    [
      'is active and marked not verified',
      runOf('r_1', 'active', 'not verified'),
      'The record of its latest run could not be verified.',
    ],
    [
      'completed and is marked not verified',
      runOf('r_1', 'completed', 'not verified'),
      'The record of its latest run could not be verified.',
    ],
  ])(
    'puts a ticket in progress whose latest run %s in Needs you, with the sentence that says why',
    async (_kind, run, why) => {
      // Arrange
      const list = {
        tickets: [listed('T-1', 'Sweep', 'in progress', run)],
        next: null,
      };

      // Act
      await open(list);

      // Assert
      expect(standing().filter(([, cards]) => cards.length > 0)).toEqual([
        ['Needs you', ['T-1']],
      ]);
      expect(textsOf(card('T-1'), '.card-needs')).toEqual([why]);
    }
  );

  it('shows on a card the ticket’s key linking to its page, its project, its title, its run and who oversees it', async () => {
    // Arrange
    const overseen = {
      ...till,
      assignee: 'ada@example.com',
      assigneeInProject: true,
    };

    // Act
    await open({tickets: [overseen, stock], next: null});

    // Assert
    expect(linkOf('T-12').getAttribute('href')).toBe('/tickets/T-12');
    expect(textsOf(card('T-12'), '.card-head .note')).toEqual(['Shop']);
    expect(textsOf(card('T-12'), '.card-title')).toEqual(['Fix the till']);
    expect(textsOf(card('T-12'), '.card-run > *')).toEqual([
      'active',
      'verified',
      'feature in acme/shop',
    ]);
    expect(textsOf(card('T-12'), 'p.note')).toEqual([
      'Overseen by: ada@example.com',
    ]);
    expect(textsOf(card('T-7'), 'p.note')).toEqual([
      'No run yet.',
      'Overseen by: Nobody',
    ]);
  });

  it('says "no longer in the project" after the address of an overseer the ticket’s project no longer names', async () => {
    // Arrange
    const former = {
      ...stock,
      assignee: 'linus@example.com',
      assigneeInProject: false,
    };

    // Act
    await open({tickets: [former], next: null});

    // Assert
    expect(textsOf(card('T-7'), 'p.note')).toContain(
      'Overseen by: linus@example.com (no longer in the project)'
    );
  });

  it('counts the cards of each column beside its name', async () => {
    // Arrange
    const list = {
      tickets: [till, stock, listed('T-6', 'Sweep the yard', 'open'), sign],
      next: null,
    };

    // Act
    await open(list);

    // Assert
    expect(
      columns().map(each => [nameOfColumn(each), textsOf(each, 'h2 .count')])
    ).toEqual([
      ['Ready', ['2']],
      ['Agent working', ['1']],
      ['Needs you', ['0']],
      ['Done', ['1']],
    ]);
  });

  it('counts above the columns the agents at work, the tickets that wait for a person, and how many of the done are verified', async () => {
    // Arrange
    const list = {
      tickets: [
        till,
        listed('T-11', 'Mend the door', 'in progress', runOf('r_11', 'paused')),
        listed('T-10', 'Sweep the yard', 'in progress'),
        hinges,
        listed('T-4', 'Wash the van', 'in progress', runOf('r_4', 'failed')),
        sign,
        listed('T-2', 'Buy paint', 'done', runOf('r_2', 'completed', 'signed')),
        listed('T-1', 'Order stock', 'done'),
        stock,
      ],
      next: null,
    };

    // Act
    await open(list);

    // Assert
    expect(
      [...page().querySelectorAll('dl.board-counts > div')].map(count => [
        textsOf(count, 'dt').join(' '),
        textsOf(count, 'dd').join(' '),
      ])
    ).toEqual([
      ['Agents at work', '1'],
      ['Waiting for you', '2'],
      ['Done and verified', '1 of 3'],
    ]);
  });

  it('says in each column that holds no ticket what belongs there', async () => {
    // Arrange
    const none = {tickets: [], next: null};

    // Act
    await open(none);

    // Assert
    expect(
      columns().map(each => [nameOfColumn(each), textsOf(each, 'li')])
    ).toEqual([
      ['Ready', ['Nothing is waiting to be started.']],
      [
        'Agent working',
        ['No agent is at work. Hand a ticket from Ready to an agent.'],
      ],
      ['Needs you', ['Nothing waits for you.']],
      ['Done', ['Nothing has been accepted yet.']],
    ]);
  });

  it('says that no ticket has been made yet, and how to make the first, where the list is empty', async () => {
    // Arrange
    const none = {tickets: [], next: null};

    // Act
    await open(none);

    // Assert
    expect(said()).toContain(
      'No ticket has been made yet. A ticket is the brief an agent works from: make the first one with New ticket.'
    );
  });

  it('shows on a card a bar with a part for each phase its run has entered, each saying its phase and standing in words', async () => {
    // Arrange
    const record = recordOf([
      {name: 'plan', checks: [{name: 'doc-complete', passed: true}]},
      {
        name: 'build',
        checks: [
          {name: 'tests-run', passed: true},
          {name: 'lint', passed: false},
        ],
      },
      {name: 'verify', checks: []},
    ]);

    // Act
    await open({tickets: [till], next: null}, {record});

    // Assert
    expect(
      textsOf(card('T-12'), 'ol[aria-label="Phases so far"] > li')
    ).toEqual(['plan: passed', 'build: failed', 'verify: under way']);
  });

  it('says under the bar of a card which phase its run is in, how many it has entered, and how the latest stands', async () => {
    // Arrange
    const record = recordOf([
      {name: 'plan', checks: [{name: 'doc-complete', passed: true}]},
      {name: 'build', checks: []},
    ]);

    // Act
    await open({tickets: [till], next: null}, {record});

    // Assert
    expect(textsOf(card('T-12'), '.phases-say')).toEqual([
      'Phase 2, build: under way.',
    ]);
  });

  it('reads the record of the latest run of each card in Agent working and in Needs you, and of none in Ready or Done', async () => {
    // Arrange
    const started = listed(
      'T-8',
      'Sweep the yard',
      'open',
      runOf('r_8', 'aborted')
    );
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);

    // Act
    list.flush({tickets: [till, started, hinges, sign], next: null});
    await drawnWhileWaiting();

    // Assert
    const asked = await recordsAnswered();
    expect(asked.toSorted()).toEqual([
      '/api/checkouts/c_1/runs/r_12',
      '/api/checkouts/c_1/runs/r_5',
    ]);
  });

  it('reads the records of the runs of the newest 24 cards whose work is under way or waits, and shows the others no bar', async () => {
    // Arrange
    const atWork = Array.from({length: 25}, (_, index) =>
      listed(
        `T-${100 - index}`,
        `Shelf ${100 - index}`,
        'in progress',
        runOf(`r_${100 - index}`, 'active')
      )
    );
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);

    // Act
    list.flush({tickets: atWork, next: null});
    await drawnWhileWaiting();

    // Assert
    const asked = await recordsAnswered(recordOf([{name: 'plan', checks: []}]));
    expect(asked).toHaveLength(24);
    expect(asked).not.toContain('/api/checkouts/c_1/runs/r_76');
    expect(textsOf(card('T-77'), '.phases-say')).toEqual([
      'Phase 1, plan: under way.',
    ]);
    expect(textsOf(card('T-76'), '.phases-say')).toEqual([]);
  });

  it('shows a card no bar where the record of its run cannot be read', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board');
    const list = await askedFor(LIST);
    list.flush({tickets: [till], next: null});
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    const record = await askedFor('/api/checkouts/c_1/runs/r_12');

    // Act
    record.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(cardsIn('Agent working')).toEqual(['T-12']);
    expect(card('T-12').querySelectorAll('ol')).toHaveLength(0);
    expect(alerts()).toEqual([]);
  });

  it('shows the reader the cards and nothing that changes a ticket: no Move, no Accept, no Hand to an agent, no New ticket and no chooser of projects', async () => {
    // Arrange
    session = READER;

    // Act
    await open(tickets, {projects: null});

    // Assert
    expect(standing()).toEqual([
      ['Ready', ['T-7']],
      ['Agent working', ['T-12']],
      ['Needs you', ['T-5']],
      ['Done', ['T-3']],
    ]);
    expect(buttons()).toEqual(['Help']);
    expect(page().querySelectorAll('select')).toHaveLength(0);
  });

  it('asks the server for no projects on the reader’s Board', async () => {
    // Arrange
    session = READER;

    // Act
    await open(tickets, {projects: null});

    // Assert
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    server.expectNone({method: 'GET', url: PROJECTS});
    expect(cardsIn('Ready')).toEqual(['T-7']);
  });

  it('shows a person no project names the cards with Move, and no New ticket and no chooser of projects', async () => {
    // Arrange
    session = {
      way: 'company',
      caller: {role: 'member', name: 'Ada Lovelace', account: false},
    };

    // Act
    await open({tickets: [stock], next: null}, {projects: {projects: []}});

    // Assert
    expect(buttons()).toEqual(['Help', 'Hand to an agent', 'Move']);
    expect(page().querySelectorAll('select')).toHaveLength(0);
  });

  it.each([
    ['Ready', 'T-7', ['Move to Agent working', 'Move to Done']],
    ['Agent working', 'T-12', ['Move to Ready', 'Move to Done']],
    ['Needs you', 'T-5', ['Move to Ready', 'Move to Done']],
    ['Done', 'T-3', ['Move to Ready', 'Move to Agent working']],
  ])(
    'offers in the Move menu of a card in %s the states its ticket is not in',
    async (_column, key, offered) => {
      // Arrange
      await open(tickets);

      // Act
      moveMenuOpened(key);

      // Assert
      expect(menuItems()).toEqual(offered);
    }
  );

  it('names the Move button of each card by its ticket’s key', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list);

    // Assert
    expect(
      [...page().querySelectorAll('button.move')].map(found =>
        found.getAttribute('aria-label')
      )
    ).toEqual(['Move T-7', 'Move T-12', 'Move T-5', 'Move T-3']);
  });

  it('asks the server to give the ticket the state chosen in the Move menu', async () => {
    // Arrange
    await open(tickets);

    // Act
    moved('T-7', 'Move to Done');

    // Assert
    const asked = await askedToChange('/api/tickets/T-7/state');
    expect(asked.request.body).toEqual({state: 'done'});
    asked.flush(null, NO_CONTENT);
    await drained();
  });

  it('shows a card in the column of the state its ticket was moved to, once the server has moved it', async () => {
    // Arrange
    await open(tickets);
    moved('T-7', 'Move to Done');
    const asked = await askedToChange('/api/tickets/T-7/state');
    await drawnWhileWaiting();
    const stoodMeanwhile = standing();

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    await drained();
    expect(stoodMeanwhile).toEqual([
      ['Ready', ['T-7']],
      ['Agent working', ['T-12']],
      ['Needs you', ['T-5']],
      ['Done', ['T-3']],
    ]);
    expect(standing()).toEqual([
      ['Ready', []],
      ['Agent working', ['T-12']],
      ['Needs you', ['T-5']],
      ['Done', ['T-7', 'T-3']],
    ]);
  });

  it.each([
    ['T-7', 'Move to Agent working', 'in progress', 'Agent working'],
    ['T-7', 'Move to Done', 'done', 'Done'],
    ['T-3', 'Move to Ready', 'open', 'Ready'],
  ])(
    'says as a status that %s moved, on "%s", naming the column it moved to',
    async (key, item, state, name) => {
      // Arrange
      await open(tickets);

      // Act
      moved(key, item);

      // Assert
      const asked = await askedToChange(`/api/tickets/${key}/state`);
      expect(asked.request.body).toEqual({state});
      asked.flush(null, NO_CONTENT);
      await drained();
      expect(statuses()).toEqual([`${key} moved to ${name}.`]);
      expect(alerts()).toEqual([]);
      expect(cardsIn(name)).toContain(key);
    }
  );

  it('puts the focus on the link of the card where it now stands, once its ticket has moved', async () => {
    // Arrange
    await open(tickets);
    moved('T-7', 'Move to Done');
    const asked = await askedToChange('/api/tickets/T-7/state');

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(cardsIn('Done')).toEqual(['T-7', 'T-3']);
    expect(document.activeElement).toBe(linkOf('T-7'));
  });

  it('keeps the card of a ticket whose latest run completed in Needs you when the ticket is moved to Agent working, the state it is in', async () => {
    // Arrange
    await open({tickets: [sign], next: null});
    moved('T-3', 'Move to Agent working');
    const asked = await askedToChange('/api/tickets/T-3/state');

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    await drawnWhileWaiting();
    await recordsAnswered();
    expect(standing()).toEqual([
      ['Ready', []],
      ['Agent working', []],
      ['Needs you', ['T-3']],
      ['Done', []],
    ]);
  });

  it('says in an alert that a ticket was not moved and why, in the server’s words, and leaves its card where it was', async () => {
    // Arrange
    const reason = 'Only a person of the ticket’s project changes it.';
    await open(tickets);

    // Act
    moved('T-7', 'Move to Done');

    // Assert
    const asked = await askedToChange('/api/tickets/T-7/state');
    asked.flush({reason}, CONFLICT);
    await drained();
    expect(alerts()).toEqual([`T-7 was not moved. ${reason}`]);
    expect(statuses()).toEqual([]);
    expect(standing()).toEqual([
      ['Ready', ['T-7']],
      ['Agent working', ['T-12']],
      ['Needs you', ['T-5']],
      ['Done', ['T-3']],
    ]);
  });

  it('says in an alert that a ticket was not moved where the server fails', async () => {
    // Arrange
    await open(tickets);

    // Act
    moved('T-7', 'Move to Done');

    // Assert
    const asked = await askedToChange('/api/tickets/T-7/state');
    asked.flush(null, SERVER_FAILED);
    await drained();
    expect(alerts()).toEqual([`T-7 was not moved. ${OTHER_PROBLEM}`]);
    expect(cardsIn('Ready')).toEqual(['T-7']);
  });

  it('says no longer that a ticket was not moved once the next move is asked for', async () => {
    // Arrange
    await open(tickets);
    moved('T-7', 'Move to Done');
    const refused = await askedToChange('/api/tickets/T-7/state');
    refused.flush(null, SERVER_FAILED);
    await drained();
    const saidBefore = alerts();

    // Act
    moved('T-7', 'Move to Done');

    // Assert
    const asked = await askedToChange('/api/tickets/T-7/state');
    await drawnWhileWaiting();
    const saidMeanwhile = alerts();
    asked.flush(null, NO_CONTENT);
    await drained();
    expect(saidBefore).toEqual([`T-7 was not moved. ${OTHER_PROBLEM}`]);
    expect(saidMeanwhile).toEqual([]);
    expect(alerts()).toEqual([]);
  });

  it('asks the server for one move at a time: a second "Accept as done" pressed while the first is on its way sends nothing', async () => {
    // Arrange
    const another = listed(
      'T-4',
      'Wash the van',
      'in progress',
      runOf('r_4', 'completed')
    );
    await open({tickets: [hinges, another], next: null});
    buttonSaying(card('T-5'), 'Accept as done').click();
    await drawnWhileWaiting();

    // Act
    buttonSaying(card('T-4'), 'Accept as done').click();

    // Assert
    await drawnWhileWaiting();
    const asked = server.match({method: 'POST'});
    expect(asked.map(each => each.request.url)).toEqual([
      '/api/tickets/T-5/state',
    ]);
    for (const each of asked) each.flush(null, NO_CONTENT);
    await drained();
    expect(cardsIn('Needs you')).toEqual(['T-4']);
  });

  it('marks "Accept as done" and the items of the Move menu as not available while a move is on its way', async () => {
    // Arrange
    const another = listed(
      'T-4',
      'Wash the van',
      'in progress',
      runOf('r_4', 'completed')
    );
    await open({tickets: [hinges, another], next: null});

    // Act
    buttonSaying(card('T-5'), 'Accept as done').click();

    // Assert
    const asked = await askedToChange('/api/tickets/T-5/state');
    await drawnWhileWaiting();
    moveMenuOpened('T-4');
    const marked = buttonSaying(card('T-4'), 'Accept as done').getAttribute(
      'aria-disabled'
    );
    const itemsSwitchedOff = [
      ...document.querySelectorAll('[role=menuitem]'),
    ].map(item => item.hasAttribute('disabled'));
    asked.flush(null, NO_CONTENT);
    await drained();
    expect(marked).toBe('true');
    expect(itemsSwitchedOff).toEqual([true, true]);
    expect(
      buttonSaying(card('T-4'), 'Accept as done').getAttribute('aria-disabled')
    ).not.toBe('true');
  });

  it('offers "Accept as done", named by the ticket’s key, on the card of a ticket whose latest run completed, and on no other', async () => {
    // Arrange
    const list = {
      tickets: [
        till,
        stock,
        hinges,
        listed('T-4', 'Wash the van', 'in progress', runOf('r_4', 'failed')),
        listed(
          'T-2',
          'Buy paint',
          'in progress',
          runOf('r_2', 'completed', 'not verified')
        ),
        sign,
      ],
      next: null,
    };

    // Act
    await open(list);

    // Assert
    expect(
      [...page().querySelectorAll('.ticket-card')]
        .filter(each => textsOf(each, 'button').includes('Accept as done'))
        .map(each => textsOf(each, 'a.identifier'))
    ).toEqual([['T-5']]);
    expect(
      buttonSaying(card('T-5'), 'Accept as done').getAttribute('aria-label')
    ).toBe('Accept T-5 as done');
  });

  it('asks the server to give the ticket the state done on "Accept as done", and then shows its card in Done', async () => {
    // Arrange
    await open(tickets);

    // Act
    buttonSaying(card('T-5'), 'Accept as done').click();

    // Assert
    const asked = await askedToChange('/api/tickets/T-5/state');
    expect(asked.request.body).toEqual({state: 'done'});
    asked.flush(null, NO_CONTENT);
    await drained();
    expect(cardsIn('Done')).toEqual(['T-5', 'T-3']);
    expect(statuses()).toEqual(['T-5 moved to Done.']);
  });

  it('offers "Hand to an agent", named by the ticket’s key, on the cards in Ready alone', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list);

    // Assert
    expect(
      [...page().querySelectorAll('.ticket-card')]
        .filter(each => textsOf(each, 'button').includes('Hand to an agent'))
        .map(each => textsOf(each, 'a.identifier'))
    ).toEqual([['T-7']]);
    expect(
      buttonSaying(card('T-7'), 'Hand to an agent').getAttribute('aria-label')
    ).toBe('Hand T-7 to an agent');
  });

  it('opens on "Hand to an agent" a dialog with the command to run in a checkout, which names the ticket’s key', async () => {
    // Arrange
    await open(tickets);

    // Act
    buttonSaying(card('T-7'), 'Hand to an agent').click();

    // Assert
    const dialog = await dialogShown();
    expect(textsOf(dialog, 'h2')).toEqual(['Hand T-7 to an agent']);
    expect(textsOf(dialog, 'code')).toEqual([
      'lilcaddie start feature --goal "<what to build>" --ticket T-7',
    ]);
    server.expectNone({method: 'POST'});
  });

  it('copies the command that names the ticket on "Copy the command" in that dialog, and says so', async () => {
    // Arrange
    const copies: string[] = [];
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: (command: string): boolean => {
        // A browser copies what is selected: the page selects the text in a field it makes for it.
        const selected = document.querySelector('textarea')?.value;
        if (command !== 'copy' || selected === undefined) return false;
        copies.push(selected);
        return true;
      },
    });
    await open(tickets);
    buttonSaying(card('T-7'), 'Hand to an agent').click();
    const dialog = await dialogShown();

    // Act
    buttonSaying(dialog, 'Copy the command').click();

    // Assert
    await drained();
    Reflect.deleteProperty(document, 'execCommand');
    expect(copies).toEqual([
      'lilcaddie start feature --goal "<what to build>" --ticket T-7',
    ]);
    expect(textsOf(dialog, '[role=status]')).toEqual([
      'The command was copied.',
    ]);
  });

  it('says in that dialog that the command could not be copied, and what to do, where the browser refuses to copy it', async () => {
    // Arrange
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: (): boolean => false,
    });
    await open(tickets);
    buttonSaying(card('T-7'), 'Hand to an agent').click();
    const dialog = await dialogShown();

    // Act
    buttonSaying(dialog, 'Copy the command').click();

    // Assert
    await drained();
    Reflect.deleteProperty(document, 'execCommand');
    expect(textsOf(dialog, '[role=status]')).toEqual([
      'The command could not be copied. Select it and copy it yourself.',
    ]);
  });

  it('opens on "New ticket" a dialog that takes a project, a title and a description', async () => {
    // Arrange
    await open(tickets);

    // Act
    buttonSaying(page(), 'New ticket').click();

    // Assert
    const dialog = await dialogShown();
    expect(textsOf(dialog, 'h2')).toEqual(['New ticket']);
    expect(textsOf(dialog, 'label')).toEqual([
      'Project',
      'Title',
      'Description',
    ]);
    expect(textsOf(dialog, 'option')).toEqual(['Shop', 'Tools']);
  });

  it('makes the ticket typed in that dialog, in the first project where none other was chosen', async () => {
    // Arrange
    await open(tickets);
    buttonSaying(page(), 'New ticket').click();
    const dialog = await dialogShown();
    typeInto(dialog, 'Title', 'Sweep the yard');

    // Act
    buttonSaying(dialog, 'Make the ticket').click();

    // Assert
    const asked = await askedToChange(LIST);
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Sweep the yard',
      description: '',
    });
    asked.flush({key: 'T-13'});
    const again = await askedFor(LIST);
    again.flush(tickets);
    await drained();
  });

  it('closes that dialog once the ticket is made, says that it was made and where it stands, and reads the list again', async () => {
    // Arrange
    await open(tickets);
    buttonSaying(page(), 'New ticket').click();
    const dialog = await dialogShown();
    typeInto(dialog, 'Title', 'Sweep the yard');
    buttonSaying(dialog, 'Make the ticket').click();
    const asked = await askedToChange(LIST);

    // Act
    asked.flush({key: 'T-13'});

    // Assert
    const again = await askedFor(LIST);
    again.flush({
      tickets: [listed('T-13', 'Sweep the yard', 'open'), stock, sign],
      next: null,
    });
    await drained();
    await vi.waitFor(() => {
      expect(dialogs()).toEqual([]);
    });
    expect(statuses()).toEqual(['T-13 was made. It stands in Ready.']);
    expect(cardsIn('Ready')).toEqual(['T-13', 'T-7']);
  });

  it('starts that dialog on the project the address names, and makes the ticket in it', async () => {
    // Arrange
    await open(
      {tickets: [], next: null},
      {path: '/board?project=p_2', address: '/api/tickets?project=p_2'}
    );
    buttonSaying(page(), 'New ticket').click();
    const dialog = await dialogShown();
    typeInto(dialog, 'Title', 'Sharpen the saw');

    // Act
    buttonSaying(dialog, 'Make the ticket').click();

    // Assert
    const asked = await askedToChange(LIST);
    expect(asked.request.body).toEqual({
      project: 'p_2',
      title: 'Sharpen the saw',
      description: '',
    });
    asked.flush({key: 'T-13'});
    const again = await askedFor('/api/tickets?project=p_2');
    again.flush({tickets: [], next: null});
    await drained();
  });

  it('makes no ticket, says nothing and reads no list again where that dialog is left with Cancel', async () => {
    // Arrange
    await open(tickets);
    buttonSaying(page(), 'New ticket').click();
    const dialog = await dialogShown();
    typeInto(dialog, 'Title', 'Sweep the yard');

    // Act
    buttonSaying(dialog, 'Cancel').click();

    // Assert
    await vi.waitFor(() => {
      expect(dialogs()).toEqual([]);
    });
    await drained();
    server.expectNone({method: 'POST', url: LIST});
    server.expectNone({method: 'GET', url: LIST});
    expect(statuses()).toEqual([]);
  });

  it.each([
    ['its title', 'stock', ['T-7']],
    ['its title, whatever the case of the letters', 'COUNT THE', ['T-7']],
    ['its key', 't-12', ['T-12']],
    ['a part of its key', 'T-', ['T-7', 'T-12', 'T-5', 'T-3']],
  ])(
    'shows the cards alone whose ticket the search finds by %s',
    async (_by, sought, found) => {
      // Arrange
      await open(tickets);

      // Act
      searchFor(sought);

      // Assert
      expect(standing().flatMap(([, cards]) => cards)).toEqual(found);
    }
  );

  it('says "No ticket found here." in a column the search leaves no card in, and what belongs there again once the search is emptied', async () => {
    // Arrange
    await open({tickets: [stock, sign], next: null});

    // Act
    searchFor('stock');

    // Assert
    const saidWhileSearching = columns().map(each =>
      textsOf(each, 'li.nothing')
    );
    searchFor('');
    expect(saidWhileSearching).toEqual([
      [],
      ['No ticket found here.'],
      ['No ticket found here.'],
      ['No ticket found here.'],
    ]);
    expect(columns().map(each => textsOf(each, 'li.nothing'))).toEqual([
      [],
      ['No agent is at work. Hand a ticket from Ready to an agent.'],
      ['Nothing waits for you.'],
      [],
    ]);
  });

  it('counts above the columns every ticket read, whatever the search shows', async () => {
    // Arrange
    await open(tickets);

    // Act
    searchFor('stock');

    // Assert
    expect(textsOf(page(), 'dl.board-counts dd')).toEqual(['1', '1', '1 of 1']);
    expect(textsOf(page(), 'h2 .count')).toEqual(['1', '0', '0', '0']);
  });

  it('offers an administrator a chooser of every project and each project by name, on every project at first', async () => {
    // Arrange
    session = ADMINISTRATOR;

    // Act
    await open(tickets);

    // Assert
    expect([...chooser('Project').options].map(textOf)).toEqual([
      'Every project',
      'Shop',
      'Tools',
    ]);
    expect([...chooser('Project').selectedOptions].map(textOf)).toEqual([
      'Every project',
    ]);
  });

  it('puts the project chosen in the address and asks the server for that project’s tickets alone', async () => {
    // Arrange
    await open(tickets);

    // Act
    choose('Project', 'Tools');

    // Assert
    const ofTools = await askedFor('/api/tickets?project=p_2');
    ofTools.flush({
      tickets: [
        {
          ...listed('T-9', 'Sharpen the saw', 'open'),
          project: {id: 'p_2', name: 'Tools'},
        },
      ],
      next: null,
    });
    await drained();
    expect(TestBed.inject(Router).url).toBe('/board?project=p_2');
    expect(standing().flatMap(([, cards]) => cards)).toEqual(['T-9']);
  });

  it('takes the project out of the address and asks for every ticket where "Every project" is chosen', async () => {
    // Arrange
    await open(
      {tickets: [], next: null},
      {path: '/board?project=p_2', address: '/api/tickets?project=p_2'}
    );
    const chosenAtFirst = [...chooser('Project').selectedOptions].map(textOf);

    // Act
    choose('Project', 'Every project');

    // Assert
    const every = await askedFor(LIST);
    every.flush({tickets: [stock], next: null});
    await drained();
    expect(chosenAtFirst).toEqual(['Tools']);
    expect(TestBed.inject(Router).url).toBe('/board');
    expect(cardsIn('Ready')).toEqual(['T-7']);
  });

  it('leads from "See as a list" to the Tickets page, of the project the address names where it names one', async () => {
    // Arrange
    const ofTools = {tickets: [], next: null};

    // Act
    await open(ofTools, {
      path: '/board?project=p_2',
      address: '/api/tickets?project=p_2',
    });

    // Assert
    expect(
      [...page().querySelectorAll('.board-tools a')].map(link => [
        textOf(link),
        link.getAttribute('href'),
      ])
    ).toEqual([['See as a list', '/tickets?project=p_2']]);
  });

  it('reads a list in several pages page after page, each from the place the server gave, and shows every ticket read', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board');
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    const first = await askedFor(LIST);

    // Act
    first.flush({tickets: [listed('T-9', 'Sweep', 'open')], next: 'p2'});
    const second = await askedFor('/api/tickets?after=p2');
    second.flush({tickets: [listed('T-8', 'Mop', 'open')], next: 'p3'});
    const third = await askedFor('/api/tickets?after=p3');
    third.flush({tickets: [listed('T-7', 'Dust', 'done')], next: null});

    // Assert
    await drained();
    expect(standing()).toEqual([
      ['Ready', ['T-9', 'T-8']],
      ['Agent working', []],
      ['Needs you', []],
      ['Done', ['T-7']],
    ]);
    expect(said()).not.toContain('The Board shows the newest');
  });

  it('reads the pages of one project’s tickets by the project and the place the server gave', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board?project=p_1');
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    const first = await askedFor('/api/tickets?project=p_1');

    // Act
    first.flush({tickets: [listed('T-9', 'Sweep', 'open')], next: 'p2'});

    // Assert
    const second = await askedFor('/api/tickets?project=p_1&after=p2');
    second.flush({tickets: [listed('T-8', 'Mop', 'open')], next: null});
    await drained();
    expect(cardsIn('Ready')).toEqual(['T-9', 'T-8']);
  });

  it('reads five pages at most, and then says that it shows the newest tickets alone and where the older ones are', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board');
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    const first = await askedFor(LIST);
    first.flush({tickets: [listed('T-9', 'Sweep', 'open')], next: 'p2'});

    // Act
    for (const [key, after, next] of [
      ['T-8', 'p2', 'p3'],
      ['T-7', 'p3', 'p4'],
      ['T-6', 'p4', 'p5'],
      ['T-5', 'p5', 'p6'],
    ]) {
      const asked = await askedFor(`/api/tickets?after=${after}`);
      asked.flush({tickets: [listed(key ?? '', 'Sweep', 'open')], next});
    }

    // Assert
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    server.expectNone({method: 'GET', url: '/api/tickets?after=p6'});
    expect(cardsIn('Ready')).toEqual(['T-9', 'T-8', 'T-7', 'T-6', 'T-5']);
    expect(textsOf(page(), 'p.note')).toContain(
      'The Board shows the newest 5 tickets. Older ones are on the Tickets page.'
    );
  });

  it('says "Loading the board…" as a status until the list has come', async () => {
    // Arrange
    session = READER;
    await TestBed.inject(ClubhouseApi).session();

    // Act
    await harness.navigateByUrl('/board');

    // Assert
    const list = await askedFor(LIST);
    await drawnWhileWaiting();
    const saidMeanwhile = statuses();
    list.flush({tickets: [stock], next: null});
    await drained();
    expect(saidMeanwhile).toEqual(['Loading the board…']);
    expect(statuses()).toEqual([]);
  });

  it('says why the list of tickets could not be loaded, shows no column, and offers to try again', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);

    // Act
    list.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(textsOf(page(), 'h1')).toEqual(['Board']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttonSaying(page(), 'Try again').type).toBe('button');
    expect(columns()).toEqual([]);
  });

  it('says in the server’s words why it refused the list of tickets', async () => {
    // Arrange
    const reason = 'No project is named p_9.';
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board?project=p_9');
    const list = await askedFor('/api/tickets?project=p_9');
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);

    // Act
    list.flush({reason}, {status: 404, statusText: 'Not Found'});

    // Assert
    await drained();
    expect(alerts()).toEqual([reason]);
  });

  it('says that the list could not be loaded where a later page of it fails, showing no ticket of the pages before', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board');
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    const first = await askedFor(LIST);
    first.flush({tickets: [stock], next: 'p2'});
    const second = await askedFor('/api/tickets?after=p2');

    // Act
    second.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(columns()).toEqual([]);
  });

  it('asks for the list of tickets again on "Try again", and shows what the server then gives', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    list.flush(null, SERVER_FAILED);
    await drained();

    // Act
    buttonSaying(page(), 'Try again').click();

    // Assert
    const again = await askedFor(LIST);
    again.flush({tickets: [stock], next: null});
    await drained();
    expect(alerts()).toEqual([]);
    expect(cardsIn('Ready')).toEqual(['T-7']);
    expect(buttons()).not.toContain('Try again');
  });

  it('moves the focus to the page’s heading once the list has come after "Try again"', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/board');
    const list = await askedFor(LIST);
    const choice = await askedFor(PROJECTS);
    choice.flush(projects);
    list.flush(null, SERVER_FAILED);
    await drained();
    buttonSaying(page(), 'Try again').focus();

    // Act
    buttonSaying(page(), 'Try again').click();

    // Assert
    const again = await askedFor(LIST);
    again.flush({tickets: [stock], next: null});
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(cardsIn('Ready')).toEqual(['T-7']);
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('puts the focus in the search field when / is pressed, and keeps the browser from acting on the key', async () => {
    // Arrange
    await open(tickets);

    // Act
    const pressed = press('/');

    // Assert
    expect(document.activeElement).toBe(search());
    expect(pressed.defaultPrevented).toBe(true);
  });

  it.each(['c', 'C'])(
    'opens the dialog for a new ticket when %s is pressed',
    async key => {
      // Arrange
      await open(tickets);

      // Act
      press(key);

      // Assert
      const dialog = await dialogShown();
      expect(textsOf(dialog, 'h2')).toEqual(['New ticket']);
    }
  );

  it('opens no dialog when C is pressed on the reader’s Board', async () => {
    // Arrange
    session = READER;
    await open(tickets, {projects: null});

    // Act
    const pressed = press('c');

    // Assert
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(dialogs()).toEqual([]);
    expect(pressed.defaultPrevented).toBe(false);
  });

  it.each(['c', '/', 'm'])(
    'leaves the key %s to the search field while something is typed in it',
    async key => {
      // Arrange
      await open(tickets);
      linkOf('T-7').focus();
      search().focus();

      // Act
      const pressed = press(key, search());

      // Assert
      await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
      expect(pressed.defaultPrevented).toBe(false);
      expect(dialogs()).toEqual([]);
      expect(menuItems()).toEqual([]);
      expect(document.activeElement).toBe(search());
    }
  );

  it.each([
    ['Control', {ctrlKey: true}],
    ['Command', {metaKey: true}],
    ['Alt', {altKey: true}],
  ])(
    'opens no dialog when C is pressed with %s held',
    async (_modifier, held) => {
      // Arrange
      await open(tickets);
      const pressed = new KeyboardEvent('keydown', {
        key: 'c',
        bubbles: true,
        cancelable: true,
        ...held,
      });

      // Act
      document.body.dispatchEvent(pressed);

      // Assert
      await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
      expect(dialogs()).toEqual([]);
      expect(pressed.defaultPrevented).toBe(false);
    }
  );

  it('opens no second dialog when C is pressed while the dialog for a new ticket is open', async () => {
    // Arrange
    await open(tickets);
    press('c');
    await dialogShown();

    // Act
    press('c');

    // Assert
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(dialogs()).toHaveLength(1);
  });

  it.each([
    ['ArrowDown', 'T-9', 'T-7', 'the next card of its column'],
    ['ArrowUp', 'T-7', 'T-9', 'the card before it in its column'],
    [
      'ArrowRight',
      'T-9',
      'T-5',
      'the card level with it in the nearest column to the right that has cards',
    ],
    [
      'ArrowRight',
      'T-7',
      'T-5',
      'the last card of the nearest column to the right, where that column has none level with it',
    ],
    [
      'ArrowLeft',
      'T-3',
      'T-5',
      'the card level with it in the nearest column to the left that has cards',
    ],
    [
      'ArrowLeft',
      'T-5',
      'T-9',
      'the card level with it in the nearest column to the left, over a column with no card',
    ],
  ])(
    'moves the focus on %s from the card of %s to that of %s: %s',
    async (key, from, to) => {
      // Arrange
      await open({
        tickets: [listed('T-9', 'Sweep the yard', 'open'), stock, hinges, sign],
        next: null,
      });
      linkOf(from).focus();

      // Act
      const pressed = press(key, linkOf(from));

      // Assert
      expect(document.activeElement).toBe(linkOf(to));
      expect(pressed.defaultPrevented).toBe(true);
    }
  );

  it.each([
    ['ArrowUp', 'T-9', 'the first card of its column'],
    ['ArrowDown', 'T-7', 'the last card of its column'],
    ['ArrowLeft', 'T-9', 'a card of the first column'],
    ['ArrowRight', 'T-3', 'a card of the last column'],
  ])(
    'leaves the focus where it is on %s from the card of %s, %s',
    async (key, from) => {
      // Arrange
      await open({
        tickets: [listed('T-9', 'Sweep the yard', 'open'), stock, hinges, sign],
        next: null,
      });
      linkOf(from).focus();

      // Act
      const pressed = press(key, linkOf(from));

      // Assert
      expect(document.activeElement).toBe(linkOf(from));
      expect(pressed.defaultPrevented).toBe(false);
    }
  );

  it.each(['m', 'M'])(
    'opens the Move menu of the card that holds the focus when %s is pressed',
    async key => {
      // Arrange
      await open(tickets);
      linkOf('T-7').focus();

      // Act
      press(key, linkOf('T-7'));

      // Assert
      expect(menuItems()).toEqual(['Move to Agent working', 'Move to Done']);
    }
  );

  it('opens no menu when M is pressed with the focus on no card', async () => {
    // Arrange
    await open(tickets);

    // Act
    press('m');

    // Assert
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(menuItems()).toEqual([]);
  });

  it('opens no menu when M is pressed on a card of the reader’s Board, which has none', async () => {
    // Arrange
    session = READER;
    await open(tickets, {projects: null});
    linkOf('T-7').focus();

    // Act
    const pressed = press('m', linkOf('T-7'));

    // Assert
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(menuItems()).toEqual([]);
    expect(pressed.defaultPrevented).toBe(false);
  });

  it('explains under Help what each column holds, what the bar on a card says, and the keys', async () => {
    // Arrange
    await open(tickets);

    // Act
    buttonSaying(page(), 'Help').click();
    harness.detectChanges();

    // Assert
    const explained = textsOf(page(), 'clubhouse-page-help p');
    expect(explained).toHaveLength(4);
    expect(explained[1]).toContain('Ready holds tickets nobody has started.');
    expect(explained[2]).toContain(
      'The bar on a card has a part for each phase its run has entered'
    );
    expect(explained[3]).toBe(
      'Keys: / goes to the search, C makes a ticket, the arrow keys go from card to card, Enter opens the card’s ticket and M opens its Move menu. Dragging a card to another column moves it too.'
    );
  });

  it('titles the browser’s tab "Board – Clubhouse"', async () => {
    // Arrange
    session = READER;

    // Act
    await open(tickets, {projects: null});

    // Assert
    expect(document.title).toBe('Board – Clubhouse');
  });

  it('shows a title that holds markup as the characters written, making no element of it', async () => {
    // Arrange
    const written = '<img src=x onerror=alert(1)>';
    const list = {tickets: [listed('T-1', written, 'open')], next: null};

    // Act
    await open(list);

    // Assert
    expect(textsOf(card('T-1'), '.card-title')).toEqual([written]);
    expect(page().querySelectorAll('img, script')).toHaveLength(0);
  });

  it('can be used by keyboard and passes the accessibility check, with cards in every column and the bar of a run shown', async () => {
    // Arrange
    await open(tickets, {
      record: recordOf([
        {name: 'plan', checks: [{name: 'doc-complete', passed: true}]},
        {name: 'build', checks: []},
      ]),
    });

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = controlsIn(page());
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(textsOf(page(), '.phases-say')).toHaveLength(2);
    expect(
      controls
        .map(control => control.tagName)
        .filter(tag => tag !== 'A' && tag !== 'BUTTON' && tag !== 'DIV')
    ).toEqual(['SELECT', 'INPUT']);
    expect(controls.filter(control => control.tabIndex < 0)).toEqual([]);
  });
});
