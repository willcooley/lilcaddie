import type {Reversibility} from '../store/schema.js';
import type {OnFail} from './definition.js';

export interface Policy {
  readonly retry: number;
  readonly then: NonNullable<OnFail['then']>;
  readonly maxIterations: number;
  readonly minConfidence: number;
  readonly oneWayRequiresApproval: boolean;
  readonly decisionsRequireApproval: boolean;
  readonly stallAfter: number;
  readonly maxTokens: number;
}

export const DEFAULT_POLICY: Policy = {
  retry: 3,
  then: 'escalate',
  maxIterations: 30,
  minConfidence: 0.5,
  oneWayRequiresApproval: true,
  decisionsRequireApproval: false,
  stallAfter: 0,
  maxTokens: 0,
};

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

/** The rule of a decision made where the files changed while the gates ran. No judging is recorded with it. */
export const TREE_MOVED_RULE = 'tree.moved';
/** The same, where that used up the gate evaluations and the run went to a person. */
export const TREE_MOVED_BUDGET_RULE = 'tree.moved.maxIterations';

/** Says a decision follows no recorded judging of its own. */
export function followsNoJudging(rule: unknown): boolean {
  return rule === TREE_MOVED_RULE || rule === TREE_MOVED_BUDGET_RULE;
}

export interface GateDecisionInput {
  readonly allPass: boolean;
  readonly awaitingApproval?: boolean | undefined;
  readonly unjudged?: boolean | undefined;
  readonly repeats?: number | undefined;
  readonly pendingApprovals: number;
  /** The ids of the waivers an agent recorded in this run that no person has confirmed or refused. */
  readonly unconfirmedWaivers?: readonly string[] | undefined;
  readonly tokens?: number | undefined;
  readonly attempt: number;
  /** Gate evaluations since the run started or was last approved, this one included. */
  readonly iteration: number;
  readonly hasNextPhase: boolean;
  readonly policy: Policy;
  readonly onFail?: OnFail | undefined;
  readonly maxIterations?: number | undefined;
}

function times(count: number): string {
  return count === 1 ? 'once' : `${count} times`;
}

export function decideAfterGates(input: GateDecisionInput): GateDecision {
  const {allPass, pendingApprovals, attempt, iteration, policy} = input;
  const unconfirmed = input.unconfirmedWaivers ?? [];
  if (allPass && pendingApprovals === 0 && unconfirmed.length > 0) {
    return {
      action: 'escalate',
      rule: 'waivers.unconfirmed',
      reason: `Gates pass, but ${unconfirmed.length} waiver(s) an agent recorded wait for a person: ${unconfirmed.join(', ')}. Confirm or refuse each with \`lilcaddie waiver confirm <id>\` or \`lilcaddie waiver refuse <id>\`, then approve the run.`,
    };
  }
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
    return {
      action: 'escalate',
      rule: 'gate.approval',
      reason:
        'Every other gate passes; this phase needs human approval before the loop may continue.',
    };
  }
  if (input.unjudged === true) {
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
      reason: `Gate evaluation budget used up (${iteration} of ${maxIterations} since the run started or was last approved).`,
    };
  }
  const tokens = input.tokens ?? 0;
  if (policy.maxTokens > 0 && tokens >= policy.maxTokens) {
    return {
      action: 'escalate',
      rule: 'budget.maxTokens',
      reason: `Token budget exhausted (${tokens} of ${policy.maxTokens} recorded), and the gates still fail; a human needs to look.`,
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
  readonly status: 'applied' | 'pending-approval';
  readonly rule: string;
}

export function classifyDecision(
  decision: {
    readonly reversibility: Reversibility;
    readonly confidence: number;
  },
  policy: Policy,
  phaseRequiresApproval?: boolean
): DecisionClass {
  if (phaseRequiresApproval === true) {
    return {
      status: 'pending-approval',
      rule: 'phase.decisions.require-approval',
    };
  }
  if (phaseRequiresApproval === undefined && policy.decisionsRequireApproval) {
    return {status: 'pending-approval', rule: 'decisions.require-approval'};
  }
  if (decision.reversibility === 'one-way' && policy.oneWayRequiresApproval) {
    return {status: 'pending-approval', rule: 'one-way.requires-approval'};
  }
  if (!(decision.confidence >= policy.minConfidence)) {
    return {
      status: 'pending-approval',
      rule: `confidence<${policy.minConfidence}`,
    };
  }
  return {status: 'applied', rule: 'two-way.autonomous'};
}
