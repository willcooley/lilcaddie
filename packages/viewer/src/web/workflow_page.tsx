/**
 * The workflows page: every workflow on the left, searchable and filterable;
 * the selected one in the middle, as a column of cards; and one phase opened
 * on the right.
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import {useEffect, useState, type ReactElement, type RefObject} from 'react';

import type {PhaseView, RunDetailView, RunView} from '../api.js';
import {
  PHASE_ICON,
  PHASE_WORDS,
  between,
  duration,
  fullTime,
  latestInstant,
  whereabouts,
} from './format.js';
import {History} from './history.js';
import {CloseIcon, SearchIcon, StateIcon} from './icons.js';
import {Card, Steps} from './overview.js';
import {RunTimeline, shortTokens} from './timeline.js';
import {GATE_MARK, Track, timeIn} from './track.js';
import {
  STANDINGS,
  STANDING_ICON,
  STANDING_TONE,
  STANDING_WORDS,
  type Standing,
  type WorkflowEntry,
} from './workflows.js';

/** The colour of a run's status, from the theme the command line shares. */
function toneOf(status: string): string {
  return `tone-${RUN_STATUS_TONE[status] ?? 'unlit'}`;
}

function WorkflowRow({
  entry,
  selected,
  onSelect,
}: {
  readonly entry: WorkflowEntry;
  readonly selected: boolean;
  readonly onSelect: (workflow: string) => void;
}): ReactElement {
  const {workflow, latest, standing} = entry;
  return (
    <li>
      <button
        type="button"
        className={selected ? 'workflow is-on' : 'workflow'}
        aria-current={selected}
        onClick={() => {
          onSelect(workflow.name);
        }}
      >
        <span className={`tone-${STANDING_TONE[standing]}`}>
          <StateIcon name={STANDING_ICON[standing]} />
        </span>
        <span className="workflow-name">{workflow.name}</span>
        <span className="workflow-runs">
          {entry.runs.length === 0
            ? ''
            : `${entry.runs.length} run${entry.runs.length === 1 ? '' : 's'}`}
        </span>
        <span className="workflow-note">
          {latest === undefined
            ? workflow.description || 'No description.'
            : (latest.goal ?? whereabouts(latest))}
        </span>
        {latest !== undefined && <Steps run={latest} />}
      </button>
    </li>
  );
}

function Inspector({
  phase,
  until,
  onClose,
}: {
  readonly phase: PhaseView;
  readonly until: string | null;
  readonly onClose: () => void;
}): ReactElement {
  const failures = phase.retries + 1;
  const spent = timeIn(phase, until);
  return (
    <aside className="inspector" aria-label={`Phase ${phase.title}`}>
      <header className="inspector-head">
        <span className={`phase-badge is-${phase.state}`}>
          <StateIcon name={PHASE_ICON[phase.state]} />
          {PHASE_WORDS[phase.state]}
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label="Close phase details"
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </header>
      <h2>{phase.title}</h2>
      {(spent !== null || phase.visits > 1) && (
        <p className="inspector-meta">
          {spent !== null && <span>{spent} here</span>}
          {phase.visits > 1 && <span>entered {phase.visits} times</span>}
        </p>
      )}
      {phase.instructions !== '' && (
        <section>
          <h3>Instructions</h3>
          <p className="instructions">{phase.instructions}</p>
        </section>
      )}
      <section>
        <h3>Gates</h3>
        {phase.gates.length === 0 ? (
          <p className="quiet">
            None. This phase passes when the agent says so.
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
                      ? 'Not evaluated yet.'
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
      </section>
      <section>
        <h3>If it keeps failing</h3>
        <p className="quiet">
          {phase.onFail === 'goto'
            ? `After ${failures} failed checks, the work goes back to “${phase.goto ?? ''}”.`
            : phase.onFail === 'abort'
              ? `After ${failures} failed checks, the run is ended.`
              : `After ${failures} failed checks, a person is asked.`}
        </p>
      </section>
    </aside>
  );
}

function RunFacts({run}: {readonly run: RunView}): ReactElement {
  const phases = run.phases ?? [];
  const passed = phases.filter(phase => phase.state === 'done').length;
  const gates = phases.flatMap(phase => phase.gates);
  const facts: ReadonlyArray<readonly [string, string]> = [
    [
      'Progress',
      phases.length === 0 ? '—' : `${passed} of ${phases.length} phases`,
    ],
    [
      'Gates passed',
      gates.length === 0
        ? '—'
        : `${gates.filter(gate => gate.state === 'pass').length} of ${gates.length}`,
    ],
    ['Elapsed', duration(between(run.startedAt, latestInstant(run)))],
    ['Tokens', run.tokens === null ? '—' : shortTokens(run.tokens)],
    [
      'Questions',
      run.questionsWaiting > 0
        ? `${run.questions} · ${run.questionsWaiting} waiting`
        : `${run.questions}`,
    ],
    ['Checks', `${run.iteration}`],
  ];
  return (
    <dl className="facts">
      {facts.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function WorkflowPane({
  entry,
  run,
  detail,
  onSelectRun,
  onOpenRun,
}: {
  readonly entry: WorkflowEntry;
  readonly run: RunView | null;
  readonly detail: RunDetailView | null;
  readonly onSelectRun: (run: string) => void;
  readonly onOpenRun: (run: string) => void;
}): ReactElement {
  const {workflow, runs} = entry;
  const [selectedPhase, setSelectedPhase] = useState<string | null>(null);
  // What is drawn: the selected run's progress, or the bare definition.
  const phases = run === null ? workflow.phases : run.phases;
  const until = run === null ? null : latestInstant(run);
  const phase = phases?.find(candidate => candidate.id === selectedPhase);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSelectedPhase(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <>
      <main className="main">
        <section className="card head">
          <div className="head-title">
            <h1>{workflow.name}</h1>
            {run !== null && (
              <span className={`chip ${toneOf(run.status)}`}>{run.status}</span>
            )}
            {run !== null && (
              <label className="run-picker">
                <span>Run</span>
                <select
                  value={run.id}
                  onChange={event => {
                    onSelectRun(event.target.value);
                  }}
                >
                  {runs.map(candidate => (
                    <option key={candidate.id} value={candidate.id}>
                      {fullTime(candidate.startedAt)} · {candidate.status}
                      {candidate.goal === null ? '' : ` · ${candidate.goal}`}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <p className="head-note">
            {run === null
              ? workflow.description || 'No description.'
              : (run.goal ?? 'No goal was given for this run.')}
          </p>
          {run !== null && (
            <p className="head-meta">
              <code>{run.id}</code>
              <span>Started {fullTime(run.startedAt)}</span>
              {run.harness !== null && <span>From {run.harness}</span>}
              <button
                type="button"
                className="link card-link"
                onClick={() => {
                  onOpenRun(run.id);
                }}
              >
                Read this run from start to finish
              </button>
            </p>
          )}
          {run !== null && <RunFacts run={run} />}
          {run !== null && run.reason !== null && run.status !== 'active' && (
            <p className={`notice ${toneOf(run.status)}`}>{run.reason}</p>
          )}
          {run?.loopChanged === true && (
            <p className="notice tone-caution">
              This workflow was edited after the run started. The diagram shows
              it as it is now.
            </p>
          )}
          {run === null && (
            <p className="notice tone-accent">
              Not run yet. Start it with{' '}
              <code>looprig start {workflow.name}</code> and it will move here
              as it goes.
            </p>
          )}
        </section>

        {run !== null && <RunTimeline run={run} detail={detail} />}

        <Card
          title="Phases"
          className="diagram-card"
          aside={
            phases === null
              ? undefined
              : 'Select a phase for its instructions and gate results'
          }
        >
          <div className="diagram">
            {phases === null ? (
              <p className="card-empty">
                “{workflow.name}” is no longer defined in this project, so it
                cannot be drawn. Its history below is still complete.
              </p>
            ) : (
              <Track
                id={`${workflow.name}:${run?.id ?? 'definition'}`}
                label={`The phases of ${workflow.name}, in order`}
                phases={phases}
                until={until}
                selectedPhase={selectedPhase}
                onSelectPhase={setSelectedPhase}
              />
            )}
          </div>
        </Card>

        {run !== null && <History detail={detail} />}
      </main>
      {phase !== undefined && (
        <Inspector
          phase={phase}
          until={until}
          onClose={() => {
            setSelectedPhase(null);
          }}
        />
      )}
    </>
  );
}

export interface WorkflowsPageProps {
  /** Every workflow. */
  readonly entries: readonly WorkflowEntry[];
  /** Those the search and the filter leave. */
  readonly shown: readonly WorkflowEntry[];
  readonly entry: WorkflowEntry | undefined;
  readonly run: RunView | null;
  readonly detail: RunDetailView | null;
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly standing: Standing | null;
  readonly onStanding: (standing: Standing | null) => void;
  readonly onSelect: (workflow: string, run: string | null) => void;
  /** Opens a run on its own page. */
  readonly onOpenRun: (run: string) => void;
  readonly search: RefObject<HTMLInputElement | null>;
}

/** The workflows page. */
export function WorkflowsPage({
  entries,
  shown,
  entry,
  run,
  detail,
  query,
  onQuery,
  standing,
  onStanding,
  onSelect,
  onOpenRun,
  search,
}: WorkflowsPageProps): ReactElement {
  const count = (name: Standing): number =>
    entries.filter(found => found.standing === name).length;
  return (
    <div className="workflows-page">
      <nav className="side" aria-label="Workflows">
        <label className="search">
          <SearchIcon />
          <input
            ref={search}
            type="search"
            placeholder="Search workflows"
            aria-label="Search workflows, goals and runs"
            value={query}
            onChange={event => {
              onQuery(event.target.value);
            }}
          />
          <kbd>/</kbd>
        </label>
        <div className="standings" role="group" aria-label="Filter by state">
          {STANDINGS.map(name => (
            <button
              key={name}
              type="button"
              className={`standing tone-${STANDING_TONE[name]}${standing === name ? ' is-on' : ''}`}
              aria-pressed={standing === name}
              disabled={count(name) === 0}
              title={`${STANDING_WORDS[name]}: ${count(name)}`}
              onClick={() => {
                onStanding(standing === name ? null : name);
              }}
            >
              <StateIcon name={STANDING_ICON[name]} />
              <span className="standing-count">{count(name)}</span>
              <span className="standing-name">{STANDING_WORDS[name]}</span>
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="empty">
            {entries.length === 0
              ? 'This project defines no workflows yet. Add one with `looprig flow install <name>`.'
              : 'No workflow matches. Clear the search or the filter to see all of them.'}
          </p>
        ) : (
          <div className="workflow-groups">
            {STANDINGS.map(name => {
              const group = shown.filter(found => found.standing === name);
              if (group.length === 0) return null;
              return (
                <section key={name}>
                  <h2>
                    {STANDING_WORDS[name]}
                    <span className="count">{group.length}</span>
                  </h2>
                  <ul>
                    {group.map(found => (
                      <WorkflowRow
                        key={found.workflow.name}
                        entry={found}
                        selected={found === entry}
                        onSelect={picked => {
                          onSelect(picked, null);
                        }}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
        <p className="side-foot">
          <span>
            <kbd>J</kbd>
            <kbd>K</kbd> move
          </span>
          <span>
            <kbd>/</kbd> search
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </p>
      </nav>
      {entry === undefined ? (
        <main className="main">
          <p className="empty">
            {entries.length === 0
              ? 'Nothing to show yet. `looprig setup` creates a project with an example workflow.'
              : 'Select a workflow on the left.'}
          </p>
        </main>
      ) : (
        <WorkflowPane
          key={entry.workflow.name}
          entry={entry}
          run={run}
          detail={detail}
          onSelectRun={picked => {
            onSelect(entry.workflow.name, picked);
          }}
          onOpenRun={onOpenRun}
        />
      )}
    </div>
  );
}
