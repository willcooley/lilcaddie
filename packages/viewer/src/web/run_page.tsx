/**
 * One run, told from top to bottom: a short name for it, how it stands in
 * one sentence, what it produced and what it looked like, then each phase in order with what was
 * checked there and what was decided there. The raw record sits last,
 * closed, for whoever needs to verify the telling.
 *
 * Everything a reader needs to follow the run is on this page, in ordinary
 * words. Nothing here asks them to know what a ledger, a cursor or a gate
 * evaluation is first; the exact terms are a hover or a click away.
 *
 * Built from Untitled UI components (ui/) and the page kit (kit.tsx), in
 * looprig's theme. The line the phases stand on is this file's own drawing.
 */
import {RUN_STATUS_TONE, type Tone} from '@looprig/shared/theme';
import {ArrowLeft, ArrowRight} from '@untitledui/icons';
import type {ReactElement, ReactNode} from 'react';

import type {
  DecisionView,
  GateState,
  PhaseState,
  PhaseView,
  PromptView,
  RunDetailView,
  RunView,
} from '../api.js';
import {
  PHASE_ICON,
  PHASE_WORDS,
  clockTime,
  fullTime,
  latestInstant,
} from './format.js';
import {History} from './history.js';
import {StateIcon} from './icons.js';
import {
  Act,
  Details,
  Disclosure,
  Empty,
  Notice,
  Page,
  PageHeader,
  Section,
  TONE_TEXT,
  ToneBadge,
} from './kit.js';
import {
  plainCheck,
  plainFailing,
  producedBy,
  runTitle,
  whenWords,
} from './plain.js';
import type {Route} from './route.js';
import {checksOf, count, phaseAt, runSentence, type Check} from './story.js';
import {RunTimeline} from './timeline.js';
import {GATE_MARK, timeIn} from './track.js';
import {Visuals} from './visuals.js';
import {Button, cx} from './ui/index.js';

/** What a phase does once its checks keep failing, as a sentence. */
function fallback(phase: PhaseView): string {
  const failures = phase.retries + 1;
  const after = `If they fail ${count(failures, 'time')}`;
  if (phase.onFail === 'goto') {
    return `${after}, the work goes back to “${phase.goto ?? ''}”.`;
  }
  return phase.onFail === 'abort'
    ? `${after}, the run is ended.`
    : `${after}, a person is asked.`;
}

const SETTLED: Readonly<Record<DecisionView['status'], string>> = {
  applied: 'decided on its own',
  'pending-approval': 'waiting for you',
  approved: 'approved by a person',
  rejected: 'rejected by a person',
};

/** What a phase's state says, as a tone. */
const PHASE_TONE: Readonly<Record<PhaseState, Tone>> = {
  done: 'proceed',
  current: 'proceed',
  waiting: 'caution',
  stopped: 'danger',
  ahead: 'unlit',
};

/** The colour of a check's mark, by what the check found. */
const GATE_TEXT: Readonly<Record<GateState, string>> = {
  pass: 'text-success-primary',
  fail: 'text-error-primary',
  unknown: 'text-quaternary',
};

/**
 * A part of a stop: a small heading, and what belongs under it. Not the
 * kit's `Part`, which heads a set of cards on a page; this one sits inside a
 * phase, under the phase's own heading.
 */
function StopPart({
  label,
  title,
  children,
}: {
  readonly label: string;
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section aria-label={label} className="mt-5 min-w-0">
      <h4 className="text-sm font-semibold text-primary">{title}</h4>
      {children}
    </section>
  );
}

function Stop({
  phase,
  phases,
  index,
  until,
  checks,
  questions,
  prompts,
}: {
  readonly phase: PhaseView;
  /** Every phase of the run, to say a failing check in plain words. */
  readonly phases: readonly PhaseView[];
  readonly index: number;
  readonly until: string;
  /** Each time this phase's checks ran, oldest first. */
  readonly checks: readonly Check[];
  /** The questions the agent raised in this phase. */
  readonly questions: readonly DecisionView[];
  readonly prompts: readonly PromptView[];
}): ReactElement {
  const spent = timeIn(phase, until);
  const reached = phase.state !== 'ahead';
  // Where the run is now, the instructions are what a reader wants first.
  const here =
    phase.state === 'current' ||
    phase.state === 'waiting' ||
    phase.state === 'stopped';
  const tone = PHASE_TONE[phase.state];
  return (
    <li className="relative flex min-w-0 gap-3 pb-8 last:pb-0 sm:gap-4">
      {/* The line a run travels, from each stop down to the next. */}
      {index < phases.length - 1 && (
        <span
          aria-hidden="true"
          className={cx(
            'absolute top-8 bottom-0 left-4 w-0.5 -translate-x-1/2 rounded-full',
            phase.state === 'done' ? 'bg-proceed' : 'bg-rule'
          )}
        />
      )}
      <span
        className={cx(
          'relative z-10 grid size-8 shrink-0 place-items-center rounded-full bg-primary shadow-xs ring-1 ring-secondary',
          TONE_TEXT[tone]
        )}
      >
        <StateIcon name={PHASE_ICON[phase.state]} />
      </span>
      <div className="min-w-0 flex-1">
        <header className="flex min-h-8 flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
          <h3
            className={cx(
              'text-md font-semibold break-words',
              reached ? 'text-primary' : 'text-tertiary'
            )}
          >
            <span className="mr-2 text-quaternary tabular-nums">
              {index + 1}
            </span>
            {phase.title}
          </h3>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tertiary">
            <ToneBadge tone={tone}>
              <strong className="font-medium">
                {PHASE_WORDS[phase.state]}
              </strong>
            </ToneBadge>
            {spent !== null && <span>took {spent}</span>}
            {phase.visits > 1 && <span>entered {phase.visits} times</span>}
          </p>
        </header>

        {phase.instructions !== '' && (
          <Details
            className="mt-3"
            open={here}
            summary={
              <>What the agent {reached ? 'was' : 'will be'} asked to do</>
            }
          >
            <p className="max-w-3xl rounded-lg bg-secondary p-3 text-sm break-words whitespace-pre-wrap text-secondary ring-1 ring-secondary ring-inset sm:p-4">
              {phase.instructions}
            </p>
          </Details>
        )}

        <StopPart
          label="Checks"
          title={
            phase.state === 'done'
              ? 'What had to be true to finish this phase'
              : 'What has to be true to finish this phase'
          }
        >
          {phase.gates.length === 0 ? (
            <p className="mt-1.5 text-sm text-tertiary">
              Nothing is checked. This phase is finished when the agent says so.
            </p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {phase.gates.map(gate => {
                const check = plainCheck(gate.description);
                return (
                  <li
                    key={gate.id}
                    className={cx(
                      'flex min-w-0 gap-2.5 rounded-lg px-3 py-2.5 ring-1 ring-inset',
                      gate.state === 'fail'
                        ? 'bg-error-primary ring-error_subtle'
                        : 'bg-primary ring-secondary'
                    )}
                  >
                    <span
                      className={cx(
                        'w-4 shrink-0 text-center font-bold',
                        GATE_TEXT[gate.state]
                      )}
                      aria-hidden="true"
                    >
                      {GATE_MARK[gate.state]}
                    </span>
                    <div className="min-w-0">
                      <p
                        className="text-sm font-medium break-words text-primary"
                        title={`As the workflow writes it: ${check.written}`}
                      >
                        {check.text}
                      </p>
                      <p
                        className={cx(
                          'mt-0.5 text-sm break-words',
                          gate.state === 'fail'
                            ? 'text-error-primary'
                            : 'text-tertiary'
                        )}
                      >
                        {gate.state === 'unknown'
                          ? 'Not checked yet.'
                          : gate.message === ''
                            ? gate.state === 'pass'
                              ? 'It is.'
                              : 'It is not.'
                            : gate.message.replaceAll('`', '')}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {phase.state !== 'done' && phase.gates.length > 0 && (
            <p className="mt-2 text-sm text-tertiary">{fallback(phase)}</p>
          )}
        </StopPart>

        {checks.length > 0 && (
          <StopPart
            label="What happened each time the checks ran"
            title="What happened each time the checks ran"
          >
            <ol className="mt-2 flex flex-col gap-2">
              {checks.map((check, attempt) => (
                <li
                  key={check.seq}
                  className="flex min-w-0 flex-col gap-x-3 gap-y-0.5 text-sm sm:flex-row"
                >
                  <span className="shrink-0 font-mono text-xs leading-5 text-quaternary tabular-nums">
                    {clockTime(check.at)}
                  </span>
                  <span className="min-w-0 break-words text-secondary">
                    <strong
                      className={cx(
                        'font-semibold',
                        TONE_TEXT[check.passed ? 'proceed' : 'danger']
                      )}
                    >
                      Attempt {attempt + 1} {check.passed ? 'passed' : 'failed'}
                      .
                    </strong>{' '}
                    {check.failing.length > 0 &&
                      `Not yet true: ${check.failing
                        .map(id => plainFailing(phases, check.phase, id))
                        .join('; ')}. `}
                    {check.outcome}
                  </span>
                </li>
              ))}
            </ol>
          </StopPart>
        )}

        {questions.length > 0 && (
          <StopPart
            label="Questions the agent raised"
            title="Questions the agent raised here"
          >
            <ul className="mt-2 flex flex-col gap-2">
              {questions.map(decision => (
                <li
                  key={decision.id}
                  className={cx(
                    'flex min-w-0 flex-col gap-1.5 rounded-lg p-3 text-sm ring-1 ring-inset',
                    decision.status === 'pending-approval'
                      ? 'bg-warning-primary ring-caution/30'
                      : 'bg-primary ring-secondary'
                  )}
                >
                  <p className="font-medium break-words text-primary">
                    {decision.question}
                  </p>
                  <p className="break-words text-secondary">
                    It chose{' '}
                    <strong className="font-semibold text-primary">
                      {decision.chosen}
                    </strong>
                    , {SETTLED[decision.status]}
                    {decision.rationale !== '' && `: ${decision.rationale}`}
                  </p>
                  {decision.status === 'pending-approval' && (
                    <div className="mt-1 flex flex-col gap-2 text-secondary">
                      <Act
                        lead="To accept its choice:"
                        command={`looprig approve ${decision.id}`}
                      />
                      <Act
                        lead="To refuse it:"
                        command={`looprig reject ${decision.id}`}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </StopPart>
        )}

        {prompts.length > 0 && (
          <StopPart
            label="What a person typed"
            title="What a person typed during this phase"
          >
            <ul className="mt-2 flex flex-col gap-2">
              {prompts.map(prompt => (
                <li
                  key={prompt.id}
                  className="flex min-w-0 flex-col gap-x-3 gap-y-0.5 text-sm sm:flex-row"
                >
                  <span className="shrink-0 font-mono text-xs leading-5 text-quaternary tabular-nums">
                    {clockTime(prompt.createdAt)}
                  </span>
                  <span className="min-w-0 break-words whitespace-pre-wrap text-secondary">
                    {prompt.text}
                  </span>
                </li>
              ))}
            </ul>
          </StopPart>
        )}
      </div>
    </li>
  );
}

export interface RunPageProps {
  /** The run, or undefined when the address names one this project lacks. */
  readonly run: RunView | undefined;
  /** Every run, most recently started first: for stepping to the next one. */
  readonly runs: readonly RunView[];
  readonly detail: RunDetailView | null;
  /** The server's clock, for calling a day today or yesterday. */
  readonly now: string;
  readonly go: (route: Route) => void;
}

/** One way to another run, at the foot of the page. */
const PAGER_LINK =
  'flex min-h-11 min-w-0 cursor-pointer flex-col rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary transition duration-100 hover:ring-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

/** The page for one run. */
export function RunPage({
  run,
  runs,
  detail,
  now,
  go,
}: RunPageProps): ReactElement {
  if (run === undefined) {
    return (
      <Page>
        <Section>
          <Empty title="There is no run with that id in this project.">
            <Button
              color="link-color"
              size="md"
              onPress={() => {
                go({page: 'runs', run: null});
              }}
            >
              See every run
            </Button>
          </Empty>
        </Section>
      </Page>
    );
  }
  const phases = run.phases ?? [];
  const until = latestInstant(run);
  const tone = RUN_STATUS_TONE[run.status] ?? 'unlit';
  const decisions = detail?.decisions ?? [];
  const prompts = detail?.prompts ?? [];
  const checks = checksOf(detail?.events ?? []);
  const held = run.status === 'escalated' || run.status === 'paused';
  const title = runTitle(run.goal, run.loop);
  const produced = producedBy(phases);
  const at = runs.findIndex(found => found.id === run.id);
  const newer = at > 0 ? runs[at - 1] : undefined;
  const older = at >= 0 ? runs[at + 1] : undefined;
  return (
    <Page>
      <PageHeader
        eyebrow={
          <span className="font-normal text-tertiary">
            A run of the{' '}
            <Button
              color="link-color"
              size="md"
              className="align-baseline"
              onPress={() => {
                go({page: 'workflows', workflow: run.loop, run: null});
              }}
            >
              {run.loop}
            </Button>{' '}
            workflow, started {whenWords(run.startedAt, now)}
            {run.harness !== null && ` from ${run.harness}`}
          </span>
        }
        title={title}
        lead={
          <span className="flex items-start gap-2 font-medium text-secondary">
            <span className={cx('mt-1 shrink-0', TONE_TEXT[tone])}>
              <StateIcon
                name={
                  held
                    ? 'waiting'
                    : run.status === 'active'
                      ? 'running'
                      : run.status === 'completed'
                        ? 'done'
                        : 'stopped'
                }
              />
            </span>
            <span className="min-w-0 break-words">{runSentence(run)}</span>
          </span>
        }
      >
        {held && (
          <Notice tone="caution">
            <div className="flex min-w-0 flex-col gap-2">
              <p>
                <strong className="font-semibold text-primary">
                  This is waiting on you.
                </strong>{' '}
                Read what failed below, then, in a terminal:
              </p>
              <Act
                lead="To let it continue:"
                command={`looprig approve ${run.id}`}
              />
              <Act lead="To end it:" command={`looprig abort ${run.id}`} />
            </div>
          </Notice>
        )}
        {run.loopChanged && (
          <Notice tone="caution">
            This workflow was edited after the run started. The phases below are
            the workflow as it is now.
          </Notice>
        )}
        {run.goal !== null && run.goal.trim() !== title && (
          <Details summary="The goal it was given, in full">
            <p className="max-w-3xl text-md break-words whitespace-pre-wrap text-secondary">
              {run.goal}
            </p>
          </Details>
        )}
      </PageHeader>

      {produced.length > 0 && (
        <Section title="What it produced">
          <dl className="flex flex-col divide-y divide-secondary">
            {produced.map(item => (
              <div
                key={`${item.kind}:${item.name}`}
                className="grid min-w-0 gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4"
              >
                <dt className="text-sm font-semibold break-words text-primary">
                  {item.kind === 'report'
                    ? `Report (${item.name})`
                    : item.name.charAt(0).toUpperCase() + item.name.slice(1)}
                </dt>
                <dd className="min-w-0 text-md break-words text-secondary">
                  {item.kind === 'report' ? (
                    <>
                      Written to{' '}
                      <code className="rounded-md bg-tertiary px-1.5 py-0.5 text-[0.88em] break-all text-primary">
                        {item.text}
                      </code>
                      , from the record of this run.
                    </>
                  ) : (
                    item.text.replaceAll('`', '')
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      {detail !== null && <Visuals runId={run.id} visuals={detail.visuals} />}

      <Section
        title="What happened, step by step"
        description="Each phase has to pass its checks before the next can start"
      >
        {run.phases === null ? (
          <Empty
            title={`“${run.loop}” is no longer defined in this project, so its phases cannot be listed.`}
          >
            The record below is still complete.
          </Empty>
        ) : (
          <ol className="flex min-w-0 flex-col">
            {phases.map((phase, index) => (
              <Stop
                key={phase.id}
                phase={phase}
                phases={phases}
                index={index}
                until={until}
                checks={checks.filter(check => check.phase === phase.id)}
                questions={decisions.filter(
                  decision => decision.phase === phase.id
                )}
                prompts={prompts.filter(
                  prompt => phaseAt(phases, prompt.createdAt) === phase.id
                )}
              />
            ))}
          </ol>
        )}
      </Section>

      {detail !== null && detail.tokens.length > 0 && (
        <RunTimeline run={run} detail={detail} />
      )}

      <Disclosure
        summary={
          <span className="flex min-w-0 flex-col gap-0.5">
            <span>The record behind this page</span>
            <span className="text-sm font-normal text-tertiary">
              Every entry looprig wrote down for this run, and every tool call,
              exactly as recorded. Open it to check anything said above.
            </span>
          </span>
        }
      >
        <p className="flex flex-wrap gap-x-5 gap-y-1 border-b border-secondary px-4 py-3 text-sm text-tertiary sm:px-6">
          <span className="min-w-0">
            Run id{' '}
            <code className="font-mono break-all text-secondary">{run.id}</code>
          </span>
          <span>Started {fullTime(run.startedAt)}</span>
          {run.endedAt !== null && <span>Ended {fullTime(run.endedAt)}</span>}
        </p>
        <History detail={detail} />
      </Disclosure>

      {(older !== undefined || newer !== undefined) && (
        <nav aria-label="Other runs" className="grid gap-3 sm:grid-cols-2">
          {older !== undefined ? (
            <button
              type="button"
              className={cx(PAGER_LINK, 'items-start text-left')}
              onClick={() => {
                go({page: 'runs', run: older.id});
              }}
            >
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-tertiary">
                <ArrowLeft className="size-3.5" aria-hidden />
                The run before this one
              </span>
              <span className="mt-1 max-w-full font-semibold break-words text-primary">
                {runTitle(older.goal, older.loop)}
              </span>
            </button>
          ) : (
            <span className="hidden sm:block" />
          )}
          {newer !== undefined && (
            <button
              type="button"
              className={cx(PAGER_LINK, 'items-end text-right')}
              onClick={() => {
                go({page: 'runs', run: newer.id});
              }}
            >
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-tertiary">
                The run after this one
                <ArrowRight className="size-3.5" aria-hidden />
              </span>
              <span className="mt-1 max-w-full font-semibold break-words text-primary">
                {runTitle(newer.goal, newer.loop)}
              </span>
            </button>
          )}
        </nav>
      )}
    </Page>
  );
}
