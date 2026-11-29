import {describe, expect, it} from 'vitest';

import {PAGES, formatRoute, parseRoute, type Route} from './route.js';

describe('routes', () => {
  it('reads the overview from an empty address, and from anything it does not know', () => {
    for (const hash of ['', '#', '#/', '#/nowhere', '#/settings/x']) {
      expect(parseRoute(hash)).toEqual({page: 'overview'});
    }
  });

  it('reads every page by its name', () => {
    for (const page of PAGES) {
      expect(parseRoute(formatRoute(parseRoute(`#/${page}`))).page).toBe(page);
    }
    expect(parseRoute('#/inbox')).toEqual({page: 'inbox'});
    // Only the workflows page takes anything after its name.
    expect(parseRoute('#/runs/r_mx0abc123456')).toEqual({page: 'runs'});
  });

  it('reads the workflows page, a workflow on it, and a run of that workflow', () => {
    expect(parseRoute('#/workflows')).toEqual({
      page: 'workflows',
      workflow: null,
      run: null,
    });
    expect(parseRoute('#/workflows/bugfix')).toEqual({
      page: 'workflows',
      workflow: 'bugfix',
      run: null,
    });
    expect(parseRoute('#/workflows/bugfix/r_mx0abc123456')).toEqual({
      page: 'workflows',
      workflow: 'bugfix',
      run: 'r_mx0abc123456',
    });
  });

  it('writes an address that reads back as the same route', () => {
    const routes: Route[] = [
      {page: 'overview'},
      {page: 'inbox'},
      {page: 'activity'},
      {page: 'workflows', workflow: null, run: null},
      {page: 'workflows', workflow: 'security-review', run: null},
      {page: 'workflows', workflow: 'bugfix', run: 'r_mx0abc123456'},
      // A name with characters an address would otherwise misread.
      {page: 'workflows', workflow: 'a/b c#d', run: null},
    ];
    for (const route of routes) {
      expect(parseRoute(formatRoute(route))).toEqual(route);
    }
  });

  it('never writes a run without the workflow it belongs to', () => {
    expect(
      formatRoute({page: 'workflows', workflow: null, run: 'r_mx0abc123456'})
    ).toBe('#/workflows/r_mx0abc123456');
    // Which reads back as a workflow of that name that does not exist: the
    // page then shows "select a workflow", not someone else's run.
    expect(parseRoute('#/workflows/r_mx0abc123456')).toMatchObject({
      workflow: 'r_mx0abc123456',
      run: null,
    });
  });
});
