import {type StateIconName} from '@lilcaddie/ui';
import type {PhaseState, RunView} from '../api.js';

export function clockTime(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime())
    ? iso
    : at.toLocaleTimeString(undefined, {hour12: false});
}

export function fullTime(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime())
    ? iso
    : at.toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        hour12: false,
      });
}

export function between(from: string, to: string): number {
  const span = Date.parse(to) - Date.parse(from);
  return Number.isNaN(span) ? 0 : Math.max(0, span);
}

export function duration(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 1) return '<1s';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

export const PHASE_WORDS: Readonly<Record<PhaseState, string>> = {
  done: 'Passed',
  current: 'Working',
  waiting: 'Waiting on a person',
  stopped: 'Ended here',
  ahead: 'Not reached',
};

export const PHASE_ICON: Readonly<Record<PhaseState, StateIconName>> = {
  done: 'done',
  current: 'running',
  waiting: 'waiting',
  stopped: 'stopped',
  ahead: 'idle',
};

export function whereabouts(run: RunView): string {
  if (run.status === 'completed') return 'All phases passed';
  const total = run.phases?.length;
  const title =
    run.phases?.find(phase => phase.id === run.phase)?.title ?? run.phase;
  return total === undefined
    ? title
    : `${title} · ${run.phaseIndex + 1} of ${total}`;
}

export function latestInstant(run: RunView): string {
  return run.endedAt ?? run.updatedAt;
}
