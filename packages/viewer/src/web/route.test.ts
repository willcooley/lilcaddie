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
    expect(parseRoute('#/inbox/r_mx0abc123456')).toEqual({page: 'inbox'});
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

  it('reads the list of runs, and one run told from start to finish', () => {
    expect(parseRoute('#/runs')).toEqual({page: 'runs', run: null});
    expect(parseRoute('#/runs/r_mx0abc123456')).toEqual({
      page: 'runs',
      run: 'r_mx0abc123456',
    });
    expect(formatRoute({page: 'runs', run: 'r_mx0abc123456'})).toBe(
      '#/runs/r_mx0abc123456'
    );
  });

  it('reads the agents page, and one agent on it', () => {
    expect(parseRoute('#/agents')).toEqual({page: 'agents', agent: null});
    expect(parseRoute('#/agents/claude%3Areviewer')).toEqual({
      page: 'agents',
      agent: 'claude:reviewer',
    });
    expect(formatRoute({page: 'agents', agent: null})).toBe('#/agents');
    expect(formatRoute({page: 'agents', agent: 'claude:reviewer'})).toBe(
      '#/agents/claude%3Areviewer'
    );
  });

  it('reads the architecture page as the application, and a part from its own address', () => {
    // Arrange
    const part = 'file:packages/api/src/a b.ts';

    // Act
    const address = formatRoute({page: 'architecture', part});

    // Assert
    expect(address).toBe(
      '#/architecture/file%3Apackages%2Fapi%2Fsrc%2Fa%20b.ts'
    );
    expect(parseRoute(address)).toEqual({page: 'architecture', part});
    expect(parseRoute('#/architecture')).toEqual({
      page: 'architecture',
      part: 'app',
    });
  });

  it('reads the guide, a section of it, and a topic in that section', () => {
    expect(parseRoute('#/docs')).toEqual({
      page: 'docs',
      section: null,
      topic: null,
    });
    expect(parseRoute('#/docs/howto')).toEqual({
      page: 'docs',
      section: 'howto',
      topic: null,
    });
    expect(parseRoute('#/docs/howto/howto-route')).toEqual({
      page: 'docs',
      section: 'howto',
      topic: 'howto-route',
    });
    expect(
      formatRoute({page: 'docs', section: 'howto', topic: 'howto-route'})
    ).toBe('#/docs/howto/howto-route');
    expect(formatRoute({page: 'docs', section: null, topic: null})).toBe(
      '#/docs'
    );
  });

  it('reads the teach page, and one run on it', () => {
    expect(parseRoute('#/teach')).toEqual({page: 'teach', run: null});
    expect(parseRoute('#/teach/r_mx0abc123456')).toEqual({
      page: 'teach',
      run: 'r_mx0abc123456',
    });
    expect(formatRoute({page: 'teach', run: null})).toBe('#/teach');
  });

  it('writes an address that reads back as the same route', () => {
    const routes: Route[] = [
      {page: 'overview'},
      {page: 'inbox'},
      {page: 'activity'},
      {page: 'runs', run: null},
      {page: 'runs', run: 'r_mx0abc123456'},
      {page: 'teach', run: null},
      {page: 'teach', run: 'r_mx0abc123456'},
      {page: 'workflows', workflow: null, run: null},
      {page: 'workflows', workflow: 'security-review', run: null},
      {page: 'workflows', workflow: 'bugfix', run: 'r_mx0abc123456'},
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
    expect(parseRoute('#/workflows/r_mx0abc123456')).toMatchObject({
      workflow: 'r_mx0abc123456',
      run: null,
    });
  });

  it.each([
    '#/%',
    '#/architecture/%E0%A4%A',
    '#/runs/%zz',
    '#/docs/howto/%',
    '#/%C3%28/x',
  ])('reads the overview from the malformed address %j', address => {
    // Arrange
    const malformed = address;

    // Act
    const route = parseRoute(malformed);

    // Assert
    expect(route).toEqual({page: 'overview'});
  });
});
