import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {closePage, done, openPage, type OpenPage} from '../testing/page.js';
import {
  systemPrefers,
  type SystemPreference,
} from '../testing/system_preference.js';
import {isDrawn, windowIs} from '../testing/window_width.js';

const KEPT_UNDER = 'lilcaddie.theme';
const TO_DARK = 'Use the dark scheme';
const TO_LIGHT = 'Use the light scheme';

const NOBODY_SIGNED_IN = {way: 'keys', caller: null};
const SOMEBODY = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

let system: SystemPreference;

const forget = (): void => {
  localStorage.clear();
  delete document.documentElement.dataset['theme'];
};

beforeEach(forget);

afterEach(() => {
  vi.restoreAllMocks();
  forget();
});

/** Opens the page, with nobody signed in, on a system that prefers the dark or the light scheme. */
async function openedWhereTheSystemPrefers(
  scheme: 'dark' | 'light'
): Promise<OpenPage> {
  system = systemPrefers(scheme);
  return openPage('/set-password', {session: NOBODY_SIGNED_IN});
}

/** The buttons drawn that change the scheme. */
const controls = (page: OpenPage): HTMLButtonElement[] =>
  [...page.root.querySelectorAll('button')]
    .filter(button =>
      [TO_DARK, TO_LIGHT].includes(button.getAttribute('aria-label') ?? '')
    )
    .filter(isDrawn);

/** The one button drawn that changes the scheme. */
function control(page: OpenPage): HTMLButtonElement {
  const found = controls(page);
  if (found.length !== 1 || found[0] === undefined) {
    throw new Error(`The page has ${found.length} controls for the scheme.`);
  }
  return found[0];
}

const offered = (page: OpenPage): string | null =>
  control(page).getAttribute('aria-label');

/** The scheme set on the page, which the kit's classes and the theme's colours go by. */
const schemeSet = (): string | undefined =>
  document.documentElement.dataset['theme'];

const press = async (page: OpenPage): Promise<void> => {
  await done(() => {
    control(page).click();
  });
};

describe('the scheme', () => {
  it.each([
    ['dark', TO_LIGHT],
    ['light', TO_DARK],
  ] as const)(
    'is the one of a system that prefers %s where nothing was chosen, which is kept nowhere, and the other one is offered',
    async (preferred, offers) => {
      // Act
      const page = await openedWhereTheSystemPrefers(preferred);

      // Assert
      expect([
        schemeSet(),
        offered(page),
        localStorage.getItem(KEPT_UNDER),
      ]).toEqual([preferred, offers, null]);
    }
  );

  it('follows a change of the system’s preference while nothing was chosen', async () => {
    // Arrange
    const page = await openedWhereTheSystemPrefers('light');

    // Act
    await done(() => {
      system.changeTo('dark');
    });

    // Assert
    expect([schemeSet(), offered(page)]).toEqual(['dark', TO_LIGHT]);
  });

  it.each([
    ['dark', 'light', TO_DARK],
    ['light', 'dark', TO_LIGHT],
  ] as const)(
    'changes from %s to %s when the control is used, and is kept',
    async (preferred, other, offers) => {
      // Arrange
      const page = await openedWhereTheSystemPrefers(preferred);

      // Act
      await press(page);

      // Assert
      expect([
        schemeSet(),
        offered(page),
        localStorage.getItem(KEPT_UNDER),
      ]).toEqual([other, offers, other]);
    }
  );

  it('changes back when the control is used twice', async () => {
    // Arrange
    const page = await openedWhereTheSystemPrefers('light');
    await press(page);

    // Act
    await press(page);

    // Assert
    expect([schemeSet(), offered(page)]).toEqual(['light', TO_DARK]);
  });

  it('is the one chosen before when the page is opened again, whatever the system prefers', async () => {
    // Arrange
    localStorage.setItem(KEPT_UNDER, 'light');

    // Act
    const page = await openedWhereTheSystemPrefers('dark');

    // Assert
    expect([schemeSet(), offered(page)]).toEqual(['light', TO_DARK]);
  });

  it('stays the one chosen when the system’s preference changes', async () => {
    // Arrange
    localStorage.setItem(KEPT_UNDER, 'light');
    const page = await openedWhereTheSystemPrefers('light');

    // Act
    await done(() => {
      system.changeTo('dark');
    });

    // Assert
    expect([schemeSet(), offered(page)]).toEqual(['light', TO_DARK]);
  });

  it('still changes where the browser refuses to keep the choice', async () => {
    // Arrange
    const page = await openedWhereTheSystemPrefers('light');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Refused', 'QuotaExceededError');
    });

    // Act
    await press(page);

    // Assert
    expect([schemeSet(), offered(page)]).toEqual(['dark', TO_LIGHT]);
  });

  it('is the system’s where the browser refuses to say what was kept', async () => {
    // Arrange
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Refused', 'SecurityError');
    });

    // Act
    const page = await openedWhereTheSystemPrefers('dark');

    // Assert
    expect([schemeSet(), offered(page)]).toEqual(['dark', TO_LIGHT]);
  });

  it.each(['purple', '', 'Dark', 'null'])(
    'is the system’s where "%s" was kept, which names no scheme',
    async kept => {
      // Arrange
      localStorage.setItem(KEPT_UNDER, kept);

      // Act
      const page = await openedWhereTheSystemPrefers('dark');

      // Assert
      expect([schemeSet(), offered(page)]).toEqual(['dark', TO_LIGHT]);
    }
  );
});

describe('the control for the scheme once somebody is signed in', () => {
  it.each(['wide', 'narrow'] as const)(
    'is offered once in a %s window',
    async width => {
      // Arrange
      windowIs(width);

      // Act
      const page = await openPage('/set-password', {session: SOMEBODY});

      // Assert
      expect(offered(page)).toBe(TO_DARK);
    }
  );
});

describe('once the page is gone', () => {
  it('the system’s preference is followed no more', async () => {
    // Arrange
    await openedWhereTheSystemPrefers('light');
    closePage();

    // Act
    system.changeTo('dark');

    // Assert
    expect(schemeSet()).toBe('light');
  });
});
