import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {parseId} from '@lilcaddie/shared';

import {appendEvent, latestEvents} from './ledger.js';
import {openStore, type Store} from './store.js';

const RUN = parseId('run', 'r_000000000000');
const MORE_THAN_A_PAGE = 520;

let store: Store;

beforeEach(() => {
  store = openStore(':memory:');
});

afterEach(() => {
  store.close();
});

describe('latestEvents', () => {
  it('gives the last events of a ledger longer than a page, newest first', () => {
    // Arrange
    store.write(tx => {
      for (let n = 1; n <= MORE_THAN_A_PAGE; n++) {
        appendEvent(tx, {kind: 'agent.message', actor: 'test', payload: {n}});
      }
    });

    // Act
    const found = latestEvents(store.db, {limit: 3});

    // Assert
    expect(found.map(event => event.payload['n'])).toEqual([520, 519, 518]);
  });

  it('gives the kinds left out no room in the page', () => {
    // Arrange
    store.write(tx => {
      appendEvent(tx, {kind: 'work.added', actor: 'test', payload: {}});
      for (let n = 1; n <= MORE_THAN_A_PAGE; n++) {
        appendEvent(tx, {
          kind: 'activity.recorded',
          actor: 'test',
          payload: {n},
        });
      }
    });

    // Act
    const found = latestEvents(store.db, {
      without: ['activity.recorded'],
      limit: 3,
    });

    // Assert
    expect(found.map(event => event.kind)).toEqual(['work.added']);
  });

  it('gives only the events of the run it is asked for', () => {
    // Arrange
    store.write(tx => {
      appendEvent(tx, {
        kind: 'agent.message',
        actor: 'test',
        runId: RUN,
        payload: {},
      });
      appendEvent(tx, {kind: 'work.added', actor: 'test', payload: {}});
    });

    // Act
    const found = latestEvents(store.db, {runId: RUN});

    // Assert
    expect(found.map(event => event.kind)).toEqual(['agent.message']);
  });
});
