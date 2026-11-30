import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {writeFileWhole} from './write.js';

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-write-'));
});

afterEach(() => {
  fs.rmSync(directory, {recursive: true, force: true});
});

describe('writeFileWhole', () => {
  it('replaces a file, and makes one where there was none, leaving nothing else behind', () => {
    const file = path.join(directory, 'settings.json');
    writeFileWhole(file, '{"a":1}\n');
    expect(fs.readFileSync(file, 'utf8')).toBe('{"a":1}\n');
    writeFileWhole(file, '{"a":2}\n');
    expect(fs.readFileSync(file, 'utf8')).toBe('{"a":2}\n');
    expect(fs.readdirSync(directory)).toEqual(['settings.json']);
  });

  it('leaves the file as it was when it cannot be replaced', () => {
    // A folder where the file should go: the write lands beside it, and
    // the rename over it fails.
    const file = path.join(directory, 'settings.json');
    fs.mkdirSync(file);
    fs.writeFileSync(path.join(file, 'kept'), 'x');

    expect(() => {
      writeFileWhole(file, 'new');
    }).toThrow();
    expect(fs.readdirSync(file)).toEqual(['kept']);
    // The temporary file is gone too.
    expect(fs.readdirSync(directory)).toEqual(['settings.json']);
  });
});
