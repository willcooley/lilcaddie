import type {Tone} from '@lilcaddie/shared/theme';
import {CheckIcon} from 'lucide-react';
import {useState, type ReactElement, type ReactNode} from 'react';

import type {
  ActivityView,
  DecisionView,
  EventView,
  PromptView,
  RunDetailView,
} from '../api.js';
import {eventSentence} from './events.js';
import {clockTime, fullTime} from './format.js';
import {
  CommandLine,
  CountBadge,
  Empty,
  SearchField,
  TONE_BADGE,
  TableCard,
  ToneBadge,
} from './kit.js';
import type {Route} from './route.js';
import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHead,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cx,
} from './ui/index.js';
import {matches} from './workflows.js';

const TABS = ['decisions', 'prompts', 'ledger', 'activity'] as const;
type TabName = (typeof TABS)[number];

const TAB_NAMES: Readonly<Record<TabName, string>> = {
  decisions: 'Decisions',
  prompts: 'Prompts',
  ledger: 'Ledger',
  activity: 'Tool calls',
};

const FIELDS_SHOWN = 5;
const FIELD_CHARS = 90;

function eventTone(kind: string): Tone | null {
  if (kind === 'run.completed') return 'proceed';
  if (kind === 'run.failed' || kind === 'run.aborted') return 'danger';
  if (
    kind === 'run.escalated' ||
    kind === 'run.paused' ||
    kind.startsWith('decision.') ||
    kind.startsWith('approval.')
  ) {
    return 'caution';
  }
  return null;
}

const SETTLED: Readonly<
  Record<DecisionView['status'], {readonly words: string; readonly tone: Tone}>
> = {
  applied: {words: 'Answered autonomously', tone: 'proceed'},
  'pending-approval': {words: 'Waiting for you', tone: 'caution'},
  approved: {words: 'Approved by a person', tone: 'proceed'},
  rejected: {words: 'Rejected by a person', tone: 'danger'},
};

export function Payload({text}: {readonly text: string}): ReactElement {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return (
      <code className="font-mono text-xs break-all text-muted-foreground">
        {text}
      </code>
    );
  }
  const fields = Object.entries(parsed as Record<string, unknown>).filter(
    ([, value]) => value !== null
  );
  if (fields.length === 0)
    return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex max-w-full min-w-0 flex-wrap items-center gap-1 align-middle">
      {fields.slice(0, FIELDS_SHOWN).map(([name, value]) => {
        const shown = typeof value === 'string' ? value : JSON.stringify(value);
        return (
          <span
            key={name}
            className="inline-block max-w-full rounded-md bg-background px-1.5 py-0.5 font-mono text-xs break-all text-secondary-foreground ring-1 ring-border ring-inset"
            title={shown}
          >
            <span className="mr-1.5 text-muted-foreground">{name}</span>
            {shown.length > FIELD_CHARS
              ? `${shown.slice(0, FIELD_CHARS)}…`
              : shown}
          </span>
        );
      })}
      {fields.length > FIELDS_SHOWN && (
        <span className="text-xs text-muted-foreground">
          +{fields.length - FIELDS_SHOWN} more
        </span>
      )}
    </span>
  );
}

function Option({
  chosen,
  children,
}: {
  readonly chosen: boolean;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <li
      className={cx(
        'inline-flex max-w-full min-w-0 items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-sm break-words ring-1 ring-inset',
        chosen
          ? 'bg-primary/8 font-semibold text-accent-strong ring-primary'
          : 'bg-card text-muted-foreground ring-border'
      )}
    >
      {chosen && (
        <>
          <CheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="sr-only">Chosen: </span>
        </>
      )}
      <span className="min-w-0">{children}</span>
    </li>
  );
}

export function Decisions({
  decisions,
  go,
}: {
  readonly decisions: readonly DecisionView[];
  readonly go?: (route: Route) => void;
}): ReactElement {
  const autonomous = decisions.filter(
    decision => decision.status === 'applied'
  ).length;
  const waiting = decisions.filter(
    decision => decision.status === 'pending-approval'
  ).length;
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {decisions.length} question{decisions.length === 1 ? '' : 's'} raised:{' '}
        {autonomous} answered autonomously
        {waiting > 0 && `, ${waiting} waiting for you`}.
      </p>
      <ol className="mt-3 flex flex-col gap-3">
        {}
        {[...decisions].reverse().map(decision => {
          const settled = SETTLED[decision.status];
          const options =
            decision.options.length > 0 ? decision.options : [decision.chosen];
          return (
            <li
              key={decision.id}
              className="min-w-0 rounded-xl bg-card p-4 shadow-xs ring-1 ring-border"
            >
              <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <ToneBadge tone={settled.tone}>{settled.words}</ToneBadge>
                <span className="text-sm text-muted-foreground">
                  {go === undefined
                    ? clockTime(decision.createdAt)
                    : fullTime(decision.createdAt)}
                  {decision.phase !== null && ` · in ${decision.phase}`}
                </span>
                {go !== undefined && decision.loop !== null && (
                  <Button
                    variant="link"
                    size="sm"
                    className="sm:ml-auto"
                    onClick={() => {
                      go(
                        decision.runId === null
                          ? {
                              page: 'workflows',
                              workflow: decision.loop,
                              run: null,
                            }
                          : {page: 'runs', run: decision.runId}
                      );
                    }}
                  >
                    {decision.loop}
                  </Button>
                )}
              </header>
              <h3 className="mt-2.5 text-md font-semibold break-words text-foreground">
                {decision.question}
              </h3>
              <ul
                className="mt-2.5 flex flex-wrap gap-1.5"
                aria-label="Answers considered"
              >
                {options.map(option => (
                  <Option key={option} chosen={option === decision.chosen}>
                    {option}
                  </Option>
                ))}
                {!options.includes(decision.chosen) && (
                  <Option chosen>{decision.chosen}</Option>
                )}
              </ul>
              {decision.rationale !== '' && (
                <p className="mt-2.5 max-w-3xl text-sm break-words text-secondary-foreground">
                  {decision.rationale}
                </p>
              )}
              <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>{Math.round(decision.confidence * 100)}% confident</span>
                <span>
                  {decision.reversibility === 'one-way'
                    ? 'One-way door: hard to undo'
                    : 'Two-way door: cheap to undo'}
                </span>
                <span className="min-w-0 break-words">{decision.rule}</span>
                {decision.resolvedBy !== null && (
                  <span>by {decision.resolvedBy}</span>
                )}
              </p>
              {decision.note !== null && decision.note !== '' && (
                <p className="mt-2.5 max-w-3xl text-sm break-words text-secondary-foreground">
                  {decision.note}
                </p>
              )}
              {decision.status === 'pending-approval' && (
                <p className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-caution/8 p-3 text-sm text-secondary-foreground ring-1 ring-caution/30 ring-inset">
                  <span>
                    The run cannot complete until this is settled. In a
                    terminal:
                  </span>
                  <CommandLine text={`lilcaddie approve ${decision.id}`} />
                  <span>or</span>
                  <CommandLine text={`lilcaddie reject ${decision.id}`} />
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Prompts({
  prompts,
}: {
  readonly prompts: readonly PromptView[];
}): ReactElement {
  return (
    <ol className="flex flex-col gap-3">
      {[...prompts].reverse().map(prompt => (
        <li
          key={prompt.id}
          className="min-w-0 rounded-xl bg-card p-4 shadow-xs ring-1 ring-border"
        >
          <p
            className="text-xs text-muted-foreground"
            title={fullTime(prompt.createdAt)}
          >
            {clockTime(prompt.createdAt)} · {prompt.actor}
            {prompt.chars > prompt.text.length &&
              ` · first ${prompt.text.length} of ${prompt.chars} characters`}
          </p>
          <p className="mt-1.5 text-sm break-words whitespace-pre-wrap text-foreground">
            {prompt.text}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Time({at}: {readonly at: string}): ReactElement {
  return (
    <span
      className="font-mono text-xs whitespace-nowrap tabular-nums"
      title={fullTime(at)}
    >
      {clockTime(at)}
    </span>
  );
}

function LedgerRows({
  events,
}: {
  readonly events: readonly EventView[];
}): ReactElement {
  return (
    <TableCard>
      <Table aria-label="Ledger events" className="min-w-180">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>No.</TableHead>
            <TableHead>Time</TableHead>
            <TableHead>What happened</TableHead>
            <TableHead>By</TableHead>
            <TableHead>As recorded</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map(event => {
            const tone = eventTone(event.kind);
            return (
              <TableRow key={event.seq} className="h-auto">
                <TableCell className="align-top font-mono text-xs tabular-nums">
                  {event.seq}
                </TableCell>
                <TableCell className="align-top">
                  <Time at={event.createdAt} />
                </TableCell>
                <TableRowHead className="min-w-56 align-top text-foreground">
                  {eventSentence(event.kind, event.payload)}
                </TableRowHead>
                <TableCell className="align-top whitespace-nowrap">
                  {event.actor}
                </TableCell>
                <TableCell className="min-w-64 align-top">
                  <Badge
                    variant={tone === null ? 'secondary' : TONE_BADGE[tone]}
                    className="rounded-md font-mono"
                  >
                    {event.kind}
                  </Badge>{' '}
                  <Payload text={event.payload} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableCard>
  );
}

function ActivityRows({
  activity,
}: {
  readonly activity: readonly ActivityView[];
}): ReactElement {
  return (
    <TableCard>
      <Table aria-label="Tool calls" className="min-w-180">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Time</TableHead>
            <TableHead>Call</TableHead>
            <TableHead>From</TableHead>
            <TableHead>Result</TableHead>
            <TableHead>With</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {activity.map(call => (
            <TableRow key={call.id} className="h-auto">
              <TableCell className="align-top">
                <Time at={call.createdAt} />
              </TableCell>
              <TableRowHead className="align-top">
                <Badge
                  variant={call.ok ? 'secondary' : 'destructive'}
                  className="rounded-md font-mono"
                >
                  {call.name}
                </Badge>
              </TableRowHead>
              <TableCell className="align-top whitespace-nowrap">
                {call.source}
              </TableCell>
              <TableCell
                className={cx(
                  'align-top',
                  call.ok
                    ? 'whitespace-nowrap tabular-nums'
                    : 'min-w-48 font-medium break-words text-destructive'
                )}
              >
                {call.ok
                  ? `${call.durationMs} ms`
                  : (call.errorMessage ?? 'Failed, with no reason given.')}
              </TableCell>
              <TableCell className="min-w-64 align-top">
                <Payload text={call.args} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableCard>
  );
}

const NOTHING: Readonly<
  Record<TabName, {readonly title: string; readonly more?: string}>
> = {
  decisions: {
    title: 'The agent has raised no questions in this run.',
    more: 'When it has a choice to make it records one with decision_record: a confident, cheap-to-undo choice takes effect at once and shows here as answered autonomously; anything else waits for you.',
  },
  prompts: {
    title: 'No prompts were recorded during this run.',
    more: 'lilcaddie’s prompt hook records what is typed into the harness; `lilcaddie setup` installs it.',
  },
  ledger: {title: 'Nothing has been recorded for this run yet.'},
  activity: {
    title: 'No tool calls were recorded during this run.',
    more: 'Calls through the MCP server and the command line always are; a harness’s own tools are with its recording hooks installed.',
  },
};

export function History({
  detail,
}: {
  readonly detail: RunDetailView | null;
}): ReactElement {
  const [tab, setTab] = useState<TabName>('decisions');
  const [query, setQuery] = useState('');
  const shown = {
    decisions: (detail?.decisions ?? []).filter(decision =>
      matches(
        `${decision.question} ${decision.chosen} ${decision.options.join(' ')} ${decision.rationale} ${decision.status}`,
        query
      )
    ),
    prompts: (detail?.prompts ?? []).filter(prompt =>
      matches(prompt.text, query)
    ),
    ledger: (detail?.events ?? []).filter(event =>
      matches(`${event.kind} ${event.actor} ${event.payload}`, query)
    ),
    activity: (detail?.activity ?? []).filter(call =>
      matches(
        `${call.name} ${call.source} ${call.args} ${call.errorMessage ?? ''}`,
        query
      )
    ),
  } as const;
  const unfiltered: Readonly<Record<TabName, number>> = {
    decisions: detail?.decisions.length ?? 0,
    prompts: detail?.prompts.length ?? 0,
    ledger: detail?.events.length ?? 0,
    activity: detail?.activity.length ?? 0,
  };
  const waiting = (detail?.decisions ?? []).filter(
    decision => decision.status === 'pending-approval'
  ).length;

  const body =
    detail === null ? (
      <Empty title="Reading the record…" />
    ) : shown[tab].length === 0 ? (
      unfiltered[tab] > 0 ? (
        <Empty title={`Nothing matches “${query}”.`} />
      ) : (
        <Empty title={NOTHING[tab].title}>{NOTHING[tab].more}</Empty>
      )
    ) : tab === 'decisions' ? (
      <Decisions decisions={shown.decisions} />
    ) : tab === 'prompts' ? (
      <Prompts prompts={shown.prompts} />
    ) : tab === 'ledger' ? (
      <LedgerRows events={shown.ledger} />
    ) : (
      <ActivityRows activity={shown.activity} />
    );

  return (
    <section className="min-w-0 p-4 sm:p-6" aria-label="History of this run">
      <Tabs
        value={tab}
        onValueChange={key => {
          const next = TABS.find(name => name === key);
          if (next !== undefined) setTab(next);
        }}
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="scrollbar-hide -mx-1 max-w-full min-w-0 overflow-x-auto px-1 py-1">
            <TabsList aria-label="The record">
              {TABS.map(name => (
                <TabsTrigger key={name} value={name}>
                  {TAB_NAMES[name]}
                  {detail !== null && <CountBadge value={shown[name].length} />}
                  {name === 'decisions' && waiting > 0 && (
                    <ToneBadge tone="caution">{waiting} waiting</ToneBadge>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <SearchField
            label={`Filter ${TAB_NAMES[tab].toLowerCase()}`}
            value={query}
            onChange={setQuery}
          />
        </div>
        {TABS.map(name => (
          <TabsContent key={name} value={name} className="mt-4 min-w-0">
            {name === tab && body}
            {name === tab &&
              (tab === 'ledger' || tab === 'activity') &&
              detail?.truncated === true && (
                <p className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
                  <span>Older entries are not shown here.</span>
                  <CommandLine
                    text={`lilcaddie ledger query --run ${detail.run.id}`}
                  />
                  <span>reads them all.</span>
                </p>
              )}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
