import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done} from '../../testing/page.js';
import {textOf, textsOf} from '../../testing/page_parts.js';
import {
  ACTIVITY,
  ADDABLE,
  addable,
  addableShown,
  added,
  ADMINISTRATOR,
  alerts,
  anotherOpened,
  button,
  buttons,
  chooser,
  completed,
  controlledBy,
  dialog,
  dialogGone,
  dialogs,
  failed,
  give,
  giveTicket,
  heading,
  isHeadingFocused,
  latestRecordGiven,
  LATER,
  makeAt,
  MEMBER,
  nothingWaits,
  open,
  OTHER_PROBLEM,
  outOfReach,
  page,
  paragraphs,
  press,
  project,
  READER,
  RECEIVED,
  recordOf,
  refuseAt,
  REMOVAL,
  RUN_R_1,
  RUN_R_2,
  runLinks,
  runOf,
  RUNS,
  section,
  SERVER_FAILED,
  shown,
  statuses,
  ticket,
  TICKET,
  violations,
  waiting,
} from '../../testing/ticket_fixtures.js';

const PHASES = 'Show the phases of each run';
const SHOW_ACTIVITY = 'Show the activity';
const ADD = 'Add a run';
const ON_THE_TICKET = ['/checkouts/c1/runs/r_2', '/checkouts/c2/runs/r_1'];

const offered = (): string[] =>
  buttons(dialog()).filter(name => name.startsWith('Add '));
const isExpanded = (name: string): string | null =>
  button(name).getAttribute('aria-expanded');

beforeEach(() => {
  // A time reads the same on every machine.
  vi.stubEnv('TZ', 'UTC');
});

afterEach(() => {
  nothingWaits();
  vi.unstubAllEnvs();
});

describe('adding a run to a ticket', () => {
  it('asks for the runs that can be added once "Add a run" is pressed, saying meanwhile that they are loading', async () => {
    // Arrange
    await open(ticket);
    const before = [dialogs(), waiting()];

    // Act
    await press(ADD);

    // Assert
    expect(before).toEqual([[], []]);
    expect(button(ADD).querySelectorAll('svg')).toHaveLength(1);
    expect(textsOf(dialog(), 'h2')).toEqual([ADD]);
    expect(statuses()).toEqual(['Loading the runs that can be added…']);
    await give(ADDABLE, addable);
    expect(statuses()).toEqual([]);
  });

  it('lists each run by its id, linking to its page, its repository and its outcome with its mark, with a button named for it', async () => {
    // Arrange
    await open(ticket, project, MEMBER);

    // Act
    await addableShown();

    // Assert
    const items = [...dialog().querySelectorAll('li')];
    expect(items.map(item => textsOf(item, 'span')[0])).toEqual([
      'r_9 acme/shop: Completed, marked verified.',
      'r_8 acme/shop: Active, marked signed.',
    ]);
    expect(items[0]?.parentElement?.getAttribute('role')).toBe('list');
    expect(
      items.map(item => item.querySelector('a')?.getAttribute('href'))
    ).toEqual(['/checkouts/c3/runs/r_9', '/checkouts/c1/runs/r_8']);
    expect(items.map(item => textsOf(item, '.font-mono'))).toEqual([
      ['r_9', 'acme/shop'],
      ['r_8', 'acme/shop'],
    ]);
    expect(items.map(item => textsOf(item, 'button'))).toEqual([
      ['Add'],
      ['Add'],
    ]);
    expect(offered()).toEqual(['Add r_9', 'Add r_8']);
    expect(
      [...dialog().querySelectorAll('button')].map(each => each.type)
    ).toEqual(['button', 'button', 'button', 'button']);
  });

  it('can be used by keyboard', async () => {
    // Arrange
    await open(ticket);
    await addableShown();

    // Act
    const broken = await violations(dialog());

    // Assert
    expect(broken).toEqual([]);
    expect(outOfReach(dialog())).toEqual([]);
  });

  it('sends the run by its checkout and its id, closes the list, shows the ticket as it now is, and gives the focus back to "Add a run"', async () => {
    // Arrange
    await open(ticket);
    await addableShown();

    // Act
    await press('Add r_9', dialog());
    const sent = await makeAt(RUNS);
    await giveTicket({...ticket, runs: [added, failed, completed]});
    await dialogGone();

    // Assert
    expect(sent).toEqual({checkout: 'c3', run: 'r_9'});
    expect(runLinks()).toEqual(['/checkouts/c3/runs/r_9', ...ON_THE_TICKET]);
    expect(alerts()).toEqual([]);
    expect(textsOf(section('Runs'), '[role=status]')).toEqual([
      'The run r_9 was added.',
    ]);
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(button(ADD));
    });
  });

  it('sends one run, however many are pressed while it is on its way', async () => {
    // Arrange
    await open(ticket);
    await addableShown();
    await press('Add r_9', dialog());

    // Act
    await press('Add r_8', dialog());

    // Assert
    expect(waiting()).toEqual([`POST ${RUNS}`]);
    expect(
      ['Add r_9', 'Add r_8'].map(name =>
        button(name, dialog()).getAttribute('aria-disabled')
      )
    ).toEqual(['true', 'true']);
    await makeAt(RUNS);
    await giveTicket(ticket);
  });

  it.each([
    ['a run that is on the ticket already', 'This run is on the ticket.'],
    [
      'another run on a ticket that has 200',
      'This ticket already has 200 runs, the most it keeps.',
    ],
  ])(
    'says in the dialog, in the server’s words, why it refused %s, still listing the runs, and says it no longer once closed',
    async (_kind, reason) => {
      // Arrange
      await open(ticket);
      await addableShown();
      await press('Add r_9', dialog());

      // Act
      await refuseAt(RUNS, reason);

      // Assert
      expect(alerts()).toEqual([reason]);
      expect(textsOf(dialog(), '[role=alert]')).toEqual([reason]);
      expect(offered()).toEqual(['Add r_9', 'Add r_8']);
      expect(runLinks()).toEqual(ON_THE_TICKET);
      await press('Close', dialog());
      await dialogGone();
      expect(alerts()).toEqual([]);
    }
  );

  it.each([
    ['has runs', ticket],
    ['has none', {...ticket, runs: []}],
  ])(
    'says among the runs why the server refused one after the dialog was closed, on a ticket that %s',
    async (_kind, held) => {
      // Arrange
      await open(held);
      await addableShown();
      await press('Add r_9', dialog());
      await press('Close', dialog());
      await dialogGone();

      // Act
      await refuseAt(RUNS, 'This run is on the ticket.');

      // Assert
      expect(alerts()).toEqual(['This run is on the ticket.']);
      expect(textsOf(section('Runs'), '[role=alert]')).toEqual([
        'This run is on the ticket.',
      ]);
    }
  );

  it('says that no run is left to add where the server gives none', async () => {
    // Arrange
    await open(ticket);

    // Act
    await addableShown({runs: []});

    // Assert
    expect(textsOf(dialog(), 'p')).toContain(
      'No run of this project’s repositories is left to add. A run is listed here once its record is received.'
    );
    expect(offered()).toEqual([]);
  });

  it('says that it is the runs that can be added that could not be loaded, and asks anew once opened again', async () => {
    // Arrange
    await open(ticket);
    await press(ADD);

    // Act
    await give(ADDABLE, null, SERVER_FAILED);

    // Assert
    expect(alerts()).toEqual([
      `The runs that can be added could not be loaded. ${OTHER_PROBLEM}`,
    ]);
    expect(runLinks()).toEqual(ON_THE_TICKET);
    await press('Close', dialog());
    await dialogGone();
    await addableShown();
    expect(offered()).toEqual(['Add r_9', 'Add r_8']);
  });

  it('closes with nothing sent, and is closed on another ticket opened since', async () => {
    // Arrange
    await open(ticket);
    await addableShown();
    await press('Close', dialog());
    await dialogGone();
    await addableShown();

    // Act
    await anotherOpened();

    // Assert
    expect(dialogs()).toEqual([]);
    expect(waiting()).toEqual([]);
    expect(heading()).toBe('T-13 Count the stock');
  });
});

describe('removing a run from a ticket', () => {
  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a person the ticket’s project names', MEMBER],
  ])(
    'sends for %s the run by its checkout and its id, shows the ticket as it now is, says so, and moves the focus to the Remove of the row there now',
    async (_who, session) => {
      // Arrange
      await open(ticket, project, session);

      // Act
      await press('Remove r_2');
      const sent = await makeAt(REMOVAL);
      await giveTicket({...ticket, runs: [completed]});

      // Assert
      expect(sent).toEqual({checkout: 'c1', run: 'r_2'});
      expect(runLinks()).toEqual(['/checkouts/c2/runs/r_1']);
      expect(alerts()).toEqual([]);
      expect(statuses()).toEqual(['The run r_2 was removed.']);
      expect(document.activeElement).toBe(button('Remove r_1'));
      // Nothing asks for the runs that can be added until they are to be shown, and then the run is among them.
      expect(waiting()).toEqual([]);
      await addableShown({runs: [failed, ...addable.runs]});
      expect(offered()).toEqual(['Add r_2', 'Add r_9', 'Add r_8']);
    }
  );

  it('removes the last one once the ticket read after the one before has come', async () => {
    // Arrange
    await open(ticket);
    await press('Remove r_2');
    await makeAt(REMOVAL);
    await press('Remove r_1');
    const meanwhile = waiting();
    await giveTicket({...ticket, runs: [completed]});

    // Act
    await press('Remove r_1');
    const sent = await makeAt(REMOVAL);
    await giveTicket({...ticket, runs: []});

    // Assert
    expect(meanwhile).toEqual([`GET ${TICKET}`]);
    expect(sent).toEqual({checkout: 'c2', run: 'r_1'});
    expect(paragraphs()).toContain('No runs work on this ticket yet.');
    expect(document.activeElement).toBe(button(ADD));
  });

  it('moves the focus to the last row where the last one was removed, once the ticket has been read again and not before', async () => {
    // Arrange
    await open(ticket);
    button('Remove r_1').focus();
    await press('Remove r_1');
    await makeAt(REMOVAL);
    const meanwhile = document.activeElement;
    const before = button('Remove r_1');

    // Act
    await giveTicket({...ticket, runs: [failed]});

    // Assert
    expect(meanwhile).toBe(before);
    expect(document.activeElement).toBe(button('Remove r_2'));
  });

  it('leaves somebody on the control they went to while the ticket was read again', async () => {
    // Arrange
    await open(ticket);
    await press('Remove r_2');
    await makeAt(REMOVAL);
    chooser('Overseen by').focus();

    // Act
    await giveTicket({...ticket, runs: [completed]});

    // Assert
    expect(document.activeElement).toBe(chooser('Overseen by'));
  });

  it('moves the focus to the heading where the ticket could not be read again, and to no row of it later', async () => {
    // Arrange
    await open(ticket);
    button('Remove r_2').focus();
    await press('Remove r_2');
    await makeAt(REMOVAL);

    // Act
    await give(TICKET, null, SERVER_FAILED);
    const failedAt = isHeadingFocused();
    await press('Try again');
    await giveTicket({...ticket, runs: [completed]});
    await give('/api/projects/p_1', project);

    // Assert
    expect(failedAt).toBe(true);
    expect(isHeadingFocused()).toBe(true);
  });

  it('says so no longer once the next change is asked for, nor on another ticket', async () => {
    // Arrange
    await open(ticket);
    await press('Remove r_2');
    await makeAt(REMOVAL);
    await giveTicket({...ticket, runs: [completed]});
    const said = statuses();

    // Act
    await press('Remove r_1');
    const next = statuses();
    await makeAt(REMOVAL);
    await giveTicket({...ticket, runs: []});
    await anotherOpened();

    // Assert
    expect(said).toEqual(['The run r_2 was removed.']);
    expect(next).toEqual([]);
    expect(statuses()).toEqual([]);
  });

  it('says among the runs, in the server’s words, why it refused, still showing the run', async () => {
    // Arrange
    const reason = 'No ticket has the key T-12.';
    await open(ticket);
    await press('Remove r_2');

    // Act
    await refuseAt(REMOVAL, reason, {status: 404, statusText: 'Not Found'});

    // Assert
    expect(alerts()).toEqual([reason]);
    expect(textsOf(section('Runs'), '[role=alert]')).toEqual([reason]);
    expect(runLinks()).toEqual(ON_THE_TICKET);
    expect(buttons()).toContain('Remove r_2');
  });
});

describe('the phases of a ticket’s runs', () => {
  const items = (): Element[] => [
    ...controlledBy(PHASES).querySelectorAll(':scope > ul > li'),
  ];
  const phases = (): string[][] =>
    items().map(item => textsOf(item, 'ol > li'));

  /** Opens the phases of a ticket that has the run r_2 alone, and answers with the phases it has entered. */
  async function phasesOfOne(entered: readonly object[]): Promise<void> {
    await press(PHASES);
    await give(RUN_R_2, recordOf(failed, entered));
  }

  it('are asked for only once they are to be shown', async () => {
    // Act
    await open(ticket);

    // Assert
    expect(waiting()).toEqual([]);
    expect(button(PHASES).type).toBe('button');
    expect(isExpanded(PHASES)).toBe('false');
    expect(controlledBy(PHASES).childElementCount).toBe(0);
  });

  it.each([
    ['the reader', READER, null],
    ['an editor', ADMINISTRATOR, project],
  ])(
    'are shown to %s under each run’s id, linking to its page, with its outcome',
    async (_who, session, people) => {
      // Arrange
      await open(ticket, people, session);

      // Act
      await press(PHASES);
      await give(
        RUN_R_2,
        recordOf(failed, [
          {name: 'spec', checks: [{name: 'criteria', passed: true}]},
          {
            name: 'build',
            checks: [
              {name: 'tests', passed: true},
              {name: 'lint', passed: false},
            ],
          },
        ])
      );
      await give(
        RUN_R_1,
        recordOf(completed, [
          {name: 'plan', checks: [{name: 'page', passed: true}]},
          {name: 'ship', checks: []},
        ])
      );

      // Assert
      expect(isExpanded(PHASES)).toBe('true');
      expect(items()[0]?.parentElement?.getAttribute('role')).toBe('list');
      expect(items().map(item => textsOf(item, ':scope > span')[0])).toEqual([
        'r_2 acme/shop: Failed, marked verified.',
        'r_1 acme/shop: Completed, marked signed.',
      ]);
      expect(
        items().map(item => item.querySelector('a')?.getAttribute('href'))
      ).toEqual(ON_THE_TICKET);
      expect(phases()).toEqual([
        ['spec: passed', 'build: failed'],
        ['plan: passed', 'ship: under way'],
      ]);
      expect(items().map(item => textsOf(item, 'p')[0])).toEqual([
        'Phase 2, build: failed.',
        'Phase 2, ship: under way.',
      ]);
      expect(
        items().map(item =>
          item.querySelector('ol')?.getAttribute('aria-label')
        )
      ).toEqual(['Phases so far', 'Phases so far']);
    }
  );

  it('are asked for of the ten runs the server gives first, where a ticket has more', async () => {
    // Arrange
    const ids = Array.from({length: 12}, (_, place) => `r_${place + 1}`);
    await open({
      ...ticket,
      runs: ids.map(id => runOf(id, 'c1', 'completed', 'verified', RECEIVED)),
    });

    // Act
    await press(PHASES);

    // Assert
    expect(waiting()).toEqual(
      ids.slice(0, 10).map(id => `GET /api/checkouts/c1/runs/${id}`)
    );
    await latestRecordGiven();
    expect(items()).toHaveLength(10);
    expect(runLinks()).toHaveLength(12);
  });

  it.each([
    ['could not be read', null, SERVER_FAILED],
    [
      'is none the page understands',
      {...recordOf(failed, []), phases: 'none'},
      undefined,
    ],
    ['names no phase', recordOf(failed, []), undefined],
  ])(
    'are left out for a run whose record %s, with no alert, beside those of the others',
    async (_kind, answer, status) => {
      // Arrange
      await open(ticket);
      await press(PHASES);

      // Act
      await give(RUN_R_2, answer, status);
      await give(
        RUN_R_1,
        recordOf(completed, [
          {name: 'plan', checks: [{name: 'page', passed: true}]},
        ])
      );

      // Assert
      expect(phases()).toEqual([[], ['plan: passed']]);
      expect(
        items().map(item => item.querySelectorAll('ol, p').length)
      ).toEqual([0, 2]);
      expect(alerts()).toEqual([]);
    }
  );

  it('go away on a second press, and are asked for again on a third', async () => {
    // Arrange
    await open({...ticket, runs: [failed]});
    await phasesOfOne([{name: 'spec', checks: []}]);

    // Act
    await press(PHASES);
    const closed = [
      isExpanded(PHASES),
      controlledBy(PHASES).childElementCount,
      waiting(),
    ];
    await phasesOfOne([
      {name: 'spec', checks: [{name: 'criteria', passed: true}]},
      {name: 'build', checks: []},
    ]);

    // Assert
    expect(closed).toEqual(['false', 0, []]);
    expect(phases()).toEqual([['spec: passed', 'build: under way']]);
  });
});

describe('the activity of a ticket', () => {
  const MADE = {
    at: RECEIVED,
    who: 'grace@example.com',
    kind: 'ticket-made',
    what: 'T-12',
  };
  const MADE_WORDS =
    '1 Mar 2026, 11:00 GMT+0 grace@example.com made the ticket.';

  const activity = (): string[] => textsOf(controlledBy(SHOW_ACTIVITY), 'li');

  async function activityShown(...entries: readonly object[]): Promise<void> {
    await press(SHOW_ACTIVITY);
    await give(ACTIVITY, {activity: entries});
  }

  it.each([
    ['the reader', READER, null, ticket],
    [
      'an editor of a ticket that has no run',
      MEMBER,
      project,
      {...ticket, runs: []},
    ],
  ])(
    'is offered to %s in a part of its own, and asked for only once it is to be shown',
    async (_who, session, people, held) => {
      // Act
      await open(held, people, session);

      // Assert
      expect(waiting()).toEqual([]);
      expect(section('Activity').contains(button(SHOW_ACTIVITY))).toBe(true);
      expect(button(SHOW_ACTIVITY).type).toBe('button');
      expect(isExpanded(SHOW_ACTIVITY)).toBe('false');
      expect(controlledBy(SHOW_ACTIVITY).childElementCount).toBe(0);
    }
  );

  it.each([
    ['the reader', READER, null],
    ['an editor', MEMBER, project],
  ])(
    'lists for %s each thing done, in the server’s order, as its time and a sentence',
    async (_who, session, people) => {
      // Arrange
      await open(ticket, people, session);

      // Act
      await activityShown(
        {
          at: LATER,
          who: 'ada@example.com',
          kind: 'ticket-run-added',
          what: 'T-12, run r_2 of c1',
        },
        {at: LATER, who: null, kind: 'ticket-changed', what: 'T-12'},
        MADE
      );

      // Assert
      expect(isExpanded(SHOW_ACTIVITY)).toBe('true');
      expect(activity()).toEqual([
        '2 Mar 2026, 09:30 GMT+0 ada@example.com added a run: run r_2 of c1.',
        '2 Mar 2026, 09:30 GMT+0 A run that names this ticket started, which moved it to In progress.',
        MADE_WORDS,
      ]);
      expect(
        [...controlledBy(SHOW_ACTIVITY).querySelectorAll('ol time')].map(time =>
          time.getAttribute('datetime')
        )
      ).toEqual([LATER, LATER, RECEIVED]);
      expect(alerts()).toEqual([]);
      expect(statuses()).toEqual([]);
    }
  );

  it('shows what looks like markup as the characters written, making no element of it', async () => {
    // Arrange
    await open(ticket, null, READER);

    // Act
    await activityShown({
      at: RECEIVED,
      who: '<img src=x onerror=alert(1)>',
      kind: 'ticket-run-removed',
      what: 'T-12, run <script>alert(1)</script>',
    });

    // Assert
    expect(activity()).toEqual([
      '1 Mar 2026, 11:00 GMT+0 <img src=x onerror=alert(1)> removed a run: run <script>alert(1)</script>.',
    ]);
    expect(page().querySelectorAll('img, script')).toHaveLength(0);
  });

  it('is said to be loading until it comes, and that nothing is recorded where it holds nothing', async () => {
    // Arrange
    await open(ticket, null, READER);
    await press(SHOW_ACTIVITY);
    const meanwhile = statuses();

    // Act
    await give(ACTIVITY, {activity: []});

    // Assert
    expect(meanwhile).toEqual(['Loading the activity…']);
    expect(statuses()).toEqual([]);
    expect(
      [...controlledBy(SHOW_ACTIVITY).children].map(each => [
        each.tagName,
        textOf(each),
      ])
    ).toEqual([
      // Where it is said, once it is so, that the activity could not be brought up to date.
      ['DIV', ''],
      ['P', 'Nothing is recorded of this ticket yet.'],
    ]);
    expect(alerts()).toEqual([]);
  });

  it.each([
    ['the server failed', null, SERVER_FAILED, OTHER_PROBLEM],
    [
      'the server names a thing done that the page does not know',
      {
        activity: [
          MADE,
          {at: LATER, who: null, kind: 'ticket-burned', what: 'T-12'},
        ],
      },
      undefined,
      'The server gave an answer this page does not understand.',
    ],
  ])(
    'is said in its place to be what could not be loaded where %s, still showing the ticket, and is asked for again once opened again',
    async (_kind, answer, status, why) => {
      // Arrange
      await open(ticket, null, READER);
      await press(SHOW_ACTIVITY);

      // Act
      await give(ACTIVITY, answer, status);

      // Assert
      const says = [`The activity could not be loaded. ${why}`];
      expect(alerts()).toEqual(says);
      expect(textsOf(controlledBy(SHOW_ACTIVITY), '[role=alert]')).toEqual(
        says
      );
      expect(isExpanded(SHOW_ACTIVITY)).toBe('true');
      expect(activity()).toEqual([]);
      expect(heading()).toBe('T-12 Fix the till');
      await press(SHOW_ACTIVITY);
      await activityShown(MADE);
      expect(alerts()).toEqual([]);
      expect(activity()).toEqual([MADE_WORDS]);
    }
  );

  it('goes away on a second press, and is asked for again on a third', async () => {
    // Arrange
    await open(ticket, null, READER);
    await activityShown(MADE);

    // Act
    await press(SHOW_ACTIVITY);
    const closed = [
      isExpanded(SHOW_ACTIVITY),
      controlledBy(SHOW_ACTIVITY).childElementCount,
      waiting(),
    ];
    await activityShown(
      {
        at: LATER,
        who: 'ada@example.com',
        kind: 'ticket-changed',
        what: 'T-12',
      },
      MADE
    );

    // Assert
    expect(closed).toEqual(['false', 0, []]);
    expect(activity()).toEqual([
      '2 Mar 2026, 09:30 GMT+0 ada@example.com changed its words or its state.',
      MADE_WORDS,
    ]);
  });

  it('starts closed on another ticket, as the phases do, neither being asked for', async () => {
    // Arrange
    await open(ticket);
    await activityShown();
    await press(PHASES);
    await done(() => {
      for (const address of [RUN_R_2, RUN_R_1]) {
        shown().server.expectOne(address).flush(recordOf(failed, []));
      }
    });

    // Act
    await anotherOpened();

    // Assert
    expect(waiting()).toEqual([]);
    expect([SHOW_ACTIVITY, PHASES].map(isExpanded)).toEqual(['false', 'false']);
    expect(paragraphs()).not.toContain(
      'Nothing is recorded of this ticket yet.'
    );
  });

  it('can be used by keyboard, the phases shown too', async () => {
    // Arrange
    await open(ticket, null, READER);
    await press(PHASES);
    await give(
      RUN_R_2,
      recordOf(failed, [
        {name: 'build', checks: [{name: 'tests', passed: false}]},
      ])
    );
    await give(RUN_R_1, recordOf(completed, [{name: 'plan', checks: []}]));
    await activityShown(MADE);

    // Act
    const broken = await violations(page());

    // Assert
    expect(broken).toEqual([]);
    expect(outOfReach()).toEqual([]);
    expect(controlledBy(PHASES).querySelectorAll('ol')).toHaveLength(2);
    expect(activity()).toHaveLength(1);
  });
});
