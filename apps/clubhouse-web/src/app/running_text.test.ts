import {
  HttpResponse,
  provideHttpClient,
  withInterceptors,
  type HttpInterceptorFn,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {Component, type OnDestroy, ViewEncapsulation} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {systemPrefers} from '../testing/system_preference.js';
import {App} from './app.js';
import {routes} from './routes.js';
import {SignInPage} from './sign_in_page.js';
import {TrustMark} from './trust_mark.js';
import {WrittenText} from './written_text.js';

/**
 * The page's own stylesheet, which a unit test does not load by itself, for as long as a test lasts; the text size a
 * test sets on the page goes with it. jsdom takes a `ch` as half the font's size, since it lays no glyph out: at the
 * body's 13.125 pixels a measure of 55 characters is 360.9375 pixels wide, which jsdom gives to three places.
 */
@Component({
  selector: 'clubhouse-page-styles',
  template: '',
  styleUrl: '../styles.scss',
  encapsulation: ViewEncapsulation.None,
})
class PageStyles implements OnDestroy {
  ngOnDestroy(): void {
    document.documentElement.style.removeProperty('font-size');
  }
}

let harness: RouterTestingHarness;
let server: HttpTestingController;

/** Answers the open address that says how to sign in as a server that takes keys does, whenever a page asks it. */
const sayingToSignInByKey: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' && request.url === '/api/session'
    ? of(new HttpResponse({status: 200, body: {way: 'keys', caller: null}}))
    : next(request);

beforeEach(async () => {
  // A test that failed with a request still open leaves its page set up; the next one starts without it.
  TestBed.resetTestingModule();
  systemPrefers('light');
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sayingToSignInByKey])),
      provideHttpClientTesting(),
      provideRouter(routes),
    ],
  });
  TestBed.createComponent(PageStyles).detectChanges();
  server = TestBed.inject(HttpTestingController);
  harness = await RouterTestingHarness.create();
});

afterEach(() => {
  vi.unstubAllGlobals();
  server.verify();
});

/** Opens the page at `path`, answers the one request it makes with `answer`, and gives the page shown. */
async function opened(
  path: string,
  request: string,
  answer: object
): Promise<HTMLElement> {
  await harness.navigateByUrl(path);
  server.expectOne(request).flush(answer);
  await harness.fixture.whenStable();
  harness.detectChanges();
  const shown = harness.routeNativeElement;
  if (shown === null) throw new Error('No page is shown.');
  return shown;
}

/** The checkouts page where nothing is linked yet: paragraphs, and a list of the steps to link one. */
const emptyCheckoutsPage = (): Promise<HTMLElement> =>
  opened('/repositories', '/api/checkouts', {
    role: 'reader',
    repositories: [],
    projects: null,
    next: null,
  });

const widths = (shown: HTMLElement, selector: string): string[] =>
  [...shown.querySelectorAll(selector)].map(
    found => getComputedStyle(found).maxWidth
  );

describe('running text', () => {
  it('holds every paragraph to a measure of 55 characters', async () => {
    // Arrange
    const shown = await emptyCheckoutsPage();

    // Act
    const measures = widths(shown, 'p');

    // Assert
    expect(measures).toEqual(['360.938px', '360.938px', '360.938px']);
  });

  it.each([
    [
      'the People page',
      '/people',
      '/api/accounts',
      'People',
      {
        accounts: [
          {
            id: 'a_1',
            name: 'Ada Example',
            email: 'ada@example.com',
            on: true,
            passwordSet: true,
            lastSignedInAt: '2026-03-01T11:00:00.000Z',
            own: false,
          },
        ],
      },
    ],
    [
      'the page a setup link opens',
      '/set-password#a-made-up-link',
      '/api/setup-links/opening',
      'Set your password',
      {name: 'Ada Example', email: 'ada@example.com'},
    ],
  ])(
    'holds every paragraph of %s to a measure of 55 characters',
    async (_page, path, request, heading, answer) => {
      // Arrange
      const shown = await opened(path, request, answer);

      // Act
      const measures = widths(shown, 'p');

      // Assert
      expect(shown.querySelector('h1')?.textContent.trim()).toBe(heading);
      expect(measures.filter(measure => measure !== '360.938px')).toEqual([]);
    }
  );

  it('holds every step of a list of steps to a measure of 55 characters', async () => {
    // Arrange
    const shown = await emptyCheckoutsPage();

    // Act
    const measures = widths(shown, 'ol > li');

    // Assert
    expect(measures).toEqual([
      '360.938px',
      '360.938px',
      '360.938px',
      '360.938px',
    ]);
  });

  it('holds the goal set apart under "written by the agent or developer" to a measure of 55 characters', () => {
    // Arrange
    const fixture = TestBed.createComponent(WrittenText);
    fixture.componentRef.setInput('text', 'Say who sealed a record');
    fixture.detectChanges();

    // Act
    const measures = widths(fixture.nativeElement as HTMLElement, 'blockquote');

    // Assert
    expect(measures).toEqual(['360.938px']);
  });

  it('holds the sentence beside a mark to a measure of 55 characters', () => {
    // Arrange
    const fixture = TestBed.createComponent(TrustMark);
    fixture.componentRef.setInput('mark', 'verified');
    fixture.detectChanges();
    const says = (fixture.nativeElement as HTMLElement).querySelector(
      '.mark-says'
    );
    if (says === null) throw new Error('No sentence is beside the mark.');

    // Act
    const style = getComputedStyle(says);

    // Assert
    expect([style.display, style.maxWidth]).toEqual(['block', '360.938px']);
  });

  it('keeps the measure at 55 characters when the text is at 200%', async () => {
    // Arrange
    document.documentElement.style.fontSize = '200%';

    // Act
    const shown = await emptyCheckoutsPage();

    // Assert
    expect(widths(shown, 'p, ol > li')).toEqual(
      Array.from({length: 7}, () => '721.875px')
    );
  });

  it('sets the sentence beside a mark at the size of running text, 13.125 pixels', () => {
    // Arrange
    const fixture = TestBed.createComponent(TrustMark);
    fixture.componentRef.setInput('mark', 'signed');

    // Act
    fixture.detectChanges();

    // Assert
    const says = (fixture.nativeElement as HTMLElement).querySelector(
      '.mark-says'
    );
    if (says === null) throw new Error('No sentence is beside the mark.');
    const style = getComputedStyle(says);
    expect([style.fontFamily, style.fontSize, style.lineHeight]).toEqual([
      'Inter, Segoe UI Variable Text, Segoe UI, -apple-system, BlinkMacSystemFont, system-ui, Helvetica Neue, sans-serif',
      '13.125px',
      '18.75px',
    ]);
  });
});

const RECEIVED = '2026-03-01T11:00:00.000Z';

/** A run's page as the server gives it, with nothing written by people. */
const runPage = (): Promise<HTMLElement> =>
  opened('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', {
    id: 'r_1',
    loop: 'ship',
    level: 'results',
    state: 'completed',
    mark: 'verified',
    receivedAt: RECEIVED,
    checkedAt: RECEIVED,
    phases: [{name: 'build', checks: [{name: 'command:test', passed: true}]}],
  });

/** A checkout's page with one run. */
const checkoutPage = (): Promise<HTMLElement> =>
  opened('/checkouts/c1', '/api/checkouts/c1/runs', {
    role: 'reader',
    checkout: {id: 'c1', repository: 'shop', revoked: false},
    runs: [
      {
        id: 'r_1',
        loop: 'ship',
        state: 'completed',
        mark: 'signed',
        receivedAt: RECEIVED,
        checkedAt: RECEIVED,
      },
    ],
    refusals: [],
    next: null,
  });

/** The list of checkouts with one repository. */
const checkoutsPage = (): Promise<HTMLElement> =>
  opened('/repositories', '/api/checkouts', {
    role: 'reader',
    repositories: [
      {
        name: 'shop',
        checkouts: [
          {id: 'c1', level: 'results', lastRecordAt: RECEIVED, revoked: false},
        ],
      },
    ],
    projects: null,
    next: null,
  });

function checkAgain(shown: HTMLElement): HTMLButtonElement {
  const found = [...shown.querySelectorAll('button')].find(
    button => button.textContent.trim() === 'Check again'
  );
  if (found === undefined) throw new Error('No button says "Check again".');
  return found;
}

/** A button's height, its least height, and the room above and below its label. */
function boxOf(found: Element): string[] {
  const style = getComputedStyle(found);
  return [style.height, style.minHeight, style.paddingTop, style.paddingBottom];
}

/** Each table of a page, as the role, the name and the place in the order of Tab of the box it sits in. */
const tableBoxes = (shown: HTMLElement): Array<Array<string | number | null>> =>
  [...shown.querySelectorAll('table')].map(table => {
    const box = table.parentElement;
    if (box === null) throw new Error('A table sits in nothing.');
    return [
      box.getAttribute('role'),
      box.getAttribute('aria-label'),
      box.tabIndex,
      getComputedStyle(box).overflowX,
    ];
  });

describe('the "Check again" button', () => {
  it('grows with its label when the text is at 200%, with room above and below it', async () => {
    // Arrange
    document.documentElement.style.fontSize = '200%';
    const shown = await runPage();

    // Act
    const box = boxOf(checkAgain(shown));

    // Assert
    expect(box).toEqual(['auto', '80px', '16px', '16px']);
  });

  it('is at least 40 pixels tall at the default text size, as before', async () => {
    // Arrange
    const shown = await runPage();

    // Act
    const box = boxOf(checkAgain(shown));

    // Assert
    expect(box).toEqual(['auto', '40px', '8px', '8px']);
  });
});

/** The button on a page that says `label`. */
function buttonSaying(shown: HTMLElement, label: string): HTMLButtonElement {
  const found = [...shown.querySelectorAll('button')].find(
    button => button.textContent.trim() === label
  );
  if (found === undefined) throw new Error(`No button says "${label}".`);
  return found;
}

/** The sign-in page, with its filled "Sign in" button. */
async function signInPage(): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(SignInPage);
  fixture.detectChanges();
  // The page learns how to sign in from the server, a task after it is made.
  await new Promise(resolve => setTimeout(resolve, 0));
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/**
 * The header once the server has answered as a signed-in reader, with its text button "Account", which opens the account menu. The page and the
 * test's harness each show the list of checkouts, so each asks for it once.
 */
async function signedInHeader(): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  await harness.navigateByUrl('/repositories');
  for (const asked of server.match('/api/checkouts')) {
    asked.flush({
      role: 'reader',
      repositories: [],
      projects: null,
      next: null,
    });
  }
  await fixture.whenStable();
  fixture.detectChanges();
  const header = (fixture.nativeElement as HTMLElement).querySelector('header');
  if (header === null) throw new Error('The page has no header.');
  return header;
}

describe('the filled and text buttons', () => {
  it('grow "Sign in", a filled button, with its label when the text is at 200%', async () => {
    // Arrange
    document.documentElement.style.fontSize = '200%';
    const shown = await signInPage();

    // Act
    const box = boxOf(buttonSaying(shown, 'Sign in'));

    // Assert
    expect(box).toEqual(['auto', '80px', '16px', '16px']);
  });

  it('keep "Sign in" at least 40 pixels tall at the default text size, as before', async () => {
    // Arrange
    const shown = await signInPage();

    // Act
    const box = boxOf(buttonSaying(shown, 'Sign in'));

    // Assert
    expect(box).toEqual(['auto', '40px', '8px', '8px']);
  });

  it('grow "Account", the text button that opens the account menu, with its label when the text is at 200%', async () => {
    // Arrange
    document.documentElement.style.fontSize = '200%';
    const shown = await signedInHeader();

    // Act
    const box = boxOf(buttonSaying(shown, 'Account'));

    // Assert
    expect(box).toEqual(['auto', '80px', '16px', '16px']);
  });

  it('keep "Account", the text button that opens the account menu, at least 40 pixels tall at the default text size, as "Sign out" was', async () => {
    // Arrange
    const shown = await signedInHeader();

    // Act
    const box = boxOf(buttonSaying(shown, 'Account'));

    // Assert
    expect(box).toEqual(['auto', '40px', '8px', '8px']);
  });
});

describe('the two forms of the sign-in page', () => {
  it('holds every paragraph beside them to a measure of 55 characters', async () => {
    // Arrange
    const shown = await signInPage();

    // Act
    const measures = widths(shown, 'p');

    // Assert
    expect(shown.querySelectorAll('form')).toHaveLength(2);
    expect(measures.length).toBeGreaterThan(0);
    expect([...new Set(measures)]).toEqual(['360.938px']);
  });

  it.each([
    ['at the default text size', '100%', ['auto', '40px', '8px', '8px']],
    ['when the text is at 200%', '200%', ['auto', '80px', '16px', '16px']],
  ])(
    'keep room above and below the label of "Sign in with a key" %s',
    async (_size, fontSize, room) => {
      // Arrange
      document.documentElement.style.fontSize = fontSize;
      const shown = await signInPage();

      // Act
      const box = boxOf(buttonSaying(shown, 'Sign in with a key'));

      // Assert
      expect(box).toEqual(room);
    }
  );
});

describe('headings and the name of the site', () => {
  it('breaks the name of the site only where a word cannot fit', () => {
    // Arrange
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const name = (fixture.nativeElement as HTMLElement).querySelector(
      '.product'
    );
    if (name === null) throw new Error('The site is not named.');

    // Act
    const wrapping = getComputedStyle(name).overflowWrap;

    // Assert
    expect(wrapping).toBe('break-word');
  });

  it('lets the name of the site and "Sign out" go onto two lines rather than squeeze the name', () => {
    // Arrange
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const header = (fixture.nativeElement as HTMLElement).querySelector(
      'header'
    );
    if (header === null) throw new Error('The page has no header.');

    // Act
    const wrapping = getComputedStyle(header).flexWrap;

    // Assert
    expect(wrapping).toBe('wrap');
  });

  it("breaks the headings of a checkout's page only where a word cannot fit", async () => {
    // Arrange
    const shown = await checkoutPage();

    // Act
    const wrapping = [...shown.querySelectorAll('h1, h2')].map(
      heading => getComputedStyle(heading).overflowWrap
    );

    // Assert
    expect(wrapping).toEqual(['break-word', 'break-word']);
  });

  it("breaks a run's heading, which holds its id, only where a word cannot fit", async () => {
    // Arrange
    const shown = await runPage();

    // Act
    const wrapping = [...shown.querySelectorAll('h1')].map(
      heading => getComputedStyle(heading).overflowWrap
    );

    // Assert
    expect(wrapping).toEqual(['break-word']);
  });

  it('still lets running text break anywhere, keeping its measure', async () => {
    // Arrange
    const shown = await emptyCheckoutsPage();

    // Act
    const wrapping = [...shown.querySelectorAll('p')].map(
      paragraph => getComputedStyle(paragraph).overflowWrap
    );

    // Assert
    expect(wrapping).toEqual(['anywhere', 'anywhere', 'anywhere']);
  });
});

describe('a table', () => {
  it('sits on a checkout\'s page in a box named "Runs" that Tab reaches and that scrolls sideways', async () => {
    // Arrange
    const shown = await checkoutPage();

    // Act
    const boxes = tableBoxes(shown);

    // Assert
    expect(boxes).toEqual([['region', 'Runs', 0, 'auto']]);
  });

  it('sits on the list of checkouts in a box named for its repository that Tab reaches and that scrolls sideways', async () => {
    // Arrange
    const shown = await checkoutsPage();

    // Act
    const boxes = tableBoxes(shown);

    // Assert
    expect(boxes).toEqual([['region', 'Checkouts of shop', 0, 'auto']]);
  });

  it("is laid out as cards below a width of 40 times the browser's text size", () => {
    // Arrange
    const rules = [...document.styleSheets].flatMap(sheet => [
      ...sheet.cssRules,
    ]);

    // Act
    const conditions = rules
      .filter(rule => rule instanceof CSSMediaRule)
      .filter(rule => rule.cssText.includes('.rows'))
      .map(rule => rule.conditionText);

    // Assert
    expect(conditions).toEqual(['(width < 40em)']);
  });
});

describe('the navigation bar', () => {
  it("is folded behind its button below a width of 36 times the browser's text size, and shown there once unfolded", () => {
    // Arrange
    const rules = [...document.styleSheets].flatMap(sheet => [
      ...sheet.cssRules,
    ]);

    // Act
    const folding = rules
      .filter(rule => rule instanceof CSSMediaRule)
      .filter(rule => rule.cssText.includes('nav.unfolded'))
      .map(rule => [
        rule.conditionText,
        [...rule.cssRules]
          .filter(inner => inner instanceof CSSStyleRule)
          .filter(inner => /\bnav\b|\.unfold\b/.test(inner.selectorText))
          .map(inner => [inner.selectorText, inner.style.display]),
      ]);

    // Assert
    expect(folding).toEqual([
      [
        '(width < 36em)',
        [
          ['header.frame button.unfold', 'inline-flex'],
          ['header.frame nav', 'none'],
          ['header.frame nav.unfolded', 'flex'],
        ],
      ],
    ]);
  });
});

/** The list of checkouts as an administrator sees it, with the form that makes a link code. */
const administratorsCheckoutsPage = (): Promise<HTMLElement> =>
  opened('/repositories', '/api/checkouts', {
    role: 'administrator',
    repositories: [],
    projects: null,
    next: null,
  });

/** A checkout's page as an administrator sees it, with "Revoke". */
const administratorsCheckoutPage = (): Promise<HTMLElement> =>
  opened('/checkouts/c1', '/api/checkouts/c1/runs', {
    role: 'administrator',
    checkout: {id: 'c1', repository: 'shop', revoked: false},
    runs: [],
    refusals: [],
    next: null,
  });

/** The height of one line of a button's label. */
const labelLineOf = (found: Element): string =>
  getComputedStyle(found).lineHeight;

describe("the line of a button's label", () => {
  it('is 20 pixels for "Check again", an outlined button, at the default text size', async () => {
    // Arrange
    const shown = await runPage();

    // Act
    const line = labelLineOf(checkAgain(shown));

    // Assert
    expect(line).toBe('20px');
  });

  it('is 20 pixels for "Revoke", an outlined button, at the default text size', async () => {
    // Arrange
    const shown = await administratorsCheckoutPage();

    // Act
    const line = labelLineOf(buttonSaying(shown, 'Revoke'));

    // Assert
    expect(line).toBe('20px');
  });

  it('is 20 pixels for "Sign in", a filled button, at the default text size', async () => {
    // Arrange
    const shown = await signInPage();

    // Act
    const line = labelLineOf(buttonSaying(shown, 'Sign in'));

    // Assert
    expect(line).toBe('20px');
  });

  it('is 20 pixels for "Account", the text button that opens the account menu, at the default text size', async () => {
    // Arrange
    const shown = await signedInHeader();

    // Act
    const line = labelLineOf(buttonSaying(shown, 'Account'));

    // Assert
    expect(line).toBe('20px');
  });

  it('is 40 pixels for "Check again" when the text is at 200%, under its least height of 80 with the room around it', async () => {
    // Arrange
    document.documentElement.style.fontSize = '200%';
    const shown = await runPage();

    // Act
    const line = labelLineOf(checkAgain(shown));

    // Assert
    expect(line).toBe('40px');
  });
});

describe('the hint under the Repository field', () => {
  it('is laid out in the flow of the form, so what follows starts below its last line', async () => {
    // Arrange
    const shown = await administratorsCheckoutsPage();
    buttonSaying(shown, 'Link a checkout').click();
    harness.detectChanges();
    const hint = shown.querySelector('mat-hint');
    if (hint?.parentElement == null) throw new Error('The field has no hint.');

    // Act
    const position = getComputedStyle(hint.parentElement).position;

    // Assert
    expect(position).toBe('static');
  });
});
