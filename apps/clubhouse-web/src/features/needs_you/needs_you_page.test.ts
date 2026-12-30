import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {done, openPage, type OpenPage} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  textOf,
  textsOf,
} from '../../testing/page_parts.js';
import {
  ADMINISTRATOR,
  alertsIn,
  buttonsIn,
  CONFLICT,
  linksIn,
  LIST,
  listed as listedTicket,
  OTHER_PROBLEM,
  press,
  READER,
  SERVER_FAILED,
  statusesIn,
} from '../../testing/ticket_list_fixtures.js';

const ACCEPT = 'Accept as done';
const ACCEPTING_T5 = {method: 'POST', url: '/api/tickets/T-5/state'};
const NO_CONTENT = {status: 204, statusText: 'No Content'};

/** What the page says to do about a ticket whose run completed. */
const TO_ACCEPT =
  'Read what the run did on its page. If it is what the ticket asked for, accept it; if not, change the ticket and hand it over again.';
/** What the page says to do about a ticket whose run stopped any other way. */
const TO_LOOK =
  'Open the run to see where it stopped. Approving, rejecting and starting again are done with lilcaddie in the run’s checkout.';

const AT = '2026-12-01T10:00:00Z';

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

const listed = (
  key: string,
  title: string,
  state: string,
  latestRun: object | null = null
): object => ({...listedTicket(key, title, state), changedAt: AT, latestRun});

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

const stock = listed('T-7', 'Count the stock', 'open');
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
const sign = listed('T-3', 'Paint the sign', 'done', runOf('r_3', 'completed'));

/** Tickets of every standing, two of which wait for a person, with no further page. */
const tickets = {tickets: [till, stock, hinges, van, sign], next: null};

let session: object;
let page: OpenPage;

beforeEach(() => {
  session = ADMINISTRATOR;
});

afterEach(() => {
  page.server.verify();
});

const main = (): HTMLElement => {
  const found = page.root.querySelector('main');
  if (found === null) throw new Error('No page is shown.');
  return found;
};

const visit = async (path = '/needs-you'): Promise<void> => {
  page = await openPage(path, {session});
};

/** Answers with `record` every request the page has made for the record of a run, and gives the addresses it asked. */
async function recordsAnswered(record = NO_PHASE_YET): Promise<string[]> {
  const asked = page.server
    .requests()
    .map(each => each.replace(/^GET /, ''))
    .filter(url => url.startsWith('/api/checkouts/'));
  for (const url of new Set(asked)) await page.answer(url, record);
  return asked;
}

/** Opens the page at `path`, and answers for the list of tickets at `address` and for the records of the runs. */
async function open(
  list: object,
  path?: string,
  address = LIST
): Promise<void> {
  await visit(path);
  await page.answer(address, list);
  await recordsAnswered();
}

const cards = (): HTMLElement[] => [
  ...main().querySelectorAll<HTMLElement>(
    'ul[aria-label="Tickets that wait for you"] > li'
  ),
];

const keyOf = (card: HTMLElement): string =>
  textOf(card.querySelector('.font-mono') ?? card);

/** The keys of the tickets the page lists as waiting, in order. */
const waiting = (): string[] => cards().map(keyOf);

function waitingUnder(key: string): HTMLElement {
  const found = cards().find(card => keyOf(card) === key);
  if (found === undefined) throw new Error(`${key} is not listed.`);
  return found;
}

const accept = async (key: string): Promise<void> =>
  press(waitingUnder(key), ACCEPT);

describe('the Needs you page', () => {
  it('lists the tickets alone whose work waits for a person, each title linking to the ticket’s page', async () => {
    // Arrange
    const list = tickets;

    // Act
    await open(list);

    // Assert
    expect(textsOf(main(), 'h1')).toEqual(['Needs you']);
    expect(document.title).toBe('Needs you – Clubhouse');
    expect(waiting()).toEqual(['T-5', 'T-4']);
    expect(linksIn(main(), 'li h2 a')).toEqual([
      ['Oil the hinges', '/tickets/T-5'],
      ['Wash the van', '/tickets/T-4'],
    ]);
    expect(textOf(main())).not.toContain('Nothing waits for you');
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
      const says = textsOf(waitingUnder('T-1'), 'p');
      expect(says.slice(1, 3)).toEqual([why, whatToDo]);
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

  it('shows of a ticket its key, its project, its title, how its run stands, and the loop and the repository of the run', async () => {
    // Arrange
    const list = {tickets: [van], next: null};

    // Act
    await open(list);

    // Assert
    const says = textsOf(waitingUnder('T-4'), 'p');
    expect(says[0]).toBe('T-4 · Shop');
    expect(textsOf(waitingUnder('T-4'), 'h2')).toEqual(['Wash the van']);
    expect(says.slice(3)).toEqual([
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
    expect(linksIn(waitingUnder('T-5'))[1]).toEqual([
      'See what the run did for T-5',
      '/checkouts/c_1/runs/r_5',
    ]);
    expect(linksIn(waitingUnder('T-4'))[1]).toEqual([
      'See what the run did for T-4',
      '/checkouts/c_1/runs/r_4',
    ]);
  });

  it('reads the record of the latest run of each ticket it lists, and of no other', async () => {
    // Arrange
    await visit();

    // Act
    await page.answer(LIST, tickets);

    // Assert
    const asked = await recordsAnswered();
    expect(asked.toSorted()).toEqual([
      '/api/checkouts/c_1/runs/r_4',
      '/api/checkouts/c_1/runs/r_5',
    ]);
  });

  it('shows with each ticket the phases its run has entered, and says how the latest stands', async () => {
    // Arrange
    await visit();
    await page.answer(LIST, {tickets: [van], next: null});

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
    expect(textsOf(waitingUnder('T-4'), 'p')).toContain(
      'Phase 2, build: failed.'
    );
  });

  it('lists a ticket without the phases of its run where the run’s record cannot be read', async () => {
    // Arrange
    await visit();
    await page.answer(LIST, {tickets: [van], next: null});

    // Act
    await page.answer('/api/checkouts/c_1/runs/r_4', null, SERVER_FAILED);

    // Assert
    expect(waiting()).toEqual(['T-4']);
    expect(waitingUnder('T-4').querySelectorAll('ol')).toHaveLength(0);
    expect(alertsIn(main())).toEqual([]);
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
    expect(cards().map(buttonsIn)).toEqual([
      ['Accept as done: T-5'],
      [],
      [],
      [],
    ]);
    expect(textsOf(waitingUnder('T-5'), 'button')).toEqual([ACCEPT]);
  });

  it('offers the reader no "Accept as done", and still lists what waits with why and what to do', async () => {
    // Arrange
    session = READER;

    // Act
    await open(tickets);

    // Assert
    expect(waiting()).toEqual(['T-5', 'T-4']);
    expect(buttonsIn(main())).toEqual(['Help']);
    expect(textsOf(waitingUnder('T-5'), 'p')).toContain(TO_ACCEPT);
  });

  it('asks the server to give the ticket the state done on "Accept as done", says so once the server has taken it, and lists what the server then says waits', async () => {
    // Arrange
    await open(tickets);

    // Act
    await accept('T-5');

    // Assert
    const asked = page.server.expectOne(ACCEPTING_T5);
    const saidMeanwhile = statusesIn(main());
    await done(() => {
      asked.flush(null, NO_CONTENT);
    });
    await page.answer(LIST, {
      tickets: [
        till,
        stock,
        listed('T-5', 'Oil the hinges', 'done', runOf('r_5', 'completed')),
        van,
        sign,
      ],
      next: null,
    });
    expect(asked.body).toEqual({state: 'done'});
    expect(saidMeanwhile).toEqual([]);
    expect(statusesIn(main())).toEqual(['T-5 was accepted as done.']);
    expect(alertsIn(main())).toEqual([]);
    expect(waiting()).toEqual(['T-4']);
  });

  it('moves the focus to the page’s heading once a ticket is accepted, the button that held it being gone', async () => {
    // Arrange
    await open(tickets);
    await accept('T-5');

    // Act
    await page.answer(ACCEPTING_T5, null, NO_CONTENT);

    // Assert
    await page.answer(LIST, {tickets: [van], next: null});
    expect(document.activeElement).toBe(main().querySelector('h1'));
  });

  it('says that nothing waits once the last ticket that waited is accepted', async () => {
    // Arrange
    await open({tickets: [hinges], next: null});
    await accept('T-5');

    // Act
    await page.answer(ACCEPTING_T5, null, NO_CONTENT);

    // Assert
    await page.answer(LIST, {tickets: [], next: null});
    expect(waiting()).toEqual([]);
    expect(textsOf(main(), 'p')).toContain('Nothing waits for you');
    expect(statusesIn(main())).toEqual(['T-5 was accepted as done.']);
  });

  it.each([
    [
      'in the server’s words, where it refuses',
      {reason: 'Only a person of the ticket’s project changes it.'},
      CONFLICT,
      'Only a person of the ticket’s project changes it.',
    ],
    ['where the server fails', null, SERVER_FAILED, OTHER_PROBLEM],
  ])(
    'says in an alert that a ticket was not accepted and why, %s, keeps it listed and leaves the focus on its button',
    async (_when, body, status, reason) => {
      // Arrange
      await open(tickets);
      await accept('T-5');

      // Act
      await page.answer(ACCEPTING_T5, body, status);

      // Assert
      page.server.expectNone(LIST);
      expect(alertsIn(main())).toEqual([`T-5 was not accepted. ${reason}`]);
      expect(statusesIn(main())).toEqual([]);
      expect(waiting()).toEqual(['T-5', 'T-4']);
      expect(document.activeElement).toBe(
        buttonSaying(waitingUnder('T-5'), ACCEPT)
      );
    }
  );

  it('says no longer that a ticket was not accepted while it is asked for again', async () => {
    // Arrange
    await open(tickets);
    await accept('T-5');
    await page.answer(ACCEPTING_T5, null, SERVER_FAILED);
    const saidBefore = alertsIn(main());

    // Act
    await accept('T-5');

    // Assert
    const saidMeanwhile = alertsIn(main());
    await page.answer(ACCEPTING_T5, null, NO_CONTENT);
    await page.answer(LIST, {tickets: [van], next: null});
    expect(saidBefore).toEqual([`T-5 was not accepted. ${OTHER_PROBLEM}`]);
    expect(saidMeanwhile).toEqual([]);
    expect(alertsIn(main())).toEqual([]);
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
    await accept('T-5');
    const marked = buttonSaying(waitingUnder('T-2'), ACCEPT).getAttribute(
      'aria-disabled'
    );

    // Act
    await accept('T-2');

    // Assert
    expect(page.server.requests()).toEqual(['POST /api/tickets/T-5/state']);
    expect(marked).toBe('true');
    await page.answer(ACCEPTING_T5, null, NO_CONTENT);
    await page.answer(LIST, {tickets: [door], next: null});
    expect(waiting()).toEqual(['T-2']);
    expect(
      buttonSaying(waitingUnder('T-2'), ACCEPT).getAttribute('aria-disabled')
    ).not.toBe('true');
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
      expect(textsOf(main(), 'p')).toContain('Nothing waits for you');
      expect(textOf(main())).toContain(
        'Runs that stop for a person, fail or complete show here; the Board shows all the work.'
      );
      expect(linksIn(main())).toEqual([['Board', '/board']]);
    }
  );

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
    await visit();

    // Act
    await page.answer(LIST, {tickets: [till, hinges], next: 'p2'});
    await page.answer('/api/tickets?after=p2', {tickets: [stock], next: 'p3'});
    await page.answer('/api/tickets?after=p3', {
      tickets: [van, sign],
      next: null,
    });

    // Assert
    await recordsAnswered();
    expect(waiting()).toEqual(['T-5', 'T-4']);
    expect(textOf(main())).not.toContain('Only the newest');
  });

  it('reads five pages at most, and then says how many of the newest tickets it looked at', async () => {
    // Arrange
    await visit();
    await page.answer(LIST, {tickets: [hinges, till], next: 'p2'});

    // Act
    for (const [key, after, next] of [
      ['T-11', 'p2', 'p3'],
      ['T-10', 'p3', 'p4'],
      ['T-9', 'p4', 'p5'],
      ['T-8', 'p5', 'p6'],
    ] as const) {
      await page.answer(`/api/tickets?after=${after}`, {
        tickets: [listed(key, 'Sweep', 'open')],
        next,
      });
    }

    // Assert
    await recordsAnswered();
    page.server.expectNone('/api/tickets?after=p6');
    expect(waiting()).toEqual(['T-5']);
    expect(textsOf(main(), 'p')).toContain(
      'Only the newest 6 tickets were looked at.'
    );
  });

  it('says "Loading what waits for you…" as a status until the list has come', async () => {
    // Arrange
    const list = {tickets: [stock], next: null};

    // Act
    await visit();

    // Assert
    const saidMeanwhile = statusesIn(main());
    await page.answer(LIST, list);
    expect(saidMeanwhile).toEqual(['Loading what waits for you…']);
    expect(statusesIn(main())).toEqual([]);
  });

  it('says why the list of tickets could not be loaded, lists nothing, and offers to try again', async () => {
    // Arrange
    await visit();

    // Act
    await page.answer(LIST, null, SERVER_FAILED);

    // Assert
    expect(textsOf(main(), 'h1')).toEqual(['Needs you']);
    expect(alertsIn(main())).toEqual([OTHER_PROBLEM]);
    expect(buttonSaying(main(), 'Try again').type).toBe('button');
    expect(waiting()).toEqual([]);
    expect(textOf(main())).not.toContain('Nothing waits for you');
  });

  it('says in the server’s words why it refused the list of tickets', async () => {
    // Arrange
    const reason = 'No project is named p_9.';
    await visit('/needs-you?project=p_9');

    // Act
    await page.answer(
      '/api/tickets?project=p_9',
      {reason},
      {status: 404, statusText: 'Not Found'}
    );

    // Assert
    expect(alertsIn(main())).toEqual([reason]);
  });

  it('asks for the list of tickets again on "Try again", lists what the server then says waits, and moves the focus to the page’s heading', async () => {
    // Arrange
    await visit();
    await page.answer(LIST, null, SERVER_FAILED);

    // Act
    await press(main(), 'Try again');

    // Assert
    await page.answer(LIST, tickets);
    await recordsAnswered();
    expect(alertsIn(main())).toEqual([]);
    expect(waiting()).toEqual(['T-5', 'T-4']);
    expect(buttonsIn(main())).not.toContain('Try again');
    expect(document.activeElement).toBe(main().querySelector('h1'));
  });

  it('says that a ticket was accepted beside why the list could not be read again, where only reading it again failed', async () => {
    // Arrange
    await open(tickets);
    await accept('T-5');
    await page.answer(ACCEPTING_T5, null, NO_CONTENT);

    // Act
    await page.answer(LIST, null, SERVER_FAILED);

    // Assert
    expect(statusesIn(main())).toEqual(['T-5 was accepted as done.']);
    expect(alertsIn(main())).toEqual([OTHER_PROBLEM]);
    expect(buttonSaying(main(), 'Try again').type).toBe('button');
  });

  it('says under its heading that agents stop where a person decides, and explains under Help which tickets it lists, and that Clubhouse approves no run', async () => {
    // Arrange
    await open(tickets);

    // Act
    await press(main(), 'Help');

    // Assert
    const help = buttonSaying(main(), 'Help');
    const explained = document.getElementById(
      help.getAttribute('aria-controls') ?? ''
    );
    expect(textsOf(main(), 'header p')[0]).toBe(
      'Agents do the work, and stop where a person has to decide. These tickets wait for you.'
    );
    expect(explained?.hidden).toBe(false);
    expect(textsOf(explained ?? main(), 'p')).toEqual([
      'This page lists the tickets whose latest run waits for a person, failed, was aborted, could not be verified, or completed and waits to be accepted, with what to do about each.',
      'Accepting a ticket marks it done. Clubhouse approves no run: a run that waits for a person is approved or rejected with lilcaddie, in its checkout.',
    ]);
  });

  it('can be used by keyboard and passes the accessibility check, with tickets that wait and the phases of a run shown', async () => {
    // Arrange
    await visit();
    await page.answer(LIST, tickets);
    await recordsAnswered(
      recordOf([
        {name: 'plan', checks: [{name: 'doc-complete', passed: true}]},
        {name: 'build', checks: []},
      ])
    );

    // Act
    const report = await axe.run(main(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = controlsIn(main());
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(textsOf(main(), 'p')).toContain('Phase 2, build: under way.');
    expect(
      controls.filter(({tagName}) => tagName !== 'A' && tagName !== 'BUTTON')
    ).toEqual([]);
    expect(controls.filter(({tabIndex}) => tabIndex < 0)).toEqual([]);
  });
});
