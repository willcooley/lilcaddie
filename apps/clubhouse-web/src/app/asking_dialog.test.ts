import {TestBed} from '@angular/core/testing';
import {MATERIAL_ANIMATIONS} from '@angular/material/core';
import {MatDialog} from '@angular/material/dialog';
import {firstValueFrom} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {textOf, textsOf} from '../testing/page_parts.js';
import {askBefore} from './asking_dialog.js';

/** What a project's page asks before it removes a repository, whose name is shown as an identifier. */
const REMOVAL = {
  title: 'Remove',
  name: 'acme/shop',
  identifier: true,
  sentences: 'will be removed from this project.',
  confirm: 'Remove',
};

/** What the People page asks before it switches an account off, whose owner's name is shown as running text. */
const SWITCHING_OFF = {
  title: 'Switch off the account of',
  name: 'Ada Example',
  identifier: false,
  sentences: 'will be signed out everywhere.',
  confirm: 'Switch off',
};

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
  dialog.closeAll();
  TestBed.tick();
});

/** Every dialog that asks and is open. A dialog is shown over the page, outside it. */
const open = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=alertdialog]'),
];

/** The one dialog that asks. */
function asking(): HTMLElement {
  const [found] = open();
  if (found === undefined) throw new Error('No dialog asks.');
  return found;
}

/** The button of the open dialog that says `label`. */
function inDialog(label: string): HTMLButtonElement {
  const found = [...asking().querySelectorAll('button')].find(
    candidate => textOf(candidate) === label
  );
  if (found === undefined) throw new Error(`No button says "${label}".`);
  return found;
}

describe('the dialog that asks before something is done', () => {
  it('opens as one alert dialog whose title is the words given, the name and a question mark', async () => {
    // Arrange
    const asked = REMOVAL;

    // Act
    const opened = askBefore(dialog, asked);

    // Assert
    await firstValueFrom(opened.afterOpened());
    TestBed.tick();
    expect(open()).toHaveLength(1);
    expect(textsOf(asking(), 'h2')).toEqual(['Remove acme/shop?']);
  });

  it('is described by the name and the sentences given after it', async () => {
    // Arrange
    const asked = REMOVAL;

    // Act
    const opened = askBefore(dialog, asked);

    // Assert
    await firstValueFrom(opened.afterOpened());
    TestBed.tick();
    const described = asking().getAttribute('aria-describedby') ?? '';
    const describing = document.getElementById(described);
    expect(describing === null ? null : textOf(describing)).toBe(
      'acme/shop will be removed from this project.'
    );
    expect(asking().contains(describing)).toBe(true);
  });

  it('offers Cancel first and then the confirming word given, and nothing else to press', async () => {
    // Arrange
    const asked = SWITCHING_OFF;

    // Act
    const opened = askBefore(dialog, asked);

    // Assert
    await firstValueFrom(opened.afterOpened());
    TestBed.tick();
    expect(textsOf(asking(), 'button')).toEqual(['Cancel', 'Switch off']);
    expect(textOf(asking())).toBe(
      'Switch off the account of Ada Example? Ada Example will be signed out everywhere. Cancel Switch off'
    );
  });

  it('shows the name as an identifier in its title and in its sentences where it is told to', async () => {
    // Arrange
    const asked = REMOVAL;

    // Act
    const opened = askBefore(dialog, asked);

    // Assert
    await firstValueFrom(opened.afterOpened());
    TestBed.tick();
    expect(textsOf(asking(), '.identifier')).toEqual([
      'acme/shop',
      'acme/shop',
    ]);
  });

  it('shows the name as running text, and nothing as an identifier, where it is told not to', async () => {
    // Arrange
    const asked = SWITCHING_OFF;

    // Act
    const opened = askBefore(dialog, asked);

    // Assert
    await firstValueFrom(opened.afterOpened());
    TestBed.tick();
    expect(textsOf(asking(), 'h2')).toEqual([
      'Switch off the account of Ada Example?',
    ]);
    expect(textsOf(asking(), '.identifier')).toEqual([]);
  });

  it('makes both of its buttons plain buttons, which send no form', async () => {
    // Arrange
    const asked = REMOVAL;

    // Act
    const opened = askBefore(dialog, asked);

    // Assert
    await firstValueFrom(opened.afterOpened());
    TestBed.tick();
    expect(
      [...asking().querySelectorAll('button')].map(found => [
        textOf(found),
        found.type,
      ])
    ).toEqual([
      ['Cancel', 'button'],
      ['Remove', 'button'],
    ]);
  });

  it('closes with true where the confirming button is pressed', async () => {
    // Arrange
    const opened = askBefore(dialog, REMOVAL);
    await firstValueFrom(opened.afterOpened());
    TestBed.tick();
    const closed = firstValueFrom(opened.afterClosed());

    // Act
    inDialog('Remove').click();

    // Assert
    expect(await closed).toBe(true);
    TestBed.tick();
    expect(open()).toEqual([]);
  });

  it('closes with false where Cancel is pressed', async () => {
    // Arrange
    const opened = askBefore(dialog, REMOVAL);
    await firstValueFrom(opened.afterOpened());
    TestBed.tick();
    const closed = firstValueFrom(opened.afterClosed());

    // Act
    inDialog('Cancel').click();

    // Assert
    expect(await closed).toBe(false);
    TestBed.tick();
    expect(open()).toEqual([]);
  });
});
