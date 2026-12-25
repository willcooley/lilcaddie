import {describe, expect, it} from 'vitest';

import {brokenRules, namedRules} from './rule_output.js';

const KNOWN = {
  root: '/work/shop',
  failed: true,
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

describe('the place of a broken rule', () => {
  const WITH_ROOT_SOURCE = {
    ...KNOWN,
    files: new Set([...KNOWN.files, 'src/index.ts']),
  };

  it('is in the folder that begins the line, as pnpm writes it', () => {
    // Arrange
    const output = 'packages/core lint: src/index.ts:2:1: [D1] Parse it.';

    // Act
    const broken = brokenRules(output, WITH_ROOT_SOURCE);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 2},
    ]);
  });

  it('is in that folder where it comes on the line below the message', () => {
    // Arrange
    const output = [
      'packages/core lint:   x acme(no-cast): [D1] Parse it.',
      'packages/shared lint: Found 0 errors.',
      'packages/core lint:    ,-[src/index.ts:7:3]',
    ].join('\n');

    // Act
    const broken = brokenRules(output, WITH_ROOT_SOURCE);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 7},
    ]);
  });

  it.each([
    [
      '/work/shop',
      '/work/shop/packages/shared/src/clock.ts:12:5: [D9] Use nowIso().',
    ],
    [
      '/home/ada lovelace/shop',
      '/home/ada lovelace/shop/packages/shared/src/clock.ts:12:5: [D9] Use nowIso().',
    ],
    [
      'C:\\Users\\Ada Lovelace\\shop',
      'C:\\Users\\Ada Lovelace\\shop\\packages\\shared\\src\\clock.ts:12:5: [D9] Use nowIso().',
    ],
    [
      'C:\\Users\\Ada Lovelace\\shop',
      'C:/Users/Ada Lovelace/shop/packages/shared/src/clock.ts(12,5): error [D9] Use nowIso().',
    ],
  ])('is read from a whole path under the root %s: %s', (root, output) => {
    // Arrange
    const known = {...KNOWN, root};

    // Act
    const broken = brokenRules(output, known);

    // Assert
    expect(broken).toEqual([
      {rule: 'D9', file: 'packages/shared/src/clock.ts', line: 12},
    ]);
  });

  it('is read from a whole path that stands above its messages', () => {
    // Arrange
    const known = {...KNOWN, root: '/home/ada lovelace/shop'};
    const output = [
      '/home/ada lovelace/shop/packages/shared/src/clock.ts',
      '  3:1  error  [D9] Use nowIso()  no-date',
    ].join('\n');

    // Act
    const broken = brokenRules(output, known);

    // Assert
    expect(broken).toEqual([
      {rule: 'D9', file: 'packages/shared/src/clock.ts', line: 3},
    ]);
  });

  it.each([
    '/other/packages/shared/src/clock.ts:12:5: [D9] Use nowIso().',
    '/work/shop-old/packages/shared/src/clock.ts:12:5: [D9] Use nowIso().',
  ])('is none for a path outside the project: %s', output => {
    // Arrange
    const known = KNOWN;

    // Act
    const broken = brokenRules(output, known);

    // Assert
    expect(broken).toEqual([{rule: 'D9', file: null, line: null}]);
  });

  it('is read from output with colour codes', () => {
    // Arrange
    const output =
      '\u001b[31mpackages/shared/src/clock.ts:12:5\u001b[0m: \u001b[1m[D9]\u001b[0m Use nowIso().';

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([
      {rule: 'D9', file: 'packages/shared/src/clock.ts', line: 12},
    ]);
  });
});

describe('a mention of a rule', () => {
  it('in the source code a command shows is not taken for a message', () => {
    // Arrange
    const output = [
      '  x acme(no-cast): [D1] Parse it.',
      '   ,-[packages/core/src/index.ts:7:3]',
      ' 7 | const a = JSON.parse(x); // see [D9]',
    ].join('\n');

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 7},
    ]);
  });

  it('with no place is a broken rule where the command failed', () => {
    // Arrange
    const known = {...KNOWN, failed: true};

    // Act
    const broken = brokenRules('[D1] Parse it.', known);

    // Assert
    expect(broken).toEqual([{rule: 'D1', file: null, line: null}]);
  });

  it('with no place is nothing where the command ended without an error', () => {
    // Arrange
    const known = {...KNOWN, failed: false};

    // Act
    const broken = brokenRules('Rule [D1] is fine.', known);

    // Assert
    expect(broken).toEqual([]);
  });

  it('with its place is a broken rule even where the command ended without an error', () => {
    // Arrange
    const known = {...KNOWN, failed: false};
    const output = 'packages/core/src/index.ts:4:1: warning [D1] Parse it.';

    // Act
    const broken = brokenRules(output, known);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 4},
    ]);
  });
});

describe('the output of a workspace command that names its package', () => {
  /** The root and a package each have a file at the same path. */
  const WORKSPACE = {
    ...KNOWN,
    files: new Set([...KNOWN.files, 'src/index.ts']),
    packages: [...KNOWN.packages, {name: 'shop', dir: '.'}],
  };

  it('is placed in the package of the npm header above it, up to the next header', () => {
    // Arrange
    const output = [
      '',
      '> @acme/core@1.2.0 lint',
      '> oxlint src',
      '',
      'src/index.ts:2:1: [D1] Parse it.',
      '',
      '> @acme/shared@1.2.0 lint',
      '> oxlint src',
      '',
      'src/index.ts:3:1: [D1] Parse it.',
    ].join('\n');

    // Act
    const broken = brokenRules(output, WORKSPACE);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 2},
      {rule: 'D1', file: 'packages/shared/src/index.ts', line: 3},
    ]);
  });

  it('is placed in the package of a header that ends with its folder, as pnpm writes it', () => {
    // Arrange
    const output = [
      '> @acme/core@1.2.0 lint /work/shop/packages/core',
      '> oxlint src',
      '',
      'src/index.ts:2:1: [D1] Parse it.',
    ].join('\n');

    // Act
    const broken = brokenRules(output, WORKSPACE);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 2},
    ]);
  });

  it('is placed at the root under the npm header of the root package', () => {
    // Arrange
    const output = [
      '> @acme/core@1.2.0 lint',
      '> oxlint src',
      '',
      '> shop@1.0.0 lint',
      '> oxlint src',
      '',
      'src/index.ts:2:1: [D1] Parse it.',
    ].join('\n');

    // Act
    const broken = brokenRules(output, WORKSPACE);

    // Assert
    expect(broken).toEqual([{rule: 'D1', file: 'src/index.ts', line: 2}]);
  });

  it('has no place under the npm header of a package that is not known', () => {
    // Arrange
    const output = [
      '> @acme/other@1.2.0 lint',
      '> oxlint src',
      '',
      'src/index.ts:2:1: [D1] Parse it.',
    ].join('\n');

    // Act
    const broken = brokenRules(output, WORKSPACE);

    // Assert
    expect(broken).toEqual([{rule: 'D1', file: null, line: null}]);
  });

  it('is placed in the package a line begins with, whatever header stands above it', () => {
    // Arrange
    const output = [
      '> shop@1.0.0 lint',
      '> turbo run lint',
      '',
      '@acme/shared:lint: src/index.ts:2:1: [D1] Parse it.',
    ].join('\n');

    // Act
    const broken = brokenRules(output, WORKSPACE);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/shared/src/index.ts', line: 2},
    ]);
  });

  it('is placed in the package whose name in brackets begins the line, as Yarn writes it', () => {
    // Arrange
    const output = [
      '[@acme/core]: src/index.ts:2:1: [D1] Parse it.',
      '[@acme/shared]: src/index.ts',
      '[@acme/shared]:   3:1  error  [D9] Use nowIso()  no-date',
      '[shop]: src/index.ts:4:1: [D1] Parse it.',
    ].join('\n');

    // Act
    const broken = brokenRules(output, WORKSPACE);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 2},
      {rule: 'D9', file: 'packages/shared/src/index.ts', line: 3},
      {rule: 'D1', file: 'src/index.ts', line: 4},
    ]);
  });

  it('has no place where the name in brackets is of no known package', () => {
    // Arrange
    const output = '[@acme/other]: src/index.ts:2:1: [D1] Parse it.';

    // Act
    const broken = brokenRules(output, WORKSPACE);

    // Assert
    expect(broken).toEqual([{rule: 'D1', file: null, line: null}]);
  });

  it('is still read where the id of a rule in brackets begins the line', () => {
    // Arrange
    const output = '[D1]: packages/core/src/index.ts:2:1 Parse it.';

    // Act
    const broken = brokenRules(output, WORKSPACE);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 2},
    ]);
  });
});

describe('the forms of a path in the output', () => {
  it('include the end of a long folder, as pnpm cuts it', () => {
    // Arrange
    const dir = 'packages/integrations/order-notifications-service';
    const known = {
      ...KNOWN,
      files: new Set([`${dir}/src/a.ts`, 'src/a.ts']),
      packages: [{name: '@acme/notify', dir}],
    };
    const output =
      '.../order-notifications-service lint: src/a.ts:2:1: [D1] Parse it.';

    // Act
    const broken = brokenRules(output, known);

    // Assert
    expect(broken).toEqual([
      {
        rule: 'D1',
        file: 'packages/integrations/order-notifications-service/src/a.ts',
        line: 2,
      },
    ]);
  });

  it('include one from the root in the output of a package', () => {
    // Arrange
    const output =
      'packages/core lint: packages/core/src/index.ts:2:1: [D1] Parse it.';

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/core/src/index.ts', line: 2},
    ]);
  });

  it('include one with a space, which is not the shorter one after the space', () => {
    // Arrange
    const known = {...KNOWN, files: new Set(['my app/a.ts', 'app/a.ts'])};

    // Act
    const broken = brokenRules('my app/a.ts:3:1: [D1] Parse it.', known);

    // Assert
    expect(broken).toEqual([{rule: 'D1', file: 'my app/a.ts', line: 3}]);
  });

  it('do not reach past an empty line: a message after it has no file above it', () => {
    // Arrange
    const output = [
      'packages/shared/src/clock.ts',
      '  3:1  error  [D9] Use nowIso()',
      '',
      '  8:1  error  [D1] Parse it',
    ].join('\n');

    // Act
    const broken = brokenRules(output, KNOWN);

    // Assert
    expect(broken).toEqual([
      {rule: 'D9', file: 'packages/shared/src/clock.ts', line: 3},
      {rule: 'D1', file: null, line: null},
    ]);
  });
});

describe('a path under the npm header of the root package', () => {
  it('is found in the package it can only be of, since the root starts the scripts of its packages', () => {
    // Arrange
    const known = {
      ...KNOWN,
      packages: [...KNOWN.packages, {name: 'shop', dir: '.'}],
    };
    const output = [
      '> shop@1.0.0 lint',
      '> npm run lint --workspaces',
      '',
      'src/clock.ts:2:1: [D1] Parse it.',
    ].join('\n');

    // Act
    const broken = brokenRules(output, known);

    // Assert
    expect(broken).toEqual([
      {rule: 'D1', file: 'packages/shared/src/clock.ts', line: 2},
    ]);
  });
});

describe('a path that begins with dots', () => {
  it.each([
    'packages/core lint: ../shared/src/clock.ts:12:5: [D9] Use nowIso().',
    'packages/core lint: see ../shared/src/clock.ts:12:5: [D9] Use nowIso().',
  ])('leads out of the folder of the package: %s', output => {
    // Arrange
    const known = KNOWN;

    // Act
    const broken = brokenRules(output, known);

    // Assert
    expect(broken).toEqual([
      {rule: 'D9', file: 'packages/shared/src/clock.ts', line: 12},
    ]);
  });

  it('is not read with the word before it as a folder', () => {
    // Arrange
    const known = {
      ...KNOWN,
      files: new Set(['packages/core/see ../a.ts', 'packages/a.ts']),
    };

    // Act
    const broken = brokenRules(
      'packages/core lint: see ../a.ts:3:1: [D1] Parse it.',
      known
    );

    // Assert
    expect(broken).toEqual([{rule: 'D1', file: 'packages/a.ts', line: 3}]);
  });
});

describe('a path under the header of a script whose package is not named', () => {
  it('has no place where the root and a package both have such a file', () => {
    // Arrange
    const known = {...KNOWN, files: new Set([...KNOWN.files, 'src/clock.ts'])};
    const output = [
      '> lint',
      '> oxlint src',
      '',
      'src/clock.ts:2:1: [D9] Use nowIso().',
    ].join('\n');

    // Act
    const broken = brokenRules(output, known);

    // Assert
    expect(broken).toEqual([{rule: 'D9', file: null, line: null}]);
  });
});

describe('the rules that a command names anywhere in its output', () => {
  it('are not those whose id only begins a longer one that is written there', () => {
    // Arrange
    const rules = new Set(['D1', 'D1.2']);

    // Act
    const named = namedRules('warning D1.2: Parse it.', rules);

    // Assert
    expect(named).toEqual(['D1.2']);
  });

  it('are found in whatever case their id is written, and given as the project writes them', () => {
    // Arrange
    const output = 'warning d1: Parse it.\nwarning R-a: Call it.\nd9x\n';

    // Act
    const named = namedRules(output, new Set(['D1', 'D9', 'R-A']));

    // Assert
    expect(named).toEqual(['D1', 'R-A']);
  });
});

describe('a rule whose text names a check, in the output of a command', () => {
  it.each([
    ['no-any', 'src/a.ts:1:1 warning no-any', ['D1']],
    ['no-any', 'src/no-any.ts:1:1 warning', []],
    ['no-any', 'src/no-any/a.ts:1:1 warning', []],
    ['typescript/no-any', 'src/a.ts:1:1 warning typescript(no-any)', ['D1']],
    ['typescript/no-any', 'src/a.ts:1:1 warning typescript/no-any', ['D1']],
    ['typescript/no-any', 'src/a.ts:1:1 warning no-any', []],
  ])(
    'is named by that check, not by a path, and with a plugin only where the text has one: %s in %j, %j',
    (check, output, expected) => {
      // Arrange
      const written = [{id: 'D1', checks: [check]}];

      // Act
      const named = namedRules(output, new Set(['D1']), written);

      // Assert
      expect(named).toEqual(expected);
    }
  );
});
