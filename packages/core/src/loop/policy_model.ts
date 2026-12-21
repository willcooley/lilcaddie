import type {GateDecision, GateDecisionInput} from './policy.js';

interface ModelDecision {
  readonly action: GateDecision['action'];
  readonly target?: string | undefined;
  readonly rule: string;
}

interface PolicyRule {
  readonly rule: string;
  readonly action: GateDecision['action'];
  readonly applies: (input: GateDecisionInput) => boolean;
}

/*
 * What the guide leaves unsaid, and what is taken for it. Each value below is
 * read from `decideAfterGates` because the guide does not decide the case:
 *
 * - The rule ids (`gates.pass`, `budget.maxTokens`, ...): the guide names
 *   outcomes, never ids; `waivers.unconfirmed` alone is in ARCHITECTURE.md.
 * - Gates pass while both a decision and a waiver wait for a person: both
 *   escalate; the decision's rule is named first.
 * - A decision waiting while gates fail: the guide says such a decision
 *   blocks completion, not a retry, so the failing rules below decide.
 * - A failing approval gate and an unjudged gate together, and either against
 *   a spent budget: approval first, then unjudged, then the budgets.
 * - The order of the three budgets: iterations, then tokens, then the breaker.
 * - The gate-evaluation budget reaching its end on an evaluation that passes:
 *   the guide states it under "What happens when gates fail", so a passing
 *   phase still advances.
 * - Tokens not recorded count as 0; a failure with no repeat count is its
 *   first.
 * - A phase's `onFail` that sets only one of `retry` and `then`: the other
 *   comes from the policy, field by field.
 * - `minConfidence`, `oneWayRequiresApproval` and `decisionsRequireApproval`
 *   decide whether a decision waits, not this decision; it reads only the
 *   count of those waiting.
 */

/** A limit set to this is switched off. */
const NO_LIMIT = 0;
const TOKENS_UNRECORDED = 0;
const FIRST_FAILURE = 1;

type Fallback = GateDecisionInput['policy']['then'];

function retriesAllowed(input: GateDecisionInput): number {
  return input.onFail?.retry ?? input.policy.retry;
}

function fallback(input: GateDecisionInput): Fallback {
  return input.onFail?.then ?? input.policy.then;
}

function gotoTarget(input: GateDecisionInput): string | undefined {
  const then = fallback(input);
  return typeof then === 'object' ? then.goto : undefined;
}

function passesWithNoDecisionWaiting(input: GateDecisionInput): boolean {
  return input.allPass && input.pendingApprovals === 0;
}

/**
 * The loop policy as docs/GUIDE.md states it, in order: the first rule whose
 * condition holds decides, so each may rely on those above it not applying.
 */
const RULES: readonly PolicyRule[] = [
  // ARCHITECTURE.md "5. Bounded autonomy": a pending decision "blocks completion until a human approves".
  {
    rule: 'decisions.pending-approval',
    action: 'escalate',
    applies: input => input.allPass && input.pendingApprovals > 0,
  },
  // GUIDE "Gates", a finding can be waived: "the run goes no further while one waits".
  {
    rule: 'waivers.unconfirmed',
    action: 'escalate',
    applies: input =>
      passesWithNoDecisionWaiting(input) &&
      (input.unconfirmedWaivers ?? []).length > 0,
  },
  // GUIDE "The words" and "Your first loop": all gates pass and a phase follows.
  {
    rule: 'gates.pass',
    action: 'advance',
    applies: input => passesWithNoDecisionWaiting(input) && input.hasNextPhase,
  },
  // GUIDE "Your first loop": "All exit gates of the final phase passed."
  {
    rule: 'gates.pass.final',
    action: 'complete',
    applies: passesWithNoDecisionWaiting,
  },
  // ARCHITECTURE.md "5. Bounded autonomy": only approval gates fail, so no attempt is spent.
  {
    rule: 'gate.approval',
    action: 'escalate',
    applies: input => input.awaitingApproval === true,
  },
  // GUIDE "Gates", three outcomes: "no retry is spent and the run goes straight to a person".
  {
    rule: 'gate.unjudged',
    action: 'escalate',
    applies: input => input.unjudged === true,
  },
  // GUIDE "What happens when gates fail": a run stops after maxIterations; a loop's budget overrides it.
  {
    rule: 'budget.maxIterations',
    action: 'escalate',
    applies: input =>
      input.iteration >= (input.maxIterations ?? input.policy.maxIterations),
  },
  // GUIDE "What happens when gates fail": maxTokens, off at 0, "escalates and is not tried again".
  {
    rule: 'budget.maxTokens',
    action: 'escalate',
    applies: input =>
      input.policy.maxTokens > NO_LIMIT &&
      (input.tokens ?? TOKENS_UNRECORDED) >= input.policy.maxTokens,
  },
  // GUIDE "What happens when gates fail": stallAfter, off at 0, escalates "whatever retries remain".
  {
    rule: 'breaker.stalled',
    action: 'escalate',
    applies: input =>
      input.policy.stallAfter > NO_LIMIT &&
      (input.repeats ?? FIRST_FAILURE) >= input.policy.stallAfter,
  },
  // GUIDE "What happens when gates fail": retry 3 retries three failures; a phase's onFail overrides it.
  {
    rule: 'onFail.retry',
    action: 'retry',
    applies: input => input.attempt <= retriesAllowed(input),
  },
  // GUIDE "A phase": onFail's `then` may be {"goto": "<phase id>"}.
  {
    rule: 'onFail.then.goto',
    action: 'goto',
    applies: input => gotoTarget(input) !== undefined,
  },
  // GUIDE "A phase": onFail's `then` may be "abort".
  {
    rule: 'onFail.then.abort',
    action: 'abort',
    applies: input => fallback(input) === 'abort',
  },
];

// GUIDE "What happens when gates fail": with retries spent, "the fourth failure escalates the run to a human".
const OTHERWISE: Pick<PolicyRule, 'rule' | 'action'> = {
  rule: 'onFail.then.escalate',
  action: 'escalate',
};

/**
 * The decision the loop policy makes after gates are judged, read off a table
 * written from the guide and not from `decideAfterGates`, so that the two can
 * be compared; it gives no reason, which is prose and the policy's alone.
 */
export function modelDecision(input: GateDecisionInput): ModelDecision {
  const {rule, action} =
    RULES.find(candidate => candidate.applies(input)) ?? OTHERWISE;
  return action === 'goto'
    ? {action, rule, target: gotoTarget(input)}
    : {action, rule};
}
