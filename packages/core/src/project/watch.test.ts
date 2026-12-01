import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {openProject} from './project.js';
import {
  lookAt,
  watchNotices,
  watchSetting,
  type Watched,
  type WatchSetting,
} from './watch.js';

const SETTING: WatchSetting = {stalledAfterMinutes: 20, limitAt: 80};

const SEEN: Watched = {
  now: '2026-11-30T12:00:00.000Z',
  project: 'shop',
  run: {id: 'r_1', loop: 'change', status: 'active'},
  lastHeard: '2026-11-30T11:55:00.000Z',
  limits: [],
};

const NOTHING: ReadonlySet<string> = new Set();

describe('what a look is worth telling', () => {
  it('says nothing of a run that was heard from lately', () => {
    expect(watchNotices(NOTHING, SEEN, SETTING).notices).toEqual([]);
  });

  it('tells of an active run nothing has been heard from, once', () => {
    const quiet = {...SEEN, lastHeard: '2026-11-30T11:40:00.000Z'};

    const first = watchNotices(NOTHING, quiet, SETTING);
    expect(first.notices).toEqual([
      {event: 'stalled', project: 'shop', loop: 'change', run: 'r_1'},
    ]);

    const later = {...quiet, now: '2026-11-30T12:05:00.000Z'};
    expect(watchNotices(first.told, later, SETTING).notices).toEqual([]);
  });

  it('tells again of a run that was worked on and then went quiet again', () => {
    const first = watchNotices(
      NOTHING,
      {...SEEN, lastHeard: '2026-11-30T11:40:00.000Z'},
      SETTING
    );
    const worked = watchNotices(
      first.told,
      {
        ...SEEN,
        now: '2026-11-30T12:10:00.000Z',
        lastHeard: '2026-11-30T12:09:00.000Z',
      },
      SETTING
    );
    expect(worked.notices).toEqual([]);
    expect(worked.told.size).toBe(0);

    const again = watchNotices(
      worked.told,
      {
        ...SEEN,
        now: '2026-11-30T12:40:00.000Z',
        lastHeard: '2026-11-30T12:09:00.000Z',
      },
      SETTING
    );
    expect(again.notices).toHaveLength(1);
  });

  it('says nothing of a run that waits for a person, or of no run, or of a record with nothing in it', () => {
    const old = '2026-11-30T09:00:00.000Z';
    for (const seen of [
      {
        ...SEEN,
        lastHeard: old,
        run: {id: 'r_1', loop: 'change', status: 'escalated'},
      },
      {...SEEN, lastHeard: old, run: null},
      {...SEEN, lastHeard: null},
    ]) {
      expect(watchNotices(NOTHING, seen, SETTING).notices).toEqual([]);
    }
  });

  it('tells of a usage limit that is close, once for each time it starts again', () => {
    const limit = {
      at: '2026-11-30T11:59:00.000Z',
      harness: 'claude',
      window: 'five_hour',
      used: 86,
      resetsAt: '2026-11-30T15:00:00.000Z',
    } as const;
    const seen = {
      ...SEEN,
      limits: [limit, {...limit, window: 'seven_day', used: 41} as const],
    };

    const first = watchNotices(NOTHING, seen, SETTING);
    expect(first.notices).toEqual([
      {
        event: 'limit',
        harness: 'claude',
        window: '5-hour',
        used: 86,
        resetsAt: '2026-11-30T15:00:00.000Z',
      },
    ]);
    expect(watchNotices(first.told, seen, SETTING).notices).toEqual([]);

    const next = {
      ...seen,
      limits: [{...limit, used: 91, resetsAt: '2026-11-30T20:00:00.000Z'}],
    };
    expect(watchNotices(first.told, next, SETTING).notices).toHaveLength(1);
  });

  it('takes what the person left out of their file from the defaults', () => {
    expect(watchSetting(null)).toEqual({stalledAfterMinutes: 20, limitAt: 80});
    expect(
      watchSetting({
        url: 'https://ntfy.sh/t',
        on: ['stalled'],
        stalledAfterMinutes: 45,
      })
    ).toEqual({stalledAfterMinutes: 45, limitAt: 80});
  });
});

describe('a look', () => {
  let root: string;
  let home: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-watch-'));
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-watch-home-'));
    clearLilCaddieEnv();
    vi.stubEnv('LILCADDIE_HOME', home);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(root, {recursive: true, force: true});
    fs.rmSync(home, {recursive: true, force: true});
  });

  it('sees nothing where there is no project, and makes none', () => {
    expect(lookAt(root)).toMatchObject({run: null, lastHeard: null});
    expect(fs.readdirSync(root)).toEqual([]);
    expect(lookAt(null)).toMatchObject({project: '', run: null});
  });

  it('sees the run a checkout is on, and writes nothing to see it', () => {
    writeFixture(root, '.lilcaddie/loops/notes.json', {
      name: 'notes',
      phases: [{id: 'write', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    expect(lookAt(root).run).toBeNull();
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);

    const session = openProject(root, {actor: 'test'});
    let id: string;
    try {
      id = session.engine.startRun('notes', {goal: 'Write.'}).id;
    } finally {
      session.close();
    }

    expect(lookAt(root)).toMatchObject({
      project: path.basename(root),
      run: {id, loop: 'notes', status: 'active'},
    });
  });
});
