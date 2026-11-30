/**
 * Home: three things, in the order a person asks about them.
 *
 *   1. Does anything need me?   one sentence, then what is waiting, with the
 *                               command that settles each
 *   2. What is moving?          the runs agents are working on now
 *   3. What happened?           the last few runs, each as a card that says
 *                               how it ended
 *
 * Nothing else. Figures, the list of events and the workflows have pages of
 * their own; here they would be what the reader has to look past.
 *
 * Built from Untitled UI components (ui/) and the page kit (kit.tsx), in
 * looprig's theme.
 *
 * Kept here too: the sorting of a run table, which the Runs page uses.
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import type {ReactElement, ReactNode} from 'react';

import type {Tone} from '@looprig/shared';

import type {RunView, StateView} from '../api.js';
import {between, duration, latestInstant, whereabouts} from './format.js';
import type {StateIconName} from './icons.js';
import {
  Act,
  CARD_FRAME,
  CommandLine,
  Empty,
  Notice,
  Page,
  PageHeader,
  Part,
  PhaseSteps,
  Section,
  StandingMark,
} from './kit.js';
import {runTitle, statusWords, whenWords} from './plain.js';
import type {Route} from './route.js';
import {shortTokens} from './timeline.js';
import {Button, cx} from './ui/index.js';
import {
  STANDING_ICON,
  inboxOf,
  standingOf,
  type WorkflowEntry,
} from './workflows.js';

/** Runs the home page shows as having ended, before it points to the rest. */
const RESULTS = 6;

/** The columns the recent runs can be sorted by. */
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

/** What a run is sorted by under each key: text, or a number. */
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
      // A run with no readings sorts as though it used none.
      return run.tokens ?? -1;
  }
}

export interface OverviewProps {
  readonly state: StateView;
  readonly entries: readonly WorkflowEntry[];
  readonly go: (route: Route) => void;
}

function plural(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`;
}

/**
 * The sentence the home page opens with. It answers, in the order a person
 * asks: does anything need me, and is anything moving.
 */
export function homeSentence(
  needs: number,
  working: number,
  runs: number
): string {
  if (runs === 0) return 'Nothing has been run in this project yet.';
  const need =
    needs === 0
      ? 'Nothing needs you'
      : `${plural(needs, 'thing needs', 'things need')} you`;
  const work =
    working === 0
      ? 'no run is in progress'
      : `${plural(working, 'run is', 'runs are')} working`;
  return `${need}, and ${work}.`;
}

/** One thing waiting on a person: what it is, why, and what to run. */
function Waiting({
  tone,
  kind,
  title,
  note,
  commands,
  onOpen,
}: {
  readonly tone: 'caution' | 'danger';
  readonly kind: string;
  readonly title: string;
  readonly note: string;
  /** Each command, with the words that say what it does. */
  readonly commands: ReadonlyArray<readonly [lead: string, command: string]>;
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
        className="max-w-full cursor-pointer rounded-sm text-left text-md font-semibold break-words text-primary transition duration-100 hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        onClick={onOpen}
      >
        {title}
      </button>
      <span className="max-w-full text-sm break-words text-tertiary">
        {note}
      </span>
      <div className="flex w-full min-w-0 flex-col gap-2 pt-1">
        {commands.map(([lead, command]) => (
          <Act key={command} lead={lead} command={command} />
        ))}
      </div>
      <Button color="link-color" size="md" onPress={onOpen}>
        See what happened
      </Button>
    </li>
  );
}

/** A run as a card: how it stands first, then what it is; it opens the run. */
function RunCard({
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
  /** A line under the title: where it has got to, or why it ended. */
  readonly note: string | null;
  readonly meta: ReactNode;
  /** Draw its phases as segments. */
  readonly steps?: boolean;
  /** Shown on hover: the goal in full. */
  readonly hover?: string;
  readonly onOpen: () => void;
}): ReactElement {
  return (
    <li className="flex min-w-0">
      <button
        type="button"
        title={hover}
        onClick={onOpen}
        className={cx(
          CARD_FRAME,
          'flex w-full cursor-pointer flex-col items-start gap-2 p-4 text-left transition duration-100 hover:ring-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:p-5'
        )}
      >
        <StandingMark tone={tone} icon={icon}>
          {statusWords(run.status)}
        </StandingMark>
        <span className="max-w-full text-md font-semibold break-words text-primary">
          {runTitle(run.goal, run.loop)}
        </span>
        {note !== null && (
          <span className="max-w-full text-sm break-words text-tertiary">
            {note}
          </span>
        )}
        {steps && <PhaseSteps run={run} className="w-full" />}
        <span className="mt-auto max-w-full pt-1 text-xs break-words text-quaternary">
          {meta}
        </span>
      </button>
    </li>
  );
}

/** The cards of a part, in as many columns as the page has room for. */
const CARD_GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3';

/** The home page. */
export function Overview({state, entries, go}: OverviewProps): ReactElement {
  const {runs, now} = state;
  const inbox = inboxOf(state, entries);
  const working = runs.filter(run => run.live && standingOf(run) === 'running');
  const ended = runs.filter(run => !run.live);
  const first = entries[0]?.workflow.name ?? '<workflow>';
  const openRun = (run: RunView): void => {
    go({page: 'runs', run: run.id});
  };

  return (
    <Page>
      <PageHeader
        title={homeSentence(inbox.count, working.length, runs.length)}
        lead={
          <>
            This is {state.project}: what is waiting on you, what agents are
            working on now, and how the latest runs ended.
          </>
        }
      />
      {state.cursor.status === 'halted' && (
        <Notice tone="caution">
          looprig has stopped starting new work:{' '}
          {state.cursor.reason ?? 'no reason recorded'} Nothing more will start
          until a person runs <CommandLine text="looprig reset" />
        </Notice>
      )}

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
                  ['To accept that:', `looprig approve ${item.id}`],
                  ['To refuse it:', `looprig reject ${item.id}`],
                ]}
                onOpen={() => {
                  go({page: 'runs', run: item.runId});
                }}
              />
            ))}
            {inbox.held.map(run => (
              <Waiting
                key={run.id}
                tone="caution"
                kind={`A run of ${run.loop} has stopped and is waiting for you`}
                title={runTitle(run.goal, run.loop)}
                note={run.reason ?? 'It needs a person before it can go on.'}
                commands={[
                  ['To let it continue:', `looprig approve ${run.id}`],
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
                    `looprig start ${run.loop} --goal "<what you want done>"`,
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
                  text={`looprig start ${first} --goal "<what you want done>"`}
                />
              </span>
            </Empty>
          </Section>
        ) : (
          <ul className={CARD_GRID}>
            {working.map(run => (
              <RunCard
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

      <Part
        label="How the latest runs ended"
        title="How the latest runs ended"
        aside={
          ended.length === 0 ? undefined : (
            <Button
              color="link-color"
              size="md"
              onPress={() => {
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
          <ul className={CARD_GRID}>
            {ended.slice(0, RESULTS).map(run => (
              <RunCard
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
