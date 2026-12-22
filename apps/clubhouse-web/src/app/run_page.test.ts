import {
  HttpResponse,
  provideHttpClient,
  withInterceptors,
  type HttpInterceptorFn,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import axe from 'axe-core';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {routes} from './routes.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';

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
  session = READER;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sayingHowToSignIn])),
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

const said = (): string => page().textContent.replace(/\s+/g, ' ');

async function settled(): Promise<void> {
  await harness.fixture.whenStable();
  harness.detectChanges();
}

/** Opens the page of a run of the checkout c1 and answers the one request it makes. */
async function open(id: string, answer: object): Promise<void> {
  await harness.navigateByUrl(`/checkouts/c1/runs/${id}`);
  const asked = await vi.waitFor(() =>
    server.expectOne(`/api/checkouts/c1/runs/${id}`)
  );
  asked.flush(answer);
  await settled();
}

/** What each heading below the page's own says, in order. */
const sectionHeadings = (): string[] =>
  [...page().querySelectorAll('h2')].map(found => found.textContent.trim());

/** The section of the page headed "Tickets", where it has one. */
const ticketsSection = (): HTMLElement | null =>
  [...page().querySelectorAll('h2')]
    .find(found => found.textContent.trim() === 'Tickets')
    ?.closest('section') ?? null;

/** What each ticket the page lists says, with one space wherever it breaks, in order. */
const ticketsListed = (): string[] =>
  [...(ticketsSection()?.querySelectorAll('li') ?? [])].map(item =>
    item.textContent.replace(/\s+/g, ' ').trim()
  );

/** Each link in the list of tickets: what it says and where it leads, in order. */
const ticketLinks = (): Array<[string, string | null]> =>
  [...(ticketsSection()?.querySelectorAll('a') ?? [])].map(link => [
    link.textContent.trim(),
    link.getAttribute('href'),
  ]);

/** A run of the checkout c1 with one phase, as the server gives a run that is on no ticket. */
const run = {
  id: 'r_1',
  loop: 'ship',
  level: 'results',
  state: 'completed',
  mark: 'verified',
  receivedAt: RECEIVED,
  checkedAt: RECEIVED,
  phases: [{name: 'build', checks: [{name: 'command:test', passed: true}]}],
  tickets: [],
};

/** The two tickets a run is on, lowest key first, as the server gives them. */
const onTwoTickets = [
  {key: 'T-3', title: 'Count the stock'},
  {key: 'T-12', title: 'Fix the till'},
];

describe('the page of one run, its tickets', () => {
  it('shows the tickets the run is on under a heading "Tickets", each by its key and title, the key linking to the ticket’s page', async () => {
    // Arrange
    const answer = {...run, tickets: onTwoTickets};

    // Act
    await open('r_1', answer);

    // Assert
    expect(sectionHeadings()).toEqual(['Tickets', 'build']);
    expect(ticketsListed()).toEqual([
      'T-3 Count the stock',
      'T-12 Fix the till',
    ]);
    expect(ticketLinks()).toEqual([
      ['T-3', '/tickets/T-3'],
      ['T-12', '/tickets/T-12'],
    ]);
  });

  it('lists the tickets the run is on as a list, each key as an identifier', async () => {
    // Arrange
    const answer = {...run, tickets: onTwoTickets};

    // Act
    await open('r_1', answer);

    // Assert
    const list = ticketsSection()?.querySelector('ul');
    expect(list?.getAttribute('role')).toBe('list');
    expect(
      [...(list?.querySelectorAll('.identifier') ?? [])].map(found =>
        found.textContent.trim()
      )
    ).toEqual(['T-3', 'T-12']);
  });

  it('shows a ticket’s title that holds markup as the characters written, making no element of it', async () => {
    // Arrange
    const written = '<img src=x onerror=alert(1)>';

    // Act
    await open('r_1', {...run, tickets: [{key: 'T-3', title: written}]});

    // Assert
    expect(ticketsListed()).toEqual([`T-3 ${written}`]);
    expect(page().querySelectorAll('img, script')).toHaveLength(0);
  });

  it.each([
    ['is on none', {...run, id: 'r_2'}],
    [
      'comes from a server that gives no tickets with a run',
      {
        id: 'r_2',
        loop: 'ship',
        level: 'results',
        state: 'completed',
        mark: 'verified',
        receivedAt: RECEIVED,
        checkedAt: RECEIVED,
        phases: [
          {name: 'build', checks: [{name: 'command:test', passed: true}]},
        ],
      },
    ],
  ])(
    'shows nothing about tickets for a run that %s, opened after a run whose tickets were shown',
    async (_kind, next) => {
      // Arrange
      await open('r_1', {...run, tickets: onTwoTickets});
      const headingsOfTheRunBefore = sectionHeadings();

      // Act
      await open('r_2', next);

      // Assert
      expect(headingsOfTheRunBefore).toEqual(['Tickets', 'build']);
      expect(sectionHeadings()).toEqual(['build']);
      expect(said()).not.toContain('Ticket');
      expect(said()).not.toContain('T-3');
    }
  );

  it('can be used by keyboard, the tickets the run is on listed', async () => {
    // Arrange
    await open('r_1', {...run, tickets: onTwoTickets});

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const links = [...(ticketsSection()?.querySelectorAll('a') ?? [])];
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(links.map(link => link.tabIndex)).toEqual([0, 0]);
  });
});
