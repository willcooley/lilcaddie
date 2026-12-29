/** What the pages show of a run: how it ended, what its record proves, how far it has come, and a table of several. */
import {Badge, ToneBadge, cx} from '@lilcaddie/ui';
import type {ReactElement} from 'react';

import {runPageOf} from './addresses.js';
import {useAsked} from './asked.js';
import {useClubhouse} from './clubhouse.js';
import type {Mark, Run, RunEverywhere, State} from './clubhouse_api.js';
import {type Column, DataTable} from './data_table.js';
import {Identifier, When} from './page_parts.js';
import {
  outcomeRest,
  outcomeStart,
  outcomeWords,
  toneOf,
} from './run_outcome.js';

/** A run's state in a badge; with a `mark`, the badge starts the sentence that says both. */
export function RunState({
  state,
  mark,
}: {
  readonly state: State;
  readonly mark?: Mark;
}): ReactElement {
  return (
    <span>
      <ToneBadge tone={toneOf(state)}>
        {mark === undefined ? outcomeWords(state) : outcomeStart(state)}
      </ToneBadge>
      {mark !== undefined && outcomeRest(mark)}
    </span>
  );
}

const WHAT_IT_PROVES: Readonly<Record<Mark, string>> = {
  verified:
    'The linked checkout sealed this record and every event agrees with its content; it does not show that the checkout left nothing out.',
  signed:
    'The linked checkout sealed this record and its events follow one another; the text held back was not checked, nor does it show that nothing else was left out.',
  'not verified':
    'What is stored no longer agrees with itself, so it proves nothing.',
};

const MARK_VARIANTS = {
  verified: 'success',
  signed: 'secondary',
  'not verified': 'destructive',
} as const;

/** A mark, with what it does and does not prove unless `explained` is false. */
export function TrustMark({
  mark,
  explained = true,
}: {
  readonly mark: Mark;
  readonly explained?: boolean;
}): ReactElement {
  return (
    <span>
      <Badge variant={MARK_VARIANTS[mark]}>{mark}</Badge>{' '}
      {explained && (
        <span className="mt-1.5 block max-w-prose text-sm text-muted-foreground">
          {WHAT_IT_PROVES[mark]}
        </span>
      )}
    </span>
  );
}

/** Text a person or an agent wrote, set apart from what Clubhouse says itself. */
export function WrittenText({
  text,
  writer = 'the agent or developer',
}: {
  readonly text: string;
  /** Who wrote the text, as the caption names them. */
  readonly writer?: string;
}): ReactElement {
  return (
    <figure className="max-w-prose border-l-2 border-border pl-4">
      <figcaption className="text-xs text-muted-foreground">
        written by {writer}
      </figcaption>
      <blockquote className="mt-1 text-sm break-words whitespace-pre-wrap text-foreground">
        {text}
      </blockquote>
    </figure>
  );
}

const PHASE_STANDINGS = ['passed', 'failed', 'under way'] as const;
export type PhaseStanding = (typeof PHASE_STANDINGS)[number];

const PHASE_FILL: Readonly<Record<PhaseStanding, string>> = {
  passed: 'bg-proceed',
  failed: 'bg-destructive',
  'under way': 'bg-caution',
};

/**
 * How a phase stands: failed where a check of its latest judging that holds it did not pass, passed where all of those
 * did, else not judged yet.
 */
export function standingOf(phase: Run['phases'][number]): PhaseStanding {
  if (phase.checks.some(check => !check.passed && check.enforced))
    return 'failed';
  return phase.checks.length > 0 ? 'passed' : 'under way';
}

/**
 * The phases a run has entered so far, as a bar with a part for each, read from the run's record when it is shown.
 * A record names the phases a run entered and not those still to come, so the bar says how far a run has come and
 * not how far it has to go. Each part says its phase and standing in words too. Where the record cannot be read, the
 * bar is left out: the run's own page says why.
 */
export function RunPhases({
  checkout,
  run,
}: {
  readonly checkout: string;
  readonly run: string;
}): ReactElement | null {
  const {api} = useClubhouse();
  const record = useAsked(runPageOf(checkout, run), () =>
    api.run(checkout, run)
  );
  const phases = record.value?.phases ?? [];
  const latest = phases.at(-1);
  if (latest === undefined) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <ol aria-label="Phases so far" className="flex h-1.5 gap-0.5">
        {phases.map(phase => (
          <li
            key={phase.name}
            title={`${phase.name}: ${standingOf(phase)}`}
            className={cx(
              'min-w-1 flex-1 rounded-full',
              PHASE_FILL[standingOf(phase)]
            )}
          >
            <span className="sr-only">
              {phase.name}: {standingOf(phase)}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        Phase {phases.length}, {latest.name}: {standingOf(latest)}.
      </p>
    </div>
  );
}

/** A run as a table of runs shows it; its checkout is part of its page's address. */
export type RunRow = Pick<
  RunEverywhere,
  'id' | 'checkout' | 'loop' | 'state' | 'mark' | 'receivedAt'
>;

/** What a page shows of a list of runs that comes one page at a time. */
interface RunsShown {
  readonly runs: readonly unknown[];
  readonly next: string | null;
}

/** What is shown with a further page of runs added below, and that page's mark for the next. */
export const withMoreRuns =
  <Shown extends RunsShown>(more: Pick<Shown, 'runs' | 'next'>) =>
  (shown: Shown): Shown => ({
    ...shown,
    runs: [...shown.runs, ...more.runs],
    next: more.next,
  });

/** The column of repositories, for a table of runs from more than one. */
export const REPOSITORY_COLUMN: Column<RunRow & {readonly repository: string}> =
  {
    name: 'Repository',
    cell: run => <Identifier>{run.repository}</Identifier>,
  };

/** A table of runs, each linking to its page, with the columns the page adds: `second` after the first, `last` at the end. */
export function RunRows<Row extends RunRow>({
  runs,
  second = [],
  last = [],
}: {
  readonly runs: readonly Row[];
  readonly second?: ReadonlyArray<Column<Row>>;
  readonly last?: ReadonlyArray<Column<Row>>;
}): ReactElement {
  return (
    <DataTable
      label="Runs"
      rows={runs}
      keyOf={run => runPageOf(run.checkout, run.id)}
      columns={[
        {
          name: 'Run',
          cell: run => (
            <a
              href={runPageOf(run.checkout, run.id)}
              className="font-mono font-medium break-words text-accent-strong underline-offset-4 hover:underline"
            >
              {run.id}
            </a>
          ),
        },
        ...second,
        {name: 'Kind of work', cell: run => run.loop},
        {name: 'Outcome', cell: run => <RunState state={run.state} />},
        {
          name: 'Mark',
          cell: run => <TrustMark mark={run.mark} explained={false} />,
        },
        {name: 'Received', cell: run => <When at={run.receivedAt} />},
        ...last,
      ]}
    />
  );
}

/** A project's latest runs, each linking to its page. */
export function LatestRuns({
  runs,
}: {
  readonly runs: readonly RunEverywhere[];
}): ReactElement {
  return (
    <ul role="list" className="flex flex-col gap-2 text-sm">
      {runs.map(run => (
        <li key={runPageOf(run.checkout, run.id)}>
          <a
            href={runPageOf(run.checkout, run.id)}
            className="font-mono break-words text-accent-strong underline-offset-4 hover:underline"
          >
            {run.id}
          </a>{' '}
          <Identifier>{run.repository}</Identifier>:{' '}
          <RunState state={run.state} mark={run.mark} />
        </li>
      ))}
    </ul>
  );
}
