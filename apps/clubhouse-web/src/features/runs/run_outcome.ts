import {RUN_STATUS_TONE, type Tone} from '@lilcaddie/shared/theme';

import type {Mark, RunEverywhere, State} from '../../api/clubhouse_api.js';

/** How each status a record can leave its run in reads to a person. */
const OUTCOMES: Readonly<Record<State, string>> = {
  active: 'active',
  paused: 'paused',
  escalated: 'waiting for a person',
  completed: 'completed',
  failed: 'failed',
  aborted: 'aborted',
};

/** The tone a run's status is coloured by, as the dashboard colours it. */
export function toneOf(state: State): Tone {
  return RUN_STATUS_TONE[state] ?? 'unlit';
}

/** A run's status in words, as a list of runs shows it. */
export function outcomeWords(state: State): string {
  return OUTCOMES[state];
}

/** A run's status as its sentence starts: "Waiting for a person". */
export function outcomeStart(state: State): string {
  const words = outcomeWords(state);
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/** The rest of the sentence `outcomeStart` starts: ", marked verified." */
export function outcomeRest(mark: Mark): string {
  return `, marked ${mark}.`;
}

/** How long after its latest record an active run is said not to be heard from. */
const QUIET_AFTER_MS = 4 * 60 * 60_000;

/** Whether a run said to be active has sent no record for more than 4 hours by `now`, the time at the server: its agent may have stopped. Never where the time is not known. */
export function isNotHeardFrom(
  {state, receivedAt}: Pick<RunEverywhere, 'state' | 'receivedAt'>,
  now: string | null
): boolean {
  return (
    state === 'active' &&
    now !== null &&
    Date.parse(now) - Date.parse(receivedAt) > QUIET_AFTER_MS
  );
}
