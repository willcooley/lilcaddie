import {
  StateIcon,
  Details,
  Disclosure,
  Empty,
  Notice,
  Page,
  PageHeader,
  Section,
  TONE_TEXT,
  ToneBadge,
  Button,
  cx,
} from '@lilcaddie/ui';
import {RUN_STATUS_TONE, type Tone} from '@lilcaddie/shared/theme';
import {ArrowLeftIcon, ArrowRightIcon} from 'lucide-react';
import type {ReactElement, ReactNode} from 'react';

import type {
  DecisionView,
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
import {Documents, SystemDesign} from './documents.js';
import {History} from './history.js';
import {Act} from './kit.js';
import {
  plainCheck,
  plainFailing,
  producedBy,
  runTitle,
  whenWords,
} from './plain.js';
import type {Route} from './route.js';
import {checksOf, count, phaseAt, runSentence, type Check} from './story.js';
import {RunGraph} from './run_graph.js';
import {RunTimeline} from './timeline.js';
import {GATE_MARK, GATE_TEXT, GATE_WORDS} from './gate_look.js';
import {timeIn} from './track.js';
import {Visuals} from './visuals.js';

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

const PHASE_TONE: Readonly<Record<PhaseState, Tone>> = {
  done: 'proceed',
  current: 'proceed',
  waiting: 'caution',
  stopped: 'danger',
  ahead: 'unlit',
};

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
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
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
  readonly phases: readonly PhaseView[];
  readonly index: number;
  readonly until: string;
  readonly checks: readonly Check[];
  readonly questions: readonly DecisionView[];
  readonly prompts: readonly PromptView[];
}): ReactElement {
  const spent = timeIn(phase, until);
  const reached = phase.state !== 'ahead';
  const here =
    phase.state === 'current' ||
    phase.state === 'waiting' ||
    phase.state === 'stopped';
  const tone = PHASE_TONE[phase.state];
  return (
    <li className="relative flex min-w-0 gap-3 pb-8 last:pb-0 sm:gap-4">
      {}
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
          'relative z-10 grid size-8 shrink-0 place-items-center rounded-full bg-card shadow-xs ring-1 ring-border',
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
              reached ? 'text-foreground' : 'text-muted-foreground'
            )}
          >
            <span className="mr-2 text-muted-foreground tabular-nums">
              {index + 1}
            </span>
            {phase.title}
          </h3>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <ToneBadge tone={tone}>
              <strong className="font-medium">
                {PHASE_WORDS[phase.state]}
              </strong>
            </ToneBadge>
            {spent !== null && <span>took {spent}</span>}
            {phase.visits.length > 1 && (
              <span>entered {phase.visits.length} times</span>
            )}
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
            <p className="max-w-3xl rounded-lg bg-background p-3 text-sm break-words whitespace-pre-wrap text-secondary-foreground ring-1 ring-border ring-inset sm:p-4">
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
            <p className="mt-1.5 text-sm text-muted-foreground">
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
                        ? 'bg-destructive/8 ring-destructive/45'
                        : 'bg-card ring-border'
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
                        className="text-sm font-medium break-words text-foreground"
                        title={`As the workflow writes it: ${check.written}`}
                      >
                        {check.text}
                      </p>
                      <p
                        className={cx(
                          'mt-0.5 text-sm break-words',
                          gate.state === 'fail'
                            ? 'text-destructive'
                            : 'text-muted-foreground'
                        )}
                      >
                        {(gate.state === 'observed' ||
                          gate.state === 'unjudged') &&
                          `${GATE_WORDS[gate.state]}. `}
                        {gate.state === 'unknown'
                          ? `${GATE_WORDS.unknown}.`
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
            <p className="mt-2 text-sm text-muted-foreground">
              {fallback(phase)}
            </p>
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
                  <span className="shrink-0 font-mono text-xs leading-5 text-muted-foreground tabular-nums">
                    {clockTime(check.at)}
                  </span>
                  <span className="min-w-0 break-words text-secondary-foreground">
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
                      ? 'bg-caution/8 ring-caution/30'
                      : 'bg-card ring-border'
                  )}
                >
                  <p className="font-medium break-words text-foreground">
                    {decision.question}
                  </p>
                  <p className="break-words text-secondary-foreground">
                    It chose{' '}
                    <strong className="font-semibold text-foreground">
                      {decision.chosen}
                    </strong>
                    , {SETTLED[decision.status]}
                    {decision.rationale !== '' && `: ${decision.rationale}`}
                  </p>
                  {decision.status === 'pending-approval' && (
                    <div className="mt-1 flex flex-col gap-2 text-secondary-foreground">
                      <Act
                        lead="To accept its choice:"
                        command={`lilcaddie approve ${decision.id}`}
                      />
                      <Act
                        lead="To refuse it:"
                        command={`lilcaddie reject ${decision.id}`}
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
                  <span className="shrink-0 font-mono text-xs leading-5 text-muted-foreground tabular-nums">
                    {clockTime(prompt.createdAt)}
                  </span>
                  <span className="min-w-0 break-words whitespace-pre-wrap text-secondary-foreground">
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
  readonly run: RunView | undefined;
  readonly runs: readonly RunView[];
  readonly detail: RunDetailView | null;
  readonly now: string;
  readonly go: (route: Route) => void;
}

const PAGER_LINK =
  'flex min-h-11 min-w-0 cursor-pointer flex-col rounded-xl bg-card p-4 shadow-xs ring-1 ring-border transition duration-100 hover:ring-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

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
              variant="link"
              onClick={() => {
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
          <span className="font-normal text-muted-foreground">
            A run of the{' '}
            <Button
              variant="link"
              className="align-baseline"
              onClick={() => {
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
          <span className="flex items-start gap-2 font-medium text-secondary-foreground">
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
                <strong className="font-semibold text-foreground">
                  This is waiting on you.
                </strong>{' '}
                Read what failed below, then, in a terminal:
              </p>
              <Act
                lead="To let it continue:"
                command={`lilcaddie approve ${run.id}`}
              />
              <Act lead="To end it:" command={`lilcaddie abort ${run.id}`} />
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
            <p className="max-w-3xl text-md break-words whitespace-pre-wrap text-secondary-foreground">
              {run.goal}
            </p>
          </Details>
        )}
      </PageHeader>

      {produced.length > 0 && (
        <Section title="What it produced">
          <dl className="flex flex-col divide-y divide-border">
            {produced.map(item => (
              <div
                key={`${item.kind}:${item.name}`}
                className="grid min-w-0 gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4"
              >
                <dt className="text-sm font-semibold break-words text-foreground">
                  {item.kind === 'report'
                    ? `Report (${item.name})`
                    : item.name.charAt(0).toUpperCase() + item.name.slice(1)}
                </dt>
                <dd className="min-w-0 text-md break-words text-secondary-foreground">
                  {item.kind === 'report' ? (
                    <>
                      Written to{' '}
                      <code className="rounded-md bg-secondary px-1.5 py-0.5 text-[0.88em] break-all text-foreground">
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

      {detail !== null && (
        <SystemDesign runId={run.id} documents={detail.documents} />
      )}

      {detail !== null && (
        <Documents runId={run.id} documents={detail.documents} />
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

      {detail !== null && <RunGraph graph={detail.graph} live={run.live} />}

      {detail !== null && detail.tokens.length > 0 && (
        <RunTimeline run={run} detail={detail} />
      )}

      <Disclosure
        summary={
          <span className="flex min-w-0 flex-col gap-0.5">
            <span>The record behind this page</span>
            <span className="text-sm font-normal text-muted-foreground">
              Every entry lilcaddie wrote down for this run, and every tool
              call, exactly as recorded. Open it to check anything said above.
            </span>
          </span>
        }
      >
        <p className="flex flex-wrap gap-x-5 gap-y-1 border-b border-border px-4 py-3 text-sm text-muted-foreground sm:px-6">
          <span className="min-w-0">
            Run id{' '}
            <code className="font-mono break-all text-secondary-foreground">
              {run.id}
            </code>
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
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                <ArrowLeftIcon className="size-3.5" aria-hidden />
                The run before this one
              </span>
              <span className="mt-1 max-w-full font-semibold break-words text-foreground">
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
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                The run after this one
                <ArrowRightIcon className="size-3.5" aria-hidden />
              </span>
              <span className="mt-1 max-w-full font-semibold break-words text-foreground">
                {runTitle(newer.goal, newer.loop)}
              </span>
            </button>
          )}
        </nav>
      )}
    </Page>
  );
}
