import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {removeTree, writeFileWhole} from './write.js';

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-write-'));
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
    const file = path.join(directory, 'settings.json');
    fs.mkdirSync(file);
    fs.writeFileSync(path.join(file, 'kept'), 'x');

    expect(() => {
      writeFileWhole(file, 'new');
    }).toThrow();
    expect(fs.readdirSync(file)).toEqual(['kept']);
    expect(fs.readdirSync(directory)).toEqual(['settings.json']);
  });
});

describe('removeTree', () => {
  it('removes a directory and all in it, and says nothing went wrong', () => {
    const tree = path.join(directory, 'copy');
    fs.mkdirSync(path.join(tree, 'deep', 'er'), {recursive: true});
    fs.writeFileSync(path.join(tree, 'deep', 'er', 'file.txt'), 'x');

    expect(removeTree(tree)).toBeNull();
    expect(fs.existsSync(tree)).toBe(false);
  });

  it('takes a directory that is not there as removed', () => {
    expect(removeTree(path.join(directory, 'never-made'))).toBeNull();
  });

  it('says why, and does not throw, where the directory cannot be removed', () => {
    const impossible = path.join(directory, 'bad\0name');

    const why = removeTree(impossible);

    expect(typeof why).toBe('string');
    expect(why).not.toBe('');
  });
});
