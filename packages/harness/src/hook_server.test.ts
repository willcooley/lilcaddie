import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, startCommandRunner} from '@looprig/core';
import {ENV, isLooprigError} from '@looprig/shared';
import {clearLooprigEnv, writeFixture} from '@looprig/testing';

import {
  askHookServer,
  hookServerIsUp,
  startHookServer,
  type HookRequest,
  type HookServer,
} from './hook_server.js';
import {
  clearHelperEndpoint,
  helperAddress,
  readHelperEndpoint,
  writeHelperEndpoint,
} from './sandbox.js';

const TOKEN = 'a'.repeat(64);
let root: string;
let server: HookServer;
let address: string;

beforeEach(async () => {
  clearLooprigEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-hook-server-'));
  // Where a helper's address is remembered: this test's own, not a person's.
  vi.stubEnv(ENV.home, path.join(root, 'home'));
  writeFixture(root, '.looprig/loops/work.json', {
    name: 'work',
    phases: [
      {
        id: 'do',
        protect: ['test/**'],
        gates: [{type: 'command', run: 'node -e "process.exit(0)"'}],
      },
    ],
  });
  const session = openProject(root, {actor: 'test'});
  try {
    session.engine.startRun('work');
  } finally {
    session.close();
  }
  server = await startHookServer({
    port: 0,
    host: '127.0.0.1',
    token: TOKEN,
    cwd: root,
  });
  address = `http://127.0.0.1:${server.port}/${TOKEN}`;
});

afterEach(async () => {
  await server.close();
  clearHelperEndpoint(root);
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const ask = (request: Partial<HookRequest> = {}, at = address) =>
  askHookServer(
    at,
    {harness: 'claude', event: 'pre-tool', payload: '{}', ...request},
    30_000
  );

const activity = (name: string) => {
  const session = openProject(root, {actor: 'test'});
  try {
    return session.engine.activity().filter(row => row.name === name);
  } finally {
    session.close();
  }
};

describe('the hook server', () => {
  it('handles a hook as the command would, and gives its reply', async () => {
    const reply = await ask({
      payload: JSON.stringify({
        cwd: root,
        tool_name: 'Edit',
        tool_input: {file_path: 'test/a.test.ts'},
      }),
    });
    expect(reply?.output).toMatchObject({
      hookSpecificOutput: {permissionDecision: 'deny'},
    });
    // A hook with nothing to say answers with nothing, not with a failure.
    expect(
      await ask({
        payload: JSON.stringify({
          cwd: root,
          tool_name: 'Edit',
          tool_input: {file_path: 'src/a.ts'},
        }),
      })
    ).toEqual({output: null});
  });

  it('records the tokens the caller read, having no transcript of its own', async () => {
    await ask({
      event: 'prompt',
      payload: JSON.stringify({
        cwd: root,
        prompt: 'go on',
        session_id: 's1',
        transcript_path: 'C:\\\\Users\\\\someone\\\\.claude\\\\s1.jsonl',
      }),
      usage: {input: 10, output: 5, cacheRead: 100, cacheWrite: 20, replies: 2},
    });
    const [reading] = activity('tokens');
    expect(JSON.parse(reading?.args ?? '{}')).toMatchObject({
      session: 's1',
      total: 135,
    });
    // The caller looked and found nothing: nothing is recorded, or read here.
    await ask({
      event: 'prompt',
      payload: JSON.stringify({
        cwd: root,
        prompt: 'again',
        session_id: 's2',
        transcript_path: 'C:\\\\nowhere\\\\s2.jsonl',
      }),
      usage: null,
    });
    expect(activity('tokens')).toHaveLength(1);
  });

  it('sends the commands a stop hook runs to the caller’s runner', async () => {
    // A runner for another directory: the gate's command leaves its mark
    // there, which shows where it ran.
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-else-'));
    const runner = await startCommandRunner(elsewhere);
    try {
      writeFixture(root, '.looprig/loops/work.json', {
        name: 'work',
        phases: [
          {
            id: 'do',
            gates: [
              {
                type: 'command',
                run: `node -e "require('fs').writeFileSync('ran', '')"`,
              },
            ],
          },
        ],
      });
      const session = openProject(root, {actor: 'test'});
      try {
        session.engine.startRun('work', {force: true});
      } finally {
        session.close();
      }
      await ask({
        event: 'stop',
        payload: JSON.stringify({cwd: root}),
        runner: runner.localAddress,
      });
      expect(fs.existsSync(path.join(elsewhere, 'ran'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'ran'))).toBe(false);
    } finally {
      await runner.close();
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });

  it('answers nothing but a hook that carries its secret', async () => {
    const base = `http://127.0.0.1:${server.port}`;
    expect(await ask({}, `${base}/${'b'.repeat(64)}`)).toBeNull();
    expect(await ask({}, base)).toBeNull();
    for (const body of [
      'not json',
      '{}',
      JSON.stringify({harness: 'cursor', event: 'stop', payload: '{}'}),
      JSON.stringify({
        harness: 'claude',
        event: 'stop',
        payload: '{}',
        extra: 1,
      }),
      JSON.stringify({
        harness: 'claude',
        event: 'stop',
        payload: '{}',
        runner: 'no',
      }),
    ]) {
      const answer = await fetch(`${address}/hook`, {method: 'POST', body});
      expect(answer.status).toBe(400);
    }
    expect((await fetch(`${address}/hook`)).status).toBe(404);
  });

  it('says it is up to whoever knows its secret, and records nothing for it', async () => {
    expect(await hookServerIsUp(address, 2_000)).toBe(true);
    expect(
      await hookServerIsUp(
        `http://127.0.0.1:${server.port}/${'b'.repeat(64)}`,
        2_000
      )
    ).toBe(false);
    const session = openProject(root, {actor: 'test'});
    try {
      expect(
        session.engine.activity().filter(row => row.source === 'harness')
      ).toEqual([]);
    } finally {
      session.close();
    }
  });

  it('is not asked once it has stopped, and may be stopped twice', async () => {
    await server.close();
    await server.close();
    expect(await ask()).toBeNull();
    expect(await hookServerIsUp(address, 2_000)).toBe(false);
  });

  it('refuses to start without a secret worth the name', async () => {
    let caught: unknown;
    try {
      await startHookServer({
        port: 0,
        host: '127.0.0.1',
        token: 'short',
        cwd: root,
      });
    } catch (error) {
      caught = error;
    }
    expect(isLooprigError(caught, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('a helper’s remembered endpoint', () => {
  it('is kept between commands, and forgotten when cleared or spoiled', () => {
    expect(readHelperEndpoint(root)).toBeNull();
    writeHelperEndpoint(root, {port: 51234, token: TOKEN});
    expect(readHelperEndpoint(root)).toEqual({port: 51234, token: TOKEN});
    expect(helperAddress({port: 51234, token: TOKEN})).toBe(
      `http://127.0.0.1:51234/${TOKEN}`
    );
    clearHelperEndpoint(root);
    clearHelperEndpoint(root);
    expect(readHelperEndpoint(root)).toBeNull();
    expect(() => {
      writeHelperEndpoint(root, {port: 0, token: TOKEN});
    }).toThrow();
    expect(() => {
      writeHelperEndpoint(root, {port: 80, token: 'http://evil/'});
    }).toThrow();
    expect(readHelperEndpoint(root)).toBeNull();
  });
});
