/**
 * One run, told from top to bottom: what it set out to do, how it stands in
 * one sentence, then each phase in order with what was checked there and
 * what was decided there. The raw record sits last, closed, for whoever
 * needs to verify the telling.
 *
 * Everything a reader needs to follow the run is on this page. Nothing here
 * asks them to know what a ledger, a cursor or a gate evaluation is first.
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import type {ReactElement} from 'react';

import type {
  DecisionView,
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
import {Command} from './pages.js';
import type {Route} from './route.js';
import {checksOf, count, phaseAt, runSentence, type Check} from './story.js';
import {RunTimeline} from './timeline.js';
import {GATE_MARK, timeIn} from './track.js';

/** What a phase does once its checks keep failing, as a sentence. */
function fallback(phase: PhaseView): string {
  const failures = phase.retries + 1;
  const after = `After ${count(failures, 'failed check')}`;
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

function Stop({
  phase,
  index,
  until,
  checks,
  questions,
  prompts,
}: {
  readonly phase: PhaseView;
  readonly index: number;
  readonly until: string;
  /** Each time this phase's gates were checked, oldest first. */
  readonly checks: readonly Check[];
  /** The questions the agent raised in this phase. */
  readonly questions: readonly DecisionView[];
  readonly prompts: readonly PromptView[];
}): ReactElement {
  const spent = timeIn(phase, until);
  const reached = phase.state !== 'ahead';
  return (
    <li className={`stop is-${phase.state}`}>
      <span className="stop-mark">
        <StateIcon name={PHASE_ICON[phase.state]} />
      </span>
      <div className="stop-body">
        <header className="stop-head">
          <h3>
            <span className="stop-number">{index + 1}</span>
            {phase.title}
          </h3>
          <p className="stop-state">
            <strong>{PHASE_WORDS[phase.state]}</strong>
            {spent !== null && <span>{spent}</span>}
            {phase.visits > 1 && <span>entered {phase.visits} times</span>}
          </p>
        </header>

        {phase.instructions !== '' && (
          <details className="stop-told">
            <summary>What the agent was asked to do</summary>
            <p className="instructions">{phase.instructions}</p>
          </details>
        )}

        <section aria-label="Checks">
          <h4>
            {reached
              ? 'What had to be true to leave this phase'
              : 'What will have to be true to leave this phase'}
          </h4>
          {phase.gates.length === 0 ? (
            <p className="quiet">
              Nothing is checked. This phase passes when the agent says so.
            </p>
          ) : (
            <ul className="gate-list">
              {phase.gates.map(gate => (
                <li key={gate.id} className={`gate is-${gate.state}`}>
                  <span className="mark" aria-hidden="true">
                    {GATE_MARK[gate.state]}
                  </span>
                  <div>
                    <p className="gate-what">{gate.description}</p>
                    <p className="gate-said">
                      {gate.state === 'unknown'
                        ? 'Not checked yet.'
                        : gate.message === ''
                          ? gate.state === 'pass'
                            ? 'Passed.'
                            : 'Failed.'
                          : gate.message}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {phase.state !== 'done' && phase.gates.length > 0 && (
            <p className="quiet stop-rule">{fallback(phase)}</p>
          )}
        </section>

        {checks.length > 0 && (
          <section aria-label="What happened after each check">
            <h4>What happened each time the checks ran</h4>
            <ol className="stop-log">
              {checks.map((check, attempt) => (
                <li
                  key={check.seq}
                  className={check.passed ? 'tone-proceed' : 'tone-danger'}
                >
                  <span className="quiet">{clockTime(check.at)}</span>
                  <span>
                    <strong className="stop-verdict">
                      Check {attempt + 1}: {check.passed ? 'passed' : 'failed'}.
                    </strong>{' '}
                    {check.failing.length > 0 &&
                      `Failing: ${check.failing.join(', ')}. `}
                    {check.outcome}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {questions.length > 0 && (
          <section aria-label="Questions the agent raised">
            <h4>Questions the agent raised here</h4>
            <ul className="stop-questions">
              {questions.map(decision => (
                <li
                  key={decision.id}
                  className={
                    decision.status === 'pending-approval'
                      ? 'tone-caution'
                      : undefined
                  }
                >
                  <p className="stop-question">{decision.question}</p>
                  <p>
                    It chose <strong>{decision.chosen}</strong>,{' '}
                    {SETTLED[decision.status]}
                    {decision.rationale !== '' && `: ${decision.rationale}`}
                  </p>
                  {decision.status === 'pending-approval' && (
                    <p className="stop-act">
                      <Command text={`looprig approve ${decision.id}`} />
                      <Command text={`looprig reject ${decision.id}`} />
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {prompts.length > 0 && (
          <section aria-label="What a person typed">
            <h4>What a person typed during this phase</h4>
            <ul className="stop-prompts">
              {prompts.map(prompt => (
                <li key={prompt.id}>
                  <span className="quiet">{clockTime(prompt.createdAt)}</span>
                  <span className="prompt-text">{prompt.text}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </li>
  );
}

export interface RunPageProps {
  /** The run, or undefined when the address names one this project lacks. */
  readonly run: RunView | undefined;
  readonly detail: RunDetailView | null;
  readonly go: (route: Route) => void;
}

/** The page for one run. */
export function RunPage({run, detail, go}: RunPageProps): ReactElement {
  if (run === undefined) {
    return (
      <main className="list-page">
        <p className="empty">
          There is no run with that id in this project.{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              go({page: 'runs', run: null});
            }}
          >
            See every run
          </button>
        </p>
      </main>
    );
  }
  const phases = run.phases ?? [];
  const until = latestInstant(run);
  const tone = `tone-${RUN_STATUS_TONE[run.status] ?? 'unlit'}`;
  const decisions = detail?.decisions ?? [];
  const prompts = detail?.prompts ?? [];
  const checks = checksOf(detail?.events ?? []);
  const held = run.status === 'escalated' || run.status === 'paused';
  return (
    <main className="list-page run-page">
      <header className="card run-head">
        <p className="run-kind">
          A run of{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              go({page: 'workflows', workflow: run.loop, run: null});
            }}
          >
            {run.loop}
          </button>
        </p>
        <h1>{run.goal ?? 'No goal was given for this run.'}</h1>
        <p className={`run-sentence ${tone}`}>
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
          {runSentence(run)}
        </p>
        {held && (
          <p className="run-act">
            To let it continue, in a terminal:{' '}
            <Command text={`looprig approve ${run.id}`} /> or end it with{' '}
            <Command text={`looprig abort ${run.id}`} />
          </p>
        )}
        {run.loopChanged && (
          <p className="notice tone-caution">
            This workflow was edited after the run started. The phases below are
            the workflow as it is now.
          </p>
        )}
        <p className="head-meta">
          <span>Started {fullTime(run.startedAt)}</span>
          {run.endedAt !== null && <span>Ended {fullTime(run.endedAt)}</span>}
          {run.harness !== null && <span>Driven from {run.harness}</span>}
          <span>
            Run id <code>{run.id}</code>
          </span>
        </p>
      </header>

      <section
        className="card story"
        aria-label="What happened, phase by phase"
      >
        <header className="card-head">
          <h2>What happened, phase by phase</h2>
        </header>
        {run.phases === null ? (
          <p className="card-empty">
            “{run.loop}” is no longer defined in this project, so its phases
            cannot be listed. The record below is still complete.
          </p>
        ) : (
          <ol className="stops">
            {phases.map((phase, index) => (
              <Stop
                key={phase.id}
                phase={phase}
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
      </section>

      {detail !== null && detail.tokens.length > 0 && (
        <RunTimeline run={run} detail={detail} />
      )}

      <details className="audit">
        <summary>
          <span className="audit-title">The record behind this page</span>
          <span className="quiet">
            Every event looprig wrote to its ledger for this run, and every tool
            call, as recorded.
          </span>
        </summary>
        <History detail={detail} />
      </details>
    </main>
  );
}
