import type {Action, ResidueView} from '../api.js';

/** A command a page shows that a button may carry out instead. */
export interface ShownAction {
  readonly action: Action;
  readonly target: string | null;
}

const WITH_A_TARGET = ['approve', 'reject', 'abort'] as const;
const WITH_TARGET = /^lilcaddie (approve|reject|abort) ([A-Za-z0-9_-]+)$/;
const TRUST = 'lilcaddie trust';

/**
 * The action a shown command stands for, when it is one a button may do:
 * exactly `lilcaddie approve|reject|abort <id>` or `lilcaddie trust`. A
 * command with anything more on it is left to the terminal.
 */
export function actionOf(command: string): ShownAction | null {
  if (command === TRUST) return {action: 'trust', target: null};
  const found = WITH_TARGET.exec(command);
  const action = WITH_A_TARGET.find(known => known === found?.[1]);
  const target = found?.[2];
  return action === undefined || target === undefined ? null : {action, target};
}

/**
 * How a decision's id begins, as `isIdOf` in `@lilcaddie/shared` reads it.
 * The page cannot import that module (it needs `node:crypto`), and a shown
 * command carries only the id.
 */
const DECISION_ID_START = 'd_';

/**
 * The run a shown action approves, or null where it approves a decision or
 * does something else. The prefix decides only whether the dialog reads a
 * residue; the viewer's server checks the whole id before it approves.
 */
export function runApprovedBy(shown: ShownAction): string | null {
  return shown.action === 'approve' &&
    shown.target !== null &&
    !shown.target.startsWith(DECISION_ID_START)
    ? shown.target
    : null;
}

/**
 * Whether the dialog may do a shown action, given the residue read for it so
 * far (null until it arrives): approving a run waits for a residue that could
 * be read; every other action goes ahead.
 */
export function mayApprove(
  shown: ShownAction,
  residue: ResidueView | null
): boolean {
  return runApprovedBy(shown) === null || residue?.readable === true;
}

interface Wording {
  readonly button: string;
  readonly title: string;
  readonly says: string;
  readonly note: string | null;
  readonly danger: boolean;
}

export const ACTION_WORDS: Readonly<Record<Action, Wording>> = {
  approve: {
    button: 'Approve',
    title: 'Approve this?',
    says: 'It goes ahead, recorded as approved by you.',
    note: 'A note to record with it (optional)',
    danger: false,
  },
  reject: {
    button: 'Reject',
    title: 'Reject this?',
    says: 'The decision is refused, recorded as rejected by you.',
    note: 'A note to record with it (optional)',
    danger: true,
  },
  abort: {
    button: 'End the run',
    title: 'End this run?',
    says: 'The run ends without completing. It cannot be started again; a new run can.',
    note: 'Why it is ended (optional)',
    danger: true,
  },
  trust: {
    button: 'Agree',
    title: 'Agree to run these definitions?',
    says: 'lilcaddie will run what this repository defines, for you and for an agent working here. It is the same decision as running a script someone sent you: read the files first.',
    note: null,
    danger: false,
  },
};
