/**
 * The viewer's shell: a navigation grouped by what a person came to do, a
 * bar that says where they are, and the page between.
 *
 *   Act       Inbox                          what is waiting on you
 *   Monitor   Overview, Runs, Usage          how things stand
 *   Build     Workflows                      what the project defines
 *   Records   Decisions, Prompts, Activity   what happened, by category
 */
import {useEffect, useMemo, useRef, useState, type ReactElement} from 'react';

import {useWatched} from './client.js';
import {
  ActivityIcon,
  DecisionsIcon,
  InboxIcon,
  Logo,
  OverviewIcon,
  PromptsIcon,
  RunsIcon,
  SearchIcon,
  ThemeIcon,
  UsageIcon,
  WorkflowsIcon,
} from './icons.js';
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
import {formatRoute, useRoute, type Page, type Route} from './route.js';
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
  readonly icon: () => ReactElement;
}

/** The navigation: each group is one reason to open the viewer. */
const NAV: ReadonlyArray<{
  readonly group: string;
  readonly items: readonly NavItem[];
}> = [
  {
    group: 'Act',
    items: [{page: 'inbox', name: 'Inbox', key: 'i', icon: InboxIcon}],
  },
  {
    group: 'Monitor',
    items: [
      {page: 'overview', name: 'Overview', key: 'o', icon: OverviewIcon},
      {page: 'runs', name: 'Runs', key: 'r', icon: RunsIcon},
      {page: 'usage', name: 'Usage', key: 'u', icon: UsageIcon},
    ],
  },
  {
    group: 'Build',
    items: [
      {page: 'workflows', name: 'Workflows', key: 'w', icon: WorkflowsIcon},
    ],
  },
  {
    group: 'Records',
    items: [
      {page: 'decisions', name: 'Decisions', key: 'd', icon: DecisionsIcon},
      {page: 'prompts', name: 'Prompts', key: 'p', icon: PromptsIcon},
      {page: 'activity', name: 'Activity', key: 'a', icon: ActivityIcon},
    ],
  },
];

const NAV_ITEMS = NAV.flatMap(group => group.items);

function routeTo(page: Page): Route {
  return page === 'workflows' ? {page, workflow: null, run: null} : {page};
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

/** The viewer. */
export function App(): ReactElement {
  const [route, go] = useRoute();
  const [query, setQuery] = useState('');
  const [standing, setStanding] = useState<Standing | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark' | null>(storedTheme);
  const search = useRef<HTMLInputElement>(null);
  // `G` then a letter goes to a page; this is whether `G` was just pressed.
  const leader = useRef(false);

  const onWorkflows = route.page === 'workflows';
  const routeWorkflow = onWorkflows ? route.workflow : null;
  const routeRun = onWorkflows ? route.run : null;

  // The run whose history is read is known only once the state is; the
  // first read is made without one, and the id below follows.
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const {state, records, detail, problem, connected} = useWatched(selectedRun);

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
  const run =
    entry === undefined
      ? null
      : (entry.runs.find(found => found.id === routeRun) ??
        entry.latest ??
        null);
  const runId = run?.id ?? null;
  useEffect(() => {
    setSelectedRun(runId);
  }, [runId]);

  useEffect(() => {
    if (theme === null) {
      document.documentElement.removeAttribute('data-theme');
      return;
    }
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // The choice then lasts only until the page is closed.
    }
  }, [theme]);
  const dark =
    theme === null
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : theme === 'dark';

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

  return (
    <div className="app">
      <nav className="rail" aria-label="Pages">
        <a className="rail-brand" href={formatRoute({page: 'overview'})}>
          <Logo />
          <span>looprig</span>
        </a>
        {NAV.map(({group, items}) => (
          <section key={group} className="rail-group">
            <h2>{group}</h2>
            {items.map(item => (
              <a
                key={item.page}
                className={
                  route.page === item.page ? 'rail-link is-on' : 'rail-link'
                }
                aria-current={route.page === item.page ? 'page' : undefined}
                href={formatRoute(routeTo(item.page))}
                title={`${item.name} (G then ${item.key.toUpperCase()})`}
              >
                <item.icon />
                <span className="rail-name">{item.name}</span>
                {item.page === 'inbox' && waiting > 0 && (
                  <span
                    className="rail-badge"
                    aria-label={`${waiting} waiting on you`}
                  >
                    {waiting}
                  </span>
                )}
              </a>
            ))}
          </section>
        ))}
        <button
          type="button"
          className="rail-link rail-end"
          onClick={() => {
            setTheme(dark ? 'light' : 'dark');
          }}
        >
          <ThemeIcon dark={dark} />
          <span className="rail-name">
            {dark ? 'Light theme' : 'Dark theme'}
          </span>
        </button>
      </nav>

      <header className="topbar">
        <ol className="crumbs" aria-label="You are here">
          <li>{state?.project ?? 'looprig'}</li>
          {entry === undefined ? (
            <li aria-current="page">{current?.name ?? 'Overview'}</li>
          ) : (
            <>
              <li>
                <a href={formatRoute(routeTo('workflows'))}>Workflows</a>
              </li>
              <li aria-current="page">{entry.workflow.name}</li>
            </>
          )}
        </ol>
        <button
          type="button"
          className="jump"
          aria-label="Go to a workflow or a run"
          onClick={() => {
            setPaletteOpen(true);
          }}
        >
          <SearchIcon />
          <span>Go to a workflow or a run</span>
          <kbd>Ctrl K</kbd>
        </button>
        <span className={connected ? 'live' : 'live is-down'} role="status">
          {connected ? 'Live' : 'Disconnected'}
        </span>
      </header>

      {problem !== null && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}

      <div className="page">
        {state === null || records === null ? (
          <p className="empty">
            {problem === null ? 'Reading the project…' : 'Nothing to show.'}
          </p>
        ) : route.page === 'inbox' ? (
          <InboxPage state={state} entries={entries} go={go} />
        ) : route.page === 'overview' ? (
          <Overview
            state={state}
            entries={entries}
            go={go}
            openStanding={picked => {
              setQuery('');
              setStanding(picked);
              go(routeTo('workflows'));
            }}
          />
        ) : route.page === 'runs' ? (
          <RunsPage state={state} go={go} />
        ) : route.page === 'usage' ? (
          <UsagePage state={state} records={records} go={go} />
        ) : route.page === 'decisions' ? (
          <DecisionsPage records={records} go={go} />
        ) : route.page === 'prompts' ? (
          <PromptsPage records={records} go={go} />
        ) : route.page === 'activity' ? (
          <ActivityPage records={records} go={go} />
        ) : (
          <WorkflowsPage
            entries={entries}
            shown={shown}
            entry={entry}
            run={run}
            detail={detail}
            query={query}
            onQuery={setQuery}
            standing={standing}
            onStanding={setStanding}
            onSelect={(workflow, picked) => {
              go({page: 'workflows', workflow, run: picked});
            }}
            search={search}
          />
        )}
      </div>

      {paletteOpen && (
        <Palette
          entries={entries}
          onGo={(workflow, picked) => {
            setPaletteOpen(false);
            go({page: 'workflows', workflow, run: picked});
          }}
          onClose={() => {
            setPaletteOpen(false);
          }}
        />
      )}
    </div>
  );
}
