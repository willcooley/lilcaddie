import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done, openPage, settled, type OpenPage} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  fieldLabelled,
  textOf,
  textsOf,
} from '../../testing/page_parts.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';
const LATER = '2026-03-02T09:30:00.000Z';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

const ADMINISTRATOR = {
  way: 'keys',
  caller: {role: 'administrator', name: null, account: false},
};
const MEMBER = {
  way: 'company',
  caller: {role: 'member', name: 'Ada Lovelace', account: false},
};
const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};
const NOBODY = {way: 'keys', caller: null};

const WHAT_A_RUN_IS =
  'A run is one piece of work done through lilcaddie. Its mark says how far the record of it can be trusted.';
const WHAT_AN_OUTCOME_IS =
  'Its outcome says where the work stood when its record was sent: still going, waiting for a person, or ended, and how.';

/** The runs of every checkout, newest first, as `GET /api/runs` gives them. */
const everyRun = (next: string | null): object => ({
  role: 'reader',
  runs: [
    {
      id: 'r_2',
      checkout: 'c2',
      repository: 'tools',
      loop: 'fix',
      state: 'escalated',
      mark: 'not verified',
      receivedAt: LATER,
      checkedAt: LATER,
    },
    {
      id: 'r_1',
      checkout: 'c1',
      repository: 'shop',
      loop: 'ship',
      state: 'completed',
      mark: 'verified',
      receivedAt: RECEIVED,
      checkedAt: RECEIVED,
    },
  ],
  next,
});

/** The next page of runs, after the mark `p2`. */
const olderRuns = {
  role: 'reader',
  runs: [
    {
      id: 'r_0',
      checkout: 'c1',
      repository: 'shop',
      loop: 'ship',
      state: 'aborted',
      mark: 'signed',
      receivedAt: '2026-02-28T08:00:00.000Z',
      checkedAt: '2026-02-28T08:00:00.000Z',
    },
  ],
  next: null,
};

const NO_RUNS = {role: 'reader', runs: [], next: null};

let open: OpenPage;

beforeEach(() => {
  // A time reads the same on every machine.
  vi.stubEnv('TZ', 'UTC');
});

afterEach(() => {
  open.server.verify();
  vi.unstubAllEnvs();
});

/** Opens the list of runs, whose own request then waits. */
async function visit(session: object = READER): Promise<void> {
  open = await openPage('/runs', {session});
}

/** Opens the list of runs and answers the one request it makes. */
async function visitGiven(answer: object, session?: object): Promise<void> {
  await visit(session);
  await open.answer('/api/runs', answer);
}

/** The page itself, without the frame around it. */
function page(): HTMLElement {
  const found = open.root.querySelector('main');
  if (found === null) throw new Error('No page is shown.');
  return found;
}

const press = async (label: string): Promise<void> =>
  done(() => {
    buttonSaying(page(), label).click();
  });

const rowLinks = (): Array<string | null> =>
  [...page().querySelectorAll('tbody tr a')].map(link =>
    link.getAttribute('href')
  );

/** What each paragraph shown says, in order; one in a part the page hides is not shown. */
const paragraphs = (): string[] =>
  [...page().querySelectorAll('p')]
    .filter(found => found.closest('[hidden]') === null)
    .map(textOf);

/** What the explanation the Help button shows says, where it is shown. */
function helpSays(): string | null {
  const shows = buttonSaying(page(), 'Help').getAttribute('aria-controls');
  const explanation = document.getElementById(shows ?? '');
  if (explanation === null) throw new Error('Help names nothing it shows.');
  return explanation.hidden ? null : textOf(explanation);
}

describe('the runs page', () => {
  it('lists the runs the server gives, each with its repository, loop, outcome, mark and time received, and each linking to its run page', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await visitGiven(list);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Runs']);
    expect(rowLinks()).toEqual([
      '/checkouts/c2/runs/r_2',
      '/checkouts/c1/runs/r_1',
    ]);
    expect(
      [...page().querySelectorAll('tbody tr')].map(row => textsOf(row, 'td'))
    ).toEqual([
      [
        'r_2',
        'tools',
        'fix',
        'waiting for a person',
        'not verified',
        '2 Mar 2026, 09:30 GMT+0',
      ],
      [
        'r_1',
        'shop',
        'ship',
        'completed',
        'verified',
        '1 Mar 2026, 11:00 GMT+0',
      ],
    ]);
    expect(
      [...page().querySelectorAll('tbody td[data-label="Received"] time')].map(
        time => time.getAttribute('datetime')
      )
    ).toEqual([LATER, RECEIVED]);
  });

  it('says it is loading the list, as a status under its heading, until the list has come', async () => {
    // Arrange
    await visit();
    const headingMeanwhile = textsOf(page(), 'h1');
    const saidMeanwhile = textsOf(page(), '[role=status]');

    // Act
    await open.answer('/api/runs', everyRun(null));

    // Assert
    expect(headingMeanwhile).toEqual(['Runs']);
    expect(saidMeanwhile).toEqual(['Loading the list of runs…']);
    expect(textsOf(page(), '[role=status]')).toEqual([]);
  });

  it('offers Show more where the server gives a mark for the next page, and adds the next page below', async () => {
    // Arrange
    await visitGiven(everyRun('p2'));

    // Act
    await press('Show more runs');

    // Assert
    await open.answer('/api/runs?after=p2', olderRuns);
    expect(rowLinks()).toEqual([
      '/checkouts/c2/runs/r_2',
      '/checkouts/c1/runs/r_1',
      '/checkouts/c1/runs/r_0',
    ]);
    expect(textsOf(page(), 'button')).toEqual(['Help', 'All runs are shown']);
  });

  it('says why no more runs were shown, and still offers them', async () => {
    // Arrange
    await visitGiven(everyRun('p2'));
    await press('Show more runs');

    // Act
    await open.answer('/api/runs?after=p2', null, SERVER_FAILED);

    // Assert
    expect(textsOf(page(), '[role=alert]')).toEqual([OTHER_PROBLEM]);
    expect(rowLinks()).toHaveLength(2);
    expect(textsOf(page(), 'button')).toEqual(['Help', 'Show more runs']);
  });

  it('offers no Show more where the server gives no mark for a next page', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await visitGiven(list);

    // Assert
    expect(rowLinks()).toHaveLength(2);
    expect(textsOf(page(), 'button')).toEqual(['Help']);
  });

  it.each([
    [
      'an administrator',
      ADMINISTRATOR,
      'Link a checkout on the Repositories page; each run done in it is listed here once it ends.',
    ],
    [
      'a member',
      MEMBER,
      'Ask an administrator for a link code to link a checkout; each run done in it is listed here once it ends.',
    ],
    [
      'the reader key',
      READER,
      'Ask whoever holds the administrator’s key for a link code to link a checkout; each run done in it is listed here once it ends.',
    ],
    [
      'somebody the server has not named',
      NOBODY,
      'Ask an administrator for a link code to link a checkout; each run done in it is listed here once it ends.',
    ],
  ])(
    'tells %s where no run was received what belongs there and how they get a checkout linked',
    async (_who, session, text) => {
      // Arrange
      const none = NO_RUNS;

      // Act
      await visitGiven(none, session);

      // Assert
      expect(rowLinks()).toEqual([]);
      expect(paragraphs()).toEqual(['No run has been received yet.', text]);
    }
  );

  it('shows no paragraph defining a run above or within the list of runs that has entries', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await visitGiven(list);

    // Assert
    expect(paragraphs()).toEqual([]);
  });

  it('heads its table Run, Repository, Kind of work, Outcome, Mark and Received', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await visitGiven(list);

    // Assert
    expect(textsOf(page(), 'thead th')).toEqual([
      'Run',
      'Repository',
      'Kind of work',
      'Outcome',
      'Mark',
      'Received',
    ]);
  });

  it('explains no mark in its table', async () => {
    // Arrange
    const list = everyRun(null);

    // Act
    await visitGiven(list);

    // Assert
    expect(textsOf(page(), 'td[data-label="Mark"]')).toEqual([
      'not verified',
      'verified',
    ]);
  });

  it('says why the list did not come, and offers to try again', async () => {
    // Arrange
    await visit();

    // Act
    await open.answer('/api/runs', null, SERVER_FAILED);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Runs']);
    expect(textsOf(page(), '[role=alert]')).toEqual([OTHER_PROBLEM]);
    expect(textsOf(page(), 'button')).toEqual(['Help', 'Try again']);
  });

  it('asks again on "Try again", shows what the server then gives, and moves the focus to the page’s heading', async () => {
    // Arrange
    await visit();
    await open.answer('/api/runs', null, SERVER_FAILED);
    buttonSaying(page(), 'Try again').focus();

    // Act
    await press('Try again');

    // Assert
    await open.answer('/api/runs', everyRun(null));
    expect(textsOf(page(), '[role=alert]')).toEqual([]);
    expect(textsOf(page(), 'button')).toEqual(['Help']);
    expect(rowLinks()).toHaveLength(2);
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });

  it('shows the page’s explanation of a run’s outcome and mark when the help button beside its heading is pressed', async () => {
    // Arrange
    await visitGiven(everyRun(null));
    const before = helpSays();

    // Act
    await press('Help');

    // Assert
    expect(before).toBeNull();
    expect(helpSays()).toContain(WHAT_A_RUN_IS);
    expect(helpSays()).toContain(WHAT_AN_OUTCOME_IS);
  });

  it('shows the sign-in page where the session was lost before the list of runs is asked for', async () => {
    // Arrange
    await visit(NOBODY);

    // Act
    await open.answer('/api/runs', null, {
      status: 401,
      statusText: 'Unauthorized',
    });

    // Assert
    await settled();
    expect(textsOf(page(), 'h1')).toEqual(['Sign in']);
    expect(fieldLabelled(page(), 'Key').type).toBe('password');
  });

  it('can be used by keyboard', async () => {
    // Arrange
    await visitGiven(everyRun('p2'));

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
