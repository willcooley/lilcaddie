/**
 * A run's story, worked out from what the server sends: the sentence its
 * page opens with, which phase a moment belongs to, and what looprig did
 * each time it checked a phase's gates.
 */
import {z} from 'zod';

import type {EventView, PhaseView, RunView} from '../api.js';
import {between, duration, latestInstant} from './format.js';

export function count(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`;
}

/** How a run stands, as the one sentence its page opens with. */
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

/**
 * The phase a moment belongs to: the last one entered at or before it. A run
 * sent back to an earlier phase is credited to the phase it was first in.
 */
export function phaseAt(
  phases: readonly PhaseView[],
  at: string
): string | null {
  const moment = Date.parse(at);
  let found: string | null = null;
  let latest = -Infinity;
  for (const phase of phases) {
    if (phase.enteredAt === null) continue;
    const entered = Date.parse(phase.enteredAt);
    if (entered <= moment && entered >= latest) {
      latest = entered;
      found = phase.id;
    }
  }
  return found;
}

/** What `decision.made` records: looprig's own ruling after a check. */
const rulingSchema = z.object({
  action: z.string(),
  phase: z.string(),
  reason: z.string(),
  failing: z.array(z.string()).default([]),
});

/** One time a phase's gates were checked, and what looprig did about it. */
export interface Check {
  /** The ledger event that recorded it. */
  readonly seq: number;
  readonly at: string;
  readonly phase: string;
  /** True when every gate passed. */
  readonly passed: boolean;
  /** What looprig said: how the gates came out. */
  readonly reason: string;
  /** The gates that failed, by name. */
  readonly failing: readonly string[];
  /** What looprig did next, in a reader's words. */
  readonly outcome: string;
}

/** What each ruling does, said plainly. A ruling not listed is shown by name. */
const OUTCOMES: Readonly<Record<string, string>> = {
  advance: 'The run moved on to the next phase.',
  complete: 'The run completed.',
  retry: 'The agent was sent back to try again.',
  goto: 'The work was sent back to an earlier phase.',
  escalate: 'The run was held for a person.',
  abort: 'The run was ended.',
  fail: 'The run was ended.',
};

/**
 * Every time the gates were checked in a run, oldest first. Read from the
 * run's ledger events; one whose payload does not parse is left out, and the
 * record at the foot of the page still has it.
 */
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
        : `looprig chose to ${action}.`,
    });
  }
  return checks.sort((a, b) => a.seq - b.seq);
}
