import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {Worker} from 'node:worker_threads';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, recordTrust} from '@lilcaddie/core';
import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  writeFixture,
} from '@lilcaddie/testing';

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

allowLongTests();

const TOKEN = 'a'.repeat(64);
let root: string;
let server: HookServer;
let address: string;

beforeEach(async () => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hook-server-'));
  vi.stubEnv(ENV.home, path.join(root, 'home'));
  writeFixture(root, '.lilcaddie/loops/work.json', {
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

interface ThreadRunner {
  readonly localAddress: string;
  close(): Promise<number>;
}

/**
 * A command runner on a thread of its own, as the caller's runner is in a process of its own: lilcaddie asks
 * git through a runner and waits for the answer, which a runner on the asking thread could never give.
 */
async function runnerInThread(
  directory: string,
  requireTrust = false
): Promise<ThreadRunner> {
  const worker = new Worker(
    `
    const {parentPort, workerData} = require('node:worker_threads');
    import('@lilcaddie/core').then(async ({startCommandRunner}) => {
      const runner = await startCommandRunner(workerData.directory, {
        requireTrust: workerData.requireTrust,
      });
      parentPort.postMessage(runner.localAddress);
    });
    `,
    {eval: true, workerData: {directory, requireTrust}}
  );
  const localAddress = await new Promise<unknown>((resolve, reject) => {
    worker.once('message', resolve);
    worker.once('error', reject);
  });
  if (typeof localAddress !== 'string') {
    throw new Error(`The runner's thread answered ${String(localAddress)}.`);
  }
  return {localAddress, close: () => worker.terminate()};
}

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
    standInSandbox();
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-else-'));
    const runner = await runnerInThread(elsewhere);
    try {
      writeFixture(root, '.lilcaddie/loops/work.json', {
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

  it.each([
    ['nobody agreed to', false],
    ['a person agreed to', true],
  ])(
    'has the runner judge a loop written since it started, one that %s: run is %s',
    async (_agreed, agree) => {
      // Arrange
      const runner = await runnerInThread(root, true);
      try {
        standInSandbox();
        writeFixture(root, '.lilcaddie/loops/work.json', {
          name: 'work',
          phases: [
            {id: 'do', gates: [{type: 'command', run: 'echo yes> ran'}]},
          ],
        });
        if (agree) recordTrust(root);
        const session = openProject(root, {actor: 'test'});
        try {
          session.engine.startRun('work', {force: true});
        } finally {
          session.close();
        }

        // Act
        await ask({
          event: 'stop',
          payload: JSON.stringify({cwd: root}),
          runner: runner.localAddress,
        });

        // Assert
        expect(fs.existsSync(path.join(root, 'ran'))).toBe(agree);
      } finally {
        await runner.close();
      }
    }
  );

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
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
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
