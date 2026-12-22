import {describe, expect, it} from 'vitest';

import {brokenRules} from './rule_output.js';

const KNOWN = {
  rules: new Set(['D1', 'D9']),
  files: new Set([
    'packages/core/src/index.ts',
    'packages/shared/src/index.ts',
    'packages/shared/src/clock.ts',
  ]),
  packages: [
    {name: '@acme/core', dir: 'packages/core'},
    {name: '@acme/shared', dir: 'packages/shared'},
  ],
};

describe('the rules a command says are broken', () => {
  it('are read from a line that holds the place and the id', () => {
    // Arrange
    const output = 'packages/shared/src/clock.ts:12:5: [D9] Use nowIso().';

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([
      {rule: 'D9', file: 'packages/shared/src/clock.ts', line: 12},
    ]);
  });

  it('are read where the place comes on the line below the message', () => {
    // Arrange
    const output = [
      '  x acme(no-cast): [D1] Parse it with a schema.',
      '   ,-[packages/core/src/index.ts:7:3]',
      ' 7 | const a = JSON.parse(x) as T;',
    ].join('\n');

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 7},
    ]);
  });

  it('are read where the file stands above its messages', () => {
    // Arrange
    const output = [
      'packages\\shared\\src\\clock.ts',
      '  3:1  error  [D9] Use nowIso()  no-date',
      '  8:1  error  [D1] Parse it  no-cast',
    ].join('\n');

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([
      {rule: 'D9', file: 'packages/shared/src/clock.ts', line: 3},
      {rule: 'D1', file: 'packages/shared/src/clock.ts', line: 8},
    ]);
  });

  it('are placed in the package whose name the line begins with', () => {
    // Arrange
    const output = '@acme/shared:lint: src/index.ts:2:1: [D1] Parse it.';

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/shared/src/index.ts', line: 2},
    ]);
  });

  it('have no place where the file could be either of two', () => {
    // Arrange
    const output = 'src/index.ts:2:1: [D1] Parse it.';

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([{rule: 'D1', file: null, line: null}]);
  });

  it('are only rules the project has written', () => {
    // Arrange
    const output = 'packages/core/src/index.ts:1:1: [E501] Line too long.';

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([]);
  });

  it('are none in empty output', () => {
    // Arrange
    const output = '';

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([]);
  });
});
