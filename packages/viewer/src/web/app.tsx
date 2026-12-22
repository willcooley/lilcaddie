import {
  ActivityIcon,
  BookOpenIcon,
  GitBranchIcon,
  HouseIcon,
  MoonIcon,
  Rows3Icon,
  SearchIcon,
  SunIcon,
  WorkflowIcon,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState, type ReactElement} from 'react';

import {AgentsPage} from './agents_page.js';
import {AppsPage} from './apps_page.js';
import {FleetPage} from './fleet_page.js';
import {ActingProvider} from './acting.js';
import {ArchitectureShown} from './architecture_page.js';
import {
  addressOf,
  checkoutScope,
  useArchitecture,
  useSandbox,
  useWatched,
} from './client.js';
import {DocsPage} from './docs_page.js';
import {Glossary} from './glossary.js';
import {Logo} from './icons.js';
import {Overview} from './overview.js';
import {
  ActivityPage,
  DecisionsPage,
  InboxPage,
  ReportPage,
  PromptsPage,
  RunsPage,
  UsagePage,
} from './pages.js';
import {Palette} from './palette.js';
import {runTitle} from './plain.js';
import {RunPage} from './run_page.js';
import {SandboxPage} from './sandbox_page.js';
import {
  APPLICATION_PART,
  formatRoute,
  useRoute,
  type Page,
  type Route,
} from './route.js';
import {TeachPage} from './teach_page.js';
import {cx, type IconComponent} from './ui/index.js';
import {WorkPage} from './work_page.js';
import {WorkflowsPage} from './workflow_page.js';
import {
  filterEntries,
  inboxOf,
  workflowEntries,
  type Standing,
} from './workflows.js';

interface AreaPage {
  readonly page: Page;
  readonly name: string;
  readonly key: string;
}

interface Area {
  readonly id: string;
  readonly name: string;
  readonly holds: string;
  readonly icon: IconComponent;
  readonly pages: readonly AreaPage[];
}

const AREAS: readonly Area[] = [
  {
    id: 'now',
    name: 'Now',
    holds: 'What needs you, what is working, how the latest runs ended',
    icon: HouseIcon,
    pages: [{page: 'overview', name: 'Now', key: 'h'}],
  },
  {
    id: 'work',
    name: 'Work',
    holds:
      'The checkouts of this repository, its architecture, your other applications, and the sandbox’s containers',
    icon: GitBranchIcon,
    pages: [
      {page: 'work', name: 'This repository', key: 'i'},
      {page: 'architecture', name: 'Architecture', key: 'c'},
      {page: 'apps', name: 'All applications', key: 'e'},
      {page: 'fleet', name: 'Who is working', key: 'f'},
      {page: 'sandbox', name: 'Sandbox', key: 's'},
    ],
  },
  {
    id: 'runs',
    name: 'Runs',
    holds: 'Every run, told from start to finish',
    icon: Rows3Icon,
    pages: [
      {page: 'runs', name: 'Runs', key: 'r'},
      {page: 'teach', name: 'Teaching', key: 't'},
      {page: 'agents', name: 'Agents', key: 'm'},
    ],
  },
  {
    id: 'workflows',
    name: 'Workflows',
    holds: 'The loops this project defines, and what each one checks',
    icon: WorkflowIcon,
    pages: [{page: 'workflows', name: 'Workflows', key: 'w'}],
  },
  {
    id: 'record',
    name: 'Record',
    holds: 'Decisions, prompts, activity and token use: the audit trail',
    icon: ActivityIcon,
    pages: [
      {page: 'decisions', name: 'Decisions', key: 'd'},
      {page: 'prompts', name: 'Prompts', key: 'p'},
      {page: 'activity', name: 'Activity', key: 'a'},
      {page: 'usage', name: 'Token use', key: 'u'},
      {page: 'report', name: 'The last day', key: 'y'},
    ],
  },
];

const NAV_ITEMS = AREAS.flatMap(area => area.pages);
const DOCS_KEY = 'o';

function areaOf(page: Page): Area | undefined {
  return AREAS.find(area =>
    area.pages.some(
      item => item.page === (page === 'inbox' ? 'overview' : page)
    )
  );
}

function routeTo(page: Page): Route {
  if (page === 'workflows') return {page, workflow: null, run: null};
  if (page === 'architecture') return {page, part: APPLICATION_PART};
  if (page === 'agents') return {page, agent: null};
  if (page === 'docs') return {page, section: null, topic: null};
  return page === 'teach' || page === 'runs' ? {page, run: null} : {page};
}

const THEME_KEY = 'lilcaddie.theme';

function storedTheme(): 'light' | 'dark' | null {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    return null;
  }
}

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

const SIDE_ROW =
  'group flex min-h-8 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm outline-ring transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2';

function SideLink(link: {
  readonly href: string;
  readonly name: string;
  readonly holds: string;
  readonly icon: IconComponent;
  readonly on: boolean;
  readonly count?: number;
  readonly keys?: string;
}): ReactElement {
  const {href, name, holds, on, count, keys} = link;
  return (
    <a
      href={href}
      title={holds}
      aria-current={on ? 'page' : undefined}
      className={cx(
        SIDE_ROW,
        'font-medium',
        on
          ? 'bg-card text-foreground shadow-xs ring-1 ring-border'
          : 'text-secondary-foreground hover:bg-secondary hover:text-foreground'
      )}
    >
      <link.icon
        aria-hidden
        className={cx(
          'size-4 shrink-0',
          on ? 'text-primary' : 'text-unlit group-hover:text-muted-foreground'
        )}
      />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {count !== undefined && count > 0 ? (
        <span
          aria-label={`${count} waiting on you`}
          className="min-w-5 rounded-full bg-caution px-1.5 text-center text-xs leading-5 font-semibold text-on-accent"
        >
          {count}
        </span>
      ) : (
        keys !== undefined && (
          <kbd className="hidden font-mono text-xs text-muted-foreground group-hover:inline">
            {keys}
          </kbd>
        )
      )}
    </a>
  );
}

function BottomLink(link: {
  readonly href: string;
  readonly name: string;
  readonly icon: IconComponent;
  readonly on: boolean;
  readonly count?: number;
}): ReactElement {
  const {href, name, on, count} = link;
  return (
    <a
      href={href}
      aria-current={on ? 'page' : undefined}
      className={cx(
        'relative flex min-w-0 flex-1 flex-col items-center gap-1 px-1 pt-2 pb-2.5 text-[11px] leading-none font-medium outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2',
        on ? 'text-foreground' : 'text-muted-foreground'
      )}
    >
      <span className="relative">
        <link.icon
          aria-hidden
          className={cx('size-5', on ? 'text-primary' : 'text-unlit')}
        />
        {count !== undefined && count > 0 && (
          <span
            aria-label={`${count} waiting on you`}
            className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-caution px-1 text-center text-[10px] leading-4 font-bold text-on-accent"
          >
            {count}
          </span>
        )}
      </span>
      <span className="max-w-full truncate">{name}</span>
    </a>
  );
}

export function App(): ReactElement {
  const [route, go] = useRoute();
  const [query, setQuery] = useState('');
  const [standing, setStanding] = useState<Standing | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark' | null>(storedTheme);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const search = useRef<HTMLInputElement>(null);
  const leader = useRef(false);

  const onWorkflows = route.page === 'workflows';
  const routeWorkflow = onWorkflows ? route.workflow : null;
  const routeRun = onWorkflows ? route.run : null;

  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const {
    state,
    records,
    teach,
    agents,
    work,
    applications,
    live: liveRuns,
    usage,
    fleet,
    report,
    detail,
    problem,
    connected,
    changes,
    reread,
  } = useWatched(selectedRun);
  const architecture = useArchitecture(
    route.page === 'architecture' ? route.part : null,
    changes
  );
  const shownProblem = problem ?? architecture.problem;
  const sandbox = useSandbox(route.page === 'sandbox');
  const acting = useMemo(
    () =>
      state === null
        ? null
        : {
            view: state.acting,
            done: reread,
            held: (runId: string): readonly string[] =>
              state.waiting
                .filter(decision => decision.runId === runId)
                .map(decision => decision.id),
          },
    [state, reread]
  );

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
  useEffect(() => {
    if (routeRun !== null) go({page: 'runs', run: routeRun});
  }, [go, routeRun]);
  const toldRun = route.page === 'runs' ? route.run : null;
  const told =
    toldRun === null
      ? undefined
      : state?.runs.find(found => found.id === toldRun);
  useEffect(() => {
    setSelectedRun(toldRun);
  }, [toldRun]);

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
        else if (key === DOCS_KEY) go(routeTo('docs'));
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
  const viewed =
    checkoutScope() === null
      ? undefined
      : work?.items.find(item => item.viewing);
  const hasSomething: Readonly<Partial<Record<Page, boolean>>> = {
    usage: records !== null && records.tokens.length > 0,
    fleet: fleet !== null && fleet.agents.length > 0,
    sandbox:
      sandbox.view !== null &&
      sandbox.view.containers.length + sandbox.view.held.length > 0,
    teach: teach !== null && teach.runs.length > 0,
    agents:
      agents !== null &&
      (agents.messages.length > 0 || agents.listening !== null),
  };
  const area = areaOf(route.page);
  const tabs = (area?.pages ?? []).filter(
    item => hasSomething[item.page] !== false || item.page === route.page
  );
  const here =
    work?.items.find(item => item.viewing) ??
    work?.items.find(item => item.here);
  const live = (state?.runs ?? []).filter(run => run.live);
  const onTheme = (): void => {
    setTheme(dark ? 'light' : 'dark');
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
                current?.name ??
                (route.page === 'inbox'
                  ? 'Waiting on you'
                  : route.page === 'docs'
                    ? 'Docs'
                    : 'Now'),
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
      <Overview
        state={state}
        usage={usage}
        live={liveRuns}
        entries={entries}
        go={go}
      />
    ) : route.page === 'apps' ? (
      applications === null ? (
        <Loading text="Reading your applications…" />
      ) : (
        <AppsPage applications={applications} />
      )
    ) : route.page === 'fleet' ? (
      fleet === null ? (
        <Loading text="Reading who has been at work…" />
      ) : (
        <FleetPage fleet={fleet} />
      )
    ) : route.page === 'sandbox' ? (
      sandbox.view === null ? (
        <Loading
          text={sandbox.problem ?? 'Asking Docker what the sandbox holds…'}
        />
      ) : (
        <SandboxPage sandbox={sandbox.view} onChanged={sandbox.reread} />
      )
    ) : route.page === 'work' ? (
      work === null ? (
        <Loading text="Asking git about this repository’s checkouts…" />
      ) : (
        <WorkPage work={work} now={state.now} />
      )
    ) : route.page === 'architecture' ? (
      architecture.answer === null ? (
        <Loading
          text={
            architecture.problem === null
              ? 'Reading the architecture…'
              : 'Nothing to show.'
          }
        />
      ) : (
        <ArchitectureShown answer={architecture.answer} />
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
    ) : route.page === 'report' ? (
      report === null ? (
        <Loading text="Counting the last day…" />
      ) : (
        <ReportPage report={report} />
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
    <ActingProvider value={acting}>
      <div className="flex h-full flex-col bg-background text-foreground lg:flex-row">
        {}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-border lg:flex">
          <div className="flex flex-col gap-3 px-3 pt-4 pb-3">
            <a
              href={formatRoute({page: 'overview'})}
              className="flex min-w-0 items-center gap-2.5 rounded-md px-1 outline-ring focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span className="shrink-0 text-accent">
                <Logo />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-semibold text-foreground">
                  LilCaddie
                </span>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  {state?.project !== undefined && (
                    <>
                      <span className="truncate font-medium text-secondary-foreground">
                        {state.project}
                      </span>
                      <span aria-hidden className="text-unlit">
                        ·
                      </span>
                    </>
                  )}
                  <GitBranchIcon aria-hidden className="size-3 shrink-0" />
                  <span className="truncate">
                    {here?.branch ?? 'no branch'}
                  </span>
                </span>
              </span>
            </a>
            <button
              type="button"
              title="Go to a workflow, a run or a topic of the guide"
              aria-keyshortcuts="Control+K"
              onClick={() => {
                setPaletteOpen(true);
              }}
              className="flex h-8 w-full items-center gap-2 rounded-md bg-card px-2.5 text-sm text-muted-foreground shadow-xs ring-1 ring-border outline-ring transition-colors duration-100 hover:text-muted-foreground hover:ring-input focus-visible:outline-2"
            >
              <SearchIcon className="size-4 shrink-0 text-unlit" aria-hidden />
              <span className="flex-1 truncate text-left">Go to…</span>
              <kbd className="font-mono text-xs text-muted-foreground">
                Ctrl K
              </kbd>
            </button>
          </div>

          <nav aria-label="Areas" className="grid gap-0.5 px-2">
            {AREAS.map(item => {
              const first = item.pages[0];
              return first === undefined ? null : (
                <SideLink
                  key={item.id}
                  href={formatRoute(routeTo(first.page))}
                  name={item.name}
                  holds={item.holds}
                  icon={item.icon}
                  on={area === item}
                  keys={`G ${first.key.toUpperCase()}`}
                  {...(item.id === 'now' ? {count: waiting} : {})}
                />
              );
            })}
          </nav>

          {}
          <div className="mt-5 min-h-0 flex-1 overflow-y-auto px-2">
            <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">
              Running now
            </h2>
            {live.length === 0 ? (
              <p className="px-2 py-1 text-sm text-muted-foreground">
                Nothing is running.
              </p>
            ) : (
              <ul className="grid gap-0.5">
                {live.map(run => {
                  const on = toldRun === run.id;
                  return (
                    <li key={run.id}>
                      <a
                        href={formatRoute({page: 'runs', run: run.id})}
                        aria-current={on ? 'page' : undefined}
                        title={run.goal ?? run.loop}
                        className={cx(
                          SIDE_ROW,
                          'items-start',
                          on
                            ? 'bg-card shadow-xs ring-1 ring-border'
                            : 'hover:bg-secondary'
                        )}
                      >
                        <span
                          aria-hidden
                          className={cx(
                            'mt-1.5 size-2 shrink-0 rounded-full',
                            run.status === 'active'
                              ? 'animate-pulse bg-proceed'
                              : 'bg-caution'
                          )}
                        />
                        <span className="min-w-0 flex-1 leading-snug">
                          <span className="block truncate font-medium text-foreground">
                            {runTitle(run.goal, run.loop)}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {run.status === 'active'
                              ? `${run.loop}, in ${run.phase}`
                              : `${run.loop}, ${run.status}: waiting on you`}
                          </span>
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="grid gap-0.5 border-t border-border px-2 py-2">
            <SideLink
              href={formatRoute(routeTo('docs'))}
              name="Docs"
              holds="The guide: setup, commands, how-to, security"
              icon={BookOpenIcon}
              on={route.page === 'docs'}
              keys={`G ${DOCS_KEY.toUpperCase()}`}
            />
            <div className="flex items-center gap-1 px-2 pt-1 text-xs text-muted-foreground">
              <span
                role="status"
                title={
                  connected
                    ? 'This page updates by itself as things happen'
                    : 'The viewer has stopped answering. Start `lilcaddie view` again.'
                }
                className={cx(
                  'flex min-w-0 flex-1 items-center gap-1.5',
                  !connected && 'font-medium text-danger'
                )}
              >
                <span
                  aria-hidden
                  className={cx(
                    'size-1.5 shrink-0 rounded-full',
                    connected ? 'bg-proceed' : 'bg-danger'
                  )}
                />
                {connected ? 'Live' : 'Disconnected'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setGlossaryOpen(true);
                }}
                className="rounded-md px-1.5 py-1 outline-ring hover:bg-secondary hover:text-foreground focus-visible:outline-2"
              >
                Glossary
              </button>
              <button
                type="button"
                onClick={onTheme}
                aria-label={dark ? 'Use the light theme' : 'Use the dark theme'}
                title={dark ? 'Use the light theme' : 'Use the dark theme'}
                className="rounded-md p-1.5 outline-ring hover:bg-secondary hover:text-foreground focus-visible:outline-2"
              >
                {dark ? (
                  <SunIcon className="size-4" aria-hidden />
                ) : (
                  <MoonIcon className="size-4" aria-hidden />
                )}
              </button>
            </div>
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {}
          <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border px-4 sm:px-6 lg:px-10">
            <a
              href={formatRoute({page: 'overview'})}
              className="text-accent lg:hidden"
              aria-label="LilCaddie: Now"
            >
              <Logo />
            </a>
            <ol
              aria-label="You are here"
              className="flex min-w-0 flex-1 items-center gap-2 text-sm"
            >
              {crumbs.map((crumb, index) => (
                <li
                  key={crumb.name}
                  className="flex min-w-0 items-center gap-2"
                  aria-current={
                    index === crumbs.length - 1 ? 'page' : undefined
                  }
                >
                  {index > 0 && (
                    <span aria-hidden className="text-unlit">
                      /
                    </span>
                  )}
                  {crumb.href === undefined ? (
                    <span className="truncate font-medium text-foreground">
                      {crumb.name}
                    </span>
                  ) : (
                    <a
                      href={crumb.href}
                      className="truncate text-muted-foreground hover:text-foreground"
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
              className="inline-flex size-9 items-center justify-center rounded-md text-unlit outline-ring hover:bg-secondary focus-visible:outline-2 lg:hidden"
            >
              <SearchIcon className="size-5" aria-hidden />
            </button>
          </header>

          {}
          {tabs.length > 1 && (
            <nav
              aria-label={`${area?.name ?? 'This area'}: pages`}
              className="flex h-10 shrink-0 items-stretch gap-6 overflow-x-auto border-b border-border px-4 scrollbar-hide sm:px-6 lg:px-10"
            >
              {tabs.map(item => {
                const on = item.page === route.page;
                return (
                  <a
                    key={item.page}
                    href={formatRoute(routeTo(item.page))}
                    aria-current={on ? 'page' : undefined}
                    title={`${item.name} (G then ${item.key.toUpperCase()})`}
                    className={cx(
                      '-mb-px flex shrink-0 items-center border-b-2 text-sm font-medium outline-ring transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2',
                      on
                        ? 'border-primary text-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {item.name}
                  </a>
                );
              })}
            </nav>
          )}

          {viewed !== undefined && !viewed.here && (
            <p
              role="status"
              className="flex flex-col gap-2 border-b border-border bg-caution/8 px-4 py-2 text-sm text-secondary-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10"
            >
              <span className="min-w-0">
                You are looking at another checkout of this repository:{' '}
                <strong className="font-semibold text-foreground">
                  {viewed.branch ?? 'no branch'}
                </strong>{' '}
                in <code className="break-all">{viewed.path}</code>
              </span>
              <a
                href={addressOf(null, '#/work')}
                className="shrink-0 font-semibold text-accent-strong hover:underline"
              >
                Back to the checkout this viewer was started in
              </a>
            </p>
          )}
          {shownProblem !== null && (
            <p
              role="alert"
              className="border-b border-destructive/45 bg-destructive/8 px-4 py-2 text-sm font-medium text-destructive sm:px-6 lg:px-10"
            >
              {shownProblem}
            </p>
          )}

          <div className="min-h-0 flex-1 overflow-hidden">{page}</div>
        </div>

        {}
        <nav
          aria-label="Areas"
          className="flex shrink-0 items-stretch border-t border-border bg-card lg:hidden"
        >
          {AREAS.map(item => {
            const first = item.pages[0];
            return first === undefined ? null : (
              <BottomLink
                key={item.id}
                href={formatRoute(routeTo(first.page))}
                name={item.name}
                icon={item.icon}
                on={area === item}
                {...(item.id === 'now' ? {count: waiting} : {})}
              />
            );
          })}
          <BottomLink
            href={formatRoute(routeTo('docs'))}
            name="Docs"
            icon={BookOpenIcon}
            on={route.page === 'docs'}
          />
        </nav>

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
    </ActingProvider>
  );
}

function Loading({text}: {readonly text: string}): ReactElement {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <p className="flex items-center gap-3 text-md text-muted-foreground">
        <span
          aria-hidden
          className="size-5 animate-spin rounded-full border-2 border-border border-t-primary"
        />
        {text}
      </p>
    </div>
  );
}
