/**
 * Bounded autonomy. Pure functions: the same inputs always give the same
 * decision, so every autonomous choice can be replayed from the ledger and
 * explained.
 */
import type {Reversibility} from '../store/schema.js';
import type {OnFail} from './definition.js';

export interface Policy {
  /** Failed gate evaluations allowed per phase before `then` applies. */
  readonly retry: number;
  readonly then: NonNullable<OnFail['then']>;
  /** Hard cap on gate evaluations per run. */
  readonly maxIterations: number;
  /** Agent decisions below this confidence wait for a human. */
  readonly minConfidence: number;
  /** Irreversible agent decisions always wait for a human. */
  readonly oneWayRequiresApproval: boolean;
  /**
   * The breaker: escalate once a phase's gates have failed this many times
   * running in exactly the same way, whatever retries remain. Trying again is
   * only worth it while something changes. 0 switches it off.
   */
  readonly stallAfter: number;
}

export const DEFAULT_POLICY: Policy = {
  retry: 3,
  then: 'escalate',
  maxIterations: 30,
  minConfidence: 0.5,
  oneWayRequiresApproval: true,
  stallAfter: 0,
};

/** What happens to a run after its current phase's gates were evaluated. */
export type GateDecision =
  | {readonly action: 'advance'; readonly rule: string; readonly reason: string}
  | {
      readonly action: 'complete';
      readonly rule: string;
      readonly reason: string;
    }
  | {readonly action: 'retry'; readonly rule: string; readonly reason: string}
  | {
      readonly action: 'goto';
      readonly target: string;
      readonly rule: string;
      readonly reason: string;
    }
  | {
      readonly action: 'escalate';
      readonly rule: string;
      readonly reason: string;
    }
  | {readonly action: 'abort'; readonly rule: string; readonly reason: string};

export interface GateDecisionInput {
  readonly allPass: boolean;
  /**
   * True when gates fail and every failing gate is an approval gate: nothing
   * the agent can do would change the outcome.
   */
  readonly awaitingApproval?: boolean | undefined;
  /**
   * True when a gate that blocks the phase could not be judged at all, and
   * every other blocking gate is one the agent cannot change either (another
   * unjudged gate, or an approval). Nothing the agent does would help.
   */
  readonly unjudged?: boolean | undefined;
  /**
   * How many evaluations in a row, ending with this one, failed in exactly
   * the same way: the same gates, with the same messages. 1 when this
   * failure differs from the one before it.
   */
  readonly repeats?: number | undefined;
  /** Agent decisions in this run still waiting for a human. */
  readonly pendingApprovals: number;
  /** Failed evaluations in this phase, including this one. */
  readonly attempt: number;
  /** Gate evaluations in this run, including this one. */
  readonly iteration: number;
  readonly hasNextPhase: boolean;
  readonly policy: Policy;
  /** The phase's own override of the policy, if any. */
  readonly onFail?: OnFail | undefined;
  /** The loop's own iteration budget, if any. */
  readonly maxIterations?: number | undefined;
}

/** "once", "2 times": a count as a person would say it. */
function times(count: number): string {
  return count === 1 ? 'once' : `${count} times`;
}

/**
 * Decides what a run does next. Order matters and is part of the contract:
 * success first, then pending approvals, then a phase that only lacks its
 * approval, then a gate that could not be judged, then the run budget, then
 * the breaker for a phase that keeps failing identically, then the phase's
 * retry allowance, and only then the phase's fallback.
 */
export function decideAfterGates(input: GateDecisionInput): GateDecision {
  const {allPass, pendingApprovals, attempt, iteration, policy} = input;
  if (allPass && pendingApprovals === 0) {
    return input.hasNextPhase
      ? {
          action: 'advance',
          rule: 'gates.pass',
          reason: 'All exit gates passed.',
        }
      : {
          action: 'complete',
          rule: 'gates.pass.final',
          reason: 'All exit gates of the final phase passed.',
        };
  }
  if (allPass) {
    return {
      action: 'escalate',
      rule: 'decisions.pending-approval',
      reason: `Gates pass, but ${pendingApprovals} decision(s) need human approval before the loop may continue.`,
    };
  }
  if (input.awaitingApproval === true) {
    // Retrying cannot help, and sending the agent back would spend its whole
    // budget on a gate only a human can open.
    return {
      action: 'escalate',
      rule: 'gate.approval',
      reason:
        'Every other gate passes; this phase needs human approval before the loop may continue.',
    };
  }
  if (input.unjudged === true) {
    // The same reasoning as for an approval: the agent cannot install a
    // missing tool or supply a missing baseline by doing the work again.
    return {
      action: 'escalate',
      rule: 'gate.unjudged',
      reason:
        'A gate could not be judged at all, and nothing done in this phase would change that; a human needs to look.',
    };
  }
  const maxIterations = input.maxIterations ?? policy.maxIterations;
  if (iteration >= maxIterations) {
    return {
      action: 'escalate',
      rule: 'budget.maxIterations',
      reason: `Iteration budget exhausted (${iteration}/${maxIterations}).`,
    };
  }
  const repeats = input.repeats ?? 1;
  if (policy.stallAfter > 0 && repeats >= policy.stallAfter) {
    return {
      action: 'escalate',
      rule: 'breaker.stalled',
      reason: `The same gates failed with the same messages ${times(repeats)} running, so trying again is not changing anything; a human needs to look.`,
    };
  }
  const retry = input.onFail?.retry ?? policy.retry;
  const then = input.onFail?.then ?? policy.then;
  if (attempt <= retry) {
    return {
      action: 'retry',
      rule: 'onFail.retry',
      reason: `Gates failed (attempt ${attempt} of ${retry + 1}).`,
    };
  }
  if (typeof then === 'object') {
    return {
      action: 'goto',
      target: then.goto,
      rule: 'onFail.then.goto',
      reason: `Gates failed ${times(attempt)}; returning to phase "${then.goto}".`,
    };
  }
  switch (then) {
    case 'abort':
      return {
        action: 'abort',
        rule: 'onFail.then.abort',
        reason: `Gates failed ${times(attempt)}; the loop's policy is to abort.`,
      };
    case 'escalate':
      return {
        action: 'escalate',
        rule: 'onFail.then.escalate',
        reason: `Gates failed ${times(attempt)}; a human needs to look.`,
      };
  }
}

export interface DecisionClass {
  /** `applied` proceeds at once; `pending-approval` blocks completion. */
  readonly status: 'applied' | 'pending-approval';
  readonly rule: string;
}

/**
 * Classifies a decision an agent made. Two-way doors at adequate confidence
 * proceed autonomously; one-way doors and low-confidence calls wait.
 */
export function classifyDecision(
  decision: {
    readonly reversibility: Reversibility;
    readonly confidence: number;
  },
  policy: Policy
): DecisionClass {
  if (decision.reversibility === 'one-way' && policy.oneWayRequiresApproval) {
    return {status: 'pending-approval', rule: 'one-way.requires-approval'};
  }
  // NaN compares false with everything, so test for "adequate" and negate:
  // a confidence that is not a real number must never count as confident.
  if (!(decision.confidence >= policy.minConfidence)) {
    return {
      status: 'pending-approval',
      rule: `confidence<${policy.minConfidence}`,
    };
  }
  return {status: 'applied', rule: 'two-way.autonomous'};
}
