/** What the pages show of a run: how it ended, what its record proves, how far it has come, and a table of several. */
import {Badge, ToneBadge, cx} from '@lilcaddie/ui';
import {
  type ReactElement,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import type {Mark, Run, RunEverywhere, State} from '../../api/clubhouse_api.js';
import {type Column, DataTable} from '../../components/data_table.js';
import {
  Caution,
  Identifier,
  NotUpToDate,
  When,
} from '../../components/page_parts.js';
import {type Came, useAsked} from '../../hooks/asked.js';
import {useClubhouse} from '../../hooks/clubhouse.js';
import {BROUGHT_BY, PAGE_HELD, untilVisible} from '../../hooks/keep_up.js';
import {runPageOf} from '../../routing/addresses.js';

import {
  isNotHeardFrom,
  outcomeRest,
  outcomeStart,
  outcomeWords,
  toneOf,
} from './run_outcome.js';

/** A run's state in a badge, and since when it is not heard from where it is not; with a `mark`, the badge starts the sentence that says both. */
export function RunState({
  state,
  mark,
  receivedAt,
}: {
  readonly state: State;
  readonly mark?: Mark;
  /** When the run's latest record was received; left out where the page does not say whether the run is heard from. */
  readonly receivedAt?: string;
}): ReactElement {
  const {api} = useClubhouse();
  const now = api.clock.timeAt(performance.now());
  return (
    <span>
      <ToneBadge tone={toneOf(state)}>
        {mark === undefined ? outcomeWords(state) : outcomeStart(state)}
      </ToneBadge>
      {mark !== undefined && outcomeRest(mark)}
      {receivedAt !== undefined && isNotHeardFrom({state, receivedAt}, now) && (
        <span className="text-caution-strong">
          {' '}
          Not heard from since <When at={receivedAt} />.
        </span>
      )}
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
  file = false,
}: {
  readonly text: string;
  /** Who wrote the text, as the caption names them. */
  readonly writer?: string;
  /** Whether the text is a whole file: in letters of one width, and as wide as the page. */
  readonly file?: boolean;
}): ReactElement {
  return (
    <figure
      className={cx('border-l-2 border-border pl-4', !file && 'max-w-prose')}
    >
      <figcaption className="text-xs text-muted-foreground">
        written by {writer}
      </figcaption>
      <blockquote
        className={cx(
          'mt-1 text-sm break-words whitespace-pre-wrap text-foreground',
          file && 'font-mono'
        )}
      >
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

/** How a phase stands: failed where a required check of its latest judging failed, else passed, or not judged yet. */
export function standingOf(phase: Run['phases'][number]): PhaseStanding {
  if (phase.checks.some(check => check.required && !check.passed)) {
    return 'failed';
  }
  return phase.checks.length > 0 ? 'passed' : 'under way';
}

/** The phases of a run as its record named them. */
export interface PhasesRead {
  /** When the record that names them was received. */
  readonly receivedAt: string;
  /** When the latest record of the run was received, as the page had it when it asked for them. */
  readonly listedAt: string;
  readonly phases: Run['phases'];
}

/**
 * What was read of the phases of the runs a page lists, by the page of each run, so that a bar drawn anew elsewhere on
 * it, as for a card that changes column, goes on from it. Whoever gives it takes out the runs no longer listed. Null
 * where no bar moves.
 */
export const PHASES_KEPT = createContext<Map<string, Came<PhasesRead>> | null>(
  null
);

/** What {@link useRunPhases} holds until the record of the run was read once. */
const NOT_READ = 'not read';

/**
 * The phases of `run`, asked for when it is shown, and each time the list it stands in comes until its latest record
 * was read; while the page is hidden the asking waits. While the page is held they stay as they are. A run the page
 * brought by itself is asked for as the page. What it remembers is of one run: whoever uses it is drawn anew for
 * another.
 */
function useRunPhases(
  run: Pick<RunEverywhere, 'checkout' | 'id' | 'receivedAt'>
): {
  readonly read: PhasesRead | typeof NOT_READ | undefined;
  readonly behindSince: number | null;
} {
  const {api} = useClubhouse();
  const held = useContext(PAGE_HELD);
  const broughtBy = useContext(BROUGHT_BY);
  const key = runPageOf(run.checkout, run.id);
  const kept = useContext(PHASES_KEPT);
  const [before] = useState(() => kept?.get(key));
  const readOnce = useRef(before !== undefined);
  /** The run as listed when its record could not be read. */
  const failedFor = useRef<typeof run | null>(null);
  const {value, cameAt, behindSince, refresh} = useAsked<
    PhasesRead | typeof NOT_READ
  >(
    key,
    async asker => {
      await untilVisible();
      const first = !readOnce.current;
      try {
        const {phases, receivedAt} = await api
          .askedBy(first ? broughtBy : asker)
          .run(run.checkout, run.id);
        readOnce.current = true;
        return {receivedAt, listedAt: run.receivedAt, phases};
      } catch (error) {
        failedFor.current = run;
        if (first) return NOT_READ;
        throw error;
      }
    },
    before
  );
  const holding = useRef(held);
  useEffect(() => {
    holding.current = held;
    if (held || value === undefined) return;
    if (value === NOT_READ) {
      // It is asked for again once the list gives another `run`, which it does each time it comes.
      if (failedFor.current === run) return;
    } else if (value.listedAt === run.receivedAt) return;
    refresh(() => !holding.current);
  }, [run, held, value, refresh]);

  useEffect(() => {
    if (kept === null || value === undefined || value === NOT_READ) return;
    // Another ticket of the same run can have read a later record of it.
    const other = kept.get(key)?.value.receivedAt ?? value.receivedAt;
    if (Date.parse(other) > Date.parse(value.receivedAt)) return;
    kept.set(key, {value, cameAt, behind: behindSince !== null});
  }, [kept, key, value, cameAt, behindSince]);

  const [shown, setShown] = useState(value);
  if (!held && shown !== value) setShown(value);
  return {read: held ? shown : value, behindSince};
}

interface RunPhasesProps {
  readonly run: Pick<RunEverywhere, 'checkout' | 'id' | 'receivedAt'>;
}

/**
 * The phases a run has entered so far, as a bar with a part for each, read from the run's record when it is shown and
 * again once a later record of the run was received. A record names the phases a run entered and not those still to
 * come, so the bar says how far a run has come and not how far it has to go. Each part says its phase and standing in
 * words too. Where the record cannot be read, the bar is left out: the run's own page says why. A page that brought
 * the run by itself says that much, as nobody asked for it.
 */
export function RunPhases({run}: RunPhasesProps): ReactElement {
  return <PhasesOfOneRun key={runPageOf(run.checkout, run.id)} run={run} />;
}

function PhasesOfOneRun({run}: RunPhasesProps): ReactElement {
  const broughtBy = useContext(BROUGHT_BY);
  const {read, behindSince} = useRunPhases(run);
  if (read === undefined || read === NOT_READ) {
    return (
      <Caution>
        {read === NOT_READ && broughtBy === 'page'
          ? 'The phases of this run could not be read yet.'
          : null}
      </Caution>
    );
  }
  const {phases} = read;
  const latest = phases.at(-1);
  const behind = <NotUpToDate what="This bar of phases" since={behindSince} />;
  if (latest === undefined) return behind;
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
      {behind}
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
        {
          name: 'Outcome',
          cell: run => (
            <RunState state={run.state} receivedAt={run.receivedAt} />
          ),
        },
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
          <RunState
            state={run.state}
            mark={run.mark}
            receivedAt={run.receivedAt}
          />
        </li>
      ))}
    </ul>
  );
}
