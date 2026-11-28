/**
 * Regressions found by running real scenarios against the built binaries.
 * Each test names the behaviour that was wrong.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  ENV,
  LooprigError,
  errorChain,
  globToRegExp,
  hashTextFile,
  isDirectory,
  isLooprigError,
  nowIso,
  pageLimit,
  parseId,
  requireWhole,
  sha256,
  stripBom,
} from './index.js';

/** Returns whatever `fn` throws, or undefined if it returns normally. */
function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-shared-'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, {recursive: true, force: true});
});

describe('stripBom', () => {
  it('removes a leading byte-order mark so JSON.parse accepts the text', () => {
    const withBom = '\uFEFF{"a":1}';
    expect(thrownBy(() => JSON.parse(withBom) as unknown)).toBeInstanceOf(
      SyntaxError
    );
    expect(JSON.parse(stripBom(withBom))).toEqual({a: 1});
  });

  it('leaves other text alone, including a mark that is not leading', () => {
    expect(stripBom('plain')).toBe('plain');
    expect(stripBom('a\uFEFFb')).toBe('a\uFEFFb');
    expect(stripBom('')).toBe('');
  });
});

describe('errorChain', () => {
  it('does not repeat a cause its wrapper already quotes', () => {
    const cause = new Error('Unexpected token');
    const wrapper = new LooprigError(
      'a.json: is not valid JSON (Unexpected token).',
      {
        cause,
      }
    );
    expect(errorChain(wrapper)).toBe(
      'a.json: is not valid JSON (Unexpected token).'
    );
  });

  it('still shows a cause the wrapper does not mention', () => {
    const wrapper = new LooprigError('Could not load.', {
      cause: new Error('disk on fire'),
    });
    expect(errorChain(wrapper)).toBe('Could not load. ← disk on fire');
  });
});

describe('globToRegExp', () => {
  it('matches case exactly unless asked not to', () => {
    expect(globToRegExp('test/**').test('TEST/a.js')).toBe(false);
    expect(globToRegExp('test/**', {ignoreCase: true}).test('TEST/A.js')).toBe(
      true
    );
    expect(globToRegExp('test.js', {ignoreCase: true}).test('testXjs')).toBe(
      false
    );
  });
});

describe('hashTextFile', () => {
  it('gives CRLF and LF copies of a file the same hash', () => {
    const unix = path.join(dir, 'unix.md');
    const windows = path.join(dir, 'windows.md');
    fs.writeFileSync(unix, '# Report\nline\n');
    fs.writeFileSync(windows, '# Report\r\nline\r\n');
    expect(hashTextFile(windows)).toBe(hashTextFile(unix));
    expect(hashTextFile(unix)).toBe(sha256('# Report\nline\n'));
  });

  it('still tells a real edit apart, and reports a missing file as null', () => {
    const file = path.join(dir, 'a.md');
    fs.writeFileSync(file, 'one\n');
    const before = hashTextFile(file);
    fs.writeFileSync(file, 'one\r\ntwo\r\n');
    expect(hashTextFile(file)).not.toBe(before);
    expect(hashTextFile(path.join(dir, 'missing.md'))).toBeNull();
  });
});

describe('isDirectory', () => {
  it('is true only for a directory that exists', () => {
    const file = path.join(dir, 'file.txt');
    fs.writeFileSync(file, 'x');
    expect(isDirectory(dir)).toBe(true);
    expect(isDirectory(file)).toBe(false);
    expect(isDirectory(path.join(dir, 'nope'))).toBe(false);
  });
});

describe('requireWhole and pageLimit', () => {
  it('refuse NaN, which SQLite would read as "no limit"', () => {
    for (const bad of [Number.NaN, 1.5, Number.POSITIVE_INFINITY]) {
      const error = thrownBy(() => requireWhole(bad, 'limit'));
      expect(isLooprigError(error, 'E_INVALID_INPUT')).toBe(true);
      expect(isLooprigError(thrownBy(() => pageLimit(bad, 50, 500)))).toBe(
        true
      );
    }
    expect(requireWhole(0, 'after')).toBe(0);
  });

  it('holds a page size between 1 and the maximum', () => {
    expect(pageLimit(undefined, 50, 500)).toBe(50);
    expect(pageLimit(0, 50, 500)).toBe(1);
    expect(pageLimit(-5, 50, 500)).toBe(1);
    expect(pageLimit(20, 50, 500)).toBe(20);
    expect(pageLimit(999_999, 50, 500)).toBe(500);
  });
});

describe('nowIso', () => {
  it('uses LOOPRIG_NOW when it is a timestamp', () => {
    vi.stubEnv(ENV.now, '2020-01-02T03:04:05.000Z');
    expect(nowIso()).toBe('2020-01-02T03:04:05.000Z');
  });

  it('refuses a LOOPRIG_NOW that is not a timestamp, rather than recording it', () => {
    for (const bad of ['yesterday', '2020-01-02', '2020-13-45T99:99:99Z']) {
      vi.stubEnv(ENV.now, bad);
      const error = thrownBy(() => nowIso());
      expect(isLooprigError(error, 'E_INVALID_INPUT')).toBe(true);
      expect(errorChain(error)).toContain(bad);
    }
  });
});

describe('parseId', () => {
  it('points only at commands that exist', () => {
    const error = thrownBy(() => parseId('run', 'garbage'));
    expect(errorChain(error)).toContain('looprig status');
    expect(errorChain(error)).not.toContain('looprig runs');
  });
});
