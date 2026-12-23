import {
  HttpResponse,
  provideHttpClient,
  withInterceptors,
  type HttpInterceptorFn,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import {Component, type OnDestroy, ViewEncapsulation} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {MATERIAL_ANIMATIONS} from '@angular/material/core';
import {provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import axe from 'axe-core';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {typeInto} from '../testing/page_parts.js';
import {systemPrefers} from '../testing/system_preference.js';
import {App} from './app.js';
import {ClubhouseApi} from './clubhouse_api.js';
import {routes} from './routes.js';
import {SignInPage} from './sign_in_page.js';

/** The page's own stylesheet, which a unit test does not load by itself; the colours a test gives the page go with it. */
@Component({
  selector: 'clubhouse-look-styles',
  template: '',
  styleUrl: '../styles.scss',
  encapsulation: ViewEncapsulation.None,
})
class PageStyles implements OnDestroy {
  ngOnDestroy(): void {
    document.documentElement.removeAttribute('style');
  }
}

/** The colours the page is given in each scheme, and how a browser says each one a test asks for. */
const SCHEMES = {
  dark: {
    given: {
      paper: '#12141c',
      panel: '#1a1d28',
      ink: '#eeeef4',
      soft: '#9ea2b4',
      rule: '#2a2e3d',
      track: '#cfd2e0',
      accent: '#a98bf5',
      proceed: '#2fd6c8',
      caution: '#e8a942',
      danger: '#f2766c',
      unlit: '#585c70',
    },
    paper: 'rgb(18, 20, 28)',
    panel: 'rgb(26, 29, 40)',
    ink: 'rgb(238, 238, 244)',
    soft: 'rgb(158, 162, 180)',
    rule: 'rgb(42, 46, 61)',
    accent: 'rgb(169, 139, 245)',
    onAccent: 'rgb(18, 20, 28)',
    proceed: 'rgb(47, 214, 200)',
    danger: 'rgb(242, 118, 108)',
  },
  light: {
    given: {
      paper: '#f7f6fb',
      panel: '#ffffff',
      ink: '#1e2230',
      soft: '#5b6072',
      rule: '#e4e2ee',
      track: '#2f3546',
      accent: '#6d3fc0',
      proceed: '#06756e',
      caution: '#935700',
      danger: '#c0362c',
      unlit: '#a8a9b8',
    },
    paper: 'rgb(247, 246, 251)',
    panel: 'rgb(255, 255, 255)',
    ink: 'rgb(30, 34, 48)',
    soft: 'rgb(91, 96, 114)',
    rule: 'rgb(228, 226, 238)',
    accent: 'rgb(109, 63, 192)',
    onAccent: 'rgb(255, 255, 255)',
    proceed: 'rgb(6, 117, 110)',
    danger: 'rgb(192, 54, 44)',
  },
} as const;

const BODY_FONT =
  'Inter, Segoe UI Variable Text, Segoe UI, -apple-system, BlinkMacSystemFont, system-ui, Helvetica Neue, sans-serif';
const HEADING_FONT =
  'Inter, Segoe UI Variable Display, Segoe UI, -apple-system, BlinkMacSystemFont, system-ui, Helvetica Neue, sans-serif';
const MONOSPACE_FONT =
  'Cascadia Code, Cascadia Mono, ui-monospace, SF Mono, Menlo, Consolas, monospace';

/** A line of each lucide icon that no other icon on the page has. */
const ICON = {
  projects: 'M8 10v4',
  repositories: 'M15 6a9 9 0 0 0-9 9V3',
  runs: 'M21 9H3',
  pages: 'M4 5h16',
  account: 'M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662',
  add: 'M12 5v14',
  sun: 'M12 2v2',
  moon: 'M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401',
} as const;

const RECEIVED = '2026-03-01T11:00:00.000Z';

const run = {
  id: 'r_1',
  checkout: 'c1',
  repository: 'acme/shop',
  loop: 'ship',
  state: 'completed',
  mark: 'signed',
  receivedAt: RECEIVED,
  checkedAt: RECEIVED,
};

const project = {
  id: 'p_1',
  name: 'Shop',
  repositories: ['acme/shop'],
  people: ['ada@example.com'],
  latestRuns: [run],
  attention: [],
};

let harness: RouterTestingHarness;
let server: HttpTestingController;

/** What the server says of how to sign in and who is signed in. */
let session: object;

/** Answers the open address that says who is signed in; every other request waits for the test. */
const sayingWhoIsSignedIn: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' && request.url === '/api/session'
    ? of(new HttpResponse({status: 200, body: session}))
    : next(request);

beforeEach(async () => {
  TestBed.resetTestingModule();
  systemPrefers('light');
  session = {
    way: 'company',
    caller: {role: 'administrator', name: 'Grace Hopper', account: false},
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sayingWhoIsSignedIn])),
      provideHttpClientTesting(),
      provideRouter(routes),
      // Menus and the dialog open and close at once, with no animation to wait for.
      {provide: MATERIAL_ANIMATIONS, useValue: {animationsDisabled: true}},
    ],
  });
  TestBed.createComponent(PageStyles).detectChanges();
  server = TestBed.inject(HttpTestingController);
  harness = await RouterTestingHarness.create();
  await TestBed.inject(ClubhouseApi).session();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset['theme'];
});

/** Gives the page the colours of a scheme, as its copy of the theme does. */
function coloured(scheme: keyof typeof SCHEMES): void {
  for (const [name, colour] of Object.entries(SCHEMES[scheme].given)) {
    document.documentElement.style.setProperty(`--${name}`, colour);
  }
  document.documentElement.style.colorScheme = scheme;
}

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

const projectPage = (): Promise<HTMLElement> =>
  opened('/projects/p_1', '/api/projects/p_1', project);

const projectsPage = (): Promise<HTMLElement> =>
  opened('/projects', '/api/projects', {projects: [project]});

const repositoriesPage = (): Promise<HTMLElement> =>
  opened('/repositories', '/api/checkouts', {
    role: 'administrator',
    repositories: [
      {
        name: 'acme/shop',
        checkouts: [
          {id: 'c1', level: 'results', lastRecordAt: RECEIVED, revoked: false},
        ],
      },
    ],
    projects: null,
    next: null,
  });

const runsPageWith = (state: string): Promise<HTMLElement> =>
  opened('/runs', '/api/runs', {runs: [{...run, state}], next: null});

const runsPage = (): Promise<HTMLElement> => runsPageWith('completed');

const checkoutPageWith = (refusals: readonly object[]): Promise<HTMLElement> =>
  opened('/checkouts/c1', '/api/checkouts/c1/runs', {
    role: 'administrator',
    checkout: {id: 'c1', repository: 'acme/shop', revoked: false},
    runs: [run],
    refusals,
    next: null,
  });

const checkoutPage = (): Promise<HTMLElement> => checkoutPageWith([]);

const runPageWith = (mark: string): Promise<HTMLElement> =>
  opened('/checkouts/c1/runs/r_1', '/api/checkouts/c1/runs/r_1', {
    ...run,
    mark,
    level: 'results',
    phases: [
      {
        name: 'Build it',
        checks: [
          {name: 'tests', passed: true},
          {name: 'lint', passed: false},
        ],
      },
    ],
  });

const runPage = (): Promise<HTMLElement> => runPageWith('signed');

/** The Tickets page with one ticket in `state`, and its form for a ticket, which holds a chooser and a field of several lines. */
async function ticketsPageWith(state: string): Promise<HTMLElement> {
  await harness.navigateByUrl('/tickets');
  const list = await vi.waitFor(() => server.expectOne('/api/tickets'));
  list.flush({
    tickets: [
      {
        key: 'T-12',
        title: 'Fix the till',
        state,
        assignee: null,
        assigneeInProject: false,
        project: {id: 'p_1', name: 'Shop'},
      },
    ],
    next: null,
  });
  const choice = await vi.waitFor(() => server.expectOne('/api/projects'));
  choice.flush({projects: [project]});
  await harness.fixture.whenStable();
  harness.detectChanges();
  const shown = harness.routeNativeElement;
  if (shown === null) throw new Error('No page is shown.');
  return shown;
}

/** The ticket T-12 in `state`, with no run on it, as the server gives it. */
const ticketIn = (state: string): object => ({
  key: 'T-12',
  title: 'Fix the till',
  description: '',
  state,
  assignee: null,
  assigneeInProject: false,
  project: {id: 'p_1', name: 'Shop'},
  madeBy: 'grace@example.com',
  madeAt: RECEIVED,
  changedAt: RECEIVED,
  version: 1,
  runs: [],
});

/** The page of the ticket T-12 in `state` as a reader sees it, who is shown the state among the ticket's facts. */
async function ticketPageWith(state: string): Promise<HTMLElement> {
  session = {
    way: 'company',
    caller: {role: 'reader', name: 'Ada Lovelace', account: false},
  };
  await TestBed.inject(ClubhouseApi).session();
  return opened('/tickets/T-12', '/api/tickets/T-12', ticketIn(state));
}

/** Asks to delete the ticket T-12 on its page, and gives the surface of the dialog that asks. */
async function deleteTicketDialog(): Promise<HTMLElement> {
  await harness.navigateByUrl('/tickets/T-12');
  const own = await vi.waitFor(() => server.expectOne('/api/tickets/T-12'));
  own.flush(ticketIn('open'));
  const people = await vi.waitFor(() => server.expectOne('/api/projects/p_1'));
  people.flush(project);
  await harness.fixture.whenStable();
  harness.detectChanges();
  const shown = harness.routeNativeElement;
  if (shown === null) throw new Error('No page is shown.');
  control(shown, 'Delete').click();
  harness.detectChanges();
  await vi.waitFor(() => one(document, '[role=alertdialog]'));
  harness.detectChanges();
  return one(document, '[role=alertdialog] .mat-mdc-dialog-surface');
}

/**
 * How a browser says the tint, the edge and the text of a badge in each tone a ticket's state takes, in each scheme:
 * 8 parts in 100 of the tone, 25 parts in 100 of it, and 82 parts of it with 18 of ink.
 */
const TICKET_TONES = {
  dark: {
    soft: [
      'color(srgb 0.619608 0.635294 0.705882 / 0.08)',
      'color(srgb 0.619608 0.635294 0.705882 / 0.25)',
      'color(srgb 0.676078 0.688941 0.751059)',
    ],
    accent: [
      'color(srgb 0.662745 0.545098 0.960784 / 0.08)',
      'color(srgb 0.662745 0.545098 0.960784 / 0.25)',
      'color(srgb 0.711451 0.61498 0.960078)',
    ],
    proceed: [
      'color(srgb 0.184314 0.839216 0.784314 / 0.08)',
      'color(srgb 0.184314 0.839216 0.784314 / 0.25)',
      'color(srgb 0.319137 0.856157 0.815373)',
    ],
  },
  light: {
    soft: [
      'color(srgb 0.356863 0.376471 0.447059 / 0.08)',
      'color(srgb 0.356863 0.376471 0.447059 / 0.25)',
      'color(srgb 0.313804 0.332706 0.400471)',
    ],
    accent: [
      'color(srgb 0.427451 0.247059 0.752941 / 0.08)',
      'color(srgb 0.427451 0.247059 0.752941 / 0.25)',
      'color(srgb 0.371686 0.226588 0.651294)',
    ],
    proceed: [
      'color(srgb 0.0235294 0.458824 0.431373 / 0.08)',
      'color(srgb 0.0235294 0.458824 0.431373 / 0.25)',
      'color(srgb 0.0404706 0.400235 0.387608)',
    ],
  },
} as const;

/** How a browser says ink at 38 parts in 100, the tone Material gives what a field that is not available holds, in each scheme. */
const DIMMED_INK = {
  dark: 'color(srgb 0.933333 0.933333 0.956863 / 0.38)',
  light: 'color(srgb 0.117647 0.133333 0.188235 / 0.38)',
} as const;

/** What a server that takes keys says once an administrator signed in with an account. */
const WITH_AN_ACCOUNT = {
  way: 'keys',
  caller: {role: 'administrator', name: 'Grace Example', account: true},
};

/** The People page with one account, which may be switched off. */
function peoplePage(): Promise<HTMLElement> {
  session = WITH_AN_ACCOUNT;
  return opened('/people', '/api/accounts', {
    accounts: [
      {
        id: 'a_1',
        name: 'Ada Example',
        email: 'ada@example.com',
        on: true,
        passwordSet: true,
        lastSignedInAt: RECEIVED,
        own: false,
      },
    ],
  });
}

const setPasswordPage = (): Promise<HTMLElement> =>
  opened('/set-password#a-made-up-link', '/api/setup-links/opening', {
    name: 'Ada Example',
    email: 'ada@example.com',
  });

/** The page that sets a password, once the server refused one. */
async function setPasswordPageRefusing(): Promise<HTMLElement> {
  const shown = await setPasswordPage();
  typeInto(shown, 'New password', 'some made up words');
  harness.detectChanges();
  control(shown, 'Set password').click();
  server
    .expectOne('/api/setup-links/password')
    .flush(
      {reason: 'A password has 15 to 128 characters. Nothing was changed.'},
      {status: 400, statusText: 'Bad Request'}
    );
  await harness.fixture.whenStable();
  harness.detectChanges();
  return shown;
}

/** The page that changes a password, as it is opened; it asks the server for nothing. */
async function changePasswordPage(): Promise<HTMLElement> {
  session = WITH_AN_ACCOUNT;
  await harness.navigateByUrl('/change-password');
  const shown = harness.routeNativeElement;
  if (shown === null) throw new Error('No page is shown.');
  return shown;
}

/** The sign-in page of a server that takes keys, with its two forms. */
async function signInPage(): Promise<HTMLElement> {
  session = {way: 'keys', caller: null};
  const fixture = TestBed.createComponent(SignInPage);
  fixture.detectChanges();
  // The page learns how to sign in from the server, a task after it is made.
  await new Promise(resolve => setTimeout(resolve, 0));
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/** Asks to switch off the account on the People page, and gives the surface of the dialog that asks. */
async function switchOffDialog(): Promise<HTMLElement> {
  const shown = await peoplePage();
  control(shown, 'Switch off').click();
  harness.detectChanges();
  await vi.waitFor(() => one(document, '[role=alertdialog]'));
  harness.detectChanges();
  return one(document, '[role=alertdialog] .mat-mdc-dialog-surface');
}

/** The page of repositories where no checkout is linked, which says how to link the first. */
const repositoriesPageEmpty = (): Promise<HTMLElement> =>
  opened('/repositories', '/api/checkouts', {
    role: 'administrator',
    repositories: [],
    projects: null,
    next: null,
  });

/** The checkout's page with the question before revoking open. */
async function checkoutPageRevoking(): Promise<HTMLElement> {
  const shown = await checkoutPage();
  control(shown, 'Revoke').click();
  harness.detectChanges();
  return shown;
}

/** The project's page with the form that adds a repository open. */
async function projectPageAdding(): Promise<HTMLElement> {
  const shown = await projectPage();
  control(shown, 'Add').click();
  harness.detectChanges();
  return shown;
}

const NO_CONTENT = {status: 204, statusText: 'No Content'};

/** The project's page once "acme/api" was added in its form, and the request it then makes for the project again. */
async function projectPageAdded(): Promise<[HTMLElement, TestRequest]> {
  const shown = await projectPageAdding();
  const field = one(shown, 'input[name=repository]');
  if (!(field instanceof HTMLInputElement)) throw new Error('No field.');
  field.value = 'acme/api';
  field.dispatchEvent(new Event('input'));
  control(shown, 'Add the repository').click();
  server.expectOne('/api/projects/p_1/repositories').flush(null, NO_CONTENT);
  const again = await vi.waitFor(() => server.expectOne('/api/projects/p_1'));
  harness.detectChanges();
  return [shown, again];
}

/** The header of the whole page, at the list of runs. */
async function header(): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  await harness.navigateByUrl('/runs');
  for (const asked of server.match('/api/runs')) {
    asked.flush({runs: [], next: null});
  }
  await fixture.whenStable();
  fixture.detectChanges();
  return one(fixture.nativeElement as HTMLElement, 'header');
}

/** The first element that `selector` finds within `within`. */
function one(within: ParentNode, selector: string): HTMLElement {
  const found = within.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`Nothing is found by "${selector}".`);
  return found;
}

/** The first link or button within `within` that says `label`. */
function control(within: ParentNode, label: string): HTMLElement {
  const found = [...within.querySelectorAll<HTMLElement>('a, button')].find(
    candidate => candidate.textContent.trim() === label
  );
  if (found === undefined) throw new Error(`No control says "${label}".`);
  return found;
}

/** Opens the menu on the project's first row, and gives its panel. */
async function rowMenu(shown: HTMLElement): Promise<HTMLElement> {
  one(shown, 'button[aria-label="Actions for acme/shop"]').click();
  harness.detectChanges();
  return vi.waitFor(() => one(document, '[role=menu]'));
}

/** Asks to remove the first repository of the project `shown`, and gives the surface of the dialog that asks. */
async function removeDialogOn(shown: HTMLElement): Promise<HTMLElement> {
  const menu = await rowMenu(shown);
  one(menu, '[role=menuitem]').click();
  harness.detectChanges();
  await vi.waitFor(() => one(document, '[role=alertdialog]'));
  harness.detectChanges();
  return one(document, '[role=alertdialog] .mat-mdc-dialog-surface');
}

const removeDialog = async (): Promise<HTMLElement> =>
  removeDialogOn(await projectPage());

/** The elements within `within` that hold `text` and nothing else. */
const holding = (within: ParentNode, text: string): Element[] =>
  [...within.querySelectorAll('*')].filter(
    found => found.children.length === 0 && found.textContent.trim() === text
  );

/** The fonts of the elements within `within` that hold `text` and nothing else. */
const fontsOf = (within: ParentNode, text: string): string[] =>
  holding(within, text).map(found => getComputedStyle(found).fontFamily);

/** The style rules of the page, each with the width it needs, or '' for one that always holds. */
function rulesByWidth(): Array<{
  readonly width: string;
  readonly rule: CSSStyleRule;
}> {
  const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
  const always = rules
    .filter(rule => rule instanceof CSSStyleRule)
    .map(rule => ({width: '', rule}));
  const atSomeWidth = rules
    .filter(rule => rule instanceof CSSMediaRule)
    .flatMap(media =>
      [...media.cssRules]
        .filter(rule => rule instanceof CSSStyleRule)
        .map(rule => ({width: media.conditionText, rule}))
    );
  return [...always, ...atSomeWidth];
}

/** An element's surface: its colour, its edge's width and colour, and its corner. */
function surface(found: Element): string[] {
  const style = getComputedStyle(found);
  return [
    style.backgroundColor,
    style.borderTopWidth,
    style.borderTopColor,
    style.borderTopLeftRadius,
  ];
}

/** The icons a control shows that assistive technology is told to pass over, and whether each has the line `line`. */
const iconsOf = (found: Element, line: string): boolean[] =>
  [...found.querySelectorAll('svg')]
    .filter(icon => icon.closest('[aria-hidden="true"]') !== null)
    .map(icon => icon.querySelector(`path[d="${line}"]`) !== null);

describe.each(['dark', 'light'] as const)('in the %s scheme', scheme => {
  const colours = SCHEMES[scheme];

  beforeEach(() => {
    coloured(scheme);
  });

  it('the page is paper, with its text in ink', () => {
    // Act
    const style = getComputedStyle(document.body);

    // Assert
    expect([style.backgroundColor, style.color]).toEqual([
      colours.paper,
      colours.ink,
    ]);
  });

  it.each([
    ['a time', 'td time', runsPage],
    ['a column heading', 'th', runsPage],
    ['a hint', 'mat-hint', projectPageAdding],
    ['the name of a fact', 'dt', runPage],
    ['when a record was last checked', '.trust .note', runPage],
  ])('%s is soft', async (_what, selector, page) => {
    // Arrange
    const shown = await page();

    // Act
    const {color} = getComputedStyle(one(shown, selector));

    // Assert
    expect(color).toBe(colours.soft);
  });

  it('a count is soft', async () => {
    // Arrange
    const shown = await projectsPage();

    // Act
    const drawn = holding(shown, '1 person').map(
      found => getComputedStyle(found).color
    );

    // Assert
    expect(drawn).toEqual([colours.soft]);
  });

  it.each([
    ['a project', '.projects > li', projectsPage],
    ['a list', '.listed', projectPage],
    ['an explanation', '.help-says', projectPage],
    ['how far a record can be trusted', '.trust', runPage],
  ])(
    'the card of %s is a panel edged with a line of rule, with the viewer’s corner',
    async (_what, selector, page) => {
      // Arrange
      const shown = await page();

      // Act
      const drawn = surface(one(shown, selector));

      // Assert
      expect(drawn).toEqual([colours.panel, '1px', colours.rule, '10px']);
    }
  );

  it('the card that asks before revoking is a panel edged with a line of danger, with the viewer’s corner', async () => {
    // Arrange
    const shown = await checkoutPageRevoking();

    // Act
    const drawn = surface(one(shown, '.confirm'));

    // Assert
    expect(drawn).toEqual([colours.panel, '1px', colours.danger, '10px']);
  });

  it('a link is accent', async () => {
    // Arrange
    const shown = await runsPage();

    // Act
    const {color} = getComputedStyle(control(shown, 'r_1'));

    // Assert
    expect(color).toBe(colours.accent);
  });

  it('a problem is danger', async () => {
    // Arrange
    const shown = await projectPageAdding();
    control(shown, 'Add the repository').click();
    harness.detectChanges();

    // Act
    const {color} = getComputedStyle(one(shown, '.problem'));

    // Assert
    expect(color).toBe(colours.danger);
  });

  it('a check that passed is proceed, and one that failed is danger', async () => {
    // Arrange
    const shown = await runPage();

    // Act
    const drawn = ['passed', 'failed'].map(word =>
      holding(shown, word).map(found => getComputedStyle(found).color)
    );

    // Assert
    expect(drawn).toEqual([[colours.proceed], [colours.danger]]);
  });

  it('a table is a panel edged with a line of rule, with the viewer’s corner', async () => {
    // Arrange
    const shown = await runsPage();

    // Act
    const drawn = surface(one(shown, '.table-area'));

    // Assert
    expect(drawn).toEqual([colours.panel, '1px', colours.rule, '10px']);
  });

  it('a menu is a panel edged with a line of rule, with the viewer’s corner', async () => {
    // Arrange
    const menu = await rowMenu(await projectPage());

    // Act
    const drawn = surface(menu);

    // Assert
    expect(drawn).toEqual([colours.panel, '1px', colours.rule, '10px']);
  });

  it.each([
    ['a removal', removeDialog],
    ['an account is switched off', switchOffDialog],
  ])(
    'the dialog that asks before %s is a panel edged with a line of rule, with the viewer’s corner',
    async (_what, asking) => {
      // Arrange
      const dialog = await asking();

      // Act
      const drawn = surface(dialog);

      // Assert
      expect(drawn).toEqual([colours.panel, '1px', colours.rule, '10px']);
    }
  );

  it('the refusal of a password is danger', async () => {
    // Arrange
    const shown = await setPasswordPageRefusing();

    // Act
    const {color} = getComputedStyle(one(shown, '[role=alert]'));

    // Assert
    expect(color).toBe(colours.danger);
  });

  it.each([
    ['the People page', 'People', peoplePage],
    ['the page a setup link opens', 'Set your password', setPasswordPage],
    [
      'the page that changes a password',
      'Change your password',
      changePasswordPage,
    ],
    ['the sign-in page with its two forms', 'Sign in', signInPage],
  ])(
    '%s breaks no rule of accessibility, drawn in the page’s own styles',
    async (_what, heading, page) => {
      // Arrange
      const shown = await page();

      // Act
      const report = await axe.run(shown, {
        rules: {'color-contrast': {enabled: false}},
      });

      // Assert
      expect(one(shown, 'h1').textContent.trim()).toBe(heading);
      expect(shown.querySelectorAll('form').length).toBe(
        heading === 'Sign in' ? 2 : 1
      );
      expect(report.violations.map(violation => violation.id)).toEqual([]);
    }
  );

  it.each([
    ['Add', projectPage],
    ['Make a project', projectsPage],
    ['Link a checkout', repositoriesPage],
    ['Add a person', peoplePage],
    ['Set password', setPasswordPage],
    ['Change password', changePasswordPage],
  ])(
    '"%s" is accent, its name in the colour that goes on it, with the viewer’s corner',
    async (label, page) => {
      // Arrange
      const shown = await page();

      // Act
      const style = getComputedStyle(control(shown, label));

      // Assert
      expect([
        style.backgroundColor,
        style.color,
        style.borderTopLeftRadius,
      ]).toEqual([colours.accent, colours.onAccent, '8px']);
    }
  );

  it.each([
    ['a removal', 'Remove', removeDialog],
    ['switching an account off', 'Switch off', switchOffDialog],
    ['revoking', 'Yes, revoke this checkout', checkoutPageRevoking],
    ['deleting a ticket', 'Delete the ticket', deleteTicketDialog],
  ])(
    'the button that confirms %s is danger, its name in the colour that goes on it',
    async (_what, label, asking) => {
      // Arrange
      const shown = await asking();

      // Act
      const style = getComputedStyle(control(shown, label));

      // Assert
      expect([style.backgroundColor, style.color]).toEqual([
        colours.danger,
        colours.onAccent,
      ]);
    }
  );

  it.each([
    ['open', 'Open', 'soft'],
    ['in progress', 'In progress', 'accent'],
    ['done', 'Done', 'proceed'],
  ] as const)(
    'the state of a ticket that is %s is the words "%s" in a badge tinted and edged with %s, in text of that tone, and rounded as the viewer’s badge is',
    async (state, words, tone) => {
      // Arrange
      const shown = await ticketsPageWith(state);

      // Act
      const badges = holding(one(shown, 'tbody'), words).map(badge => {
        const style = getComputedStyle(badge);
        return [
          style.backgroundColor,
          style.borderTopColor,
          style.color,
          style.borderTopLeftRadius,
        ];
      });

      // Assert
      expect(badges).toEqual([[...TICKET_TONES[scheme][tone], '20px']]);
    }
  );

  it.each([
    ['open', 'Open', 'soft'],
    ['in progress', 'In progress', 'accent'],
    ['done', 'Done', 'proceed'],
  ] as const)(
    'the state of a ticket that is %s is, among the facts of its own page, the words "%s" in a badge tinted and edged with %s, in text of that tone',
    async (state, words, tone) => {
      // Arrange
      const shown = await ticketPageWith(state);

      // Act
      const badges = holding(one(shown, 'dl'), words).map(badge => {
        const style = getComputedStyle(badge);
        return [
          style.backgroundColor,
          style.borderTopColor,
          style.color,
          style.borderTopLeftRadius,
        ];
      });

      // Assert
      expect(badges).toEqual([[...TICKET_TONES[scheme][tone], '20px']]);
    }
  );

  it.each([
    ['the field of several lines', 'textarea'],
    ['the chooser', 'select'],
  ])(
    '%s of a form shows what it holds in ink, on the panel of its form and no surface of its own',
    async (_what, element) => {
      // Arrange
      const shown = await ticketsPageWith('open');

      // Act
      const style = getComputedStyle(one(shown, `form ${element}`));

      // Assert
      expect([style.color, style.backgroundColor]).toEqual([
        colours.ink,
        'rgba(0, 0, 0, 0)',
      ]);
    }
  );

  it('a chooser marked as not available shows what it holds dimmed, in ink at 38 parts in 100 as Material dims a field', async () => {
    // Arrange
    const shown = await ticketsPageWith('open');
    const marked = one(shown, 'form select');
    const before = getComputedStyle(marked).color;

    // Act
    marked.setAttribute('aria-disabled', 'true');

    // Assert
    expect(before).toBe(colours.ink);
    expect(getComputedStyle(marked).color).toBe(DIMMED_INK[scheme]);
  });

  it('the title of a ticket in the table of tickets is broken anywhere, so that one long word leaves the other columns in view', async () => {
    // Arrange
    const shown = await ticketsPageWith('open');

    // Act
    const wraps = holding(one(shown, 'tbody'), 'Fix the till').map(
      found => getComputedStyle(found).overflowWrap
    );

    // Assert
    expect(wraps).toEqual(['anywhere']);
  });

  it('the key of a ticket in the table of tickets is never broken, not after its hyphen either', async () => {
    // Arrange
    const shown = await ticketsPageWith('open');

    // Act
    const breaks = holding(one(shown, 'tbody'), 'T-12').map(
      found => getComputedStyle(found).whiteSpace
    );

    // Assert
    expect(breaks).toEqual(['nowrap']);
  });

  it('the part that holds the link "Make a ticket" is a block set off by a line’s height from what stands above it', async () => {
    // Arrange
    const shown = await ticketsPageWith('open');

    // Act
    const style = getComputedStyle(one(shown, '.set-off'));

    // Assert
    expect(one(shown, '.set-off').textContent.trim()).toBe('Make a ticket');
    expect([style.display, style.marginBlockStart]).toEqual(['block', '16px']);
  });

  it('the table of runs of a ticket is, for somebody who may change it, a block set off by a line’s height from "Add a run" above it', async () => {
    // Arrange
    await harness.navigateByUrl('/tickets/T-12');
    server
      .expectOne('/api/tickets/T-12')
      .flush({...ticketIn('open'), runs: [run]});
    const people = await vi.waitFor(() =>
      server.expectOne('/api/projects/p_1')
    );
    people.flush(project);
    await harness.fixture.whenStable();
    harness.detectChanges();
    const shown = one(document, 'clubhouse-run-rows').closest('section');
    if (shown === null) throw new Error('No table of runs is shown.');

    // Act
    const style = getComputedStyle(one(shown, 'clubhouse-run-rows'));

    // Assert
    expect(
      shown.querySelector('button[aria-expanded]')?.textContent.trim()
    ).toBe('Add a run');
    expect([style.display, style.marginBlockStart]).toEqual(['block', '16px']);
  });

  it('the choices of a chooser are in ink, as the stylesheet tells Material and not as a browser would have them', async () => {
    // Arrange
    const shown = await ticketsPageWith('open');
    const choice = one(shown, 'form select option');

    // Act
    const style = getComputedStyle(choice);

    // Assert
    expect([
      style.getPropertyValue('--mat-form-field-select-option-text-color'),
      style.color,
    ]).toEqual([colours.given.ink, colours.ink]);
  });

  it('only the current page’s item of the navigation is marked in accent', async () => {
    // Arrange
    const shown = await header();

    // Act
    const marked = [...shown.querySelectorAll('nav a')].map(link => [
      link.textContent.trim(),
      getComputedStyle(one(link, 'svg')).color === colours.accent,
    ]);

    // Assert
    expect(marked).toEqual([
      ['Projects', false],
      ['Tickets', false],
      ['Repositories', false],
      ['Runs', true],
    ]);
  });

  it('an item of a menu that has the focus is outlined in accent, 2 pixels thick', async () => {
    // Arrange
    const item = one(await rowMenu(await projectPage()), '[role=menuitem]');

    // Act
    item.focus();

    // Assert
    const style = getComputedStyle(item);
    expect([
      style.outlineWidth,
      style.outlineStyle,
      style.outlineColor,
    ]).toEqual(['2px', 'solid', colours.accent]);
  });

  it.each([
    ['a button', 'button', projectPage],
    ['a link', 'td a', runsPage],
    ['a table', '.table-area', runsPage],
  ])(
    '%s that has the focus is outlined in accent, 2 pixels thick',
    async (_what, selector, page) => {
      // Arrange
      const found = one(await page(), selector);

      // Act
      found.focus();

      // Assert
      const style = getComputedStyle(found);
      expect([
        style.outlineWidth,
        style.outlineStyle,
        style.outlineColor,
      ]).toEqual(['2px', 'solid', colours.accent]);
    }
  );
});

describe('the header', () => {
  it.each([
    ['a link of the navigation bar', 'nav a'],
    ['the scheme control', 'button[aria-label^="Use the"]'],
  ])('gives %s the viewer’s corner', async (_what, selector) => {
    // Arrange
    const shown = await header();

    // Act
    const {borderTopLeftRadius} = getComputedStyle(one(shown, selector));

    // Assert
    expect(borderTopLeftRadius).toBe('6px');
  });
});

describe('a mark', () => {
  it.each([
    [
      'verified',
      'proceed',
      'color(srgb 0.0235294 0.458824 0.431373 / 0.08)',
      'color(srgb 0.0235294 0.458824 0.431373 / 0.25)',
      'color(srgb 0.0404706 0.400235 0.387608)',
    ],
    [
      'signed',
      'accent',
      'color(srgb 0.427451 0.247059 0.752941 / 0.08)',
      'color(srgb 0.427451 0.247059 0.752941 / 0.25)',
      'color(srgb 0.371686 0.226588 0.651294)',
    ],
    [
      'not verified',
      'danger',
      'color(srgb 0.752941 0.211765 0.172549 / 0.08)',
      'color(srgb 0.752941 0.211765 0.172549 / 0.25)',
      'color(srgb 0.638588 0.197647 0.175373)',
    ],
  ])(
    'that says "%s" is tinted and edged with %s, in text of that tone',
    async (mark, _tone, tint, edge, text) => {
      // Arrange
      coloured('light');
      const shown = await runPageWith(mark);

      // Act
      const style = getComputedStyle(one(shown, '.trust strong'));

      // Assert
      expect([
        style.backgroundColor,
        style.borderTopColor,
        style.color,
      ]).toEqual([tint, edge, text]);
    }
  );
});

describe('the state of a run', () => {
  /** What each badge within `shown` says, and its tone. */
  const badges = (shown: HTMLElement): Array<[string, string | null]> =>
    [...shown.querySelectorAll('[data-tone]')].map(badge => [
      badge.textContent.trim(),
      badge.getAttribute('data-tone'),
    ]);

  it.each([
    ['active', 'active', 'proceed'],
    ['completed', 'completed', 'proceed'],
    ['paused', 'paused', 'caution'],
    ['escalated', 'waiting for a person', 'caution'],
    ['failed', 'failed', 'danger'],
    ['aborted', 'aborted', 'danger'],
  ])(
    '"%s" is the words "%s" in a badge toned %s, in a table',
    async (state, words, tone) => {
      // Arrange
      const shown = await runsPageWith(state);

      // Act
      const found = badges(shown);

      // Assert
      expect(found).toEqual([[words, tone]]);
    }
  );

  it.each([
    ['the latest runs of a project', projectPage],
    ['the page of the run', runPage],
  ])('is a badge within its sentence, on %s', async (_where, page) => {
    // Arrange
    const shown = await page();

    // Act
    const found = badges(shown);

    // Assert
    expect(found).toEqual([['Completed', 'proceed']]);
  });

  it.each([
    [
      'completed',
      'color(srgb 0.0235294 0.458824 0.431373 / 0.08)',
      'color(srgb 0.0235294 0.458824 0.431373 / 0.25)',
      'color(srgb 0.0404706 0.400235 0.387608)',
    ],
    [
      'paused',
      'color(srgb 0.576471 0.341176 0 / 0.08)',
      'color(srgb 0.576471 0.341176 0 / 0.25)',
      'color(srgb 0.493882 0.303765 0.0338824)',
    ],
    [
      'failed',
      'color(srgb 0.752941 0.211765 0.172549 / 0.08)',
      'color(srgb 0.752941 0.211765 0.172549 / 0.25)',
      'color(srgb 0.638588 0.197647 0.175373)',
    ],
  ])(
    '"%s" is tinted and edged with its tone, in text of that tone, and rounded as the viewer’s badge is',
    async (state, tint, edge, text) => {
      // Arrange
      coloured('light');
      const shown = await runsPageWith(state);

      // Act
      const style = getComputedStyle(one(shown, '[data-tone]'));

      // Assert
      expect([
        style.backgroundColor,
        style.borderTopColor,
        style.color,
        style.borderTopLeftRadius,
      ]).toEqual([tint, edge, text, '20px']);
    }
  );
});

/** The test's window is 1024 pixels wide, from where the viewer takes 15 pixels for 16. */
describe('type, in a window 1024 pixels wide', () => {
  it('sets running text in the viewer’s font, size and line', async () => {
    // Arrange
    const shown = await runPage();

    // Act
    const style = getComputedStyle(one(shown, 'dd'));

    // Assert
    expect([style.fontFamily, style.fontSize, style.lineHeight]).toEqual([
      BODY_FONT,
      '13.125px',
      '18.75px',
    ]);
  });

  it.each([
    ['h1', HEADING_FONT, '18.75px', '28.125px'],
    ['h2', BODY_FONT, '15px', '22.5px'],
  ])(
    'sets an %s in the viewer’s font, size, weight and line',
    async (level, font, size, line) => {
      // Arrange
      const shown = await checkoutPage();

      // Act
      const style = getComputedStyle(one(shown, level));

      // Assert
      expect([
        style.fontFamily,
        style.fontSize,
        style.fontWeight,
        style.lineHeight,
      ]).toEqual([font, size, '600', line]);
    }
  );

  it('starts a dialog’s title at its first word, so that it lines up with the text under it', async () => {
    // Act
    const dialog = await removeDialog();

    // Assert
    expect(one(dialog, 'h2').textContent).toBe('Remove acme/shop?');
  });

  it('sets a dialog’s title in the viewer’s size, weight and line', async () => {
    // Arrange
    const dialog = await removeDialog();

    // Act
    const style = getComputedStyle(one(dialog, 'h2'));

    // Assert
    expect([style.fontSize, style.fontWeight, style.lineHeight]).toEqual([
      '16.875px',
      '600',
      '26.25px',
    ]);
  });

  it('sets the name of a button in the viewer’s body font', async () => {
    // Arrange
    const shown = await projectPage();

    // Act
    const {fontFamily} = getComputedStyle(control(shown, 'Add'));

    // Assert
    expect(fontFamily).toBe(BODY_FONT);
  });

  it.each([
    ['the id of a checkout, in the way back from a run', 'c1', runPage],
    [
      'the address of the server, in how to link the first checkout',
      location.origin,
      repositoriesPageEmpty,
    ],
    ['the id of a checkout, in its page’s heading', 'c1', checkoutPage],
    ['the id of a run, in its page’s heading', 'r_1', runPage],
    ['the id of a run, in a table', 'r_1', runsPage],
    ['the id of a run, in a project’s latest runs', 'r_1', projectPage],
    ['the id of a checkout, in a table', 'c1', repositoriesPage],
    ['the address of a repository, on a project', 'acme/shop', projectPage],
    ['the address of a repository, on a checkout', 'acme/shop', checkoutPage],
    ['the address of a repository, in a table', 'acme/shop', runsPage],
    [
      'the address of a repository, as a heading',
      'acme/shop',
      repositoriesPage,
    ],
    ['the address of a repository, on a card', 'acme/shop', projectsPage],
  ])('sets %s in the viewer’s monospace font', async (_what, text, page) => {
    // Arrange
    const shown = await page();

    // Act
    const fonts = fontsOf(shown, text);

    // Assert
    expect([...new Set(fonts)]).toEqual([MONOSPACE_FONT]);
  });

  it.each(['https://clubhouse.example', 'http://localhost:8080'])(
    'sets the address of the server, %s, in the viewer’s monospace font, in why a record was refused',
    async address => {
      // Arrange
      const shown = await checkoutPageWith([
        {
          at: '2026-03-01T11:00:00.000Z',
          reason: `This was signed for another server. This one is ${address}.`,
        },
      ]);

      // Act
      const fonts = fontsOf(shown, address);

      // Assert
      expect(fonts).toEqual([MONOSPACE_FONT]);
    }
  );

  it('sets an address in the viewer’s monospace font, in both places of the dialog that asks to remove it', async () => {
    // Arrange
    const dialog = await removeDialog();

    // Act
    const fonts = fontsOf(dialog, 'acme/shop');

    // Assert
    expect(fonts).toEqual([MONOSPACE_FONT, MONOSPACE_FONT]);
  });

  it('sets an address in the viewer’s monospace font, where the page says it was added', async () => {
    // Arrange
    const [shown, again] = await projectPageAdded();
    again.flush(project);
    await harness.fixture.whenStable();
    harness.detectChanges();

    // Act
    const fonts = fontsOf(shown, 'acme/api');

    // Assert
    expect(fonts).toEqual([MONOSPACE_FONT]);
  });

  it('sets an address in the viewer’s monospace font, where the page says it was removed', async () => {
    // Arrange
    const shown = await projectPage();
    control(await removeDialogOn(shown), 'Remove').click();
    const removal = await vi.waitFor(() =>
      server.expectOne('/api/projects/p_1/repositories/removal')
    );
    removal.flush(null, NO_CONTENT);
    const again = await vi.waitFor(() => server.expectOne('/api/projects/p_1'));
    again.flush({...project, repositories: [], latestRuns: []});
    await harness.fixture.whenStable();
    harness.detectChanges();

    // Act
    const fonts = fontsOf(shown, 'acme/shop');

    // Assert
    expect(fonts).toEqual([MONOSPACE_FONT]);
  });

  it('sets addresses in the viewer’s monospace font, where the page says one was added and another was not removed', async () => {
    // Arrange
    const [shown, again] = await projectPageAdded();
    const dialog = await removeDialogOn(shown);
    again.flush(null, {status: 500, statusText: 'Internal Server Error'});
    await vi.waitFor(() => {
      harness.detectChanges();
      one(shown, '[role=alert]');
    });
    control(dialog, 'Remove').click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(shown.textContent).toContain('was not removed');
    });

    // Act
    const fonts = ['acme/api', 'acme/shop'].map(text => fontsOf(shown, text));

    // Assert
    expect(fonts).toEqual([[MONOSPACE_FONT], [MONOSPACE_FONT]]);
  });
});

describe('the item of the current page in the navigation', () => {
  it('is underlined in accent as well, so that colour alone does not say it', () => {
    // Arrange
    const rules = rulesByWidth();

    // Act
    const lines = rules
      .filter(
        ({rule}) =>
          rule.selectorText === 'header.frame nav a[aria-current=page]::after'
      )
      .map(({width, rule: {style}}) => [
        width,
        style.getPropertyValue('border-block-end'),
        style.content,
      ]);

    // Assert
    expect(lines).toEqual([['', '2px solid var(--accent)', '""']]);
  });
});

describe('by the width of the window', () => {
  it('type is a step smaller from 1024 pixels, as the viewer’s is', () => {
    // Arrange
    const rules = rulesByWidth();

    // Act
    const scales = rules
      .map(({width, rule}) => [
        width,
        rule.style.getPropertyValue('--type-scale'),
      ])
      .filter(([, scale]) => scale !== '');

    // Assert
    expect(scales).toEqual([
      ['', '1'],
      ['(width >= 1024px)', '0.9375'],
    ]);
  });

  it("a row of a table is a card below 40 times the browser's text size", () => {
    // Arrange
    const rules = rulesByWidth();

    // Act
    const drawn = rules
      .filter(({rule}) => rule.selectorText === '.rows tr')
      .filter(({rule}) => rule.style.borderRadius !== '')
      .map(({width, rule: {style}}) => [
        width,
        style.border,
        style.borderRadius,
        style.background,
      ]);

    // Assert
    expect(drawn).toEqual([
      ['(width < 40em)', '1px solid var(--rule)', '10px', 'var(--panel)'],
    ]);
  });
});

describe('icons', () => {
  it.each([
    ['Projects', ICON.projects],
    ['Repositories', ICON.repositories],
    ['Runs', ICON.runs],
    ['Pages', ICON.pages],
    ['Account', ICON.account],
  ])(
    '"%s" in the header shows its icon beside its name',
    async (name, line) => {
      // Arrange
      const shown = await header();

      // Act
      const icons = iconsOf(control(shown, name), line);

      // Assert
      expect(icons).toEqual([true]);
    }
  );

  it('"People" in the header shows an icon of its own beside its name', async () => {
    // Arrange
    session = WITH_AN_ACCOUNT;
    await TestBed.inject(ClubhouseApi).session();
    const shown = await header();

    // Act
    const drawn = [...shown.querySelectorAll('nav a')].map(link => [
      link.textContent.trim(),
      [...link.querySelectorAll('[aria-hidden="true"] svg, svg[aria-hidden]')]
        .map(icon => icon.innerHTML)
        .join(''),
    ]);

    // Assert
    const icons = new Map(drawn.map(([name, icon]) => [name, icon]));
    expect(icons.get('People') ?? '').not.toBe('');
    expect(new Set(icons.values()).size).toBe(5);
  });

  it.each([
    ['light', 'a moon', ICON.moon],
    ['dark', 'a sun', ICON.sun],
  ] as const)(
    'the scheme control of a %s page shows %s',
    async (scheme, _icon, line) => {
      // Arrange
      systemPrefers(scheme);
      const shown = await header();

      // Act
      const icons = iconsOf(one(shown, 'button[aria-label^="Use the"]'), line);

      // Assert
      expect(icons).toEqual([true]);
    }
  );

  it.each([
    ['Add', projectPage],
    ['Make a project', projectsPage],
    ['Link a checkout', repositoriesPage],
  ])('"%s" shows the icon for adding beside its name', async (label, page) => {
    // Arrange
    const shown = await page();

    // Act
    const icons = iconsOf(control(shown, label), ICON.add);

    // Assert
    expect(icons).toEqual([true]);
  });

  it('a row’s menu button shows three dots beside its name', async () => {
    // Arrange
    const shown = await projectPage();

    // Act
    const found = one(shown, 'button[aria-label="Actions for acme/shop"]');

    // Assert
    expect([
      found.textContent.trim(),
      found.querySelectorAll('[aria-hidden="true"] circle').length,
    ]).toEqual(['Actions', 3]);
  });
});

describe('under reduced motion', () => {
  it('every animation and transition ends at once', () => {
    // Arrange
    const rules = [...document.styleSheets].flatMap(sheet => [
      ...sheet.cssRules,
    ]);

    // Act
    const stilled = rules
      .filter(rule => rule instanceof CSSMediaRule)
      .filter(rule => rule.conditionText === '(prefers-reduced-motion: reduce)')
      .flatMap(rule => [...rule.cssRules])
      .filter(rule => rule instanceof CSSStyleRule)
      // A browser gives `*::before` back without its star.
      .filter(rule => rule.selectorText === '*, ::before, ::after')
      .map(({style}) =>
        ['animation-duration', 'transition-duration'].map(name => [
          style.getPropertyValue(name),
          style.getPropertyPriority(name),
        ])
      );

    // Assert
    expect(stilled).toEqual([
      [
        ['0.01ms', 'important'],
        ['0.01ms', 'important'],
      ],
    ]);
  });
});
