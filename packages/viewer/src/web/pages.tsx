/**
 * The pages that list one kind of thing across the whole project.
 *
 *   Inbox       what is waiting on a person, grouped by what to do about it
 *   Runs        every run
 *   Decisions   the questions agents raised, and how each was answered
 *   Prompts     what people typed
 *   Activity    ledger events and tool calls
 *   Usage       tokens
 *
 * They share one frame: a heading that says what the page is for, a toolbar
 * that searches and narrows by category, and the list.
 *
 * Built from Untitled UI components (ui/) and the page kit made from them
 * (kit.tsx), in looprig's theme (theme.css).
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import {ArrowDown, ArrowUp} from '@untitledui/icons';
import {useState, type ReactElement, type ReactNode} from 'react';

import type {RecordsView, RunView, StateView} from '../api.js';
import {LedgerGroups} from './activity_groups.js';
import {eventSentence, isHousekeeping} from './events.js';
import {
  between,
  clockTime,
  duration,
  fullTime,
  latestInstant,
  whereabouts,
} from './format.js';
import {Decisions, Payload} from './history.js';
import {
  CommandLine,
  CountBadge,
  Empty,
  Filters,
  Metric,
  Metrics,
  Page,
  PageHeader,
  PhaseSteps,
  Row,
  RowList,
  SearchField,
  Section,
  ToneBadge,
  Toolbar,
} from './kit.js';
import {SORT_KEYS, SORT_NAMES, sortValue, type SortKey} from './overview.js';
import {familyWords, runTitle, statusWords, whenWords} from './plain.js';
import type {Route} from './route.js';
import {shortTokens, tokens} from './timeline.js';
import {
  Badge,
  Button,
  NativeSelect,
  Tab,
  TabList,
  TabPanel,
  Table,
  TableBody,
  TableCard,
  TableCardHeader,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  cx,
} from './ui/index.js';
import {
  STANDINGS,
  STANDING_WORDS,
  inboxOf,
  matches,
  standingOf,
  type Standing,
  type WorkflowEntry,
} from './workflows.js';

type Go = (route: Route) => void;

/** One choice in a row of category filters: a category, and how many fall in it. */
interface Choice<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly count: number;
}

/**
 * The kit's `Filters` for categories that are counted: the first choice is
 * all of them with the total, and a category nothing falls in is left out.
 */
function CountedFilters<T extends string>({
  label,
  name,
  choices,
  total: given,
  value,
  onChange,
}: {
  readonly label: string;
  readonly choices: ReadonlyArray<Choice<T>>;
  /** What the categories are, in a word, shown before them. */
  readonly name: string;
  /** How many there are in all, where the categories overlap. */
  readonly total?: number;
  /** The category chosen, or null for all of them. */
  readonly value: T | null;
  readonly onChange: (value: T | null) => void;
}): ReactElement {
  const total = given ?? choices.reduce((sum, choice) => sum + choice.count, 0);
  return (
    <Filters
      label={label}
      name={name}
      value={value}
      onChange={onChange}
      all={{label: 'All', count: total}}
      choices={choices.filter(choice => choice.count > 0)}
    />
  );
}

/** The frame every list page sits in. */
function PageFrame({
  title,
  lead,
  toolbar,
  children,
}: {
  readonly title: string;
  /** One sentence: what the page is for. */
  readonly lead: string;
  readonly toolbar?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <Page>
      <PageHeader title={title} lead={lead} />
      {toolbar !== undefined && <Toolbar>{toolbar}</Toolbar>}
      {children}
    </Page>
  );
}

/** A link to where a record came from: its workflow, opened at its run. */
function Origin({
  loop,
  runId,
  go,
}: {
  readonly loop: string | null;
  readonly runId: string | null;
  readonly go: Go;
}): ReactElement {
  if (loop === null) return <span className="text-quaternary">No run</span>;
  return (
    <Button
      color="link-color"
      size="sm"
      onPress={() => {
        go(
          runId === null
            ? {page: 'workflows', workflow: loop, run: null}
            : {page: 'runs', run: runId}
        );
      }}
    >
      {loop}
    </Button>
  );
}

/** What a part of a page says beside its heading: how much of it is shown. */
function Showing({children}: {readonly children: ReactNode}): ReactElement {
  return (
    <span className="shrink-0 text-sm whitespace-nowrap text-tertiary">
      {children}
    </span>
  );
}

// ----------------------------------------------------------------- inbox

/** One thing waiting on a person. */
function InboxItem({
  kind,
  title,
  note,
  commands,
  onOpen,
}: {
  readonly kind: string;
  readonly title: string;
  readonly note: string;
  /** What to type, the usual choice first. */
  readonly commands: readonly string[];
  readonly onOpen: () => void;
}): ReactElement {
  return (
    <li className="flex min-w-0 flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
      <div className="min-w-0 lg:flex-1">
        <p className="text-xs font-semibold break-words text-tertiary">
          {kind}
        </p>
        <h3 className="mt-1 text-md font-semibold break-words text-primary">
          {title}
        </h3>
        <p className="mt-1 text-sm break-words text-tertiary">{note}</p>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-2 lg:max-w-[50%] lg:items-end">
        {commands.map(command => (
          <CommandLine key={command} text={command} />
        ))}
        <Button color="secondary" size="md" onPress={onOpen}>
          Open the run
        </Button>
      </div>
    </li>
  );
}

/** One group of the inbox: what to do, how many, and the items. */
function InboxGroup({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count: number;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <Section title={title} badge={<CountBadge value={count} />} flush>
      <ul className="divide-y divide-secondary">{children}</ul>
    </Section>
  );
}

/** The inbox: everything waiting on a person, by what to do about it. */
export function InboxPage({
  state,
  entries,
  go,
}: {
  readonly state: StateView;
  readonly entries: readonly WorkflowEntry[];
  readonly go: Go;
}): ReactElement {
  const {held, stopped, count} = inboxOf(state, entries);
  const openRun = (run: RunView) => (): void => {
    go({page: 'runs', run: run.id});
  };
  const nothing = count === 0;
  return (
    <PageFrame
      title="Inbox"
      lead="What is waiting on you, grouped by what to do about it. The viewer is read-only: each item gives the command to run in a terminal."
    >
      {nothing && (
        <Section>
          <Empty title="Nothing is waiting on you">
            A question an agent cannot settle on its own, a run that is paused
            or has spent its retries, and a workflow whose last run stopped all
            appear here.
          </Empty>
        </Section>
      )}
      {state.waiting.length > 0 && (
        <InboxGroup
          title="Approve or reject a decision"
          count={state.waiting.length}
        >
          {state.waiting.map(item => (
            <InboxItem
              key={item.id}
              kind={`${item.loop} · asked ${fullTime(item.createdAt)}`}
              title={item.question}
              note={`The agent would choose “${item.chosen}”. Held because: ${item.rule}.`}
              commands={[
                `looprig approve ${item.id}`,
                `looprig reject ${item.id}`,
              ]}
              onOpen={() => {
                go({page: 'runs', run: item.runId});
              }}
            />
          ))}
        </InboxGroup>
      )}
      {held.length > 0 && (
        <InboxGroup title="Unblock a run" count={held.length}>
          {held.map(run => (
            <InboxItem
              key={run.id}
              kind={`${run.loop} · ${run.status} at ${whereabouts(run)}`}
              title={run.goal ?? 'No goal given'}
              note={run.reason ?? 'Waiting for a person.'}
              commands={[
                run.status === 'paused'
                  ? 'looprig resume'
                  : `looprig approve ${run.id}`,
                `looprig abort ${run.id}`,
              ]}
              onOpen={openRun(run)}
            />
          ))}
        </InboxGroup>
      )}
      {stopped.length > 0 && (
        <InboxGroup title="Look at a run that stopped" count={stopped.length}>
          {stopped.map(run => (
            <InboxItem
              key={run.id}
              kind={`${run.loop} · ${run.status} at ${whereabouts(run)}`}
              title={run.goal ?? 'No goal given'}
              note={run.reason ?? 'It ended without completing.'}
              commands={[`looprig start ${run.loop}`]}
              onOpen={openRun(run)}
            />
          ))}
        </InboxGroup>
      )}
    </PageFrame>
  );
}

// ------------------------------------------------------------------ runs

/** The standings a run can have; a run is never "not run". */
const RUN_STANDINGS = STANDINGS.filter(standing => standing !== 'idle');

/** The columns that sort largest or newest first when first chosen. */
const NUMERIC_SORTS: ReadonlySet<SortKey> = new Set([
  'started',
  'duration',
  'tokens',
]);

/**
 * A cell of a column of numbers: its digits in columns, never broken. Such a
 * cell and its heading are set to the right, with `align`.
 */
const NUMBER_CELL = 'whitespace-nowrap tabular-nums';

/**
 * A column of the Runs table. Its eight columns sit closer together than a
 * table's usually do, so that they fit their card on a laptop screen; the
 * first and the last keep the card's own margin.
 */
const RUN_COLUMN = 'px-3 first:pl-5 last:pr-5';

/** How many questions a run raised, and how many still wait. */
function questionsOf(run: RunView): string {
  return run.questionsWaiting > 0
    ? `${run.questions} · ${run.questionsWaiting} waiting`
    : `${run.questions}`;
}

/** Every run, sortable, narrowed by state, workflow and search. */
export function RunsPage({
  state,
  go,
}: {
  readonly state: StateView;
  readonly go: Go;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [standing, setStanding] = useState<Standing | null>(null);
  const [workflow, setWorkflow] = useState<string | null>(null);
  const [sort, setSort] = useState<{
    readonly key: SortKey;
    readonly descending: boolean;
  }>({key: 'started', descending: true});
  const searched = state.runs.filter(run =>
    matches(`${run.loop} ${run.goal ?? ''} ${run.id} ${run.status}`, query)
  );
  const shown = searched
    .filter(run => standing === null || standingOf(run) === standing)
    .filter(run => workflow === null || run.loop === workflow)
    .sort((a, b) => {
      const [x, y] = [sortValue(a, sort.key), sortValue(b, sort.key)];
      const order = x < y ? -1 : x > y ? 1 : 0;
      return sort.descending ? -order : order;
    });
  const loops = [...new Set(state.runs.map(run => run.loop))].sort();
  // Choosing the column already sorted by turns the order round.
  const sortBy = (key: SortKey): void => {
    setSort({
      key,
      descending: sort.key === key ? !sort.descending : NUMERIC_SORTS.has(key),
    });
  };
  return (
    <PageFrame
      title="Runs"
      lead="Every run of every workflow. Select a row to open the run."
      toolbar={
        <>
          <SearchField
            label="Search runs by workflow, goal or id"
            value={query}
            onChange={setQuery}
          />
          <CountedFilters
            label="Filter by state"
            name="State"
            value={standing}
            onChange={setStanding}
            choices={RUN_STANDINGS.map(name => ({
              value: name,
              label: STANDING_WORDS[name],
              count: searched.filter(run => standingOf(run) === name).length,
            }))}
          />
          <CountedFilters
            label="Filter by workflow"
            name="Workflow"
            value={workflow}
            onChange={setWorkflow}
            choices={loops.map(name => ({
              value: name,
              label: name,
              count: searched.filter(run => run.loop === name).length,
            }))}
          />
        </>
      }
    >
      <TableCard size="sm" className="min-w-0">
        <TableCardHeader
          title="Runs"
          contentTrailing={
            <Showing>
              Showing {shown.length} of {state.runs.length}
            </Showing>
          }
        />
        {shown.length === 0 ? (
          state.runs.length === 0 ? (
            <Empty title="No workflow has been run here yet.">
              Start one with `looprig start &lt;workflow&gt;`.
            </Empty>
          ) : (
            <Empty title="No run matches.">
              Clear the search or a filter to see more.
            </Empty>
          )
        ) : (
          <>
            {/* Wide enough, a table whose headings sort it. */}
            <div className="hidden sm:block">
              <Table
                aria-label="Runs"
                sortDescriptor={{
                  column: sort.key,
                  direction: sort.descending ? 'descending' : 'ascending',
                }}
                onSortChange={descriptor => {
                  const key = SORT_KEYS.find(
                    name => name === descriptor.column
                  );
                  if (key !== undefined) sortBy(key);
                }}
              >
                <TableHeader>
                  <TableHead
                    id="run"
                    isRowHeader
                    label="Run"
                    className={RUN_COLUMN}
                  />
                  {SORT_KEYS.map(key => (
                    <TableHead
                      key={key}
                      id={key}
                      allowsSorting
                      label={SORT_NAMES[key]}
                      align={NUMERIC_SORTS.has(key) ? 'right' : 'left'}
                      className={RUN_COLUMN}
                    />
                  ))}
                  <TableHead
                    id="phases"
                    label="Phases"
                    className={RUN_COLUMN}
                  />
                  <TableHead
                    id="questions"
                    label="Questions"
                    align="right"
                    className={RUN_COLUMN}
                  />
                </TableHeader>
                <TableBody>
                  {shown.map(run => (
                    <TableRow
                      key={run.id}
                      id={run.id}
                      className="cursor-pointer"
                      onAction={() => {
                        go({page: 'runs', run: run.id});
                      }}
                    >
                      {/* The title takes the room the other columns leave, and
                          is cut short to it: `w-full` asks for all of it,
                          `max-w-0` lets the column go narrower than its
                          words, `min-w-36` stops it short of nothing. */}
                      <TableCell
                        className={cx(RUN_COLUMN, 'w-full max-w-0 min-w-36')}
                      >
                        <span
                          className="block truncate font-semibold text-brand-secondary"
                          title={run.goal ?? undefined}
                        >
                          {runTitle(run.goal, run.loop)}
                        </span>
                      </TableCell>
                      <TableCell
                        className={cx(RUN_COLUMN, 'whitespace-nowrap')}
                      >
                        {run.loop}
                      </TableCell>
                      <TableCell
                        className={cx(RUN_COLUMN, 'whitespace-nowrap')}
                      >
                        <ToneBadge
                          tone={RUN_STATUS_TONE[run.status] ?? 'unlit'}
                        >
                          {statusWords(run.status)}
                        </ToneBadge>
                      </TableCell>
                      <TableCell
                        align="right"
                        className={cx(RUN_COLUMN, NUMBER_CELL)}
                      >
                        <span title={fullTime(run.startedAt)}>
                          {whenWords(run.startedAt, state.now)}
                        </span>
                      </TableCell>
                      <TableCell
                        align="right"
                        className={cx(
                          RUN_COLUMN,
                          NUMBER_CELL,
                          'text-secondary'
                        )}
                      >
                        {duration(between(run.startedAt, latestInstant(run)))}
                      </TableCell>
                      <TableCell
                        align="right"
                        className={cx(
                          RUN_COLUMN,
                          NUMBER_CELL,
                          'text-secondary'
                        )}
                      >
                        {run.tokens === null ? '—' : shortTokens(run.tokens)}
                      </TableCell>
                      <TableCell className={RUN_COLUMN}>
                        <PhaseSteps run={run} className="w-20" />
                      </TableCell>
                      <TableCell
                        align="right"
                        className={cx(
                          RUN_COLUMN,
                          NUMBER_CELL,
                          'text-secondary'
                        )}
                      >
                        {questionsOf(run)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {/* On a narrow screen, a list: each run with its figures named. */}
            <div className="sm:hidden">
              <div className="flex items-center gap-2 border-b border-secondary px-4 py-3">
                <NativeSelect
                  aria-label="Sort runs by"
                  size="md"
                  selectClassName="w-full pr-9"
                  value={sort.key}
                  options={SORT_KEYS.map(key => ({
                    value: key,
                    label: `Sort by ${SORT_NAMES[key].toLowerCase()}`,
                  }))}
                  onChange={chosen => {
                    const key = SORT_KEYS.find(name => name === chosen);
                    if (key !== undefined && key !== sort.key) sortBy(key);
                  }}
                />
                <Button
                  color="secondary"
                  size="md"
                  className="shrink-0"
                  iconLeading={sort.descending ? ArrowDown : ArrowUp}
                  aria-label={
                    sort.descending
                      ? 'Sorted descending. Sort ascending'
                      : 'Sorted ascending. Sort descending'
                  }
                  onPress={() => {
                    sortBy(sort.key);
                  }}
                />
              </div>
              <RowList label="Runs">
                {shown.map(run => (
                  <Row
                    key={run.id}
                    onOpen={() => {
                      go({page: 'runs', run: run.id});
                    }}
                  >
                    <span className="block min-w-0 text-md font-semibold break-words text-primary">
                      {runTitle(run.goal, run.loop)}
                    </span>
                    <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-tertiary">
                      <ToneBadge tone={RUN_STATUS_TONE[run.status] ?? 'unlit'}>
                        {statusWords(run.status)}
                      </ToneBadge>
                      <span className="break-all">{run.loop}</span>
                    </span>
                    <span className="block text-sm break-words text-tertiary">
                      Started {whenWords(run.startedAt, state.now)} · Duration{' '}
                      {duration(between(run.startedAt, latestInstant(run)))} ·
                      Tokens{' '}
                      {run.tokens === null ? '—' : shortTokens(run.tokens)} ·
                      Questions {questionsOf(run)}
                    </span>
                    <PhaseSteps run={run} className="w-full" />
                  </Row>
                ))}
              </RowList>
            </div>
          </>
        )}
      </TableCard>
    </PageFrame>
  );
}

// ------------------------------------------------------------- decisions

const DECISION_WORDS = {
  applied: 'Answered autonomously',
  'pending-approval': 'Waiting for you',
  approved: 'Approved',
  rejected: 'Rejected',
} as const;
type DecisionStatus = keyof typeof DECISION_WORDS;
const DECISION_ORDER: readonly DecisionStatus[] = [
  'pending-approval',
  'applied',
  'approved',
  'rejected',
];

/** Every question agents raised, by how it was answered. */
export function DecisionsPage({
  records,
  go,
}: {
  readonly records: RecordsView;
  readonly go: Go;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<DecisionStatus | null>(null);
  const searched = records.decisions.filter(decision =>
    matches(
      `${decision.question} ${decision.chosen} ${decision.options.join(' ')} ${decision.rationale} ${decision.loop ?? ''}`,
      query
    )
  );
  const shown = searched.filter(
    decision => status === null || decision.status === status
  );
  return (
    <PageFrame
      title="Decisions"
      lead="The questions agents raised while working: what each asked, what it chose, and whether that took effect on its own or waited for a person."
      toolbar={
        <>
          <SearchField
            label="Search questions, answers and reasons"
            value={query}
            onChange={setQuery}
          />
          <CountedFilters
            label="Filter by how it was answered"
            name="Answer"
            value={status}
            onChange={setStatus}
            choices={DECISION_ORDER.map(name => ({
              value: name,
              label: DECISION_WORDS[name],
              count: searched.filter(decision => decision.status === name)
                .length,
            }))}
          />
        </>
      }
    >
      {shown.length === 0 ? (
        <Section title="Decisions">
          {records.decisions.length === 0 ? (
            <Empty title="No agent has raised a question yet.">
              When one has a choice to make it records it with decision_record:
              a confident, cheap-to-undo choice takes effect at once, and
              anything else waits for you.
            </Empty>
          ) : (
            <Empty title="No decision matches.">
              Clear the search or the filter to see more.
            </Empty>
          )}
        </Section>
      ) : (
        // Already newest first; the component turns its list round.
        <Decisions decisions={[...shown].reverse()} go={go} />
      )}
    </PageFrame>
  );
}

// --------------------------------------------------------------- prompts

/** Everything typed into a harness, across the project. */
export function PromptsPage({
  records,
  go,
}: {
  readonly records: RecordsView;
  readonly go: Go;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [workflow, setWorkflow] = useState<string | null>(null);
  const NONE = 'No run';
  const searched = records.prompts.filter(prompt =>
    matches(`${prompt.text} ${prompt.loop ?? ''}`, query)
  );
  const shown = searched.filter(
    prompt => workflow === null || (prompt.loop ?? NONE) === workflow
  );
  const groups = [
    ...new Set(records.prompts.map(prompt => prompt.loop ?? NONE)),
  ].sort();
  return (
    <PageFrame
      title="Prompts"
      lead="What people typed into a harness, newest first. Recorded by looprig’s prompt hook, cut to 1,500 characters."
      toolbar={
        <>
          <SearchField
            label="Search prompts"
            value={query}
            onChange={setQuery}
          />
          <CountedFilters
            label="Filter by workflow"
            name="Workflow"
            value={workflow}
            onChange={setWorkflow}
            choices={groups.map(name => ({
              value: name,
              label: name,
              count: searched.filter(prompt => (prompt.loop ?? NONE) === name)
                .length,
            }))}
          />
        </>
      }
    >
      <Section
        title="Prompts"
        aside={`Showing ${shown.length} of ${records.prompts.length}`}
        flush
      >
        {shown.length === 0 ? (
          records.prompts.length === 0 ? (
            <Empty title="No prompts have been recorded.">
              looprig’s prompt hook records them; `looprig update` installs it,
              and a person has to run that.
            </Empty>
          ) : (
            <Empty title="No prompt matches.">
              Clear the search or the filter to see more.
            </Empty>
          )
        ) : (
          <ol className="divide-y divide-secondary">
            {shown.map(prompt => (
              <li key={prompt.id} className="min-w-0 px-4 py-4 sm:px-6">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tertiary">
                  <span title={fullTime(prompt.createdAt)}>
                    {fullTime(prompt.createdAt)}
                  </span>
                  <Origin loop={prompt.loop} runId={prompt.runId} go={go} />
                  <span className="break-all">{prompt.actor}</span>
                  {prompt.chars > prompt.text.length && (
                    <span>
                      first {prompt.text.length} of {prompt.chars} characters
                    </span>
                  )}
                </p>
                <p className="mt-2 max-w-4xl text-md break-words whitespace-pre-wrap text-secondary">
                  {prompt.text}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </PageFrame>
  );
}

// -------------------------------------------------------------- activity

const ACTIVITY_KINDS = ['ledger', 'calls'] as const;
type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** Nothing is left after the search and the filter. */
function NothingMatches(): ReactElement {
  return (
    <Empty title="Nothing matches.">
      Clear the search or the filter to see more.
    </Empty>
  );
}

/** Ledger events and tool calls across the project, by category. */
export function ActivityPage({
  state,
  records,
  go,
}: {
  readonly state: StateView;
  readonly records: RecordsView;
  readonly go: Go;
}): ReactElement {
  const [kind, setKind] = useState<ActivityKind>('ledger');
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  // looprig's own upkeep is in the ledger, and out of the way until asked for.
  const [upkeep, setUpkeep] = useState(false);
  const hidden = records.events.filter(event =>
    isHousekeeping(event.kind)
  ).length;
  // An event's family is the part of its kind before the dot: run, gates, …
  const familyOf = (name: string): string => name.split('.')[0] ?? name;
  const events = records.events.filter(
    event =>
      (upkeep || !isHousekeeping(event.kind)) &&
      matches(
        `${eventSentence(event.kind, event.payload)} ${event.kind} ${event.actor} ${event.payload} ${event.loop ?? ''}`,
        query
      )
  );
  const calls = records.calls.filter(call =>
    matches(
      `${call.name} ${call.source} ${call.args} ${call.errorMessage ?? ''} ${call.loop ?? ''}`,
      query
    )
  );
  const FAILED = 'failed';
  const shownEvents = events.filter(
    event => family === null || familyOf(event.kind) === family
  );
  const shownCalls = calls.filter(
    call =>
      source === null || (source === FAILED ? !call.ok : call.source === source)
  );
  return (
    <Page>
      <PageHeader
        title="Activity"
        lead="Everything looprig wrote down, newest first, gathered by day and by run. Open a group to read it; open a line to see exactly what was recorded."
      />
      <Tabs
        className="gap-6"
        selectedKey={kind}
        onSelectionChange={key => {
          const next = ACTIVITY_KINDS.find(name => name === key);
          if (next !== undefined) setKind(next);
        }}
      >
        <Toolbar>
          <div className="scrollbar-hide max-w-full overflow-x-auto">
            <TabList
              type="button-border"
              size="sm"
              aria-label="Kind of record"
              className="w-max"
            >
              {ACTIVITY_KINDS.map(name => (
                <Tab key={name} id={name}>
                  {name === 'ledger' ? 'What happened' : 'Tool calls'}
                  <Badge type="pill-color" color="gray" size="sm">
                    {name === 'ledger' ? events.length : calls.length}
                  </Badge>
                </Tab>
              ))}
            </TabList>
          </div>
          <SearchField
            label={
              kind === 'ledger' ? 'Search what happened' : 'Search tool calls'
            }
            value={query}
            onChange={setQuery}
          />
          {kind === 'ledger' && hidden > 0 && (
            <button
              type="button"
              aria-pressed={upkeep}
              title="Code map refreshes, the orchestrator’s position, and logged tool calls"
              onClick={() => {
                setUpkeep(!upkeep);
              }}
              className={cx(
                'inline-flex min-h-10 w-max max-w-full cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-left text-sm font-semibold shadow-xs ring-1 ring-primary transition duration-100 ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                upkeep
                  ? 'bg-secondary_hover text-primary'
                  : 'bg-primary text-secondary hover:bg-primary_hover hover:text-secondary_hover'
              )}
            >
              Include looprig’s own upkeep
              <span
                className={cx(
                  'rounded-full px-1.5 text-xs tabular-nums ring-1 ring-inset',
                  upkeep
                    ? 'bg-brand-primary text-brand-secondary ring-brand'
                    : 'bg-secondary text-tertiary ring-secondary'
                )}
              >
                {hidden}
              </span>
            </button>
          )}
          {kind === 'ledger' ? (
            <CountedFilters
              label="Filter by what the event is about"
              name="About"
              value={family}
              onChange={setFamily}
              choices={[...new Set(events.map(event => familyOf(event.kind)))]
                .sort()
                .map(name => ({
                  value: name,
                  label: familyWords(name),
                  count: events.filter(event => familyOf(event.kind) === name)
                    .length,
                }))}
            />
          ) : (
            <CountedFilters
              label="Filter by where the call came from"
              name="From"
              total={calls.length}
              value={source}
              onChange={setSource}
              choices={[
                ...[...new Set(calls.map(call => call.source))]
                  .sort()
                  .map(name => ({
                    value: name,
                    label: name,
                    count: calls.filter(call => call.source === name).length,
                  })),
                {
                  value: FAILED,
                  label: 'Failed',
                  count: calls.filter(call => !call.ok).length,
                },
              ]}
            />
          )}
        </Toolbar>
        <TabPanel id="ledger">
          <Section
            title="What happened"
            aside={`Showing ${shownEvents.length}`}
            flush
          >
            {shownEvents.length === 0 ? (
              <NothingMatches />
            ) : (
              <LedgerGroups
                events={shownEvents}
                runs={state.runs}
                now={state.now}
                go={go}
              />
            )}
          </Section>
        </TabPanel>
        <TabPanel id="calls">
          <TableCard size="sm" className="min-w-0">
            <TableCardHeader
              title="Tool calls"
              contentTrailing={<Showing>Showing {shownCalls.length}</Showing>}
            />
            {shownCalls.length === 0 ? (
              <NothingMatches />
            ) : (
              <Table aria-label="Tool calls">
                <TableHeader>
                  <TableHead id="time" label="Time" />
                  <TableHead id="call" isRowHeader label="Call" />
                  <TableHead id="workflow" label="Workflow" />
                  <TableHead id="from" label="From" />
                  <TableHead id="result" label="Result" />
                  <TableHead id="with" label="With" />
                </TableHeader>
                <TableBody>
                  {shownCalls.map(call => (
                    <TableRow key={call.id} id={call.id} className="h-auto">
                      <TableCell className="align-top whitespace-nowrap tabular-nums">
                        <span title={fullTime(call.createdAt)}>
                          {clockTime(call.createdAt)}
                        </span>
                      </TableCell>
                      <TableCell
                        className={cx(
                          'align-top font-mono whitespace-nowrap',
                          call.ok ? 'text-primary' : 'text-error-primary'
                        )}
                      >
                        {call.name}
                      </TableCell>
                      <TableCell className="align-top whitespace-nowrap">
                        <Origin loop={call.loop} runId={call.runId} go={go} />
                      </TableCell>
                      <TableCell className="align-top whitespace-nowrap">
                        {call.source}
                      </TableCell>
                      <TableCell
                        className={cx(
                          'max-w-xs align-top break-words',
                          call.ok
                            ? 'whitespace-nowrap tabular-nums'
                            : 'min-w-48 text-error-primary'
                        )}
                      >
                        {call.ok
                          ? `${call.durationMs} ms`
                          : (call.errorMessage ?? 'Failed.')}
                      </TableCell>
                      <TableCell className="max-w-md min-w-64 align-top break-words">
                        <Payload text={call.args} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TableCard>
        </TabPanel>
      </Tabs>
    </Page>
  );
}

// ----------------------------------------------------------------- usage

/** A horizontal bar per row: one series, the value written beside it. */
function Bars({
  rows,
  onOpen,
}: {
  readonly rows: ReadonlyArray<{
    readonly key: string;
    readonly name: string;
    readonly note: string;
    readonly value: number;
  }>;
  readonly onOpen: (key: string) => void;
}): ReactElement {
  const most = Math.max(1, ...rows.map(row => row.value));
  return (
    <ul className="flex flex-col gap-1">
      {rows.map(row => (
        <li key={row.key} className="min-w-0">
          <button
            type="button"
            title={`${tokens(row.value)} tokens`}
            onClick={() => {
              onOpen(row.key);
            }}
            className="grid min-h-10 w-full min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-lg px-2 py-2 text-left transition duration-100 hover:bg-primary_hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_3.5rem]"
          >
            <span className="min-w-0 truncate text-sm font-medium text-secondary">
              {row.name}
              {row.note !== '' && (
                <span className="font-normal text-tertiary"> · {row.note}</span>
              )}
            </span>
            <span className="order-last col-span-2 block h-2 overflow-hidden rounded-full bg-track sm:order-none sm:col-span-1">
              <span
                className="block h-full rounded-full bg-accent"
                style={{width: `${(row.value / most) * 100}%`}}
              />
            </span>
            <span className="text-right text-sm font-semibold text-primary tabular-nums">
              {shortTokens(row.value)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Token use: in total, by workflow, by run, and reading by reading. */
export function UsagePage({
  state,
  records,
  go,
}: {
  readonly state: StateView;
  readonly records: RecordsView;
  readonly go: Go;
}): ReactElement {
  const measured = state.runs.filter(run => run.tokens !== null);
  const used = measured.reduce((sum, run) => sum + (run.tokens ?? 0), 0);
  const byWorkflow = new Map<string, number>();
  for (const run of measured) {
    byWorkflow.set(
      run.loop,
      (byWorkflow.get(run.loop) ?? 0) + (run.tokens ?? 0)
    );
  }
  const heaviest = [...measured].sort(
    (a, b) => (b.tokens ?? 0) - (a.tokens ?? 0)
  );
  const nothing = records.tokens.length === 0;
  return (
    <PageFrame
      title="Usage"
      lead="Tokens used, read from the transcript the harness keeps. Only runs made with looprig’s hooks in Claude Code are measured."
    >
      <Metrics columns={4}>
        <Metric
          label="Tokens used"
          value={nothing ? '—' : shortTokens(used)}
          note={nothing ? 'No readings yet' : `${tokens(used)} in all`}
        />
        <Metric
          label="Runs measured"
          value={`${measured.length}`}
          note={`of ${state.runs.length} runs`}
        />
        <Metric
          label="Average per run"
          value={
            measured.length === 0
              ? '—'
              : shortTokens(Math.round(used / measured.length))
          }
          note="Across measured runs"
        />
        <Metric
          label="Heaviest run"
          value={
            heaviest[0] === undefined
              ? '—'
              : shortTokens(heaviest[0].tokens ?? 0)
          }
          note={heaviest[0]?.loop ?? 'None measured'}
        />
      </Metrics>
      {nothing ? (
        <Section>
          <Empty title="No token readings yet">
            looprig does not sit between the agent and its model, so it reads
            token counts from the transcript Claude Code keeps, at each prompt
            and each stop.{' '}
            <code className="rounded-md bg-tertiary px-1.5 py-0.5 font-mono text-[0.88em] text-primary">
              looprig update
            </code>{' '}
            installs the hooks that do it; a person has to run that.
          </Empty>
        </Section>
      ) : (
        <>
          <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-12">
            <Section title="By workflow" className="lg:col-span-5">
              <Bars
                rows={[...byWorkflow]
                  .sort((a, b) => b[1] - a[1])
                  .map(([name, value]) => ({key: name, name, note: '', value}))}
                onOpen={name => {
                  go({page: 'workflows', workflow: name, run: null});
                }}
              />
            </Section>
            <Section title="By run" className="lg:col-span-7">
              <Bars
                rows={heaviest.slice(0, 10).map(run => ({
                  key: run.id,
                  name: run.loop,
                  note: run.goal ?? run.id,
                  value: run.tokens ?? 0,
                }))}
                onOpen={id => {
                  const run = heaviest.find(found => found.id === id);
                  if (run !== undefined) {
                    go({page: 'runs', run: run.id});
                  }
                }}
              />
            </Section>
          </div>
          <TableCard size="sm" className="min-w-0">
            <TableCardHeader
              title="Readings"
              contentTrailing={
                <Showing>{records.tokens.length} newest first</Showing>
              }
            />
            <Table aria-label="Readings">
              <TableHeader>
                <TableHead id="time" isRowHeader label="Time" />
                <TableHead id="workflow" label="Workflow" />
                <TableHead
                  id="delta"
                  label="Used since the last"
                  align="right"
                />
                <TableHead id="total" label="Session total" align="right" />
                <TableHead id="in" label="In" align="right" />
                <TableHead id="out" label="Out" align="right" />
                <TableHead id="cache-read" label="Cache read" align="right" />
                <TableHead
                  id="cache-written"
                  label="Cache written"
                  align="right"
                />
              </TableHeader>
              <TableBody>
                {records.tokens.map(reading => (
                  <TableRow key={reading.at} id={reading.at} className="h-auto">
                    <TableCell className="whitespace-nowrap">
                      {fullTime(reading.at)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Origin
                        loop={reading.loop}
                        runId={reading.runId}
                        go={go}
                      />
                    </TableCell>
                    <TableCell
                      align="right"
                      className={cx(NUMBER_CELL, 'text-secondary')}
                    >
                      {tokens(reading.delta)}
                    </TableCell>
                    <TableCell
                      align="right"
                      className={cx(NUMBER_CELL, 'text-secondary')}
                    >
                      {tokens(reading.total)}
                    </TableCell>
                    <TableCell align="right" className={NUMBER_CELL}>
                      {tokens(reading.input)}
                    </TableCell>
                    <TableCell align="right" className={NUMBER_CELL}>
                      {tokens(reading.output)}
                    </TableCell>
                    <TableCell align="right" className={NUMBER_CELL}>
                      {tokens(reading.cacheRead)}
                    </TableCell>
                    <TableCell align="right" className={NUMBER_CELL}>
                      {tokens(reading.cacheWrite)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableCard>
        </>
      )}
    </PageFrame>
  );
}
