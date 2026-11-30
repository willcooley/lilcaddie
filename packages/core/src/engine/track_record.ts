import type {Memory} from '../memory/memory.js';
import type {TrackRecord} from './tuning.js';

export const MIN_TRACK_RECORD = 3;
export const MAX_SHIFT = 3;
const PRIOR_PHASES = 4;
const PLACES_PER_POINT = 8;

const GUARDS: ReadonlySet<string> = new Set(['warning', 'correction']);

export function shiftOf(memory: Memory, record: TrackRecord): number {
  const outcomes = record.memories.get(memory.id);
  if (outcomes === undefined || outcomes.shown < MIN_TRACK_RECORD) return 0;
  const share =
    (outcomes.firstTry + record.baseline * PRIOR_PHASES) /
    (outcomes.shown + PRIOR_PHASES);
  const places = Math.round((share - record.baseline) * PLACES_PER_POINT);
  const shift = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, places));
  return GUARDS.has(memory.kind) ? Math.max(0, shift) : shift;
}

export function rankByTrackRecord(
  memories: readonly Memory[],
  record: TrackRecord
): Memory[] {
  if (record.memories.size === 0) return [...memories];
  return memories
    .map((memory, index) => ({memory, index, shift: shiftOf(memory, record)}))
    .sort((a, b) =>
      a.index - a.shift !== b.index - b.shift
        ? a.index - a.shift - (b.index - b.shift)
        : a.shift !== b.shift
          ? b.shift - a.shift
          : a.index - b.index
    )
    .map(({memory}) => memory);
}
