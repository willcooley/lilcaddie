import {
  HttpResponse,
  provideHttpClient,
  withInterceptors,
  type HttpInterceptorFn,
} from '@angular/common/http';
import {TestBed, type ComponentFixture} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  systemPrefers,
  type SystemPreference,
} from '../testing/system_preference.js';
import {App} from './app.js';
import {ColourScheme} from './colour_scheme.js';

const KEPT_UNDER = 'lilcaddie.theme';
const TO_DARK = 'Use the dark scheme';
const TO_LIGHT = 'Use the light scheme';

let system: SystemPreference;

/** Answers that nobody is signed in, and that the server takes keys. */
const nobodySignedIn: HttpInterceptorFn = () =>
  of(new HttpResponse({status: 200, body: {way: 'keys', caller: null}}));

beforeEach(() => {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([nobodySignedIn])),
      provideRouter([]),
    ],
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset['theme'];
});

/** Opens the page on a system that prefers the dark or the light scheme. */
function openedWhereTheSystemPrefers(
  scheme: 'dark' | 'light'
): ComponentFixture<App> {
  system = systemPrefers(scheme);
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  return fixture;
}

/** The one button of the header that changes the scheme. */
function control(fixture: ComponentFixture<App>): HTMLButtonElement {
  const found = [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
  ].filter(button =>
    [TO_DARK, TO_LIGHT].includes(button.getAttribute('aria-label') ?? '')
  );
  if (found.length !== 1 || found[0] === undefined) {
    throw new Error(`The page has ${found.length} controls for the scheme.`);
  }
  return found[0];
}

const offered = (fixture: ComponentFixture<App>): string | null =>
  control(fixture).getAttribute('aria-label');

/** The scheme set on the page; undefined leaves it to the system. */
const schemeSet = (): string | undefined =>
  document.documentElement.dataset['theme'];

describe('the scheme', () => {
  it.each([
    ['dark', TO_LIGHT],
    ['light', TO_DARK],
  ] as const)(
    'is left to a system that prefers %s where nothing was chosen, and the other one is offered',
    (preferred, offers) => {
      // Act
      const fixture = openedWhereTheSystemPrefers(preferred);

      // Assert
      expect([schemeSet(), offered(fixture)]).toEqual([undefined, offers]);
    }
  );

  it('follows a change of the system’s preference while nothing was chosen', () => {
    // Arrange
    const fixture = openedWhereTheSystemPrefers('light');

    // Act
    system.changeTo('dark');
    fixture.detectChanges();

    // Assert
    expect([schemeSet(), offered(fixture)]).toEqual([undefined, TO_LIGHT]);
  });

  it.each([
    ['dark', 'light', TO_DARK],
    ['light', 'dark', TO_LIGHT],
  ] as const)(
    'changes from %s to %s when the control is used, and is kept',
    (preferred, other, offers) => {
      // Arrange
      const fixture = openedWhereTheSystemPrefers(preferred);

      // Act
      control(fixture).click();
      fixture.detectChanges();

      // Assert
      expect([
        schemeSet(),
        offered(fixture),
        localStorage.getItem(KEPT_UNDER),
      ]).toEqual([other, offers, other]);
    }
  );

  it('changes back when the control is used twice', () => {
    // Arrange
    const fixture = openedWhereTheSystemPrefers('light');
    control(fixture).click();
    fixture.detectChanges();

    // Act
    control(fixture).click();
    fixture.detectChanges();

    // Assert
    expect([schemeSet(), offered(fixture)]).toEqual(['light', TO_DARK]);
  });

  it('is the one chosen before when the page is opened again, whatever the system prefers', () => {
    // Arrange
    localStorage.setItem(KEPT_UNDER, 'light');

    // Act
    const fixture = openedWhereTheSystemPrefers('dark');

    // Assert
    expect([schemeSet(), offered(fixture)]).toEqual(['light', TO_DARK]);
  });

  it('stays the one chosen when the system’s preference changes', () => {
    // Arrange
    localStorage.setItem(KEPT_UNDER, 'light');
    const fixture = openedWhereTheSystemPrefers('light');

    // Act
    system.changeTo('dark');
    fixture.detectChanges();

    // Assert
    expect([schemeSet(), offered(fixture)]).toEqual(['light', TO_DARK]);
  });

  it('still changes where the browser refuses to keep the choice', () => {
    // Arrange
    const fixture = openedWhereTheSystemPrefers('light');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Refused', 'QuotaExceededError');
    });

    // Act
    control(fixture).click();
    fixture.detectChanges();

    // Assert
    expect([schemeSet(), offered(fixture)]).toEqual(['dark', TO_LIGHT]);
  });

  it('is left to the system where the browser refuses to say what was kept', () => {
    // Arrange
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Refused', 'SecurityError');
    });

    // Act
    const fixture = openedWhereTheSystemPrefers('dark');

    // Assert
    expect([schemeSet(), offered(fixture)]).toEqual([undefined, TO_LIGHT]);
  });

  it.each(['purple', '', 'Dark', 'null'])(
    'is left to the system where "%s" was kept, which names no scheme',
    kept => {
      // Arrange
      localStorage.setItem(KEPT_UNDER, kept);

      // Act
      const fixture = openedWhereTheSystemPrefers('dark');

      // Assert
      expect([schemeSet(), offered(fixture)]).toEqual([undefined, TO_LIGHT]);
    }
  );
});

describe('once the page is gone', () => {
  it('the system’s preference is followed no more', () => {
    // Arrange
    openedWhereTheSystemPrefers('light');
    const scheme = TestBed.inject(ColourScheme);
    TestBed.resetTestingModule();

    // Act
    system.changeTo('dark');

    // Assert
    expect(scheme.shown()).toBe('light');
  });
});
