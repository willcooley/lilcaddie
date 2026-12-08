import * as fs from 'node:fs';
import {describe, expect, it} from 'vitest';

import {
  LilCaddieError,
  assertNever,
  canonicalJson,
  describeValue,
  errorChain,
  errorCode,
  compileGlob,
  globsOverlap,
  invariant,
  isIdOf,
  isInside,
  isLilCaddieError,
  newId,
  parseId,
  sha256,
  tailLines,
  truncate,
} from './index.js';

function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('canonicalJson', () => {
  it('produces the same bytes regardless of key order', () => {
    expect(canonicalJson({b: 1, a: {d: 2, c: 3}})).toBe(
      canonicalJson({a: {c: 3, d: 2}, b: 1})
    );
    expect(canonicalJson({b: 1, a: 2})).toBe('{"a":2,"b":1}');
  });

  it('drops undefined properties but keeps null', () => {
    expect(canonicalJson({a: undefined, b: null})).toBe('{"b":null}');
  });

  it('returns valid JSON for values JSON.stringify cannot represent', () => {
    expect(canonicalJson(undefined)).toBe('null');
    expect(canonicalJson(Symbol('x'))).toBe('null');
    expect(() => sha256(canonicalJson(undefined))).not.toThrow();
  });

  it('fingerprints functions by source so definitions hash stably', () => {
    const a = canonicalJson({check: (x: number) => x + 1});
    const b = canonicalJson({check: (x: number) => x + 1});
    const c = canonicalJson({check: (x: number) => x + 2});
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('preserves array order', () => {
    expect(canonicalJson([3, 1, 2])).toBe('[3,1,2]');
  });

  it('refuses a number that is not finite, which JSON would write as null', () => {
    expect(JSON.stringify({a: NaN})).toBe(JSON.stringify({a: null}));
    for (const value of [NaN, Infinity, -Infinity]) {
      const error = thrownBy(() => canonicalJson({score: [1, value]}));
      expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
      expect(errorChain(error)).toContain(`${String(value)} at $.score[1]`);
    }
  });

  it('refuses a Map or a Set, which JSON would write as an empty object', () => {
    expect(JSON.stringify(new Map([['a', 1]]))).toBe('{}');
    const map = thrownBy(() => canonicalJson({seen: new Map([['a', 1]])}));
    expect(isLilCaddieError(map, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(map)).toContain('A Map at $.seen');
    const set = thrownBy(() => canonicalJson([new Set([1])]));
    expect(isLilCaddieError(set, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(set)).toContain('A Set at $[0]');
  });

  it('reproduces every golden vector byte for byte', () => {
    const file: unknown = JSON.parse(
      fs.readFileSync(
        new URL('../vectors/canonical_json.json', import.meta.url),
        'utf8'
      )
    );
    const vectors =
      typeof file === 'object' && file !== null && 'vectors' in file
        ? file.vectors
        : undefined;
    if (!Array.isArray(vectors)) throw new Error('The vectors file is empty.');
    expect(vectors.length).toBeGreaterThan(15);
    for (const vector of vectors as unknown[]) {
      if (
        typeof vector !== 'object' ||
        vector === null ||
        !('name' in vector) ||
        !('input' in vector) ||
        !('canonical' in vector) ||
        !('sha256' in vector)
      ) {
        throw new Error('A vector lacks name, input, canonical or sha256.');
      }
      const name = String(vector.name);
      expect(canonicalJson(vector.input), name).toBe(vector.canonical);
      expect(sha256(canonicalJson(vector.input)), name).toBe(vector.sha256);
    }
  });

  it('gives a stored value the same bytes when it is read back', () => {
    const stored = canonicalJson({b: [1.5, 'x', null], a: {10: true, 9: 'é'}});
    expect(canonicalJson(JSON.parse(stored) as unknown)).toBe(stored);
  });
});

describe('describeValue', () => {
  it('describes a value that has no canonical form instead of throwing', () => {
    expect(describeValue({b: 1, a: 2})).toBe('{"a":2,"b":1}');
    expect(describeValue(NaN)).toBe('NaN');
    expect(describeValue(new Map())).toBe('[object Map]');
    expect(describeValue({nested: new Set()})).toBe('[object Object]');
  });
});

describe('compileGlob', () => {
  it('matches ** across directories and * within one segment', () => {
    expect(compileGlob('test/**').test('test/a/b.ts')).toBe(true);
    expect(compileGlob('**/*.test.ts').test('a/b/c.test.ts')).toBe(true);
    expect(compileGlob('**/*.test.ts').test('c.test.ts')).toBe(true);
    expect(compileGlob('src/*.ts').test('src/a/b.ts')).toBe(false);
  });

  it('supports brace alternatives and escapes regex characters', () => {
    expect(compileGlob('src/*.{ts,tsx}').test('src/a.tsx')).toBe(true);
    expect(compileGlob('src/*.{ts,tsx}').test('src/a.js')).toBe(false);
    expect(compileGlob('a.b').test('axb')).toBe(false);
  });
});

describe('globsOverlap', () => {
  it('finds a path both globs match, however differently they are written', () => {
    const overlapping: ReadonlyArray<readonly [string, string]> = [
      ['src/**', 'src/a.ts'],
      ['src/a.ts', 'src/**'],
      ['**/*.ts', 'docs/x.ts'],
      ['src/*.ts', 'src/a*'],
      ['src/**/test/*.ts', 'src/a/b/test/c.ts'],
      ['**', 'README.md'],
      ['src/*.{ts,md}', 'src/notes.md'],
      ['a?c', 'abc'],
      ['src/**/*.ts', '**/index.ts'],
      ['./src/a.ts', 'src/a.ts'],
    ];
    for (const [first, second] of overlapping) {
      expect(globsOverlap(first, second), `${first} and ${second}`).toBe(true);
    }
  });

  it('answers no where no path can match both', () => {
    const apart: ReadonlyArray<readonly [string, string]> = [
      ['src/**', 'docs/**'],
      ['src/*.ts', 'src/*.md'],
      ['src/*.ts', 'src/a/b.ts'],
      ['a?c', 'abbc'],
      ['src/a.ts', 'src/b.ts'],
      ['*.ts', 'src/a.ts'],
    ];
    for (const [first, second] of apart) {
      expect(globsOverlap(first, second), `${first} and ${second}`).toBe(false);
    }
  });

  it('ignores case only when asked to', () => {
    expect(globsOverlap('SRC/**', 'src/a.ts')).toBe(false);
    expect(globsOverlap('SRC/**', 'src/a.ts', {ignoreCase: true})).toBe(true);
  });
});

describe('isInside', () => {
  it('rejects paths that escape the parent', () => {
    expect(isInside('/repo', '/repo/docs/a.md')).toBe(true);
    expect(isInside('/repo', '/repo/../etc/passwd')).toBe(false);
    expect(isInside('/repo', '/repo')).toBe(false);
  });
});

describe('ids', () => {
  it('mints ids that validate as their own kind only', () => {
    const run = newId('run');
    expect(isIdOf('run', run)).toBe(true);
    expect(isIdOf('decision', run)).toBe(false);
    expect(parseId('run', run)).toBe(run);
  });

  it('rejects untrusted input with an actionable error', () => {
    expect(() => parseId('run', 'd_abc12345')).toThrow(LilCaddieError);
    expect(() => parseId('run', "r_x'; drop table runs")).toThrow(
      /not a valid/
    );
    expect(() => parseId('run', 42)).toThrow(/not a valid run id/);
  });
});

describe('errors', () => {
  it('appends the hint so agents see what to do next', () => {
    const error = new LilCaddieError('No run.', {
      code: 'E_NOT_FOUND',
      hint: 'Run `lilcaddie start`.',
    });
    expect(error.message).toBe('No run.\n→ Run `lilcaddie start`.');
    expect(isLilCaddieError(error, 'E_NOT_FOUND')).toBe(true);
    expect(isLilCaddieError(error, 'E_LEASED')).toBe(false);
    expect(isLilCaddieError(new Error('x'))).toBe(false);
  });

  it('invariant throws E_INVARIANT only when the condition is false', () => {
    expect(() => {
      invariant(true, 'fine');
    }).not.toThrow();
    expect(() => {
      invariant(false, 'broken');
    }).toThrow(/Invariant violated: broken/);
  });

  it('errorChain surfaces the root cause behind a wrapper', () => {
    const root = new Error('ledger is append-only');
    const wrapped = new Error('Failed to run the query', {cause: root});
    expect(errorChain(wrapped)).toBe(
      'Failed to run the query ← ledger is append-only'
    );
    expect(errorChain('plain string')).toBe('plain string');
    expect(errorChain(undefined)).toBe('');
  });

  it('errorCode reads system and lilcaddie codes without casting', () => {
    const enoent = thrownBy(() => fs.readFileSync('/no/such/lilcaddie/file'));
    expect(errorCode(enoent)).toBe('ENOENT');
    expect(errorCode(new LilCaddieError('x', {code: 'E_LEASED'}))).toBe(
      'E_LEASED'
    );
    expect(errorCode(new Error('no code'))).toBeUndefined();
    expect(errorCode({code: 'ENOENT'})).toBeUndefined();
    expect(
      errorCode(Object.assign(new Error('x'), {code: 42}))
    ).toBeUndefined();
    expect(errorCode(null)).toBeUndefined();
  });

  it('errorChain terminates on a cyclic cause chain', () => {
    const a = new Error('a');
    const b = new Error('b', {cause: a});
    a.cause = b;
    expect(errorChain(b)).toBe('b ← a');
  });

  it('assertNever reports the unhandled value', () => {
    expect(() => assertNever('surprise' as never, 'outcome')).toThrow(
      /Unhandled outcome: "surprise"/
    );
  });
});

describe('text', () => {
  it('truncate bounds length and says how much was cut', () => {
    const out = truncate('x'.repeat(500), 100);
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out).toMatch(/truncated \d+ chars/);
    expect(truncate('short', 100)).toBe('short');
  });

  it('tailLines keeps the end of long output', () => {
    const out = tailLines('a\nb\nc\nd', 2);
    expect(out).toBe('… (2 earlier lines)\nc\nd');
  });
});
