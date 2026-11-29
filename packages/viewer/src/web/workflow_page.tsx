/**
 * The workflows page: what this project defines. Every workflow on the left,
 * searchable and filterable; the selected one beside it, as it is written:
 * what it is for, how to start it, its phases in order with what each asks
 * and what each checks, and the runs made of it.
 *
 * Nothing has to be clicked to learn what a phase does. A run is not told
 * here; each one listed opens on its own page.
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import type {ReactElement, RefObject} from 'react';

import type {PhaseView} from '../api.js';
import {Command} from './command.js';
import {between, duration, fullTime, latestInstant} from './format.js';
import {SearchIcon, StateIcon} from './icons.js';
import {Card, Steps} from './overview.js';
import {plainCheck, runTitle, statusWords, whenWords} from './plain.js';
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
            : runTitle(latest.goal, latest.loop)}
        </span>
        {latest !== undefined && <Steps run={latest} />}
      </button>
    </li>
  );
}

/** What a phase does once its checks keep failing, as a sentence. */
function fallback(phase: PhaseView): string {
  const failures = phase.retries + 1;
  const after = `If they fail ${failures} time${failures === 1 ? '' : 's'}`;
  if (phase.onFail === 'goto') {
    return `${after}, the work goes back to “${phase.goto ?? ''}”.`;
  }
  return phase.onFail === 'abort'
    ? `${after}, the run is ended.`
    : `${after}, a person is asked.`;
}

function WorkflowPane({
  entry,
  now,
  onOpenRun,
}: {
  readonly entry: WorkflowEntry;
  readonly now: string;
  readonly onOpenRun: (run: string) => void;
}): ReactElement {
  const {workflow, runs, standing} = entry;
  const phases = workflow.phases;
  return (
    <main className="main">
      <section className="card head">
        <p className="run-kind">A workflow this project defines</p>
        <div className="head-title">
          <h1>{workflow.name}</h1>
          <span className={`state tone-${STANDING_TONE[standing]}`}>
            <StateIcon name={STANDING_ICON[standing]} />
            {runs.length === 0
              ? 'Not run yet'
              : `Its latest run: ${STANDING_WORDS[standing].toLowerCase()}`}
          </span>
        </div>
        <p className="head-note">{workflow.description || 'No description.'}</p>
        {phases !== null && (
          <p className="run-act">
            To start a run of it, in a terminal:{' '}
            <Command
              text={`looprig start ${workflow.name} --goal "<what you want done>"`}
            />
          </p>
        )}
      </section>

      <section className="card story" aria-label="Its phases, in order">
        <header className="card-head">
          <h2>
            {phases === null
              ? 'Its phases'
              : `What a run of it goes through: ${phases.length} phase${phases.length === 1 ? '' : 's'}, in order`}
          </h2>
          <div className="card-aside">
            A run cannot leave a phase until its checks pass
          </div>
        </header>
        {phases === null ? (
          <p className="card-empty">
            “{workflow.name}” is no longer defined in this project, so its
            phases cannot be listed. Its runs below are still complete.
          </p>
        ) : (
          <ol className="stops is-definition">
            {phases.map((phase, index) => (
              <li key={phase.id} className="stop is-ahead">
                <span className="stop-mark">{index + 1}</span>
                <div className="stop-body">
                  <header className="stop-head">
                    <h3>{phase.title}</h3>
                  </header>
                  {phase.instructions !== '' && (
                    <section>
                      <h4>What the agent is asked to do</h4>
                      <p className="instructions">{phase.instructions}</p>
                    </section>
                  )}
                  <section>
                    <h4>What has to be true to finish it</h4>
                    {phase.gates.length === 0 ? (
                      <p className="quiet">
                        Nothing is checked. This phase is finished when the
                        agent says so.
                      </p>
                    ) : (
                      <ul className="checks">
                        {phase.gates.map(gate => {
                          const check = plainCheck(gate.description);
                          return (
                            <li
                              key={gate.id}
                              title={`As the workflow writes it: ${check.written}`}
                            >
                              {check.text}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {phase.gates.length > 0 && (
                      <p className="quiet stop-rule">{fallback(phase)}</p>
                    )}
                  </section>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <Card
        title="Runs of this workflow"
        aside={<span className="count">{runs.length}</span>}
      >
        {runs.length === 0 ? (
          <p className="card-empty">
            It has not been run yet. A run appears here as soon as one starts.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th scope="col">Run</th>
                  <th scope="col">How it stands</th>
                  <th scope="col">Phases</th>
                  <th scope="col" className="is-number">
                    Started
                  </th>
                  <th scope="col" className="is-number">
                    Took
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
                      <th
                        scope="row"
                        className="is-goal"
                        title={run.goal ?? undefined}
                      >
                        <button type="button" className="link" onClick={open}>
                          {runTitle(run.goal, run.loop)}
                        </button>
                      </th>
                      <td>
                        <span className={`chip ${toneOf(run.status)}`}>
                          {statusWords(run.status)}
                        </span>
                      </td>
                      <td className="is-steps">
                        <Steps run={run} />
                      </td>
                      <td
                        className="is-number quiet"
                        title={fullTime(run.startedAt)}
                      >
                        {whenWords(run.startedAt, now)}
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
  );
}

export interface WorkflowsPageProps {
  /** Every workflow. */
  readonly entries: readonly WorkflowEntry[];
  /** Those the search and the filter leave. */
  readonly shown: readonly WorkflowEntry[];
  readonly entry: WorkflowEntry | undefined;
  /** The server's clock, for calling a day today or yesterday. */
  readonly now: string;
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
  now,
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
          now={now}
          onOpenRun={onOpenRun}
        />
      )}
    </div>
  );
}
