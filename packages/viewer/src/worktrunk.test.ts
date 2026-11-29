import {describe, expect, it} from 'vitest';

import {parseWorktrunkList} from './worktrunk.js';

describe('parseWorktrunkList', () => {
  it('reads what Worktrunk says about each branch', () => {
    // The shape is the one https://worktrunk.dev/list/ documents for schema 2.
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
          // A row with no branch (a detached checkout) has nothing to key by.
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
    // The older bare-array schema, and a schema not yet known.
    expect(parseWorktrunkList('[{"branch":"main"}]')).toBeNull();
    expect(parseWorktrunkList('{"schema":3,"items":[]}')).toBeNull();
  });
});
