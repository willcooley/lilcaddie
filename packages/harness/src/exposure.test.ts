import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  BRIEFING_ACTIVITY,
  EXPOSURE_ACTIVITY,
  briefingRecordSchema,
  exposureRecordSchema,
  openProject,
  type ActivityRow,
} from '@looprig/core';
import {sha256} from '@looprig/shared';
import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {handleHook} from './hooks.js';

// The prompt tests index a source tree.
allowLongTests();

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

describe('what the prompt hook sends along with a prompt', () => {
  const ask = (
    harness: 'claude' | 'gemini',
    prompt: string
  ): ReturnType<typeof handleHook> =>
    handleHook(
      harness,
      'prompt',
      JSON.stringify({cwd: root, prompt, session_id: 's1'}),
      {cwd: root}
    );

  const briefings = (): unknown[] =>
    inProject(({engine}) =>
      engine
        .activity({name: BRIEFING_ACTIVITY})
        .map(row => briefingRecordSchema.parse(JSON.parse(row.args)))
    );

  beforeEach(() => {
    writeFixture(root, 'src/store.ts', 'export function openStore() {}\n');
  });

  it('is where a name in it is defined, and is recorded', async () => {
    const memory = inProject(({engine}) =>
      engine.writeMemory({content: 'openStore must be closed on every path.'})
    );

    const reply = await ask('claude', 'Why does openStore fail twice?');

    expect(reply.output).toEqual({
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext: expect.stringMatching(
          /function openStore — src\/store\.ts:1[^]*must be closed on every path/
        ) as unknown,
      },
    });
    expect(briefings()).toEqual([
      {
        session: 's1',
        phase: null,
        symbols: ['src/store.ts#openStore'],
        memories: [memory.id],
      },
    ]);
  });

  it('is named as each harness names the event', async () => {
    const reply = await ask('gemini', 'Why does openStore fail twice?');

    expect(reply.output).toMatchObject({
      hookSpecificOutput: {hookEventName: 'BeforeAgent'},
    });
  });

  it('is nothing for a prompt that names no code, or the same name again', async () => {
    expect(await ask('claude', 'Carry on with the store.')).toEqual({
      output: null,
    });
    await ask('claude', 'Why does openStore fail twice?');
    expect(await ask('claude', 'And where is openStore used?')).toEqual({
      output: null,
    });

    expect(briefings()).toHaveLength(1);
  });

  it('is nothing where there is no project, and the prompt goes ahead', async () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-none-'));
    try {
      const reply = await handleHook(
        'claude',
        'prompt',
        JSON.stringify({cwd: elsewhere, prompt: 'Why does openStore fail?'}),
        {cwd: elsewhere}
      );

      expect(reply.output).toBeNull();
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });
});
