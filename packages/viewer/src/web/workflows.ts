/**
 * Workflows as the list shows them: each loop the project knows, with the
 * runs that belong to it and one word for how it stands.
 */
import {RUN_STATUS_TONE, type Tone} from '@looprig/shared/theme';

import type {RunView, StateView, WorkflowView} from '../api.js';
import type {StateIconName} from './icons.js';

/**
 * How a workflow stands, judged by its most recent run:
 *
 *   running    a run of it is working now
 *   waiting    a run of it is waiting on a person
 *   stopped    its last run failed or was aborted
 *   completed  its last run completed
 *   idle       it has never been run
 */
export const STANDINGS = [
  'running',
  'waiting',
  'stopped',
  'completed',
  'idle',
] as const;
export type Standing = (typeof STANDINGS)[number];

export const STANDING_WORDS: Readonly<Record<Standing, string>> = {
  running: 'Running',
  waiting: 'Needs you',
  stopped: 'Stopped',
  completed: 'Completed',
  idle: 'Not run',
};

export const STANDING_TONE: Readonly<Record<Standing, Tone>> = {
  running: 'proceed',
  waiting: 'caution',
  stopped: 'danger',
  completed: 'proceed',
  idle: 'unlit',
};

export const STANDING_ICON: Readonly<Record<Standing, StateIconName>> = {
  running: 'running',
  waiting: 'waiting',
  stopped: 'stopped',
  completed: 'done',
  idle: 'idle',
};

export interface WorkflowEntry {
  readonly workflow: WorkflowView;
  /** Its runs, most recently started first. */
  readonly runs: readonly RunView[];
  /** The run that says how it stands: its live one, else its newest. */
  readonly latest: RunView | undefined;
  readonly standing: Standing;
}

/** Whether every word of `query` appears somewhere in `text`, in any case. */
export function matches(text: string, query: string): boolean {
  const haystack = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every(word => haystack.includes(word));
}

/** How a run stands, in the list's five words. */
export function standingOf(latest: RunView | undefined): Standing {
  if (latest === undefined) return 'idle';
  const tone = RUN_STATUS_TONE[latest.status];
  if (tone === 'caution') return 'waiting';
  if (tone === 'danger') return 'stopped';
  return latest.live ? 'running' : 'completed';
}

/** Every workflow with its runs. Those with something happening come first. */
export function workflowEntries(state: StateView): WorkflowEntry[] {
  const entries = state.workflows.map(workflow => {
    const runs = state.runs.filter(run => run.loop === workflow.name);
    // A live run says more about a workflow than a newer one that has ended.
    const latest = runs.find(run => run.live) ?? runs[0];
    return {workflow, runs, latest, standing: standingOf(latest)};
  });
  return entries.sort((a, b) => {
    const byStanding =
      STANDINGS.indexOf(a.standing) - STANDINGS.indexOf(b.standing);
    if (byStanding !== 0) return byStanding;
    return a.workflow.name < b.workflow.name ? -1 : 1;
  });
}

/**
 * The entries a search and a standing filter leave. The search looks at a
 * workflow's name and description, and at its runs' goals, ids and phases.
 */
export function filterEntries(
  entries: readonly WorkflowEntry[],
  query: string,
  standing: Standing | null
): WorkflowEntry[] {
  return entries.filter(
    entry =>
      (standing === null || entry.standing === standing) &&
      matches(
        [
          entry.workflow.name,
          entry.workflow.description,
          ...entry.runs.flatMap(run => [run.goal ?? '', run.id, run.phase]),
          ...(entry.workflow.phases ?? []).map(phase => phase.title),
        ].join(' '),
        query
      )
  );
}

/** What is waiting on a person: the inbox's groups, and its badge's count. */
export interface Inbox {
  /** Live runs that are paused, or have escalated to a person. */
  readonly held: readonly RunView[];
  /** The last run of each workflow whose last run failed or was aborted. */
  readonly stopped: readonly RunView[];
  /** Everything listed: waiting decisions, held runs, stopped runs. */
  readonly count: number;
}

/** The one place that says what the inbox holds; its badge counts the same. */
export function inboxOf(
  state: StateView,
  entries: readonly WorkflowEntry[]
): Inbox {
  const held = state.runs.filter(
    run => run.live && standingOf(run) === 'waiting'
  );
  const stopped = entries.flatMap(entry =>
    entry.standing === 'stopped' && entry.latest !== undefined
      ? [entry.latest]
      : []
  );
  return {
    held,
    stopped,
    count: state.waiting.length + held.length + stopped.length,
  };
}
