import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, type Engine} from '@lilcaddie/core';
import {ENV, type HarnessId} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {handleHook} from './hooks.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-checkout-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do', protect: ['locked/**']}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function oneWriter(): void {
  writeFixture(root, '.lilcaddie/config.json', {checkout: {oneWriter: true}});
}

function withEngine<T>(use: (engine: Engine) => T): T {
  const session = openProject(root, {actor: 'test'});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

const holder = (): string | null =>
  withEngine(engine => engine.checkoutHolder()?.session ?? null);

const writes = (
  session: string | undefined,
  file: string,
  harness: HarnessId = 'claude',
  tool = 'Edit'
) =>
  handleHook(
    harness,
    'pre-tool',
    JSON.stringify({
      cwd: root,
      tool_name: tool,
      tool_input: {file_path: path.join(root, file)},
      ...(session === undefined ? {} : {session_id: session}),
    }),
    {cwd: root}
  );

function refusal(reply: Awaited<ReturnType<typeof writes>>): string | null {
  return reply.output === null ? null : JSON.stringify(reply.output);
}

describe('a second session writing to one checkout', () => {
  it('is let through where the project has not asked for one writer', async () => {
    expect(refusal(await writes('session-a', 'src/a.ts'))).toBeNull();
    expect(refusal(await writes('session-b', 'src/a.ts'))).toBeNull();
    expect(holder()).toBeNull();
  });

  it('is refused, and told who holds the checkout and what to do', async () => {
    oneWriter();

    expect(refusal(await writes('session-a', 'src/a.ts'))).toBeNull();
    const second = refusal(await writes('session-b', 'src/b.ts'));

    expect(holder()).toBe('session-a');
    expect(second).toContain('src/b.ts');
    expect(second).toContain('Another session holds this checkout');
    expect(second).toContain('2026-01-01T00:30:00.000Z');
    expect(second).toContain('lilcaddie checkout release');
    expect(second).toContain('"permissionDecision":"deny"');
  });

  it('never holds back the session that holds the checkout', async () => {
    oneWriter();
    await writes('session-a', 'src/a.ts');
    await writes('session-b', 'src/b.ts');

    expect(refusal(await writes('session-a', 'src/c.ts'))).toBeNull();
  });

  it('lets the second session write once the first has written nothing for half an hour', async () => {
    oneWriter();
    await writes('session-a', 'src/a.ts');

    vi.stubEnv(ENV.now, '2026-01-01T00:30:00.000Z');

    expect(refusal(await writes('session-b', 'src/b.ts'))).toBeNull();
    expect(holder()).toBe('session-b');
    expect(refusal(await writes('session-a', 'src/a.ts'))).toContain(
      'Another session holds this checkout'
    );
  });

  it('keeps the checkout for a session still at work, though it only reads and runs commands', async () => {
    oneWriter();
    await writes('session-a', 'src/a.ts');
    for (const minute of ['10', '20', '30', '40']) {
      vi.stubEnv(ENV.now, `2026-01-01T00:${minute}:00.000Z`);
      await handleHook(
        'claude',
        'post-tool',
        JSON.stringify({
          cwd: root,
          session_id: 'session-a',
          tool_name: 'Bash',
          tool_input: {command: 'pnpm test'},
        }),
        {cwd: root}
      );
    }

    expect(refusal(await writes('session-b', 'src/b.ts'))).toContain(
      'Another session holds this checkout'
    );
    expect(holder()).toBe('session-a');
  });

  it('holds sessions of different harnesses apart too', async () => {
    oneWriter();
    await writes('session-a', 'src/a.ts', 'claude');

    const second = await writes('session-b', 'src/b.ts', 'gemini', 'replace');

    expect(refusal(second)).toContain('Another session holds this checkout');
  });

  it('refuses nothing that is not a write to a file here', async () => {
    oneWriter();
    await writes('session-a', 'src/a.ts');

    const reads = await writes('session-b', 'src/a.ts', 'opencode', 'read');
    const elsewhere = await handleHook(
      'claude',
      'pre-tool',
      JSON.stringify({
        cwd: root,
        session_id: 'session-b',
        tool_name: 'Write',
        tool_input: {
          file_path: path.join(os.tmpdir(), 'lilcaddie-not-here.txt'),
        },
      }),
      {cwd: root}
    );
    const shell = await handleHook(
      'claude',
      'pre-tool',
      JSON.stringify({
        cwd: root,
        session_id: 'session-b',
        tool_name: 'Bash',
        tool_input: {command: 'ls'},
      }),
      {cwd: root}
    );

    expect(refusal(reads)).toBeNull();
    expect(refusal(elsewhere)).toBeNull();
    expect(refusal(shell)).toBeNull();
    expect(holder()).toBe('session-a');
  });

  it('neither holds back nor counts a session its harness does not name', async () => {
    oneWriter();

    expect(refusal(await writes(undefined, 'src/a.ts'))).toBeNull();
    expect(holder()).toBeNull();

    await writes('session-a', 'src/a.ts');
    expect(refusal(await writes(undefined, 'src/b.ts'))).toBeNull();
  });

  it('still keeps the holder from a path its phase protects', async () => {
    oneWriter();
    withEngine(engine => engine.startRun('easy'));

    const reply = refusal(await writes('session-a', 'locked/x.ts'));

    expect(reply).toContain('is protected during phase');
    expect(holder()).toBe('session-a');
  });
});

describe('a session ending its turn in a checkout another session writes in', () => {
  const stops = (session: string | undefined) =>
    handleHook(
      'claude',
      'stop',
      JSON.stringify({
        cwd: root,
        ...(session === undefined ? {} : {session_id: session}),
      }),
      {cwd: root}
    );
  const attempts = (): number =>
    withEngine(engine => {
      const run = engine.currentRun();
      return run === null ? 0 : engine.gateCounts(run.id).attempts;
    });
  const gated = (): void => {
    writeFixture(root, '.lilcaddie/loops/easy.json', {
      name: 'easy',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'proof'}]}],
    });
  };

  it('does not have the run judged: the run is the writing session’s, and no attempt of its is used', async () => {
    oneWriter();
    gated();
    withEngine(engine => engine.startRun('easy'));
    await writes('session-a', 'src/a.ts');

    const reply = await stops('session-b');

    expect(reply.output).toBeNull();
    expect(attempts()).toBe(0);
  });

  it('has the run judged for the session that holds the checkout', async () => {
    oneWriter();
    gated();
    withEngine(engine => engine.startRun('easy'));
    await writes('session-a', 'src/a.ts');

    const reply = await stops('session-a');

    expect(reply.output).toMatchObject({decision: 'block'});
    expect(attempts()).toBe(1);
  });

  it('has the run judged as before where nobody holds the checkout', async () => {
    gated();
    withEngine(engine => engine.startRun('easy'));

    const reply = await stops('session-b');

    expect(reply.output).toMatchObject({decision: 'block'});
    expect(attempts()).toBe(1);
  });

  it('has the run judged for a session with no name, whoever holds the checkout', async () => {
    oneWriter();
    gated();
    withEngine(engine => engine.startRun('easy'));
    await writes('session-a', 'src/a.ts');

    const reply = await stops(undefined);

    expect(reply.output).toMatchObject({decision: 'block'});
    expect(attempts()).toBe(1);
  });
});
