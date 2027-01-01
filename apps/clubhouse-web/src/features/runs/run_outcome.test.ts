import {describe, expect, it} from 'vitest';

import type {State} from '../../api/clubhouse_api.js';

import {isNotHeardFrom} from './run_outcome.js';

const run = (
  state: State
): {readonly state: State; readonly receivedAt: string} => ({
  state,
  receivedAt: '2026-12-22T15:00:00Z',
});

describe('isNotHeardFrom', () => {
  it.each([
    ['exactly 4 hours', '2026-12-22T19:00:00.000Z', false],
    ['a millisecond more than 4 hours', '2026-12-22T19:00:00.001Z', true],
  ])(
    'says of an active run whose latest record came %s before %s: %s',
    (_kind, now, expected) => {
      expect(isNotHeardFrom(run('active'), now)).toBe(expected);
    }
  );

  it.each(['paused', 'escalated', 'completed', 'failed', 'aborted'] as const)(
    'never says it of a run that is %s, however old its latest record',
    state => {
      expect(isNotHeardFrom(run(state), '2027-12-22T19:00:00Z')).toBe(false);
    }
  );

  it('does not say it where the time at the server is not known', () => {
    expect(isNotHeardFrom(run('active'), null)).toBe(false);
  });
});
