/** Which page an address shows, and how the page goes from one to another without loading a document. */
import {z} from 'zod';

/** Where the reader is. */
export interface Place {
  readonly path: string;
  readonly query: URLSearchParams;
  /** Changes whenever the page is to start anew: with another path, and once somebody signed in. */
  readonly visit: number;
  /** Whether the sign-in page stands in place of what the address asks for. */
  readonly signIn: boolean;
  /** Names the place in the browser's history, by which to remember how far it was scrolled. */
  readonly entry: number;
  /** Whether the reader came by Back or Forward. */
  readonly returned: boolean;
}

const HISTORY_ENTRY = z.object({entry: z.number()});

/** The number an entry of the browser's history was given; 0 for the one the page was opened at. */
const entryOf = (state: unknown): number =>
  HISTORY_ENTRY.safeParse(state).data?.entry ?? 0;

interface Going {
  /** Whether the address takes the place of the one before it in the browser's history. */
  readonly replace?: boolean;
}

const pathOf = (path: string): string =>
  path.length > 1 ? path.replace(/\/+$/, '') : path;

/** Whether a click on a link is the browser's to follow: one that asks for a new tab, a window or a download. */
const isTheBrowsers = (click: MouseEvent, link: HTMLAnchorElement): boolean =>
  click.defaultPrevented ||
  click.button !== 0 ||
  click.metaKey ||
  click.ctrlKey ||
  click.shiftKey ||
  click.altKey ||
  link.target !== '' ||
  link.hasAttribute('download') ||
  link.origin !== window.location.origin;

/** Keeps the place shown in step with the browser's address. */
export class Router {
  private place: Place = this.read({visit: 0, signIn: false, returned: false});
  private latestEntry = this.place.entry;
  private readonly watching = new Set<() => void>();

  /** `isPage` says whether a path is one of this page's own; a link to any other is the browser's to follow. */
  constructor(private readonly isPage: (path: string) => boolean) {}

  /** Follows Back, Forward and every link to one of the pages, until what it gives back is called. */
  readonly follow = (): (() => void) => {
    const moved = (): void => {
      this.show({signIn: false, returned: true});
    };
    const clicked = (click: MouseEvent): void => {
      if (!(click.target instanceof Element)) return;
      const link = click.target.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      if (isTheBrowsers(click, link) || !this.isPage(pathOf(link.pathname))) {
        return;
      }
      click.preventDefault();
      this.go(`${link.pathname}${link.search}${link.hash}`);
    };
    window.addEventListener('popstate', moved);
    document.addEventListener('click', clicked);
    return () => {
      window.removeEventListener('popstate', moved);
      document.removeEventListener('click', clicked);
    };
  };

  readonly at = (): Place => this.place;

  /** Calls `watcher` whenever {@link at} gives another place, until what it gives back is called. */
  readonly watch = (watcher: () => void): (() => void) => {
    this.watching.add(watcher);
    return () => {
      this.watching.delete(watcher);
    };
  };

  /** Shows the page at `address`; a link to where the reader is already adds nothing for Back to stop at. */
  readonly go = (address: string, {replace = false}: Going = {}): void => {
    const here = window.location.href;
    if (replace || new URL(address, here).href === here) {
      window.history.replaceState({entry: this.place.entry}, '', address);
    } else {
      this.latestEntry++;
      window.history.pushState({entry: this.latestEntry}, '', address);
    }
    this.show({signIn: false, returned: false});
  };

  /** Shows the sign-in page at the address that needs it. */
  readonly needSignIn = (): void => {
    if (!this.place.signIn) this.show({signIn: true, returned: false});
  };

  /** Shows what the address asks for, anew, once somebody signed in. */
  readonly signedIn = (): void => {
    this.show({signIn: false, returned: false});
  };

  private show(how: Pick<Place, 'signIn' | 'returned'>): void {
    const next = this.read({visit: this.place.visit, ...how});
    const anew =
      next.path !== this.place.path || next.signIn !== this.place.signIn;
    this.place = anew ? {...next, visit: next.visit + 1} : next;
    for (const watcher of this.watching) watcher();
  }

  private read(how: Pick<Place, 'visit' | 'signIn' | 'returned'>): Place {
    const {pathname, search} = window.location;
    return {
      path: pathOf(pathname),
      query: new URLSearchParams(search),
      entry: entryOf(window.history.state),
      ...how,
    };
  }
}

/** The parts of an address that vary, by the names its pattern gives them. */
export type Parts = Readonly<Record<string, string>>;

/** What a page is given: the parts of its address that vary. */
export interface PageProps {
  readonly parts: Parts;
}

/** The parts of `path` that `pattern` names with a colon, by their names; null where the path is not of that pattern. */
export function partsOf(pattern: string, path: string): Parts | null {
  const wanted = pattern.split('/');
  const given = path.split('/');
  if (wanted.length !== given.length) return null;
  const parts: Record<string, string> = {};
  for (const [at, segment] of wanted.entries()) {
    const here = given[at] ?? '';
    if (segment.startsWith(':')) {
      const part = decoded(here);
      if (part === null || part === '') return null;
      parts[segment.slice(1)] = part;
    } else if (segment !== here) {
      return null;
    }
  }
  return parts;
}

function decoded(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    // An address with a stray % names nothing.
    return null;
  }
}
