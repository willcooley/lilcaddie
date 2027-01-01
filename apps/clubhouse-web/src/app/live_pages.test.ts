/** What the pages that keep up do as time passes, each with the server answering something else than before. */
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import * as board from '../testing/board_fixtures.js';
import {done, openPage, type OpenPage} from '../testing/page.js';
import {
  buttonSaying,
  textOf,
  textsOf,
  typeIn,
  typeInto,
} from '../testing/page_parts.js';
import * as tickets from '../testing/ticket_fixtures.js';
import {pageIs, timePasses, timeStands} from '../testing/time.js';
import {isDrawn, windowIs} from '../testing/window_width.js';

const HALF_A_MINUTE = 30_000;
const NOT_UP_TO_DATE = 'could not be brought up to date';
const NOT_READ_YET = 'The phases of this run could not be read yet.';
const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const FIVE_HOURS_BEFORE = '2026-03-01T07:00:00.000Z';
const QUIET_SINCE = 'Not heard from since 1 Mar 2026, 07:00';

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  timeStands();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the Board', () => {
  /** What the server says once the run of T-12 waits for a person. */
  const tillWaits = {
    tickets: [
      board.listed(
        'T-12',
        'Fix the till',
        'in progress',
        board.runOf('r_12', 'escalated')
      ),
      board.stock,
      board.hinges,
      board.sign,
    ],
    next: null,
  };
  let open: OpenPage;

  beforeEach(async () => {
    open = await board.openBoard(board.tickets);
  });

  afterEach(() => {
    open.server.verify();
  });

  it('shows a card in another column once the server says its run waits, without being loaded again', async () => {
    // Arrange
    const before = [board.cardsIn('Agent working'), board.cardsIn('Needs you')];
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, tillWaits);

    // Assert
    await board.recordsAnswered(open.server);
    expect(before).toEqual([['T-12'], ['T-5']]);
    expect(board.cardsIn('Agent working')).toEqual([]);
    expect([...board.cardsIn('Needs you')].sort()).toEqual(['T-12', 'T-5']);
    expect(open.loaded).toEqual([]);
  });

  it('asks for nothing while it is hidden, and at once when it is shown again', async () => {
    // Arrange
    await pageIs('hidden');
    await timePasses(HALF_A_MINUTE);
    const whileHidden = open.server.requests();

    // Act
    await pageIs('visible');

    // Assert
    expect(whileHidden).toEqual([]);
    expect(open.server.requests()).toEqual([`GET ${board.LIST}`]);
    await open.answer(board.LIST, board.tickets);
  });

  it('goes on showing its cards where the server cannot be asked, and says since when in a status', async () => {
    // Arrange
    const before = board.standing();
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, null, board.SERVER_FAILED);

    // Assert
    expect(board.standing()).toEqual(before);
    expect(board.alerts()).toEqual([]);
    expect(board.statuses()).toHaveLength(1);
    expect(board.statuses()[0]).toMatch(
      /^This page could not be brought up to date\. It shows how things stood at 1 Mar 2026, 12:00/
    );
  });

  it('keeps the focus on the same control of a card that it shows in another column', async () => {
    // Arrange
    await board.focused(board.buttonNamed(board.card('T-12'), 'Move T-12'));
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, tillWaits);

    // Assert
    await board.recordsAnswered(open.server);
    expect(board.cardsIn('Needs you')).toContain('T-12');
    expect(document.activeElement).toBe(
      board.buttonNamed(board.card('T-12'), 'Move T-12')
    );
  });

  it('keeps the focus on a card that stays where it is', async () => {
    // Arrange
    await board.focused(board.titleOf('T-7'));
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, tillWaits);

    // Assert
    await board.recordsAnswered(open.server);
    expect(document.activeElement).toBe(board.titleOf('T-7'));
  });

  it('asks for nothing while the menu to move a card is open', async () => {
    // Arrange
    await board.moveMenuOpened('T-7');

    // Act
    await timePasses(HALF_A_MINUTE);

    // Assert
    expect(open.server.requests()).toEqual([]);
    expect(board.menuItems()).not.toEqual([]);
  });

  it('asks for nothing while a card is dragged, and at once when it is let go', async () => {
    // Arrange
    const carried = new board.Carried();
    await board.dragTold('dragstart', board.card('T-7'), carried);
    await timePasses(HALF_A_MINUTE);
    const whileDragged = open.server.requests();

    // Act
    await board.dragTold('dragend', board.card('T-7'), carried);

    // Assert
    expect(whileDragged).toEqual([]);
    expect(open.server.requests()).toEqual([`GET ${board.LIST}`]);
    await open.answer(board.LIST, board.tickets);
  });

  it('changes nothing while a ticket is open at its side, dropping an answer that comes then', async () => {
    // Arrange
    const before = board.standing();
    await timePasses(HALF_A_MINUTE);
    await board.hingesLookedAt(open);

    // Act
    await open.answer(board.LIST, tillWaits);

    // Assert
    expect(board.standing()).toEqual(before);
  });

  it.each<[string, () => Promise<void>, () => string[]]>([
    [
      'a move is on its way',
      () => board.moved('T-7', 'Move to Done'),
      () => [`POST /api/tickets/T-7/state`],
    ],
    [
      'a ticket is being made',
      () => board.pressed(board.buttonNamed(board.page(), 'New ticket')),
      () => [],
    ],
    [
      'the command to hand a ticket over is shown',
      () => board.pressed(buttonSaying(board.card('T-7'), 'Hand to an agent')),
      () => [],
    ],
  ])('asks for nothing while %s', async (_what, begin, waiting) => {
    // Arrange
    await begin();

    // Act
    await timePasses(HALF_A_MINUTE);

    // Assert
    expect(open.server.requests()).toEqual(waiting());
    await done(() => {
      for (const asked of open.server.match('/api/tickets/T-7/state')) {
        asked.flush({reason: 'Not now.'}, tickets.CONFLICT);
      }
    });
    open.server.match(board.LIST);
  });

  it('keeps the focus on a card that changes column while its window is not the one in use', async () => {
    // Arrange: a window that is left tells its control of a blur, and the control stays the active one.
    const button = board.buttonNamed(board.card('T-12'), 'Move T-12');
    await board.focused(button);
    await done(() => {
      button.dispatchEvent(new FocusEvent('blur'));
      button.dispatchEvent(new FocusEvent('focusout', {bubbles: true}));
    });
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, tillWaits);

    // Assert
    await board.recordsAnswered(open.server);
    expect(board.cardsIn('Needs you')).toContain('T-12');
    expect(document.activeElement).toBe(
      board.buttonNamed(board.card('T-12'), 'Move T-12')
    );
  });

  it('gives the focus to the title of a card that changed column without the control that had it', async () => {
    // Arrange
    await board.focused(
      board.buttonNamed(board.card('T-7'), 'Hand to an agent: T-7')
    );
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, {
      tickets: [
        board.till,
        board.listed(
          'T-7',
          'Count the stock',
          'in progress',
          board.runOf('r_7', 'active')
        ),
        board.hinges,
        board.sign,
      ],
      next: null,
    });

    // Assert
    await board.recordsAnswered(open.server);
    expect(board.cardsIn('Agent working')).toContain('T-7');
    expect(document.activeElement).toBe(board.titleOf('T-7'));
  });

  it('does not give the focus back to a card a person has left', async () => {
    // Arrange
    const button = board.buttonNamed(board.card('T-12'), 'Move T-12');
    await board.focused(button);
    await done(() => {
      button.blur();
    });
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, tillWaits);

    // Assert
    await board.recordsAnswered(open.server);
    expect(board.cardsIn('Needs you')).toContain('T-12');
    expect(document.activeElement).toBe(document.body);
  });

  it('goes on showing its cards where the sign-in ended meanwhile', async () => {
    // Arrange
    const before = board.standing();
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, null, NOT_SIGNED_IN);

    // Assert
    expect(board.standing()).toEqual(before);
    expect(board.statuses().join(' ')).toContain(NOT_UP_TO_DATE);
  });

  it('says of a card whose run is not heard from since when', async () => {
    // Arrange
    const quiet = {
      ...board.runOf('r_12', 'active'),
      receivedAt: FIVE_HOURS_BEFORE,
    };
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, {
      tickets: [board.listed('T-12', 'Fix the till', 'in progress', quiet)],
      next: null,
    });

    // Assert
    await board.recordsAnswered(open.server);
    expect(textOf(board.card('T-12'))).toContain(QUIET_SINCE);
  });

  it('says since when it is not up to date by the time it was then, where the computer slept meanwhile', async () => {
    // Arrange: five hours go by at the server, and none on the page's own clock.
    await timePasses(HALF_A_MINUTE);
    vi.setSystemTime('2026-03-01T17:00:30.000Z');

    // Act
    await open.answer(board.LIST, null, NOT_SIGNED_IN);

    // Assert
    expect(board.statuses().join(' ')).toContain(
      'It shows how things stood at 1 Mar 2026, 12:00'
    );
  });

  it('says so too where the computer slept meanwhile, by the time the server tells', async () => {
    // Arrange: five hours go by at the server, and none on the page's own clock.
    await timePasses(HALF_A_MINUTE);
    vi.setSystemTime('2026-03-01T17:00:30.000Z');

    // Act
    await open.answer(board.LIST, {
      tickets: [
        board.listed('T-12', 'Fix the till', 'in progress', {
          ...board.runOf('r_12', 'active'),
          receivedAt: '2026-03-01T12:00:00.000Z',
        }),
      ],
      next: null,
    });

    // Assert
    expect(textOf(board.card('T-12'))).toContain(
      'Not heard from since 1 Mar 2026, 12:00'
    );
    await board.recordsAnswered(open.server);
  });

  it('says in the ticket at its side since when the run is not heard from', async () => {
    // Act
    const panel = await board.hingesLookedAt(open, [
      {...board.runOf('r_5', 'active'), receivedAt: FIVE_HOURS_BEFORE},
    ]);

    // Assert
    expect(textOf(panel)).toContain(QUIET_SINCE);
  });
});

describe('the Board in a narrow window', () => {
  it('goes on showing the column it showed first, where a ticket comes to wait for a person', async () => {
    // Arrange
    windowIs('narrow');
    const drawn = (): string[] =>
      board.columns().filter(isDrawn).map(board.nameOfColumn);
    const open = await board.openBoard({
      tickets: [board.till, board.stock],
      next: null,
    });
    const before = drawn();
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, {
      tickets: [
        board.listed(
          'T-12',
          'Fix the till',
          'in progress',
          board.runOf('r_12', 'escalated')
        ),
        board.stock,
      ],
      next: null,
    });

    // Assert
    await board.recordsAnswered(open.server);
    expect(before).toEqual(['Ready']);
    expect(drawn()).toEqual(['Ready']);
    expect(board.cardsIn('Needs you')).toEqual(['T-12']);
  });
});

describe('the phases of a run on the Board', () => {
  const RUN = '/api/checkouts/c_1/runs/r_12';
  const planning = {
    ...board.recordOf([{name: 'plan', checks: []}]),
    receivedAt: '2026-03-01T12:00:10Z',
  };
  /** The record of the same run received after {@link planning}. */
  const building = {
    ...board.recordOf([
      {name: 'plan', checks: [{name: 'doc-complete', passed: true}]},
      {name: 'build', checks: []},
    ]),
    receivedAt: '2026-03-01T12:00:10.500Z',
  };
  /** What the server says once it has received a later record of the run of T-12. */
  const laterReceived = {
    tickets: [
      board.listed('T-12', 'Fix the till', 'in progress', {
        ...board.runOf('r_12', 'active'),
        receivedAt: '2026-03-01T12:00:10.000Z',
      }),
      board.stock,
      board.hinges,
      board.sign,
    ],
    next: null,
  };
  const NEXT_RUN = '/api/checkouts/c_1/runs/r_20';
  /** What the server lists where `run` is the latest of T-12, its record received `seconds` after twelve. */
  const latest = (run: string, seconds: number): object => ({
    tickets: [
      board.listed('T-12', 'Fix the till', 'in progress', {
        ...board.runOf(run, 'active'),
        receivedAt: `2026-03-01T12:00:${String(seconds).padStart(2, '0')}.000Z`,
      }),
      board.stock,
    ],
    next: null,
  });
  const bar = (): string[] => textsOf(board.card('T-12'), 'ol li');
  let open: OpenPage;

  /** What the server lists where T-12 and T-13 have the same run, its latest record received at `receivedAt`. */
  const both = (state: string, receivedAt: string): object => {
    const run = {...board.runOf('r_12', state), receivedAt};
    return {
      tickets: [
        board.listed('T-12', 'Fix the till', 'in progress', run),
        board.listed('T-13', 'Paint the door', 'in progress', run),
      ],
      next: null,
    };
  };

  /** What the server lists where the run of T-12 has it wait for a person. */
  const inNeedsYou = (
    state: 'active' | 'escalated',
    seconds: number,
    mark: 'signed' | 'not verified' = 'signed'
  ): object => ({
    tickets: [
      board.listed('T-12', 'Fix the till', 'in progress', {
        ...board.runOf('r_12', state, mark),
        receivedAt: `2026-03-01T12:00:${String(seconds).padStart(2, '0')}.000Z`,
      }),
      board.stock,
    ],
    next: null,
  });

  /** Has the Board bring itself up to date with what the server lists now. */
  async function broughtByItself(listed: object): Promise<void> {
    await timePasses(HALF_A_MINUTE);
    await open.answer(board.LIST, listed);
  }

  /** Opens the Board, which then learns that a later record of the run was received and asks for it. */
  async function laterRecordAskedFor(): Promise<void> {
    open = await board.openBoard(board.tickets, {record: planning});
    await timePasses(HALF_A_MINUTE);
    await open.answer(board.LIST, laterReceived);
  }

  afterEach(() => {
    open.server.verify();
  });

  it('stay as they are where the record cannot be read again, and a status says so', async () => {
    // Arrange
    await laterRecordAskedFor();

    // Act
    await open.answer(RUN, null, board.SERVER_FAILED);

    // Assert
    expect(bar()).toEqual(['plan: under way']);
    expect(board.statuses().join(' ')).toContain(NOT_UP_TO_DATE);
  });

  it('are asked for again when the Board next brings itself up to date, after they could not be read', async () => {
    // Arrange
    await laterRecordAskedFor();
    await open.answer(RUN, null, board.SERVER_FAILED);
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, laterReceived);

    // Assert
    await open.answer(RUN, building);
    expect(bar()).toEqual(['plan: passed', 'build: under way']);
    expect(board.statuses().join(' ')).not.toContain(NOT_UP_TO_DATE);
  });

  it('are read again where a later record was received while they were first being read', async () => {
    // Arrange
    open = await board.openUnlisted();
    await open.answer(board.LIST, board.tickets);
    const [first] = open.server.match(RUN);
    await board.recordsAnswered(open.server);
    await timePasses(HALF_A_MINUTE);
    await open.answer(board.LIST, laterReceived);

    // Act
    await done(() => {
      first?.flush(planning);
    });

    // Assert
    await open.answer(RUN, building);
    expect(bar()).toEqual(['plan: passed', 'build: under way']);
  });

  it('stay as they are where the sign-in ended meanwhile, and a status says so', async () => {
    // Arrange
    await laterRecordAskedFor();

    // Act
    await open.answer(RUN, null, NOT_SIGNED_IN);

    // Assert
    expect(bar()).toEqual(['plan: under way']);
    expect(board.statuses().join(' ')).toContain(NOT_UP_TO_DATE);
  });

  it('are asked for again when the Board next brings itself up to date, after they could not be read as it was opened', async () => {
    // Arrange
    open = await board.openUnlisted();
    await open.answer(board.LIST, board.tickets);
    await open.answer(RUN, null, board.SERVER_FAILED);
    await board.recordsAnswered(open.server);
    await timePasses(HALF_A_MINUTE);

    // Act
    await open.answer(board.LIST, board.tickets);

    // Assert
    await open.answer(RUN, building);
    expect(bar()).toEqual(['plan: passed', 'build: under way']);
  });

  it('are said not to be read yet where the Board brought the run by itself, until they are', async () => {
    // Arrange
    const nothingRuns = {
      tickets: [board.listed('T-12', 'Fix the till', 'open')],
      next: null,
    };
    const started = {tickets: [board.till], next: null};
    open = await board.openBoard(nothingRuns);
    await timePasses(HALF_A_MINUTE);
    await open.answer(board.LIST, started);

    // Act
    await open.answer(RUN, null, board.SERVER_FAILED);

    // Assert
    expect(board.statuses()).toEqual([NOT_READ_YET]);
    await timePasses(HALF_A_MINUTE);
    await open.answer(board.LIST, started);
    await open.answer(RUN, building);
    expect(bar()).toEqual(['plan: passed', 'build: under way']);
    expect(board.statuses()).toEqual([]);
  });

  it('are asked for again where two runs take turns as the latest and neither could be read, and a status says so', async () => {
    // Arrange
    open = await board.openBoard(latest('r_12', 1), {record: planning});
    await broughtByItself(latest('r_20', 10));
    await open.answer(NEXT_RUN, null, board.SERVER_FAILED);
    await broughtByItself(latest('r_12', 40));

    // Act
    await open.answer(RUN, null, board.SERVER_FAILED);

    // Assert
    expect(board.statuses()).toEqual([NOT_READ_YET]);
    await broughtByItself(latest('r_12', 40));
    await open.answer(RUN, building);
    expect(bar()).toEqual(['plan: passed', 'build: under way']);
  });

  it('stay as they are where a later record cannot be read, though an answer for the run before came late', async () => {
    // Arrange
    open = await board.openUnlisted();
    await open.answer(board.LIST, latest('r_12', 1));
    const [late] = open.server.match(RUN);
    await broughtByItself(latest('r_20', 10));
    await open.answer(NEXT_RUN, planning);
    await done(() => {
      late?.flush(building);
    });
    await broughtByItself(latest('r_20', 40));

    // Act
    await open.answer(NEXT_RUN, null, board.SERVER_FAILED);

    // Assert
    expect(bar()).toEqual(['plan: under way']);
    expect(board.statuses().join(' ')).toContain(NOT_UP_TO_DATE);
  });

  it.each([
    ['the server cannot be asked', board.SERVER_FAILED],
    ['the sign-in ended meanwhile', NOT_SIGNED_IN],
  ])(
    'go with a card that changes column, and a status says since when, where %s for the later record',
    async (_why, status) => {
      // Arrange
      open = await board.openBoard(latest('r_12', 1), {record: planning});
      await broughtByItself(inNeedsYou('escalated', 10));

      // Act
      await open.answer(RUN, null, status);

      // Assert
      expect(board.cardsIn('Needs you')).toEqual(['T-12']);
      expect(bar()).toEqual(['plan: under way']);
      expect(board.statuses()).toHaveLength(1);
      expect(board.statuses().join(' ')).toContain(
        'It shows how things stood at 1 Mar 2026, 12:00'
      );
    }
  );

  it('go with a card that changes column with the time they first came', async () => {
    // Arrange
    open = await board.openBoard(latest('r_12', 1), {record: planning});
    await timePasses(5 * 60_000);
    await open.answer(board.LIST, inNeedsYou('escalated', 10));

    // Act
    await open.answer(RUN, null, board.SERVER_FAILED);

    // Assert
    expect(board.statuses().join(' ')).toContain(
      'It shows how things stood at 1 Mar 2026, 12:00'
    );
  });

  it('go with a card that changes column with what the status says of them, before they are read again', async () => {
    // Arrange
    open = await board.openBoard(latest('r_12', 1), {record: planning});
    await broughtByItself(latest('r_12', 10));
    await open.answer(RUN, null, board.SERVER_FAILED);

    // Act
    await broughtByItself(inNeedsYou('escalated', 40));

    // Assert
    expect(board.cardsIn('Needs you')).toEqual(['T-12']);
    expect(board.statuses().join(' ')).toContain(
      'It shows how things stood at 1 Mar 2026, 12:00'
    );
    await open.answer(RUN, building);
    expect(board.statuses()).toEqual([]);
  });

  it('go with a card that changes column where another ticket of the same run was hidden by the search', async () => {
    // Arrange
    open = await board.openBoard(both('active', '2026-03-01T12:00:01Z'), {
      record: planning,
    });
    const search = board
      .page()
      .querySelector<HTMLInputElement>('input[type=search]');
    await done(() => {
      if (search !== null) typeIn(search, 'till');
    });
    await broughtByItself(both('escalated', '2026-03-01T12:00:10Z'));

    // Act
    await open.answer(RUN, null, board.SERVER_FAILED);

    // Assert
    expect(board.cardsIn('Needs you')).toEqual(['T-12']);
    expect(bar()).toEqual(['plan: under way']);
    expect(board.statuses().join(' ')).toContain(NOT_UP_TO_DATE);
  });

  it('go with a card that changes column as last read, where the later record came for one ticket of the run and not for the other', async () => {
    // Arrange
    open = await board.openBoard(both('active', '2026-03-01T12:00:10Z'), {
      record: planning,
    });
    await broughtByItself(both('active', '2026-03-01T12:00:10.500Z'));
    const [first, second] = open.server.match(RUN);
    await done(() => {
      first?.flush(building);
    });
    await done(() => {
      second?.flush(null, board.SERVER_FAILED);
    });
    const before = bar();

    // Act
    await broughtByItself(both('escalated', '2026-03-01T12:01:00Z'));

    // Assert
    expect(before).toEqual(['plan: passed', 'build: under way']);
    expect(board.cardsIn('Needs you')).toEqual(['T-12', 'T-13']);
    expect(bar()).toEqual(before);
    await board.recordsAnswered(open.server, building);
  });

  it('go with a card that changes column as last read, where a later record was received between the answers to two tickets of the run', async () => {
    // Arrange
    open = await board.openUnlisted();
    await open.answer(board.LIST, both('active', '2026-03-01T12:00:10Z'));
    const [first, second] = open.server.match(RUN);
    await done(() => {
      first?.flush(building);
    });
    await done(() => {
      second?.flush(planning);
    });
    const before = bar();
    await broughtByItself(both('escalated', '2026-03-01T12:01:00Z'));

    // Act
    await done(() => {
      for (const asked of open.server.match(RUN)) {
        asked.flush(null, board.SERVER_FAILED);
      }
    });

    // Assert
    expect(before).toEqual(['plan: passed', 'build: under way']);
    expect(board.cardsIn('Needs you')).toEqual(['T-12', 'T-13']);
    expect(bar()).toEqual(before);
  });

  it('go with a card that changes column after a list that changed nothing', async () => {
    // Arrange
    open = await board.openBoard(latest('r_12', 1), {record: planning});
    await broughtByItself(latest('r_12', 1));
    await broughtByItself(inNeedsYou('escalated', 40));

    // Act
    await open.answer(RUN, null, board.SERVER_FAILED);

    // Assert
    expect(bar()).toEqual(['plan: under way']);
    expect(board.statuses().join(' ')).toContain(
      'It shows how things stood at 1 Mar 2026, 12:00'
    );
  });

  it.each([
    ['a later record', 'r_12', RUN],
    ['the record of another run', 'r_20', NEXT_RUN],
  ])(
    'are not read from %s while the Board is hidden, and are once it is shown again',
    async (_what, run, address) => {
      // Arrange
      open = await board.openBoard(latest('r_12', 1), {record: planning});
      await timePasses(HALF_A_MINUTE);
      await pageIs('hidden');
      await open.answer(board.LIST, latest(run, 10));
      const whileHidden = open.server.requests();

      // Act
      await pageIs('visible');

      // Assert
      expect(whileHidden).toEqual([]);
      await open.answer(address, building);
      expect(bar()).toEqual(['plan: passed', 'build: under way']);
    }
  );

  it('go with a card that changes column, and are not asked for again where no later record was received', async () => {
    // Arrange
    open = await board.openBoard(latest('r_12', 1), {record: planning});

    // Act
    await broughtByItself(inNeedsYou('active', 1, 'not verified'));

    // Assert
    expect(board.cardsIn('Needs you')).toEqual(['T-12']);
    expect(bar()).toEqual(['plan: under way']);
    expect(open.server.match(RUN)).toHaveLength(0);
  });

  it('are left out with no status where they could not be read as the Board was opened', async () => {
    // Arrange
    open = await board.openUnlisted();
    await open.answer(board.LIST, latest('r_12', 1));

    // Act
    await open.answer(RUN, null, board.SERVER_FAILED);

    // Assert
    expect(bar()).toEqual([]);
    expect(board.statuses()).toEqual([]);
  });

  it('bring the sign-in page where the sign-in had ended as the Board was opened', async () => {
    // Arrange
    open = await board.openUnlisted();
    await open.answer(board.LIST, latest('r_12', 1));

    // Act
    await open.answer(RUN, null, NOT_SIGNED_IN);

    // Assert
    expect(textsOf(document, 'h1')).toEqual(['Sign in']);
  });

  it('are not asked for as the menu to move a card is opened, after they could not be read', async () => {
    // Arrange
    await laterRecordAskedFor();
    await open.answer(RUN, null, board.SERVER_FAILED);

    // Act
    await board.moveMenuOpened('T-7');

    // Assert
    expect(board.menuItems()).not.toEqual([]);
    expect(open.server.match(RUN)).toHaveLength(0);
  });

  it('do not appear while a card is in hand, and do once it is let go', async () => {
    // Arrange
    open = await board.openUnlisted();
    await open.answer(board.LIST, board.tickets);
    const [first] = open.server.match(RUN);
    await board.recordsAnswered(open.server);
    const carried = new board.Carried();
    await board.dragTold('dragstart', board.card('T-7'), carried);

    // Act
    await done(() => {
      first?.flush(building);
    });

    // Assert
    expect(bar()).toEqual([]);
    await board.dragTold('dragend', board.card('T-7'), carried);
    expect(bar()).toEqual(['plan: passed', 'build: under way']);
  });

  it('do not change while the menu to move a card is open', async () => {
    // Arrange
    await laterRecordAskedFor();
    await board.moveMenuOpened('T-7');

    // Act
    await open.answer(RUN, building);

    // Assert
    expect(bar()).toEqual(['plan: under way']);
    expect(board.menuItems()).not.toEqual([]);
  });

  it('are read once a card in hand is let go, where their answer came meanwhile', async () => {
    // Arrange
    await laterRecordAskedFor();
    const carried = new board.Carried();
    await board.dragTold('dragstart', board.card('T-7'), carried);
    await open.answer(RUN, building);
    const whileDragged = bar();

    // Act
    await board.dragTold('dragend', board.card('T-7'), carried);

    // Assert
    await open.answer(RUN, building);
    expect(whileDragged).toEqual(['plan: under way']);
    expect(bar()).toEqual(['plan: passed', 'build: under way']);
  });
});

describe('Needs you', () => {
  let open: OpenPage;
  const listShown = (): string[] =>
    textsOf(open.root, 'ul[aria-label="Tickets that wait for you"] > li h2');

  beforeEach(async () => {
    open = await openPage('/needs-you', {session: board.ADMINISTRATOR});
    await open.answer(board.LIST, board.tickets);
    await board.recordsAnswered(open.server);
    await timePasses(HALF_A_MINUTE);
  });

  afterEach(() => {
    open.server.verify();
  });

  it('lists a ticket once the server says its run waits for a person, without being loaded again', async () => {
    // Arrange
    const before = listShown();

    // Act
    await open.answer(board.LIST, {
      tickets: [
        board.hinges,
        board.listed(
          'T-12',
          'Fix the till',
          'in progress',
          board.runOf('r_12', 'escalated')
        ),
      ],
      next: null,
    });

    // Assert
    await board.recordsAnswered(open.server);
    expect(before).toEqual(['Oil the hinges']);
    expect(listShown()).toEqual(['Oil the hinges', 'Fix the till']);
  });

  it('says of an active run it lists for its mark since when it is not heard from', async () => {
    // Act
    await open.answer(board.LIST, {
      tickets: [
        board.listed('T-12', 'Fix the till', 'in progress', {
          ...board.runOf('r_12', 'active', 'not verified'),
          receivedAt: FIVE_HOURS_BEFORE,
        }),
      ],
      next: null,
    });

    // Assert
    await board.recordsAnswered(open.server);
    expect(listShown()).toEqual(['Fix the till']);
    expect(textsOf(open.root, 'main li').join(' ')).toContain(QUIET_SINCE);
  });

  it('goes on listing what waited where the sign-in ended meanwhile, and says so in a status', async () => {
    // Act
    await open.answer(board.LIST, null, NOT_SIGNED_IN);

    // Assert
    expect(listShown()).toEqual(['Oil the hinges']);
    expect(textsOf(open.root, 'main [role=status]').join(' ')).toContain(
      NOT_UP_TO_DATE
    );
  });

  it('leaves the phases of a run as they are while a ticket is being accepted', async () => {
    // Arrange
    const bar = (): string[] => textsOf(open.root, 'main li ol li');
    await open.answer(board.LIST, {
      tickets: [
        board.listed('T-5', 'Oil the hinges', 'in progress', {
          ...board.runOf('r_5', 'completed'),
          receivedAt: '2026-03-01T12:00:10.000Z',
        }),
      ],
      next: null,
    });
    const before = bar();
    await board.pressed(board.buttonNamed(board.page(), 'Accept as done: T-5'));

    // Act
    await board.recordsAnswered(
      open.server,
      board.recordOf([{name: 'plan', checks: []}])
    );

    // Assert
    expect([before, bar()]).toEqual([[], []]);
    await done(() => {
      open.server
        .expectOne('/api/tickets/T-5/state')
        .flush({reason: 'Not now.'}, tickets.CONFLICT);
    });
    open.server.match('/api/checkouts/c_1/runs/r_5');
  });

  it('asks for nothing while a ticket is being accepted', async () => {
    // Arrange
    await open.answer(board.LIST, board.tickets);
    await board.pressed(board.buttonNamed(board.page(), 'Accept as done: T-5'));

    // Act
    await timePasses(HALF_A_MINUTE);

    // Assert
    expect(open.server.requests()).toEqual(['POST /api/tickets/T-5/state']);
    await done(() => {
      for (const asked of open.server.match('/api/tickets/T-5/state')) {
        asked.flush({reason: 'Not now.'}, tickets.CONFLICT);
      }
    });
    open.server.match(board.LIST);
  });

  it('goes on listing what waited where the server cannot be asked, and says so in a status', async () => {
    // Act
    await open.answer(board.LIST, null, board.SERVER_FAILED);

    // Assert
    expect(listShown()).toEqual(['Oil the hinges']);
    expect(textsOf(open.root, 'main [role=status]').join(' ')).toContain(
      NOT_UP_TO_DATE
    );
  });
});

describe('the page of a ticket', () => {
  /** The ticket as somebody else changed it meanwhile. */
  const changed = {
    ...tickets.ticket,
    title: 'Mend the till',
    description: 'It adds rightly.',
    version: 4,
  };

  afterEach(tickets.nothingWaits);

  it('shows the ticket as it then is, without being loaded again', async () => {
    // Arrange
    await tickets.open(tickets.ticket);
    await timePasses(HALF_A_MINUTE);

    // Act
    await tickets.giveTicket(changed);

    // Assert
    expect(textOf(tickets.page())).toContain('Mend the till');
    expect(textOf(tickets.page())).not.toContain('Fix the till');
  });

  it('keeps text a person has not saved, and sends it as a change of the ticket they read', async () => {
    // Arrange
    await tickets.openForm();
    await done(() => {
      typeInto(tickets.page(), 'Description', 'Not saved yet.');
    });
    await timePasses(HALF_A_MINUTE);

    // Act
    await tickets.giveTicket(changed);

    // Assert
    expect(tickets.field('Description').value).toBe('Not saved yet.');
    expect(tickets.field('Title').value).toBe('Fix the till');
    await tickets.press('Save');
    const sent = tickets.sentTo(tickets.TICKET);
    expect(sent.body).toMatchObject({
      title: 'Fix the till',
      description: 'Not saved yet.',
      version: 3,
    });
    await done(() => {
      sent.flush({reason: 'Changed meanwhile.'}, tickets.CONFLICT);
    });
  });

  it('keeps text a person has not saved where their sign-in ended meanwhile, and says so in a status', async () => {
    // Arrange
    await tickets.openForm();
    await done(() => {
      typeInto(tickets.page(), 'Description', 'Not saved yet.');
    });
    await timePasses(HALF_A_MINUTE);

    // Act
    await tickets.give(tickets.TICKET, null, NOT_SIGNED_IN);

    // Assert
    expect(tickets.field('Description').value).toBe('Not saved yet.');
    expect(tickets.statuses().join(' ')).toContain(NOT_UP_TO_DATE);
  });

  it('keeps text a person has not saved where the sign-in ended as the record of a run it brought was read', async () => {
    // Arrange
    await tickets.openForm();
    await done(() => {
      typeInto(tickets.page(), 'Description', 'Not saved yet.');
    });
    await timePasses(HALF_A_MINUTE);
    await tickets.give(tickets.TICKET, {
      ...tickets.ticket,
      runs: [tickets.runOf('r_1', 'c2', 'active', 'signed', tickets.RECEIVED)],
    });

    // Act
    await tickets.give(tickets.RUN_R_1, null, NOT_SIGNED_IN);

    // Assert
    expect(tickets.field('Description').value).toBe('Not saved yet.');
  });

  it('keeps text a person has not saved where the sign-in ended as the record of a run that is the latest again was read', async () => {
    // Arrange
    const first = tickets.runOf(
      'r_1',
      'c2',
      'active',
      'signed',
      tickets.RECEIVED
    );
    const next = tickets.runOf(
      'r_2',
      'c1',
      'active',
      'signed',
      tickets.RECEIVED
    );
    await tickets.visit();
    await tickets.give(tickets.TICKET, {...tickets.ticket, runs: [first]});
    await tickets.give(tickets.RUN_R_1, tickets.recordOf(first, []));
    await tickets.give(tickets.PROJECT, tickets.project);
    await tickets.press('Edit');
    await done(() => {
      typeInto(tickets.page(), 'Description', 'Not saved yet.');
    });
    await timePasses(HALF_A_MINUTE);
    await tickets.give(tickets.TICKET, {
      ...tickets.ticket,
      runs: [next, first],
    });
    await tickets.give(tickets.RUN_R_2, null, tickets.SERVER_FAILED);
    await timePasses(HALF_A_MINUTE);
    await tickets.give(tickets.TICKET, {
      ...tickets.ticket,
      runs: [first, next],
    });

    // Act
    await tickets.give(tickets.RUN_R_1, null, NOT_SIGNED_IN);

    // Assert
    expect(tickets.field('Description').value).toBe('Not saved yet.');
  });

  it('shows no phases of the run before beneath its latest run, where a dialog was opened as the ticket was on its way', async () => {
    // Arrange
    const before = tickets.runOf(
      'r_1',
      'c2',
      'active',
      'signed',
      tickets.RECEIVED
    );
    const latest = tickets.runOf(
      'r_2',
      'c1',
      'active',
      'signed',
      tickets.RECEIVED
    );
    await tickets.visit();
    await tickets.give(tickets.TICKET, {...tickets.ticket, runs: [before]});
    await tickets.give(
      tickets.RUN_R_1,
      tickets.recordOf(before, [{name: 'plan', checks: []}])
    );
    await tickets.give(tickets.PROJECT, tickets.project);
    await tickets.press('Edit');
    await tickets.press('Save');
    await tickets.makeAt(tickets.TICKET);
    await tickets.press('Hand to an agent');

    // Act
    await tickets.give(tickets.TICKET, {
      ...tickets.ticket,
      version: 4,
      runs: [latest, before],
    });

    // Assert
    expect(tickets.dialogs()).toHaveLength(1);
    expect(textsOf(tickets.section(tickets.STANDS), 'ol li')).toEqual([]);
    await tickets.give(tickets.RUN_R_2, tickets.recordOf(latest, []));
  });

  it('leaves the phases of its latest run as they are while a dialog of the page is open', async () => {
    // Arrange
    const run = tickets.runOf(
      'r_1',
      'c2',
      'active',
      'signed',
      tickets.RECEIVED
    );
    const bar = (): string[] =>
      textsOf(tickets.section(tickets.STANDS), 'ol li');
    await tickets.visit();
    await tickets.give(tickets.TICKET, {...tickets.ticket, runs: [run]});
    await tickets.give(
      tickets.RUN_R_1,
      tickets.recordOf(run, [{name: 'plan', checks: []}])
    );
    await tickets.give(tickets.PROJECT, tickets.project);
    await timePasses(HALF_A_MINUTE);
    const later = {...run, receivedAt: '2026-03-01T12:00:10.000Z'};
    await tickets.give(tickets.TICKET, {...tickets.ticket, runs: [later]});
    await tickets.deleteAsked();

    // Act
    await tickets.give(
      tickets.RUN_R_1,
      tickets.recordOf(later, [
        {name: 'plan', checks: [{name: 'page', passed: true}]},
        {name: 'build', checks: []},
      ])
    );

    // Assert
    expect(bar()).toEqual(['plan: under way']);
  });

  it.each([
    ['the server cannot be asked', tickets.SERVER_FAILED],
    ['the sign-in ended meanwhile', NOT_SIGNED_IN],
  ])(
    'goes on showing its activity where %s, and says so in a status',
    async (_why, status) => {
      // Arrange
      await tickets.open(tickets.ticket);
      await tickets.press('Show the activity');
      await tickets.give(tickets.ACTIVITY, {
        activity: [
          {
            at: '2026-03-01T11:00:00.000Z',
            who: 'ada@example.com',
            kind: 'ticket-made',
            what: 'T-12',
          },
        ],
      });
      await timePasses(HALF_A_MINUTE);
      await tickets.giveTicket(tickets.ticket);

      // Act
      await tickets.give(tickets.ACTIVITY, null, status);

      // Assert
      expect(
        textsOf(tickets.page(), 'ol[aria-label="Activity"] li')
      ).toHaveLength(1);
      expect(tickets.statuses().join(' ')).toContain(
        'The activity could not be brought up to date'
      );
    }
  );

  it('says that a change was saved where the ticket cannot be loaded after it, though the page’s own request was answered meanwhile', async () => {
    // Arrange
    await tickets.openForm();
    await timePasses(HALF_A_MINUTE);
    const [own] = tickets.shown().server.match(tickets.TICKET);
    await tickets.press('Save');
    await tickets.makeAt(tickets.TICKET);
    await done(() => {
      own?.flush(tickets.ticket);
    });

    // Act
    await tickets.give(tickets.TICKET, null, tickets.SERVER_FAILED);

    // Assert
    expect(tickets.alerts().join(' ')).toContain(
      'The change was saved, but the ticket could not be loaded again.'
    );
  });

  it('says of its latest run and in its table of runs since when one is not heard from', async () => {
    // Act
    await tickets.open({
      ...tickets.ticket,
      runs: [
        tickets.runOf('r_2', 'c1', 'active', 'verified', FIVE_HOURS_BEFORE),
      ],
    });

    // Assert
    expect(textOf(tickets.section(tickets.STANDS))).toContain(QUIET_SINCE);
    expect(textsOf(tickets.page(), 'td[data-label="Outcome"]')).toEqual([
      expect.stringContaining(QUIET_SINCE),
    ]);
  });

  it('says it beside the phases of each run too', async () => {
    // Arrange
    await tickets.open({
      ...tickets.ticket,
      runs: [
        tickets.runOf('r_2', 'c1', 'active', 'verified', FIVE_HOURS_BEFORE),
      ],
    });

    // Act
    await tickets.press('Show the phases of each run');

    // Assert
    await tickets.latestRecordGiven();
    expect(
      textOf(tickets.controlledBy('Show the phases of each run'))
    ).toContain(QUIET_SINCE);
  });

  it.each<[string, () => Promise<void>, string[]]>([
    [
      'the command to hand it over is shown',
      () => tickets.press('Hand to an agent'),
      [],
    ],
    ['a run is being added', () => tickets.addableShown(), []],
    [
      'a change is on its way',
      async () => {
        await tickets.press('Edit');
        await tickets.press('Save');
      },
      [`POST ${tickets.TICKET}`],
    ],
  ])('asks for nothing while %s', async (_what, begin, waiting) => {
    // Arrange
    await tickets.open(tickets.ticket);
    await begin();

    // Act
    await timePasses(HALF_A_MINUTE);

    // Assert
    expect(tickets.waiting()).toEqual(waiting);
    if (waiting.length > 0) await tickets.refuseAt(tickets.TICKET);
    tickets.shown().server.match(tickets.TICKET);
  });

  it('asks for nothing of its activity either while a dialog of the page is open', async () => {
    // Arrange
    await tickets.open(tickets.ticket);
    await tickets.press('Show the activity');
    await tickets.give(tickets.ACTIVITY, {activity: []});
    await tickets.deleteAsked();

    // Act
    await timePasses(HALF_A_MINUTE);

    // Assert
    expect(tickets.dialogs()).toHaveLength(1);
    expect(tickets.waiting()).toEqual([]);
  });

  it('asks for nothing while a dialog of the page is open', async () => {
    // Arrange
    await tickets.open(tickets.ticket);
    await tickets.deleteAsked();

    // Act
    await timePasses(HALF_A_MINUTE);

    // Assert
    expect(tickets.dialogs()).toHaveLength(1);
    expect(tickets.waiting()).toEqual([]);
  });

  it('goes on showing the ticket where the server cannot be asked, and says so in a status', async () => {
    // Arrange
    await tickets.open(tickets.ticket);
    await timePasses(HALF_A_MINUTE);

    // Act
    await tickets.give(tickets.TICKET, null, tickets.SERVER_FAILED);

    // Assert
    expect(textOf(tickets.page())).toContain('Fix the till');
    expect(tickets.alerts()).toEqual([]);
    expect(tickets.statuses().join(' ')).toContain(NOT_UP_TO_DATE);
  });

  it('keeps its activity up to date with it, where that is shown', async () => {
    // Arrange
    await tickets.open(tickets.ticket);
    await tickets.press('Show the activity');
    await tickets.give(tickets.ACTIVITY, {activity: []});
    await timePasses(HALF_A_MINUTE);
    await tickets.giveTicket(tickets.ticket);

    // Act
    await tickets.give(tickets.ACTIVITY, {
      activity: [
        {
          at: '2026-03-01T12:00:10.000Z',
          who: 'ada@example.com',
          kind: 'ticket-made',
          what: 'T-12',
        },
      ],
    });

    // Assert
    expect(
      textsOf(tickets.page(), 'ol[aria-label="Activity"] li')
    ).toHaveLength(1);
  });
});
