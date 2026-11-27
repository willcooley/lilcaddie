// Bounded autonomy. Pure functions: same inputs → same decision, so every
// autonomous choice can be replayed and explained from the ledger.

/**
 * What to do after a phase's gates were evaluated.
 * `attempt` counts failed evaluations in this phase, including this one.
 */
export function decideAfterGates({ allPass, pendingApprovals, attempt, iteration, phase, policy, budget, hasNextPhase }) {
  const maxIterations = budget?.maxIterations ?? policy.maxIterations;
  if (allPass && pendingApprovals === 0) {
    return hasNextPhase
      ? { action: 'advance', rule: 'gates.pass', reason: 'All exit gates passed.' }
      : { action: 'complete', rule: 'gates.pass.final', reason: 'All exit gates of the final phase passed.' };
  }
  if (allPass) {
    return {
      action: 'escalate',
      rule: 'decisions.pending-approval',
      reason: `Gates pass, but ${pendingApprovals} decision(s) need human approval before the loop may continue.`,
    };
  }
  if (iteration >= maxIterations) {
    return { action: 'escalate', rule: 'budget.maxIterations', reason: `Iteration budget exhausted (${iteration}/${maxIterations}).` };
  }
  const onFail = { retry: policy.retry, then: policy.then, ...(phase.onFail || {}) };
  if (attempt <= onFail.retry) {
    return { action: 'retry', rule: 'onFail.retry', reason: `Gates failed (attempt ${attempt} of ${onFail.retry + 1}).` };
  }
  if (onFail.then && typeof onFail.then === 'object' && onFail.then.goto) {
    return { action: 'goto', target: onFail.then.goto, rule: 'onFail.then.goto', reason: `Gates failed ${attempt} times; returning to phase "${onFail.then.goto}".` };
  }
  if (onFail.then === 'abort') {
    return { action: 'abort', rule: 'onFail.then.abort', reason: `Gates failed ${attempt} times; loop policy is to abort.` };
  }
  return { action: 'escalate', rule: 'onFail.then.escalate', reason: `Gates failed ${attempt} times; a human needs to look.` };
}

/**
 * Classify a decision an agent made. Two-way doors at adequate confidence proceed
 * autonomously; one-way doors and low-confidence calls wait for a human.
 */
export function classifyDecision({ reversibility = 'two-way', confidence = 1 }, policy) {
  if (reversibility === 'one-way' && policy.oneWayRequiresApproval) {
    return { status: 'pending-approval', autonomous: false, rule: 'one-way.requires-approval' };
  }
  if (typeof confidence === 'number' && confidence < policy.minConfidence) {
    return { status: 'pending-approval', autonomous: false, rule: `confidence<${policy.minConfidence}` };
  }
  return { status: 'applied', autonomous: true, rule: 'two-way.autonomous' };
}
