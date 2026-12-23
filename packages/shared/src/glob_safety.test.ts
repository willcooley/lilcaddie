import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLilCaddieError} from './errors.js';
import {
  MAX_GLOB_CHARS,
  braceExpansions,
  compileGlob,
  hashFiles,
  hasGlobSyntax,
  isInside,
  linkOnTheWay,
  walkFiles,
} from './glob.js';
import {canonicalJson} from './hash.js';

function thrown(work: () => unknown): unknown {
  try {
    work();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('walkFiles', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-walk-'));
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  const write = (relative: string): void => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, relative);
  };

  it('leaves out another checkout kept inside this one, whose files are not this repository’s', () => {
    write('src/a.test.ts');
    write('.claude/worktrees/other/.git');
    write('.claude/worktrees/other/src/a.test.ts');
    write('vendor/lib/.git/HEAD');
    write('vendor/lib/b.test.ts');
    write('.git/HEAD');

    expect(walkFiles(root)).toEqual(['src/a.test.ts']);
    expect(Object.keys(hashFiles(root, '**/*.test.*'))).toEqual([
      'src/a.test.ts',
    ]);
  });

  it('hashes a link as where it points, so one that is repointed shows as changed', () => {
    write('real/one/a.ts');
    write('real/two/a.ts');
    fs.mkdirSync(path.join(root, 'locked'));
    const link = path.join(root, 'locked', 'fixtures');
    fs.symlinkSync(path.join(root, 'real', 'one'), link, 'junction');
    const before = hashFiles(root, 'locked/**');

    fs.rmSync(link, {recursive: true, force: true});
    fs.symlinkSync(path.join(root, 'real', 'two'), link, 'junction');
    const after = hashFiles(root, 'locked/**');

    expect(Object.keys(before)).toEqual(['locked/fixtures']);
    expect(after['locked/fixtures']).not.toBe(before['locked/fixtures']);
    expect(walkFiles(root)).toEqual(['real/one/a.ts', 'real/two/a.ts']);
  });
});

describe('compileGlob', () => {
  it('matches what the globs in use have always matched', () => {
    const cases: ReadonlyArray<readonly [string, string, boolean]> = [
      ['test/**', 'test/a/b.ts', true],
      ['test/**', 'test', false],
      ['**/*.test.ts', 'a/b/c.test.ts', true],
      ['**/*.test.ts', 'c.test.ts', true],
      ['**/*.test.ts', 'c.test.tsx', false],
      ['src/*.ts', 'src/a.ts', true],
      ['src/*.ts', 'src/a/b.ts', false],
      ['src/*.{ts,tsx}', 'src/a.tsx', true],
      ['src/*.{ts,tsx}', 'src/a.js', false],
      ['a.b', 'axb', false],
      ['./docs/*.md', 'docs/a.md', true],
      ['docs/**/notes.md', 'docs/notes.md', true],
      ['docs/**/notes.md', 'docs/a/b/notes.md', true],
      ['docs/**/notes.md', 'docsnotes.md', false],
      ['**', 'anything/at/all', true],
      ['a?c', 'abc', true],
      ['a?c', 'a/c', false],
      ['{unclosed', '{unclosed', true],
    ];
    for (const [glob, file, expected] of cases) {
      expect(compileGlob(glob).test(file), `${glob} on ${file}`).toBe(expected);
    }
  });

  it('reads ? inside a brace group as one character, where it used to be an error', () => {
    expect(compileGlob('{?x,y}').test('ax')).toBe(true);
    expect(compileGlob('{?x,y}').test('y')).toBe(true);
    expect(compileGlob('{?x,y}').test('x')).toBe(false);
    expect(compileGlob('{a?,b}').test('ac')).toBe(true);
    expect(compileGlob('{a?,b}').test('a')).toBe(false);
  });

  it('answers at once for many wildcards against a long name', () => {
    const glob = `${'*a'.repeat(24)}*b`;
    expect(compileGlob(glob).test('a'.repeat(20_000))).toBe(false);
    expect(compileGlob(glob).test(`${'a'.repeat(20_000)}b`)).toBe(true);
    const deep = `${'**/'.repeat(12)}x`;
    expect(compileGlob(deep).test(`${'d/'.repeat(4_000)}y`)).toBe(false);
  });

  it('refuses a glob too long, or one that stands for too many patterns', () => {
    for (const glob of ['a'.repeat(MAX_GLOB_CHARS + 1), '{a,b}'.repeat(7)]) {
      expect(
        isLilCaddieError(
          thrown(() => compileGlob(glob)),
          'E_INVALID_INPUT'
        )
      ).toBe(true);
    }
  });

  it('matches case as asked', () => {
    expect(compileGlob('test/**').test('TEST/a.js')).toBe(false);
    expect(compileGlob('test/**', {ignoreCase: true}).test('TEST/A.js')).toBe(
      true
    );
  });
});

describe('braceExpansions', () => {
  it('gives each pattern a brace group stands for, in the order the matcher reads them', () => {
    // Arrange
    const cases: ReadonlyArray<readonly [string, readonly string[]]> = [
      ['src/{a,b}/x.ts', ['src/a/x.ts', 'src/b/x.ts']],
      ['{a,b}{c,d}', ['ac', 'ad', 'bc', 'bd']],
      ['src/*.{ts,tsx}', ['src/*.ts', 'src/*.tsx']],
      ['{..,docs}/notes.md', ['../notes.md', 'docs/notes.md']],
    ];

    // Act
    const expanded = cases.map(([pattern]) => braceExpansions(pattern));

    // Assert
    expect(expanded).toEqual(cases.map(([, expansions]) => expansions));
  });

  it('gives the pattern itself where it has no group, or a { no } closes', () => {
    // Arrange
    const patterns = ['package.json', 'docs/**/*.md', '{unclosed', 'a{b,c'];

    // Act
    const expanded = patterns.map(pattern => braceExpansions(pattern));

    // Assert
    expect(expanded).toEqual([
      ['package.json'],
      ['docs/**/*.md'],
      ['{unclosed'],
      ['a{b,c'],
    ]);
  });

  it('ends a group at the first } after its {, as the matcher does', () => {
    // Arrange
    const pattern = '{a,{b,c}}';

    // Act
    const expanded = braceExpansions(pattern);

    // Assert
    expect(expanded).toEqual(['a}', '{b}', 'c}']);
    expect(
      expanded.map((each: string) => compileGlob(pattern).test(each))
    ).toEqual([true, true, true]);
  });

  it('gives one empty alternative for an empty group', () => {
    // Arrange
    const pattern = 'a{}b';

    // Act
    const expanded = braceExpansions(pattern);

    // Assert
    expect(expanded).toEqual(['ab']);
  });
});

describe('hasGlobSyntax', () => {
  it('is true for text holding *, ? or a brace group, and false for a plain path', () => {
    // Arrange
    const cases: ReadonlyArray<readonly [string, boolean]> = [
      ['src/*.ts', true],
      ['docs/**', true],
      ['a?c', true],
      ['{a,b}.md', true],
      ['package.json', false],
      ['docs/notes.md', false],
      ['docs/[x].md', false],
    ];

    // Act
    const answers = cases.map(([text]) => hasGlobSyntax(text));

    // Assert
    expect(answers).toEqual(cases.map(([, expected]) => expected));
  });
});

describe('isInside', () => {
  let scratch: string;
  let root: string;
  let outside: string;

  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-inside-'));
    root = path.join(scratch, 'repo');
    outside = path.join(scratch, 'elsewhere');
    fs.mkdirSync(root);
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret\n');
  });

  afterEach(() => {
    fs.rmSync(path.join(root, 'link'), {recursive: true, force: true});
    fs.rmSync(scratch, {recursive: true, force: true});
  });

  it('holds for a path below, one not yet there, and not for the root itself', () => {
    fs.mkdirSync(path.join(root, 'src'));
    expect(isInside(root, path.join(root, 'src'))).toBe(true);
    expect(isInside(root, path.join(root, 'src', 'new', 'file.ts'))).toBe(true);
    expect(isInside(root, root)).toBe(false);
    expect(isInside(root, path.join(root, '..', 'elsewhere'))).toBe(false);
    expect(isInside(root, outside)).toBe(false);
  });

  it('takes a name that begins with two dots for the ordinary name it is', () => {
    expect(isInside(root, path.join(root, '..cfg', 'prod.env'))).toBe(true);
  });

  it('is false for a path that reads as inside and leads out through a link', () => {
    fs.symlinkSync(outside, path.join(root, 'link'), 'junction');
    expect(isInside(root, path.join(root, 'link', 'secret.txt'))).toBe(false);
    expect(isInside(root, path.join(root, 'link', 'new.txt'))).toBe(false);
  });
});

describe('canonicalJson', () => {
  it('keeps a key named __proto__, so two different values never share a form', () => {
    const parsed: unknown = JSON.parse('{"__proto__":{"x":1},"a":1}');
    expect(canonicalJson(parsed)).toBe('{"__proto__":{"x":1},"a":1}');
    expect(canonicalJson(parsed)).not.toBe(canonicalJson({a: 1}));
    expect(canonicalJson({b: 2, a: {d: 1, c: undefined}})).toBe(
      '{"a":{"d":1},"b":2}'
    );
  });
});

describe('a link whose target is not there', () => {
  let root: string;
  let outside: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-dangling-'));
    outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-outside-'));
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
    fs.rmSync(outside, {recursive: true, force: true});
  });

  it('is judged by where it leads, not by its own name', () => {
    // Arrange
    fs.symlinkSync(
      path.join(outside, 'not-yet'),
      path.join(root, 'out'),
      'junction'
    );
    fs.symlinkSync(
      path.join(root, 'not-yet'),
      path.join(root, 'in'),
      'junction'
    );

    // Act
    const leadsOut = isInside(root, path.join(root, 'out', 'file.md'));
    const staysIn = isInside(root, path.join(root, 'in', 'file.md'));

    // Assert
    expect(leadsOut).toBe(false);
    expect(staysIn).toBe(true);
  });

  it('is answered for even where links lead round in a circle', () => {
    // Arrange
    fs.symlinkSync(path.join(root, 'b'), path.join(root, 'a'), 'junction');
    fs.symlinkSync(path.join(root, 'a'), path.join(root, 'b'), 'junction');

    // Act
    const answered = isInside(root, path.join(root, 'a', 'file.md'));

    // Assert
    expect(typeof answered).toBe('boolean');
  });

  it('is found on the way to a file, whether or not its target is there', () => {
    // Arrange
    fs.mkdirSync(path.join(root, 'plain'));
    fs.symlinkSync(
      path.join(outside, 'not-yet'),
      path.join(root, 'plain', 'dangling'),
      'junction'
    );
    fs.symlinkSync(outside, path.join(root, 'live'), 'junction');

    // Act
    const found = ['plain/dangling/a.md', 'live/a.md', 'plain/a.md'].map(file =>
      linkOnTheWay(root, file)
    );

    // Assert
    expect(found).toEqual(['plain/dangling', 'live', null]);
  });
});
