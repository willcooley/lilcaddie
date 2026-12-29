import {z} from 'zod';

import type {EventView, PhaseView, RequestView, RunView} from '../api.js';
import {between, duration, latestInstant} from './format.js';

export function count(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`;
}

export function mapTextsTitle(waiting: number): string {
  return `${count(waiting, 'text')} for the architecture map ${waiting === 1 ? 'waits' : 'wait'} for you`;
}

export const MAP_TEXTS_NOTE =
  'Read each one, then approve it to show it on the map, or reject it.';
export const OPEN_MAP_TEXTS = 'Read what waits';

export const REQUEST_WORDS: Readonly<Record<RequestView['kind'], string>> = {
  retirement: 'An agent asked for a memory to be retired',
  waiver: 'An agent asked to set aside what a check found',
  lesson: 'A lesson drafted from check results',
};

export function lessonsTitle(waiting: number): string {
  return `${count(waiting, 'drafted lesson')} ${waiting === 1 ? 'waits' : 'wait'} for you`;
}

export const LESSONS_NOTE =
  'lilcaddie drafts one when a check fails several times and then passes. Approved, later sessions are shown it; rejected, it is dropped.';

export function runSentence(run: RunView): string {
  const phases = run.phases ?? [];
  const title =
    phases.find(phase => phase.id === run.phase)?.title ?? run.phase;
  const took = duration(between(run.startedAt, latestInstant(run)));
  const because = run.reason === null ? '' : ` ${run.reason}`;
  switch (run.status) {
    case 'completed':
      return `Completed in ${took}. Every phase passed its checks.`;
    case 'active': {
      const where =
        phases.length === 0
          ? `Working on “${title}”`
          : `Working on “${title}”, phase ${run.phaseIndex + 1} of ${phases.length}`;
      return run.attempt > 0
        ? `${where}. Its checks have failed ${count(run.attempt, 'time')} so far.`
        : `${where}.`;
    }
    case 'escalated':
      return `Waiting on you in “${title}”.${because}`;
    case 'paused':
      return `Paused in “${title}”.${because}`;
    case 'failed':
      return `Failed in “${title}” after ${took}.${because}`;
    case 'aborted':
      return `Ended early in “${title}” after ${took}.${because}`;
    default:
      return `${run.status} in “${title}”.${because}`;
  }
}

export function phaseAt(
  phases: readonly PhaseView[],
  at: string
): string | null {
  const moment = Date.parse(at);
  let found: string | null = null;
  let latest = -Infinity;
  for (const phase of phases) {
    for (const visit of phase.visits) {
      const entered = Date.parse(visit.enteredAt);
      if (entered <= moment && entered >= latest) {
        latest = entered;
        found = phase.id;
      }
    }
  }
  return found;
}

/** The time spent inside a phase over all its visits, with a visit still open ending at `until`. */
export function timeSpent(
  phase: PhaseView,
  until: string | null
): number | null {
  let spent: number | null = null;
  for (const visit of phase.visits) {
    const end = visit.leftAt ?? until;
    if (end !== null) spent = (spent ?? 0) + between(visit.enteredAt, end);
  }
  return spent;
}

export interface PhaseSpan {
  readonly phase: PhaseView;
  readonly enteredAt: string;
  readonly spent: number;
  readonly visit: number;
}

/** One span for each visit to each phase, in the order they happened. */
export function phaseSpans(
  phases: readonly PhaseView[],
  until: string
): PhaseSpan[] {
  return phases
    .flatMap(phase =>
      phase.visits.map((visit, index) => ({
        phase,
        enteredAt: visit.enteredAt,
        spent: between(visit.enteredAt, visit.leftAt ?? until),
        visit: index + 1,
      }))
    )
    .sort((a, b) => Date.parse(a.enteredAt) - Date.parse(b.enteredAt));
}

const rulingSchema = z.object({
  action: z.string(),
  phase: z.string(),
  reason: z.string(),
  failing: z.array(z.string()).default([]),
});

export interface Check {
  readonly seq: number;
  readonly at: string;
  readonly phase: string;
  readonly passed: boolean;
  readonly reason: string;
  readonly failing: readonly string[];
  readonly outcome: string;
}

const OUTCOMES: Readonly<Record<string, string>> = {
  advance: 'The run moved on to the next phase.',
  complete: 'The run completed.',
  retry: 'The agent was sent back to try again.',
  goto: 'The work was sent back to an earlier phase.',
  escalate: 'The run was held for a person.',
  abort: 'The run was ended.',
  fail: 'The run was ended.',
};

export function checksOf(events: readonly EventView[]): Check[] {
  const checks: Check[] = [];
  for (const event of events) {
    if (event.kind !== 'decision.made') continue;
    let raw: unknown;
    try {
      raw = JSON.parse(event.payload);
    } catch {
      continue;
    }
    const ruling = rulingSchema.safeParse(raw);
    if (!ruling.success) continue;
    const {action, phase, reason, failing} = ruling.data;
    checks.push({
      seq: event.seq,
      at: event.createdAt,
      phase,
      passed:
        failing.length === 0 && (action === 'advance' || action === 'complete'),
      reason,
      failing,
      outcome: Object.hasOwn(OUTCOMES, action)
        ? (OUTCOMES[action] ?? action)
        : `lilcaddie chose to ${action}.`,
    });
  }
  return checks.sort((a, b) => a.seq - b.seq);
}
