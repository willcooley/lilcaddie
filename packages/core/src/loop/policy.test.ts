import {describe, expect, it} from 'vitest';

import {
  DEFAULT_POLICY,
  classifyDecision,
  decideAfterGates,
  type GateDecisionInput,
} from './policy.js';

const base: GateDecisionInput = {
  allPass: false,
  pendingApprovals: 0,
  attempt: 1,
  iteration: 1,
  hasNextPhase: true,
  policy: DEFAULT_POLICY,
};

describe('decideAfterGates', () => {
  it('advances when every gate passes and more phases remain', () => {
    expect(decideAfterGates({...base, allPass: true})).toMatchObject({
      action: 'advance',
      rule: 'gates.pass',
    });
  });

  it('completes when every gate passes on the final phase', () => {
    expect(
      decideAfterGates({...base, allPass: true, hasNextPhase: false})
    ).toMatchObject({action: 'complete'});
  });

  it('never completes while a decision is waiting for a human', () => {
    for (const hasNextPhase of [true, false]) {
      expect(
        decideAfterGates({
          ...base,
          allPass: true,
          hasNextPhase,
          pendingApprovals: 2,
        })
      ).toMatchObject({action: 'escalate', rule: 'decisions.pending-approval'});
    }
  });

  it('retries while attempts remain, then escalates by default', () => {
    const actions = [1, 2, 3, 4].map(
      attempt => decideAfterGates({...base, attempt, iteration: attempt}).action
    );
    expect(actions).toEqual(['retry', 'retry', 'retry', 'escalate']);
  });

  it('retry: 0 means one evaluation and no second chance', () => {
    expect(
      decideAfterGates({...base, attempt: 1, onFail: {retry: 0}})
    ).toMatchObject({action: 'escalate'});
  });

  it("uses the phase's own fallback once its retries are spent", () => {
    expect(
      decideAfterGates({...base, attempt: 2, onFail: {retry: 1, then: 'abort'}})
    ).toMatchObject({action: 'abort', rule: 'onFail.then.abort'});
    expect(
      decideAfterGates({
        ...base,
        attempt: 2,
        onFail: {retry: 1, then: {goto: 'reproduce'}},
      })
    ).toEqual({
      action: 'goto',
      target: 'reproduce',
      rule: 'onFail.then.goto',
      reason: 'Gates failed 2 times; returning to phase "reproduce".',
    });
  });

  it('a phase override of one field keeps the policy default for the other', () => {
    expect(
      decideAfterGates({...base, attempt: 3, onFail: {then: 'abort'}})
    ).toMatchObject({action: 'retry'});
    expect(
      decideAfterGates({...base, attempt: 4, onFail: {then: 'abort'}})
    ).toMatchObject({action: 'abort'});
  });

  it('the iteration budget outranks remaining retries and goto', () => {
    expect(
      decideAfterGates({
        ...base,
        attempt: 1,
        iteration: 30,
        onFail: {retry: 5, then: {goto: 'reproduce'}},
      })
    ).toMatchObject({action: 'escalate', rule: 'budget.maxIterations'});
  });

  it("a loop's own budget replaces the policy's", () => {
    expect(
      decideAfterGates({...base, iteration: 5, maxIterations: 5})
    ).toMatchObject({action: 'escalate', rule: 'budget.maxIterations'});
    expect(
      decideAfterGates({...base, iteration: 4, maxIterations: 5})
    ).toMatchObject({action: 'retry'});
  });

  it('an exhausted budget does not block a run whose gates pass', () => {
    expect(
      decideAfterGates({...base, allPass: true, iteration: 999})
    ).toMatchObject({action: 'advance'});
  });

  it('is pure: the same input gives the same decision', () => {
    const input = {...base, attempt: 2, iteration: 7};
    expect(decideAfterGates(input)).toEqual(decideAfterGates(input));
  });
});

describe('decideAfterGates: what the agent cannot change', () => {
  it('escalates a gate that could not be judged, before any retry is spent', () => {
    expect(
      decideAfterGates({...base, unjudged: true, attempt: 0})
    ).toMatchObject({action: 'escalate', rule: 'gate.unjudged'});
  });

  it('lets an approval that is all that is missing speak first', () => {
    expect(
      decideAfterGates({...base, awaitingApproval: true, unjudged: true})
    ).toMatchObject({action: 'escalate', rule: 'gate.approval'});
  });

  it('never lets an unjudged gate stand in the way of success', () => {
    expect(
      decideAfterGates({...base, allPass: true, unjudged: true})
    ).toMatchObject({action: 'advance'});
  });
});

describe('decideAfterGates: the breaker', () => {
  const guarded = {...DEFAULT_POLICY, stallAfter: 3};

  it('is off unless the policy sets it', () => {
    expect(DEFAULT_POLICY.stallAfter).toBe(0);
    expect(decideAfterGates({...base, repeats: 50})).toMatchObject({
      action: 'retry',
    });
  });

  it('escalates at the configured number of identical failures', () => {
    expect(
      decideAfterGates({...base, policy: guarded, repeats: 2})
    ).toMatchObject({action: 'retry'});
    expect(
      decideAfterGates({...base, policy: guarded, repeats: 3})
    ).toMatchObject({action: 'escalate', rule: 'breaker.stalled'});
  });

  it('escalates even where the phase would have gone back or aborted', () => {
    expect(
      decideAfterGates({
        ...base,
        policy: guarded,
        repeats: 3,
        attempt: 9,
        onFail: {retry: 0, then: {goto: 'plan'}},
      })
    ).toMatchObject({action: 'escalate', rule: 'breaker.stalled'});
  });

  it('gives way to the run budget, which is the harder limit', () => {
    expect(
      decideAfterGates({...base, policy: guarded, repeats: 3, iteration: 30})
    ).toMatchObject({action: 'escalate', rule: 'budget.maxIterations'});
  });
});

describe('classifyDecision', () => {
  it('applies a confident two-way door autonomously', () => {
    expect(
      classifyDecision(
        {reversibility: 'two-way', confidence: 0.9},
        DEFAULT_POLICY
      )
    ).toEqual({status: 'applied', rule: 'two-way.autonomous'});
  });

  it('applies at exactly the confidence threshold', () => {
    expect(
      classifyDecision(
        {reversibility: 'two-way', confidence: 0.5},
        DEFAULT_POLICY
      ).status
    ).toBe('applied');
  });

  it('holds a one-way door for a human however confident the agent is', () => {
    expect(
      classifyDecision(
        {reversibility: 'one-way', confidence: 1},
        DEFAULT_POLICY
      )
    ).toEqual({status: 'pending-approval', rule: 'one-way.requires-approval'});
  });

  it('holds a low-confidence two-way door', () => {
    expect(
      classifyDecision(
        {reversibility: 'two-way', confidence: 0.49},
        DEFAULT_POLICY
      )
    ).toEqual({status: 'pending-approval', rule: 'confidence<0.5'});
  });

  it('never treats a non-number confidence as confident', () => {
    expect(
      classifyDecision(
        {reversibility: 'two-way', confidence: Number.NaN},
        DEFAULT_POLICY
      ).status
    ).toBe('pending-approval');
  });

  it('holds every decision when the policy does not take the agent’s word', () => {
    const strict = {...DEFAULT_POLICY, decisionsRequireApproval: true};

    expect(
      classifyDecision({reversibility: 'two-way', confidence: 1}, strict)
    ).toEqual({status: 'pending-approval', rule: 'decisions.require-approval'});
  });

  it('lets a phase hold every decision, or none, whatever the policy says', () => {
    const decision = {reversibility: 'two-way', confidence: 1} as const;
    const strict = {...DEFAULT_POLICY, decisionsRequireApproval: true};

    expect(classifyDecision(decision, DEFAULT_POLICY, true)).toEqual({
      status: 'pending-approval',
      rule: 'phase.decisions.require-approval',
    });
    expect(classifyDecision(decision, strict, false).status).toBe('applied');
    expect(
      classifyDecision({reversibility: 'one-way', confidence: 1}, strict, false)
        .status
    ).toBe('pending-approval');
    expect(classifyDecision(decision, strict, undefined).rule).toBe(
      'decisions.require-approval'
    );
  });

  it('holds a run at its end while an agent’s waivers wait for a person, naming them', () => {
    // Arrange
    const input: GateDecisionInput = {
      ...base,
      allPass: true,
      hasNextPhase: false,
      unconfirmedWaivers: ['w_a', 'w_b'],
    };

    // Act
    const decision = decideAfterGates(input);

    // Assert
    expect(decision).toEqual({
      action: 'escalate',
      rule: 'waivers.unconfirmed',
      reason:
        'Gates pass, but 2 waiver(s) an agent recorded wait for a person: w_a, w_b. Confirm or refuse each with `lilcaddie waiver confirm <id>` or `lilcaddie waiver refuse <id>`, then approve the run.',
    });
  });

  it('holds a run with an unconfirmed waiver before it moves to a later phase', () => {
    // Arrange
    const input: GateDecisionInput = {
      ...base,
      allPass: true,
      hasNextPhase: true,
      unconfirmedWaivers: ['w_a'],
    };

    // Act
    const decision = decideAfterGates(input);

    // Assert
    expect(decision).toMatchObject({
      action: 'escalate',
      rule: 'waivers.unconfirmed',
    });
  });

  it('lets a run with no unconfirmed waiver move on to a later phase', () => {
    // Arrange
    const input: GateDecisionInput = {
      ...base,
      allPass: true,
      hasNextPhase: true,
      unconfirmedWaivers: [],
    };

    // Act
    const decision = decideAfterGates(input);

    // Assert
    expect(decision).toMatchObject({action: 'advance', rule: 'gates.pass'});
  });

  it('retries a failing phase as before while a waiver is unconfirmed', () => {
    // Arrange
    const input: GateDecisionInput = {
      ...base,
      allPass: false,
      unconfirmedWaivers: ['w_a'],
    };

    // Act
    const decision = decideAfterGates(input);

    // Assert
    expect(decision.action).toBe('retry');
  });

  it('completes a run at its end when no waiver waits for a person', () => {
    // Arrange
    const input: GateDecisionInput = {
      ...base,
      allPass: true,
      hasNextPhase: false,
      unconfirmedWaivers: [],
    };

    // Act
    const decision = decideAfterGates(input);

    // Assert
    expect(decision).toMatchObject({
      action: 'complete',
      rule: 'gates.pass.final',
    });
  });

  it('lets a policy opt out of one-way approval, but not out of confidence', () => {
    const lenient = {...DEFAULT_POLICY, oneWayRequiresApproval: false};
    expect(
      classifyDecision({reversibility: 'one-way', confidence: 0.9}, lenient)
        .status
    ).toBe('applied');
    expect(
      classifyDecision({reversibility: 'one-way', confidence: 0.1}, lenient)
        .status
    ).toBe('pending-approval');
  });
});
