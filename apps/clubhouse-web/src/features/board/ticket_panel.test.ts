import axe from 'axe-core';
import {afterEach, describe, expect, it, vi} from 'vitest';

import {
  buttonNamed,
  buttonsNamed,
  cardsIn,
  changesAsked,
  dialogs,
  dialogShown,
  hingesLookedAt,
  lookedAt,
  NO_CONTENT,
  openBoard,
  OTHER_PROBLEM,
  pressed,
  READER,
  runOf,
  SERVER_FAILED,
  ticketOf,
  tickets,
  titleOf,
} from '../../testing/board_fixtures.js';
import {done, type OpenPage} from '../../testing/page.js';
import {
  buttonSaying,
  controlsIn,
  textOf,
  textsOf,
} from '../../testing/page_parts.js';

let open: OpenPage;

afterEach(() => {
  open.server.verify();
});

/** The link in the panel that says `text`. */
function linkSaying(panel: HTMLElement, text: string): HTMLAnchorElement {
  const found = [...panel.querySelectorAll('a')].find(
    each => textOf(each) === text
  );
  if (found === undefined) throw new Error(`No link says "${text}".`);
  return found;
}

describe('a ticket at the side of the Board', () => {
  it('is shown on its card’s title: where it stands, what is written on it, its latest run and who oversees it', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    const panel = await hingesLookedAt(open, [
      runOf('r_5', 'completed'),
      runOf('r_4', 'failed'),
    ]);

    // Assert
    expect(textsOf(panel, 'h2')).toEqual(['T-5 Oil the hinges']);
    expect(textOf(panel)).toContain(
      'Needs youIts run completed. Look at what it did, then accept it as done or send it back.'
    );
    expect(textsOf(panel, 'h3')).toEqual(['Description', 'Latest run']);
    expect(textsOf(panel, 'blockquote')).toEqual(['It squeaks.']);
    expect(textsOf(panel, 'section a')).toEqual(['r_5']);
    expect(linkSaying(panel, 'r_5').getAttribute('href')).toBe(
      '/checkouts/c_1/runs/r_5'
    );
    expect(textsOf(panel, 'p')).toContain('Phase 1, plan: passed.');
    expect(textsOf(panel, 'p')).toContain(
      '1 earlier run is on the ticket’s page.'
    );
    expect(textsOf(panel, 'dt')).toEqual([
      'Project',
      'Overseen by',
      'Last changed',
    ]);
    expect(textsOf(panel, 'dd').slice(0, 2)).toEqual([
      'Shop',
      'ada@example.com',
    ]);
    expect(textsOf(panel, 'footer a')).toEqual(['Open the ticket']);
  });

  it('is named by its key and its title to assistive technology', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    const panel = await hingesLookedAt(open);

    // Assert
    const heading = panel.querySelector('h2');
    expect(panel.getAttribute('aria-labelledby')).toBe(heading?.id);
  });

  it('says that it has no description and that no run works on it, where that is so', async () => {
    // Arrange
    open = await openBoard(tickets);
    const panel = await lookedAt('T-7');

    // Act
    await open.answer('/api/tickets/T-7', {
      ...ticketOf('T-7', 'Count the stock', 'open', []),
      description: '',
      assignee: null,
      assigneeInProject: false,
    });

    // Assert
    expect(textsOf(panel, 'section > p')).toEqual([
      'This ticket has no description.',
      'No runs work on this ticket yet.',
    ]);
    expect(textsOf(panel, 'dd')[1]).toBe('Nobody');
  });

  it('is said to be loading, as a status, with its key and title shown at once', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    const panel = await lookedAt('T-7');

    // Assert
    expect(textsOf(panel, '[role=status]')).toEqual(['Loading the ticket…']);
    expect(textsOf(panel, 'h2')).toEqual(['T-7 Count the stock']);
    await open.answer(
      '/api/tickets/T-7',
      ticketOf('T-7', 'Count the stock', 'open', [])
    );
    expect(textsOf(panel, '[role=status]')).toEqual([]);
  });

  it('is accepted on "Accept as done", which closes it and shows the card in Done with the focus on it', async () => {
    // Arrange
    open = await openBoard(tickets);
    const panel = await hingesLookedAt(open);

    // Act
    await pressed(buttonSaying(panel, 'Accept as done'));

    // Assert
    const asked = open.server.expectOne({
      method: 'POST',
      url: '/api/tickets/T-5/state',
    });
    expect(asked.body).toEqual({state: 'done'});
    await done(() => {
      asked.flush(null, NO_CONTENT);
    });
    expect(dialogs()).toEqual([]);
    expect(cardsIn('Done')).toEqual(['T-5', 'T-3']);
    expect(document.activeElement).toBe(titleOf('T-5'));
  });

  it('gives way on "Hand to an agent", where it is in Ready, to the dialog with the command that names it, from which the focus goes back to the card', async () => {
    // Arrange
    open = await openBoard(tickets);
    const panel = await lookedAt('T-7');
    await open.answer(
      '/api/tickets/T-7',
      ticketOf('T-7', 'Count the stock', 'open', [])
    );

    // Act
    await pressed(buttonSaying(panel, 'Hand to an agent'));

    // Assert
    const handing = dialogShown();
    expect(textsOf(handing, 'h2')).toEqual(['Hand T-7 to an agent']);
    expect(changesAsked(open.server)).toEqual([]);
    await pressed(buttonSaying(handing, 'Close'));
    expect(dialogs()).toEqual([]);
    expect(document.activeElement).toBe(titleOf('T-7'));
  });

  it('opens on a press anywhere on the card beside its controls, and gives the focus back to the card’s title', async () => {
    // Arrange
    open = await openBoard(tickets);
    const title = titleOf('T-7');

    // Act
    await done(() => {
      title.closest('li')?.click();
    });

    // Assert
    const panel = dialogShown();
    expect(textsOf(panel, 'h2')).toEqual(['T-7 Count the stock']);
    await open.answer(
      '/api/tickets/T-7',
      ticketOf('T-7', 'Count the stock', 'open', [])
    );
    await pressed(buttonNamed(panel, 'Close'));
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(title);
    });
  });

  it('stays shut where a control of the card is pressed', async () => {
    // Arrange
    open = await openBoard(tickets);

    // Act
    await pressed(buttonNamed(document, 'Move T-7'));

    // Assert
    expect(dialogs()).toEqual([]);
  });

  it('closes on "Close", asking the server for nothing more, with the focus back on the card’s title', async () => {
    // Arrange
    open = await openBoard(tickets);
    const panel = await hingesLookedAt(open);

    // Act
    await pressed(buttonNamed(panel, 'Close'));

    // Assert
    expect(dialogs()).toEqual([]);
    expect(changesAsked(open.server)).toEqual([]);
    expect(document.activeElement).toBe(titleOf('T-5'));
  });

  it('leads from "Open the ticket" to the ticket’s page, closing the panel', async () => {
    // Arrange
    open = await openBoard(tickets);
    const panel = await hingesLookedAt(open);

    // Act
    await done(() => {
      linkSaying(panel, 'Open the ticket').click();
    });

    // Assert
    expect(window.location.pathname).toBe('/tickets/T-5');
    expect(dialogs()).toEqual([]);
    // The ticket's own page asks for the ticket and what belongs to it, which its own tests answer.
    expect(open.server.requests()).toContain('GET /api/tickets/T-5');
    for (const each of open.server.requests()) {
      open.server.match(each.slice('GET '.length));
    }
  });

  it('shows the reader nothing that changes the ticket', async () => {
    // Arrange
    open = await openBoard(tickets, {session: READER, projects: null});

    // Act
    const panel = await hingesLookedAt(open);

    // Assert
    expect(new Set(buttonsNamed(panel))).toEqual(new Set(['Close']));
  });

  it('says why it could not be loaded, and is asked for again on "Try again", with the focus on the panel’s title', async () => {
    // Arrange
    open = await openBoard(tickets);
    const panel = await lookedAt('T-5');
    await open.answer('/api/tickets/T-5', null, SERVER_FAILED);
    const saidBefore = textsOf(panel, '[role=alert]');
    const offeredBefore = buttonsNamed(panel);
    buttonSaying(panel, 'Try again').focus();

    // Act
    await pressed(buttonSaying(panel, 'Try again'));

    // Assert
    await open.answer(
      '/api/tickets/T-5',
      ticketOf('T-5', 'Oil the hinges', 'in progress', [])
    );
    expect(saidBefore).toEqual([OTHER_PROBLEM]);
    expect(offeredBefore).toEqual(['Try again', 'Close']);
    expect(textsOf(panel, '[role=alert]')).toEqual([]);
    expect(textsOf(panel, 'blockquote')).toEqual(['It squeaks.']);
    expect(document.activeElement).toBe(panel.querySelector('h2'));
  });

  it('can be used by keyboard and passes the accessibility check', async () => {
    // Arrange
    open = await openBoard(tickets);
    const panel = await hingesLookedAt(open);

    // Act
    const report = await axe.run(panel, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(controlsIn(panel).filter(control => control.tabIndex < 0)).toEqual(
      []
    );
  });
});
