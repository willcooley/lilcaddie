import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  controlsIn,
  pressableIn,
  textOf,
  textsOf,
} from '../testing/page_parts.js';
import {
  ADMINISTRATOR,
  alerts,
  button,
  buttons,
  completed,
  dialog,
  dialogs,
  fact,
  failed,
  field,
  give,
  heading,
  isHeadingFocused,
  latestRecordGiven,
  LATER,
  MEMBER,
  MORE,
  nothingWaits,
  open,
  openForm,
  OTHER_PROBLEM,
  outOfReach,
  page,
  paragraphs,
  press,
  project,
  PROJECT,
  READER,
  ready,
  RECEIVED,
  runLinks,
  RUN_R_2,
  runOf,
  section,
  SERVER_FAILED,
  shown,
  STANDS,
  stands,
  statuses,
  ticket,
  TICKET,
  violations,
  visit,
  waiting,
} from '../testing/ticket_fixtures.js';

const former = {
  ...ticket,
  assignee: 'linus@example.com',
  assigneeInProject: false,
};
const MARKUP = '<script>alert(1)</script>\n<img src=x onerror=alert(1)>';

const columnHeaders = (): string[] => textsOf(page(), 'thead th');
const buttonsWhereItStands = (): string[] => buttons(section(STANDS));
const terms = (): string[] => textsOf(page(), 'dt');

beforeEach(() => {
  // A time reads the same on every machine.
  vi.stubEnv('TZ', 'UTC');
});

afterEach(() => {
  nothingWaits();
  vi.unstubAllEnvs();
});

describe('the page of one ticket, as it is read', () => {
  it('shows the reader the ticket’s key, title, state, overseer, project, who made it, when, and when it was last changed', async () => {
    // Act
    await open(ticket, null, READER);

    // Assert
    expect(heading()).toBe('T-12 Fix the till');
    expect(terms().map(name => [name, fact(name)])).toEqual([
      ['State', 'In progress'],
      ['Project', 'Shop'],
      ['Overseen by', 'ada@example.com'],
      ['Made by', 'grace@example.com'],
      ['Made', '1 Mar 2026, 11:00 GMT+0'],
      ['Last changed', '2 Mar 2026, 09:30 GMT+0'],
    ]);
  });

  it('shows the ticket’s key and its overseer as identifiers', async () => {
    // Act
    await open(ticket, null, READER);

    // Assert
    expect(textsOf(page(), 'h1 .font-mono, dl .font-mono')).toEqual([
      'T-12',
      'ada@example.com',
    ]);
  });

  it('gives each time to a machine as the server gave it', async () => {
    // Act
    await open(ticket, null, READER);

    // Assert
    expect(
      [...page().querySelectorAll('dl time')].map(time =>
        time.getAttribute('datetime')
      )
    ).toEqual([RECEIVED, LATER]);
  });

  it.each([
    ['open', 'Open'],
    ['in progress', 'In progress'],
    ['done', 'Done'],
  ])('shows the state "%s" as "%s"', async (state, words) => {
    // Act
    await open({...ticket, state}, null, READER);

    // Assert
    expect(fact('State')).toBe(words);
  });

  it('shows the reader no control that changes the ticket, and asks the server for no project', async () => {
    // Act
    await open(ticket, null, READER);

    // Assert
    expect(
      page().querySelectorAll('form, input, select, textarea')
    ).toHaveLength(0);
    expect(buttons()).toEqual([
      'Show the phases of each run',
      'Show the activity',
    ]);
    expect(waiting()).toEqual([]);
  });

  it.each([
    [
      'an administrator',
      ADMINISTRATOR,
      [
        'Edit',
        MORE,
        'Hand to an agent',
        'Add a run',
        'Remove r_2',
        'Remove r_1',
        'Show the phases of each run',
        'Show the activity',
      ],
    ],
    [
      'a person the ticket’s project names',
      MEMBER,
      [
        'Edit',
        'Hand to an agent',
        'Add a run',
        'Remove r_2',
        'Remove r_1',
        'Show the phases of each run',
        'Show the activity',
      ],
    ],
  ])(
    'offers %s what may be done, each a plain button that sends no form',
    async (_who, session, names) => {
      // Act
      await open(ticket, project, session);

      // Assert
      expect(buttons()).toEqual(names);
      expect(
        pressableIn(page()).filter(each => each.type !== 'button')
      ).toEqual([]);
      expect(terms()).toEqual([
        'State',
        'Project',
        'Made by',
        'Made',
        'Last changed',
      ]);
    }
  );

  it.each([
    [
      'the reader',
      READER,
      null,
      ticket,
      ['Description', 'Runs', 'Activity', 'Details'],
    ],
    [
      'an editor',
      ADMINISTRATOR,
      project,
      {...ticket, runs: []},
      ['Description', 'Runs', 'Activity', 'Details'],
    ],
  ])(
    'heads the parts of the page of %s with what they hold',
    async (_who, session, people, held, parts) => {
      // Act
      await open(held, people, session);

      // Assert
      expect(textsOf(page(), 'h2')).toEqual(parts);
    }
  );

  it('says beside an overseer the project no longer names that they are no longer in it', async () => {
    // Act
    await open(former, null, READER);

    // Assert
    expect(fact('Overseen by')).toBe(
      'linus@example.com (no longer in the project)'
    );
  });

  it('says "Nobody" as the overseer of a ticket given to nobody', async () => {
    // Act
    await open(
      {...ticket, assignee: null, assigneeInProject: false},
      null,
      READER
    );

    // Assert
    expect(fact('Overseen by')).toBe('Nobody');
    expect(textOf(page())).not.toContain('no longer in the project');
  });

  it.each([
    ['the reader', READER, null],
    ['an editor', MEMBER, project],
  ])(
    'shows %s the description with its line breaks, saying that an editor of the ticket wrote it',
    async (_who, session, people) => {
      // Act
      await open(ticket, people, session);

      // Assert
      expect(page().querySelector('blockquote')?.textContent).toBe(
        'It adds wrongly.\nSee the receipt.'
      );
      expect(textsOf(page(), 'figcaption')).toEqual([
        'written by an editor of the ticket',
      ]);
    }
  );

  it('shows markup in a description as the characters written, making no element of it', async () => {
    // Act
    await open({...ticket, description: MARKUP}, null, READER);

    // Assert
    expect(page().querySelector('blockquote')?.textContent).toBe(MARKUP);
    expect(page().querySelectorAll('script, img')).toHaveLength(0);
  });

  it('shows markup in a description as the characters written in its field too', async () => {
    // Act
    await openForm({...ticket, description: MARKUP});

    // Assert
    expect(field('Description').value).toBe(MARKUP);
    expect(page().querySelectorAll('script, img')).toHaveLength(0);
  });

  it('says that a ticket has no description, and shows no text set apart', async () => {
    // Act
    await open({...ticket, description: ''}, null, READER);

    // Assert
    expect(paragraphs()).toContain('This ticket has no description.');
    expect(page().querySelectorAll('blockquote, figure')).toHaveLength(0);
  });

  it('titles the browser’s tab "Ticket T-12 – Clubhouse"', async () => {
    // Act
    await open(ticket, null, READER);

    // Assert
    expect(document.title).toBe('Ticket T-12 – Clubhouse');
  });

  it('leads back to the Tickets page and to the Board', async () => {
    // Act
    await open(ticket, null, READER);

    // Assert
    const ways = [
      ...shown().root.querySelectorAll('ol[aria-label="You are here"] a'),
      ...shown().root.querySelectorAll('aside nav a[href="/board"]'),
    ];
    expect(ways.map(link => [textOf(link), link.getAttribute('href')])).toEqual(
      [
        ['Tickets', '/tickets'],
        ['Board', '/board'],
      ]
    );
  });
});

describe('the page of one ticket, while it is loaded', () => {
  it('says so as a status, with the ticket’s key in the heading, until the ticket has come', async () => {
    // Arrange
    await visit(READER);
    const before = [heading(), statuses()];

    // Act
    await give(TICKET, ticket);
    await latestRecordGiven();

    // Assert
    expect(before).toEqual(['T-12', ['Loading the ticket…']]);
    expect(statuses()).toEqual([]);
  });

  it('says why the ticket could not be loaded, and offers only to try again', async () => {
    // Arrange
    await visit();

    // Act
    await give(TICKET, null, SERVER_FAILED);

    // Assert
    expect(heading()).toBe('T-12');
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttons()).toEqual(['Try again']);
    expect(button('Try again').type).toBe('button');
  });

  it('asks again on "Try again", shows what then comes, and moves the focus to the heading', async () => {
    // Arrange
    await visit();
    await give(TICKET, null, SERVER_FAILED);

    // Act
    await press('Try again');
    await give(TICKET, ticket);
    await latestRecordGiven();
    await give(PROJECT, project);

    // Assert
    expect(alerts()).toEqual([]);
    expect(buttons()).not.toContain('Try again');
    expect(heading()).toBe('T-12 Fix the till');
    expect(isHeadingFocused()).toBe(true);
  });
});

describe('the page of one ticket, the table of its runs', () => {
  it('shows them in the order the server gives them, each linking to its checkout’s run page', async () => {
    // Act
    await open(ticket, null, READER);

    // Assert
    expect(
      [...page().querySelectorAll('tbody tr')].map(row => textsOf(row, 'td'))
    ).toEqual([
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

  it('says that no runs work on the ticket, and shows no table and offers no phases', async () => {
    // Act
    await open({...ticket, runs: []}, null, READER);

    // Assert
    expect(paragraphs()).toContain('No runs work on this ticket yet.');
    expect(page().querySelectorAll('table')).toHaveLength(0);
    expect(buttons()).toEqual(['Show the activity']);
  });

  it('shows the reader no column "Change"', async () => {
    // Act
    await open(ticket, null, READER);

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

  it('gives an editor a column "Change" that says "Remove" beside each run, each cell with its role and its column’s name', async () => {
    // Act
    await open(ticket, project, MEMBER);

    // Assert
    const headers = [...page().querySelectorAll('thead th')];
    const names = columnHeaders();
    const rows = [...page().querySelectorAll('tbody tr')].map(row => [
      ...row.querySelectorAll('td'),
    ]);
    expect(names).toEqual([
      'Run',
      'Repository',
      'Kind of work',
      'Outcome',
      'Mark',
      'Received',
      'Change',
    ]);
    expect(
      headers.map(each => [
        each.getAttribute('role'),
        each.getAttribute('scope'),
      ])
    ).toEqual(names.map(() => ['columnheader', 'col']));
    expect(
      rows.map(cells =>
        cells.map(cell => [
          cell.getAttribute('role'),
          cell.getAttribute('data-label'),
        ])
      )
    ).toEqual([names, names].map(each => each.map(name => ['cell', name])));
    expect(textsOf(page(), 'td[data-label="Change"]')).toEqual([
      'Remove',
      'Remove',
    ]);
    expect(rows.map(cells => cells.map(cell => buttons(cell)).flat())).toEqual([
      ['Remove r_2'],
      ['Remove r_1'],
    ]);
  });
});

describe('the page of one ticket, where it stands', () => {
  it.each([
    [
      'not started',
      'open',
      [],
      'Ready',
      'Written down, and no agent has started on it.',
    ],
    [
      'under way with no run',
      'in progress',
      [],
      'Agent working',
      'It is marked as under way, and no run names it yet.',
    ],
    [
      'under way with a run at work',
      'in progress',
      [runOf('r_3', 'c1', 'active', 'signed', LATER), failed],
      'Agent working',
      'An agent’s run is under way.',
    ],
    [
      'under way with a latest run that failed',
      'in progress',
      [failed, completed],
      'Needs you',
      'Its run failed.',
    ],
    [
      'under way with a latest run that completed',
      'in progress',
      [completed],
      'Needs you',
      'Its run completed. Look at what it did, then accept it as done or send it back.',
    ],
    ['done', 'done', [completed], 'Done', 'A person accepted the work.'],
  ])(
    'says for a ticket %s where it stands on the Board, and why',
    async (_which, state, runs, column, says) => {
      // Act
      await open({...ticket, state, runs});

      // Assert
      expect(stands()).toEqual([column, says]);
    }
  );

  it('shows of the latest run alone, linking to its page, its outcome and the phases it has entered', async () => {
    // Arrange
    await visit(READER);
    await give(TICKET, ticket);

    // Act
    await give(RUN_R_2, {
      ...failed,
      level: 'results',
      phases: [{name: 'spec', checks: [{name: 'criteria', passed: false}]}],
    });

    // Assert
    const here = section(STANDS);
    expect(textsOf(here, 'p')).toContain(
      'Latest run r_2: Failed, marked verified.'
    );
    expect(here.querySelector('a')?.getAttribute('href')).toBe(
      '/checkouts/c1/runs/r_2'
    );
    expect(textsOf(here, 'li')).toEqual(['spec: failed']);
    expect(waiting()).toEqual([]);
  });

  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a person the ticket’s project names', MEMBER],
  ])(
    'offers %s "Hand to an agent" and "Accept as done" where the latest run completed, one of them filled',
    async (_who, session) => {
      // Act
      await open(ready, project, session);

      // Assert
      const accept = button('Accept as done');
      expect(buttonsWhereItStands().toSorted()).toEqual([
        'Accept as done',
        'Hand to an agent',
      ]);
      expect(accept.type).toBe('button');
      expect(accept.querySelectorAll('svg')).toHaveLength(1);
      expect(accept.getAttribute('aria-disabled')).not.toBe('true');
      expect(
        [...page().querySelectorAll('button.bg-primary')].map(textOf)
      ).toEqual(['Accept as done']);
    }
  );

  it('offers the reader neither', async () => {
    // Act
    await open(ready, null, READER);

    // Assert
    expect(stands()[0]).toBe('Needs you');
    expect(buttonsWhereItStands()).toEqual([]);
  });

  it.each([
    ['under way whose latest run failed', {runs: [failed, completed]}],
    [
      'under way whose latest run’s record could not be verified',
      {
        runs: [
          runOf('r_3', 'c1', 'completed', 'not verified', LATER),
          completed,
        ],
      },
    ],
    ['under way that has no run', {runs: []}],
    ['not started', {state: 'open', runs: [completed]}],
    ['done already', {state: 'done', runs: [completed]}],
  ])(
    'offers an editor no "Accept as done" on a ticket %s, and still "Hand to an agent"',
    async (_which, held) => {
      // Act
      await open({...ticket, ...held});

      // Assert
      expect(buttonsWhereItStands()).toEqual(['Hand to an agent']);
    }
  );

  it('opens on "Hand to an agent" a dialog that names the ticket and gives the command that starts a run on it, asking the server for nothing', async () => {
    // Arrange
    await open(ticket, project, MEMBER);
    const before = dialogs();

    // Act
    await press('Hand to an agent');

    // Assert
    expect(before).toEqual([]);
    expect(dialogs()).toHaveLength(1);
    expect(textsOf(dialog(), 'h2')).toEqual(['Hand T-12 to an agent']);
    expect(textsOf(dialog(), 'code')).toEqual([
      'lilcaddie start feature --goal "<what to build>" --ticket T-12',
    ]);
    expect(waiting()).toEqual([]);
  });
});

describe('the page of one ticket, by keyboard and to assistive technology', () => {
  it.each([
    ['the reader', READER, null, ticket],
    [
      'an editor of a ticket that can be accepted',
      ADMINISTRATOR,
      project,
      ready,
    ],
  ])('can be used by %s', async (_who, session, people, held) => {
    // Arrange
    await open(held, people, session);

    // Act
    const broken = await violations(page());

    // Assert
    expect(broken).toEqual([]);
    expect(outOfReach()).toEqual([]);
  });

  it('can be used by an editor with the form open', async () => {
    // Arrange
    await openForm();

    // Act
    const broken = await violations(page());

    // Assert
    expect(broken).toEqual([]);
    expect(outOfReach()).toEqual([]);
    expect(
      controlsIn(page())
        .filter(each => each.matches('input, textarea, [role=combobox]'))
        .map(control => control.tagName)
    ).toEqual(['INPUT', 'TEXTAREA', 'BUTTON', 'BUTTON']);
  });
});
