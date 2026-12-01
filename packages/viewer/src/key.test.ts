import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {VIEWER_KEY_FILE, VIEWER_KEY_PATTERN, keptViewerKey} from './key.js';

let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-key-'));
  clearLilCaddieEnv();
  vi.stubEnv('LILCADDIE_HOME', home);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, {recursive: true, force: true});
});

describe('the kept viewer key', () => {
  it('is made once, in the person’s own directory, and is the same the next time', () => {
    const first = keptViewerKey();
    expect(first).toMatch(VIEWER_KEY_PATTERN);
    expect(
      fs.readFileSync(path.join(home, VIEWER_KEY_FILE), 'utf8').trim()
    ).toBe(first);
    expect(keptViewerKey()).toBe(first);
  });

  it('is not replaced when the file holds something else', () => {
    fs.writeFileSync(path.join(home, VIEWER_KEY_FILE), 'not a key');
    let thrown: unknown;
    try {
      keptViewerKey();
    } catch (error) {
      thrown = error;
    }
    expect(isLilCaddieError(thrown, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.readFileSync(path.join(home, VIEWER_KEY_FILE), 'utf8')).toBe(
      'not a key'
    );
  });
});
