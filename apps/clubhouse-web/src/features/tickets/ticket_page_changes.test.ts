import {afterEach, describe, expect, it, vi} from 'vitest';

import {choosersIn} from '../../testing/chooser.js';
import {done} from '../../testing/page.js';
import {textOf, textsOf} from '../../testing/page_parts.js';
import {
  addableShown,
  ADMINISTRATOR,
  alerts,
  another,
  ANOTHER,
  anotherOpened,
  ASSIGNEE,
  button,
  buttons,
  chooser,
  choices,
  chosen,
  completed,
  DELETION,
  deleteAsked,
  dialog,
  dialogGone,
  dialogs,
  disabled,
  fact,
  field,
  give,
  giveTicket,
  heading,
  isDisabled,
  isHeadingFocused,
  latestRecordGiven,
  makeAt,
  MEMBER,
  menuItems,
  menuOpened,
  MORE,
  NOT_ASSIGNED_MEANWHILE,
  nothingWaits,
  open,
  openForm,
  OTHER_PROBLEM,
  outOfReach,
  overseerHint,
  page,
  pick,
  press,
  project,
  PROJECT,
  ready,
  refuseAt,
  REFUSED_NOW,
  REMOVAL,
  runsOpened,
  RUNS,
  section,
  sentTo,
  SERVER_FAILED,
  shown,
  STANDS,
  stands,
  STATE,
  statuses,
  ticket,
  TICKET,
  violations,
  visit,
  waiting,
} from '../../testing/ticket_fixtures.js';

const OVERSEER = 'Overseen by';
const ACCEPT = 'Accept as done';
const CONFIRM = 'Delete the ticket';
const PEOPLE_NOT_LOADED = `The people an overseer is chosen from could not be loaded. ${OTHER_PROBLEM}`;
const assigned = {...ticket, assignee: 'grace@example.com'};
const accepted = {...ready, state: 'done', version: 4};

afterEach(nothingWaits);

describe('the overseer of a ticket', () => {
  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a person the ticket’s project names', MEMBER],
  ])(
    'is chosen by %s from the project’s people, "Nobody" first',
    async (_who, session) => {
      // Act
      await open(ticket, project, session);

      // Assert
      expect(await choices(OVERSEER)).toEqual([
        'Nobody',
        'ada@example.com',
        'grace@example.com',
      ]);
      expect(chosen(OVERSEER)).toBe('ada@example.com');
      expect(overseerHint()).toBe('');
      expect(textOf(page())).not.toContain('no longer in the project');
    }
  );

  it('is "Nobody" on a ticket given to nobody', async () => {
    // Act
    await open({...ticket, assignee: null, assigneeInProject: false});

    // Assert
    expect(chosen(OVERSEER)).toBe('Nobody');
    expect(overseerHint()).toBe('');
  });

  it('is still shown as chosen where the project names them no longer, and the chooser is described so', async () => {
    // Act
    await open({
      ...ticket,
      assignee: 'zed@example.com',
      assigneeInProject: false,
    });

    // Assert
    expect(chosen(OVERSEER)).toBe('zed@example.com');
    expect(overseerHint()).toBe('zed@example.com is no longer in the project.');
  });

  it.each([
    [
      'grace@example.com',
      'grace@example.com',
      assigned,
      'The ticket was given to grace@example.com.',
    ],
    [
      'Nobody',
      null,
      {...ticket, assignee: null, assigneeInProject: false},
      'The ticket is given to nobody now.',
    ],
  ])(
    'is saved as soon as %s is chosen, shown at once and said beside the chooser, the chooser keeping the focus and the keyboard’s reach throughout',
    async (choice, email, after, words) => {
      // Arrange
      await open(ticket);
      chooser(OVERSEER).focus();
      const seen: unknown[] = [];
      const look = (): void => {
        seen.push([
          chosen(OVERSEER),
          chooser(OVERSEER).getAttribute('aria-disabled'),
          chooser(OVERSEER).disabled,
          document.activeElement === chooser(OVERSEER),
        ]);
      };

      // Act
      await pick(OVERSEER, choice);
      look();
      const sent = await makeAt(ASSIGNEE);
      look();
      await giveTicket(after);
      look();

      // Assert
      expect(sent).toEqual({email});
      expect(seen).toEqual([
        [choice, 'true', false, true],
        [choice, 'true', false, true],
        [choice, null, false, true],
      ]);
      expect(alerts()).toEqual([]);
      expect(textsOf(section('Details'), '[role=status]')).toEqual([words]);
    }
  );

  it('is what the server gives, where that is not whom was chosen', async () => {
    // Arrange
    await open(ticket);
    await pick(OVERSEER, 'grace@example.com');
    await makeAt(ASSIGNEE);

    // Act
    await giveTicket({...ticket, assignee: null, assigneeInProject: false});

    // Assert
    expect(chosen(OVERSEER)).toBe('Nobody');
  });

  it('is put back where the server refuses, saying why beside the chooser, which keeps the focus', async () => {
    // Arrange
    const reason = 'This project does not name grace@example.com.';
    await open(ticket);
    chooser(OVERSEER).focus();
    await pick(OVERSEER, 'grace@example.com');

    // Act
    await refuseAt(ASSIGNEE, reason);

    // Assert
    expect(alerts()).toEqual([reason]);
    expect(textsOf(section('Details'), '[role=alert]')).toEqual([reason]);
    expect(chosen(OVERSEER)).toBe('ada@example.com');
    expect(document.activeElement).toBe(chooser(OVERSEER));
    expect(isDisabled('Edit')).toBe(false);
  });
});

describe('a choice of overseer made while another change is on its way', () => {
  /** Shows T-12 with a choice put back while a run was being removed. */
  async function choicePutBack(): Promise<void> {
    await open(ticket);
    await press('Remove r_2');
    await pick(OVERSEER, 'grace@example.com');
  }

  it('is put back and not sent, which the page still says once that change was made', async () => {
    // Act
    await choicePutBack();

    // Assert
    expect(waiting()).toEqual([`POST ${REMOVAL}`]);
    expect(chosen(OVERSEER)).toBe('ada@example.com');
    expect(statuses()).toEqual([NOT_ASSIGNED_MEANWHILE]);
    await makeAt(REMOVAL);
    await giveTicket(ticket);
    expect(chosen(OVERSEER)).toBe('ada@example.com');
    expect(textsOf(section('Details'), '[role=status]')).toEqual([
      NOT_ASSIGNED_MEANWHILE,
    ]);
    expect(alerts()).toEqual([]);
  });

  it('is put back too while the ticket is read again after a save', async () => {
    // Arrange
    await openForm();
    await press('Save');
    await makeAt(TICKET);

    // Act
    await pick(OVERSEER, 'grace@example.com');

    // Assert
    expect(waiting()).toEqual([`GET ${TICKET}`]);
    expect(chosen(OVERSEER)).toBe('ada@example.com');
    await giveTicket({...ticket, version: 4});
    expect(chosen(OVERSEER)).toBe('ada@example.com');
    expect(statuses()).toEqual(['T-12 was saved.', NOT_ASSIGNED_MEANWHILE]);
  });

  it('is still said to be put back once the change it waited for is refused', async () => {
    // Arrange
    await choicePutBack();

    // Act
    await refuseAt(REMOVAL);

    // Assert
    expect(alerts()).toEqual([REFUSED_NOW]);
    expect(statuses()).toEqual([NOT_ASSIGNED_MEANWHILE]);
  });

  it.each([
    [
      '"Save" is pressed',
      TICKET,
      async (): Promise<void> => {
        await press('Edit');
        await press('Save');
      },
    ],
    [
      'an overseer is chosen',
      ASSIGNEE,
      async (): Promise<void> => pick(OVERSEER, 'grace@example.com'),
    ],
    [
      'a run is added',
      RUNS,
      async (): Promise<void> => {
        await addableShown();
        await press('Add r_9', dialog());
      },
    ],
    [
      'a run is removed',
      REMOVAL,
      async (): Promise<void> => press('Remove r_2'),
    ],
  ])('is said no longer once %s', async (_change, address, change) => {
    // Arrange
    await choicePutBack();
    await refuseAt(REMOVAL);
    const before = statuses();

    // Act
    await change();

    // Assert
    expect(before).toEqual([NOT_ASSIGNED_MEANWHILE]);
    expect(statuses()).toEqual([]);
    await refuseAt(address);
    expect(statuses()).toEqual([]);
  });

  it('is said nothing of on another ticket', async () => {
    // Arrange
    await choicePutBack();
    await refuseAt(REMOVAL);

    // Act
    await anotherOpened();

    // Assert
    expect(statuses()).toEqual([]);
    expect(alerts()).toEqual([]);
  });
});

describe('the people an overseer is chosen from', () => {
  /** Shows T-12 whose project's people could not be read. */
  async function peopleFailed(): Promise<void> {
    await visit();
    await giveTicket(ticket);
    await give(PROJECT, null, SERVER_FAILED);
  }

  it('are waited for with the overseer shown and no chooser', async () => {
    // Arrange
    await visit();

    // Act
    await giveTicket(ticket);

    // Assert
    expect(choosersIn(page())).toEqual([]);
    expect(fact(OVERSEER)).toBe('ada@example.com');
    await give(PROJECT, project);
    expect(chosen(OVERSEER)).toBe('ada@example.com');
  });

  it('are said to be what could not be loaded, still showing the overseer and what else may be done', async () => {
    // Act
    await peopleFailed();

    // Assert
    expect(alerts()).toEqual([PEOPLE_NOT_LOADED]);
    expect(fact(OVERSEER)).toBe('ada@example.com');
    expect(choosersIn(page())).toEqual([]);
    expect(button('Try again').type).toBe('button');
    expect(isDisabled('Edit')).toBe(false);
  });

  it('are asked for again on "Try again", and the focus then goes to the chooser', async () => {
    // Arrange
    await peopleFailed();

    // Act
    await press('Try again');
    await give(PROJECT, project);

    // Assert
    expect(alerts()).toEqual([]);
    expect(await choices(OVERSEER)).toHaveLength(3);
    expect(buttons()).not.toContain('Try again');
    expect(document.activeElement).toBe(chooser(OVERSEER));
    expect(chooser(OVERSEER).tabIndex).toBe(0);
  });

  it('bring the focus to the chooser too where a second try succeeds after the first had failed', async () => {
    // Arrange
    await peopleFailed();
    await press('Try again');
    await give(PROJECT, null, SERVER_FAILED);

    // Act
    await press('Try again');
    await give(PROJECT, project);

    // Assert
    expect(document.activeElement).toBe(chooser(OVERSEER));
  });

  it('leave the focus in a field somebody went to meanwhile', async () => {
    // Arrange
    await peopleFailed();
    await press('Edit');
    await press('Try again');
    field('Description').focus();

    // Act
    await give(PROJECT, project);

    // Assert
    expect(document.activeElement).toBe(field('Description'));
  });

  it('leave the focus on the heading, where the page’s own "Try again" put it, after a second try for them had failed', async () => {
    // Arrange
    await peopleFailed();
    await press('Try again');
    await give(PROJECT, null, SERVER_FAILED);
    await press('Remove r_2');
    await makeAt(REMOVAL);
    await give(TICKET, null, SERVER_FAILED);
    const offered = buttons();

    // Act
    await press('Try again');
    await giveTicket({...ticket, runs: [completed]});
    await give(PROJECT, project);

    // Assert
    expect(offered).toEqual(['Try again']);
    expect(chosen(OVERSEER)).toBe('ada@example.com');
    expect(isHeadingFocused()).toBe(true);
  });

  it('take no focus on another ticket, after a second try for them had failed on the one before', async () => {
    // Arrange
    await peopleFailed();
    await press('Try again');
    await give(PROJECT, null, SERVER_FAILED);

    // Act
    await anotherOpened();

    // Assert
    expect(chosen(OVERSEER)).toBe('Nobody');
    expect(document.activeElement).not.toBe(chooser(OVERSEER));
  });
});

describe('accepting a ticket as done', () => {
  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a person the ticket’s project names', MEMBER],
  ])(
    'gives it the state done for %s, says so, shows it as done, and moves the focus to the heading',
    async (_who, session) => {
      // Arrange
      await open(ready, project, session);

      // Act
      await press(ACCEPT);
      const sent = await makeAt(STATE);
      await giveTicket(accepted);

      // Assert
      expect(sent).toEqual({state: 'done'});
      expect(statuses()).toEqual(['T-12 was accepted as done.']);
      expect(alerts()).toEqual([]);
      expect(isHeadingFocused()).toBe(true);
      expect(stands()).toEqual(['Done', 'A person accepted the work.']);
      expect(fact('State')).toBe('Done');
      expect(buttons(section(STANDS))).toEqual(['Hand to an agent']);
      await press('Edit');
      expect(chosen('State')).toBe('Done');
      await press('Save');
      expect(await makeAt(TICKET)).toMatchObject({version: 4, state: 'done'});
      await giveTicket({...accepted, version: 5});
    }
  );

  it.each([
    ['open', 'Ready'],
    ['in progress', 'Needs you'],
  ])(
    'shows what the server gives where somebody changed it to "%s" since',
    async (state, column) => {
      // Arrange
      await open(ready);
      await press(ACCEPT);
      await makeAt(STATE);

      // Act
      await giveTicket({...ready, state, title: 'Sell the till', version: 5});

      // Assert
      expect(stands()[0]).toBe(column);
      expect(heading()).toBe('T-12 Sell the till');
      await press('Edit');
      await press('Save');
      expect(await makeAt(TICKET)).toMatchObject({version: 5, state});
      await giveTicket(ready);
    }
  );

  it.each([
    [
      'in the server’s words',
      {reason: 'Somebody deleted this ticket.'},
      {status: 409, statusText: 'Conflict'},
      'Somebody deleted this ticket.',
    ],
    ['where the server failed', null, SERVER_FAILED, OTHER_PROBLEM],
  ])(
    'says beside where it stands that it was not accepted, and why %s, reading nothing again and still offering it',
    async (_kind, body, status, why) => {
      // Arrange
      await open(ready);
      await press(ACCEPT);
      const asked = sentTo(STATE);

      // Act
      await done(() => {
        asked.flush(body, status);
      });

      // Assert
      const says = [`T-12 was not accepted. ${why}`];
      expect(waiting()).toEqual([]);
      expect(alerts()).toEqual(says);
      expect(textsOf(section(STANDS), '[role=alert]')).toEqual(says);
      expect(statuses()).toEqual([]);
      expect(isDisabled(ACCEPT)).toBe(false);
      expect(stands()[0]).toBe('Needs you');
    }
  );

  it('sends one request, however often it is pressed until the ticket has been read again', async () => {
    // Arrange
    await open(ready);
    await press(ACCEPT);

    // Act
    await press(ACCEPT);
    const whileAsked = [isDisabled(ACCEPT), waiting()];
    await makeAt(STATE);
    await press(ACCEPT);
    const whileRead = [isDisabled(ACCEPT), waiting()];
    await giveTicket(accepted);

    // Assert
    expect(whileAsked).toEqual([true, [`POST ${STATE}`]]);
    expect(whileRead).toEqual([true, [`GET ${TICKET}`]]);
    expect(buttons()).not.toContain(ACCEPT);
  });

  it('passes the accessibility check once it is done', async () => {
    // Arrange
    await open(ready);
    await press(ACCEPT);
    await makeAt(STATE);
    await giveTicket(accepted);

    // Act
    const broken = await violations(page());

    // Assert
    expect(broken).toEqual([]);
  });
});

describe('deleting a ticket', () => {
  it('is in a menu for an administrator, which holds nothing else', async () => {
    // Arrange
    await open(ticket);

    // Act
    await menuOpened();

    // Assert
    expect(menuItems().map(textOf)).toEqual(['Delete…']);
    expect(dialogs()).toEqual([]);
  });

  it('is asked about first, in a dialog that names the ticket as an identifier and is described by what would happen', async () => {
    // Arrange
    await open(ticket);

    // Act
    await deleteAsked();

    // Assert
    const described = document.getElementById(
      dialog().getAttribute('aria-describedby') ?? ''
    );
    expect(dialogs().map(each => each.getAttribute('role'))).toEqual([
      'alertdialog',
    ]);
    expect(textsOf(dialog(), 'h2')).toEqual(['Delete ticket T-12?']);
    expect(described === null ? null : textOf(described)).toBe(
      'T-12 will be deleted with its description and its list of runs, and cannot be brought back. The runs themselves are kept.'
    );
    expect(textsOf(dialog(), '.font-mono')).toEqual(['T-12', 'T-12']);
    expect(buttons(dialog())).toEqual(['Cancel', CONFIRM]);
    expect(waiting()).toEqual([]);
    expect(outOfReach(dialog())).toEqual([]);
    expect(await violations(dialog())).toEqual([]);
  });

  it('is done once confirmed, saying nothing in the body, then the Tickets page is shown', async () => {
    // Arrange
    await open(ticket);
    await deleteAsked();

    // Act
    await press(CONFIRM, dialog());
    const sent = await makeAt(DELETION);

    // Assert
    expect(sent).toEqual({});
    await give('/api/tickets', {tickets: [], next: null});
    await give('/api/projects', {projects: [project]});
    expect(window.location.pathname).toBe('/tickets');
    expect(heading()).toBe('Tickets');
    expect(dialogs()).toEqual([]);
  });

  it.each([
    [
      '"Cancel" is pressed',
      async (): Promise<void> => press('Cancel', dialog()),
    ],
    [
      'Escape is pressed',
      async (): Promise<void> =>
        done(() => {
          button('Cancel', dialog()).dispatchEvent(
            new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})
          );
        }),
    ],
  ])(
    'is not done where %s: the focus goes back to the menu’s button, and it can be asked for again',
    async (_kind, decline) => {
      // Arrange
      await open(ticket);
      await deleteAsked();

      // Act
      await decline();
      await dialogGone();

      // Assert
      expect(waiting()).toEqual([]);
      expect(heading()).toBe('T-12 Fix the till');
      expect(alerts()).toEqual([]);
      await vi.waitFor(() => {
        expect(document.activeElement).toBe(button(MORE));
      });
      await deleteAsked();
      expect(buttons(dialog())).toEqual(['Cancel', CONFIRM]);
      expect(waiting()).toEqual([]);
    }
  );

  it('says in the server’s words why it was refused, and stays on the ticket’s page', async () => {
    // Arrange
    const reason = 'Only an administrator may delete a ticket.';
    await open(ticket);
    await deleteAsked();
    await press(CONFIRM, dialog());

    // Act
    await refuseAt(DELETION, reason, {status: 403, statusText: 'Forbidden'});

    // Assert
    expect(alerts()).toEqual([reason]);
    expect(heading()).toBe('T-12 Fix the till');
    expect(disabled()).toEqual([]);
  });

  it('is not asked about while another change is on its way, nor while the ticket is read again after it', async () => {
    // Arrange
    await open(ticket);
    await press('Remove r_2');

    // Act
    await deleteAsked();
    const whileMade = dialogs();
    await makeAt(REMOVAL);
    await done(() => {
      menuItems()[0]?.click();
    });
    const whileRead = [
      menuItems()[0]?.getAttribute('aria-disabled'),
      dialogs(),
    ];
    await giveTicket(ticket);

    // Assert
    expect(whileMade).toEqual([]);
    expect(whileRead).toEqual(['true', []]);
    expect(dialogs()).toEqual([]);
  });

  it('is asked about no longer once the page is left, and deletes neither ticket', async () => {
    // Arrange
    await open(ticket);
    await deleteAsked();

    // Act
    await anotherOpened();

    // Assert
    expect(dialogs()).toEqual([]);
    expect(waiting()).toEqual([]);
    expect(heading()).toBe('T-13 Count the stock');
  });

  it('leaves somebody on the page they went to while the server was deleting', async () => {
    // Arrange
    await open(ticket);
    await deleteAsked();
    await press(CONFIRM, dialog());
    await runsOpened();

    // Act
    await makeAt(DELETION);

    // Assert
    expect(window.location.pathname).toBe('/runs');
    expect(heading()).toBe('Runs');
    expect(waiting()).toEqual([]);
  });
});

/** Each change of the page in its reading view: how it is asked for, and where it goes. */
const CHANGES: ReadonlyArray<
  readonly [string, string, () => Promise<void>, string]
> = [
  [
    'an assignment',
    ASSIGNEE,
    async (): Promise<void> => pick(OVERSEER, 'grace@example.com'),
    'The overseer was changed, but the ticket could not be loaded again.',
  ],
  [
    'an added run',
    RUNS,
    async (): Promise<void> => {
      await addableShown();
      await press('Add r_9', dialog());
    },
    'The run was added, but the ticket could not be loaded again.',
  ],
  [
    'a removed run',
    REMOVAL,
    async (): Promise<void> => press('Remove r_2'),
    'The run was removed, but the ticket could not be loaded again.',
  ],
  [
    'an acceptance',
    STATE,
    async (): Promise<void> => press(ACCEPT),
    'The ticket was accepted as done, but the ticket could not be loaded again.',
  ],
];

/** The changes the server can refuse, a deletion among them. */
const REFUSALS: ReadonlyArray<readonly [string, string, () => Promise<void>]> =
  [
    ...CHANGES.map(([kind, address, ask]) => [kind, address, ask] as const),
    [
      'a deletion',
      DELETION,
      async (): Promise<void> => {
        await deleteAsked();
        await press(CONFIRM, dialog());
      },
    ],
  ];

describe('a change of a ticket', () => {
  it.each(CHANGES)(
    'is said to be made after %s, where only loading the ticket again failed, and the page offers only to try again',
    async (_kind, address, ask, words) => {
      // Arrange
      await open(ready);
      await ask();
      await makeAt(address);
      await dialogGone();

      // Act
      await give(TICKET, null, SERVER_FAILED);

      // Assert
      expect(alerts()).toEqual([words]);
      expect(statuses()).toEqual([]);
      expect(buttons()).toEqual(['Try again']);
    }
  );

  it.each(CHANGES)(
    'holds every other back from %s being asked for until the ticket read again has come',
    async (_kind, address, ask) => {
      // Arrange
      await open(ready);
      const all = ['Edit', ACCEPT, 'Remove r_1', 'Remove r_2'];

      // Act
      await ask();
      const whileMade = [
        disabled(),
        chooser(OVERSEER).getAttribute('aria-disabled'),
        chooser(OVERSEER).disabled,
      ];
      await makeAt(address);
      const whileRead = [
        disabled(),
        chooser(OVERSEER).getAttribute('aria-disabled'),
        chooser(OVERSEER).disabled,
      ];
      await press('Remove r_1');
      await press(ACCEPT);
      await press('Edit');
      const waited = waiting();
      await giveTicket(ready);

      // Assert
      expect(whileMade).toEqual([all, 'true', false]);
      expect(whileRead).toEqual([all, 'true', false]);
      expect(waited).toEqual([`GET ${TICKET}`]);
      expect(disabled()).toEqual([]);
      expect(chooser(OVERSEER).getAttribute('aria-disabled')).toBeNull();
    }
  );

  it('is one at a time even where two are asked for before the page is drawn again', async () => {
    // Arrange
    await open(ready);

    // Act
    await done(() => {
      button('Remove r_1').click();
      button(ACCEPT).click();
    });

    // Assert
    expect(waiting()).toEqual([`POST ${REMOVAL}`]);
    await refuseAt(REMOVAL);
    expect(disabled()).toEqual([]);
  });

  it('can be made again once "Try again" gave the ticket that could not be read after the one before', async () => {
    // Arrange
    await open(ticket);
    await press('Remove r_2');
    await makeAt(REMOVAL);
    await give(TICKET, null, SERVER_FAILED);

    // Act
    await press('Try again');
    await giveTicket({...ticket, runs: [completed]});
    await give(PROJECT, project);

    // Assert
    expect(disabled()).toEqual([]);
    expect(chooser(OVERSEER).getAttribute('aria-disabled')).toBeNull();
    await press('Remove r_1');
    expect(await makeAt(REMOVAL)).toEqual({checkout: 'c2', run: 'r_1'});
    await giveTicket({...ticket, runs: []});
  });

  it.each(REFUSALS)(
    'takes away what was said of %s refused before it',
    async (_kind, address, ask) => {
      // Arrange
      await open(ready);
      await ask();
      await refuseAt(address);
      const before = alerts();

      // Act
      await press('Remove r_1');

      // Assert
      expect(before.map(says => says.endsWith(REFUSED_NOW))).toEqual([true]);
      expect(alerts()).toEqual([]);
      await makeAt(REMOVAL);
      await giveTicket(ready);
      expect(alerts()).toEqual([]);
    }
  );

  it.each(REFUSALS)(
    'is said nothing of on another ticket, where it was %s and was refused',
    async (_kind, address, ask) => {
      // Arrange
      await open(ready);
      await ask();
      await refuseAt(address);

      // Act
      await anotherOpened();

      // Assert
      expect(heading()).toBe('T-13 Count the stock');
      expect(alerts()).toEqual([]);
    }
  );

  it('takes away that the ticket was saved', async () => {
    // Arrange
    await openForm();
    await press('Save');
    await makeAt(TICKET);
    await giveTicket({...ticket, version: 4});
    const before = statuses();

    // Act
    await press('Remove r_2');

    // Assert
    expect(before).toEqual(['T-12 was saved.']);
    expect(statuses()).toEqual([]);
    await refuseAt(REMOVAL);
    expect(statuses()).toEqual([]);
  });

  it.each(CHANGES)(
    'says nothing on another ticket, reads neither again and moves no focus there, where %s is made after it was opened',
    async (_kind, address, ask) => {
      // Arrange
      await open(ready);
      await ask();
      await anotherOpened();
      button('Edit').focus();

      // Act
      await makeAt(address);

      // Assert
      expect(waiting()).toEqual([]);
      expect(alerts()).toEqual([]);
      expect(statuses()).toEqual([]);
      expect(heading()).toBe('T-13 Count the stock');
      expect(document.activeElement).toBe(button('Edit'));
    }
  );

  it('of the ticket before holds back none of another ticket, and ending it frees none of that one’s', async () => {
    // Arrange
    await open(ticket);
    await press('Remove r_2');
    const removal = sentTo(REMOVAL);
    await anotherOpened();
    const onArrival = disabled();
    await press('Remove r_1');

    // Act
    await done(() => {
      removal.flush(null, {status: 204, statusText: 'No Content'});
    });

    // Assert
    expect(onArrival).toEqual([]);
    expect(waiting()).toEqual([`POST ${ANOTHER}/runs/removal`]);
    expect(isDisabled('Edit')).toBe(true);
    await refuseAt(`${ANOTHER}/runs/removal`);
    expect(isDisabled('Edit')).toBe(false);
    expect(alerts()).toEqual([REFUSED_NOW]);
  });

  it('is not said of another ticket that could not be loaded', async () => {
    // Arrange
    await open(ticket);
    await press('Remove r_2');
    await makeAt(REMOVAL);
    await give(TICKET, null, SERVER_FAILED);

    // Act
    await shown().go('/tickets/T-13');
    await give(ANOTHER, null, SERVER_FAILED);

    // Assert
    expect(heading()).toBe('T-13');
    expect(alerts()).toEqual([OTHER_PROBLEM]);
    await press('Try again');
    await give(ANOTHER, {...another, runs: []});
    await latestRecordGiven();
    await give('/api/projects/p_2', {...project, id: 'p_2'});
  });
});
