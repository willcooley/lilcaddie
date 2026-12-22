import {TestBed} from '@angular/core/testing';
import {MATERIAL_ANIMATIONS} from '@angular/material/core';
import {MatDialog} from '@angular/material/dialog';
import axe from 'axe-core';
import {firstValueFrom} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {buttonSaying, textOf, textsOf} from '../testing/page_parts.js';
import {showHowToHandOver} from './hand_over_dialog.js';

/** What is run in a checkout to have an agent work on the ticket T-7. */
const COMMAND = 'lilcaddie start feature --goal "<what to build>" --ticket T-7';

let dialog: MatDialog;

beforeEach(() => {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      // The dialog opens and closes at once, with no animation to wait for.
      {provide: MATERIAL_ANIMATIONS, useValue: {animationsDisabled: true}},
    ],
  });
  dialog = TestBed.inject(MatDialog);
});

afterEach(() => {
  Reflect.deleteProperty(document, 'execCommand');
  dialog.closeAll();
  TestBed.tick();
});

/** Every dialog that is open. A dialog is shown over the page, outside it. */
const open = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=dialog]'),
];

/** Opens the dialog that says how to hand the ticket under `key` to an agent, and gives it once it is drawn. */
async function shownFor(key: string): Promise<HTMLElement> {
  const opened = showHowToHandOver(dialog, {key});
  await firstValueFrom(opened.afterOpened());
  TestBed.tick();
  // The dialog takes its title as its name a moment after it is drawn.
  await new Promise(resolve => setTimeout(resolve, 0));
  TestBed.tick();
  const [found] = open();
  if (found === undefined) throw new Error('No dialog is open.');
  return found;
}

/**
 * Every text the dialog puts on the clipboard from now on. A browser copies what is selected, and the dialog selects
 * the text in a field made for it; jsdom copies nothing by itself.
 */
function recordedCopies(): string[] {
  const copies: string[] = [];
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: (command: string): boolean => {
      const selected = [...document.querySelectorAll('textarea')].find(
        field =>
          field.value !== '' &&
          field.selectionStart === 0 &&
          field.selectionEnd === field.value.length
      );
      if (command !== 'copy' || selected === undefined) return false;
      copies.push(selected.value);
      return true;
    },
  });
  return copies;
}

/** What the dialog says has happened. */
const statuses = (shown: HTMLElement): string[] =>
  textsOf(shown, '[role=status]');

describe('the dialog that says how to hand a ticket to an agent', () => {
  it('opens as one dialog titled by the ticket’s key, shown as an identifier', async () => {
    // Arrange
    const key = 'T-7';

    // Act
    const shown = await shownFor(key);

    // Assert
    expect(open()).toHaveLength(1);
    expect(textsOf(shown, 'h2')).toEqual(['Hand T-7 to an agent']);
    expect(textsOf(shown, 'h2 .identifier')).toEqual(['T-7']);
  });

  it('shows the command to run in a checkout, which names the ticket by its key', async () => {
    // Arrange
    const key = 'T-7';

    // Act
    const shown = await shownFor(key);

    // Assert
    expect(textsOf(shown, 'code')).toEqual([COMMAND]);
  });

  it('names in the command the key of the ticket it was opened for, and no other', async () => {
    // Arrange
    const key = 'T-412';

    // Act
    const shown = await shownFor(key);

    // Assert
    expect(textsOf(shown, 'code')).toEqual([
      'lilcaddie start feature --goal "<what to build>" --ticket T-412',
    ]);
  });

  it('says where the command is run, and what happens to the ticket once the run’s first record is received', async () => {
    // Arrange
    const key = 'T-7';

    // Act
    const shown = await shownFor(key);

    // Assert
    expect(textsOf(shown, 'p')).toEqual([
      'An agent works in a checkout of one of the project’s repositories, and lilcaddie starts its run there. Run this in that checkout, with the goal in your own words:',
      'The run names this ticket, so once its first record is received the ticket moves to Agent working and the run is listed on it. For a small change, start the loop “quick” in place of “feature”.',
    ]);
  });

  it('offers Close first and then "Copy the command", both plain buttons, and nothing else to press', async () => {
    // Arrange
    const key = 'T-7';

    // Act
    const shown = await shownFor(key);

    // Assert
    expect(
      [...shown.querySelectorAll('button')].map(found => [
        textOf(found),
        found.type,
      ])
    ).toEqual([
      ['Close', 'button'],
      ['Copy the command', 'button'],
    ]);
  });

  it('says nothing has happened until something is copied', async () => {
    // Arrange
    recordedCopies();

    // Act
    const shown = await shownFor('T-7');

    // Assert
    expect(statuses(shown)).toEqual([]);
    expect(shown.querySelectorAll('[role=status]')).toHaveLength(1);
  });

  it('puts the command on the clipboard when "Copy the command" is pressed', async () => {
    // Arrange
    const copies = recordedCopies();
    const shown = await shownFor('T-7');

    // Act
    buttonSaying(shown, 'Copy the command').click();

    // Assert
    TestBed.tick();
    expect(copies).toEqual([COMMAND]);
  });

  it('says as a status that the command was copied when "Copy the command" is pressed', async () => {
    // Arrange
    recordedCopies();
    const shown = await shownFor('T-7');

    // Act
    buttonSaying(shown, 'Copy the command').click();

    // Assert
    TestBed.tick();
    expect(statuses(shown)).toEqual(['The command was copied.']);
  });

  it('says as a status that the command could not be copied, and what to do, where the browser refuses to copy it', async () => {
    // Arrange
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: (): boolean => false,
    });
    const shown = await shownFor('T-7');

    // Act
    buttonSaying(shown, 'Copy the command').click();

    // Assert
    TestBed.tick();
    expect(statuses(shown)).toEqual([
      'The command could not be copied. Select it and copy it yourself.',
    ]);
  });

  it('says that the command could not be copied where the browser has no way to copy at all', async () => {
    // Arrange
    Reflect.deleteProperty(document, 'execCommand');
    const shown = await shownFor('T-7');

    // Act
    buttonSaying(shown, 'Copy the command').click();

    // Assert
    TestBed.tick();
    expect(statuses(shown)).toEqual([
      'The command could not be copied. Select it and copy it yourself.',
    ]);
  });

  it('stays open once the command is copied, so that what it says can be read', async () => {
    // Arrange
    recordedCopies();
    const shown = await shownFor('T-7');

    // Act
    buttonSaying(shown, 'Copy the command').click();

    // Assert
    TestBed.tick();
    expect(open()).toEqual([shown]);
  });

  it('closes where Close is pressed, copying nothing', async () => {
    // Arrange
    const copies = recordedCopies();
    const opened = showHowToHandOver(dialog, {key: 'T-7'});
    await firstValueFrom(opened.afterOpened());
    TestBed.tick();
    const closed = firstValueFrom(opened.afterClosed());
    const [shown] = open();

    // Act
    if (shown !== undefined) buttonSaying(shown, 'Close').click();

    // Assert
    await closed;
    TestBed.tick();
    expect(shown).toBeDefined();
    expect(open()).toEqual([]);
    expect(copies).toEqual([]);
  });

  it('passes the accessibility check', async () => {
    // Arrange
    const shown = await shownFor('T-7');

    // Act
    const report = await axe.run(shown, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(textsOf(shown, 'h2')).toEqual(['Hand T-7 to an agent']);
  });
});
