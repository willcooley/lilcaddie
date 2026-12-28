import {type StateIconName} from '@lilcaddie/ui';
import {RUN_STATUS_TONE, type Tone} from '@lilcaddie/shared/theme';

import type {RunView, StateView, WorkflowView} from '../api.js';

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
  readonly runs: readonly RunView[];
  readonly latest: RunView | undefined;
  readonly standing: Standing;
}

export function matches(text: string, query: string): boolean {
  const haystack = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every(word => haystack.includes(word));
}

export function standingOf(latest: RunView | undefined): Standing {
  if (latest === undefined) return 'idle';
  const tone = RUN_STATUS_TONE[latest.status];
  if (tone === 'caution') return 'waiting';
  if (tone === 'danger') return 'stopped';
  return latest.live ? 'running' : 'completed';
}

export function workflowEntries(state: StateView): WorkflowEntry[] {
  const entries = state.workflows.map(workflow => {
    const runs = state.runs.filter(run => run.loop === workflow.name);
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

export interface Inbox {
  readonly held: readonly RunView[];
  readonly stopped: readonly RunView[];
  /** How many things need a person. All the texts for the map are one, since one page settles them. */
  readonly count: number;
}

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
    count:
      state.waiting.length +
      held.length +
      stopped.length +
      (state.mapProposals > 0 ? 1 : 0),
  };
}
