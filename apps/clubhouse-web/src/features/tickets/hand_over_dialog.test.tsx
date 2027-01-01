import axe from 'axe-core';
import {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done} from '../../testing/page.js';
import {buttonSaying, textsOf} from '../../testing/page_parts.js';
import {
  buttonsIn,
  dialog,
  dialogs,
  focusReaches,
  noDialog,
  press,
  statusesIn,
} from '../../testing/ticket_list_fixtures.js';

import {HandOverDialog} from './hand_over_dialog.js';

/** What is run in a checkout to have an agent work on the ticket T-7. */
const COMMAND = 'lilcaddie start feature --ticket T-7';
const NOT_COPIED =
  'The command could not be copied. Select it and copy it yourself.';

let element: HTMLElement;
let root: Root;
let closed: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  closed = vi.fn<() => void>();
  element = document.createElement('div');
  document.body.append(element);
  root = createRoot(element);
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
  act(() => {
    root.unmount();
  });
  element.remove();
});

const show = async (ticket: string | null): Promise<void> =>
  done(() => {
    root.render(
      <HandOverDialog
        ticket={ticket}
        onClose={() => {
          closed();
          root.render(<HandOverDialog ticket={null} onClose={closed} />);
        }}
      />
    );
  });

/** Gives the browser a clipboard, which jsdom has none of, that does this with a text. */
function clipboardThat(writeText: (text: string) => Promise<void>): void {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {writeText},
  });
}

/** Every text put on the clipboard from now on. */
function recordedCopies(): string[] {
  const copies: string[] = [];
  clipboardThat(text => {
    copies.push(text);
    return Promise.resolve();
  });
  return copies;
}

describe('the dialog that says how to hand a ticket to an agent', () => {
  it('is not open where no ticket is handed over', async () => {
    // Arrange
    const ticket = null;

    // Act
    await show(ticket);

    // Assert
    expect(dialogs()).toEqual([]);
  });

  it('opens as one dialog titled and named by the ticket’s key, shown as an identifier', async () => {
    // Arrange
    const ticket = 'T-7';

    // Act
    await show(ticket);

    // Assert
    const title = dialog().querySelector('h2');
    expect(textsOf(dialog(), 'h2')).toEqual(['Hand T-7 to an agent']);
    expect(textsOf(dialog(), 'h2 .font-mono')).toEqual(['T-7']);
    expect(dialog().getAttribute('aria-labelledby')).toBe(title?.id);
  });

  it.each([
    ['T-7', COMMAND],
    ['T-412', 'lilcaddie start feature --ticket T-412'],
  ])(
    'shows for %s the command to run in a checkout, which names that ticket and no other',
    async (ticket, command) => {
      // Arrange
      const asked = ticket;

      // Act
      await show(asked);

      // Assert
      expect(textsOf(dialog(), 'code')).toEqual([command]);
    }
  );

  it('says where the command is run, what lilcaddie reads there, what to add where it cannot, and what happens to the ticket once the run’s first record is received', async () => {
    // Arrange
    const ticket = 'T-7';

    // Act
    await show(ticket);

    // Assert
    expect(textsOf(dialog(), 'p')).toEqual([
      'An agent works in a checkout of one of the project’s repositories, and lilcaddie starts its run there. Run this in that checkout:',
      'lilcaddie reads this ticket’s title and description there, and the agent is given them. Where the checkout is not linked to this server, or its lilcaddie is 0.1.13 or older, add --goal "<what to build>" to the command, with the goal in your own words.',
      'The run names this ticket, so once its first record is received the ticket moves to Agent working and the run is listed on it. For a small change, start the loop “quick” in place of “feature”.',
    ]);
  });

  it('offers to copy the command and to close, by plain buttons, and nothing else to press', async () => {
    // Arrange
    const ticket = 'T-7';

    // Act
    await show(ticket);

    // Assert
    expect(buttonsIn(dialog())).toEqual(['Copy', 'Close', 'Close']);
    expect(
      [...dialog().querySelectorAll('button')].map(found => found.type)
    ).toEqual(['button', 'button', 'button']);
  });

  it('starts with the focus on the button that copies the command', async () => {
    // Arrange
    const ticket = 'T-7';

    // Act
    await show(ticket);

    // Assert
    await focusReaches(() => buttonSaying(dialog(), 'Copy'));
  });

  it('says nothing has happened until something is copied, in a status that is there from the start', async () => {
    // Arrange
    recordedCopies();

    // Act
    await show('T-7');

    // Assert
    expect(statusesIn(dialog())).toEqual([]);
    expect(dialog().querySelectorAll('[role=status]')).toHaveLength(1);
  });

  it('puts the command on the clipboard, says so as a status, and stays open so that it can be read', async () => {
    // Arrange
    const copies = recordedCopies();
    await show('T-7');

    // Act
    await press(dialog(), 'Copy');

    // Assert
    expect(copies).toEqual([COMMAND]);
    expect(statusesIn(dialog())).toEqual(['The command was copied.']);
    expect(closed).not.toHaveBeenCalled();
  });

  it('says that the command could not be copied, and what to do, where the browser refuses to copy it', async () => {
    // Arrange
    clipboardThat(() => Promise.reject(new Error('Not allowed.')));
    await show('T-7');

    // Act
    await press(dialog(), 'Copy');

    // Assert
    expect(statusesIn(dialog())).toEqual([NOT_COPIED]);
  });

  it('says that the command could not be copied where the browser has no way to copy at all, once it is asked to', async () => {
    // Arrange
    await show('T-7');
    await done(() => {
      dialog().querySelector('code')?.click();
    });
    const saidBefore = statusesIn(dialog());

    // Act
    await press(dialog(), 'Copy');

    // Assert
    expect(saidBefore).toEqual([]);
    expect(statusesIn(dialog())).toEqual([NOT_COPIED]);
  });

  it('closes where Close is pressed, copying nothing', async () => {
    // Arrange
    const copies = recordedCopies();
    await show('T-7');

    // Act
    await press(dialog(), 'Close');

    // Assert
    await noDialog();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(copies).toEqual([]);
  });

  it('passes the accessibility check', async () => {
    // Arrange
    await show('T-7');

    // Act
    const report = await axe.run(dialog(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
  });
});
