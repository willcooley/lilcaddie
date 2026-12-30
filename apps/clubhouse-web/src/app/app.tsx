import {
  BOTTOM_ITEM,
  BottomLink,
  Button,
  CSPProvider,
  Logo,
  Menu,
  MenuContent,
  MenuItem,
  MenuLinkItem,
  MenuTrigger,
  SIDE_ROW,
  SideLink,
  type IconComponent,
  cx,
} from '@lilcaddie/ui';
import {
  ActivityIcon,
  CircleUserIcon,
  EllipsisIcon,
  FolderGit2Icon,
  FolderKanbanIcon,
  HandIcon,
  KanbanIcon,
  KeyRoundIcon,
  LogOutIcon,
  MoonIcon,
  SunIcon,
  TicketIcon,
  UsersIcon,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';

import {
  type Caller,
  ClubhouseApi,
  isSomebodyKnown,
  problemText,
} from '../api/clubhouse_api.js';
import {Problem} from '../components/page_parts.js';
import {SignInPage} from '../features/account/sign_in_page.js';
import {
  type Clubhouse,
  CLUBHOUSE,
  useClubhouse,
  usePlace,
  useStanding,
} from '../hooks/clubhouse.js';
import {focusOn, pageHeading} from '../hooks/heading_focus.js';
import {
  type Area,
  areaPageOf,
  areasSeenBy,
  BOARD,
  CHANGE_PASSWORD_PAGE,
  NEEDS_YOU,
  PEOPLE,
  PROJECTS,
  REPOSITORIES,
  RUNS,
  TICKETS,
} from '../routing/addresses.js';
import {type Place, Router} from '../routing/router.js';

import {ColourScheme} from './colour_scheme.js';
import {PageFault} from './page_fault.js';
import {pageAt} from './pages.js';
import {WhoIsSignedIn} from './who_is_signed_in.js';

const PRODUCT = 'Clubhouse';

const AREA_ICONS: Readonly<Record<Area['name'], IconComponent>> = {
  [NEEDS_YOU.name]: HandIcon,
  [BOARD.name]: KanbanIcon,
  [PROJECTS.name]: FolderKanbanIcon,
  [TICKETS.name]: TicketIcon,
  [REPOSITORIES.name]: FolderGit2Icon,
  [RUNS.name]: ActivityIcon,
  [PEOPLE.name]: UsersIcon,
};

const WHAT_AREAS_HOLD: Readonly<Record<Area['name'], string>> = {
  [NEEDS_YOU.name]: 'Tickets whose work waits for a person',
  [BOARD.name]: 'Tickets by where the work on each stands',
  [PROJECTS.name]: 'Repositories and people that belong together',
  [TICKETS.name]: 'Every ticket, to search and filter',
  [REPOSITORIES.name]: 'The checkouts linked to this server',
  [RUNS.name]: 'The records of the work agents did',
  [PEOPLE.name]: 'Who has an account on this server',
};

/** The areas a narrow window links at once, along its bottom; the others are behind More. */
const AT_HAND: readonly Area[] = [NEEDS_YOU, BOARD, TICKETS, RUNS];

function AreaIcon({area}: {readonly area: Area}): ReactElement {
  const icons = {area: AREA_ICONS[area.name]};
  return <icons.area aria-hidden />;
}

/** Follows who is signed in, and asks the server for it when a page shown leaves it to be asked. */
function useWhoIsSignedIn(visit: number): void {
  const {api} = useClubhouse();
  const [who] = useState(() => new WhoIsSignedIn(api));
  useEffect(who.follow, [who]);
  useEffect(who.pageShown, [who, visit]);
}

/** Moves the focus to the heading of each page shown after the first, since no document is loaded. */
function useHeadingFocus(visit: number): void {
  const firstVisit = useRef(visit);
  useEffect(() => {
    if (visit !== firstVisit.current) {
      focusOn(pageHeading(), {preventScroll: true});
    }
  }, [visit]);
}

/** Takes the reader back to where a page was scrolled on Back and Forward, once it is long enough again; a new page starts at its top. */
function useScrollKept({entry, returned, visit}: Place): void {
  const tops = useRef(new Map<number, number>());
  const latest = useRef(entry);
  useEffect(() => {
    const main = document.querySelector('main');
    const scroller = main?.parentElement;
    if (main === null || scroller === null || scroller === undefined) {
      return undefined;
    }
    const kept = tops.current;
    let wanted = returned ? (kept.get(entry) ?? 0) : 0;
    // Another place on the same page, as one with another search, starts at its top too.
    if (returned || entry !== latest.current) scroller.scrollTop = wanted;
    latest.current = entry;
    if (!returned) kept.set(entry, scroller.scrollTop);
    const restore = (): void => {
      if (wanted > 0) scroller.scrollTop = wanted;
    };
    const stop = (): void => {
      wanted = 0;
    };
    const scrolled = (): void => {
      if (wanted > 0 && scroller.scrollTop < wanted) return;
      stop();
      kept.set(entry, scroller.scrollTop);
    };
    const grown = new ResizeObserver(restore);
    grown.observe(main);
    scroller.addEventListener('scroll', scrolled);
    scroller.addEventListener('wheel', stop, {passive: true});
    scroller.addEventListener('keydown', stop);
    scroller.addEventListener('pointerdown', stop);
    return () => {
      grown.disconnect();
      scroller.removeEventListener('scroll', scrolled);
      scroller.removeEventListener('wheel', stop);
      scroller.removeEventListener('keydown', stop);
      scroller.removeEventListener('pointerdown', stop);
    };
  }, [entry, returned, visit]);
}

function SchemeButton({scheme}: {readonly scheme: ColourScheme}): ReactElement {
  const shown = useSyncExternalStore(scheme.watch, scheme.shown);
  const offer =
    shown === 'dark' ? 'Use the light scheme' : 'Use the dark scheme';
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={offer}
      title={offer}
      onClick={() => {
        scheme.toggle();
      }}
    >
      {shown === 'dark' ? <SunIcon aria-hidden /> : <MoonIcon aria-hidden />}
    </Button>
  );
}

/** Who is signed in, and what they may do about it. Their name is the server's, or their role where it gives none. */
function AccountMenu({
  caller,
  onSignOut,
  className,
}: {
  readonly caller: Caller | null;
  readonly onSignOut: () => void;
  readonly className: string;
}): ReactElement {
  const who = caller === null ? null : (caller.name ?? caller.role);
  return (
    <Menu>
      <MenuTrigger
        aria-label={who === null ? 'Account' : `Account: ${who}`}
        className={className}
      >
        <CircleUserIcon aria-hidden className="size-4 shrink-0 text-icon" />
        <span className="min-w-0 truncate max-sm:hidden">
          {who ?? 'Account'}
        </span>
      </MenuTrigger>
      <MenuContent align="end">
        {who !== null && (
          <div className="px-2 py-1.5 text-xs text-muted-foreground">
            Signed in as {who}
          </div>
        )}
        {caller?.account === true && (
          <MenuLinkItem href={CHANGE_PASSWORD_PAGE} closeOnClick>
            <KeyRoundIcon aria-hidden />
            Change password
          </MenuLinkItem>
        )}
        <MenuItem onClick={onSignOut}>
          <LogOutIcon aria-hidden />
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

function Frame({
  scheme,
  loadAnew,
}: {
  readonly scheme: ColourScheme;
  readonly loadAnew: () => void;
}): ReactElement {
  const {api, router} = useClubhouse();
  const place = usePlace();
  const standing = useStanding();
  const {visit} = place;
  const [failure, setFailure] = useState<{
    readonly text: string;
    readonly visit: number;
  } | null>(null);
  useWhoIsSignedIn(visit);
  useHeadingFocus(visit);
  useScrollKept(place);
  const shown = pageAt(place.path);
  const name = place.signIn ? 'Sign in' : shown?.name;
  useEffect(() => {
    if (name !== undefined) document.title = `${name} – ${PRODUCT}`;
  }, [name]);
  useEffect(() => {
    if (shown === null) router.go('/', {replace: true});
  }, [router, shown]);

  const signOut = async (): Promise<void> => {
    setFailure(null);
    try {
      await api.signOut();
    } catch (error) {
      setFailure({text: problemText(error), visit});
      return;
    }
    // Loading the document anew leaves nothing of what was shown in memory.
    loadAnew();
  };
  const onSignOut = (): void => {
    void signOut();
  };

  const {caller, way} = standing;
  const known = isSomebodyKnown(standing);
  const areas = areasSeenBy(caller?.role ?? null, way);
  const area = place.signIn ? null : (shown?.area ?? null);
  const isCurrent = (each: Area): boolean => each.name === area?.name;
  const behindMore = areas.filter(each => !AT_HAND.includes(each));
  const isAreaPage = area !== null && area.name === name;

  // Each menu is keyed by the visit, so that one left open closes with the page it was opened on.
  return (
    <div className="flex h-dvh flex-col bg-background text-foreground lg:flex-row">
      {known && (
        <aside className="hidden w-60 shrink-0 flex-col border-r border-border lg:flex">
          <a
            href="/"
            className="mx-3 mt-4 mb-4 flex min-w-0 items-center gap-2.5 rounded-md px-1 outline-ring focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="shrink-0 text-accent">
              <Logo />
            </span>
            <span className="truncate text-sm font-semibold">{PRODUCT}</span>
          </a>
          <nav
            aria-label="Main"
            className="grid min-h-0 flex-1 content-start gap-0.5 overflow-y-auto px-2"
          >
            {areas.map(each => (
              <SideLink
                key={each.name}
                href={areaPageOf(each)}
                name={each.name}
                holds={WHAT_AREAS_HOLD[each.name]}
                icon={AREA_ICONS[each.name]}
                on={isCurrent(each)}
              />
            ))}
          </nav>
          <div className="flex items-center gap-1 border-t border-border p-2">
            <AccountMenu
              key={visit}
              caller={caller}
              onSignOut={onSignOut}
              className={cx(
                SIDE_ROW,
                'flex-1 text-left text-secondary-foreground hover:bg-secondary'
              )}
            />
            <SchemeButton scheme={scheme} />
          </div>
        </aside>
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border px-4 sm:px-6 lg:px-10">
          <a
            href="/"
            aria-label={PRODUCT}
            className={cx(
              'flex items-center gap-2.5 rounded-md text-sm font-semibold text-accent outline-ring focus-visible:outline-2',
              known && 'lg:hidden'
            )}
          >
            <Logo />
            {!known && <span className="text-foreground">{PRODUCT}</span>}
          </a>
          <ol
            aria-label="You are here"
            className="flex min-w-0 flex-1 items-center gap-2 text-sm"
          >
            {known && area !== null && !isAreaPage && (
              <li className="flex min-w-0 items-center gap-2">
                <a
                  href={areaPageOf(area)}
                  className="truncate rounded-sm text-muted-foreground outline-ring hover:text-foreground focus-visible:outline-2"
                >
                  {area.name}
                </a>
                <span aria-hidden className="text-unlit">
                  /
                </span>
              </li>
            )}
            {known && (
              <li
                aria-current="page"
                className="min-w-0 truncate font-medium text-foreground"
              >
                {name}
              </li>
            )}
          </ol>
          <div className={cx('flex items-center gap-1', known && 'lg:hidden')}>
            {known && (
              <AccountMenu
                key={visit}
                caller={caller}
                onSignOut={onSignOut}
                className="flex h-9 max-w-40 min-w-0 items-center gap-2 rounded-md px-2 text-sm outline-ring hover:bg-secondary focus-visible:outline-2"
              />
            )}
            <SchemeButton scheme={scheme} />
          </div>
        </header>
        {failure !== null && failure.visit === visit && (
          <div className="px-4 pt-4 sm:px-6 lg:px-10">
            <Problem>You are still signed in. {failure.text}</Problem>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-hidden">
          <PageFault key={visit}>
            {place.signIn ? (
              <SignInPage />
            ) : (
              shown !== null && <shown.page parts={shown.parts} />
            )}
          </PageFault>
        </div>
      </div>

      {known && (
        <nav
          aria-label="Main"
          className="flex shrink-0 items-stretch border-t border-border bg-card lg:hidden"
        >
          {areas
            .filter(each => AT_HAND.includes(each))
            .map(each => (
              <BottomLink
                key={each.name}
                href={areaPageOf(each)}
                name={each.name}
                icon={AREA_ICONS[each.name]}
                on={isCurrent(each)}
              />
            ))}
          {behindMore.length > 0 && (
            <Menu key={visit}>
              <MenuTrigger
                className={cx(
                  BOTTOM_ITEM,
                  behindMore.some(isCurrent)
                    ? 'text-foreground'
                    : 'text-muted-foreground'
                )}
              >
                <EllipsisIcon
                  aria-hidden
                  className={cx(
                    'size-5',
                    behindMore.some(isCurrent) ? 'text-primary' : 'text-icon'
                  )}
                />
                More
              </MenuTrigger>
              <MenuContent align="end" side="top">
                {behindMore.map(each => (
                  <MenuLinkItem
                    key={each.name}
                    href={areaPageOf(each)}
                    closeOnClick
                    aria-current={isCurrent(each) ? 'page' : undefined}
                  >
                    <AreaIcon area={each} />
                    {each.name}
                  </MenuLinkItem>
                ))}
              </MenuContent>
            </Menu>
          )}
        </nav>
      )}
    </div>
  );
}

function createClubhouse(): Clubhouse {
  const router = new Router(path => pageAt(path) !== null);
  return {router, api: new ClubhouseApi(router.needSignIn)};
}

export function App({
  loadAnew = () => {
    window.location.assign('/');
  },
}: {
  /** Loads the start page's document anew, once somebody signed out. */
  readonly loadAnew?: () => void;
}): ReactElement {
  const [clubhouse] = useState(createClubhouse);
  const [scheme] = useState(() => new ColourScheme());
  useEffect(clubhouse.router.follow, [clubhouse]);
  return (
    // The server's policy lets no style element in, so the kit's primitives are told to write none.
    <CSPProvider disableStyleElements>
      <CLUBHOUSE value={clubhouse}>
        <Frame scheme={scheme} loadAnew={loadAnew} />
      </CLUBHOUSE>
    </CSPProvider>
  );
}
