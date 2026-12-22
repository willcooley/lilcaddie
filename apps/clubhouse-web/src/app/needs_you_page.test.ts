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
import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import axe from 'axe-core';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  buttonSaying,
  controlsIn,
  textOf,
  textsOf,
} from '../testing/page_parts.js';
import {ClubhouseApi} from './clubhouse_api.js';
import {routes} from './routes.js';

const LIST = '/api/tickets';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const NO_CONTENT = {status: 204, statusText: 'No Content'};
const CONFLICT = {status: 409, statusText: 'Conflict'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

/** What the page says to do about a ticket whose run completed. */
const TO_ACCEPT =
  'Read what the run did on its page. If it is what the ticket asked for, accept it; if not, change the ticket and hand it over again.';
/** What the page says to do about a ticket whose run stopped any other way. */
const TO_LOOK =
  'Open the run to see where it stopped. Approving, rejecting and starting again are done with lilcaddie in the run’s checkout.';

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

/** The record of a run that has entered no phase, for which a ticket shows no bar. */
const NO_PHASE_YET = recordOf([]);

/**
 * Answers with `record` every request the page has made for the record of a run, and gives the addresses it asked,
 * in order.
 */
async function recordsAnswered(
  record: object = NO_PHASE_YET
): Promise<string[]> {
  const asked = server.match(isForTheRecordOfARun);
  for (const each of asked) each.flush(record);
  await drained();
  return asked.map(each => each.request.url);
}

/**
 * Opens the Needs you page at `path`, as the page's frame does once it has asked who is signed in, and answers its
 * request for the list of tickets at `address` and those it makes for the records of the runs.
 */
async function open(
  tickets: object,
  path = '/needs-you',
  address = LIST
): Promise<void> {
  await TestBed.inject(ClubhouseApi).session();
  await harness.navigateByUrl(path);
  const list = await askedFor(address);
  list.flush(tickets);
  await drawnWhileWaiting();
  await recordsAnswered();
}

/** What each button of the page shows, in order. */
const buttons = (): string[] => textsOf(page(), 'button');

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

/** The tickets the page lists as waiting, in order. */
const listedAsWaiting = (): HTMLElement[] => [
  ...page().querySelectorAll<HTMLElement>('ul.waiting > li'),
];

/** The keys of the tickets the page lists as waiting, in order. */
const waiting = (): string[] => textsOf(page(), 'ul.waiting a.identifier');

/** The ticket under `key` as the page lists it. */
function waitingUnder(key: string): HTMLElement {
  const found = listedAsWaiting().find(each =>
    textsOf(each, 'a.identifier').includes(key)
  );
  if (found === undefined) throw new Error(`${key} is not listed.`);
  return found;
}

/** Each link of the ticket listed under `key`: what it says and where it leads. */
const linksOf = (key: string): Array<[string, string | null]> =>
  [...waitingUnder(key).querySelectorAll('a')].map(link => [
    textOf(link),
    link.getAttribute('href'),
  ]);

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
/** A ticket whose run stopped for a person. */
const van = listed(
  'T-4',
  'Wash the van',
  'in progress',
  runOf('r_4', 'escalated')
);
/** A ticket a person accepted. */
const sign = listed('T-3', 'Paint the sign', 'done', runOf('r_3', 'completed'));

/** Tickets of every standing, two of which wait for a person, with no further page. */
const tickets = {tickets: [till, stock, hinges, van, sign], next: null};

describe('the Needs you page', () => {
  it('lists the tickets alone whose work waits for a person, each key linking to the ticket’s page', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Needs you']);
    expect(waiting()).toEqual(['T-5', 'T-4']);
    expect(linksOf('T-5')[0]).toEqual(['T-5', '/tickets/T-5']);
    expect(linksOf('T-4')[0]).toEqual(['T-4', '/tickets/T-4']);
  });

  it.each([
    [
      'is waiting for a person',
      runOf('r_1', 'escalated'),
      'Its run is waiting for a person.',
      TO_LOOK,
    ],
    ['failed', runOf('r_1', 'failed'), 'Its run failed.', TO_LOOK],
    ['was aborted', runOf('r_1', 'aborted'), 'Its run was aborted.', TO_LOOK],
    [
      'completed',
      runOf('r_1', 'completed'),
      'Its run completed. Look at what it did, then accept it as done or send it back.',
      TO_ACCEPT,
    ],
    [
      'is active and marked not verified',
      runOf('r_1', 'active', 'not verified'),
      'The record of its latest run could not be verified.',
      TO_LOOK,
    ],
    [
      'completed and is marked not verified',
      runOf('r_1', 'completed', 'not verified'),
      'The record of its latest run could not be verified.',
      TO_LOOK,
    ],
  ])(
    'says of a ticket in progress whose latest run %s why it waits and what to do about it',
    async (_kind, run, why, whatToDo) => {
      // Arrange
      const list = {
        tickets: [listed('T-1', 'Sweep the yard', 'in progress', run)],
        next: null,
      };

      // Act
      await open(list);

      // Assert
      expect(textsOf(waitingUnder('T-1'), '.card-needs')).toEqual([why]);
      expect(textsOf(waitingUnder('T-1'), ':scope > p:not([class])')).toEqual([
        whatToDo,
      ]);
    }
  );

  it.each([
    ['open and has no run', listed('T-1', 'Sweep', 'open')],
    [
      'open with a run that failed',
      listed('T-1', 'Sweep', 'open', runOf('r_1', 'failed')),
    ],
    ['in progress and has no run', listed('T-1', 'Sweep', 'in progress')],
    [
      'in progress with an active run',
      listed('T-1', 'Sweep', 'in progress', runOf('r_1', 'active')),
    ],
    [
      'in progress with a paused run',
      listed('T-1', 'Sweep', 'in progress', runOf('r_1', 'paused')),
    ],
    [
      'done with a run that completed',
      listed('T-1', 'Sweep', 'done', runOf('r_1', 'completed')),
    ],
    [
      'done with a run marked not verified',
      listed('T-1', 'Sweep', 'done', runOf('r_1', 'failed', 'not verified')),
    ],
  ])('does not list a ticket that is %s', async (_kind, ticket) => {
    // Arrange
    const list = {tickets: [ticket, hinges], next: null};

    // Act
    await open(list);

    // Assert
    expect(waiting()).toEqual(['T-5']);
  });

  it('shows of a ticket its project, its title, how its run stands, and the loop and the repository of the run', async () => {
    // Arrange
    const list = {tickets: [van], next: null};

    // Act
    await open(list);

    // Assert
    expect(textsOf(waitingUnder('T-4'), '.card-head .note')).toEqual(['Shop']);
    expect(textsOf(waitingUnder('T-4'), '.card-title')).toEqual([
      'Wash the van',
    ]);
    expect(textsOf(waitingUnder('T-4'), '.card-run > *')).toEqual([
      'waiting for a person',
      'feature in acme/shop',
    ]);
  });

  it('leads from each ticket to the page of its latest run, by a link that names the ticket', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list);

    // Assert
    expect(linksOf('T-5')[1]).toEqual([
      'See what the run did for T-5',
      '/checkouts/c_1/runs/r_5',
    ]);
    expect(linksOf('T-4')[1]).toEqual([
      'See what the run did for T-4',
      '/checkouts/c_1/runs/r_4',
    ]);
  });

  it('reads the record of the latest run of each ticket it lists, and of no other', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you');
    const list = await askedFor(LIST);

    // Act
    list.flush(tickets);
    await drawnWhileWaiting();

    // Assert
    const asked = await recordsAnswered();
    expect(asked.toSorted()).toEqual([
      '/api/checkouts/c_1/runs/r_4',
      '/api/checkouts/c_1/runs/r_5',
    ]);
  });

  it('shows with each ticket the phases its run has entered, and says how the latest stands', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you');
    const list = await askedFor(LIST);
    list.flush({tickets: [van], next: null});
    await drawnWhileWaiting();

    // Act
    await recordsAnswered(
      recordOf([
        {name: 'plan', checks: [{name: 'doc-complete', passed: true}]},
        {name: 'build', checks: [{name: 'tests-run', passed: false}]},
      ])
    );

    // Assert
    expect(
      textsOf(waitingUnder('T-4'), 'ol[aria-label="Phases so far"] > li')
    ).toEqual(['plan: passed', 'build: failed']);
    expect(textsOf(waitingUnder('T-4'), '.phases-say')).toEqual([
      'Phase 2, build: failed.',
    ]);
  });

  it('lists a ticket without the phases of its run where the run’s record cannot be read', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you');
    const list = await askedFor(LIST);
    list.flush({tickets: [van], next: null});
    const record = await askedFor('/api/checkouts/c_1/runs/r_4');

    // Act
    record.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(waiting()).toEqual(['T-4']);
    expect(waitingUnder('T-4').querySelectorAll('ol')).toHaveLength(0);
    expect(alerts()).toEqual([]);
  });

  it('offers "Accept as done", named by the ticket’s key, where the ticket’s run completed, and nowhere else', async () => {
    // Arrange
    const list = {
      tickets: [
        hinges,
        van,
        listed('T-2', 'Buy paint', 'in progress', runOf('r_2', 'failed')),
        listed(
          'T-1',
          'Order stock',
          'in progress',
          runOf('r_1', 'completed', 'not verified')
        ),
      ],
      next: null,
    };

    // Act
    await open(list);

    // Assert
    expect(waiting()).toEqual(['T-5', 'T-4', 'T-2', 'T-1']);
    expect(
      listedAsWaiting()
        .filter(each => textsOf(each, 'button').includes('Accept as done'))
        .map(each => textsOf(each, 'a.identifier'))
    ).toEqual([['T-5']]);
    expect(
      buttonSaying(waitingUnder('T-5'), 'Accept as done').getAttribute(
        'aria-label'
      )
    ).toBe('Accept T-5 as done');
  });

  it('offers the reader no "Accept as done", and still lists what waits with why and what to do', async () => {
    // Arrange
    session = READER;

    // Act
    await open(tickets);

    // Assert
    expect(waiting()).toEqual(['T-5', 'T-4']);
    expect(buttons()).toEqual(['Help']);
    expect(textsOf(waitingUnder('T-5'), ':scope > p:not([class])')).toEqual([
      TO_ACCEPT,
    ]);
  });

  it('asks the server to give the ticket the state done on "Accept as done"', async () => {
    // Arrange
    await open(tickets);

    // Act
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();

    // Assert
    const asked = await askedToChange('/api/tickets/T-5/state');
    expect(asked.request.body).toEqual({state: 'done'});
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(LIST);
    again.flush({tickets: [van], next: null});
    await drained();
  });

  it('says as a status that the ticket was accepted as done, once the server has taken it', async () => {
    // Arrange
    await open(tickets);
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();
    const asked = await askedToChange('/api/tickets/T-5/state');
    await drawnWhileWaiting();
    const saidMeanwhile = statuses();

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    const again = await askedFor(LIST);
    again.flush({tickets: [van], next: null});
    await drained();
    expect(saidMeanwhile).toEqual([]);
    expect(statuses()).toEqual(['T-5 was accepted as done.']);
    expect(alerts()).toEqual([]);
  });

  it('reads the list again once a ticket is accepted, and lists what the server then says waits', async () => {
    // Arrange
    await open(tickets);
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();
    const asked = await askedToChange('/api/tickets/T-5/state');

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    const again = await askedFor(LIST);
    again.flush({
      tickets: [
        till,
        stock,
        listed('T-5', 'Oil the hinges', 'done', runOf('r_5', 'completed')),
        van,
        sign,
      ],
      next: null,
    });
    await drained();
    expect(waiting()).toEqual(['T-4']);
  });

  it('moves the focus to the page’s heading once a ticket is accepted, the button that held it being gone', async () => {
    // Arrange
    await open(tickets);
    buttonSaying(waitingUnder('T-5'), 'Accept as done').focus();
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();
    const asked = await askedToChange('/api/tickets/T-5/state');

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    const again = await askedFor(LIST);
    again.flush({tickets: [van], next: null});
    await drained();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('says that nothing waits once the last ticket that waited is accepted', async () => {
    // Arrange
    await open({tickets: [hinges], next: null});
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();
    const asked = await askedToChange('/api/tickets/T-5/state');

    // Act
    asked.flush(null, NO_CONTENT);

    // Assert
    const again = await askedFor(LIST);
    again.flush({tickets: [], next: null});
    await drained();
    expect(waiting()).toEqual([]);
    expect(said()).toContain('Nothing waits for you.');
    expect(statuses()).toEqual(['T-5 was accepted as done.']);
  });

  it('says in an alert that a ticket was not accepted and why, in the server’s words, and keeps it listed', async () => {
    // Arrange
    const reason = 'Only a person of the ticket’s project changes it.';
    await open(tickets);

    // Act
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();

    // Assert
    const asked = await askedToChange('/api/tickets/T-5/state');
    asked.flush({reason}, CONFLICT);
    await drained();
    server.expectNone({method: 'GET', url: LIST});
    expect(alerts()).toEqual([`T-5 was not accepted. ${reason}`]);
    expect(statuses()).toEqual([]);
    expect(waiting()).toEqual(['T-5', 'T-4']);
  });

  it('says in an alert that a ticket was not accepted where the server fails', async () => {
    // Arrange
    await open(tickets);

    // Act
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();

    // Assert
    const asked = await askedToChange('/api/tickets/T-5/state');
    asked.flush(null, SERVER_FAILED);
    await drained();
    expect(alerts()).toEqual([`T-5 was not accepted. ${OTHER_PROBLEM}`]);
    expect(waiting()).toEqual(['T-5', 'T-4']);
  });

  it('says no longer that a ticket was not accepted while it is asked for again', async () => {
    // Arrange
    await open(tickets);
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();
    const refused = await askedToChange('/api/tickets/T-5/state');
    refused.flush(null, SERVER_FAILED);
    await drained();
    const saidBefore = alerts();

    // Act
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();

    // Assert
    const asked = await askedToChange('/api/tickets/T-5/state');
    await drawnWhileWaiting();
    const saidMeanwhile = alerts();
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(LIST);
    again.flush({tickets: [van], next: null});
    await drained();
    expect(saidBefore).toEqual([`T-5 was not accepted. ${OTHER_PROBLEM}`]);
    expect(saidMeanwhile).toEqual([]);
    expect(alerts()).toEqual([]);
  });

  it('asks the server to accept one ticket at a time: a second "Accept as done" pressed while the first is on its way sends nothing, and is marked as not available', async () => {
    // Arrange
    const door = listed(
      'T-2',
      'Mend the door',
      'in progress',
      runOf('r_2', 'completed')
    );
    await open({tickets: [hinges, door], next: null});
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();
    await drawnWhileWaiting();
    const markedMeanwhile = buttonSaying(
      waitingUnder('T-2'),
      'Accept as done'
    ).getAttribute('aria-disabled');

    // Act
    buttonSaying(waitingUnder('T-2'), 'Accept as done').click();

    // Assert
    await drawnWhileWaiting();
    const asked = server.match({method: 'POST'});
    expect(asked.map(each => each.request.url)).toEqual([
      '/api/tickets/T-5/state',
    ]);
    expect(markedMeanwhile).toBe('true');
    for (const each of asked) each.flush(null, NO_CONTENT);
    const again = await askedFor(LIST);
    again.flush({tickets: [door], next: null});
    await drained();
    expect(waiting()).toEqual(['T-2']);
  });

  it.each([
    ['no ticket has been made', {tickets: [], next: null}],
    [
      'no ticket’s work waits for a person',
      {tickets: [till, stock, sign], next: null},
    ],
  ])(
    'says that nothing waits, with a link to the Board, where %s',
    async (_kind, list) => {
      // Arrange
      session = ADMINISTRATOR;

      // Act
      await open(list);

      // Assert
      expect(waiting()).toEqual([]);
      expect(said()).toContain(
        'Nothing waits for you. Runs that stop for a person, fail or complete show here; the Board shows all the work.'
      );
      expect(
        [...page().querySelectorAll('p a')].map(link => [
          textOf(link),
          link.getAttribute('href'),
        ])
      ).toEqual([['Board', '/board']]);
    }
  );

  it('does not say that nothing waits where a ticket waits', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list);

    // Assert
    expect(waiting()).toEqual(['T-5', 'T-4']);
    expect(said()).not.toContain('Nothing waits for you.');
  });

  it('asks the server for the tickets of one project alone where the address names a project, and lists those that wait', async () => {
    // Arrange
    const ofShop = {tickets: [hinges], next: null};

    // Act
    await open(ofShop, '/needs-you?project=p_1', '/api/tickets?project=p_1');

    // Assert
    expect(waiting()).toEqual(['T-5']);
  });

  it('reads a list in several pages page after page, each from the place the server gave, and lists what waits in any of them', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you');
    const first = await askedFor(LIST);

    // Act
    first.flush({tickets: [till, hinges], next: 'p2'});
    const second = await askedFor('/api/tickets?after=p2');
    second.flush({tickets: [stock], next: 'p3'});
    const third = await askedFor('/api/tickets?after=p3');
    third.flush({tickets: [van, sign], next: null});

    // Assert
    await drawnWhileWaiting();
    await recordsAnswered();
    expect(waiting()).toEqual(['T-5', 'T-4']);
    expect(said()).not.toContain('Only the newest');
  });

  it('reads five pages at most, and then says how many of the newest tickets it looked at', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you');
    const first = await askedFor(LIST);
    first.flush({tickets: [hinges, till], next: 'p2'});

    // Act
    for (const [key, after, next] of [
      ['T-11', 'p2', 'p3'],
      ['T-10', 'p3', 'p4'],
      ['T-9', 'p4', 'p5'],
      ['T-8', 'p5', 'p6'],
    ]) {
      const asked = await askedFor(`/api/tickets?after=${after}`);
      asked.flush({tickets: [listed(key ?? '', 'Sweep', 'open')], next});
    }

    // Assert
    await drawnWhileWaiting();
    await recordsAnswered();
    await drawnAfter(LONG_ENOUGH_FOR_THE_FOCUS_TO_MOVE);
    server.expectNone({method: 'GET', url: '/api/tickets?after=p6'});
    expect(waiting()).toEqual(['T-5']);
    expect(textsOf(page(), 'p.note')).toContain(
      'Only the newest 6 tickets were looked at.'
    );
  });

  it('says "Loading what waits for you…" as a status until the list has come', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();

    // Act
    await harness.navigateByUrl('/needs-you');

    // Assert
    const list = await askedFor(LIST);
    await drawnWhileWaiting();
    const saidMeanwhile = statuses();
    list.flush({tickets: [stock], next: null});
    await drained();
    expect(saidMeanwhile).toEqual(['Loading what waits for you…']);
    expect(statuses()).toEqual([]);
  });

  it('says why the list of tickets could not be loaded, lists nothing, and offers to try again', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you');
    const list = await askedFor(LIST);

    // Act
    list.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(textsOf(page(), 'h1')).toEqual(['Needs you']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttonSaying(page(), 'Try again').type).toBe('button');
    expect(waiting()).toEqual([]);
    expect(said()).not.toContain('Nothing waits for you.');
  });

  it('says in the server’s words why it refused the list of tickets', async () => {
    // Arrange
    const reason = 'No project is named p_9.';
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you?project=p_9');
    const list = await askedFor('/api/tickets?project=p_9');

    // Act
    list.flush({reason}, {status: 404, statusText: 'Not Found'});

    // Assert
    await drained();
    expect(alerts()).toEqual([reason]);
  });

  it('asks for the list of tickets again on "Try again", and lists what the server then says waits', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you');
    const list = await askedFor(LIST);
    list.flush(null, SERVER_FAILED);
    await drained();

    // Act
    buttonSaying(page(), 'Try again').click();

    // Assert
    const again = await askedFor(LIST);
    again.flush(tickets);
    await drawnWhileWaiting();
    await recordsAnswered();
    expect(alerts()).toEqual([]);
    expect(waiting()).toEqual(['T-5', 'T-4']);
    expect(buttons()).not.toContain('Try again');
  });

  it('moves the focus to the page’s heading once the list has come after "Try again"', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you');
    const list = await askedFor(LIST);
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
    expect(said()).toContain('Nothing waits for you.');
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('says that a ticket was accepted beside why the list could not be read again, where only reading it again failed', async () => {
    // Arrange
    await open(tickets);
    buttonSaying(waitingUnder('T-5'), 'Accept as done').click();
    const asked = await askedToChange('/api/tickets/T-5/state');
    asked.flush(null, NO_CONTENT);
    const again = await askedFor(LIST);

    // Act
    again.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(statuses()).toEqual(['T-5 was accepted as done.']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttonSaying(page(), 'Try again').type).toBe('button');
  });

  it('explains under Help which tickets it lists, and that Clubhouse approves no run', async () => {
    // Arrange
    await open(tickets);

    // Act
    buttonSaying(page(), 'Help').click();
    harness.detectChanges();

    // Assert
    expect(textsOf(page(), 'clubhouse-page-help p')).toEqual([
      'Agents do the work on a ticket, and stop where a person has to decide. This page lists the tickets whose latest run waits for a person, failed, was aborted, could not be verified, or completed and waits to be accepted, with what to do about each.',
      'Accepting a ticket marks it done. Clubhouse approves no run: a run that waits for a person is approved or rejected with lilcaddie, in its checkout.',
    ]);
  });

  it('titles the browser’s tab "Needs you – Clubhouse"', async () => {
    // Arrange
    session = READER;

    // Act
    await open(tickets);

    // Assert
    expect(document.title).toBe('Needs you – Clubhouse');
  });

  it('can be used by keyboard and passes the accessibility check, with tickets that wait and the phases of a run shown', async () => {
    // Arrange
    await TestBed.inject(ClubhouseApi).session();
    await harness.navigateByUrl('/needs-you');
    const list = await askedFor(LIST);
    list.flush(tickets);
    await drawnWhileWaiting();
    await recordsAnswered(
      recordOf([
        {name: 'plan', checks: [{name: 'doc-complete', passed: true}]},
        {name: 'build', checks: []},
      ])
    );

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
    ).toEqual([]);
    expect(controls.filter(control => control.tabIndex < 0)).toEqual([]);
  });
});
