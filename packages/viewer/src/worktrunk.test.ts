import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  allowLongTests,
  PLANTED_LAYOUTS,
  plantRepository,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {parseWorktrunkList, readWorktrunk} from './worktrunk.js';

allowLongTests();

describe('parseWorktrunkList', () => {
  it('reads what Worktrunk says about each branch', () => {
    const listed = parseWorktrunkList(
      JSON.stringify({
        schema: 2,
        repo: {default_branch: 'main'},
        collected: {ci: true, summary: false},
        items: [
          {
            branch: 'feature',
            head: {sha: '05a4a45d', subject: 'Add login page'},
            worktree: {path: '/home/user/repo.feature', current: true},
            default_branch: {ahead: 3, behind: 1},
            pr: {number: 42, url: 'https://example.invalid/pr/42'},
            checks: {status: 'passed'},
            marker: '🚧',
          },
          {branch: 'main', worktree: {path: '/home/user/repo', main: true}},
          {worktree: {path: '/home/user/repo.look', detached: true}},
        ],
      })
    );
    expect(listed?.get('feature')).toEqual({
      pr: {number: 42, url: 'https://example.invalid/pr/42'},
      checks: 'passed',
      marker: '🚧',
      ahead: 3,
      behind: 1,
    });
    expect(listed?.get('main')).toEqual({
      pr: null,
      checks: null,
      marker: null,
      ahead: null,
      behind: null,
    });
    expect(listed?.size).toBe(2);
  });

  it('is null for anything that is not that output', () => {
    expect(parseWorktrunkList('')).toBeNull();
    expect(parseWorktrunkList('usage: wt [-w id] new-tab')).toBeNull();
    expect(parseWorktrunkList('[{"branch":"main"}]')).toBeNull();
    expect(parseWorktrunkList('{"schema":3,"items":[]}')).toBeNull();
  });
});

describe('readWorktrunk', () => {
  const STARTED = 'STARTED';
  let base: string;
  let programs: string;

  /** Node under the name of `wt`: asked for `list`, it runs the `list.js` of the folder it is started in. */
  function installWorktrunk(): void {
    const name = process.platform === 'win32' ? 'git-wt.exe' : 'git-wt';
    fs.copyFileSync(process.execPath, path.join(programs, name));
    fs.chmodSync(path.join(programs, name), 0o755);
    vi.stubEnv('PATH', `${programs}${path.delimiter}${process.env['PATH']}`);
  }

  function writeList(folder: string): void {
    writeFixture(
      folder,
      'list.js',
      `require('node:fs').writeFileSync('${STARTED}', ''); console.log('{"schema":2,"items":[{"branch":"main"}]}');`
    );
  }

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-worktrunk-'));
    programs = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-programs-'));
    installWorktrunk();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(base, {recursive: true, force: true});
    fs.rmSync(programs, {recursive: true, force: true});
  });

  it('asks Worktrunk in an ordinary checkout', () => {
    plantRepository(base);
    writeList(base);

    expect([...(readWorktrunk(base)?.keys() ?? [])]).toEqual(['main']);
    expect(fs.existsSync(path.join(base, STARTED))).toBe(true);
  });

  it.each(PLANTED_LAYOUTS)(
    'starts nothing in a folder whose files git would take for a repository (%s)',
    layout => {
      const {folder} = plantRepository(base, layout);
      writeList(folder);

      expect(readWorktrunk(folder)).toBeNull();
      expect(fs.existsSync(path.join(folder, STARTED))).toBe(false);
    }
  );
});
