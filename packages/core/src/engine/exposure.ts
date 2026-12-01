import {describeValue, sha256} from '@lilcaddie/shared';

import {
  EXPOSURE_ACTIVITY,
  type ExposureRecord,
} from '../activity/session_records.js';
import type {Memory} from '../memory/memory.js';
import type {ActivitySource} from '../store/schema.js';
import type {RunStatusView} from './context.js';
import type {Engine} from './engine.js';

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
    return false;
  }
}
