import {describe, expect, it} from 'vitest';

import type {ListedTicket, RunEverywhere} from './clubhouse_api.js';
import {
  BOARD_COLUMNS,
  columnOf,
  commandToStartOn,
  isNotHeardFrom,
  isReadyToAccept,
  STATE_OF_COLUMN,
  whyItNeedsYou,
} from './ticket_standing.js';

const AT = '2026-12-22T15:00:00Z';

function run(
  state: RunEverywhere['state'],
  mark: RunEverywhere['mark'] = 'verified'
): RunEverywhere {
  return {
    checkout: 'c_1',
    repository: 'acme/shop',
    id: 'r_1',
    loop: 'feature',
    state,
    mark,
    receivedAt: AT,
    checkedAt: AT,
  };
}

function ticket(
  state: ListedTicket['state'],
  latestRun: RunEverywhere | null
): ListedTicket {
  return {
    key: 'T-1',
    title: 'Refund by line item',
    state,
    assignee: null,
    assigneeInProject: false,
    project: {id: 'p_1', name: 'Shop'},
    changedAt: AT,
    latestRun,
  };
}

describe('columnOf', () => {
  it('puts an open ticket in Ready, whatever its latest run says', () => {
    expect(columnOf(ticket('open', null))).toBe('ready');
    expect(columnOf(ticket('open', run('failed')))).toBe('ready');
  });

  it('puts a done ticket in Done, whatever its latest run says', () => {
    expect(columnOf(ticket('done', run('failed', 'not verified')))).toBe(
      'done'
    );
  });

  it('puts a ticket under way with no run, or with a run that is active or paused, in Agent working', () => {
    expect(columnOf(ticket('in progress', null))).toBe('working');
    expect(columnOf(ticket('in progress', run('active')))).toBe('working');
    expect(columnOf(ticket('in progress', run('paused')))).toBe('working');
  });

  it.each(['escalated', 'failed', 'aborted', 'completed'] as const)(
    'puts a ticket under way whose latest run is %s in Needs you',
    state => {
      expect(columnOf(ticket('in progress', run(state)))).toBe('needs you');
    }
  );

  it('puts a ticket under way whose latest run could not be verified in Needs you, though the run is active', () => {
    expect(columnOf(ticket('in progress', run('active', 'not verified')))).toBe(
      'needs you'
    );
  });
});

describe('whyItNeedsYou', () => {
  it('says the run is waiting for a person', () => {
    expect(whyItNeedsYou(ticket('in progress', run('escalated')))).toBe(
      'Its run is waiting for a person.'
    );
  });

  it('says the run failed', () => {
    expect(whyItNeedsYou(ticket('in progress', run('failed')))).toBe(
      'Its run failed.'
    );
  });

  it('says the run was aborted', () => {
    expect(whyItNeedsYou(ticket('in progress', run('aborted')))).toBe(
      'Its run was aborted.'
    );
  });

  it('says the run completed and what is left to a person', () => {
    expect(whyItNeedsYou(ticket('in progress', run('completed')))).toBe(
      'Its run completed. Look at what it did, then accept it as done or send it back.'
    );
  });

  it('says the record could not be verified before anything the run’s state says', () => {
    expect(
      whyItNeedsYou(ticket('in progress', run('completed', 'not verified')))
    ).toBe('The record of its latest run could not be verified.');
  });

  it('gives no reason for a ticket that is open or done', () => {
    expect(whyItNeedsYou(ticket('open', run('failed')))).toBeNull();
    expect(whyItNeedsYou(ticket('done', run('failed')))).toBeNull();
  });
});

describe('isReadyToAccept', () => {
  it('holds for a ticket under way whose latest run completed with a record that agrees with itself', () => {
    expect(isReadyToAccept(ticket('in progress', run('completed')))).toBe(true);
    expect(
      isReadyToAccept(ticket('in progress', run('completed', 'signed')))
    ).toBe(true);
  });

  it('does not hold where the completed run’s record could not be verified', () => {
    expect(
      isReadyToAccept(ticket('in progress', run('completed', 'not verified')))
    ).toBe(false);
  });

  it('does not hold while the run is not completed, nor for a ticket that is not under way', () => {
    expect(isReadyToAccept(ticket('in progress', run('escalated')))).toBe(
      false
    );
    expect(isReadyToAccept(ticket('open', run('completed')))).toBe(false);
    expect(isReadyToAccept(ticket('done', run('completed')))).toBe(false);
  });
});

describe('the columns', () => {
  it('give a ticket put in them the state its column stands for, and none for Needs you', () => {
    expect(BOARD_COLUMNS.map(column => STATE_OF_COLUMN[column])).toEqual([
      'open',
      'in progress',
      null,
      'done',
    ]);
  });

  it('agree with where a ticket in that state and with no run stands', () => {
    for (const column of BOARD_COLUMNS) {
      const state = STATE_OF_COLUMN[column];
      if (state !== null) expect(columnOf(ticket(state, null))).toBe(column);
    }
  });
});

describe('commandToStartOn', () => {
  it('names the ticket by its key, and leaves the goal for the person to write', () => {
    expect(commandToStartOn('T-12')).toBe(
      'lilcaddie start feature --goal "<what to build>" --ticket T-12'
    );
  });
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
