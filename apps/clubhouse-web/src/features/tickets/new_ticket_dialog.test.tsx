import axe from 'axe-core';
import {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ClubhouseApi} from '../../api/clubhouse_api.js';
import {CLUBHOUSE} from '../../hooks/clubhouse.js';
import {Router} from '../../routing/router.js';
import {choicesOf, choose, chooserIn} from '../../testing/chooser.js';
import {done} from '../../testing/page.js';
import {
  pressableIn,
  buttonSaying,
  descriptionOf,
  fieldLabelled,
  textOf,
  textsOf,
  typeInto,
} from '../../testing/page_parts.js';
import {type Asking, StandInServer} from '../../testing/server.js';
import {
  alertsIn,
  buttonsIn,
  dialog,
  focusReaches,
  MAKING,
  noDialog,
  OTHER_PROBLEM,
  press,
  SERVER_FAILED,
} from '../../testing/ticket_list_fixtures.js';

import {NewTicketDialog} from './new_ticket_dialog.js';

const NOT_A_TITLE =
  'A title has 1 to 200 characters, on one line, and none that does not show.';
const NOT_A_DESCRIPTION =
  'A description has at most 10,000 characters, and none that does not show but a line break or a tab.';

/** One character outside the basic plane: one code point, which JavaScript holds as two units. */
const FACE = '\u{1F600}';

/** The two projects a ticket can be made in. */
const OFFERED = [
  {id: 'p_1', name: 'Shop'},
  {id: 'p_2', name: 'Tools'},
];

let element: HTMLElement;
let root: Root;
let server: StandInServer;
let clubhouse: {readonly api: ClubhouseApi; readonly router: Router};
let closed: ReturnType<typeof vi.fn<() => void>>;
let made: ReturnType<typeof vi.fn<(key: string) => void>>;

beforeEach(() => {
  server = new StandInServer(() => null);
  clubhouse = {
    api: new ClubhouseApi(() => undefined),
    router: new Router(() => true),
  };
  closed = vi.fn<() => void>();
  made = vi.fn<(key: string) => void>();
  element = document.createElement('div');
  document.body.append(element);
  root = createRoot(element);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  element.remove();
  server.verify();
});

function draw(open: boolean, chosen: string | undefined): void {
  root.render(
    <CLUBHOUSE value={clubhouse}>
      <NewTicketDialog
        open={open}
        projects={OFFERED}
        chosen={chosen}
        onClose={() => {
          closed();
          draw(false, chosen);
        }}
        onMade={key => {
          made(key);
        }}
      />
    </CLUBHOUSE>
  );
}

/** Opens the dialog over the two projects, on the one `chosen` names, and gives it once it is drawn. */
async function shown(chosen?: string): Promise<HTMLElement> {
  await done(() => {
    draw(true, chosen);
  });
  return dialog();
}

const type = async (name: string, text: string): Promise<void> =>
  done(() => {
    typeInto(dialog(), name, text);
  });

const make = async (): Promise<void> => press(dialog(), 'Make the ticket');

const answer = async (
  asked: Asking,
  ...given: Parameters<Asking['flush']>
): Promise<void> =>
  done(() => {
    asked.flush(...given);
  });

function description(): HTMLTextAreaElement {
  const found = dialog().querySelector('textarea');
  if (found === null) throw new Error('No description is taken.');
  return found;
}

const title = (): HTMLInputElement => fieldLabelled(dialog(), 'Title');
const project = (): HTMLButtonElement => chooserIn(dialog());

describe('the dialog that makes a ticket', () => {
  it('opens as one dialog titled "New ticket" that takes a project, a title and a description, and says what to write', async () => {
    // Arrange
    const chosen = undefined;

    // Act
    const asking = await shown(chosen);

    // Assert
    expect(textsOf(asking, 'h2')).toEqual(['New ticket']);
    expect(textsOf(asking, 'label')).toEqual([
      'Project',
      'Title',
      'Description',
    ]);
    expect(textsOf(asking, 'p')).toEqual([
      'Write what is wanted as you would brief a colleague: an agent works from the title and the description.',
    ]);
    expect([title().value, description().value]).toEqual(['', '']);
  });

  it('starts with the focus in the title', async () => {
    // Arrange
    const chosen = undefined;

    // Act
    await shown(chosen);

    // Assert
    await focusReaches(title);
  });

  it.each([
    ['on the first where none is chosen for it', undefined, 'Shop'],
    ['on the one chosen for it', 'p_2', 'Tools'],
    ['on the first where the one chosen is not offered', 'p_9', 'Shop'],
  ])(
    'offers the projects it is given, in order, and starts %s',
    async (_which, chosen, startsOn) => {
      // Arrange
      const asked = chosen;

      // Act
      await shown(asked);

      // Assert
      expect(await choicesOf(project())).toEqual(['Shop', 'Tools']);
      expect(textOf(project())).toBe(startsOn);
    }
  );

  it('stays open where the list of projects is left with Escape, which closes the list alone', async () => {
    // Arrange
    await shown();

    // Act
    await choicesOf(project());

    // Assert
    expect(project().getAttribute('aria-expanded')).toBe('false');
    expect(textsOf(dialog(), 'h2')).toEqual(['New ticket']);
    expect(closed).not.toHaveBeenCalled();
  });

  it('offers Cancel, a plain button, then "Make the ticket", which sends the form, and Close', async () => {
    // Arrange
    const chosen = undefined;

    // Act
    const asking = await shown(chosen);

    // Assert
    expect(buttonsIn(asking)).toEqual(['Cancel', 'Make the ticket', 'Close']);
    expect(pressableIn(asking).map(found => found.type)).toEqual([
      'button',
      'submit',
      'button',
    ]);
  });

  it('names the chooser and each field for the browser, requires the project and the title, and lets the browser offer no earlier titles', async () => {
    // Arrange
    await shown();

    // Act
    const controls = [title(), description()].map(control => [
      control.name,
      control.required,
      control.getAttribute('autocomplete'),
    ]);

    // Assert
    expect(project().getAttribute('aria-required')).toBe('true');
    expect(dialog().querySelector('input[name=project]')).not.toBeNull();
    expect(controls).toEqual([
      ['title', true, 'off'],
      ['description', false, null],
    ]);
  });

  it('shows six lines of a description in its field', async () => {
    // Arrange
    const chosen = undefined;

    // Act
    await shown(chosen);

    // Assert
    expect(description().rows).toBe(6);
  });

  it('asks the server for a ticket in the first project with the title and the description typed, line break and all', async () => {
    // Arrange
    await shown();
    await type('Title', 'Oil the hinges');
    await type('Description', 'The back door squeaks.\nUse the thin oil.');

    // Act
    await make();

    // Assert
    const asked = server.expectOne(MAKING);
    expect(asked.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: 'The back door squeaks.\nUse the thin oil.',
    });
    await answer(asked, {key: 'T-13'});
  });

  it.each([
    ['chosen for it where no other is picked', 'p_2', null, 'p_2'],
    ['picked in it, where another was chosen for it', 'p_2', 'Shop', 'p_1'],
    ['listed first, where the one chosen is not offered', 'p_9', null, 'p_1'],
  ])(
    'asks for the ticket in the project %s',
    async (_which, chosen, picked, sent) => {
      // Arrange
      await shown(chosen);
      if (picked !== null) {
        await choose(project(), picked);
      }
      await type('Title', 'Sharpen the saw');

      // Act
      await make();

      // Assert
      const asked = server.expectOne(MAKING);
      expect(asked.body).toEqual({
        project: sent,
        title: 'Sharpen the saw',
        description: '',
      });
      await answer(asked, {key: 'T-13'});
    }
  );

  it('sends the title without the spaces typed around it', async () => {
    // Arrange
    await shown();
    await type('Title', '  Oil the hinges  ');

    // Act
    await make();

    // Assert
    const asked = server.expectOne(MAKING);
    expect(asked.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: '',
    });
    await answer(asked, {key: 'T-13'});
  });

  it('sends no title with a tab at its end and no description with a control character, saying why under each field', async () => {
    // Arrange
    await shown();
    await type('Title', '  Oil the hinges\t ');
    await type('Description', 'The back door\u0001 squeaks.');

    // Act
    await make();

    // Assert
    expect(server.requests()).toEqual([]);
    expect(textsOf(dialog(), '[role=alert]')).toEqual([
      NOT_A_TITLE,
      NOT_A_DESCRIPTION,
    ]);
    expect(descriptionOf(description())).toBe(NOT_A_DESCRIPTION);
    expect(description().getAttribute('aria-invalid')).toBe('true');
  });

  it('tells the key of the ticket once the server has made it, and closes', async () => {
    // Arrange
    await shown();
    await type('Title', 'Oil the hinges');
    await make();
    const asked = server.expectOne(MAKING);

    // Act
    await answer(asked, {key: 'T-13'});

    // Assert
    expect(made.mock.calls).toEqual([['T-13']]);
    await noDialog();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('stays open where it was left while a ticket was being made and opened anew, and tells that ticket’s key', async () => {
    // Arrange
    await shown();
    await type('Title', 'Oil the hinges');
    await make();
    const asked = server.expectOne(MAKING);
    await press(dialog(), 'Cancel');
    await noDialog();
    await shown();
    await type('Title', 'Count the stock');

    // Act
    await answer(asked, {key: 'T-13'});

    // Assert
    expect(made.mock.calls).toEqual([['T-13']]);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(title().value).toBe('Count the stock');
  });

  it('closes, asking the server for no ticket, where Cancel is pressed, and is empty when it is opened again', async () => {
    // Arrange
    await shown();
    await type('Title', 'Oil the hinges');

    // Act
    await press(dialog(), 'Cancel');

    // Assert
    await noDialog();
    server.expectNone(MAKING);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(made).not.toHaveBeenCalled();
    await shown();
    expect(title().value).toBe('');
  });

  it.each([
    ['no title', ''],
    ['a title of spaces alone', '   '],
    ['a title of 201 characters', 'a'.repeat(201)],
    ['a title of 201 characters outside the basic plane', FACE.repeat(201)],
  ])(
    'refuses %s itself, in an alert that describes the title, asking the server for nothing, staying open and keeping what was typed',
    async (_kind, typed) => {
      // Arrange
      await shown();
      await type('Title', typed);
      await type('Description', 'The back door squeaks.');

      // Act
      await make();

      // Assert
      server.expectNone(MAKING);
      expect(alertsIn(dialog())).toEqual([NOT_A_TITLE]);
      expect(descriptionOf(title())).toBe(NOT_A_TITLE);
      expect(title().getAttribute('aria-invalid')).toBe('true');
      expect(closed).not.toHaveBeenCalled();
      expect(title().value).toBe(typed);
      expect(description().value).toBe('The back door squeaks.');
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'refuses a description of 10,001 %s itself, in an alert that describes it, asking the server for nothing, staying open and keeping what was typed',
    async (_kind, character) => {
      // Arrange
      const typed = character.repeat(10_001);
      await shown();
      await type('Title', 'Oil the hinges');
      await type('Description', typed);

      // Act
      await make();

      // Assert
      server.expectNone(MAKING);
      expect(alertsIn(dialog())).toEqual([NOT_A_DESCRIPTION]);
      expect(descriptionOf(description())).toBe(NOT_A_DESCRIPTION);
      expect(description().getAttribute('aria-invalid')).toBe('true');
      expect(closed).not.toHaveBeenCalled();
      expect(title().value).toBe('Oil the hinges');
      expect(description().value).toBe(typed);
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'sends a title of 200 and a description of 10,000 %s, the most a ticket has, counted as the server counts them',
    async (_kind, character) => {
      // Arrange
      const longest = {
        title: character.repeat(200),
        description: character.repeat(10_000),
      };
      await shown();
      await type('Title', longest.title);
      await type('Description', longest.description);

      // Act
      await make();

      // Assert
      const asked = server.expectOne(MAKING);
      expect(alertsIn(dialog())).toEqual([]);
      expect(asked.body).toEqual({project: 'p_1', ...longest});
      await answer(asked, {key: 'T-1'});
    }
  );

  it.each([
    [
      'a title it does not take, with status 400',
      {status: 400, statusText: 'Bad Request'},
      'A ticket’s title has 1 to 200 characters, on one line.',
    ],
    [
      'a description it does not take, with status 400',
      {status: 400, statusText: 'Bad Request'},
      'A ticket’s description has at most 10,000 characters.',
    ],
    [
      'a ticket in a project that holds 5,000, with status 409',
      {status: 409, statusText: 'Conflict'},
      'This project already holds 5,000 tickets, the most it keeps.',
    ],
    [
      'a request larger than it reads, with status 413',
      {status: 413, statusText: 'Payload Too Large'},
      'A ticket is sent in at most 64 KiB.',
    ],
    [
      'a ticket from somebody the project does not name, with status 403',
      {status: 403, statusText: 'Forbidden'},
      'Only a person of the project makes a ticket in it.',
    ],
  ])(
    'says in the server’s words, in an alert, why it refused %s, staying open and keeping the project picked and what was typed',
    async (_kind, status, reason) => {
      // Arrange
      await shown();
      await choose(project(), 'Tools');
      await type('Title', 'Oil the hinges');
      await type('Description', 'The back door squeaks.\nUse the thin oil.');

      // Act
      await make();

      // Assert
      await answer(server.expectOne(MAKING), {reason}, status);
      expect(alertsIn(dialog())).toEqual([reason]);
      expect(made).not.toHaveBeenCalled();
      expect(textOf(project())).toBe('Tools');
      expect(title().value).toBe('Oil the hinges');
      expect(description().value).toBe(
        'The back door squeaks.\nUse the thin oil.'
      );
    }
  );

  it('says in an alert that the server could not do it where the server fails, and no longer while the ticket is asked for again, which then makes it', async () => {
    // Arrange
    await shown();
    await type('Title', 'Oil the hinges');
    await make();
    await answer(server.expectOne(MAKING), null, SERVER_FAILED);
    const saidBefore = alertsIn(dialog());

    // Act
    await make();

    // Assert
    const saidMeanwhile = alertsIn(dialog());
    await answer(server.expectOne(MAKING), {key: 'T-13'});
    expect(saidBefore).toEqual([OTHER_PROBLEM]);
    expect(saidMeanwhile).toEqual([]);
    expect(made.mock.calls).toEqual([['T-13']]);
  });

  it('sends one request where "Make the ticket" is pressed again while the first is on its way, marks the button as not available meanwhile, and takes no typing that would be lost', async () => {
    // Arrange
    await shown();
    await type('Title', 'Oil the hinges');
    await make();
    const pressed = buttonSaying(dialog(), 'Make the ticket');

    // Act
    await done(() => {
      pressed.click();
      dialog()
        .querySelector('form')
        ?.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
    });

    // Assert
    const marked = pressed.getAttribute('aria-disabled');
    const readOnly = [title().readOnly, description().readOnly];
    await answer(server.expectOne(MAKING), {key: 'T-13'});
    expect(marked).toBe('true');
    expect(readOnly).toEqual([true, true]);
    expect(made).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['and asks for the ticket once', 'Oil the hinges', 1],
    ['where the dialog refuses the title', '', 0],
  ])(
    'keeps the browser from sending the form itself, %s',
    async (_when, typed, requests) => {
      // Arrange
      await shown();
      await type('Title', typed);
      const sent = new Event('submit', {bubbles: true, cancelable: true});

      // Act
      await done(() => {
        dialog().querySelector('form')?.dispatchEvent(sent);
      });

      // Assert
      const asked = server.match(MAKING);
      expect(sent.defaultPrevented).toBe(true);
      expect(asked).toHaveLength(requests);
      for (const each of asked) await answer(each, {key: 'T-13'});
    }
  );

  it('passes the accessibility check, with an alert shown', async () => {
    // Arrange
    const asking = await shown();
    await make();

    // Act
    const report = await axe.run(asking, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect([...asking.querySelectorAll('[role=alert]')].map(textOf)).toEqual([
      NOT_A_TITLE,
    ]);
  });
});
