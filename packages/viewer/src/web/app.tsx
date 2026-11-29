/**
 * The viewer's shell: a navigation ordered by what a person opens the viewer
 * to find out, a bar that says where they are, and the page between.
 *
 *   Now          Home, Runs, Teach, Agents      what needs you, what is moving
 *   Definitions  Workflows                      what the project defines
 *   Audit        Decisions, Prompts, Activity,  the record, by category, for
 *                Usage                          whoever needs to verify it
 *
 * A run has a page of its own (`#/runs/<id>`): the one place its story is
 * told. What waits on a person is on Home, and counted beside its name.
 */
import {useEffect, useMemo, useRef, useState, type ReactElement} from 'react';

import {AgentsPage} from './agents_page.js';
import {addressOf, checkoutScope, useWatched} from './client.js';
import {
  ActivityIcon,
  AgentsIcon,
  AppsIcon,
  DecisionsIcon,
  Logo,
  OverviewIcon,
  PromptsIcon,
  RunsIcon,
  SearchIcon,
  TeachIcon,
  ThemeIcon,
  UsageIcon,
  WorkIcon,
  WorkflowsIcon,
} from './icons.js';
import {AppsPage} from './apps_page.js';
import {Glossary} from './glossary.js';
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
  readonly icon: () => ReactElement;
}

/** The navigation: each group answers one question a person arrives with. */
const NAV: ReadonlyArray<{
  readonly group: string;
  readonly items: readonly NavItem[];
}> = [
  {
    group: 'Everything you work on',
    items: [
      {page: 'apps', name: 'Applications', key: 'e', icon: AppsIcon},
      {page: 'work', name: 'Work in this one', key: 'i', icon: WorkIcon},
    ],
  },
  {
    group: 'This checkout, now',
    items: [
      {page: 'overview', name: 'Home', key: 'h', icon: OverviewIcon},
      {page: 'runs', name: 'Runs', key: 'r', icon: RunsIcon},
      {page: 'teach', name: 'Teach', key: 't', icon: TeachIcon},
      {page: 'agents', name: 'Agents', key: 'm', icon: AgentsIcon},
    ],
  },
  {
    group: 'Definitions',
    items: [
      {page: 'workflows', name: 'Workflows', key: 'w', icon: WorkflowsIcon},
    ],
  },
  {
    group: 'Audit',
    items: [
      {page: 'decisions', name: 'Decisions', key: 'd', icon: DecisionsIcon},
      {page: 'prompts', name: 'Prompts', key: 'p', icon: PromptsIcon},
      {page: 'activity', name: 'Activity', key: 'a', icon: ActivityIcon},
      {page: 'usage', name: 'Usage', key: 'u', icon: UsageIcon},
    ],
  },
];

const NAV_ITEMS = NAV.flatMap(group => group.items);

function routeTo(page: Page): Route {
  if (page === 'workflows') return {page, workflow: null, run: null};
  if (page === 'agents') return {page, agent: null};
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

/** The viewer. */
export function App(): ReactElement {
  const [route, go] = useRoute();
  const [query, setQuery] = useState('');
  const [standing, setStanding] = useState<Standing | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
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
  const runId = toldRun;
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
  // The checkout being looked at, when it is not the one this was started in.
  const viewed =
    checkoutScope() === null
      ? undefined
      : work?.items.find(item => item.viewing);
  // Token use has a page only once there is a reading to show on it.
  const measured = records !== null && records.tokens.length > 0;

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
            {items
              .filter(item => item.page !== 'usage' || measured)
              .map(item => (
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
                  {item.page === 'overview' && waiting > 0 && (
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
          {toldRun !== null ? (
            <>
              <li>
                <a href={formatRoute(routeTo('runs'))}>Runs</a>
              </li>
              <li aria-current="page">
                {told === undefined ? toldRun : runTitle(told.goal, told.loop)}
              </li>
            </>
          ) : entry === undefined ? (
            <li aria-current="page">
              {current?.name ?? (route.page === 'inbox' ? 'Inbox' : 'Home')}
            </li>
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
        <button
          type="button"
          className="button help"
          onClick={() => {
            setGlossaryOpen(true);
          }}
        >
          What the words mean
        </button>
        <span
          className={connected ? 'live' : 'live is-down'}
          role="status"
          title={
            connected
              ? 'This page updates by itself as things happen'
              : 'The viewer has stopped answering. Start `looprig view` again.'
          }
        >
          {connected ? 'Live' : 'Disconnected'}
        </span>
      </header>

      {viewed !== undefined && !viewed.here && (
        <p className="scope" role="status">
          <span>
            You are looking at another checkout of this repository:{' '}
            <strong>{viewed.branch ?? 'no branch'}</strong> in{' '}
            <code>{viewed.path}</code>
          </span>
          <a className="button" href={addressOf(null, '#/work')}>
            Back to the checkout this viewer was started in
          </a>
        </p>
      )}
      {problem !== null && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}

      <div className="page">
        {state === null ||
        records === null ||
        teach === null ||
        agents === null ? (
          <p className="empty">
            {problem === null ? 'Reading the project…' : 'Nothing to show.'}
          </p>
        ) : route.page === 'inbox' ? (
          <InboxPage state={state} entries={entries} go={go} />
        ) : route.page === 'overview' ? (
          <Overview state={state} entries={entries} go={go} />
        ) : route.page === 'apps' ? (
          applications === null ? (
            <p className="empty">Reading your applications…</p>
          ) : (
            <AppsPage applications={applications} />
          )
        ) : route.page === 'work' ? (
          work === null ? (
            <p className="empty">
              Asking git about this repository’s checkouts…
            </p>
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
        )}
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
          onGo={(workflow, picked) => {
            setPaletteOpen(false);
            // A run opens as its own page; a workflow, as its definition.
            go(
              picked === null
                ? {page: 'workflows', workflow, run: null}
                : {page: 'runs', run: picked}
            );
          }}
          onClose={() => {
            setPaletteOpen(false);
          }}
        />
      )}
    </div>
  );
}
