import {provideHttpClient} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {MATERIAL_ANIMATIONS} from '@angular/material/core';
import {MatDialog, type MatDialogRef} from '@angular/material/dialog';
import {provideRouter} from '@angular/router';
import axe from 'axe-core';
import {firstValueFrom} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {buttonSaying, textOf, textsOf} from '../testing/page_parts.js';
import {askForNewTicket, type NewTicketDialog} from './new_ticket_dialog.js';

const TICKETS = '/api/tickets';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

const NOT_A_TITLE = 'A title has 1 to 200 characters, on one line.';
const NOT_A_DESCRIPTION = 'A description has at most 10,000 characters.';

/** One character outside the basic plane: one code point, which JavaScript holds as two units. */
const FACE = '\u{1F600}';

/** The two projects a ticket can be made in. */
const SHOP_AND_TOOLS = [
  {id: 'p_1', name: 'Shop'},
  {id: 'p_2', name: 'Tools'},
];

/** What the dialog closes with where no test has seen it close. */
const STILL_OPEN = 'the dialog has not closed';

let dialog: MatDialog;
let server: HttpTestingController;
let opened: MatDialogRef<NewTicketDialog, string>;
/** What the dialog closed with, once it has. */
let closedWith: string | undefined;

beforeEach(() => {
  // A test that failed with a request still open leaves its dialog set up; the next one starts without it.
  TestBed.resetTestingModule();
  closedWith = STILL_OPEN;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      // The dialog opens and closes at once, with no animation to wait for.
      {provide: MATERIAL_ANIMATIONS, useValue: {animationsDisabled: true}},
    ],
  });
  dialog = TestBed.inject(MatDialog);
  server = TestBed.inject(HttpTestingController);
});

afterEach(() => {
  dialog.closeAll();
  TestBed.tick();
  server.verify();
});

/** Every dialog that is open. A dialog is shown over the page, outside it. */
const open = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=dialog]'),
];

/** Opens the dialog over the two projects, on the one `chosen` names, and gives it once it is drawn. */
async function shown(chosen?: string): Promise<HTMLElement> {
  opened = askForNewTicket(dialog, {projects: SHOP_AND_TOOLS, chosen});
  opened.afterClosed().subscribe(key => {
    closedWith = key;
  });
  await firstValueFrom(opened.afterOpened());
  TestBed.tick();
  const [found] = open();
  if (found === undefined) throw new Error('No dialog is open.');
  return found;
}

/** Lets an answer reach the dialog, and draws what it then shows. */
async function drained(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  TestBed.tick();
  await new Promise(resolve => setTimeout(resolve, 0));
  TestBed.tick();
}

/** The request the dialog makes for a ticket, once it has made it. */
const askedToMake = (): Promise<TestRequest> =>
  vi.waitFor(() => server.expectOne({method: 'POST', url: TICKETS}));

/** What the label that says `name` in `within` is the label of. */
function labelled(within: HTMLElement, name: string): HTMLElement | null {
  const label = [...within.querySelectorAll('label')].find(
    candidate => textOf(candidate) === name
  );
  if (label === undefined) throw new Error(`No field is labelled "${name}".`);
  return label.control;
}

/** The field of one line or of several whose label says `name`. */
function field(
  within: HTMLElement,
  name: string
): HTMLInputElement | HTMLTextAreaElement {
  const found = labelled(within, name);
  if (
    !(found instanceof HTMLInputElement) &&
    !(found instanceof HTMLTextAreaElement)
  ) {
    throw new Error(`The label "${name}" names no field to type in.`);
  }
  return found;
}

function chooser(within: HTMLElement): HTMLSelectElement {
  const found = labelled(within, 'Project');
  if (!(found instanceof HTMLSelectElement)) {
    throw new Error('The label "Project" names no chooser.');
  }
  return found;
}

/** What the choice now made in the chooser of projects says. */
const chosenIn = (within: HTMLElement): string[] =>
  [...chooser(within).selectedOptions].map(textOf);

function type(within: HTMLElement, name: string, text: string): void {
  const found = field(within, name);
  found.value = text;
  found.dispatchEvent(new Event('input', {bubbles: true}));
  TestBed.tick();
}

/** Makes the choice that says `choice` in the chooser of projects, as a browser does it. */
function choose(within: HTMLElement, choice: string): void {
  const found = chooser(within);
  found.selectedIndex = [...found.options].findIndex(
    each => textOf(each) === choice
  );
  found.dispatchEvent(new Event('input', {bubbles: true}));
  found.dispatchEvent(new Event('change', {bubbles: true}));
  TestBed.tick();
}

/** What every alert in the dialog says, in order. */
const alerts = (within: HTMLElement): string[] =>
  [...within.querySelectorAll('[role=alert]')].map(found => {
    // An alert is drawn as a problem; one that is not is a fault of the dialog, whatever it says.
    if (!found.classList.contains('problem')) {
      throw new Error('An alert is not drawn as a problem.');
    }
    return textOf(found);
  });

describe('the dialog that makes a ticket', () => {
  it('opens as one dialog titled "New ticket" that takes a project, a title and a description', async () => {
    // Arrange
    const chosen = undefined;

    // Act
    const asking = await shown(chosen);

    // Assert
    expect(open()).toHaveLength(1);
    expect(textsOf(asking, 'h2')).toEqual(['New ticket']);
    expect(textsOf(asking, 'label')).toEqual([
      'Project',
      'Title',
      'Description',
    ]);
    expect(field(asking, 'Title').tagName).toBe('INPUT');
    expect(field(asking, 'Description').tagName).toBe('TEXTAREA');
  });

  it('says what to write: a brief an agent works from', async () => {
    // Arrange
    const chosen = undefined;

    // Act
    const asking = await shown(chosen);

    // Assert
    expect(textsOf(asking, 'p')).toEqual([
      'Write what is wanted as you would brief a colleague: an agent works from the title and the description.',
    ]);
  });

  it('offers the projects it is given, in order, and starts on the first where none is chosen for it', async () => {
    // Arrange
    const chosen = undefined;

    // Act
    const asking = await shown(chosen);

    // Assert
    expect(textsOf(asking, 'option')).toEqual(['Shop', 'Tools']);
    expect(chosenIn(asking)).toEqual(['Shop']);
  });

  it('starts on the project chosen for it', async () => {
    // Arrange
    const chosen = 'p_2';

    // Act
    const asking = await shown(chosen);

    // Assert
    expect(chosenIn(asking)).toEqual(['Tools']);
  });

  it('offers Cancel, a plain button, and then "Make the ticket", which sends the form', async () => {
    // Arrange
    const chosen = undefined;

    // Act
    const asking = await shown(chosen);

    // Assert
    expect(
      [...asking.querySelectorAll('button')].map(found => [
        textOf(found),
        found.type,
      ])
    ).toEqual([
      ['Cancel', 'button'],
      ['Make the ticket', 'submit'],
    ]);
  });

  it('names the chooser and each field for the browser, requires the project and the title, and lets the browser offer no earlier titles', async () => {
    // Arrange
    const asking = await shown();

    // Act
    const controls = [
      chooser(asking),
      field(asking, 'Title'),
      field(asking, 'Description'),
    ].map(control => [
      control.name,
      control.required,
      control.getAttribute('autocomplete'),
    ]);

    // Assert
    expect(controls).toEqual([
      ['project', true, null],
      ['title', true, 'off'],
      ['description', false, null],
    ]);
  });

  it('shows six lines of a description in its field', async () => {
    // Arrange
    const chosen = undefined;

    // Act
    const asking = await shown(chosen);

    // Assert
    const description = field(asking, 'Description');
    expect(description instanceof HTMLTextAreaElement && description.rows).toBe(
      6
    );
  });

  it('asks the server for a ticket in the first project with the title and the description typed, line break and all', async () => {
    // Arrange
    const asking = await shown();
    type(asking, 'Title', 'Oil the hinges');
    type(asking, 'Description', 'The back door squeaks.\nUse the thin oil.');

    // Act
    buttonSaying(asking, 'Make the ticket').click();

    // Assert
    const asked = await askedToMake();
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: 'The back door squeaks.\nUse the thin oil.',
    });
    asked.flush({key: 'T-13'});
    await drained();
  });

  it('asks for the ticket in the project chosen for it where no other is picked', async () => {
    // Arrange
    const asking = await shown('p_2');
    type(asking, 'Title', 'Sharpen the saw');

    // Act
    buttonSaying(asking, 'Make the ticket').click();

    // Assert
    const asked = await askedToMake();
    expect(asked.request.body).toEqual({
      project: 'p_2',
      title: 'Sharpen the saw',
      description: '',
    });
    asked.flush({key: 'T-13'});
    await drained();
  });

  it('asks for the ticket in the project picked in it, where another was chosen for it', async () => {
    // Arrange
    const asking = await shown('p_2');
    choose(asking, 'Shop');
    type(asking, 'Title', 'Oil the hinges');

    // Act
    buttonSaying(asking, 'Make the ticket').click();

    // Assert
    const asked = await askedToMake();
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: '',
    });
    asked.flush({key: 'T-13'});
    await drained();
  });

  it('asks for the ticket in the first project where the one chosen for it is not among those offered', async () => {
    // Arrange
    const asking = await shown('p_9');
    const startedOn = chosenIn(asking);
    type(asking, 'Title', 'Oil the hinges');

    // Act
    buttonSaying(asking, 'Make the ticket').click();

    // Assert
    const asked = await askedToMake();
    const sent: unknown = asked.request.body;
    asked.flush({key: 'T-13'});
    await drained();
    expect(startedOn).toEqual(['Shop']);
    expect(sent).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: '',
    });
  });

  it('sends the title without the spaces typed around it', async () => {
    // Arrange
    const asking = await shown();
    type(asking, 'Title', '  Oil the hinges  ');

    // Act
    buttonSaying(asking, 'Make the ticket').click();

    // Assert
    const asked = await askedToMake();
    expect(asked.request.body).toEqual({
      project: 'p_1',
      title: 'Oil the hinges',
      description: '',
    });
    asked.flush({key: 'T-13'});
    await drained();
  });

  it('closes with the key of the ticket once the server has made it', async () => {
    // Arrange
    const asking = await shown();
    type(asking, 'Title', 'Oil the hinges');
    buttonSaying(asking, 'Make the ticket').click();
    const asked = await askedToMake();

    // Act
    asked.flush({key: 'T-13'});

    // Assert
    await vi.waitFor(() => {
      expect(closedWith).toBe('T-13');
    });
    TestBed.tick();
    expect(open()).toEqual([]);
  });

  it('closes with nothing, asking the server for no ticket, where Cancel is pressed', async () => {
    // Arrange
    const asking = await shown();
    type(asking, 'Title', 'Oil the hinges');

    // Act
    buttonSaying(asking, 'Cancel').click();

    // Assert
    await vi.waitFor(() => {
      expect(closedWith).toBeUndefined();
    });
    TestBed.tick();
    server.expectNone({method: 'POST', url: TICKETS});
    expect(open()).toEqual([]);
  });

  it.each([
    ['no title', ''],
    ['a title of spaces alone', '   '],
    ['a title of 201 characters', 'a'.repeat(201)],
    ['a title of 201 characters outside the basic plane', FACE.repeat(201)],
  ])(
    'refuses %s itself, in an alert, asking the server for nothing, staying open and keeping what was typed',
    async (_kind, title) => {
      // Arrange
      const asking = await shown();
      type(asking, 'Title', title);
      type(asking, 'Description', 'The back door squeaks.');

      // Act
      buttonSaying(asking, 'Make the ticket').click();

      // Assert
      await drained();
      server.expectNone({method: 'POST', url: TICKETS});
      expect(alerts(asking)).toEqual([NOT_A_TITLE]);
      expect(open()).toEqual([asking]);
      expect(closedWith).toBe(STILL_OPEN);
      expect(field(asking, 'Title').value).toBe(title);
      expect(field(asking, 'Description').value).toBe('The back door squeaks.');
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'refuses a description of 10,001 %s itself, in an alert, asking the server for nothing, staying open and keeping what was typed',
    async (_kind, character) => {
      // Arrange
      const description = character.repeat(10_001);
      const asking = await shown();
      type(asking, 'Title', 'Oil the hinges');
      type(asking, 'Description', description);

      // Act
      buttonSaying(asking, 'Make the ticket').click();

      // Assert
      await drained();
      server.expectNone({method: 'POST', url: TICKETS});
      expect(alerts(asking)).toEqual([NOT_A_DESCRIPTION]);
      expect(open()).toEqual([asking]);
      expect(closedWith).toBe(STILL_OPEN);
      expect(field(asking, 'Title').value).toBe('Oil the hinges');
      expect(field(asking, 'Description').value).toBe(description);
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'sends a title of 200 and a description of 10,000 %s, the most a ticket has, counted as the server counts them',
    async (_kind, character) => {
      // Arrange
      const title = character.repeat(200);
      const description = character.repeat(10_000);
      const asking = await shown();
      type(asking, 'Title', title);
      type(asking, 'Description', description);

      // Act
      buttonSaying(asking, 'Make the ticket').click();

      // Assert
      const asked = await askedToMake();
      expect(alerts(asking)).toEqual([]);
      expect(asked.request.body).toEqual({project: 'p_1', title, description});
      asked.flush({key: 'T-1'});
      await drained();
    }
  );

  it.each([
    [
      'a title it does not take, with status 400',
      {status: 400, statusText: 'Bad Request'},
      'A ticket’s title has 1 to 200 characters, on one line.',
    ],
    [
      'a ticket in a project that holds 5,000, with status 409',
      {status: 409, statusText: 'Conflict'},
      'This project already holds 5,000 tickets, the most it keeps.',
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
      const asking = await shown();
      choose(asking, 'Tools');
      type(asking, 'Title', 'Oil the hinges');
      type(asking, 'Description', 'The back door squeaks.');

      // Act
      buttonSaying(asking, 'Make the ticket').click();

      // Assert
      const asked = await askedToMake();
      asked.flush({reason}, status);
      await drained();
      expect(alerts(asking)).toEqual([reason]);
      expect(open()).toEqual([asking]);
      expect(closedWith).toBe(STILL_OPEN);
      expect(chosenIn(asking)).toEqual(['Tools']);
      expect(field(asking, 'Title').value).toBe('Oil the hinges');
      expect(field(asking, 'Description').value).toBe('The back door squeaks.');
    }
  );

  it('says in an alert that the server could not do it where the server fails, and stays open', async () => {
    // Arrange
    const asking = await shown();
    type(asking, 'Title', 'Oil the hinges');

    // Act
    buttonSaying(asking, 'Make the ticket').click();

    // Assert
    const asked = await askedToMake();
    asked.flush(null, SERVER_FAILED);
    await drained();
    expect(alerts(asking)).toEqual([OTHER_PROBLEM]);
    expect(open()).toEqual([asking]);
  });

  it('says no longer why the last ticket was not made while the next is asked for', async () => {
    // Arrange
    const asking = await shown();
    type(asking, 'Title', 'Oil the hinges');
    buttonSaying(asking, 'Make the ticket').click();
    const refused = await askedToMake();
    refused.flush(null, SERVER_FAILED);
    await drained();
    const saidBefore = alerts(asking);

    // Act
    buttonSaying(asking, 'Make the ticket').click();

    // Assert
    const asked = await askedToMake();
    TestBed.tick();
    const saidMeanwhile = alerts(asking);
    asked.flush({key: 'T-13'});
    await drained();
    expect(saidBefore).toEqual([OTHER_PROBLEM]);
    expect(saidMeanwhile).toEqual([]);
  });

  it('makes the ticket where the server takes it on a second try, and closes with its key', async () => {
    // Arrange
    const asking = await shown();
    type(asking, 'Title', 'Oil the hinges');
    buttonSaying(asking, 'Make the ticket').click();
    const refused = await askedToMake();
    refused.flush(null, SERVER_FAILED);
    await drained();

    // Act
    buttonSaying(asking, 'Make the ticket').click();

    // Assert
    const asked = await askedToMake();
    asked.flush({key: 'T-13'});
    await vi.waitFor(() => {
      expect(closedWith).toBe('T-13');
    });
  });

  it('sends one request where "Make the ticket" is pressed again while the first is on its way, and marks the button as not available meanwhile', async () => {
    // Arrange
    const asking = await shown();
    type(asking, 'Title', 'Oil the hinges');
    buttonSaying(asking, 'Make the ticket').click();
    TestBed.tick();
    const markedMeanwhile = buttonSaying(
      asking,
      'Make the ticket'
    ).getAttribute('aria-disabled');

    // Act
    buttonSaying(asking, 'Make the ticket').click();

    // Assert
    await new Promise(resolve => setTimeout(resolve, 0));
    const asked = server.match({method: 'POST', url: TICKETS});
    expect(asked).toHaveLength(1);
    expect(markedMeanwhile).toBe('true');
    for (const each of asked) each.flush({key: 'T-13'});
    await drained();
  });

  it('keeps the browser from sending the form itself, and asks for the ticket once', async () => {
    // Arrange
    const asking = await shown();
    type(asking, 'Title', 'Oil the hinges');
    const sent = new Event('submit', {bubbles: true, cancelable: true});

    // Act
    asking.querySelector('form')?.dispatchEvent(sent);

    // Assert
    const asked = await askedToMake();
    asked.flush({key: 'T-13'});
    await drained();
    expect(sent.defaultPrevented).toBe(true);
  });

  it('keeps the browser from sending the form itself where the dialog refuses the title', async () => {
    // Arrange
    const asking = await shown();
    const sent = new Event('submit', {bubbles: true, cancelable: true});

    // Act
    asking.querySelector('form')?.dispatchEvent(sent);

    // Assert
    await drained();
    server.expectNone({method: 'POST', url: TICKETS});
    expect(sent.defaultPrevented).toBe(true);
    expect(alerts(asking)).toEqual([NOT_A_TITLE]);
  });

  it('passes the accessibility check, with an alert shown', async () => {
    // Arrange
    const asking = await shown();
    buttonSaying(asking, 'Make the ticket').click();
    await drained();

    // Act
    const report = await axe.run(asking, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(alerts(asking)).toEqual([NOT_A_TITLE]);
  });
});
