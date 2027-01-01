import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done, openPage, type OpenPage, settled} from '../testing/page.js';
import {buttonSaying, textsOf, typeInto} from '../testing/page_parts.js';

import {partsOf, Router} from './router.js';

const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};

const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

/** The address in the browser, without its server. */
const address = (): string =>
  `${window.location.pathname}${window.location.search}${window.location.hash}`;

/** Goes through the browser's history, and waits until it is there. */
async function through(steps: number): Promise<void> {
  const there = new Promise<void>(resolve => {
    window.addEventListener(
      'popstate',
      () => {
        resolve();
      },
      {once: true}
    );
  });
  window.history.go(steps);
  await there;
}

describe('partsOf', () => {
  it.each([
    ['/runs', '/runs', {}],
    ['/', '/', {}],
    ['/tickets/:ticket', '/tickets/T-12', {ticket: 'T-12'}],
    [
      '/checkouts/:checkout/runs/:run',
      '/checkouts/c1/runs/r_1',
      {checkout: 'c1', run: 'r_1'},
    ],
    ['/projects/:project', '/projects/a%2Fb%20c', {project: 'a/b c'}],
  ])('reads by %s the parts of %s', (pattern, path, parts) => {
    // Act
    const read = partsOf(pattern, path);

    // Assert
    expect(read).toEqual(parts);
  });

  it.each([
    ['has other words', '/runs', '/tickets'],
    ['is written in capitals', '/runs', '/Runs'],
    ['has a part too few', '/tickets/:ticket', '/tickets'],
    ['has a part too many', '/tickets/:ticket', '/tickets/T-12/runs'],
    ['leaves a part empty', '/tickets/:ticket', '/tickets/'],
    ['has a stray % in a part', '/tickets/:ticket', '/tickets/100%'],
  ])('gives nothing where the path %s', (_kind, pattern, path) => {
    // Act
    const read = partsOf(pattern, path);

    // Assert
    expect(read).toBeNull();
  });
});

describe('Router', () => {
  let router: Router;
  let unfollow: () => void;
  /** Whether each click that reached the window had been taken from the browser. */
  let taken: boolean[];

  /** Notes who follows the click, and keeps jsdom, which can load no document, from following it. */
  const atTheWindow = (click: MouseEvent): void => {
    taken.push(click.defaultPrevented);
    click.preventDefault();
  };

  beforeEach(() => {
    window.history.replaceState(null, '', '/start');
    router = new Router(path => path !== '/elsewhere');
    unfollow = router.follow();
    taken = [];
    window.addEventListener('click', atTheWindow);
  });

  afterEach(() => {
    unfollow();
    window.removeEventListener('click', atTheWindow);
    document.body.replaceChildren();
  });

  /** Clicks on an icon in a link made with these attributes. */
  function click(
    attributes: Readonly<Record<string, string>>,
    how: MouseEventInit = {}
  ): void {
    const link = document.createElement('a');
    for (const [name, value] of Object.entries(attributes)) {
      link.setAttribute(name, value);
    }
    const icon = document.createElement('span');
    link.append(icon);
    document.body.append(link);
    icon.dispatchEvent(
      new MouseEvent('click', {bubbles: true, cancelable: true, ...how})
    );
  }

  it('follows a link to one of the pages itself, with its query and what follows its #', () => {
    // Act
    click({href: '/runs?state=failed#latest'});

    // Assert
    const {path, query, returned, visit} = router.at();
    expect(taken).toEqual([true]);
    expect(address()).toBe('/runs?state=failed#latest');
    expect({path, state: query.get('state'), returned, visit}).toEqual({
      path: '/runs',
      state: 'failed',
      returned: false,
      visit: 1,
    });
  });

  it.each([
    ['is pressed with Ctrl', {href: '/runs'}, {ctrlKey: true}],
    ['is pressed with the command key', {href: '/runs'}, {metaKey: true}],
    ['is pressed with Shift', {href: '/runs'}, {shiftKey: true}],
    ['is pressed with Alt', {href: '/runs'}, {altKey: true}],
    ['is pressed with the middle button', {href: '/runs'}, {button: 1}],
    ['opens a tab of its own', {href: '/runs', target: '_blank'}, {}],
    ['is a download', {href: '/runs', download: ''}, {}],
    ['leads to another server', {href: 'https://example.com/runs'}, {}],
    ['leads to no page of its own', {href: '/elsewhere'}, {}],
    ['names no address', {}, {}],
  ])(
    'leaves a link to the browser where it %s',
    (_kind, attributes, how: MouseEventInit) => {
      // Arrange
      const before = router.at();

      // Act
      click(attributes, how);

      // Assert
      expect(taken).toEqual([false]);
      expect(address()).toBe('/start');
      expect(router.at()).toBe(before);
    }
  );

  it('leaves a click something else on the page took', () => {
    // Arrange
    document.body.addEventListener(
      'click',
      pressed => {
        pressed.preventDefault();
      },
      {once: true}
    );

    // Act
    click({href: '/runs'});

    // Assert
    expect(address()).toBe('/start');
  });

  it('follows no link and no Back once it is told to stop', async () => {
    // Arrange
    router.go('/runs');
    const before = router.at();
    unfollow();

    // Act
    click({href: '/tickets'});
    await through(-1);

    // Assert
    expect(taken).toEqual([false]);
    expect(router.at()).toBe(before);
  });

  it('goes back and forward to the places it was, and says the reader returned', async () => {
    // Arrange
    router.go('/runs');
    router.go('/tickets?state=open');
    const latest = router.at();

    // Act
    await through(-1);
    const back = router.at();
    await through(1);
    const forward = router.at();

    // Assert
    expect([back.path, back.returned]).toEqual(['/runs', true]);
    expect([forward.path, forward.returned]).toEqual(['/tickets', true]);
    expect(forward.query.get('state')).toBe('open');
    expect(forward.entry).toBe(latest.entry);
    expect(back.entry).not.toBe(latest.entry);
  });

  it('gives a place gone to after Back an entry no other place had', async () => {
    // Arrange
    router.go('/runs');
    router.go('/tickets');
    const left = router.at().entry;
    await through(-1);

    // Act
    router.go('/board');

    // Assert
    expect(router.at().entry).toBeGreaterThan(left);
  });

  it('keeps the visit where only the query changes, and starts another with another path', () => {
    // Arrange
    router.go('/tickets');
    const first = router.at().visit;

    // Act
    router.go('/tickets?state=done');
    const searched = router.at().visit;
    router.go('/runs');

    // Assert
    expect(searched).toBe(first);
    expect(router.at().visit).toBe(first + 1);
  });

  it('takes the place of the address before it where told to', () => {
    // Arrange
    router.go('/runs');
    const {length} = window.history;
    const {entry} = router.at();

    // Act
    router.go('/tickets', {replace: true});

    // Assert
    expect(address()).toBe('/tickets');
    expect(window.history).toHaveLength(length);
    expect(router.at().entry).toBe(entry);
  });

  it('adds nothing for Back to stop at where a link leads to where the reader is', () => {
    // Arrange
    router.go('/runs');
    const {length} = window.history;
    const {entry, visit} = router.at();

    // Act
    click({href: '/runs'});

    // Assert
    expect(taken).toEqual([true]);
    expect(window.history).toHaveLength(length);
    expect(router.at()).toMatchObject({entry, visit});
  });

  it('reads a path that ends in a slash as the one without it', () => {
    // Act
    router.go('/runs/');

    // Assert
    expect(router.at().path).toBe('/runs');
  });

  it('shows the sign-in page at the address that needs it, once, until somebody signed in', () => {
    // Arrange
    router.go('/runs');
    const before = router.at().visit;
    router.needSignIn();
    const needed = router.at();

    // Act
    router.needSignIn();
    const again = router.at();
    router.signedIn();

    // Assert
    expect([needed.signIn, needed.visit]).toEqual([true, before + 1]);
    expect(again).toBe(needed);
    expect([router.at().signIn, router.at().visit]).toEqual([
      false,
      before + 2,
    ]);
    expect(address()).toBe('/runs');
  });

  it('tells each watcher of a new place, until it stops watching', () => {
    // Arrange
    const watcher = vi.fn();
    const unwatch = router.watch(watcher);
    router.go('/runs');

    // Act
    unwatch();

    // Assert
    router.go('/tickets');
    expect(watcher).toHaveBeenCalledTimes(1);
  });
});

describe('the page, going from address to address', () => {
  const RUNS = {runs: [], next: null};
  const NO_TICKETS = {tickets: [], next: null};
  let page: OpenPage;

  /** What the page scrolls in. */
  function scroller(): HTMLElement {
    const found = page.root.querySelector('main')?.parentElement;
    if (found === null || found === undefined) {
      throw new Error('The page has nothing to scroll.');
    }
    return found;
  }

  /** Scrolls as the reader does. */
  const scrollTo = (top: number): Promise<void> =>
    done(() => {
      scroller().scrollTop = top;
      scroller().dispatchEvent(new Event('scroll'));
    });

  const wentBack = async (): Promise<void> => {
    await through(-1);
    await settled();
  };

  const heading = (): string[] => textsOf(page.root, 'h1');

  it('shows the page an address names, and the one before it on Back, each asking the server itself', async () => {
    // Arrange
    page = await openPage('/runs', {session: READER});
    await page.answer('/api/runs', RUNS);
    await page.go('/set-password');
    const next = [heading(), document.title];

    // Act
    await wentBack();

    // Assert
    await page.answer('/api/runs', RUNS);
    expect(next).toEqual([
      ['Set your password'],
      'Set your password – Clubhouse',
    ]);
    expect([heading(), document.title]).toEqual([['Runs'], 'Runs – Clubhouse']);
  });

  it('shows the start page at an address that names no page', async () => {
    // Act
    page = await openPage('/nowhere/at/all', {session: READER});

    // Assert
    expect(address()).toBe('/repositories');
    expect(heading()).toHaveLength(1);
  });

  it('shows the sign-in page in place of a page that needs a session, and that page once somebody signed in', async () => {
    // Arrange
    page = await openPage('/runs?after=x', {
      session: {way: 'keys', caller: null},
    });
    await page.answer('/api/runs', null, NOT_SIGNED_IN);
    const needed = [heading(), document.title, address()];
    page.says(READER);
    await done(() => {
      typeInto(page.root, 'Key', 'a-key-made-for-a-test');
    });

    // Act
    await done(() => {
      buttonSaying(page.root, 'Sign in with a key').click();
    });

    // Assert
    await page.answer({method: 'POST', url: '/api/session'}, {role: 'reader'});
    await page.answer('/api/runs', RUNS);
    expect(needed).toEqual([
      ['Sign in'],
      'Sign in – Clubhouse',
      '/runs?after=x',
    ]);
    expect([heading(), document.title, address()]).toEqual([
      ['Runs'],
      'Runs – Clubhouse',
      '/runs?after=x',
    ]);
  });

  it('leaves the sign-in page for another page a link leads to', async () => {
    // Arrange
    page = await openPage('/runs', {session: {way: 'keys', caller: null}});
    await page.answer('/api/runs', null, NOT_SIGNED_IN);

    // Act
    await page.go('/set-password');

    // Assert
    expect(heading()).toEqual(['Set your password']);
  });

  it('takes the reader back to where a page was scrolled on Back, and starts a new page at its top', async () => {
    // Arrange
    page = await openPage('/runs', {session: READER});
    await page.answer('/api/runs', RUNS);
    await scrollTo(480);
    await page.go('/set-password');
    const topOfTheNext = scroller().scrollTop;

    // Act
    await wentBack();

    // Assert
    await page.answer('/api/runs', RUNS);
    expect([topOfTheNext, scroller().scrollTop]).toEqual([0, 480]);
  });

  it('starts at the top where only the query is another, and goes back to where it was', async () => {
    // Arrange
    page = await openPage('/tickets', {session: READER});
    await page.answer('/api/tickets', NO_TICKETS);
    await scrollTo(480);
    await page.go('/tickets?state=done');
    const topOfTheNext = scroller().scrollTop;

    // Act
    await wentBack();

    // Assert
    expect([topOfTheNext, scroller().scrollTop]).toEqual([0, 480]);
  });

  describe('where the page is too short to go back at once', () => {
    /** Has the page grow, which the browser tells who watches its size. */
    let grow: (height: number) => Promise<void>;

    beforeEach(() => {
      let limit = Number.POSITIVE_INFINITY;
      const watching = new Set<() => void>();
      class Observer implements ResizeObserver {
        constructor(private readonly changed: () => void) {}
        observe(): void {
          watching.add(this.changed);
        }
        unobserve(): void {
          watching.delete(this.changed);
        }
        disconnect(): void {
          watching.delete(this.changed);
        }
      }
      vi.stubGlobal('ResizeObserver', Observer);
      const tops = new WeakMap<Element, number>();
      vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(
        function (this: Element) {
          return tops.get(this) ?? 0;
        }
      );
      vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(
        function (this: Element, top: number) {
          tops.set(this, Math.min(top, limit));
        }
      );
      grow = async height => {
        limit = height;
        await done(() => {
          for (const changed of watching) changed();
        });
      };
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    /** Scrolls down a page, leaves it, and comes back to it while it is still short. */
    async function cameBackToAShortPage(): Promise<void> {
      page = await openPage('/runs', {session: READER});
      await page.answer('/api/runs', RUNS);
      await scrollTo(480);
      await page.go('/set-password');
      await grow(100);
      await wentBack();
      await done(() => {
        scroller().dispatchEvent(new Event('scroll'));
      });
    }

    it('goes there once the page is long enough', async () => {
      // Arrange
      await cameBackToAShortPage();
      const atFirst = scroller().scrollTop;

      // Act
      await grow(2000);

      // Assert
      await page.answer('/api/runs', RUNS);
      expect([atFirst, scroller().scrollTop]).toEqual([100, 480]);
    });

    it.each(['wheel', 'keydown', 'pointerdown'])(
      'leaves the reader where they are once they moved by themselves: %s',
      async moving => {
        // Arrange
        await cameBackToAShortPage();
        await done(() => {
          scroller().dispatchEvent(new Event(moving));
        });

        // Act
        await grow(2000);

        // Assert
        await page.answer('/api/runs', RUNS);
        expect(scroller().scrollTop).toBe(100);
      }
    );
  });
});
