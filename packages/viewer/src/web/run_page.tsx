/**
 * One run, told from top to bottom: a short name for it, how it stands in
 * one sentence, what it produced, then each phase in order with what was
 * checked there and what was decided there. The raw record sits last,
 * closed, for whoever needs to verify the telling.
 *
 * Everything a reader needs to follow the run is on this page, in ordinary
 * words. Nothing here asks them to know what a ledger, a cursor or a gate
 * evaluation is first; the exact terms are a hover or a click away.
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
import {Command} from './command.js';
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
            {spent !== null && <span>took {spent}</span>}
            {phase.visits > 1 && <span>entered {phase.visits} times</span>}
          </p>
        </header>

        {phase.instructions !== '' && (
          <details className="stop-told" open={here}>
            <summary>
              What the agent {reached ? 'was' : 'will be'} asked to do
            </summary>
            <p className="instructions">{phase.instructions}</p>
          </details>
        )}

        <section aria-label="Checks">
          <h4>
            {phase.state === 'done'
              ? 'What had to be true to finish this phase'
              : 'What has to be true to finish this phase'}
          </h4>
          {phase.gates.length === 0 ? (
            <p className="quiet">
              Nothing is checked. This phase is finished when the agent says so.
            </p>
          ) : (
            <ul className="gate-list">
              {phase.gates.map(gate => {
                const check = plainCheck(gate.description);
                return (
                  <li key={gate.id} className={`gate is-${gate.state}`}>
                    <span className="mark" aria-hidden="true">
                      {GATE_MARK[gate.state]}
                    </span>
                    <div>
                      <p
                        className="gate-what"
                        title={`As the workflow writes it: ${check.written}`}
                      >
                        {check.text}
                      </p>
                      <p className="gate-said">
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
            <p className="quiet stop-rule">{fallback(phase)}</p>
          )}
        </section>

        {checks.length > 0 && (
          <section aria-label="What happened each time the checks ran">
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
                      To accept its choice:{' '}
                      <Command text={`looprig approve ${decision.id}`} />
                      To refuse it:{' '}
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
  /** Every run, most recently started first: for stepping to the next one. */
  readonly runs: readonly RunView[];
  readonly detail: RunDetailView | null;
  /** The server's clock, for calling a day today or yesterday. */
  readonly now: string;
  readonly go: (route: Route) => void;
}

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
  const title = runTitle(run.goal, run.loop);
  const produced = producedBy(phases);
  const at = runs.findIndex(found => found.id === run.id);
  const newer = at > 0 ? runs[at - 1] : undefined;
  const older = at >= 0 ? runs[at + 1] : undefined;
  return (
    <main className="list-page run-page">
      <header className="card run-head">
        <p className="run-kind">
          A run of the{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              go({page: 'workflows', workflow: run.loop, run: null});
            }}
          >
            {run.loop}
          </button>{' '}
          workflow, started {whenWords(run.startedAt, now)}
          {run.harness !== null && ` from ${run.harness}`}
        </p>
        <h1>{title}</h1>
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
          <div className="run-act">
            <p>
              <strong>This is waiting on you.</strong> Read what failed below,
              then, in a terminal:
            </p>
            <p>
              To let it continue: <Command text={`looprig approve ${run.id}`} />
            </p>
            <p>
              To end it: <Command text={`looprig abort ${run.id}`} />
            </p>
          </div>
        )}
        {run.loopChanged && (
          <p className="notice tone-caution">
            This workflow was edited after the run started. The phases below are
            the workflow as it is now.
          </p>
        )}
        {run.goal !== null && run.goal.trim() !== title && (
          <details className="run-goal">
            <summary>The goal it was given, in full</summary>
            <p>{run.goal}</p>
          </details>
        )}
      </header>

      {produced.length > 0 && (
        <section className="card produced" aria-label="What it produced">
          <header className="card-head">
            <h2>What it produced</h2>
          </header>
          <dl>
            {produced.map(item => (
              <div key={`${item.kind}:${item.name}`}>
                <dt>
                  {item.kind === 'report'
                    ? `Report (${item.name})`
                    : item.name.charAt(0).toUpperCase() + item.name.slice(1)}
                </dt>
                <dd>
                  {item.kind === 'report' ? (
                    <>
                      Written to <code>{item.text}</code>, from the record of
                      this run.
                    </>
                  ) : (
                    item.text.replaceAll('`', '')
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section className="card story" aria-label="What happened, step by step">
        <header className="card-head">
          <h2>What happened, step by step</h2>
          <div className="card-aside">
            Each phase has to pass its checks before the next can start
          </div>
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
      </section>

      {detail !== null && detail.tokens.length > 0 && (
        <RunTimeline run={run} detail={detail} />
      )}

      <details className="audit">
        <summary>
          <span className="audit-title">The record behind this page</span>
          <span className="quiet">
            Every entry looprig wrote down for this run, and every tool call,
            exactly as recorded. Open it to check anything said above.
          </span>
        </summary>
        <p className="head-meta audit-meta">
          <span>
            Run id <code>{run.id}</code>
          </span>
          <span>Started {fullTime(run.startedAt)}</span>
          {run.endedAt !== null && <span>Ended {fullTime(run.endedAt)}</span>}
        </p>
        <History detail={detail} />
      </details>

      <nav className="pager" aria-label="Other runs">
        {older !== undefined && (
          <button
            type="button"
            className="pager-link"
            onClick={() => {
              go({page: 'runs', run: older.id});
            }}
          >
            <span className="quiet">The run before this one</span>
            {runTitle(older.goal, older.loop)}
          </button>
        )}
        {newer !== undefined && (
          <button
            type="button"
            className="pager-link is-next"
            onClick={() => {
              go({page: 'runs', run: newer.id});
            }}
          >
            <span className="quiet">The run after this one</span>
            {runTitle(newer.goal, newer.loop)}
          </button>
        )}
      </nav>
    </main>
  );
}
