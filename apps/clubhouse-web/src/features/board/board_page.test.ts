import axe from 'axe-core';
import {afterEach, describe, expect, it} from 'vitest';

import {
  alerts,
  buttonNamed,
  buttonsNamed,
  card,
  cardsIn,
  column,
  columns,
  LIST,
  listed,
  hinges,
  nameOfColumn,
  openBoard,
  openUnlisted,
  OTHER_PROBLEM,
  page,
  paragraphsOf,
  pressed,
  PROJECTS,
  READER,
  recordOf,
  recordsAnswered,
  runOf,
  SERVER_FAILED,
  sign,
  standing,
  statuses,
  stock,
  tickets,
  till,
  titleOf,
} from '../../testing/board_fixtures.js';
import {
  choicesOf,
  choose,
  chooserIn,
  choosersIn,
  opened,
} from '../../testing/chooser.js';
import {done, type OpenPage, settled} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  textOf,
  textsOf,
  typeIn,
} from '../../testing/page_parts.js';
import {isDrawn, windowIs} from '../../testing/window_width.js';

let open: OpenPage;

afterEach(() => {
  open.server.verify();
});

/** The chooser of the project whose tickets are shown. */
function chooser(): HTMLButtonElement {
  const found = chooserIn(page());
  expect(found.getAttribute('aria-label')).toBe('Project');
  return found;
}

/** The field the Board is searched with. */
function search(): HTMLInputElement {
  const found = page().querySelector<HTMLInputElement>(
    'input[type=search][aria-label="Search this board"]'
  );
  if (found === null) throw new Error('The Board has no search field.');
  return found;
}

const searchFor = async (text: string): Promise<void> =>
  done(() => {
    typeIn(search(), text);
  });

/** The counts above the columns, each with its name. */
const counts = (): Array<[string, string]> =>
  [
    ...page().querySelectorAll('dl[aria-label="How the work stands"] > div'),
  ].map(count => [
    textsOf(count, 'dt').join(' '),
    textsOf(count, 'dd').join(' '),
  ]);

/** What each column says beside its heading and its cards' own words, in order: what it holds, and what stands there where it holds none. */
const saidByColumns = (): Array<[string, string[]]> =>
  columns().map(each => [
    nameOfColumn(each),
    [...each.querySelectorAll('p')]
      .filter(found => found.closest('[data-board-card]') === null)
      .map(textOf),
  ]);

/** The count beside each column's name. */
const countsOfColumns = (): Array<[string, string]> =>
  columns().map(each => {
    const heading = each.querySelector('h2');
    return [nameOfColumn(each), textOf(heading?.nextElementSibling ?? each)];
  });

const HOLDS = {
  Ready: 'Written down, and no agent has started on it.',
  'Agent working': 'An agent’s run is under way.',
  'Needs you': 'The work stopped for a person to look.',
  Done: 'A person accepted the work.',
};

describe('the Board', () => {
  it('shows four columns in the order work moves through them, each saying what it holds', async () => {
    // Arrange
    const list = tickets;

    // Act
    open = await openBoard(list);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Board']);
    expect(saidByColumns()).toEqual([
      ['Ready', [HOLDS.Ready]],
      ['Agent working', [HOLDS['Agent working']]],
      ['Needs you', [HOLDS['Needs you']]],
      ['Done', [HOLDS.Done]],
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
      open = await openBoard(list);

      // Assert
      expect(standing().filter(([, cards]) => cards.length > 0)).toEqual([
        [name, ['T-1']],
      ]);
      expect(textOf(card('T-1'))).not.toMatch(
        /Its run|The record of its latest run/
      );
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
      open = await openBoard(list);

      // Assert
      expect(standing().filter(([, cards]) => cards.length > 0)).toEqual([
        ['Needs you', ['T-1']],
      ]);
      expect(paragraphsOf('T-1')[0]).toBe(why);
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
    open = await openBoard({tickets: [overseen, stock], next: null});

    // Assert
    expect(
      [...card('T-12').querySelectorAll('a')].map(link => [
        textOf(link),
        link.getAttribute('href'),
      ])
    ).toEqual([['T-12', '/tickets/T-12']]);
    expect(textsOf(card('T-12'), '[title="Shop"]')).toEqual(['Shop']);
    expect(textOf(titleOf('T-12'))).toBe('Fix the till');
    expect(paragraphsOf('T-12')).toEqual([
      'active verified',
      'feature in acme/shop',
      'Overseen by: ada@example.com',
    ]);
    expect(paragraphsOf('T-7')).toEqual(['No run yet.', 'Overseen by: Nobody']);
  });

  it('says "no longer in the project" after the address of an overseer the ticket’s project no longer names', async () => {
    // Arrange
    const former = {
      ...stock,
      assignee: 'linus@example.com',
      assigneeInProject: false,
    };

    // Act
    open = await openBoard({tickets: [former], next: null});

    // Assert
    expect(paragraphsOf('T-7')).toContain(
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
    open = await openBoard(list);

    // Assert
    expect(countsOfColumns()).toEqual([
      ['Ready', '2'],
      ['Agent working', '1'],
      ['Needs you', '0'],
      ['Done', '1'],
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
    open = await openBoard(list);

    // Assert
    expect(counts()).toEqual([
      ['Agents at work', '1'],
      ['Waiting for you', '2'],
      ['Done and verified', '1 of 3'],
    ]);
  });

  it('says in each column that holds no ticket what belongs there', async () => {
    // Arrange
    const none = {tickets: [], next: null};

    // Act
    open = await openBoard(none);

    // Assert
    expect(saidByColumns()).toEqual([
      ['Ready', [HOLDS.Ready, 'Nothing is waiting to be started.']],
      [
        'Agent working',
        [
          HOLDS['Agent working'],
          'No agent is at work. Hand a ticket from Ready to an agent.',
        ],
      ],
      ['Needs you', [HOLDS['Needs you'], 'Nothing waits for you.']],
      ['Done', [HOLDS.Done, 'Nothing has been accepted yet.']],
    ]);
  });

  it('says that no ticket has been made yet, and how to make the first, where the list is empty', async () => {
    // Arrange
    const none = {tickets: [], next: null};

    // Act
    open = await openBoard(none);

    // Assert
    expect(textsOf(page(), 'p')).toContain(
      'No ticket has been made yet. A ticket is the brief an agent works from: make the first one with New ticket.'
    );
  });

  it('tells the reader of an empty list of no button that is not there', async () => {
    // Arrange
    const none = {tickets: [], next: null};

    // Act
    open = await openBoard(none, {session: READER, projects: null});

    // Assert
    expect(textsOf(page(), 'p')).toContain(
      'No ticket has been made yet. A ticket is the brief an agent works from.'
    );
  });

  it('titles the browser’s tab "Board – Clubhouse"', async () => {
    // Arrange
    const list = tickets;

    // Act
    open = await openBoard(list, {session: READER, projects: null});

    // Assert
    expect(document.title).toBe('Board – Clubhouse');
  });

  it('shows a title that holds markup as the characters written, making no element of it', async () => {
    // Arrange
    const written = '<img src=x onerror=alert(1)>';
    const list = {tickets: [listed('T-1', written, 'open')], next: null};

    // Act
    open = await openBoard(list);

    // Assert
    expect(textOf(titleOf('T-1'))).toBe(written);
    expect(page().querySelectorAll('img, script')).toHaveLength(0);
  });

  it('explains under Help what each column holds, what the bar on a card says, and the keys', async () => {
    // Arrange
    open = await openBoard(tickets);
    const help = buttonSaying(page(), 'Help');
    const explanation = document.getElementById(
      help.getAttribute('aria-controls') ?? ''
    );
    const hiddenBefore = explanation?.hidden;

    // Act
    await pressed(help);

    // Assert
    expect(hiddenBefore).toBe(true);
    expect(explanation?.hidden).toBe(false);
    const explained = explanation === null ? [] : textsOf(explanation, 'p');
    expect(explained).toHaveLength(4);
    expect(explained[1]).toContain('Ready holds tickets nobody has started.');
    expect(explained[2]).toContain(
      'The bar on a card has a part for each phase its run has entered'
    );
    expect(explained[3]).toBe(
      'Keys: / goes to the search, C makes a ticket, the arrow keys go from card to card, Enter opens the card’s ticket at the side and M opens its Move menu. Dragging a card to another column moves it too.'
    );
  });

  it('can be used by keyboard and passes the accessibility check, with cards in every column and the bar of a run shown', async () => {
    // Arrange
    open = await openBoard(tickets, {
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
    expect(
      textsOf(page(), 'p').filter(says => says.startsWith('Phase'))
    ).toEqual(['Phase 2, build: under way.', 'Phase 2, build: under way.']);
    expect(
      controls
        .map(control => control.tagName)
        .filter(tag => tag !== 'A' && tag !== 'BUTTON')
    ).toEqual(['INPUT']);
    expect(controls).toContain(chooser());
    expect(controls.filter(control => control.tabIndex < 0)).toEqual([]);
  });
});

describe('the phases on the cards of the Board', () => {
  it('are a bar with a part for each phase its run has entered, each saying its phase and standing in words', async () => {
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
    open = await openBoard({tickets: [till], next: null}, {record});

    // Assert
    expect(
      textsOf(card('T-12'), 'ol[aria-label="Phases so far"] > li')
    ).toEqual(['plan: passed', 'build: failed', 'verify: under way']);
  });

  it('say under the bar which phase its run is in, how many it has entered, and how the latest stands', async () => {
    // Arrange
    const record = recordOf([
      {name: 'plan', checks: [{name: 'doc-complete', passed: true}]},
      {name: 'build', checks: []},
    ]);

    // Act
    open = await openBoard({tickets: [till], next: null}, {record});

    // Assert
    expect(paragraphsOf('T-12')).toContain('Phase 2, build: under way.');
  });

  it('are read for the latest run of each card in Agent working and in Needs you, and of none in Ready or Done', async () => {
    // Arrange
    const started = listed(
      'T-8',
      'Sweep the yard',
      'open',
      runOf('r_8', 'aborted')
    );
    open = await openUnlisted();

    // Act
    await open.answer(LIST, {
      tickets: [till, started, hinges, sign],
      next: null,
    });

    // Assert
    const asked = await recordsAnswered(open.server);
    expect(asked.toSorted()).toEqual([
      '/api/checkouts/c_1/runs/r_12',
      '/api/checkouts/c_1/runs/r_5',
    ]);
  });

  it('are read for the newest 24 cards whose work is under way or waits, and shown on no other', async () => {
    // Arrange
    const atWork = Array.from({length: 25}, (_, index) =>
      listed(
        `T-${100 - index}`,
        `Shelf ${100 - index}`,
        'in progress',
        runOf(`r_${100 - index}`, 'active')
      )
    );
    open = await openUnlisted();

    // Act
    await open.answer(LIST, {tickets: atWork, next: null});

    // Assert
    const asked = await recordsAnswered(
      open.server,
      recordOf([{name: 'plan', checks: []}])
    );
    expect(asked).toHaveLength(24);
    expect(asked).not.toContain('/api/checkouts/c_1/runs/r_76');
    expect(paragraphsOf('T-77')).toContain('Phase 1, plan: under way.');
    expect(paragraphsOf('T-76')).toEqual([
      'active verified',
      'feature in acme/shop',
      'Overseen by: Nobody',
    ]);
  });

  it('are left out where the record of the run cannot be read', async () => {
    // Arrange
    open = await openUnlisted();
    await open.answer(LIST, {tickets: [till], next: null});

    // Act
    await open.answer('/api/checkouts/c_1/runs/r_12', null, SERVER_FAILED);

    // Assert
    expect(cardsIn('Agent working')).toEqual(['T-12']);
    expect(card('T-12').querySelectorAll('ol')).toHaveLength(0);
    expect(alerts()).toEqual([]);
  });
});

describe('who looks at the Board', () => {
  it('as the reader sees the cards and nothing that changes a ticket: no Move, no Accept, no Hand to an agent, no New ticket and no chooser of projects', async () => {
    // Arrange
    const session = READER;

    // Act
    open = await openBoard(tickets, {session, projects: null});

    // Assert
    expect(standing()).toEqual([
      ['Ready', ['T-7']],
      ['Agent working', ['T-12']],
      ['Needs you', ['T-5']],
      ['Done', ['T-3']],
    ]);
    // The titles open their tickets to be read; nothing else on a card is a button.
    expect(columns().flatMap(buttonsNamed)).toEqual([
      'Count the stock',
      'Fix the till',
      'Oil the hinges',
      'Paint the sign',
    ]);
    expect(buttonsNamed(page())).not.toContain('New ticket');
    expect(choosersIn(page())).toEqual([]);
  });

  it('as the reader has the server asked for no projects', async () => {
    // Arrange
    const session = READER;

    // Act
    open = await openBoard(tickets, {session, projects: null});

    // Assert
    await settled();
    open.server.expectNone({method: 'GET', url: PROJECTS});
    expect(cardsIn('Ready')).toEqual(['T-7']);
  });

  it('as a person no project names sees the cards with Move, and no New ticket and no chooser of projects', async () => {
    // Arrange
    const session = {
      way: 'company',
      caller: {role: 'member', name: 'Ada Lovelace', account: false},
    };

    // Act
    open = await openBoard(
      {tickets: [stock], next: null},
      {session, projects: {projects: []}}
    );

    // Assert
    expect(columns().flatMap(buttonsNamed)).toEqual([
      'Move T-7',
      'Count the stock',
      'Hand to an agent: T-7',
    ]);
    expect(buttonsNamed(page())).not.toContain('New ticket');
    expect(choosersIn(page())).toEqual([]);
  });
});

describe('the search of the Board', () => {
  it.each([
    ['its title', 'stock', ['T-7']],
    ['its title, whatever the case of the letters', 'COUNT THE', ['T-7']],
    ['its key', 't-12', ['T-12']],
    ['a part of its key', 'T-', ['T-7', 'T-12', 'T-5', 'T-3']],
  ])(
    'shows the cards alone whose ticket it finds by %s',
    async (_by, sought, found) => {
      // Arrange
      open = await openBoard(tickets);

      // Act
      await searchFor(sought);

      // Assert
      await recordsAnswered(open.server);
      expect(standing().flatMap(([, cards]) => cards)).toEqual(found);
    }
  );

  it('says "No ticket found here." in a column it leaves no card in, and what belongs there again once it is emptied', async () => {
    // Arrange
    open = await openBoard({tickets: [stock, sign], next: null});

    // Act
    await searchFor('stock');

    // Assert
    const saidWhileSearching = saidByColumns().map(([, says]) => says.slice(1));
    await searchFor('');
    expect(saidWhileSearching).toEqual([
      [],
      ['No ticket found here.'],
      ['No ticket found here.'],
      ['No ticket found here.'],
    ]);
    expect(saidByColumns().map(([, says]) => says.slice(1))).toEqual([
      [],
      ['No agent is at work. Hand a ticket from Ready to an agent.'],
      ['Nothing waits for you.'],
      [],
    ]);
  });

  it('leaves the counts above the columns those of every ticket read', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await searchFor('stock');

    // Assert
    expect(counts().map(([, count]) => count)).toEqual(['1', '1', '1 of 1']);
    expect(countsOfColumns().map(([, count]) => count)).toEqual([
      '1',
      '0',
      '0',
      '0',
    ]);
  });
});

describe('the project of the Board', () => {
  it('is chosen among every project and each project by name, and is every project at first', async () => {
    // Arrange
    const list = tickets;

    // Act
    open = await openBoard(list);

    // Assert
    expect(await choicesOf(chooser())).toEqual([
      'Every project',
      'Shop',
      'Tools',
    ]);
    expect(textOf(chooser())).toBe('Every project');
  });

  it('passes the accessibility check with its list open, which stands in the page’s main part with the choice made marked', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    const choices = await opened(chooser());

    // Assert
    const report = await axe.run('main', {
      rules: {'color-contrast': {enabled: false}},
    });
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(choices.every(each => each.closest('main') !== null)).toBe(true);
    expect(choices.map(each => each.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'false',
    ]);
  });

  it('is put in the address once chosen, and the server is asked for that project’s tickets alone', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await choose(chooser(), 'Tools');

    // Assert
    await open.answer('/api/tickets?project=p_2', {
      tickets: [
        {
          ...listed('T-9', 'Sharpen the saw', 'open'),
          project: {id: 'p_2', name: 'Tools'},
        },
      ],
      next: null,
    });
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      '/board?project=p_2'
    );
    expect(standing().flatMap(([, cards]) => cards)).toEqual(['T-9']);
  });

  it('is taken out of the address and every ticket asked for where "Every project" is chosen', async () => {
    // Arrange
    open = await openBoard(
      {tickets: [], next: null},
      {path: '/board?project=p_2', address: '/api/tickets?project=p_2'}
    );
    const chosenAtFirst = textOf(chooser());

    // Act
    await choose(chooser(), 'Every project');

    // Assert
    await open.answer(LIST, {tickets: [stock], next: null});
    expect(chosenAtFirst).toBe('Tools');
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      '/board'
    );
    expect(cardsIn('Ready')).toEqual(['T-7']);
  });

  it.each([
    ['/board', LIST, '/tickets'],
    ['/board?project=p_2', '/api/tickets?project=p_2', '/tickets?project=p_2'],
  ])(
    'is kept by "See as a list", which leads from %s to the Tickets page',
    async (path, address, leadsTo) => {
      // Arrange
      const none = {tickets: [], next: null};

      // Act
      open = await openBoard(none, {path, address});

      // Assert
      expect(
        [...page().querySelectorAll('a')]
          .filter(link => textOf(link) === 'See as a list')
          .map(link => link.getAttribute('href'))
      ).toEqual([leadsTo]);
    }
  );
});

describe('the list the Board reads', () => {
  it('is read page after page, each from the place the server gave, and every ticket read is shown', async () => {
    // Arrange
    open = await openUnlisted();

    // Act
    await open.answer(LIST, {
      tickets: [listed('T-9', 'Sweep', 'open')],
      next: 'p2',
    });
    await open.answer('/api/tickets?after=p2', {
      tickets: [listed('T-8', 'Mop', 'open')],
      next: 'p3',
    });
    await open.answer('/api/tickets?after=p3', {
      tickets: [listed('T-7', 'Dust', 'done')],
      next: null,
    });

    // Assert
    expect(standing()).toEqual([
      ['Ready', ['T-9', 'T-8']],
      ['Agent working', []],
      ['Needs you', []],
      ['Done', ['T-7']],
    ]);
    expect(textOf(page())).not.toContain('The Board shows the newest');
  });

  it('is read for one project by the project and the place the server gave', async () => {
    // Arrange
    open = await openUnlisted({path: '/board?project=p_1'});

    // Act
    await open.answer('/api/tickets?project=p_1', {
      tickets: [listed('T-9', 'Sweep', 'open')],
      next: 'p2',
    });

    // Assert
    await open.answer('/api/tickets?project=p_1&after=p2', {
      tickets: [listed('T-8', 'Mop', 'open')],
      next: null,
    });
    expect(cardsIn('Ready')).toEqual(['T-9', 'T-8']);
  });

  it('is five pages at most, and then the Board says that it shows the newest tickets alone and links to where the older ones are', async () => {
    // Arrange
    open = await openUnlisted();
    await open.answer(LIST, {
      tickets: [listed('T-9', 'Sweep', 'open')],
      next: 'p2',
    });

    // Act
    for (const [key, after, next] of [
      ['T-8', 'p2', 'p3'],
      ['T-7', 'p3', 'p4'],
      ['T-6', 'p4', 'p5'],
      ['T-5', 'p5', 'p6'],
    ] as const) {
      await open.answer(`/api/tickets?after=${after}`, {
        tickets: [listed(key, 'Sweep', 'open')],
        next,
      });
    }

    // Assert
    open.server.expectNone('/api/tickets?after=p6');
    expect(cardsIn('Ready')).toEqual(['T-9', 'T-8', 'T-7', 'T-6', 'T-5']);
    expect(textsOf(page(), 'p')).toContain(
      'The Board shows the newest 5 tickets. Older ones are on the Tickets page.'
    );
    expect(textsOf(page(), 'p > a[href="/tickets"]')).toEqual(['Tickets page']);
  });

  it('is said to be loading, as a status, until it has come', async () => {
    // Arrange
    open = await openUnlisted({session: READER, projects: null});
    const headingMeanwhile = textsOf(page(), 'h1');
    const saidMeanwhile = statuses();

    // Act
    await open.answer(LIST, {tickets: [stock], next: null});

    // Assert
    expect(headingMeanwhile).toEqual(['Board']);
    expect(saidMeanwhile).toEqual(['Loading the board…']);
    expect(statuses()).toEqual([]);
  });

  it('leaves, where it could not be loaded, no column but why and an offer to try again', async () => {
    // Arrange
    open = await openUnlisted();

    // Act
    await open.answer(LIST, null, SERVER_FAILED);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Board']);
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(buttonSaying(page(), 'Try again').type).toBe('button');
    expect(columns()).toEqual([]);
  });

  it('is refused in the server’s words', async () => {
    // Arrange
    const reason = 'No project is named p_9.';
    open = await openUnlisted({path: '/board?project=p_9'});

    // Act
    await open.answer(
      '/api/tickets?project=p_9',
      {reason},
      {status: 404, statusText: 'Not Found'}
    );

    // Assert
    expect(alerts()).toEqual([reason]);
  });

  it('could not be loaded where a later page of it fails, and no ticket of the pages before is shown', async () => {
    // Arrange
    open = await openUnlisted();
    await open.answer(LIST, {tickets: [stock], next: 'p2'});

    // Act
    await open.answer('/api/tickets?after=p2', null, SERVER_FAILED);

    // Assert
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    expect(columns()).toEqual([]);
  });

  it('is asked for again on "Try again", and once it has come the focus is on the page’s heading', async () => {
    // Arrange
    open = await openUnlisted();
    await open.answer(LIST, null, SERVER_FAILED);
    buttonSaying(page(), 'Try again').focus();

    // Act
    await pressed(buttonSaying(page(), 'Try again'));

    // Assert
    await open.answer(LIST, {tickets: [stock], next: null});
    expect(alerts()).toEqual([]);
    expect(cardsIn('Ready')).toEqual(['T-7']);
    expect(buttonsNamed(page())).not.toContain('Try again');
    expect(document.activeElement).toBe(page().querySelector('h1'));
  });
});

describe('the Board in a narrow window', () => {
  const drawnColumns = (): string[] =>
    columns().filter(isDrawn).map(nameOfColumn);

  /** The buttons that choose the column shown, each with whether it is the one chosen. */
  const choices = (): Array<[string, string | null]> =>
    [...page().querySelectorAll('[role=group][aria-label=Column] button')].map(
      each => [textOf(each), each.getAttribute('aria-pressed')]
    );

  it.each([
    ['Needs you where a ticket waits there', tickets, 'Needs you'],
    [
      'Ready where none waits for a person',
      {tickets: [stock, till], next: null},
      'Ready',
    ],
  ])('shows one column, at first %s', async (_which, list, name) => {
    // Arrange
    windowIs('narrow');

    // Act
    open = await openBoard(list);

    // Assert
    expect(drawnColumns()).toEqual([name]);
  });

  it('offers each column with the count of its cards, and shows the one chosen alone', async () => {
    // Arrange
    windowIs('narrow');
    open = await openBoard(tickets);

    // Act
    await pressed(buttonNamed(page(), 'Done1'));

    // Assert
    expect(choices()).toEqual([
      ['Ready1', 'false'],
      ['Agent working1', 'false'],
      ['Needs you1', 'false'],
      ['Done1', 'true'],
    ]);
    expect(drawnColumns()).toEqual(['Done']);
    expect(isDrawn(column('Done'))).toBe(true);
  });
});
