import {isIdOf, newId} from '@lilcaddie/shared';
import {describe, expect, it} from 'vitest';

import {ACTIONS, type ResidueView} from '../api.js';
import {
  ACTION_WORDS,
  actionOf,
  mayApprove,
  runApprovedBy,
  type ShownAction,
} from './actions.js';

describe('actionOf', () => {
  it('reads the commands a button may carry out', () => {
    expect(actionOf('lilcaddie approve r_abc123')).toEqual({
      action: 'approve',
      target: 'r_abc123',
    });
    expect(actionOf('lilcaddie reject d_9')).toEqual({
      action: 'reject',
      target: 'd_9',
    });
    expect(actionOf('lilcaddie abort r_abc123')).toEqual({
      action: 'abort',
      target: 'r_abc123',
    });
    expect(actionOf('lilcaddie trust')).toEqual({
      action: 'trust',
      target: null,
    });
  });

  it('leaves every other command to the terminal', () => {
    for (const command of [
      'lilcaddie approve',
      'lilcaddie approve r_1 --note "x"',
      'lilcaddie approve r_1; rm -rf .',
      'lilcaddie abort <run-id>',
      'lilcaddie reset',
      'lilcaddie trust --yes',
      ' lilcaddie trust',
      'lilcaddie start bugfix --goal "<what you want done>"',
      'sudo lilcaddie abort r_1',
    ]) {
      expect(actionOf(command), command).toBeNull();
    }
  });

  it('has words for every action', () => {
    expect(Object.keys(ACTION_WORDS).sort()).toEqual([...ACTIONS].sort());
  });
});

describe('runApprovedBy', () => {
  it('gives the run an approve button approves, so its dialog shows the run’s residue', () => {
    // Arrange
    const shown = actionOf('lilcaddie approve r_abc123');

    // Act
    const run = shown === null ? undefined : runApprovedBy(shown);

    // Assert
    expect(run).toBe('r_abc123');
  });

  it('gives no run for approving a decision: it has no residue to show', () => {
    // Arrange
    const shown = actionOf('lilcaddie approve d_abc123');

    // Act
    const run = shown === null ? undefined : runApprovedBy(shown);

    // Assert
    expect(run).toBeNull();
  });

  it('gives no run for rejecting, ending a run or agreeing to the definitions', () => {
    // Arrange
    const commands = [
      'lilcaddie reject d_abc123',
      'lilcaddie reject r_abc123',
      'lilcaddie abort r_abc123',
      'lilcaddie trust',
    ];

    // Act
    const runs = commands.map(command => {
      const shown = actionOf(command);
      return shown === null ? undefined : runApprovedBy(shown);
    });

    // Assert
    expect(runs).toEqual([null, null, null, null]);
  });

  it('tells a decision from every other kind of id as `@lilcaddie/shared` does', () => {
    // Arrange
    const kinds = ['run', 'decision', 'memory', 'work', 'waiver'] as const;
    const ids = kinds.map(kind => newId(kind));

    // Act
    const decided = ids.map(id => ({
      approvesARun: runApprovedBy({action: 'approve', target: id}) === id,
      isADecision: isIdOf('decision', id),
    }));

    // Assert
    expect(decided).toEqual([
      {approvesARun: true, isADecision: false},
      {approvesARun: false, isADecision: true},
      {approvesARun: true, isADecision: false},
      {approvesARun: true, isADecision: false},
      {approvesARun: true, isADecision: false},
    ]);
  });

  it('gives no run for an approval with no target', () => {
    // Arrange
    const shown = {action: 'approve', target: null} as const;

    // Act
    const run = runApprovedBy(shown);

    // Assert
    expect(run).toBeNull();
  });
});

/** A residue as a run's detail serves it, where it could be read. */
const READABLE: ResidueView = {
  entries: [
    'What this run rested on (1):',
    `- gate: "tested" passed, basis: reported (the agent's word)`,
  ],
  readable: true,
};

/** A residue as a run's detail serves it, where a record could not be read. */
const UNREADABLE: ResidueView = {
  entries: [
    "The run's residue could not be read: The record of a break-glass made by event #1 cannot be read, so the residue of its run cannot be given whole.",
    'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.',
  ],
  readable: false,
};

/** The action a shown command stands for; fails the test where it stands for none. */
function shownBy(command: string): ShownAction {
  const shown = actionOf(command);
  if (shown === null) throw new Error(`${command} stands for no action.`);
  return shown;
}

describe('mayApprove', () => {
  it('keeps approving a run off while its residue has not arrived', () => {
    // Arrange
    const shown = shownBy('lilcaddie approve r_abc123');

    // Act
    const may = mayApprove(shown, null);

    // Assert
    expect(may).toBe(false);
  });

  it('keeps approving a run off where its residue could not be read', () => {
    // Arrange
    const shown = shownBy('lilcaddie approve r_abc123');

    // Act
    const may = mayApprove(shown, UNREADABLE);

    // Assert
    expect(may).toBe(false);
  });

  it('lets a run be approved once its residue has arrived and could be read', () => {
    // Arrange
    const shown = shownBy('lilcaddie approve r_abc123');

    // Act
    const may = mayApprove(shown, READABLE);

    // Assert
    expect(may).toBe(true);
  });

  it('lets a decision be approved whatever the residue: a decision has none', () => {
    // Arrange
    const shown = shownBy('lilcaddie approve d_abc123');

    // Act
    const may = [null, UNREADABLE, READABLE].map(residue =>
      mayApprove(shown, residue)
    );

    // Assert
    expect(may).toEqual([true, true, true]);
  });

  it('lets rejecting, ending a run and agreeing to the definitions go ahead whatever the residue', () => {
    // Arrange
    const commands = [
      'lilcaddie reject d_abc123',
      'lilcaddie reject r_abc123',
      'lilcaddie abort r_abc123',
      'lilcaddie trust',
    ];

    // Act
    const may = commands.map(command =>
      [null, UNREADABLE, READABLE].map(residue =>
        mayApprove(shownBy(command), residue)
      )
    );

    // Assert
    expect(may).toEqual([
      [true, true, true],
      [true, true, true],
      [true, true, true],
      [true, true, true],
    ]);
  });
});
