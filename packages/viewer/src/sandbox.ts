import {errorChain, nowIso} from '@lilcaddie/shared';

import type {
  SandboxActRequest,
  SandboxAsk,
  SandboxPlanView,
  SandboxView,
} from './api.js';

/**
 * How the viewer asks about the sandbox and has it tidied. The viewer starts
 * no program itself: whoever starts it hands this in, and a viewer given
 * none says the page is not available here.
 */
export interface SandboxDesk {
  /** The containers, what they use, and what the sandbox holds on disk. */
  read(): Promise<SandboxView>;
  /** What an ask would stop or remove, removing nothing. */
  plan(ask: SandboxAsk): Promise<SandboxPlanView>;
  /** Carries an ask out, if its plan is still the one the digest names. */
  act(asked: SandboxActRequest): Promise<string>;
}

function nothing(problem: string | null, available: boolean): SandboxView {
  return {
    available,
    problem,
    now: nowIso(),
    containers: [],
    memory: {usedBytes: 0, totalBytes: null, others: 0, othersBytes: 0},
    held: [],
    diskBytes: 0,
  };
}

/**
 * What the Sandbox page is sent. Docker not answering is something to show,
 * with what to do about it, not a failed request.
 */
export async function sandboxView(
  desk: SandboxDesk | undefined
): Promise<SandboxView> {
  if (desk === undefined) return nothing(null, false);
  try {
    return await desk.read();
  } catch (error) {
    return nothing(errorChain(error), true);
  }
}
