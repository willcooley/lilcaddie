import type {Mark, State} from './clubhouse_api.js';

/** How each status a record can leave its run in reads to a person. */
const OUTCOMES: Readonly<Record<State, string>> = {
  active: 'active',
  paused: 'paused',
  escalated: 'waiting for a person',
  completed: 'completed',
  failed: 'failed',
  aborted: 'aborted',
};

/** A run's status in words, as a list of runs shows it. */
export function outcomeWords(state: State): string {
  return OUTCOMES[state];
}

/** A run's status and its mark in one sentence: "Waiting for a person, marked verified." */
export function outcomeOf(state: State, mark: Mark): string {
  const words = outcomeWords(state);
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}, marked ${mark}.`;
}
