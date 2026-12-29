import {
  StateIcon,
  type StateIconName,
  CARD_FRAME,
  Empty,
  Notice,
  Page,
  PageHeader,
  Part,
  Row,
  RowList,
  Section,
  StandingMark,
  TONE_TEXT,
  Button,
  cx,
} from '@lilcaddie/ui';
import {RUN_STATUS_TONE} from '@lilcaddie/shared/theme';
import type {ReactElement, ReactNode} from 'react';

import type {Tone} from '@lilcaddie/shared';

import type {
  LiveRunView,
  LiveRunsView,
  RunView,
  StateView,
  UnreadCheckoutView,
  UsageView,
} from '../api.js';
import {lessonsIn, requestsAlone} from '../asked.js';
import {addressOf} from './client.js';
import {between, duration, latestInstant, whereabouts} from './format.js';
import {Act, CommandLine, PhaseSteps} from './kit.js';
import {runTitle, statusWords, whenWords} from './plain.js';
import {APPLICATION_MAP, type Route} from './route.js';
import {shortTokens} from './timeline.js';
import {LimitWidgets} from './limit_widgets.js';
import {UsageWidgets} from './usage_widgets.js';
import {
  STANDING_ICON,
  STANDING_TONE,
  inboxOf,
  standingOf,
  type WorkflowEntry,
} from './workflows.js';
import {
  LESSONS_NOTE,
  MAP_TEXTS_NOTE,
  OPEN_MAP_TEXTS,
  REQUEST_WORDS,
  lessonsTitle,
  mapTextsTitle,
} from './story.js';

const RESULTS = 6;

export const SORT_KEYS = [
  'workflow',
  'status',
  'started',
  'duration',
  'tokens',
] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_NAMES: Readonly<Record<SortKey, string>> = {
  workflow: 'Workflow',
  status: 'Status',
  started: 'Started',
  duration: 'Duration',
  tokens: 'Tokens',
};

export function sortValue(run: RunView, key: SortKey): string | number {
  switch (key) {
    case 'workflow':
      return run.loop;
    case 'status':
      return run.status;
    case 'started':
      return Date.parse(run.startedAt);
    case 'duration':
      return between(run.startedAt, latestInstant(run));
    case 'tokens':
      return run.tokens ?? -1;
  }
}

export function liveSentence(view: LiveRunsView): string {
  const going = view.runs.length + view.more;
  if (going === 0) return 'Nothing is going now, in any checkout.';
  const waiting = view.runs.filter(entry => entry.waiting).length;
  const runs = `${going} ${going === 1 ? 'run is' : 'runs are'} going now`;
  return waiting === 0
    ? `${runs}.`
    : `${runs}; ${waiting} ${waiting === 1 ? 'waits' : 'wait'} on you.`;
}

export function notListed(view: LiveRunsView): string | null {
  if (view.more === 0) return null;
  return `${view.more} more ${view.more === 1 ? 'run is' : 'runs are'} going and ${view.more === 1 ? 'is' : 'are'} not listed here.`;
}

export function whereToAct(entry: LiveRunView): string | null {
  return entry.waiting ? `Waiting on you. Act in ${entry.path}` : null;
}

export function notRead(unread: UnreadCheckoutView): string {
  return `${unread.application}, in ${unread.path}, could not be read: ${unread.problem}`;
}

export function liveRunLink(entry: LiveRunView): {
  readonly checkout: string;
  readonly hash: string;
} {
  return {
    checkout: entry.checkout,
    hash: `#/runs/${encodeURIComponent(entry.run.id)}`,
  };
}

function LiveRuns({
  view,
  first,
}: {
  readonly view: LiveRunsView;
  readonly first: string;
}): ReactElement {
  const more = notListed(view);
  return (
    <Part
      label="Going now, in every checkout"
      title="Going now, in every checkout"
      count={view.runs.length + view.more}
    >
      {view.unread.map(unread => (
        <Notice key={unread.path} tone="caution">
          {notRead(unread)}
        </Notice>
      ))}
      {view.runs.length === 0 ? (
        <Section>
          <Empty title={liveSentence(view)}>
            <span className="flex flex-col items-center gap-2">
              <span>To start one beside whatever is going here:</span>
              <CommandLine
                text={`lilcaddie start ${first} --goal "<what you want done>" --worktree <name>`}
              />
            </span>
          </Empty>
        </Section>
      ) : (
        <Section flush description={liveSentence(view)}>
          <RowList label="Runs going now, in every checkout">
            {view.runs.map(entry => {
              const {run} = entry;
              const standing = standingOf(run);
              const link = liveRunLink(entry);
              const act = whereToAct(entry);
              return (
                <Row
                  key={`${entry.checkout}:${run.id}`}
                  href={addressOf(link.checkout, link.hash)}
                  title={run.goal ?? undefined}
                >
                  <span className="shrink-0 sm:w-36">
                    <StandingMark
                      tone={STANDING_TONE[standing]}
                      icon={STANDING_ICON[standing]}
                    >
                      {statusWords(run.status)}
                    </StandingMark>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="min-w-0 text-md font-semibold break-words text-foreground">
                      {runTitle(run.goal, run.loop)}
                    </span>
                    <span className="text-sm break-words text-muted-foreground">
                      {run.loop} · {whereabouts(run)}
                    </span>
                    {act !== null && (
                      <span
                        className={cx(
                          'text-sm font-medium break-all',
                          TONE_TEXT.caution
                        )}
                      >
                        {act}
                      </span>
                    )}
                  </span>
                  <span className="flex min-w-0 flex-col gap-1 sm:max-w-72 sm:shrink-0 sm:text-right">
                    <span className="text-sm break-words text-secondary-foreground">
                      {entry.application}
                      {entry.here && ' · this checkout'}
                    </span>
                    <code className="font-mono text-xs break-all text-muted-foreground">
                      {entry.branch ?? 'no branch'}
                    </code>
                    <code className="font-mono text-xs break-all text-muted-foreground">
                      {entry.path}
                    </code>
                  </span>
                </Row>
              );
            })}
          </RowList>
          {more !== null && (
            <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-6">
              {more}
            </p>
          )}
        </Section>
      )}
    </Part>
  );
}

export interface OverviewProps {
  readonly state: StateView;
  readonly usage: UsageView | null;
  readonly live: LiveRunsView | null;
  readonly entries: readonly WorkflowEntry[];
  readonly go: (route: Route) => void;
}

function plural(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`;
}

export function waitingElsewhere(live: LiveRunsView | null): number {
  if (live === null) return 0;
  return live.runs.filter(entry => entry.waiting && !entry.here).length;
}

export function homeSentence(
  needs: number,
  working: number,
  runs: number,
  elsewhere = 0
): string {
  const others =
    elsewhere === 0
      ? ''
      : ` ${plural(elsewhere, 'run waits', 'runs wait')} on you in ${elsewhere === 1 ? 'another checkout' : 'other checkouts'}.`;
  if (runs === 0) return `Nothing has been run in this project yet.${others}`;
  const here = elsewhere === 0 ? '' : ' in this checkout';
  const need =
    needs === 0
      ? 'Nothing needs you'
      : `${plural(needs, 'thing needs', 'things need')} you`;
  const work =
    working === 0
      ? 'no run is in progress'
      : `${plural(working, 'run is', 'runs are')} working`;
  return `${need}${here}, and ${work}.${others}`;
}

function Waiting({
  tone,
  kind,
  title,
  note,
  commands,
  openWords = 'See what happened',
  onOpen,
}: {
  readonly tone: 'caution' | 'danger';
  readonly kind: string;
  readonly title: string;
  readonly note: string;
  readonly commands: ReadonlyArray<readonly [lead: string, command: string]>;
  readonly openWords?: string;
  readonly onOpen: () => void;
}): ReactElement {
  return (
    <li
      className={cx(CARD_FRAME, 'flex flex-col items-start gap-2 p-4 sm:p-5')}
    >
      <StandingMark
        tone={tone}
        icon={tone === 'caution' ? 'waiting' : 'stopped'}
      >
        {kind}
      </StandingMark>
      <button
        type="button"
        className="max-w-full cursor-pointer rounded-sm text-left text-md font-semibold break-words text-foreground transition duration-100 hover:text-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        onClick={onOpen}
      >
        {title}
      </button>
      <span className="max-w-full text-sm break-words text-muted-foreground">
        {note}
      </span>
      {commands.length > 0 && (
        <div className="flex w-full min-w-0 flex-col gap-2 pt-1">
          {commands.map(([lead, command]) => (
            <Act key={command} lead={lead} command={command} />
          ))}
        </div>
      )}
      <Button variant="link" onClick={onOpen}>
        {openWords}
      </Button>
    </li>
  );
}

function RunRow({
  run,
  tone,
  icon,
  note,
  meta,
  steps = false,
  hover,
  onOpen,
}: {
  readonly run: RunView;
  readonly tone: Tone;
  readonly icon: StateIconName;
  readonly note: string | null;
  readonly meta: ReactNode;
  readonly steps?: boolean;
  readonly hover?: string;
  readonly onOpen: () => void;
}): ReactElement {
  const quiet = run.status === 'completed';
  return (
    <li className="min-w-0">
      <button
        type="button"
        title={hover}
        onClick={onOpen}
        className="flex w-full cursor-pointer flex-col gap-x-5 gap-y-1.5 px-4 py-3 text-left transition-colors duration-100 hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:flex-row sm:items-center sm:px-5"
      >
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2.5">
            <span className={cx('shrink-0', TONE_TEXT[tone])}>
              <StateIcon name={icon} />
            </span>
            <span className="truncate font-medium text-foreground">
              {runTitle(run.goal, run.loop)}
            </span>
          </span>
          {note !== null && (
            <span className="mt-0.5 block truncate pl-[1.625rem] text-sm text-muted-foreground">
              {note}
            </span>
          )}
        </span>
        {steps && <PhaseSteps run={run} className="w-full sm:w-40" />}
        <span
          className={cx(
            'shrink-0 text-sm sm:w-24',
            quiet ? 'text-muted-foreground' : cx('font-medium', TONE_TEXT[tone])
          )}
        >
          {statusWords(run.status)}
        </span>
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums sm:w-80 sm:text-right">
          {meta}
        </span>
      </button>
    </li>
  );
}

const RUN_LIST = cx(CARD_FRAME, 'divide-y divide-border overflow-hidden');

export function Overview({
  state,
  usage,
  live,
  entries,
  go,
}: OverviewProps): ReactElement {
  const {runs, now} = state;
  const inbox = inboxOf(state, entries);
  const lessons = lessonsIn(state);
  const working = runs.filter(run => run.live && standingOf(run) === 'running');
  const ended = runs.filter(run => !run.live);
  const first = entries[0]?.workflow.name ?? '<workflow>';
  const openRun = (run: RunView): void => {
    go({page: 'runs', run: run.id});
  };

  return (
    <Page>
      <PageHeader
        title={homeSentence(
          inbox.count,
          working.length,
          runs.length,
          waitingElsewhere(live)
        )}
      />
      {state.cursor.status === 'halted' && (
        <Notice tone="caution">
          lilcaddie has stopped starting new work:{' '}
          {state.cursor.reason ?? 'no reason recorded'} Nothing more will start
          until a person runs <CommandLine text="lilcaddie reset" />
        </Notice>
      )}

      {state.acting.trust !== null && (
        <Notice tone="caution">
          <div className="flex flex-col gap-2">
            <p>
              {state.acting.trust.problem} Until a person agrees, lilcaddie runs
              none of it. Agreeing covers {state.acting.trust.files} file(s), as
              they are now:
            </p>
            <ul className="list-disc pl-5">
              {state.acting.trust.wouldRun.map(line => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <Act
              lead="To agree, after reading them:"
              command="lilcaddie trust"
            />
          </div>
        </Notice>
      )}

      {usage !== null && <LimitWidgets usage={usage} />}
      {usage !== null && <UsageWidgets usage={usage} />}

      {inbox.count > 0 && (
        <Part label="Waiting on you" title="Waiting on you" count={inbox.count}>
          <ul className="grid grid-cols-1 gap-4">
            {state.waiting.map(item => (
              <Waiting
                key={item.id}
                tone="caution"
                kind={`The agent has a question it will not settle alone, in a run of ${item.loop}`}
                title={item.question}
                note={`It would choose “${item.chosen}”.`}
                commands={[
                  ['To accept that:', `lilcaddie approve ${item.id}`],
                  ['To refuse it:', `lilcaddie reject ${item.id}`],
                ]}
                onOpen={() => {
                  go({page: 'runs', run: item.runId});
                }}
              />
            ))}
            {requestsAlone(state).map(request => (
              <Waiting
                key={request.id}
                tone="caution"
                kind={REQUEST_WORDS[request.kind]}
                title={request.question}
                note={request.why}
                commands={[
                  ['To accept that:', request.accept],
                  ['To refuse it:', request.refuse],
                ]}
                onOpen={() => {
                  go(
                    request.runId === null
                      ? {page: 'inbox'}
                      : {page: 'runs', run: request.runId}
                  );
                }}
              />
            ))}
            {lessons > 0 && (
              <Waiting
                tone="caution"
                kind="Drafted by lilcaddie from check results"
                title={lessonsTitle(lessons)}
                note={LESSONS_NOTE}
                commands={[]}
                openWords={OPEN_MAP_TEXTS}
                onOpen={() => {
                  go({page: 'inbox'});
                }}
              />
            )}
            {state.mapProposals > 0 && (
              <Waiting
                tone="caution"
                kind="An agent wrote text for the architecture map"
                title={mapTextsTitle(state.mapProposals)}
                note={MAP_TEXTS_NOTE}
                commands={[]}
                openWords={OPEN_MAP_TEXTS}
                onOpen={() => {
                  go(APPLICATION_MAP);
                }}
              />
            )}
            {inbox.held.map(run => (
              <Waiting
                key={run.id}
                tone="caution"
                kind={`A run of ${run.loop} has stopped and is waiting for you`}
                title={runTitle(run.goal, run.loop)}
                note={run.reason ?? 'It needs a person before it can go on.'}
                commands={[
                  ['To let it continue:', `lilcaddie approve ${run.id}`],
                ]}
                onOpen={() => {
                  openRun(run);
                }}
              />
            ))}
            {inbox.stopped.map(run => (
              <Waiting
                key={run.id}
                tone="danger"
                kind={`The last run of ${run.loop} did not finish`}
                title={runTitle(run.goal, run.loop)}
                note={run.reason ?? 'It ended without completing.'}
                commands={[
                  [
                    'To try again:',
                    `lilcaddie start ${run.loop} --goal "<what you want done>"`,
                  ],
                ]}
                onOpen={() => {
                  openRun(run);
                }}
              />
            ))}
          </ul>
        </Part>
      )}

      <Part label="Working now" title="Working now" count={working.length}>
        {working.length === 0 ? (
          <Section>
            <Empty title="No agent is working on a run.">
              <span className="flex flex-col items-center gap-2">
                <span>To start one:</span>
                <CommandLine
                  text={`lilcaddie start ${first} --goal "<what you want done>"`}
                />
              </span>
            </Empty>
          </Section>
        ) : (
          <ul className={RUN_LIST}>
            {working.map(run => (
              <RunRow
                key={run.id}
                run={run}
                tone="proceed"
                icon="running"
                note={whereabouts(run)}
                steps
                meta={
                  <>
                    {run.loop} · started {whenWords(run.startedAt, now)}
                    {run.tokens !== null &&
                      ` · ${shortTokens(run.tokens)} tokens`}
                  </>
                }
                onOpen={() => {
                  openRun(run);
                }}
              />
            ))}
          </ul>
        )}
      </Part>

      {live !== null && <LiveRuns view={live} first={first} />}

      <Part
        label="How the latest runs ended"
        title="How the latest runs ended"
        aside={
          ended.length === 0 ? undefined : (
            <Button
              variant="link"
              onClick={() => {
                go({page: 'runs', run: null});
              }}
            >
              See all {runs.length}
            </Button>
          )
        }
      >
        {ended.length === 0 ? (
          <Section>
            <Empty title="No run has ended yet.">
              Each one appears here when it does, with how it came out.
            </Empty>
          </Section>
        ) : (
          <ul className={RUN_LIST}>
            {ended.slice(0, RESULTS).map(run => (
              <RunRow
                key={run.id}
                run={run}
                tone={RUN_STATUS_TONE[run.status] ?? 'unlit'}
                icon={STANDING_ICON[standingOf(run)]}
                note={
                  run.status !== 'completed' && run.reason !== null
                    ? run.reason
                    : null
                }
                {...(run.goal === null ? {} : {hover: run.goal})}
                meta={
                  <>
                    {run.loop} · {whenWords(latestInstant(run), now)} · took{' '}
                    {duration(between(run.startedAt, latestInstant(run)))}
                  </>
                }
                onOpen={() => {
                  openRun(run);
                }}
              />
            ))}
          </ul>
        )}
      </Part>
    </Page>
  );
}
