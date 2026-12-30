import {describe, expect, it} from 'vitest';

import {activityWords} from './ticket_activity.js';

const AT = '2026-12-22T15:00:00Z';

describe('activityWords', () => {
  it('says who made the ticket', () => {
    expect(
      activityWords({
        at: AT,
        who: 'grace@example.com',
        kind: 'ticket-made',
        what: 'T-12',
      })
    ).toBe('grace@example.com made the ticket.');
  });

  it('says who changed its words or its state', () => {
    expect(
      activityWords({
        at: AT,
        who: 'ada@example.com',
        kind: 'ticket-changed',
        what: 'T-12',
      })
    ).toBe('ada@example.com changed its words or its state.');
  });

  it('says a run moved the ticket to In progress where the record names nobody for the change', () => {
    expect(
      activityWords({at: AT, who: null, kind: 'ticket-changed', what: 'T-12'})
    ).toBe(
      'A run that names this ticket started, which moved it to In progress.'
    );
  });

  it('says who changed whom the ticket is given to', () => {
    expect(
      activityWords({
        at: AT,
        who: 'grace@example.com',
        kind: 'ticket-assigned',
        what: 'T-12',
      })
    ).toBe('grace@example.com changed whom it is given to.');
  });

  it('names the run a person added, as the record of use names it after the key', () => {
    expect(
      activityWords({
        at: AT,
        who: 'grace@example.com',
        kind: 'ticket-run-added',
        what: 'T-12, run r_1 of checkout c_9',
      })
    ).toBe('grace@example.com added a run: run r_1 of checkout c_9.');
  });

  it('names the run that was listed by itself, where the record names nobody for it', () => {
    expect(
      activityWords({
        at: AT,
        who: null,
        kind: 'ticket-run-added',
        what: 'T-12, run r_1 of checkout c_9',
      })
    ).toBe(
      'A run that names this ticket was listed on it: run r_1 of checkout c_9.'
    );
  });

  it('names the run a person removed', () => {
    expect(
      activityWords({
        at: AT,
        who: 'ada@example.com',
        kind: 'ticket-run-removed',
        what: 'T-12, run r_1 of checkout c_9',
      })
    ).toBe('ada@example.com removed a run: run r_1 of checkout c_9.');
  });

  it('ends the sentence where the record of use names no run after the key', () => {
    expect(
      activityWords({
        at: AT,
        who: 'ada@example.com',
        kind: 'ticket-run-removed',
        what: 'T-12',
      })
    ).toBe('ada@example.com removed a run.');
  });

  it('says Somebody where the record names nobody for what only a person does', () => {
    expect(
      activityWords({at: AT, who: null, kind: 'ticket-assigned', what: 'T-12'})
    ).toBe('Somebody changed whom it is given to.');
  });
});
