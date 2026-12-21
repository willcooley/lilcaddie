import fc from 'fast-check';
import {describe, expect, it} from 'vitest';

import {
  DEFAULT_POLICY,
  decideAfterGates,
  type GateDecisionInput,
} from './policy.js';
import {modelDecision} from './policy_model.js';

/** The same cases are generated on every run, so a failure can be seen again. */
const SEED = 20_261_218;
const CASES = 1000;

/** A failing case is reduced to the first choice of each alternative, whichever was generated. */
const SHRINK_TO_FIRST = {withCrossShrink: true};

/** True one time in four, so the rules that come after a failing gate are reached often. */
const seldom = fc.oneof(
  SHRINK_TO_FIRST,
  {weight: 3, arbitrary: fc.constant(false)},
  {weight: 1, arbitrary: fc.constant(true)}
);

/** Zero, which switches a limit off or means nothing waits, as often as any other value. */
const oftenZero = (max: number): fc.Arbitrary<number> =>
  fc.oneof(SHRINK_TO_FIRST, fc.constant(0), fc.integer({min: 1, max}));

/** Zero, one and two as often as any other value, so a budget is met, missed and passed by a single token often. */
const oftenSmall = (min: number, max: number): fc.Arbitrary<number> =>
  fc.oneof(
    SHRINK_TO_FIRST,
    fc.constant(0),
    fc.constant(1),
    fc.constant(2),
    fc.integer({min, max})
  );

const fallback = fc.oneof(
  SHRINK_TO_FIRST,
  fc.constant('escalate' as const),
  fc.constant('abort' as const),
  fc.record({goto: fc.constantFrom('plan', 'build')})
);

const policy = fc.record({
  retry: fc.integer({min: 0, max: 5}),
  then: fallback,
  maxIterations: fc.integer({min: 1, max: 60}),
  minConfidence: fc.constantFrom(0, 0.5, 1),
  oneWayRequiresApproval: fc.boolean(),
  decisionsRequireApproval: fc.boolean(),
  stallAfter: oftenZero(5),
  maxTokens: oftenSmall(1, 1000),
});

/** Every field of what the policy is asked, the optional ones both there and not. */
const decisionInput: fc.Arbitrary<GateDecisionInput> = fc.record(
  {
    allPass: seldom,
    awaitingApproval: seldom,
    unjudged: seldom,
    repeats: fc.integer({min: 1, max: 6}),
    pendingApprovals: oftenZero(3),
    unconfirmedWaivers: fc.array(fc.constantFrom('waiver_a', 'waiver_b'), {
      maxLength: 3,
    }),
    tokens: oftenSmall(0, 2000),
    attempt: fc.integer({min: 1, max: 12}),
    iteration: fc.integer({min: 1, max: 30}),
    hasNextPhase: fc.boolean(),
    policy,
    onFail: fc.record(
      {retry: fc.integer({min: 0, max: 10}), then: fallback},
      {requiredKeys: []}
    ),
    maxIterations: fc.integer({min: 1, max: 60}),
  },
  {
    requiredKeys: [
      'allPass',
      'pendingApprovals',
      'attempt',
      'iteration',
      'hasNextPhase',
      'policy',
    ],
  }
);

/** What the policy and its model must agree on: the reason is prose, and is the policy's alone. */
function essence(decision: {
  readonly action: string;
  readonly rule: string;
  readonly target?: string | undefined;
}): {action: string; rule: string; target: string | undefined} {
  return {
    action: decision.action,
    rule: decision.rule,
    target: decision.target,
  };
}

describe('the decision made after gates are judged, against a plain model of the loop policy', () => {
  it('is the same as the model’s in action, rule and target for 1,000 generated cases', () => {
    // Arrange
    const agrees = fc.property(decisionInput, input => {
      expect(essence(decideAfterGates(input))).toEqual(
        essence(modelDecision(input))
      );
    });

    // Act
    const outcome = fc.check(agrees, {numRuns: CASES, seed: SEED});

    // Assert
    expect(fc.defaultReportMessage(outcome)).toBeUndefined();
    expect(outcome.numRuns).toBe(1000);
  });

  it('fails with the smallest case found when a generated case makes the decision differ from the model', () => {
    // Arrange
    // A fault planted in the model: it completes the run wherever it should advance.
    const faultyAction = (input: GateDecisionInput): string => {
      const {action} = modelDecision(input);
      return action === 'advance' ? 'complete' : action;
    };
    const agrees = fc.property(
      decisionInput,
      input => decideAfterGates(input).action === faultyAction(input)
    );

    // Act
    const outcome = fc.check(agrees, {numRuns: CASES, seed: SEED});

    // Assert
    expect(outcome.failed).toBe(true);
    expect(outcome.counterexample).toEqual([
      {
        allPass: true,
        pendingApprovals: 0,
        attempt: 1,
        iteration: 1,
        hasNextPhase: true,
        policy: {
          retry: 0,
          then: 'escalate',
          maxIterations: 1,
          minConfidence: 0,
          oneWayRequiresApproval: false,
          decisionsRequireApproval: false,
          stallAfter: 0,
          maxTokens: 0,
        },
      },
    ]);
  });
});

describe('the token budget in the decision made after gates are judged', () => {
  /** Failing gates in a run whose first retry is not spent, under a budget of one token. */
  const failingUnderOneToken = (
    tokens: number | undefined
  ): GateDecisionInput => ({
    allPass: false,
    pendingApprovals: 0,
    attempt: 1,
    iteration: 1,
    hasNextPhase: true,
    ...(tokens === undefined ? {} : {tokens}),
    policy: {...DEFAULT_POLICY, retry: 3, maxTokens: 1},
  });

  it.each([
    ['no tokens recorded', undefined, {action: 'retry', rule: 'onFail.retry'}],
    ['0 tokens', 0, {action: 'retry', rule: 'onFail.retry'}],
    ['exactly 1 token', 1, {action: 'escalate', rule: 'budget.maxTokens'}],
    ['2 tokens', 2, {action: 'escalate', rule: 'budget.maxTokens'}],
  ])(
    'is the same as the model’s, and as the guide says, with %s against a budget of 1',
    (_, tokens, expected) => {
      // Arrange
      const input = failingUnderOneToken(tokens);

      // Act
      const decided = essence(decideAfterGates(input));

      // Assert
      expect(decided).toEqual({...expected, target: undefined});
      expect(essence(modelDecision(input))).toEqual({
        ...expected,
        target: undefined,
      });
    }
  );

  it('is changed for some generated case when tokens not recorded are counted as 1 instead of 0', () => {
    // Arrange
    // A fault planted in the policy: what is not recorded counts as one token.
    const unrecordedAsOne = (input: GateDecisionInput): GateDecisionInput =>
      input.tokens === undefined ? {...input, tokens: 1} : input;
    const unchanged = fc.property(decisionInput, input => {
      expect(essence(decideAfterGates(unrecordedAsOne(input)))).toEqual(
        essence(decideAfterGates(input))
      );
    });

    // Act
    const outcome = fc.check(unchanged, {numRuns: CASES, seed: SEED});

    // Assert
    expect(outcome.failed).toBe(true);
  });
});
