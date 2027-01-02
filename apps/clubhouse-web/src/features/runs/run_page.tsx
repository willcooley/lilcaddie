import type {Tone} from '@lilcaddie/shared/theme';
import {
  ButtonLink,
  CountBadge,
  Empty,
  Section,
  StandingMark,
  StateIcon,
  type StateIconName,
  TONE_TEXT,
  ToneBadge,
  cx,
} from '@lilcaddie/ui';
import {ListChecksIcon} from 'lucide-react';
import {useState, type ReactElement, type ReactNode} from 'react';

import {problemText, type Run} from '../../api/clubhouse_api.js';
import type {PageProps} from '../../routing/router.js';
import {
  BusyButton,
  Identifier,
  PageFrame,
  Problem,
  Shown,
  When,
} from '../../components/page_parts.js';
import {type Asked, useAsked} from '../../hooks/asked.js';
import {useClubhouse} from '../../hooks/clubhouse.js';
import {
  areaPageOf,
  CHECKOUT_PARAMETER,
  checkoutPageOf,
  RUN_PARAMETER,
  runPageOf,
  RUNS,
  ticketPageOf,
  TICKETS,
} from '../../routing/addresses.js';

import {RunActs} from './run_acts.js';
import {RunDocuments} from './run_documents.js';
import {
  type PhaseStanding,
  RunState,
  standingOf,
  TrustMark,
  WrittenText,
} from './run_parts.js';

type Phase = Run['phases'][number];
type Check = Phase['checks'][number];

/** How each standing is drawn; a phase whose record holds no check is given no word for how it stands. */
const STANDING_LOOK = {
  passed: {tone: 'proceed', icon: 'done'},
  failed: {tone: 'danger', icon: 'stopped'},
  'under way': {tone: 'unlit', icon: 'idle'},
} as const satisfies Readonly<
  Record<
    PhaseStanding,
    {readonly tone: keyof typeof TONE_TEXT; readonly icon: StateIconName}
  >
>;

function WayBack({checkout}: {readonly checkout: string}): ReactElement {
  return (
    <nav aria-label="Way back" className="flex flex-wrap gap-2">
      <ButtonLink variant="ghost" size="lg" href={areaPageOf(RUNS)}>
        {RUNS.name}
      </ButtonLink>
      <ButtonLink
        variant="outline"
        size="lg"
        href={checkoutPageOf(checkout)}
        className="h-auto min-h-9 min-w-0 shrink whitespace-normal"
      >
        <span>
          Checkout <Identifier>{checkout}</Identifier>
        </span>
      </ButtonLink>
    </nav>
  );
}

function Goal({run}: {readonly run: Run}): ReactElement | null {
  if (run.goal) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-foreground">
          What this run set out to do:
        </p>
        <WrittenText text={run.goal} />
      </div>
    );
  }
  if (run.level !== 'results') return null;
  return (
    <p className="max-w-prose text-sm text-muted-foreground">
      The goal is not shown, because this record was sent without the text
      people and agents wrote.
    </p>
  );
}

/** What is said of a check, and how it is drawn: advice that was not met is no failure. */
function lookOf({passed, required, evaluated}: Check): {
  readonly word: string;
  readonly tone: Tone;
  readonly icon: StateIconName;
} {
  if (required && !passed && !evaluated) {
    return {word: 'could not be judged', tone: 'caution', icon: 'waiting'};
  }
  if (required) {
    const word = passed ? 'passed' : 'failed';
    return {word, ...STANDING_LOOK[word]};
  }
  return passed
    ? {word: 'passed, advisory only', ...STANDING_LOOK.passed}
    : {word: 'advice not met', tone: 'caution', icon: 'stopped'};
}

const tally = (checks: readonly Check[]): string =>
  `${checks.filter(check => check.passed).length} of ${checks.length}`;

/** How many checks passed, the advisory ones apart where there are any. */
function countOf(checks: readonly Check[]): string {
  const required = checks.filter(check => check.required);
  const advisory = checks.filter(check => !check.required);
  if (advisory.length === 0) return `${tally(required)} checks passed`;
  if (required.length === 0) return `${tally(advisory)} advisory checks passed`;
  return `${tally(required)} required checks passed, ${tally(advisory)} advisory`;
}

function Checks({checks}: Pick<Phase, 'checks'>): ReactElement {
  if (checks.length === 0) {
    return (
      <p className="mt-1 text-sm text-muted-foreground">
        The record holds no check of this phase.
      </p>
    );
  }
  return (
    <ul role="list" className="mt-2 divide-y divide-border">
      {checks.map((check, at) => {
        const {name} = check;
        const {word, tone, icon} = lookOf(check);
        return (
          <li
            key={`${at} ${name}`}
            className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2 text-sm sm:flex-nowrap"
          >
            <span className="min-w-0 font-mono break-words">{name}</span>{' '}
            <StandingMark tone={tone} icon={icon} className="shrink-0">
              {word}
            </StandingMark>
          </li>
        );
      })}
    </ul>
  );
}

function PhaseStop({
  phase,
  last,
}: {
  readonly phase: Phase;
  readonly last: boolean;
}): ReactElement {
  const standing = standingOf(phase);
  const {tone, icon} = STANDING_LOOK[standing];
  return (
    <li className="relative flex min-w-0 gap-3 pb-6 last:pb-0 sm:gap-4">
      {!last && (
        <span
          aria-hidden
          className="absolute top-8 bottom-0 left-4 w-0.5 -translate-x-1/2 rounded-full bg-border"
        />
      )}
      <span
        className={cx(
          'grid size-8 shrink-0 place-items-center rounded-full bg-card ring-1 ring-border',
          TONE_TEXT[tone]
        )}
      >
        <StateIcon name={icon} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="min-w-0 text-sm font-semibold break-words text-foreground">
            {phase.name}
          </h3>
          {phase.checks.length > 0 && (
            <>
              <ToneBadge tone={tone} dot={false}>
                {standing}
              </ToneBadge>
              <span className="text-sm text-muted-foreground">
                {countOf(phase.checks)}
              </span>
            </>
          )}
        </div>
        <Checks checks={phase.checks} />
      </div>
    </li>
  );
}

function Phases({phases}: Pick<Run, 'phases'>): ReactElement {
  if (phases.length === 0) {
    return (
      <Section title="Phases">
        <Empty
          icon={<ListChecksIcon aria-hidden className="size-5" />}
          title="This record holds no phase."
        />
      </Section>
    );
  }
  return (
    <Section
      title="Phases"
      badge={<CountBadge value={phases.length} />}
      description="The work went through these phases, each with its checks:"
    >
      <ol role="list" aria-label="Phases" className="flex min-w-0 flex-col">
        {phases.map((phase, at) => (
          <PhaseStop
            key={`${at} ${phase.name}`}
            phase={phase}
            last={at === phases.length - 1}
          />
        ))}
      </ol>
    </Section>
  );
}

/** What the record proves, and a way to have the server check it again. */
function Trust({
  checkout,
  run,
  onChecked,
}: {
  readonly checkout: string;
  readonly run: Run;
  readonly onChecked: Asked<Run>['change'];
}): ReactElement {
  const {api} = useClubhouse();
  const [checking, setChecking] = useState(false);
  const [checkedNow, setCheckedNow] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const checkAgain = async (): Promise<void> => {
    setChecking(true);
    setProblem(null);
    try {
      const answer = await api.checkAgain(checkout, run.id);
      onChecked(before => ({...before, ...answer}));
      setCheckedNow(true);
    } catch (error) {
      setProblem(problemText(error));
    } finally {
      setChecking(false);
    }
  };

  const title = 'How far this record can be trusted';
  return (
    <Section title={title} aria-label={title}>
      <div className="flex flex-col items-start gap-4">
        <div role="status">
          <TrustMark mark={run.mark} />
          <p className="mt-2 text-xs text-muted-foreground">
            {checkedNow ? 'Checked again' : 'Last checked'}{' '}
            <When at={run.checkedAt} />
          </p>
        </div>
        <BusyButton
          variant="outline"
          size="lg"
          busy={checking}
          onClick={() => {
            void checkAgain();
          }}
        >
          Check again
        </BusyButton>
        {problem !== null && <Problem>{problem}</Problem>}
      </div>
    </Section>
  );
}

function TicketsOfRun({tickets}: Pick<Run, 'tickets'>): ReactElement | null {
  if (tickets.length === 0) return null;
  return (
    <Section title={TICKETS.name}>
      <ul role="list" className="flex flex-col gap-2 text-sm">
        {tickets.map(({key, title}) => (
          <li key={key} className="break-words">
            <a
              href={ticketPageOf(key)}
              className="font-medium text-accent-strong underline-offset-4 hover:underline"
            >
              <Identifier>{key}</Identifier>
            </a>{' '}
            <span>{title}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Fact({
  name,
  children,
}: {
  readonly name: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </div>
  );
}

/** A run's story: how it ended and what its mark is, what people let through, the documents it wrote, the phases it went through, then what else is known of it. */
export function RunPage({parts}: PageProps): ReactElement {
  const {api} = useClubhouse();
  const checkout = parts[CHECKOUT_PARAMETER] ?? '';
  const id = parts[RUN_PARAMETER] ?? '';
  const held = useAsked(runPageOf(checkout, id), () => api.run(checkout, id));
  const run = held.error === undefined ? held.value : undefined;
  return (
    <PageFrame
      title={
        <>
          Run <Identifier>{id}</Identifier>
        </>
      }
      {...(run === undefined
        ? {}
        : {
            lead: (
              <RunState
                state={run.state}
                mark={run.mark}
                receivedAt={run.receivedAt}
              />
            ),
          })}
      actions={<WayBack checkout={checkout} />}
    >
      <Shown asked={held} loading="Loading the run…">
        {shown => (
          <>
            <Goal run={shown} />
            <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="flex min-w-0 flex-col gap-6">
                <RunActs acts={shown.acts} level={shown.level} />
                <RunDocuments checkout={checkout} run={id} />
                <Phases phases={shown.phases} />
              </div>
              <div className="flex min-w-0 flex-col gap-6">
                <Trust
                  checkout={checkout}
                  run={shown}
                  onChecked={held.change}
                />
                <TicketsOfRun tickets={shown.tickets} />
                <Section title="About this run">
                  <dl className="flex flex-col gap-2 text-sm">
                    <Fact name="Kind of work">{shown.loop}</Fact>
                    <Fact name="Received">
                      <When at={shown.receivedAt} />
                    </Fact>
                  </dl>
                </Section>
              </div>
            </div>
          </>
        )}
      </Shown>
    </PageFrame>
  );
}
