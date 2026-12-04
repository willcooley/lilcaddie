import {describe, expect, it} from 'vitest';

import type {MemoryId, RunId} from '@lilcaddie/shared';

import {stillShown, type LaterRun} from './decay.js';
import type {Memory} from './memory.js';

const OWN_RUN = 'r_mf3k2a1b9c' as RunId;
const OTHER_RUN = 'r_mf3k2a1b9d' as RunId;
const WRITTEN = '2026-01-02T03:04:05.000Z';

function memory(given: Partial<Memory> = {}): Memory {
  return {
    id: 'm_mf3k2a1b9c' as MemoryId,
    scope: 'loop:feature',
    kind: 'decision',
    key: null,
    content: 'Which retry strategy? → backoff (Matches the client.)',
    tags: [],
    sourceRun: OWN_RUN,
    createdAt: WRITTEN,
    state: 'active',
    retiredReason: null,
    stale: [],
    ...given,
  };
}

function later(count: number, loop = 'feature'): LaterRun[] {
  return Array.from({length: count}, (_, index) => ({
    loop,
    startedAt: `2026-01-03T00:00:${String(index).padStart(2, '0')}.000Z`,
  }));
}

describe('stillShown', () => {
  it('keeps a decision memory for the run it came from, however many runs are later', () => {
    // Arrange
    const decision = memory();

    // Act
    const shown = stillShown([decision], later(9), OWN_RUN, 3);

    // Assert
    expect(shown).toEqual({kept: [decision], faded: []});
  });

  it('keeps a decision memory from another run when exactly as many runs are later as the number', () => {
    // Arrange
    const decision = memory();

    // Act
    const shown = stillShown([decision], later(3), OTHER_RUN, 3);

    // Assert
    expect(shown).toEqual({kept: [decision], faded: []});
  });

  it('sets a decision memory aside when one more run is later than the number', () => {
    // Arrange
    const decision = memory();

    // Act
    const shown = stillShown([decision], later(4), OTHER_RUN, 3);

    // Assert
    expect(shown).toEqual({kept: [], faded: [decision]});
  });

  it('with the number at 0 shows a decision memory only to the run it came from', () => {
    // Arrange
    const decision = memory();

    // Act
    const shown = stillShown([decision], [], OTHER_RUN, 0);

    // Assert
    expect(shown).toEqual({kept: [], faded: [decision]});
  });

  it('with the number at 0 still keeps it for its own run', () => {
    // Arrange
    const decision = memory();

    // Act
    const shown = stillShown([decision], later(1), OWN_RUN, 0);

    // Assert
    expect(shown).toEqual({kept: [decision], faded: []});
  });

  it('with "always" keeps every decision memory', () => {
    // Arrange
    const decision = memory();

    // Act
    const shown = stillShown([decision], later(50), OTHER_RUN, 'always');

    // Assert
    expect(shown).toEqual({kept: [decision], faded: []});
  });

  it('keeps a memory that is not a decision', () => {
    // Arrange
    const lesson = memory({kind: 'learning'});

    // Act
    const shown = stillShown([lesson], later(9), OTHER_RUN, 3);

    // Assert
    expect(shown).toEqual({kept: [lesson], faded: []});
  });

  it('keeps a decision memory that did not come from a run', () => {
    // Arrange
    const typed = memory({sourceRun: null, scope: 'repo'});

    // Act
    const shown = stillShown([typed], later(9), OTHER_RUN, 3);

    // Assert
    expect(shown).toEqual({kept: [typed], faded: []});
  });

  it('counts only runs of the loop the memory’s scope names', () => {
    // Arrange
    const decision = memory();

    // Act
    const shown = stillShown([decision], later(9, 'bug'), OTHER_RUN, 3);

    // Assert
    expect(shown).toEqual({kept: [decision], faded: []});
  });

  it('counts only runs started after the memory was written', () => {
    // Arrange
    const decision = memory();
    const earlier: LaterRun[] = [
      {loop: 'feature', startedAt: '2026-01-01T00:00:00.000Z'},
      {loop: 'feature', startedAt: '2026-01-01T00:00:01.000Z'},
      {loop: 'feature', startedAt: '2026-01-01T00:00:02.000Z'},
      {loop: 'feature', startedAt: WRITTEN},
    ];

    // Act
    const shown = stillShown([decision], earlier, OTHER_RUN, 3);

    // Assert
    expect(shown).toEqual({kept: [decision], faded: []});
  });

  it('applies the same rule with no run live', () => {
    // Arrange
    const decision = memory();

    // Act
    const shown = stillShown([decision], later(4), null, 3);

    // Assert
    expect(shown).toEqual({kept: [], faded: [decision]});
  });

  it('keeps what is kept in the order it was given', () => {
    // Arrange
    const first = memory({id: 'm_mf3k2a1b01' as MemoryId, kind: 'learning'});
    const faded = memory({id: 'm_mf3k2a1b02' as MemoryId});
    const last = memory({id: 'm_mf3k2a1b03' as MemoryId, kind: 'warning'});

    // Act
    const shown = stillShown([first, faded, last], later(4), OTHER_RUN, 3);

    // Assert
    expect(shown).toEqual({kept: [first, last], faded: [faded]});
  });

  it('keeps everything when there is nothing to choose from', () => {
    // Arrange, Act
    const shown = stillShown([], later(4), OTHER_RUN, 3);

    // Assert
    expect(shown).toEqual({kept: [], faded: []});
  });
});
