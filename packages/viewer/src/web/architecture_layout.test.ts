import {describe, expect, it} from 'vitest';

import {layOut} from './architecture_layout.js';

const LEVEL = {
  parts: ['web', 'api', 'store'],
  connections: [
    {from: 'web', to: 'api'},
    {from: 'api', to: 'store'},
  ],
};

describe('the positions of the parts drawn', () => {
  it('put each part above the one it depends on', () => {
    // Arrange
    const level = LEVEL;

    // Act
    const at = layOut(level);

    // Assert
    const rows = ['web', 'api', 'store'].map(id => at.get(id)?.y ?? Number.NaN);
    expect([...rows].sort((a, b) => a - b)).toEqual(rows);
    expect(new Set(rows).size).toBe(3);
  });

  it('are the same each time the same level is drawn', () => {
    // Arrange
    const first = layOut(LEVEL);

    // Act
    const second = layOut(LEVEL);

    // Assert
    expect([...second]).toEqual([...first]);
    expect(second.size).toBe(3);
  });

  it('never put two of 40 parts in the same place', () => {
    // Arrange
    const parts = Array.from({length: 40}, (_, index) => `part${index}`);

    // Act
    const at = layOut({parts, connections: []});

    // Assert
    const places = new Set([...at.values()].map(one => `${one.x},${one.y}`));
    expect(places.size).toBe(40);
  });

  it('are given where parts depend on each other in a circle', () => {
    // Arrange
    const connections = [
      {from: 'a', to: 'b'},
      {from: 'b', to: 'a'},
    ];

    // Act
    const at = layOut({parts: ['a', 'b'], connections});

    // Assert
    expect([...at.keys()].sort()).toEqual(['a', 'b']);
  });

  it('are none for a level with no parts', () => {
    // Arrange
    const level = {parts: [], connections: []};

    // Act
    const at = layOut(level);

    // Assert
    expect(at.size).toBe(0);
  });
});
