import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {Worker} from 'node:worker_threads';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
} from '@lilcaddie/testing';

import {MAX_GATE_TIMEOUT_MS} from './definition.js';
import {execCommand} from './gates.js';
import {
  changeSince,
  changedWorktreeFiles,
  headCommit,
  worktreeFingerprint,
} from '../orchestrator/worktree.js';
import {commandRunner, gitOnRunner, withCommandRunner} from './remote_exec.js';
import {startCommandRunner, type CommandRunner} from './runner.js';

allowLongTests();

let here: string;
let there: string;
let runner: CommandRunner;

const WHERE = 'node -e "console.log(process.cwd())"';
const real = (directory: string): string => fs.realpathSync(directory);

beforeEach(async () => {
  clearLilCaddieEnv();
  standInSandbox();
  here = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-runner-here-'));
  there = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-runner-there-'));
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
  it('is never sent from outside the sandbox, whatever names a runner', async () => {
    clearLilCaddieEnv();
    vi.stubEnv(ENV.sandbox, '1');
    vi.stubEnv(ENV.runner, runner.localAddress);

    expect(commandRunner()).toBeUndefined();
    const named = await execCommand(here, WHERE);
    expect(real(named.output.trim())).toBe(real(here));
    const scoped = await withCommandRunner(runner.localAddress, () =>
      execCommand(here, WHERE)
    );
    expect(real(scoped.output.trim())).toBe(real(here));
  });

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

  it('is refused, and not run, when it asks for longer than a gate may take', async () => {
    // Arrange
    const command = `node -e "require('fs').writeFileSync('ran', '')"`;
    const marker = path.join(there, 'ran');
    const send = (timeoutMs: number) =>
      withCommandRunner(runner.localAddress, () =>
        execCommand(here, command, {timeoutMs})
      );

    // Act
    const tooLong = await send(MAX_GATE_TIMEOUT_MS + 1);
    const ranWhenTooLong = fs.existsSync(marker);
    const longest = await send(MAX_GATE_TIMEOUT_MS);

    // Assert
    expect(tooLong).toMatchObject({code: 1, ran: false});
    expect(tooLong.output).toContain(
      `a command may run for ${MAX_GATE_TIMEOUT_MS}ms at most`
    );
    expect(ranWhenTooLong).toBe(false);
    expect(longest.code).toBe(0);
    expect(fs.existsSync(marker)).toBe(true);
  });

  it('is refused for a working directory outside the repository, on either side', async () => {
    await expect(
      withCommandRunner(runner.localAddress, () =>
        execCommand(here, WHERE, {cwd: '../elsewhere'})
      )
    ).rejects.toThrow(/outside the repository/);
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
   * A runner in another thread, so a synchronous question can reach it. With
   * `refuseText`, it gives no answer for the text of a difference, as a runner
   * does when git fails or what it said is too large to send.
   */
  function runnerElsewhere(
    directory: string,
    refuseText = false
  ): {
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
          const args = JSON.parse(body).args;
          if (
            workerData.refuseText &&
            args[0] === 'diff' &&
            !args.includes('--numstat')
          ) {
            response.end(JSON.stringify({stdout: null}));
            return;
          }
          const done = spawnSync('git', args, {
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
      {eval: true, workerData: {directory, ready, refuseText}}
    );
    Atomics.wait(ready, 0, 0, 10_000);
    return {
      address: `http://127.0.0.1:${Atomics.load(ready, 1)}/secret`,
      stop: () => worker.terminate(),
    };
  }

  it('is what lilcaddie’s questions about the working tree go to', async () => {
    repository(here, 'here.txt');
    repository(there, 'there.txt');
    fs.writeFileSync(path.join(there, 'there.txt'), 'two\n');
    const elsewhere = runnerElsewhere(there);
    try {
      expect(gitOnRunner(elsewhere.address, ['ls-files'])).toBe('there.txt\n');
      expect(gitOnRunner(elsewhere.address, ['no-such-command'])).toBeNull();
      expect(changedWorktreeFiles(here)).toEqual([]);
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

  it('gives a reviewer the list of files, and no text, when the runner gives no answer for the text', async () => {
    // Arrange
    repository(there, 'there.txt');
    const start = headCommit(there);
    fs.writeFileSync(path.join(there, 'there.txt'), 'two\n');
    const elsewhere = runnerElsewhere(there, true);

    try {
      // Act
      const change = withCommandRunner(elsewhere.address, () =>
        start === null ? null : changeSince(there, start, [], 1_000)
      );

      // Assert
      expect(change).toMatchObject({
        ok: true,
        text: null,
        files: ['there.txt'],
      });
    } finally {
      await elsewhere.stop();
    }
  });

  it('gives a reviewer the list of files, and no text, when the runner says more than the limit holds', async () => {
    // Arrange
    repository(there, 'there.txt');
    const start = headCommit(there);
    fs.writeFileSync(path.join(there, 'there.txt'), `${'x'.repeat(1_000)}\n`);
    const elsewhere = runnerElsewhere(there);

    try {
      // Act
      const change = withCommandRunner(elsewhere.address, () =>
        start === null ? null : changeSince(there, start, [], 100)
      );

      // Assert
      expect(change).toMatchObject({
        ok: true,
        text: null,
        files: ['there.txt'],
      });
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
