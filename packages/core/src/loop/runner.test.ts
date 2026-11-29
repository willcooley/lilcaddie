import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {Worker} from 'node:worker_threads';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@looprig/shared';
import {allowLongTests, clearLooprigEnv} from '@looprig/testing';

import {execCommand} from './gates.js';
import {
  changedWorktreeFiles,
  worktreeFingerprint,
} from '../orchestrator/worktree.js';
import {commandRunner, gitOnRunner, withCommandRunner} from './remote_exec.js';
import {startCommandRunner, type CommandRunner} from './runner.js';

// Each test runs git or a shell command through a runner.
allowLongTests();

/** Where the asking side is, and where the runner is: two repositories. */
let here: string;
let there: string;
let runner: CommandRunner;

const WHERE = 'node -e "console.log(process.cwd())"';
const real = (directory: string): string => fs.realpathSync(directory);

beforeEach(async () => {
  clearLooprigEnv();
  here = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-runner-here-'));
  there = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-runner-there-'));
  fs.mkdirSync(path.join(here, 'sub'));
  fs.mkdirSync(path.join(there, 'sub'));
  runner = await startCommandRunner(there);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await runner.close();
  fs.rmSync(here, {recursive: true, force: true});
  fs.rmSync(there, {recursive: true, force: true});
});

const post = (address: string, body: string, method = 'POST') =>
  fetch(address, {
    method,
    ...(method === 'POST' ? {body} : {}),
    headers: {'content-type': 'application/json'},
  });

describe('a command sent to a runner', () => {
  it('is run where the runner is, not where it was asked for', async () => {
    const local = await execCommand(here, WHERE);
    expect(real(local.output.trim())).toBe(real(here));
    const sent = await withCommandRunner(runner.localAddress, () =>
      execCommand(here, WHERE, {cwd: 'sub'})
    );
    expect(sent).toMatchObject({code: 0, timedOut: false});
    expect(real(sent.output.trim())).toBe(real(path.join(there, 'sub')));
  });

  it('is sent for the whole process when the environment names a runner', async () => {
    expect(commandRunner()).toBeUndefined();
    vi.stubEnv(ENV.runner, runner.localAddress);
    expect(commandRunner()).toBe(runner.localAddress);
    const sent = await execCommand(here, WHERE);
    expect(real(sent.output.trim())).toBe(real(there));
    // One piece of work may name another.
    expect(withCommandRunner('http://other', () => commandRunner())).toBe(
      'http://other'
    );
  });

  it('gives back the exit code and the output of a failing command', async () => {
    const sent = await withCommandRunner(runner.localAddress, () =>
      execCommand(here, 'node -e "console.error(\'broke\'); process.exit(3)"')
    );
    expect(sent.code).toBe(3);
    expect(sent.output).toContain('broke');
  });

  it('is held to its time limit by the runner', async () => {
    const sent = await withCommandRunner(runner.localAddress, () =>
      execCommand(here, 'node -e "setTimeout(() => {}, 60000)"', {
        timeoutMs: 400,
      })
    );
    expect(sent.timedOut).toBe(true);
    expect(sent.output).toContain('timed out after 400ms');
  });

  it('is refused for a working directory outside the repository, on either side', async () => {
    // Asked for here: refused before anything is sent.
    await expect(
      withCommandRunner(runner.localAddress, () =>
        execCommand(here, WHERE, {cwd: '../elsewhere'})
      )
    ).rejects.toThrow(/outside the repository/);
    // Sent by something else: the runner refuses it too.
    const answer = await post(
      `${runner.localAddress}/exec`,
      JSON.stringify({command: WHERE, cwd: '..'})
    );
    expect(answer.status).toBe(400);
    expect(await answer.json()).toMatchObject({
      error: expect.stringContaining('outside the repository') as string,
    });
  });

  it('fails, and is not run here instead, when the runner is gone', async () => {
    await runner.close();
    const marker = path.join(here, 'ran-here');
    const sent = await withCommandRunner(runner.localAddress, () =>
      execCommand(here, `node -e "require('fs').writeFileSync('ran-here', '')"`)
    );
    expect(sent.code).toBe(1);
    expect(sent.output).toMatch(/^\[could not run on the host: /);
    expect(fs.existsSync(marker)).toBe(false);
  });
});

describe('a runner', () => {
  it('names itself as a container reaches it, with a secret nobody could guess', () => {
    expect(runner.address).toMatch(
      /^http:\/\/host\.docker\.internal:\d+\/[0-9a-f]{64}$/
    );
    expect(runner.localAddress).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{64}$/
    );
  });

  it('answers nothing but its one request, and runs nothing otherwise', async () => {
    const base = runner.localAddress.slice(
      0,
      runner.localAddress.lastIndexOf('/')
    );
    const marker = path.join(there, 'ran');
    const command = JSON.stringify({
      command: `node -e "require('fs').writeFileSync('ran', '')"`,
    });
    const wrongSecret = await post(`${base}/${'0'.repeat(64)}/exec`, command);
    const noSecret = await post(`${base}/exec`, command);
    const wrongMethod = await post(`${runner.localAddress}/exec`, '', 'GET');
    expect([wrongSecret.status, noSecret.status, wrongMethod.status]).toEqual([
      404, 404, 404,
    ]);
    for (const body of [
      'not json',
      '{}',
      '{"command":""}',
      '{"command":"node -v","shell":"sh"}',
      JSON.stringify({command: 'x'.repeat(100_000)}),
    ]) {
      const answer = await post(`${runner.localAddress}/exec`, body).catch(
        () => null
      );
      // Refused outright, or the connection dropped for being too large.
      expect(answer === null || answer.status === 400).toBe(true);
    }
    expect(fs.existsSync(marker)).toBe(false);
  });

  it('may be closed twice', async () => {
    await runner.close();
    await runner.close();
  });
});

describe('git, asked of a runner', () => {
  const run = (cwd: string, ...args: string[]): void => {
    const done = spawnSync('git', args, {cwd, encoding: 'utf8'});
    if (done.status !== 0) {
      throw new Error(`git ${args.join(' ')}: ${done.stderr}`);
    }
  };

  /** Makes `directory` a repository with one committed file. */
  function repository(directory: string, file: string): void {
    run(directory, 'init', '-q');
    run(directory, 'config', 'user.email', 'test@example.com');
    run(directory, 'config', 'user.name', 'test');
    fs.writeFileSync(path.join(directory, file), 'one\n');
    run(directory, 'add', file);
    run(directory, 'commit', '-q', '-m', 'first');
  }

  const ask = async (args: unknown): Promise<unknown> => {
    const answer = await post(
      `${runner.localAddress}/git`,
      JSON.stringify({args})
    );
    return answer.json();
  };

  it('is answered by the runner’s git, about the runner’s repository', async () => {
    repository(there, 'there.txt');
    expect(await ask(['ls-files'])).toEqual({stdout: 'there.txt\n'});
    // A question git cannot answer is "cannot tell", not a failure.
    expect(await ask(['no-such-command'])).toEqual({stdout: null});
  });

  it('is refused unless it is a list of arguments, and needs the secret', async () => {
    for (const body of [
      '{}',
      '{"args":[]}',
      '{"args":"status"}',
      '{"args":[1]}',
    ]) {
      const answer = await post(`${runner.localAddress}/git`, body);
      expect(answer.status).toBe(400);
    }
    const base = runner.localAddress.slice(
      0,
      runner.localAddress.lastIndexOf('/')
    );
    const wrong = await post(
      `${base}/${'0'.repeat(64)}/git`,
      '{"args":["status"]}'
    );
    expect(wrong.status).toBe(404);
  });

  /**
   * The asking side waits without returning to the event loop, so what it
   * asks must be another thread or process, as a runner always is in use.
   * This one speaks the runner's protocol about `directory`.
   */
  function runnerElsewhere(directory: string): {
    readonly address: string;
    stop(): Promise<number>;
  } {
    const ready = new Int32Array(new SharedArrayBuffer(8));
    const worker = new Worker(
      `
      const {workerData} = require('node:worker_threads');
      const {spawnSync} = require('node:child_process');
      const server = require('node:http').createServer((request, response) => {
        let body = '';
        request.on('data', chunk => (body += chunk));
        request.on('end', () => {
          const done = spawnSync('git', JSON.parse(body).args, {
            cwd: workerData.directory,
            encoding: 'utf8',
          });
          response.end(
            JSON.stringify({stdout: done.status === 0 ? done.stdout : null})
          );
        });
      });
      server.listen(0, '127.0.0.1', () => {
        Atomics.store(workerData.ready, 1, server.address().port);
        Atomics.store(workerData.ready, 0, 1);
        Atomics.notify(workerData.ready, 0);
      });
      `,
      {eval: true, workerData: {directory, ready}}
    );
    Atomics.wait(ready, 0, 0, 10_000);
    return {
      address: `http://127.0.0.1:${Atomics.load(ready, 1)}/secret`,
      stop: () => worker.terminate(),
    };
  }

  it('is what looprig’s questions about the working tree go to', async () => {
    repository(here, 'here.txt');
    repository(there, 'there.txt');
    fs.writeFileSync(path.join(there, 'there.txt'), 'two\n');
    const elsewhere = runnerElsewhere(there);
    try {
      expect(gitOnRunner(elsewhere.address, ['ls-files'])).toBe('there.txt\n');
      expect(gitOnRunner(elsewhere.address, ['no-such-command'])).toBeNull();
      expect(changedWorktreeFiles(here)).toEqual([]);
      // Asked through the runner, `here` is not looked at: the answer is
      // about where the runner is, as it is for a repository in the sandbox.
      withCommandRunner(elsewhere.address, () => {
        expect(changedWorktreeFiles(here)).toEqual(['there.txt']);
      });
      const own = worktreeFingerprint(there);
      expect(own).toMatch(/^[0-9a-f]{16}$/);
      expect(
        withCommandRunner(elsewhere.address, () => worktreeFingerprint(there))
      ).toBe(own);
    } finally {
      await elsewhere.stop();
    }
  });

  it('is "cannot tell" when the runner is gone, never an answer made here', async () => {
    repository(here, 'here.txt');
    const elsewhere = runnerElsewhere(here);
    await elsewhere.stop();
    expect(gitOnRunner(elsewhere.address, ['ls-files'])).toBeNull();
    withCommandRunner(elsewhere.address, () => {
      expect(worktreeFingerprint(here)).toBeNull();
      expect(changedWorktreeFiles(here)).toBeNull();
    });
  });
});
