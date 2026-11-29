import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@looprig/shared';
import {clearLooprigEnv} from '@looprig/testing';

import {execCommand} from './gates.js';
import {commandRunner, withCommandRunner} from './remote_exec.js';
import {startCommandRunner, type CommandRunner} from './runner.js';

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
