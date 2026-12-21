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

const RUN_TONES = ['proceed', 'caution', 'danger'] as const;
type Tone = (typeof RUN_TONES)[number];

/** `RUN_STATUS_TONE` of `@lilcaddie/shared`, which the container's build of the page leaves out. */
const TONES: Readonly<Record<State, Tone>> = {
  active: 'proceed',
  paused: 'caution',
  escalated: 'caution',
  completed: 'proceed',
  failed: 'danger',
  aborted: 'danger',
};

/** The tone a run's status is coloured by. */
export function toneOf(state: State): Tone {
  return TONES[state];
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
