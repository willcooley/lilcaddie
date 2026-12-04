import {describe, expect, it} from 'vitest';

import {ACTIONS} from '../api.js';
import {ACTION_WORDS, actionOf} from './actions.js';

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
