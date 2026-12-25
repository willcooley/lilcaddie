import fc from 'fast-check';
import {describe, expect, it} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy} from '@lilcaddie/testing';

import {PART_KINDS, closestParts, formatPart, parsePart} from './parts.js';

describe('the id of a part', () => {
  it('is read as its kind with its name', () => {
    // Arrange
    const id = 'module:packages/core/src/engine';

    // Act
    const part = parsePart(id);

    // Assert
    expect(part).toEqual({kind: 'module', name: 'packages/core/src/engine'});
  });

  it.each(['', 'app'])('"%s" is the application', id => {
    // Arrange
    const expected = {kind: 'app', name: ''};

    // Act
    const part = parsePart(id);

    // Assert
    expect(part).toEqual(expected);
  });

  it('is nothing when it names no kind of part', () => {
    // Arrange
    const id = 'planet:mars';

    // Act
    const part = parsePart(id);

    // Assert
    expect(part).toBeNull();
  });

  it.each([
    'app',
    'package:.',
    'module:packages/core/src',
    'file:src/a b.ts',
    'feature:export-orders',
  ])('%s is written as it was read', id => {
    // Arrange
    const part = parsePart(id);

    // Act
    const written = part === null ? null : formatPart(part);

    // Assert
    expect(written).toBe(id);
  });

  it('reads back as the part that was written, whatever its name', () => {
    // Arrange
    const parts = fc.record({
      kind: fc.constantFrom(...PART_KINDS.filter(kind => kind !== 'app')),
      name: fc.string({minLength: 1, maxLength: 100}),
    });

    // Act
    const holds = fc.property(parts, part => {
      expect(parsePart(formatPart(part))).toEqual(part);
    });

    // Assert
    fc.assert(holds, {seed: 20_261_222, numRuns: 500});
  });

  it('may be 1,000 characters long', () => {
    // Arrange
    const id = `file:${'a'.repeat(995)}`;

    // Act
    const part = parsePart(id);

    // Assert
    expect(part?.name).toBe('a'.repeat(995));
  });

  it('is refused at 1,001 characters, stating the limit', () => {
    // Arrange
    const id = `file:${'a'.repeat(996)}`;

    // Act
    const error = thrownBy(() => parsePart(id));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(String(error)).toContain('1,000');
  });
});

describe('the closest parts', () => {
  const known = [
    'app',
    'package:packages/core',
    'package:packages/viewer',
    'module:packages/core/src/engine',
    'module:packages/core/src/store',
    'module:packages/viewer/src/web',
    'file:packages/viewer/src/server.ts',
  ];

  it('begin with the one whose name is nearest', () => {
    // Arrange
    const asked = 'package:packages/cor';

    // Act
    const [first] = closestParts(asked, known);

    // Assert
    expect(first).toBe('package:packages/core');
  });

  it('are found by the last word of a path alone', () => {
    // Arrange
    const asked = 'engine';

    // Act
    const [first] = closestParts(asked, known);

    // Assert
    expect(first).toBe('module:packages/core/src/engine');
  });

  it('begin with one of the kind asked for where two names are as near', () => {
    // Arrange
    const both = ['file:core', 'module:core'];

    // Act
    const closest = closestParts('module:cor', both);

    // Assert
    expect(closest).toEqual(['module:core', 'file:core']);
  });

  it('are at most 5', () => {
    // Arrange
    const many = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].map(
      name => `package:${name}`
    );

    // Act
    const closest = closestParts('package:a', many);

    // Assert
    expect(closest).toHaveLength(5);
  });

  it('are none where no part is known', () => {
    // Arrange
    const asked = 'engine';

    // Act
    const closest = closestParts(asked, []);

    // Assert
    expect(closest).toEqual([]);
  });
});
