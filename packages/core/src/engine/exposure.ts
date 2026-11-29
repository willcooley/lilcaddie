/**
 * Records what a status showed an agent: the phase's instructions, by hash,
 * and the memories chosen for it, by id.
 *
 * The gates say how an attempt came out. This says what the agent had been
 * told when it made the attempt, which is what tuning the instructions and
 * the choice of memories has to start from (`tuning.ts` reads it back).
 *
 * FAILURE DIRECTION: OPEN. A status must be served whether or not what it
 * showed could be recorded, so `recordExposure` never throws.
 */
import {describeValue, sha256} from '@looprig/shared';

import {
  EXPOSURE_ACTIVITY,
  type ExposureRecord,
} from '../activity/session_records.js';
import type {Memory} from '../memory/memory.js';
import type {ActivitySource} from '../store/schema.js';
import type {RunStatusView} from './context.js';
import type {Engine} from './engine.js';

/**
 * What a status of `view` shows that can be tuned, or null when it shows
 * none of it: only an active run is given its phase's instructions.
 */
export function exposureOf(
  view: RunStatusView,
  memories: readonly Memory[]
): ExposureRecord | null {
  const {run, phase} = view;
  if (run?.status !== 'active' || phase === null) return null;
  return {
    loop: run.loop,
    phase: phase.id,
    attempt: run.attempt,
    instructions: sha256(phase.instructions),
    skill: phase.skill ?? null,
    memories: memories.map(memory => memory.id),
  };
}

/**
 * Records what a status of `view` showed, as an activity record named
 * {@link EXPOSURE_ACTIVITY}. A status that shows what the run's last one
 * showed records nothing, so asking twice does not count twice.
 *
 * @param source The interface the status was served through.
 * @returns Whether a record was written.
 */
export function recordExposure(
  engine: Engine,
  view: RunStatusView,
  memories: readonly Memory[],
  source: ActivitySource
): boolean {
  const exposure = exposureOf(view, memories);
  if (exposure === null || view.run === null) return false;
  try {
    const [last] = engine.activity({
      runId: view.run.id,
      name: EXPOSURE_ACTIVITY,
      limit: 1,
    });
    if (last?.args === describeValue(exposure)) return false;
    engine.recordActivity({
      source,
      name: EXPOSURE_ACTIVITY,
      args: exposure,
      ok: true,
      durationMs: 0,
    });
    return true;
  } catch {
    // See FAILURE DIRECTION above: the status is served without the record.
    return false;
  }
}
