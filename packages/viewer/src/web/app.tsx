/**
 * The viewer's shell: a navigation ordered by what a person opens the viewer
 * to find out, a bar that says where they are, and the page between.
 *
 *   Everything you work on   Applications, Work in this one
 *   This checkout, now       Home, Runs, Teach, Agents      what needs you, what is moving
 *   Definitions              Workflows                      what the project defines
 *   Audit                    Decisions, Prompts, Activity,  the record, by category, for
 *                            Usage                          whoever needs to verify it
 *   Help                     Docs                           the guide
 *
 * A run has a page of its own (`#/runs/<id>`): the one place its story is
 * told. What waits on a person is on Home, and counted beside its name.
 *
 * Untitled UI's sidebar navigation, in looprig's theme: a fixed column where
 * the page is wide, and a bar with a menu that slides the same navigation
 * over the page where it is not.
 */
import {
  Activity,
  BarChart07,
  BookOpen01,
  Dataflow03,
  GitBranch01,
  GraduationHat02,
  Grid01,
  Home03,
  Menu01,
  MessageChatCircle,
  Moon01,
  Rows01,
  SearchLg,
  Sun,
  Terminal,
  Zap,
} from '@untitledui/icons';
import {useEffect, useMemo, useRef, useState, type ReactElement} from 'react';
import {Dialog, Modal, ModalOverlay} from 'react-aria-components';

import {TAGLINE} from '../docs/index.js';
import {AgentsPage} from './agents_page.js';
import {AppsPage} from './apps_page.js';
import {addressOf, checkoutScope, useWatched} from './client.js';
import {DocsPage} from './docs_page.js';
import {Glossary} from './glossary.js';
import {Logo} from './icons.js';
import {Overview} from './overview.js';
import {
  ActivityPage,
  DecisionsPage,
  InboxPage,
  PromptsPage,
  RunsPage,
  UsagePage,
} from './pages.js';
import {Palette} from './palette.js';
import {runTitle} from './plain.js';
import {RunPage} from './run_page.js';
import {formatRoute, useRoute, type Page, type Route} from './route.js';
import {TeachPage} from './teach_page.js';
import {Badge, CloseButton, cx, type IconComponent} from './ui/index.js';
import {WorkPage} from './work_page.js';
import {WorkflowsPage} from './workflow_page.js';
import {
  filterEntries,
  inboxOf,
  workflowEntries,
  type Standing,
} from './workflows.js';

interface NavItem {
  readonly page: Page;
  readonly name: string;
  /** The key that follows `G` to go there. */
  readonly key: string;
  readonly icon: IconComponent;
}

/** The navigation: each group answers one question a person arrives with. */
const NAV: ReadonlyArray<{
  readonly group: string;
  readonly items: readonly NavItem[];
}> = [
  {
    group: 'Everything you work on',
    items: [
      {page: 'apps', name: 'Applications', key: 'e', icon: Grid01},
      {page: 'work', name: 'Work in this one', key: 'i', icon: GitBranch01},
    ],
  },
  {
    group: 'This checkout, now',
    items: [
      {page: 'overview', name: 'Home', key: 'h', icon: Home03},
      {page: 'runs', name: 'Runs', key: 'r', icon: Rows01},
      {page: 'teach', name: 'Teach', key: 't', icon: GraduationHat02},
      {page: 'agents', name: 'Agents', key: 'm', icon: MessageChatCircle},
    ],
  },
  {
    group: 'Definitions',
    items: [{page: 'workflows', name: 'Workflows', key: 'w', icon: Dataflow03}],
  },
  {
    group: 'Audit',
    items: [
      {page: 'decisions', name: 'Decisions', key: 'd', icon: Zap},
      {page: 'prompts', name: 'Prompts', key: 'p', icon: Terminal},
      {page: 'activity', name: 'Activity', key: 'a', icon: Activity},
      {page: 'usage', name: 'Usage', key: 'u', icon: BarChart07},
    ],
  },
  {
    group: 'Help',
    items: [{page: 'docs', name: 'Docs', key: 'o', icon: BookOpen01}],
  },
];

const NAV_ITEMS = NAV.flatMap(group => group.items);

function routeTo(page: Page): Route {
  if (page === 'workflows') return {page, workflow: null, run: null};
  if (page === 'agents') return {page, agent: null};
  if (page === 'docs') return {page, section: null, topic: null};
  return page === 'teach' || page === 'runs' ? {page, run: null} : {page};
}

const THEME_KEY = 'looprig.theme';

/** The theme the reader chose here before, if the browser kept it. */
function storedTheme(): 'light' | 'dark' | null {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    return null;
  }
}

/** Whether what was typed into is a field, where keys are text. */
function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/** looprig's mark and name, and what it is. */
function Brand(): ReactElement {
  return (
    <a
      href={formatRoute({page: 'overview'})}
      className="flex min-w-0 items-center gap-2.5 rounded-lg outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <span className="text-track">
        <Logo />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block text-lg font-extrabold tracking-tight text-primary">
          looprig
        </span>
        <span className="block truncate text-xs font-medium text-tertiary">
          {TAGLINE}
        </span>
      </span>
    </a>
  );
}

interface NavigationProps {
  readonly current: Page;
  readonly waiting: number;
  readonly measured: boolean;
  readonly dark: boolean;
  readonly onTheme: () => void;
  /** Called after a page is chosen: the slide-over closes. */
  readonly onChosen?: () => void;
}

/** The sections and their pages, then the theme switch. */
function Navigation({
  current,
  waiting,
  measured,
  dark,
  onTheme,
  onChosen,
}: NavigationProps): ReactElement {
  return (
    <nav aria-label="Pages" className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {NAV.map(({group, items}) => (
          <section key={group} className="mt-5 first:mt-2">
            <h2 className="px-3 text-xs font-semibold text-quaternary">
              {group}
            </h2>
            <ul className="mt-1.5 grid gap-0.5">
              {items
                .filter(item => item.page !== 'usage' || measured)
                .map(item => {
                  const on = current === item.page;
                  return (
                    <li key={item.page}>
                      <a
                        href={formatRoute(routeTo(item.page))}
                        aria-current={on ? 'page' : undefined}
                        title={`${item.name} (G then ${item.key.toUpperCase()})`}
                        onClick={onChosen}
                        className={cx(
                          'group flex items-center gap-3 rounded-md px-3 py-2 text-md font-semibold outline-focus-ring transition duration-100 focus-visible:outline-2 focus-visible:outline-offset-2',
                          on
                            ? 'bg-brand-primary text-brand-secondary'
                            : 'text-secondary hover:bg-primary_hover hover:text-secondary_hover'
                        )}
                      >
                        <item.icon
                          aria-hidden
                          className={cx(
                            'size-5 shrink-0',
                            on
                              ? 'text-fg-brand-primary'
                              : 'text-fg-quaternary group-hover:text-fg-quaternary_hover'
                          )}
                        />
                        <span className="flex-1 truncate">{item.name}</span>
                        {item.page === 'overview' && waiting > 0 && (
                          <Badge type="pill-color" color="warning" size="sm">
                            <span aria-label={`${waiting} waiting on you`}>
                              {waiting}
                            </span>
                          </Badge>
                        )}
                      </a>
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
      </div>
      <div className="border-t border-secondary p-3">
        <button
          type="button"
          onClick={onTheme}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-md font-semibold text-secondary outline-focus-ring transition duration-100 hover:bg-primary_hover focus-visible:outline-2"
        >
          {dark ? (
            <Sun className="size-5 text-fg-quaternary" aria-hidden />
          ) : (
            <Moon01 className="size-5 text-fg-quaternary" aria-hidden />
          )}
          {dark ? 'Light theme' : 'Dark theme'}
        </button>
      </div>
    </nav>
  );
}

/** The viewer. */
export function App(): ReactElement {
  const [route, go] = useRoute();
  const [query, setQuery] = useState('');
  const [standing, setStanding] = useState<Standing | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark' | null>(storedTheme);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const search = useRef<HTMLInputElement>(null);
  // `G` then a letter goes to a page; this is whether `G` was just pressed.
  const leader = useRef(false);

  const onWorkflows = route.page === 'workflows';
  const routeWorkflow = onWorkflows ? route.workflow : null;
  const routeRun = onWorkflows ? route.run : null;

  // The run whose history is read is known only once the state is; the
  // first read is made without one, and the id below follows.
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const {
    state,
    records,
    teach,
    agents,
    work,
    applications,
    detail,
    problem,
    connected,
  } = useWatched(selectedRun);

  const entries = useMemo(
    () => (state === null ? [] : workflowEntries(state)),
    [state]
  );
  const shown = useMemo(
    () => filterEntries(entries, query, standing),
    [entries, query, standing]
  );
  const entry = onWorkflows
    ? (entries.find(found => found.workflow.name === routeWorkflow) ??
      (routeWorkflow === null ? shown[0] : undefined))
    : undefined;
  // An address from before runs had a page of their own still arrives.
  useEffect(() => {
    if (routeRun !== null) go({page: 'runs', run: routeRun});
  }, [go, routeRun]);
  // The run whose record is read: the one being told.
  const toldRun = route.page === 'runs' ? route.run : null;
  const told =
    toldRun === null
      ? undefined
      : state?.runs.find(found => found.id === toldRun);
  useEffect(() => {
    setSelectedRun(toldRun);
  }, [toldRun]);

  // The theme the page shows is written on the root element whichever way
  // it was decided, so that `dark:` and the palette agree.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent): void => {
      setSystemDark(event.matches);
    };
    media.addEventListener('change', onChange);
    return () => {
      media.removeEventListener('change', onChange);
    };
  }, []);
  const dark = theme === null ? systemDark : theme === 'dark';
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-theme',
      dark ? 'dark' : 'light'
    );
    if (theme === null) return;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // The choice then lasts only until the page is closed.
    }
  }, [dark, theme]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if (
        typing(event.target) ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (leader.current) {
        leader.current = false;
        const item = NAV_ITEMS.find(found => found.key === key);
        if (item !== undefined) go(routeTo(item.page));
        return;
      }
      if (key === 'g') {
        leader.current = true;
        return;
      }
      if (!onWorkflows) return;
      if (key === '/') {
        event.preventDefault();
        search.current?.focus();
        return;
      }
      if (key === 'j' || key === 'k') {
        const at = shown.findIndex(found => found === entry);
        const next = shown[at + (key === 'j' ? 1 : -1)];
        if (next !== undefined) {
          go({page: 'workflows', workflow: next.workflow.name, run: null});
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [entry, go, onWorkflows, shown]);

  const waiting = state === null ? 0 : inboxOf(state, entries).count;
  const current = NAV_ITEMS.find(item => item.page === route.page);
  // The checkout being looked at, when it is not the one this was started in.
  const viewed =
    checkoutScope() === null
      ? undefined
      : work?.items.find(item => item.viewing);
  // Token use has a page only once there is a reading to show on it.
  const measured = records !== null && records.tokens.length > 0;
  const navigation = {
    current: route.page,
    waiting,
    measured,
    dark,
    onTheme: () => {
      setTheme(dark ? 'light' : 'dark');
    },
  };

  const crumbs: ReadonlyArray<{
    readonly name: string;
    readonly href?: string;
  }> =
    toldRun !== null
      ? [
          {name: 'Runs', href: formatRoute(routeTo('runs'))},
          {
            name: told === undefined ? toldRun : runTitle(told.goal, told.loop),
          },
        ]
      : entry !== undefined
        ? [
            {name: 'Workflows', href: formatRoute(routeTo('workflows'))},
            {name: entry.workflow.name},
          ]
        : [
            {
              name:
                current?.name ?? (route.page === 'inbox' ? 'Inbox' : 'Home'),
            },
          ];

  const page: ReactElement =
    route.page === 'docs' ? (
      <DocsPage section={route.section} topic={route.topic} go={go} />
    ) : state === null ||
      records === null ||
      teach === null ||
      agents === null ? (
      <Loading
        text={problem === null ? 'Reading the project…' : 'Nothing to show.'}
      />
    ) : route.page === 'inbox' ? (
      <InboxPage state={state} entries={entries} go={go} />
    ) : route.page === 'overview' ? (
      <Overview state={state} entries={entries} go={go} />
    ) : route.page === 'apps' ? (
      applications === null ? (
        <Loading text="Reading your applications…" />
      ) : (
        <AppsPage applications={applications} />
      )
    ) : route.page === 'work' ? (
      work === null ? (
        <Loading text="Asking git about this repository’s checkouts…" />
      ) : (
        <WorkPage work={work} now={state.now} />
      )
    ) : route.page === 'runs' ? (
      route.run === null ? (
        <RunsPage state={state} go={go} />
      ) : (
        <RunPage
          run={told}
          runs={state.runs}
          detail={detail}
          now={state.now}
          go={go}
        />
      )
    ) : route.page === 'usage' ? (
      <UsagePage state={state} records={records} go={go} />
    ) : route.page === 'teach' ? (
      <TeachPage teach={teach} selected={route.run} go={go} />
    ) : route.page === 'agents' ? (
      <AgentsPage agents={agents} selected={route.agent} go={go} />
    ) : route.page === 'decisions' ? (
      <DecisionsPage records={records} go={go} />
    ) : route.page === 'prompts' ? (
      <PromptsPage records={records} go={go} />
    ) : route.page === 'activity' ? (
      <ActivityPage state={state} records={records} go={go} />
    ) : (
      <WorkflowsPage
        entries={entries}
        shown={shown}
        entry={entry}
        now={state.now}
        query={query}
        onQuery={setQuery}
        standing={standing}
        onStanding={setStanding}
        onSelect={workflow => {
          go({page: 'workflows', workflow, run: null});
        }}
        onOpenRun={picked => {
          go({page: 'runs', run: picked});
        }}
        search={search}
      />
    );

  return (
    <div className="flex h-full bg-secondary text-primary">
      {/* The navigation, as a column, where the page is wide. */}
      <aside className="hidden w-[280px] shrink-0 flex-col border-r border-secondary bg-primary lg:flex">
        <div className="px-5 pt-5 pb-2">
          <Brand />
        </div>
        <Navigation {...navigation} />
      </aside>

      {/* The same navigation, slid over the page, where it is not. */}
      <ModalOverlay
        isOpen={menuOpen}
        isDismissable
        onOpenChange={setMenuOpen}
        className="fixed inset-0 z-50 bg-overlay/70 backdrop-blur-[6px] lg:hidden entering:animate-in entering:fade-in entering:duration-150 exiting:animate-out exiting:fade-out exiting:duration-100"
      >
        <Modal className="h-full w-[min(300px,85vw)] entering:animate-in entering:slide-in-from-left entering:duration-200 exiting:animate-out exiting:slide-out-to-left exiting:duration-150">
          <Dialog
            aria-label="Pages"
            className="flex h-full flex-col bg-primary shadow-xl outline-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
              <Brand />
              <CloseButton
                size="md"
                label="Close the menu"
                onPress={() => {
                  setMenuOpen(false);
                }}
              />
            </div>
            <Navigation
              {...navigation}
              onChosen={() => {
                setMenuOpen(false);
              }}
            />
          </Dialog>
        </Modal>
      </ModalOverlay>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-secondary bg-primary px-3 sm:gap-3 sm:px-4 lg:px-6">
          <button
            type="button"
            aria-label="Open the menu"
            onClick={() => {
              setMenuOpen(true);
            }}
            className="inline-flex size-10 items-center justify-center rounded-lg text-fg-secondary outline-focus-ring hover:bg-primary_hover focus-visible:outline-2 lg:hidden"
          >
            <Menu01 className="size-6" aria-hidden />
          </button>
          <ol
            aria-label="You are here"
            className="flex min-w-0 flex-1 items-center gap-1.5 text-sm"
          >
            <li className="hidden truncate font-medium text-tertiary sm:block">
              {state?.project ?? 'looprig'}
            </li>
            {crumbs.map((crumb, index) => (
              <li
                key={crumb.name}
                className="flex min-w-0 items-center gap-1.5"
                aria-current={index === crumbs.length - 1 ? 'page' : undefined}
              >
                <span
                  aria-hidden
                  className={cx(
                    'text-fg-quaternary',
                    index === 0 && 'hidden sm:inline'
                  )}
                >
                  /
                </span>
                {crumb.href === undefined ? (
                  <span className="truncate font-semibold text-primary">
                    {crumb.name}
                  </span>
                ) : (
                  <a
                    href={crumb.href}
                    className="truncate font-medium text-tertiary hover:text-secondary"
                  >
                    {crumb.name}
                  </a>
                )}
              </li>
            ))}
          </ol>
          <button
            type="button"
            aria-label="Go to a workflow, a run or a topic of the guide"
            onClick={() => {
              setPaletteOpen(true);
            }}
            className="inline-flex size-10 items-center justify-center gap-2 rounded-lg bg-primary text-sm text-placeholder shadow-xs ring-1 ring-primary outline-focus-ring ring-inset hover:bg-primary_hover focus-visible:outline-2 md:size-auto md:w-64 md:justify-start md:px-3 md:py-2"
          >
            <SearchLg
              className="size-5 shrink-0 text-fg-quaternary"
              aria-hidden
            />
            <span className="hidden flex-1 truncate text-left md:inline">
              Go to anything
            </span>
            <kbd className="hidden rounded-md px-1.5 font-mono text-xs text-quaternary ring-1 ring-secondary ring-inset md:inline">
              Ctrl K
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => {
              setGlossaryOpen(true);
            }}
            className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-tertiary outline-focus-ring hover:bg-primary_hover hover:text-secondary focus-visible:outline-2 sm:inline-flex"
          >
            What the words mean
          </button>
          <span
            role="status"
            title={
              connected
                ? 'This page updates by itself as things happen'
                : 'The viewer has stopped answering. Start `looprig view` again.'
            }
          >
            <Badge
              type="pill-color"
              color={connected ? 'success' : 'error'}
              size="sm"
            >
              <span
                aria-hidden
                className={cx(
                  'mr-1 inline-block size-1.5 rounded-full',
                  connected
                    ? 'animate-pulse bg-fg-success-secondary'
                    : 'bg-fg-error-secondary'
                )}
              />
              {connected ? 'Live' : 'Disconnected'}
            </Badge>
          </span>
        </header>

        {viewed !== undefined && !viewed.here && (
          <p
            role="status"
            className="flex flex-col gap-2 border-b border-secondary bg-warning-primary px-4 py-2.5 text-sm text-secondary sm:flex-row sm:items-center sm:justify-between lg:px-6"
          >
            <span className="min-w-0">
              You are looking at another checkout of this repository:{' '}
              <strong className="font-semibold text-primary">
                {viewed.branch ?? 'no branch'}
              </strong>{' '}
              in <code className="break-all">{viewed.path}</code>
            </span>
            <a
              href={addressOf(null, '#/work')}
              className="shrink-0 font-semibold text-brand-secondary hover:underline"
            >
              Back to the checkout this viewer was started in
            </a>
          </p>
        )}
        {problem !== null && (
          <p
            role="alert"
            className="border-b border-error_subtle bg-error-primary px-4 py-2.5 text-sm font-medium text-error-primary lg:px-6"
          >
            {problem}
          </p>
        )}

        <div className="min-h-0 flex-1 overflow-hidden">{page}</div>
      </div>

      {glossaryOpen && (
        <Glossary
          onClose={() => {
            setGlossaryOpen(false);
          }}
        />
      )}
      {paletteOpen && (
        <Palette
          entries={entries}
          onGo={go}
          onClose={() => {
            setPaletteOpen(false);
          }}
        />
      )}
    </div>
  );
}

/** While the project is being read. */
function Loading({text}: {readonly text: string}): ReactElement {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <p className="flex items-center gap-3 text-md text-tertiary">
        <span
          aria-hidden
          className="size-5 animate-spin rounded-full border-2 border-secondary border-t-brand"
        />
        {text}
      </p>
    </div>
  );
}
