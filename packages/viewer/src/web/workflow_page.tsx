/**
 * The workflows page: what this project defines. Every workflow on the left,
 * searchable and filterable; the selected one beside it, as it is written:
 * what it is for, how to start it, its phases in order with what each asks
 * and what each checks, and the runs made of it.
 *
 * Nothing has to be clicked to learn what a phase does. A run is not told
 * here; each one listed opens on its own page.
 *
 * Built from the page kit (kit.tsx) and Untitled UI components (ui/), in
 * looprig's theme. The two panes sit side by side where the page is wide,
 * and one above the other where it is not.
 */
import {RUN_STATUS_TONE} from '@looprig/shared/theme';
import type {ReactElement, ReactNode, RefObject} from 'react';

import type {PhaseView} from '../api.js';
import {between, duration, fullTime, latestInstant} from './format.js';
import {StateIcon} from './icons.js';
import {
  CommandLine,
  CountBadge,
  Empty,
  Page,
  PageHeader,
  PhaseSteps,
  Row,
  RowList,
  SearchField,
  Section,
  TONE_TEXT,
  ToneBadge,
} from './kit.js';
import {plainCheck, runTitle, statusWords, whenWords} from './plain.js';
import {cx} from './ui/index.js';
import {
  STANDINGS,
  STANDING_ICON,
  STANDING_TONE,
  STANDING_WORDS,
  type Standing,
  type WorkflowEntry,
} from './workflows.js';

/** A key to press, as it is printed on the key. */
function Key({children}: {readonly children: ReactNode}): ReactElement {
  return (
    <kbd className="rounded-md px-1.5 font-mono text-xs text-quaternary ring-1 ring-secondary ring-inset">
      {children}
    </kbd>
  );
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
        className={cx(
          'grid min-h-11 w-full cursor-pointer grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 rounded-lg px-2.5 py-2 text-left transition duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring',
          selected
            ? 'bg-brand-primary ring-1 ring-brand ring-inset'
            : 'hover:bg-primary_hover'
        )}
        aria-current={selected}
        onClick={() => {
          onSelect(workflow.name);
        }}
      >
        <span className={TONE_TEXT[STANDING_TONE[standing]]}>
          <StateIcon name={STANDING_ICON[standing]} />
        </span>
        <span className="truncate text-sm font-semibold text-primary">
          {workflow.name}
        </span>
        <span className="text-xs text-tertiary">
          {entry.runs.length === 0
            ? ''
            : `${entry.runs.length} run${entry.runs.length === 1 ? '' : 's'}`}
        </span>
        <span className="col-span-2 col-start-2 truncate text-xs text-tertiary">
          {latest === undefined
            ? workflow.description || 'No description.'
            : runTitle(latest.goal, latest.loop)}
        </span>
        {latest !== undefined && (
          <PhaseSteps run={latest} className="col-span-2 col-start-2" />
        )}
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

/** One phase as it is written: what it asks, and what it checks. */
function PhaseStop({
  phase,
  number,
  last,
}: {
  readonly phase: PhaseView;
  readonly number: number;
  readonly last: boolean;
}): ReactElement {
  return (
    <li
      className={cx(
        'relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3 sm:gap-4',
        !last && 'pb-7'
      )}
    >
      {/* The line a run travels, from this phase down to the next. */}
      {!last && (
        <span
          aria-hidden
          className="absolute top-7 bottom-0 left-[13px] w-0.5 bg-track"
        />
      )}
      <span className="relative grid size-7 place-items-center rounded-full bg-primary text-sm font-semibold text-primary tabular-nums ring-2 ring-track ring-inset">
        {number}
      </span>
      <div className="min-w-0">
        <header className="flex min-h-7 items-center">
          <h3 className="text-md font-semibold break-words text-primary">
            {phase.title}
          </h3>
        </header>
        {phase.instructions !== '' && (
          <section className="mt-3">
            <h4 className="text-xs font-semibold text-quaternary">
              What the agent is asked to do
            </h4>
            <p className="mt-1.5 max-w-[82ch] text-sm break-words whitespace-pre-wrap text-secondary">
              {phase.instructions}
            </p>
          </section>
        )}
        <section className="mt-3">
          <h4 className="text-xs font-semibold text-quaternary">
            What has to be true to finish it
          </h4>
          {phase.gates.length === 0 ? (
            <p className="mt-1.5 text-sm text-tertiary">
              Nothing is checked. This phase is finished when the agent says so.
            </p>
          ) : (
            <ul className="mt-1.5 grid max-w-[82ch] list-disc gap-1.5 pl-5 text-sm text-secondary marker:text-fg-quaternary">
              {phase.gates.map(gate => {
                const check = plainCheck(gate.description);
                return (
                  <li
                    key={gate.id}
                    className="break-words"
                    title={`As the workflow writes it: ${check.written}`}
                  >
                    {check.text}
                  </li>
                );
              })}
            </ul>
          )}
          {phase.gates.length > 0 && (
            <p className="mt-2 text-sm text-tertiary">{fallback(phase)}</p>
          )}
        </section>
      </div>
    </li>
  );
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
    <Page>
      <PageHeader
        eyebrow="A workflow this project defines"
        title={workflow.name}
        lead={workflow.description || 'No description.'}
        actions={
          <span className="inline-flex items-center gap-2">
            <span className={TONE_TEXT[STANDING_TONE[standing]]}>
              <StateIcon name={STANDING_ICON[standing]} />
            </span>
            <ToneBadge tone={STANDING_TONE[standing]} size="md" dot={false}>
              {runs.length === 0
                ? 'Not run yet'
                : `Its latest run: ${STANDING_WORDS[standing].toLowerCase()}`}
            </ToneBadge>
          </span>
        }
      >
        {phases !== null && (
          <p className="flex min-w-0 flex-col gap-2 text-sm text-tertiary sm:flex-row sm:flex-wrap sm:items-center">
            <span>To start a run of it, in a terminal:</span>
            <CommandLine
              text={`looprig start ${workflow.name} --goal "<what you want done>"`}
            />
          </p>
        )}
      </PageHeader>

      <Section
        aria-label="Its phases, in order"
        title={
          phases === null
            ? 'Its phases'
            : `What a run of it goes through: ${phases.length} phase${phases.length === 1 ? '' : 's'}, in order`
        }
        aside="A run cannot leave a phase until its checks pass"
      >
        {phases === null ? (
          <p className="text-sm break-words text-tertiary">
            “{workflow.name}” is no longer defined in this project, so its
            phases cannot be listed. Its runs below are still complete.
          </p>
        ) : (
          <ol>
            {phases.map((phase, index) => (
              <PhaseStop
                key={phase.id}
                phase={phase}
                number={index + 1}
                last={index === phases.length - 1}
              />
            ))}
          </ol>
        )}
      </Section>

      <Section
        title="Runs of this workflow"
        badge={<CountBadge value={runs.length} />}
        flush={runs.length > 0}
      >
        {runs.length === 0 ? (
          <p className="text-sm text-tertiary">
            It has not been run yet. A run appears here as soon as one starts.
          </p>
        ) : (
          <RowList label="Runs of this workflow">
            {runs.map(run => (
              <Row
                key={run.id}
                title={run.goal ?? undefined}
                onOpen={() => {
                  onOpenRun(run.id);
                }}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="text-sm font-semibold break-words text-brand-secondary">
                    {runTitle(run.goal, run.loop)}
                  </span>
                  <PhaseSteps run={run} className="max-w-48" />
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-tertiary">
                  <ToneBadge tone={RUN_STATUS_TONE[run.status] ?? 'unlit'}>
                    {statusWords(run.status)}
                  </ToneBadge>
                  <span title={fullTime(run.startedAt)}>
                    <span className="text-quaternary">Started</span>{' '}
                    {whenWords(run.startedAt, now)}
                  </span>
                  <span>
                    <span className="text-quaternary">Took</span>{' '}
                    <span className="text-secondary tabular-nums">
                      {duration(between(run.startedAt, latestInstant(run)))}
                    </span>
                  </span>
                </span>
              </Row>
            ))}
          </RowList>
        )}
      </Section>
    </Page>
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
    <div className="h-full overflow-y-auto bg-secondary lg:grid lg:grid-cols-[21rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <nav
        className="flex min-w-0 flex-col border-b border-secondary bg-primary lg:h-full lg:border-r lg:border-b-0"
        aria-label="Workflows"
      >
        <div className="flex flex-col gap-3 border-b border-secondary p-3 sm:p-4">
          <SearchField
            label="Search workflows, goals and runs"
            placeholder="Search workflows"
            value={query}
            onChange={onQuery}
            inputRef={search}
            hint={<Key>/</Key>}
            className="sm:w-full"
          />
          <div
            className="grid grid-cols-6 gap-1.5"
            role="group"
            aria-label="Filter by state"
          >
            {STANDINGS.map((name, index) => (
              <button
                key={name}
                type="button"
                className={cx(
                  'flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 ring-1 transition duration-100 ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-default disabled:opacity-50',
                  index < 3 ? 'col-span-2' : 'col-span-3',
                  standing === name
                    ? 'bg-brand-primary ring-brand'
                    : 'cursor-pointer bg-secondary ring-transparent enabled:hover:ring-secondary'
                )}
                aria-pressed={standing === name}
                disabled={count(name) === 0}
                title={`${STANDING_WORDS[name]}: ${count(name)}`}
                onClick={() => {
                  onStanding(standing === name ? null : name);
                }}
              >
                <span
                  className={cx(
                    'flex items-center gap-1.5',
                    TONE_TEXT[STANDING_TONE[name]]
                  )}
                >
                  <StateIcon name={STANDING_ICON[name]} />
                  <span className="text-md font-semibold text-primary tabular-nums">
                    {count(name)}
                  </span>
                </span>
                <span className="max-w-full truncate text-xs text-tertiary">
                  {STANDING_WORDS[name]}
                </span>
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-6 text-sm break-words text-tertiary">
            {entries.length === 0
              ? 'This project defines no workflows yet. Add one with `looprig flow install <name>`.'
              : 'No workflow matches. Clear the search or the filter to see all of them.'}
          </p>
        ) : (
          <div className="max-h-80 overflow-y-auto px-2 pb-3 lg:max-h-none lg:min-h-0 lg:flex-1">
            {STANDINGS.map(name => {
              const group = shown.filter(found => found.standing === name);
              if (group.length === 0) return null;
              return (
                <section key={name}>
                  <h2 className="flex items-center gap-2 px-2.5 pt-4 pb-1.5 text-xs font-semibold text-quaternary">
                    {STANDING_WORDS[name]}
                    <CountBadge value={group.length} />
                  </h2>
                  <ul className="grid gap-0.5">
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
        <p className="mt-auto flex items-center gap-4 border-t border-secondary px-4 py-2.5 text-xs text-tertiary">
          <span className="inline-flex items-center gap-1">
            <Key>J</Key>
            <Key>K</Key> move
          </span>
          <span className="inline-flex items-center gap-1">
            <Key>/</Key> search
          </span>
        </p>
      </nav>
      <div className="min-w-0 lg:h-full">
        {entry === undefined ? (
          <Page>
            <Empty
              title={
                entries.length === 0
                  ? 'Nothing to show yet. `looprig setup` creates a project with an example workflow.'
                  : 'Select a workflow on the left.'
              }
            />
          </Page>
        ) : (
          <WorkflowPane
            key={entry.workflow.name}
            entry={entry}
            now={now}
            onOpenRun={onOpenRun}
          />
        )}
      </div>
    </div>
  );
}
