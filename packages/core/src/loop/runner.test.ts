import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {Worker} from 'node:worker_threads';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  stubHome,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {MAX_GATE_TIMEOUT_MS} from './definition.js';
import {execCommand} from './gates.js';
import {
  changeSince,
  changedWorktreeFiles,
  headCommit,
  worktreeFingerprint,
} from '../orchestrator/worktree.js';
import {
  agreementOnRunner,
  commandRunner,
  gitOnRunner,
  withCommandRunner,
} from './remote_exec.js';
import {startCommandRunner, type CommandRunner} from './runner.js';
import {forgetTrust, readDefinitions, recordTrust} from '../project/trust.js';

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
  runner = await startCommandRunner(there, {requireTrust: false});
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

describe('a runner that asks for an agreement before each command', () => {
  const LOOP = {
    name: 'x',
    phases: [
      {id: 'p', gates: [{type: 'command', run: writeToFile('ran', 'yes')}]},
    ],
  };
  const ADVICE =
    'A person reads what its loops, its gates and the rule check would run, then runs `lilcaddie trust` in their own terminal.';
  let home: string;
  let asking: CommandRunner;

  beforeEach(async () => {
    home = stubHome();
    asking = await startCommandRunner(there, {requireTrust: true});
  });

  afterEach(async () => {
    await asking.close();
    fs.rmSync(home, {recursive: true, force: true});
  });

  const ran = (): boolean => fs.existsSync(path.join(there, 'ran'));
  const defineLoop = (): void => {
    writeFixture(there, '.lilcaddie/loops/x.json', LOOP);
  };
  const deleteLoops = (): void => {
    fs.rmSync(path.join(there, '.lilcaddie'), {recursive: true, force: true});
  };
  /** What a sandbox says it loaded, where it loaded what is there now. */
  const loaded = (): {readonly definitions: string} => ({
    definitions: readDefinitions(there).digest,
  });
  const commandsNotAgreed = (): string =>
    `Nobody has yet agreed, on this machine, to run the commands of ${there}.`;
  const definitionsNotAgreed = (): string =>
    `Nobody has yet agreed, on this machine, to run what ${there} defines under .lilcaddie/ (1 file(s): its loops name commands, and its gates are code).`;

  /** The record as lilcaddie wrote it before it also kept an agreement to the project's own commands. */
  function agreedBeforeTheRuleCheck(): void {
    const key =
      process.platform === 'win32'
        ? path.resolve(there).toLowerCase()
        : path.resolve(there);
    writeFixture(home, '.lilcaddie/trusted.json', {
      repositories: {
        [key]: {
          digest: readDefinitions(there).digest,
          at: '2026-12-01T10:00:00.000Z',
        },
      },
    });
  }

  async function send(
    asked: {
      readonly projectCommand?: boolean;
      readonly packCommand?: boolean;
      readonly definitions?: string;
    } = {},
    address = asking.localAddress
  ): Promise<{readonly status: number; readonly body: unknown}> {
    const answer = await post(
      `${address}/exec`,
      JSON.stringify({command: writeToFile('ran', 'yes'), ...asked})
    );
    return {status: answer.status, body: await answer.json()};
  }

  /** What a refusal says to whoever sent the command, or null where it was not refused. */
  async function refusalOf(work: () => Promise<unknown>): Promise<{
    readonly code: string;
    readonly message: string;
    readonly hint: string | undefined;
  } | null> {
    try {
      await work();
    } catch (error) {
      if (!isLilCaddieError(error)) throw error;
      return {code: error.code, message: error.message, hint: error.hint};
    }
    return null;
  }

  const agreementSaid = async (
    address: string
  ): Promise<{readonly status: number; readonly body: unknown}> => {
    const answer = await post(`${address}/agreement`, '{}');
    return {status: answer.status, body: await answer.json()};
  };

  it('refuses a command of the project where a skill file was written after it started', async () => {
    // Arrange
    writeFixture(there, '.lilcaddie/skills/x/SKILL.md', '# x\n');

    // Act
    const answer = await send({projectCommand: true});

    // Assert
    expect(answer).toEqual({
      status: 403,
      body: {
        error: `Nothing was run. ${definitionsNotAgreed()}`,
        hint: ADVICE,
      },
    });
    expect(ran()).toBe(false);
  });

  it('refuses a command of the project where nothing is defined and nobody agreed', async () => {
    // Arrange
    const asked = {projectCommand: true};

    // Act
    const answer = await send(asked);

    // Assert
    expect(answer).toEqual({
      status: 403,
      body: {
        error: `Nothing was run. ${commandsNotAgreed()}`,
        hint: ADVICE,
      },
    });
    expect(ran()).toBe(false);
  });

  it('refuses the command of a loop that was written after it started', async () => {
    // Arrange
    defineLoop();

    // Act
    const answer = await send();

    // Assert
    expect(answer).toEqual({
      status: 403,
      body: {
        error: `Nothing was run. ${definitionsNotAgreed()}`,
        hint: ADVICE,
      },
    });
    expect(ran()).toBe(false);
  });

  it('refuses the command of a loop that was written, and deleted again before its gate', async () => {
    // Arrange
    defineLoop();
    deleteLoops();

    // Act
    const answer = await send();

    // Assert
    expect(answer).toEqual({
      status: 403,
      body: {
        error: `Nothing was run. ${there} defines no loop, so none of its loops names a command to run.`,
        hint: 'Put the loop back, or start a loop that is defined.',
      },
    });
    expect(ran()).toBe(false);
  });

  it('refuses the command of a loop where a person agreed only to the project’s own commands', async () => {
    // Arrange
    recordTrust(there);

    // Act
    const answer = await send();

    // Assert
    expect(answer.status).toBe(403);
    expect(ran()).toBe(false);
  });

  it.each([
    ['a loop', loaded],
    ['the project', () => ({projectCommand: true})],
  ])('runs a command of %s once a person has agreed', async (_whose, asks) => {
    // Arrange
    defineLoop();
    recordTrust(there);

    // Act
    const answer = await send(asks());

    // Assert
    expect(answer).toMatchObject({status: 200, body: {code: 0}});
    expect(ran()).toBe(true);
  });

  it.each([
    ['a loop', {}],
    ['the project', {projectCommand: true}],
  ])(
    'refuses a command of %s where the agreement is to an earlier form of the definitions',
    async (_whose, asked) => {
      // Arrange
      defineLoop();
      vi.stubEnv(ENV.now, '2026-12-22T10:00:00.000Z');
      recordTrust(there);
      writeFixture(there, '.lilcaddie/loops/x.json', {...LOOP, title: 'Later'});

      // Act
      const answer = await send(asked);

      // Assert
      expect(answer).toEqual({
        status: 403,
        body: {
          error: `Nothing was run. What ${there} defines under .lilcaddie/ has changed since a person agreed to run it (on 2026-12-22T10:00:00.000Z).`,
          hint: ADVICE,
        },
      });
      expect(ran()).toBe(false);
    }
  );

  it('runs the command of a loop on an agreement made before the rule check existed', async () => {
    // Arrange
    defineLoop();
    agreedBeforeTheRuleCheck();

    // Act
    const answer = await send(loaded());

    // Assert
    expect(answer).toMatchObject({status: 200, body: {code: 0}});
    expect(ran()).toBe(true);
  });

  it('refuses a command of the project on an agreement made before the rule check existed', async () => {
    // Arrange
    defineLoop();
    agreedBeforeTheRuleCheck();

    // Act
    const answer = await send({projectCommand: true});

    // Assert
    expect(answer).toEqual({
      status: 403,
      body: {
        error: `Nothing was run. ${commandsNotAgreed()}`,
        hint: ADVICE,
      },
    });
    expect(ran()).toBe(false);
  });

  it('refuses again once the agreement is taken back', async () => {
    // Arrange
    defineLoop();
    recordTrust(there);
    await send(loaded());
    fs.rmSync(path.join(there, 'ran'));
    forgetTrust(there);

    // Act
    const answer = await send();

    // Assert
    expect(answer.status).toBe(403);
    expect(ran()).toBe(false);
  });

  it('gives whoever sent the command its refusal as a command that did not run', async () => {
    // Arrange
    defineLoop();
    recordTrust(there);

    // Act
    const sent = await withCommandRunner(asking.localAddress, () =>
      execCommand(here, writeToFile('ran', 'yes'), {
        timeoutMs: MAX_GATE_TIMEOUT_MS + 1,
      })
    );

    // Assert
    expect(sent).toMatchObject({code: 1, timedOut: false, ran: false});
    expect(sent.output).toContain('[could not run on the host: a command may');
    expect(ran()).toBe(false);
    expect(fs.existsSync(path.join(here, 'ran'))).toBe(false);
  });

  it('gives whoever sent the command a refusal for want of an agreement as an error, not as a result', async () => {
    // Arrange
    defineLoop();

    // Act
    const refusal = await refusalOf(() =>
      withCommandRunner(asking.localAddress, () =>
        execCommand(here, writeToFile('ran', 'yes'))
      )
    );

    // Assert
    expect(refusal).toEqual({
      code: 'E_UNTRUSTED',
      message: `Nothing was run. ${definitionsNotAgreed()}\n→ ${ADVICE}`,
      hint: ADVICE,
    });
    expect(ran()).toBe(false);
    expect(fs.existsSync(path.join(here, 'ran'))).toBe(false);
  });

  it('is told by whoever sends a command that it is one of the project’s own', async () => {
    // Arrange
    defineLoop();
    agreedBeforeTheRuleCheck();

    // Act
    const refusal = await refusalOf(() =>
      withCommandRunner(asking.localAddress, () =>
        execCommand(here, writeToFile('ran', 'yes'), {projectCommand: true})
      )
    );

    // Assert
    expect(refusal).toMatchObject({code: 'E_UNTRUSTED'});
    expect(refusal?.message).toContain(commandsNotAgreed());
    expect(ran()).toBe(false);
  });

  it('refuses the command of a loop where a person agreed to a config file and there is no loop', async () => {
    // Arrange
    writeFixture(there, '.lilcaddie/config.json', {policy: {retry: 9}});
    recordTrust(there);

    // Act
    const answer = await send();

    // Assert
    expect(answer.status).toBe(403);
    expect(ran()).toBe(false);
  });

  it.each([
    [400, 'the request was not a command to run'],
    [500, 'the disk is full'],
  ])(
    'leaves an answer of %i a command that did not run, which is no refusal',
    async (status, error) => {
      // Arrange
      vi.stubGlobal('fetch', () =>
        Promise.resolve(Response.json({error}, {status}))
      );

      // Act
      const sent = await withCommandRunner(asking.localAddress, () =>
        execCommand(here, writeToFile('ran', 'yes'))
      ).finally(() => {
        vi.unstubAllGlobals();
      });

      // Assert
      expect(sent).toEqual({
        code: 1,
        timedOut: false,
        ran: false,
        output: `[could not run on the host: ${error}]`,
      });
    }
  );

  describe('sent the command of a rule pack', () => {
    const agreedWithoutALoop = (): void => {
      writeFixture(there, '.lilcaddie/config.json', {policy: {retry: 9}});
      recordTrust(there);
    };

    it('runs it on an agreement to the definitions, with no loop there', async () => {
      // Arrange
      agreedWithoutALoop();

      // Act
      const sent = await withCommandRunner(asking.localAddress, () =>
        execCommand(here, writeToFile('ran', 'yes'), {
          packCommand: true,
          ...loaded(),
        })
      );

      // Assert
      expect(sent).toMatchObject({code: 0});
      expect(ran()).toBe(true);
      expect(fs.existsSync(path.join(here, 'ran'))).toBe(false);
    });

    it('refuses it where nobody agreed to the definitions', async () => {
      // Arrange
      writeFixture(there, '.lilcaddie/config.json', {policy: {retry: 9}});

      // Act
      const answer = await send({packCommand: true});

      // Assert
      expect(answer).toEqual({
        status: 403,
        body: {
          error: `Nothing was run. ${definitionsNotAgreed()}`,
          hint: ADVICE,
        },
      });
      expect(ran()).toBe(false);
    });

    it('refuses it where the definitions changed since a person agreed', async () => {
      // Arrange
      vi.stubEnv(ENV.now, '2026-12-22T10:00:00.000Z');
      agreedWithoutALoop();
      writeFixture(there, '.lilcaddie/config.json', {policy: {retry: 8}});

      // Act
      const answer = await send({packCommand: true});

      // Assert
      expect(answer).toEqual({
        status: 403,
        body: {
          error: `Nothing was run. What ${there} defines under .lilcaddie/ has changed since a person agreed to run it (on 2026-12-22T10:00:00.000Z).`,
          hint: ADVICE,
        },
      });
      expect(ran()).toBe(false);
    });

    it('refuses it where nothing can be agreed to, and does not advise an agreement', async () => {
      // Arrange
      writeFixture(there, '.lilcaddie/standards/packs/orders.json', {});
      recordTrust(there);

      // Act
      const answer = await send({packCommand: true});

      // Assert
      expect(answer).toEqual({
        status: 403,
        body: {
          error: `Nothing was run. ${there} defines nothing under .lilcaddie/ that a person can agree to, so a rule pack’s command is not run from the sandbox.`,
          hint: 'Run it outside the sandbox.',
        },
      });
      expect(ran()).toBe(false);
    });

    it('takes no command that is said to be of the project as well', async () => {
      // Arrange
      agreedWithoutALoop();

      // Act
      const answer = await send({packCommand: true, projectCommand: true});

      // Assert
      expect(answer.status).toBe(400);
      expect(ran()).toBe(false);
    });
  });

  it('still answers git, which it asks no agreement for', async () => {
    // Arrange
    expect(spawnSync('git', ['init', '-q'], {cwd: there}).status).toBe(0);
    const question = JSON.stringify({
      args: ['rev-parse', '--is-inside-work-tree'],
    });

    // Act
    const answer = await post(`${asking.localAddress}/git`, question);

    // Assert
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({stdout: 'true\n'});
  });

  describe('asked whether there is one', () => {
    it('says what is missing for the project’s own commands', async () => {
      // Arrange
      defineLoop();
      agreedBeforeTheRuleCheck();

      // Act
      const said = await agreementSaid(asking.localAddress);

      // Assert
      expect(said).toEqual({
        status: 200,
        body: {problem: commandsNotAgreed()},
      });
    });

    it('says that nothing is missing once a person has agreed', async () => {
      // Arrange
      defineLoop();
      recordTrust(there);

      // Act
      const said = await agreementSaid(asking.localAddress);

      // Assert
      expect(said).toEqual({status: 200, body: {problem: null}});
    });

    it('says that nothing is missing where it asks for none', async () => {
      // Arrange
      defineLoop();

      // Act
      const said = await agreementSaid(runner.localAddress);

      // Assert
      expect(said).toEqual({status: 200, body: {problem: null}});
    });

    it('says nothing to a request without its secret', async () => {
      // Arrange
      const base = asking.localAddress.slice(
        0,
        asking.localAddress.lastIndexOf('/')
      );

      // Act
      const said = await agreementSaid(`${base}/${'0'.repeat(64)}`);

      // Assert
      expect(said).toEqual({status: 404, body: {error: 'not found'}});
    });

    it('gives its answer to the sandbox', async () => {
      // Arrange
      defineLoop();

      // Act
      const problem = await agreementOnRunner(asking.localAddress);

      // Assert
      expect(problem).toBe(definitionsNotAgreed());
    });

    it('gives the sandbox no problem once a person has agreed', async () => {
      // Arrange
      recordTrust(there);

      // Act
      const problem = await agreementOnRunner(asking.localAddress);

      // Assert
      expect(problem).toBeNull();
    });

    it('is a problem in itself for the sandbox when it is gone', async () => {
      // Arrange
      recordTrust(there);
      await asking.close();

      // Act
      const problem = await agreementOnRunner(asking.localAddress);

      // Assert
      expect(problem).toEqual(expect.stringMatching(/\S/));
    });

    it('says that the two may be of different versions where the runner does not know the question', async () => {
      // Arrange
      vi.stubGlobal('fetch', () =>
        Promise.resolve(Response.json({error: 'Not known.'}, {status: 400}))
      );

      // Act
      const problem = await agreementOnRunner(asking.localAddress).finally(
        () => {
          vi.unstubAllGlobals();
        }
      );

      // Assert
      expect(problem).toBe(
        'The machine that runs the commands could not be asked whether a person has agreed to run them there. The lilcaddie on this machine and the one in the sandbox may be of different versions.'
      );
    });

    it.each([
      ['is not JSON', () => new Response('yes')],
      ['says nothing of a problem', () => Response.json({ok: true})],
      ['is a refusal', () => Response.json({problem: null}, {status: 500})],
    ])(
      'is a problem in itself for the sandbox when the answer %s',
      async (_how, answer) => {
        // Arrange
        vi.stubGlobal('fetch', () => Promise.resolve(answer()));

        // Act
        const problem = await agreementOnRunner(asking.localAddress).finally(
          () => {
            vi.unstubAllGlobals();
          }
        );

        // Assert
        expect(problem).toEqual(expect.stringMatching(/\S/));
      }
    );
  });
});
