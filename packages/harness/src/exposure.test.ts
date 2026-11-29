import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  EXPOSURE_ACTIVITY,
  exposureRecordSchema,
  openProject,
  type ActivityRow,
} from '@looprig/core';
import {sha256} from '@looprig/shared';
import {clearLooprigEnv, writeFixture} from '@looprig/testing';

import {handleHook} from './hooks.js';

let root: string;

const INSTRUCTIONS = 'Create the file DONE.';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-exposure-'));
  clearLooprigEnv();
  writeFixture(root, '.looprig/loops/work.json', {
    name: 'work',
    phases: [
      {
        id: 'do',
        instructions: INSTRUCTIONS,
        gates: [{type: 'file', path: 'DONE'}],
      },
    ],
  });
});

afterEach(() => {
  // Fails on Windows if a hook left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

function inProject<T>(
  action: (session: ReturnType<typeof openProject>) => T
): T {
  const session = openProject(root, {actor: 'test'});
  try {
    return action(session);
  } finally {
    session.close();
  }
}

const exposures = (): ActivityRow[] =>
  inProject(({engine}) => engine.activity({name: EXPOSURE_ACTIVITY}));

const send = (event: 'session-start' | 'stop'): ReturnType<typeof handleHook> =>
  handleHook('claude', event, JSON.stringify({cwd: root}), {cwd: root});

describe('what the hooks show an agent', () => {
  it('is recorded when a session starts in an active run', async () => {
    const runId = inProject(({engine}) => engine.startRun('work').id);

    await send('session-start');

    const [row, ...others] = exposures();
    expect(others).toEqual([]);
    expect(row).toMatchObject({source: 'harness', runId, ok: true});
    expect(exposureRecordSchema.parse(JSON.parse(row?.args ?? ''))).toEqual({
      loop: 'work',
      phase: 'do',
      attempt: 0,
      instructions: sha256(INSTRUCTIONS),
      skill: null,
      memories: [],
    });
  });

  it('is recorded again for the attempt a refused stop sends the agent back to', async () => {
    inProject(({engine}) => engine.startRun('work'));
    await send('session-start');

    await send('stop');

    const attempts = exposures().map(
      row => exposureRecordSchema.parse(JSON.parse(row.args)).attempt
    );
    // Newest first.
    expect(attempts).toEqual([1, 0]);
  });

  it('is not recorded where there is no run', async () => {
    await send('session-start');

    expect(exposures()).toEqual([]);
  });
});
