import {describe, expect, it} from 'vitest';

import {errorChain, isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy} from '@lilcaddie/testing';

import {parseLoop} from './definition.js';

const minimal = {
  name: 'bugfix',
  phases: [{id: 'fix', gates: [{type: 'command', run: 'npm test'}]}],
};

/** `cfg/a.json`, `cfg/aa.json`, …: patterns that hold no digit, so a number in a refusal is the limit and not a pattern. */
function patterns(count: number): string[] {
  return Array.from(
    {length: count},
    (_, index) => `cfg/${'a'.repeat(index + 1)}.json`
  );
}

/** What a loop holds under `meaning` once parsed, or `undefined` where it holds nothing by that name. */
function meaningOf(input: unknown): unknown {
  const loop: object = parseLoop(input, 'test.json');
  return 'meaning' in loop ? loop.meaning : undefined;
}

function rejection(input: unknown): string {
  const error = thrownBy(() => parseLoop(input, 'test.json'));
  expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
  return errorChain(error);
}

describe('the meaning files a loop names', () => {
  it('are kept, in the order written, when a loop names meaning files', () => {
    // Arrange
    const input = {...minimal, meaning: ['package.json', 'config/*.json']};

    // Act
    const meaning = meaningOf(input);

    // Assert
    expect(meaning).toEqual(['package.json', 'config/*.json']);
  });

  it('are an empty list when a loop names no meaning files', () => {
    // Arrange
    const input = {...minimal};

    // Act
    const meaning = meaningOf(input);

    // Assert
    expect(meaning).toEqual([]);
  });

  it('may be exactly 50 patterns', () => {
    // Arrange
    const input = {...minimal, meaning: patterns(50)};

    // Act
    const meaning = meaningOf(input);

    // Assert
    expect(meaning).toHaveLength(50);
  });

  it('may hold two dots inside a name, which reaches nowhere outside the repository', () => {
    // Arrange
    const input = {...minimal, meaning: ['notes..old/tool.json']};

    // Act
    const meaning = meaningOf(input);

    // Assert
    expect(meaning).toEqual(['notes..old/tool.json']);
  });
});

describe('a loop refused for its meaning files', () => {
  it('is refused at validation, naming the limit, when it names more than 50 meaning-file patterns', () => {
    // Arrange
    const input = {...minimal, meaning: patterns(51)};

    // Act
    const said = rejection(input);

    // Assert
    expect(said).toContain('meaning');
    expect(said).toContain('50');
  });

  it.each([
    ['a parent folder first', '../outside.json'],
    ['a parent folder further in', 'config/../../outside.json'],
    [
      'a parent folder written with backslashes',
      'config\\..\\..\\outside.json',
    ],
    ['an absolute path', '/etc/tool.json'],
    ['an absolute path on a drive', 'C:/tools/tool.json'],
    ['an absolute path on a drive, with backslashes', 'C:\\tools\\tool.json'],
  ])(
    'is refused at validation when a meaning-file pattern reaches outside the repository by %s',
    (_, pattern) => {
      // Arrange
      const input = {...minimal, meaning: ['package.json', pattern]};

      // Act
      const said = rejection(input);

      // Assert
      expect(said).toContain('meaning');
      expect(said).toContain('outside the repository');
    }
  );
});

describe('a meaning pattern and the folders the file walk skips', () => {
  it.each([
    ['node_modules', 'node_modules/**/x.json'],
    ['.git', '.git/*'],
    ['node_modules', 'packages/*/node_modules/*.json'],
  ])(
    'is refused at validation, naming the folder %s, when %s has a wildcard under a folder the walk skips',
    (folder, pattern) => {
      // Arrange
      const input = {...minimal, meaning: ['package.json', pattern]};

      // Act
      const said = rejection(input);

      // Assert
      expect(said).toContain('meaning');
      expect(said).toContain(folder);
    }
  );

  it('is kept when it names one file under node_modules with no wildcard', () => {
    // Arrange
    const input = {...minimal, meaning: ['node_modules/tool/package.json']};

    // Act
    const meaning = meaningOf(input);

    // Assert
    expect(meaning).toEqual(['node_modules/tool/package.json']);
  });
});

describe('a meaning pattern with a brace group', () => {
  it.each([
    ['first', '{..,a}/x.json'],
    ['last', 'a/{b,..}/x'],
  ])(
    'is refused at validation when the %s alternative of the group is a parent folder',
    (_, pattern) => {
      // Arrange
      const input = {...minimal, meaning: ['package.json', pattern]};

      // Act
      const said = rejection(input);

      // Assert
      expect(said).toContain('meaning');
      expect(said).toContain('outside the repository');
    }
  );
});

describe('a meaning pattern whose brace group assembles a parent folder', () => {
  it('is refused at validation when one expansion of the group reads as `..`', () => {
    // Arrange
    const input = {...minimal, meaning: ['package.json', '.{.,x}/f.json']};

    // Act
    const said = rejection(input);

    // Assert
    expect(said).toContain('meaning');
    expect(said).toContain('outside the repository');
  });
});

describe('a meaning pattern whose brace group holds an absolute path', () => {
  it.each([
    ['a path from the root', '{/etc/passwd,package.json}'],
    ['a path on a drive', '{C:/w/x,a}/*.json'],
  ])(
    'is refused at validation, as reaching outside the repository, when one alternative is %s',
    (_, pattern) => {
      // Arrange
      const input = {...minimal, meaning: ['package.json', pattern]};

      // Act
      const said = rejection(input);

      // Assert
      expect(said).toContain('meaning');
      expect(said).toContain(
        'reaches outside the repository: write a path or a pattern inside it, with no ".." part and no absolute path'
      );
    }
  );
});

describe('a meaning wildcard under the folder lilcaddie keeps its state in', () => {
  it('is refused at validation, naming the folder', () => {
    // Arrange
    const input = {
      ...minimal,
      meaning: ['package.json', '.lilcaddie/state/*.json'],
    };

    // Act
    const said = rejection(input);

    // Assert
    expect(said).toContain('meaning');
    expect(said).toContain('.lilcaddie/state');
  });

  it('is kept when it reaches a folder named state only through `**`', () => {
    // Arrange
    const input = {...minimal, meaning: ['**/state/*.json']};

    // Act
    const meaning = meaningOf(input);

    // Assert
    expect(meaning).toEqual(['**/state/*.json']);
  });
});

describe('a meaning wildcard under the folder lilcaddie keeps its definitions in', () => {
  it('is refused at validation, naming the folder and saying to name each file by its path', () => {
    // Arrange
    const input = {
      ...minimal,
      meaning: ['package.json', '.lilcaddie/loops/*.json'],
    };

    // Act
    const said = rejection(input);

    // Assert
    expect(said).toContain('meaning');
    expect(said).toContain(
      'has a wildcard under ".lilcaddie", where lilcaddie keeps its own definitions, which already hold a run, and its state, which the file walk skips: name each file there by its path, with no wildcard'
    );
  });
});

describe('a meaning pattern naming a file under the folder lilcaddie keeps its state in (R-110)', () => {
  it.each([
    ['by its path', '.lilcaddie/state/lilcaddie.db'],
    ['by its path from the current folder', './.lilcaddie/state/lilcaddie.db'],
    ['by its path with backslashes', '.lilcaddie\\state\\lilcaddie.db'],
    ['by a wildcard in the first folder', '.lilcaddi?/state/*.db'],
  ])('is refused at validation, naming the folder, %s', (_, pattern) => {
    // Arrange
    const input = {...minimal, meaning: ['package.json', pattern]};

    // Act
    const said = rejection(input);

    // Assert
    expect(said).toContain('meaning');
    expect(said).toContain('.lilcaddie/state');
  });
});

describe('a meaning wildcard the glob matcher would refuse', () => {
  it('is refused at validation when it is longer than 1,000 characters', () => {
    // Arrange
    const input = {
      ...minimal,
      meaning: ['package.json', `config/${'a'.repeat(1_000)}*.json`],
    };

    // Act
    const said = rejection(input);

    // Assert
    expect(said).toContain('meaning');
    expect(said).toMatch(/\b1,?000\b/);
  });
});

describe('the hash of a loop that names meaning files', () => {
  it('differs from the hash of the same loop naming none', () => {
    // Arrange
    const naming = parseLoop(
      {...minimal, meaning: ['package.json']},
      'test.json'
    );

    // Act
    const plain = parseLoop({...minimal}, 'test.json');

    // Assert
    expect(naming.hash).not.toBe(plain.hash);
  });

  it('differs between two loops that name different meaning files', () => {
    // Arrange
    const one = parseLoop({...minimal, meaning: ['package.json']}, 'test.json');

    // Act
    const other = parseLoop(
      {...minimal, meaning: ['vitest.config.ts']},
      'test.json'
    );

    // Assert
    expect(one.hash).not.toBe(other.hash);
  });
});

describe('a meaning pattern that names a file in a second way', () => {
  it.each([
    ['config/./*.json'],
    ['config//*.json'],
    ['.//.lilcaddie/**'],
    ['.lilcaddie./state/lilcaddie.db'],
    ['config /a.json'],
    ['LILCAD~1/state/lilcaddie.db'],
    ['{config/./a,b}.json'],
  ])('refuses %s at validation, saying to write each path once', pattern => {
    // Arrange
    const input = {...minimal, meaning: [pattern]};

    // Act
    const said = rejection(input);

    // Assert
    expect(said).toContain('names a file in more than one way');
  });

  it('keeps a pattern that begins with ./', () => {
    // Arrange
    const input = {...minimal, meaning: ['./config/*.json']};

    // Act
    const meaning = meaningOf(input);

    // Assert
    expect(meaning).toEqual(['./config/*.json']);
  });
});

describe('the files an observed command writes, as its gate names them', () => {
  const gated = (writes: unknown): unknown => ({
    name: 'shots',
    phases: [
      {
        id: 'verify',
        gates: [
          {
            type: 'evidence',
            kind: 'screenshots',
            observed: true,
            commands: ['node shoot.mjs'],
            writes,
          },
        ],
      },
    ],
  });

  it('are kept as written', () => {
    // Arrange
    const input = gated(['docs/shots/*.png']);

    // Act
    const loop = parseLoop(input, 'test.json');

    // Assert
    expect(loop.phases[0]?.gates[0]).toMatchObject({
      writes: ['docs/shots/*.png'],
    });
  });

  it.each([
    ['../elsewhere/*.png', 'reaches outside the repository'],
    ['/tmp/shot.png', 'reaches outside the repository'],
    ['.lilcaddie/state/*', 'where lilcaddie keeps its state'],
    ['docs/./shots/*.png', 'names a file in more than one way'],
  ])('refuse %s at validation', (pattern, said) => {
    // Arrange
    const input = gated([pattern]);

    // Act
    const refusal = rejection(input);

    // Assert
    expect(refusal).toContain(said);
  });
});
