/**
 * The workflows page: what this project defines. Every workflow on the left,
 * searchable and filterable; the selected one in the middle, as it is
 * written, with its phases in order and the runs made of it; and one phase
 * opened on the right.
 *
 * A run is not told here. Each run listed opens on its own page.
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import {useEffect, useState, type ReactElement, type RefObject} from 'react';

import type {PhaseView} from '../api.js';
import {
  between,
  duration,
  fullTime,
  latestInstant,
  whereabouts,
} from './format.js';
import {CloseIcon, SearchIcon, StateIcon} from './icons.js';
import {Card, Steps} from './overview.js';
import {Command} from './pages.js';
import {GATE_MARK, Track} from './track.js';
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

/** One phase as it is defined: what it asks, what it checks, what follows failure. */
function Inspector({
  phase,
  onClose,
}: {
  readonly phase: PhaseView;
  readonly onClose: () => void;
}): ReactElement {
  const failures = phase.retries + 1;
  return (
    <aside className="inspector" aria-label={`Phase ${phase.title}`}>
      <header className="inspector-head">
        <span className="quiet">Phase</span>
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
      {phase.instructions !== '' && (
        <section>
          <h3>What the agent is asked to do</h3>
          <p className="instructions">{phase.instructions}</p>
        </section>
      )}
      <section>
        <h3>What has to be true to leave it</h3>
        {phase.gates.length === 0 ? (
          <p className="quiet">
            Nothing is checked. This phase passes when the agent says so.
          </p>
        ) : (
          <ul className="gate-list">
            {phase.gates.map(gate => (
              <li key={gate.id} className="gate is-unknown">
                <span className="mark" aria-hidden="true">
                  {GATE_MARK.unknown}
                </span>
                <div>
                  <p className="gate-what">{gate.description}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3>If the checks keep failing</h3>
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

function WorkflowPane({
  entry,
  onOpenRun,
}: {
  readonly entry: WorkflowEntry;
  readonly onOpenRun: (run: string) => void;
}): ReactElement {
  const {workflow, runs, standing} = entry;
  const [selectedPhase, setSelectedPhase] = useState<string | null>(null);
  const phases = workflow.phases;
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
            <span className={`state tone-${STANDING_TONE[standing]}`}>
              <StateIcon name={STANDING_ICON[standing]} />
              {runs.length === 0
                ? 'Not run yet'
                : `Last run: ${STANDING_WORDS[standing].toLowerCase()}`}
            </span>
          </div>
          <p className="head-note">
            {workflow.description || 'No description.'}
          </p>
          {phases !== null && (
            <p className="run-act">
              To start a run of it, in a terminal:{' '}
              <Command
                text={`looprig start ${workflow.name} --goal "<what you want done>"`}
              />
            </p>
          )}
        </section>

        <Card
          title={
            phases === null
              ? 'Phases'
              : `Its ${phases.length} phase${phases.length === 1 ? '' : 's'}, in order`
          }
          className="diagram-card"
          aside={
            phases === null
              ? undefined
              : 'Select a phase for what it asks and what it checks'
          }
        >
          <div className="diagram">
            {phases === null ? (
              <p className="card-empty">
                “{workflow.name}” is no longer defined in this project, so it
                cannot be drawn. Its runs below are still complete.
              </p>
            ) : (
              <Track
                id={`${workflow.name}:definition`}
                label={`The phases of ${workflow.name}, in order`}
                phases={phases}
                until={null}
                selectedPhase={selectedPhase}
                onSelectPhase={setSelectedPhase}
              />
            )}
          </div>
        </Card>

        <Card
          title="Runs of this workflow"
          aside={<span className="count">{runs.length}</span>}
        >
          {runs.length === 0 ? (
            <p className="card-empty">
              It has not been run yet. A run appears here as soon as one
              starts.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">What it set out to do</th>
                    <th scope="col">Status</th>
                    <th scope="col">Phases</th>
                    <th scope="col">Where it is</th>
                    <th scope="col" className="is-number">
                      Started
                    </th>
                    <th scope="col" className="is-number">
                      Duration
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map(run => {
                    const open = (): void => {
                      onOpenRun(run.id);
                    };
                    return (
                      <tr key={run.id} onClick={open}>
                        <th scope="row" className="is-goal">
                          <button type="button" className="link" onClick={open}>
                            {run.goal ?? 'No goal given'}
                          </button>
                        </th>
                        <td>
                          <span className={`chip ${toneOf(run.status)}`}>
                            {run.status}
                          </span>
                        </td>
                        <td className="is-steps">
                          <Steps run={run} />
                        </td>
                        <td className="quiet">{whereabouts(run)}</td>
                        <td className="is-number quiet">
                          {fullTime(run.startedAt)}
                        </td>
                        <td className="is-number">
                          {duration(between(run.startedAt, latestInstant(run)))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </main>
      {phase !== undefined && (
        <Inspector
          phase={phase}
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
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly standing: Standing | null;
  readonly onStanding: (standing: Standing | null) => void;
  readonly onSelect: (workflow: string) => void;
  /** Opens a run on its own page. */
  readonly onOpenRun: (run: string) => void;
  readonly search: RefObject<HTMLInputElement | null>;
}

/** The workflows page. */
export function WorkflowsPage({
  entries,
  shown,
  entry,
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
                          onSelect(picked);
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
          onOpenRun={onOpenRun}
        />
      )}
    </div>
  );
}
