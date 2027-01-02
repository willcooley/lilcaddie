import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done, openPage, settled, type OpenPage} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  textOf,
  textsOf,
} from '../../testing/page_parts.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';
const CHECKED_LATER = '2026-03-02T09:00:00.000Z';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

const GOAL_NOT_SENT =
  'The goal is not shown, because this record was sent without the text people and agents wrote.';

const R_1 = '/api/checkouts/c1/runs/r_1';
const R_2 = '/api/checkouts/c1/runs/r_2';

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
  tickets: [],
};

/** The two tickets a run is on, lowest key first, as the server gives them. */
const onTwoTickets = [
  {key: 'T-3', title: 'Count the stock'},
  {key: 'T-12', title: 'Fix the till'},
];

let open: OpenPage;

beforeEach(() => {
  // A time reads the same on every machine.
  vi.stubEnv('TZ', 'UTC');
});

afterEach(() => {
  open.server.verify();
  vi.unstubAllEnvs();
});

/** Opens the page of the run r_1 of the checkout c1, whose own request then waits. */
async function visit(): Promise<void> {
  open = await openPage('/checkouts/c1/runs/r_1', {session: READER});
}

/** Opens the page of the run r_1 and answers the one request it makes. */
async function visitGiven(answer: object): Promise<void> {
  await visit();
  await open.answer(R_1, answer);
}

/** Goes on to the page of the run r_2 and answers the one request it makes. */
async function goOnTo(answer: object): Promise<void> {
  await open.go('/checkouts/c1/runs/r_2');
  await open.answer(R_2, {...answer, id: 'r_2'});
}

/** The page itself, without the frame around it. */
function page(): HTMLElement {
  const found = open.root.querySelector('main');
  if (found === null) throw new Error('No page is shown.');
  return found;
}

const said = (): string => textOf(page());
const alerts = (): string[] => textsOf(page(), '[role=alert]');

const press = async (label: string): Promise<void> =>
  done(() => {
    buttonSaying(page(), label).click();
  });

/** The section of the page headed `heading`, where it has one. */
const sectionOf = (heading: string): HTMLElement | null =>
  [...page().querySelectorAll('h2')]
    .find(found => textOf(found) === heading)
    ?.closest('section') ?? null;

/** What each part of the section headed `heading` that `selector` finds says; nothing where there is no such section. */
const inSection = (heading: string, selector: string): string[] => {
  const section = sectionOf(heading);
  return section === null ? [] : textsOf(section, selector);
};

const ticketsSection = (): HTMLElement | null => sectionOf('Tickets');

/** What the part that says how far the record can be trusted says: its mark, and when it was checked. */
const trust = (): object => {
  const status = page().querySelector('[role=status]');
  if (status === null) throw new Error('No mark is shown.');
  return {
    mark: textsOf(status, '[data-slot=badge]'),
    checkedAt: status.querySelector('time')?.getAttribute('datetime'),
    checkedNow: textOf(status).includes('Checked again'),
    lastChecked: textOf(status).includes('Last checked'),
  };
};

const refusesCheckAgain = (): boolean =>
  buttonSaying(page(), 'Check again').getAttribute('aria-disabled') === 'true';

describe('the page of one run, its story', () => {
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
      await visitGiven(answer);

      // Assert
      const next = page().querySelector('h1')?.nextElementSibling;
      expect(next?.tagName).toBe('P');
      expect(next === null || next === undefined ? null : textOf(next)).toBe(
        sentence
      );
    }
  );

  it('states the outcome, then the goal, then what people let through, then the phases, then the details', async () => {
    // Arrange
    const answer = {...run, tickets: onTwoTickets};

    // Act
    await visitGiven(answer);

    // Assert
    expect(textsOf(page(), 'h1, h1 + p, blockquote, h2, h3')).toEqual([
      'Run r_1',
      'Completed, marked verified.',
      '<b>Ship it</b>',
      'Approvals and exceptions',
      'Documents',
      'Phases',
      'build',
      'How far this record can be trusted',
      'Tickets',
      'About this run',
    ]);
  });

  it('leads the way back to the Runs page and to its checkout', async () => {
    // Arrange
    const answer = run;

    // Act
    await visitGiven(answer);

    // Assert
    expect(
      [...page().querySelectorAll('nav[aria-label="Way back"] a')].map(link => [
        textOf(link),
        link.getAttribute('href'),
      ])
    ).toEqual([
      ['Runs', '/runs'],
      ['Checkout c1', '/checkouts/c1'],
    ]);
  });

  it('shows its phases in order, each with how it went and the result of each check', async () => {
    // Arrange
    const plan = {name: 'plan', checks: [{name: 'doc', passed: true}]};

    // Act
    await visitGiven({...run, phases: [plan, ...run.phases]});

    // Assert
    expect(textsOf(page(), 'ol > li h3')).toEqual(['plan', 'build']);
    expect(textsOf(page(), 'ol > li [data-slot=badge]')).toEqual([
      'passed',
      'failed',
    ]);
    expect(said()).toContain('1 of 1 checks passed');
    expect(said()).toContain('1 of 2 checks passed');
    expect(textsOf(page(), 'ol ul > li')).toEqual([
      'doc passed',
      'command:test passed',
      'evidence:built failed',
    ]);
    expect(said()).toContain(
      'The work went through these phases, each with its checks:'
    );
  });

  it('says of an advisory check that it only advises, passed or not', async () => {
    // Arrange
    const checks = [
      {name: 'slop', passed: false, required: false},
      {name: 'size', passed: true, required: false},
      {name: 'tests', passed: true, required: true},
    ];

    // Act
    await visitGiven({...run, phases: [{name: 'build', checks}]});

    // Assert
    expect(textsOf(page(), 'ol ul > li')).toEqual([
      'slop advice not met',
      'size passed, advisory only',
      'tests passed',
    ]);
  });

  it('says of a required check that could not be judged that it could not be', async () => {
    // Arrange
    const checks = [
      {name: 'standards', passed: false, required: true, evaluated: false},
      {name: 'slop', passed: false, required: false, evaluated: false},
    ];

    // Act
    await visitGiven({...run, phases: [{name: 'build', checks}]});

    // Assert
    expect(textsOf(page(), 'ol ul > li')).toEqual([
      'standards could not be judged',
      'slop advice not met',
    ]);
  });

  it.each([
    [
      'passed where only advice was not met',
      [
        {name: 'slop', passed: false, required: false},
        {name: 'tests', passed: true, required: true},
      ],
      'passed',
      '1 of 1 required checks passed, 0 of 1 advisory',
    ],
    [
      'failed where a required check failed',
      [
        {name: 'slop', passed: true, required: false},
        {name: 'tests', passed: false, required: true},
      ],
      'failed',
      '0 of 1 required checks passed, 1 of 1 advisory',
    ],
    [
      'passed where it has nothing but advice',
      [{name: 'slop', passed: false, required: false}],
      'passed',
      '0 of 1 advisory checks passed',
    ],
    [
      'failed where a server does not say whether the failed check is required',
      [{name: 'tests', passed: false}],
      'failed',
      '0 of 1 checks passed',
    ],
  ])(
    'shows a phase as %s, and counts its checks',
    async (_kind, checks, standing, counted) => {
      // Arrange
      const phases = [{name: 'build', checks}];

      // Act
      await visitGiven({...run, phases});

      // Assert
      expect(textsOf(page(), 'ol > li [data-slot=badge]')).toEqual([standing]);
      expect(textsOf(page(), 'ol > li h3 ~ span:last-child')).toEqual([
        counted,
      ]);
    }
  );

  it('shows each visit to a phase the run entered twice', async () => {
    // Arrange
    const [build] = run.phases;

    // Act
    await visitGiven({...run, phases: [build, build]});

    // Assert
    expect(textsOf(page(), 'ol > li h3')).toEqual(['build', 'build']);
  });

  it('says where the record holds no check of a phase, and gives no word for how it went', async () => {
    // Arrange
    const phases = [{name: 'plan', checks: []}];

    // Act
    await visitGiven({...run, phases});

    // Assert
    expect(textsOf(page(), 'ol > li p')).toEqual([
      'The record holds no check of this phase.',
    ]);
    expect(textsOf(page(), 'ol > li [data-slot=badge]')).toEqual([]);
  });

  it('says where the record holds no phase', async () => {
    // Arrange
    const phases: object[] = [];

    // Act
    await visitGiven({...run, phases});

    // Assert
    expect(inSection('Phases', 'p')).toEqual(['This record holds no phase.']);
    expect(said()).not.toContain('The work went through these phases');
  });

  it('gives its kind of work and when it was received as facts', async () => {
    // Arrange
    const answer = run;

    // Act
    await visitGiven(answer);

    // Assert
    expect(
      [...page().querySelectorAll('dl dt')].map(term => [
        textOf(term),
        term.nextElementSibling === null
          ? null
          : textOf(term.nextElementSibling),
      ])
    ).toEqual([
      ['Kind of work', 'ship'],
      ['Received', '1 Mar 2026, 11:00 GMT+0'],
    ]);
    expect(page().querySelector('dl time')?.getAttribute('datetime')).toBe(
      RECEIVED
    );
  });

  it('shows the goal as text somebody wrote', async () => {
    // Arrange
    const answer = run;

    // Act
    await visitGiven(answer);

    // Assert
    expect(page().querySelector('blockquote')?.textContent).toBe(
      '<b>Ship it</b>'
    );
    expect(said()).toContain('What this run set out to do:');
    expect(said()).toContain('written by the agent or developer');
  });

  it('says the goal is not shown for a record sent at results', async () => {
    // Arrange
    const answer = {...run, level: 'results', goal: null};

    // Act
    await visitGiven(answer);

    // Assert
    expect(page().querySelector('blockquote')).toBeNull();
    expect(said()).toContain(GOAL_NOT_SENT);
  });

  it('shows no goal and says nothing of one for a record sent at full without one', async () => {
    // Arrange
    const answer = {...run, level: 'full', goal: null};

    // Act
    await visitGiven(answer);

    // Assert
    expect(page().querySelector('blockquote')).toBeNull();
    expect(said()).not.toContain('The goal is not shown');
    expect(said()).not.toContain('What this run set out to do:');
    expect(said()).toContain(
      'The work went through these phases, each with its checks:'
    );
  });

  it('can be used by keyboard', async () => {
    // Arrange
    await visitGiven({...run, tickets: onTwoTickets});

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    const controls = controlsIn(page());
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.filter(control => control.tabIndex !== 0)).toEqual([]);
  });
});

describe('the page of one run the server has not given', () => {
  it('says it is loading the run, as a status under its heading, until the run has come', async () => {
    // Arrange
    await visit();
    const headingMeanwhile = textsOf(page(), 'h1');
    const saidMeanwhile = textsOf(page(), '[role=status]');

    // Act
    await open.answer(R_1, run);

    // Assert
    expect(headingMeanwhile).toEqual(['Run r_1']);
    expect(saidMeanwhile).toEqual(['Loading the run…']);
    expect(said()).not.toContain('Loading the run…');
  });

  it('says why, and offers to try again', async () => {
    // Arrange
    await visit();

    // Act
    await open.answer(R_1, null, SERVER_FAILED);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Run r_1']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(textsOf(page(), 'button')).toEqual(['Try again']);
  });

  it('asks again on "Try again", shows what the server then gives, and moves the focus to the page’s heading', async () => {
    // Arrange
    await visit();
    await open.answer(R_1, null, SERVER_FAILED);
    buttonSaying(page(), 'Try again').focus();

    // Act
    await press('Try again');

    // Assert
    await open.answer(R_1, run);
    expect(alerts()).toEqual([]);
    expect(textsOf(page(), 'button')).toEqual(['Check again']);
    expect(said()).toContain('command:test passed');
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });
});

describe('the page of one run, its tickets', () => {
  it('shows the tickets the run is on under a heading "Tickets", each by its key and title, the key linking to the ticket’s page', async () => {
    // Arrange
    const answer = {...run, tickets: onTwoTickets};

    // Act
    await visitGiven(answer);

    // Assert
    expect(inSection('Tickets', 'li')).toEqual([
      'T-3 Count the stock',
      'T-12 Fix the till',
    ]);
    expect(
      [...(ticketsSection()?.querySelectorAll('a') ?? [])].map(link => [
        textOf(link),
        link.getAttribute('href'),
      ])
    ).toEqual([
      ['T-3', '/tickets/T-3'],
      ['T-12', '/tickets/T-12'],
    ]);
  });

  it('lists the tickets the run is on as a list, each key as an identifier', async () => {
    // Arrange
    const answer = {...run, tickets: onTwoTickets};

    // Act
    await visitGiven(answer);

    // Assert
    expect(ticketsSection()?.querySelector('ul')?.getAttribute('role')).toBe(
      'list'
    );
    expect(inSection('Tickets', '.font-mono')).toEqual(['T-3', 'T-12']);
  });

  it('shows a ticket’s title that holds markup as the characters written, making no element of it', async () => {
    // Arrange
    const written = '<img src=x onerror=alert(1)>';

    // Act
    await visitGiven({...run, tickets: [{key: 'T-3', title: written}]});

    // Assert
    expect(inSection('Tickets', 'li')).toEqual([`T-3 ${written}`]);
    expect(page().querySelectorAll('img, script')).toHaveLength(0);
  });

  it.each([
    ['is on none', run],
    [
      'comes from a server that gives no tickets with a run',
      {...run, tickets: undefined},
    ],
  ])(
    'shows nothing about tickets for a run that %s, opened after a run whose tickets were shown',
    async (_kind, next) => {
      // Arrange
      await visitGiven({...run, tickets: onTwoTickets});
      const headingsOfTheRunBefore = textsOf(page(), 'h2');

      // Act
      await goOnTo(next);

      // Assert
      expect(headingsOfTheRunBefore).toContain('Tickets');
      expect(textsOf(page(), 'h1')).toEqual(['Run r_2']);
      expect(said()).not.toContain('Ticket');
      expect(said()).not.toContain('T-3');
    }
  );
});

describe('checking a run again', () => {
  it('shows the new answer in place of the mark', async () => {
    // Arrange
    await visitGiven(run);
    const before = trust();

    // Act
    await press('Check again');

    // Assert
    await open.answer(
      {method: 'POST', url: `${R_1}/check`},
      {mark: 'not verified', checkedAt: CHECKED_LATER}
    );
    expect(before).toEqual({
      mark: ['verified'],
      checkedAt: RECEIVED,
      checkedNow: false,
      lastChecked: true,
    });
    expect(trust()).toEqual({
      mark: ['not verified'],
      checkedAt: CHECKED_LATER,
      checkedNow: true,
      lastChecked: false,
    });
    expect(said()).toContain('Completed, marked not verified.');
  });

  it('sends one request where Check again is clicked twice, and keeps the button in the tab order meanwhile', async () => {
    // Arrange
    await visitGiven(run);
    await press('Check again');

    // Act
    await press('Check again');

    // Assert
    const button = buttonSaying(page(), 'Check again');
    expect(refusesCheckAgain()).toBe(true);
    expect(button.disabled).toBe(false);
    await open.answer(`${R_1}/check`, {mark: 'verified', checkedAt: RECEIVED});
    expect(refusesCheckAgain()).toBe(false);
  });

  it('says why it failed, keeps the mark, and drops the failure once it is checked again', async () => {
    // Arrange
    await visitGiven(run);
    await press('Check again');
    await open.answer(`${R_1}/check`, null, SERVER_FAILED);
    const failed = {alerts: alerts(), trust: trust()};

    // Act
    await press('Check again');

    // Assert
    expect(failed).toMatchObject({
      alerts: [OTHER_PROBLEM],
      trust: {mark: ['verified'], checkedNow: false},
    });
    expect(alerts()).toEqual([]);
    await open.answer(`${R_1}/check`, {mark: 'verified', checkedAt: RECEIVED});
  });

  it('keeps the mark of the run now shown where checking the one before answers late', async () => {
    // Arrange
    await visitGiven(run);
    await press('Check again');
    const check = open.server.expectOne(`${R_1}/check`);
    await goOnTo({...run, mark: 'signed'});

    // Act
    check.flush({mark: 'not verified', checkedAt: CHECKED_LATER});

    // Assert
    await settled();
    expect(textsOf(page(), 'h1')).toEqual(['Run r_2']);
    expect(trust()).toEqual({
      mark: ['signed'],
      checkedAt: RECEIVED,
      checkedNow: false,
      lastChecked: true,
    });
  });

  it('shows no failure to check the run before on the run now shown', async () => {
    // Arrange
    await visitGiven(run);
    await press('Check again');
    await open.answer(`${R_1}/check`, null, SERVER_FAILED);
    const alertsBefore = alerts();

    // Act
    await goOnTo(run);

    // Assert
    expect(alertsBefore).toEqual([OTHER_PROBLEM]);
    expect(textsOf(page(), 'h1')).toEqual(['Run r_2']);
    expect(alerts()).toEqual([]);
  });

  it('offers to check the run now shown while checking the one before is still waiting', async () => {
    // Arrange
    await visitGiven(run);
    await press('Check again');
    const pending = open.server.expectOne(`${R_1}/check`);

    // Act
    await goOnTo(run);

    // Assert
    expect(pending.over).toBe(false);
    expect(textsOf(page(), 'h1')).toEqual(['Run r_2']);
    expect(refusesCheckAgain()).toBe(false);
  });

  it('shows no failure to check the run before where it arrives after the page moved on', async () => {
    // Arrange
    await visitGiven(run);
    await press('Check again');
    const check = open.server.expectOne(`${R_1}/check`);
    await goOnTo(run);

    // Act
    check.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(textsOf(page(), 'h1')).toEqual(['Run r_2']);
    expect(alerts()).toEqual([]);
    expect(refusesCheckAgain()).toBe(false);
  });

  it('keeps the run now shown being checked where checking the one before ends late', async () => {
    // Arrange
    await visitGiven(run);
    await press('Check again');
    const before = open.server.expectOne(`${R_1}/check`);
    await goOnTo(run);
    await press('Check again');

    // Act
    before.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(textsOf(page(), 'h1')).toEqual(['Run r_2']);
    expect(refusesCheckAgain()).toBe(true);
    await open.answer(`${R_2}/check`, {
      mark: 'signed',
      checkedAt: CHECKED_LATER,
    });
    expect(trust()).toMatchObject({mark: ['signed'], checkedNow: true});
    expect(refusesCheckAgain()).toBe(false);
  });

  it('says when the run now shown was last checked, though the one before was just checked again', async () => {
    // Arrange
    await visitGiven(run);
    await press('Check again');
    await open.answer(`${R_1}/check`, {mark: 'verified', checkedAt: RECEIVED});
    const before = trust();

    // Act
    await goOnTo(run);

    // Assert
    expect(before).toMatchObject({checkedNow: true});
    expect(textsOf(page(), 'h1')).toEqual(['Run r_2']);
    expect(trust()).toMatchObject({checkedNow: false, lastChecked: true});
  });
});

describe('the page of a run that is not heard from', () => {
  it('says since when, with the sentence that states its outcome', async () => {
    // Arrange
    const answer = {
      ...run,
      state: 'active',
      receivedAt: '2026-03-01T07:59:59.000Z',
    };

    // Act
    await visitGiven(answer);

    // Assert
    const lead = page().querySelector('h1')?.nextElementSibling;
    expect(lead === null || lead === undefined ? '' : textOf(lead)).toMatch(
      /^Active, marked verified\. Not heard from since 1 Mar 2026, 07:59/
    );
  });
});
