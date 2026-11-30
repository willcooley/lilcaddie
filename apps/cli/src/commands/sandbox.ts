/**
 * The sandbox: building its image, and running a command inside it.
 *
 * The rules of the container are in `@looprig/harness` (`sandbox.ts`). This
 * file finds what this looprig is made of, runs `docker`, and prints.
 */
import {spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

import {
  findProjectRoot,
  keysDirectory,
  startCommandRunner,
  trustProblem,
} from '@looprig/core';
import {
  SANDBOX_ENV_ALLOWED,
  SANDBOX_HELPER_LABEL,
  SANDBOX_HELPER_PORT,
  adoptRepositoryRecord,
  askHookServer,
  clearHelperEndpoint,
  helperAddress,
  hookServerIsUp,
  readHelperEndpoint,
  readSandboxSetting,
  readTranscriptUsage,
  repositoryStoreFile,
  startHookServer,
  writeHelperEndpoint,
  type HelperEndpoint,
  type HookReply,
  type TokenUsage,
  SANDBOX_IMAGE,
  SANDBOX_MCP_CONFIG,
  SANDBOX_NETWORKS,
  SANDBOX_HOMES,
  SANDBOX_STATES,
  clearSandboxSetting,
  executableSurface,
  runInSandbox,
  sandboxBuildArgs,
  sandboxDockerfile,
  sandboxExecArgs,
  sandboxHelperName,
  sandboxImage,
  sandboxRunArgs,
  surfaceChanges,
  sandboxStateVolume,
  writeSandboxContext,
  writeSandboxImage,
  writeSandboxSetting,
  type SandboxRunOptions,
} from '@looprig/harness';
import {
  ENV,
  HARNESS_IDS,
  LooprigError,
  childEnv,
  envFlag,
  isHookEvent,
  readEnv,
  errorChain,
  resolveProgram,
  isHarnessId,
  type HarnessId,
} from '@looprig/shared';

import {
  EXIT_ERROR,
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  requiresTrust,
  text,
  whoami,
  whole,
  type CliIo,
  type Command,
  type Parsed,
  type SandboxRequest,
} from '../command.js';
import {manifestVersion, selfDist} from '../self.js';

/** The program that runs containers: `docker`, or one that takes its arguments. */
function dockerProgram(args: Parsed): string {
  const program = text(args, 'docker') ?? 'docker';
  if (program === '' || program.startsWith('-')) {
    throw new UsageError(
      `--docker must name a program, such as docker or podman, got "${program}".`
    );
  }
  return program;
}

/**
 * Where the container program is, taken from the PATH and never from the
 * directory this command runs in: a `docker.exe` in a repository must not
 * be the one started.
 *
 * @throws LooprigError `E_NOT_FOUND` when it is not on the PATH.
 */
function locateDocker(program: string): string {
  const located = resolveProgram(program, process.cwd());
  if (located === null) {
    throw new LooprigError(`Could not find "${program}" on the PATH.`, {
      code: 'E_NOT_FOUND',
      hint: 'The sandbox needs Docker, installed and running. If it is installed under another name or is not on the PATH, pass --docker <program or path>.',
    });
  }
  return located;
}

/** Every value given for an option that may be repeated. */
function each(args: Parsed, name: string): string[] {
  const value = args.values[name];
  return Array.isArray(value) ? value : [];
}

/** One argument as a person would type it in a shell. */
function shown(argument: string): string {
  return /^[A-Za-z0-9_./:=@,+-]+$/.test(argument)
    ? argument
    : `"${argument.replaceAll('"', '\\"')}"`;
}

/**
 * Runs the container program with the terminal handed to it, and resolves
 * with its exit code.
 *
 * @param input Given to the program as its standard input, in place of
 *     this process's own.
 * @param environment The program's environment, in place of this
 *     process's own.
 * @throws LooprigError (as a rejection) `E_NOT_FOUND` when the program
 *     cannot be started.
 */
function startDocker(
  program: string,
  input?: string,
  environment?: NodeJS.ProcessEnv
): (dockerArgs: readonly string[]) => Promise<number> {
  return dockerArgs =>
    new Promise((resolve, reject) => {
      const located = locateDocker(program);
      // Ctrl+C reaches the container program too, and it stops the
      // container. This process must outlive it, to give the store back.
      const wait = (): void => {
        // Nothing to do: the child is being stopped.
      };
      process.on('SIGINT', wait);
      // The program is `docker` or what the person named with --docker, run
      // without a shell; its arguments are built and checked in
      // @looprig/harness.
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const child = spawn(located, [...dockerArgs], {
        stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
        windowsHide: true,
        ...(environment === undefined ? {} : {env: environment}),
      });
      // The container may exit without reading it; that is not a failure.
      child.stdin?.on('error', () => {
        // Nothing to do: the command's exit code says how it went.
      });
      child.stdin?.end(input);
      child.once('error', error => {
        process.off('SIGINT', wait);
        reject(
          new LooprigError(
            `Could not start "${program}": ${errorChain(error)}`,
            {
              code: 'E_NOT_FOUND',
              hint: 'The sandbox needs Docker, installed and running. If it is installed under another name or is not on the PATH, pass --docker <program>.',
              cause: error,
            }
          )
        );
      });
      child.once('exit', code => {
        process.off('SIGINT', wait);
        // No code: stopped by a signal, which is not success.
        resolve(code ?? EXIT_ERROR);
      });
    });
}

/** The exact better-sqlite3 this looprig runs with. */
function sqliteVersion(): string {
  const require = createRequire(import.meta.url);
  let version: string | null;
  try {
    version = manifestVersion(require.resolve('better-sqlite3/package.json'));
  } catch (error) {
    throw new LooprigError(
      `Could not find better-sqlite3, which looprig runs with: ${errorChain(error)}`,
      {
        code: 'E_NOT_FOUND',
        hint: 'Reinstall looprig’s dependencies with `pnpm install`.',
        cause: error,
      }
    );
  }
  if (version === null) {
    throw new LooprigError('better-sqlite3 does not state its version.', {
      code: 'E_NOT_FOUND',
      hint: 'Reinstall looprig’s dependencies with `pnpm install`.',
    });
  }
  return version;
}

function harnesses(args: Parsed): HarnessId[] {
  const named = each(args, 'harness');
  const chosen: HarnessId[] = [];
  for (const name of named.length === 0 ? ['claude'] : named) {
    if (!isHarnessId(name)) {
      throw new UsageError(
        `Unknown harness "${name}". Use any of: ${HARNESS_IDS.join(', ')}.`
      );
    }
    chosen.push(name);
  }
  return chosen;
}

function runOptions(io: CliIo, args: Parsed): SandboxRunOptions {
  return {
    root: findProjectRoot(io.cwd),
    command: args.positionals,
    image: text(args, 'image'),
    state: text(args, 'state'),
    home: text(args, 'home'),
    env: each(args, 'env'),
    network: text(args, 'network'),
    memory: text(args, 'memory'),
    pids: whole(args, 'pids'),
    // An agent is given a shell here: what the host runs afterwards is
    // read-only to it unless the person says otherwise.
    protect: args.values['writable-definitions'] !== true,
    // Standard input is always passed on, so a prompt can be piped in. A
    // terminal is given only when this process has one to give.
    interactive: true,
    terminal: process.stdin.isTTY && process.stdout.isTTY,
  };
}

/** How one run of the container program ended. */
interface DockerEnded {
  readonly code: number;
  /** What it wrote to standard output, when that was collected. */
  readonly out: string;
  /** What it wrote to standard error: collected, never passed through. */
  readonly err: string;
}

/**
 * Runs `docker` and collects what it says on standard error, so that the
 * caller decides whether a person should see it.
 *
 * @param output Where its standard output goes: this process's, or
 *     collected into the result.
 * @throws LooprigError (as a rejection) `E_NOT_FOUND` when it cannot be
 *     started.
 */
function dockerQuietly(
  dockerArgs: readonly string[],
  output: 'inherit' | 'collect',
  input?: string,
  environment?: NodeJS.ProcessEnv
): Promise<DockerEnded> {
  return new Promise((resolve, reject) => {
    const located = locateDocker('docker');
    // `docker` from the PATH, without a shell; its arguments are built and
    // checked in @looprig/harness.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(located, [...dockerArgs], {
      stdio: [
        input === undefined ? 'inherit' : 'pipe',
        output === 'inherit' ? 'inherit' : 'pipe',
        'pipe',
      ],
      windowsHide: true,
      ...(environment === undefined ? {} : {env: environment}),
    });
    const out: string[] = [];
    const err: string[] = [];
    child.stdout?.on('data', (chunk: Buffer) =>
      out.push(chunk.toString('utf8'))
    );
    child.stderr?.on('data', (chunk: Buffer) =>
      err.push(chunk.toString('utf8'))
    );
    child.stdin?.on('error', () => {
      // The program may exit without reading it; its exit code says how it went.
    });
    child.stdin?.end(input);
    child.once('error', error => {
      reject(
        new LooprigError(`Could not start "docker": ${errorChain(error)}`, {
          code: 'E_NOT_FOUND',
          hint: 'The sandbox needs Docker, installed, on the PATH and running.',
          cause: error,
        })
      );
    });
    child.once('close', code => {
      resolve({
        code: code ?? EXIT_ERROR,
        out: out.join(''),
        err: err.join(''),
      });
    });
  });
}

/**
 * Does `work` with a runner up for the repository, so that what looprig in
 * the sandbox has run (a gate's command, an observed run) is run here, with
 * this machine's tools. `work` is given the environment `docker` must have
 * to pass the runner's address on, and the address itself. The runner is
 * stopped on every path.
 */
async function withRunner<T>(
  root: string,
  work: (environment: NodeJS.ProcessEnv, address: string) => Promise<T>
): Promise<T> {
  const runner = await startCommandRunner(root);
  try {
    return await work(childEnv({[ENV.runner]: runner.address}), runner.address);
  } finally {
    await runner.close();
  }
}

/** What `docker exec` says when the container it names is not running. */
const HELPER_ABSENT = /No such container|is not running|is restarting/i;
/** How often, and how long apart, a helper that is starting is tried again. */
const HELPER_START_WAITS = 25;
const HELPER_START_WAIT_MS = 200;
/** What `docker run --name` says when the name is already a container's. */
const HELPER_TAKEN = /is already in use/i;
/** A stop hook judges gates, and a gate may be a whole test suite. */
const HOOK_ANSWER_MS = 60 * 60 * 1000;
/** A helper that is up says so at once. */
const HELPER_PING_MS = 2_000;

/** Whether the helper at `endpoint` is up and is the one remembered. */
function helperAnswers(endpoint: HelperEndpoint): Promise<boolean> {
  return hookServerIsUp(helperAddress(endpoint), HELPER_PING_MS);
}

/** Waits for a helper that is starting to answer. */
async function awaitHelper(root: string): Promise<HelperEndpoint | null> {
  for (let waited = 0; waited < HELPER_START_WAITS; waited++) {
    // Read again each time: another command may be the one starting it.
    const endpoint = readHelperEndpoint(root);
    if (endpoint !== null && (await helperAnswers(endpoint))) return endpoint;
    await sleep(HELPER_START_WAIT_MS);
  }
  return null;
}

/**
 * Starts the repository's helper container, which serves hooks and is what
 * other commands are run inside, and remembers where it answers.
 *
 * @returns Where it answers, or null when it could not be started; what
 *     Docker said is then on standard error.
 */
async function startHelper(
  request: SandboxRequest
): Promise<HelperEndpoint | null> {
  const name = sandboxHelperName(request.root);
  const token = randomBytes(32).toString('hex');
  const started = await dockerQuietly(
    sandboxRunArgs({
      root: request.root,
      image: request.image,
      command: ['looprig', 'sandbox', 'serve'],
      state: 'volume',
      // looprig logs in to nothing, so it keeps no home.
      home: 'none',
      detach: {name},
      serve: true,
    }),
    // It prints the new container's id, which nobody asked for.
    'collect',
    undefined,
    childEnv({[ENV.helperToken]: token})
  );
  if (started.code !== EXIT_OK) {
    // Another command starting it at this moment is as good.
    if (HELPER_TAKEN.test(started.err)) return awaitHelper(request.root);
    process.stderr.write(started.err);
    return null;
  }
  const published = await dockerQuietly(
    ['port', name, `${SANDBOX_HELPER_PORT}/tcp`],
    'collect'
  );
  const port = Number(/:(\d+)\s*$/m.exec(published.out.trim())?.[1]);
  if (published.code !== EXIT_OK || !Number.isInteger(port) || port < 1) {
    process.stderr.write(
      published.err === ''
        ? 'looprig: Docker did not say where the sandbox helper listens.\n'
        : published.err
    );
    return null;
  }
  writeHelperEndpoint(request.root, {port, token});
  return awaitHelper(request.root);
}

/**
 * The repository's helper, started if it is not up. A container under its
 * name that does not answer (left by an earlier looprig, or its endpoint
 * forgotten) is replaced.
 */
async function ensureHelper(
  request: SandboxRequest
): Promise<HelperEndpoint | null> {
  const remembered = readHelperEndpoint(request.root);
  if (remembered !== null && (await helperAnswers(remembered))) {
    return remembered;
  }
  const started = await startHelper(request);
  if (started !== null) return started;
  await stopHelpersIfAny(request.root);
  return startHelper(request);
}

/**
 * Runs a looprig command line in the repository's helper container, starting
 * the helper if it is not running. Starting a container for every command
 * took about a second; running inside one that is already up takes about
 * half that.
 */
function runInHelper(request: SandboxRequest): Promise<number> {
  return withRunner(request.root, environment =>
    runInHelperWith(request, environment)
  );
}

async function runInHelperWith(
  request: SandboxRequest,
  environment: NodeJS.ProcessEnv
): Promise<number> {
  const name = sandboxHelperName(request.root);
  const run = (): Promise<DockerEnded> =>
    dockerQuietly(
      sandboxExecArgs({
        name,
        command: ['looprig', ...request.argv],
        actor: whoami(),
        runner: true,
        interactive: true,
        terminal:
          request.input === undefined &&
          process.stdin.isTTY &&
          process.stdout.isTTY,
      }),
      'inherit',
      request.input,
      environment
    );
  let ended = await run();
  if (ended.code !== EXIT_OK && HELPER_ABSENT.test(ended.err)) {
    if ((await ensureHelper(request)) === null) return EXIT_ERROR;
    ended = await run();
  }
  process.stderr.write(ended.err);
  return ended.code;
}

/** The session's token usage, read here, where its transcript is. */
function usageNamedIn(payload: string): TokenUsage | null | undefined {
  let json: unknown;
  try {
    json = JSON.parse(payload);
  } catch {
    // Not a payload: there is no transcript to name.
    return undefined;
  }
  const transcript =
    typeof json === 'object' && json !== null && 'transcript_path' in json
      ? json.transcript_path
      : undefined;
  return typeof transcript === 'string'
    ? readTranscriptUsage(transcript)
    : undefined;
}

/**
 * Has the repository's helper handle a hook, and prints its reply. The
 * helper is a server that is already up, so this costs one request: no
 * container is started and no program in it. The commands the hook has run
 * (a stop hook's gates) are run here, by this process's runner.
 *
 * @returns false when the helper could not be asked; the caller then runs
 *     the hook the slower way.
 */
async function hookInHelper(request: SandboxRequest): Promise<boolean> {
  const [, harness, event] = request.argv;
  if (!isHarnessId(harness) || !isHookEvent(event)) return false;
  const payload = request.input ?? '';
  const usage = usageNamedIn(payload);
  return withRunner(request.root, async (_environment, runner) => {
    const ask = (endpoint: HelperEndpoint): Promise<HookReply | null> =>
      askHookServer(
        helperAddress(endpoint),
        {harness, event, payload, runner, usage},
        HOOK_ANSWER_MS
      );
    const remembered = readHelperEndpoint(request.root);
    let reply = remembered === null ? null : await ask(remembered);
    if (reply === null) {
      const endpoint = await ensureHelper(request);
      reply = endpoint === null ? null : await ask(endpoint);
    }
    if (reply === null) return false;
    if (reply.note !== undefined) process.stderr.write(`${reply.note}\n`);
    if (reply.output !== null) {
      process.stdout.write(`${JSON.stringify(reply.output)}\n`);
    }
    return true;
  });
}

/** Stops helper containers: this repository's, or every repository's. */
async function stopHelpers(root: string | null): Promise<number> {
  const listed = await dockerQuietly(
    [
      'ps',
      '--all',
      '--quiet',
      '--filter',
      root === null
        ? `label=${SANDBOX_HELPER_LABEL}`
        : `name=^${sandboxHelperName(root)}$`,
    ],
    'collect'
  );
  const ids = listed.out.split(/\s+/).filter(id => /^[0-9a-f]+$/.test(id));
  // What was remembered about this repository's helper is no longer so.
  if (root !== null) clearHelperEndpoint(root);
  if (listed.code !== EXIT_OK || ids.length === 0) return 0;
  const removed = await dockerQuietly(['rm', '--force', ...ids], 'collect');
  return removed.code === EXIT_OK ? ids.length : 0;
}

/** {@link stopHelpers}, where Docker being absent is not worth an error. */
async function stopHelpersIfAny(root: string | null): Promise<number> {
  try {
    return await stopHelpers(root);
  } catch {
    // No Docker to ask: then no helper is running either.
    return 0;
  }
}

/**
 * Runs a looprig command line in the sandbox of a repository that keeps its
 * record there. What `CliIo.inSandbox` is, for the real command line.
 *
 * A person's command that signs gets a container of its own, which ends
 * with it: it is given their signing keys, and the helper, which is left
 * running, must never hold those. It has no network, since it needs none.
 * Everything else runs in the helper, an agent's attempt to sign included,
 * where it is refused as an agent's.
 */
export async function runLooprigInSandbox(
  request: SandboxRequest
): Promise<number> {
  if (request.argv[0] === 'hook' && (await hookInHelper(request))) {
    return EXIT_OK;
  }
  if (request.publish !== undefined) {
    // A server a person looks at: a container of its own, with its port
    // published, which ends when they stop it.
    return runInSandbox(
      {
        root: request.root,
        image: request.image,
        command: ['looprig', ...request.argv],
        state: 'volume',
        home: 'none',
        publish: request.publish,
        actor: whoami(),
        interactive: true,
        terminal: process.stdin.isTTY && process.stdout.isTTY,
      },
      startDocker('docker')
    );
  }
  if (request.human !== true || request.keys !== true) {
    return runInHelper(request);
  }
  const keys = keysDirectory();
  return runInSandbox(
    {
      root: request.root,
      image: request.image,
      command: ['looprig', ...request.argv],
      state: 'volume',
      // looprig logs in to nothing, so it keeps no home.
      home: 'none',
      network: 'none',
      human: true,
      actor: whoami(),
      // Without a key there is nothing to mount; the command then signs
      // nothing, or says a signature is required, as it would here.
      keys: fs.existsSync(keys) ? keys : undefined,
      interactive: true,
      terminal:
        request.input === undefined &&
        process.stdin.isTTY &&
        process.stdout.isTTY,
    },
    startDocker('docker', request.input)
  );
}

/**
 * Has the sandbox take a copy of the repository's record, before the
 * repository starts keeping its record there.
 *
 * @returns What to tell the person.
 * @throws LooprigError `E_STORE` when it could not be taken: the repository
 *     then goes on keeping its own, and nothing has changed.
 */
async function takeRecordAlong(
  io: CliIo,
  root: string,
  image: string | undefined
): Promise<string> {
  const failed = (why: string, cause?: unknown): LooprigError =>
    new LooprigError(
      `The record in .looprig/state/ could not be taken into the sandbox: ${why}`,
      {
        code: 'E_STORE',
        hint: 'Nothing was changed. Build the image with `looprig sandbox build`, with Docker running, and try again; or start a new record there with `looprig sandbox on --fresh`.',
        ...(cause === undefined ? {} : {cause}),
      }
    );
  if (io.inSandbox === undefined) {
    throw failed('nothing here can start the sandbox.');
  }
  let code: number;
  try {
    code = await io.inSandbox({root, image, argv: ['sandbox', 'adopt']});
  } catch (error) {
    throw failed(errorChain(error), error);
  }
  if (code === EXIT_OK) {
    return 'The record so far was copied into the sandbox: its history comes with it.';
  }
  if (code === EXIT_NOT_YET) {
    return 'The sandbox already has a record for this repository, which was kept. The one in .looprig/state/ was not copied over it.';
  }
  throw failed(`the sandbox answered with exit code ${code}.`);
}

export const SANDBOX_COMMANDS: Readonly<Record<string, Command>> = {
  'sandbox adopt': {
    usage: 'looprig sandbox adopt',
    summary:
      'Run inside the sandbox by looprig itself, for `sandbox on`: copy the repository’s record to the sandbox’s. Not for a person to run.',
    needs: 'nothing',
    // What it copies is the record; an entry would be the first change to it.
    unrecorded: true,
    run: ({io}) => {
      if (!envFlag(ENV.sandbox)) {
        throw new LooprigError('This is not the sandbox.', {
          code: 'E_INVALID_INPUT',
          hint: 'The host’s `looprig sandbox on` runs this for you.',
        });
      }
      const outcome = adoptRepositoryRecord(findProjectRoot(io.cwd));
      io.out(`The repository’s record: ${outcome}.`);
      return outcome === 'kept' ? EXIT_NOT_YET : EXIT_OK;
    },
  },

  'sandbox on': {
    usage: 'looprig sandbox on [--image <name>] [--fresh]',
    summary:
      'Keep this repository’s record in the sandbox: from now on looprig’s commands and hooks here run there too, and read what the MCP server in the sandbox writes. The record so far is taken along, unless --fresh starts a new one.',
    options: {image: {type: 'string'}, fresh: {type: 'boolean'}},
    needs: 'nothing',
    run: async ({io, args}) => {
      const root = findProjectRoot(io.cwd);
      const image = text(args, 'image');
      if (image !== undefined) sandboxImage(image);
      // Only on the way in: a repository already there has made its choice.
      if (
        readSandboxSetting(root) === null &&
        args.values['fresh'] !== true &&
        fs.existsSync(repositoryStoreFile(root))
      ) {
        io.out(await takeRecordAlong(io, root, image));
      }
      // In the person's own directory: a repository does not choose what
      // is run with the means to act on this machine.
      if (image !== undefined) writeSandboxImage(root, image);
      const changed = writeSandboxSetting(root, {state: 'volume'});
      io.out(
        changed
          ? `This repository’s record is now kept in the sandbox, in the Docker volume ${sandboxStateVolume(root)}. Commands and hooks run there from now on.`
          : 'This repository already keeps its record in the sandbox; nothing changed.'
      );
      io.out(
        'What is in .looprig/state/ stays where it is and is no longer read. Point your harness at the server in the sandbox too: looprig update, or looprig mcp config <harness> --sandbox.'
      );
      return EXIT_OK;
    },
  },

  'sandbox off': {
    usage: 'looprig sandbox off',
    summary:
      'Keep this repository’s record in the repository again. The sandbox’s volume is left as it is.',
    needs: 'nothing',
    run: async ({io}) => {
      const root = findProjectRoot(io.cwd);
      await stopHelpersIfAny(root);
      io.out(
        clearSandboxSetting(root)
          ? `Commands and hooks here use the repository’s own store again. The sandbox’s record is still in the Docker volume ${sandboxStateVolume(root)}; \`docker volume rm\` deletes it. Your harness’s MCP entry is not changed: \`looprig update\` rewrites it.`
          : 'This repository does not keep its record in the sandbox; nothing changed.'
      );
      return EXIT_OK;
    },
  },

  'sandbox serve': {
    usage: 'looprig sandbox serve',
    summary:
      'Run inside the sandbox by looprig itself: the helper’s hook server. Not for a person to start.',
    needs: 'nothing',
    // It runs until its container stops; an entry for it would say nothing.
    unrecorded: true,
    run: async ({io}) => {
      if (!envFlag(ENV.sandbox)) {
        throw new LooprigError('This is not the sandbox.', {
          code: 'E_INVALID_INPUT',
          hint: 'The host’s looprig starts this in the sandbox’s helper container. There is nothing to start by hand.',
        });
      }
      const server = await startHookServer({
        port: SANDBOX_HELPER_PORT,
        // Every address in the container; Docker publishes the port on the
        // host's loopback address only.
        host: '0.0.0.0',
        token: readEnv(ENV.helperToken) ?? '',
        cwd: io.cwd,
      });
      try {
        await io.untilStopped?.();
      } finally {
        await server.close();
      }
      return EXIT_OK;
    },
  },

  'sandbox stop': {
    usage: 'looprig sandbox stop',
    summary:
      'Stop this repository’s helper container: the one left running so that commands and hooks here do not each start their own. The next one starts it again.',
    needs: 'nothing',
    run: async ({io}) => {
      const stopped = await stopHelpers(findProjectRoot(io.cwd));
      io.out(
        stopped > 0
          ? 'Stopped this repository’s helper container.'
          : 'This repository has no helper container running.'
      );
      return EXIT_OK;
    },
  },

  'sandbox build': {
    usage: `looprig sandbox build [--harness <${HARNESS_IDS.join('|')}>]... [--image <name>] [--docker <program>] [--print]`,
    summary:
      'Build the sandbox image: Node, git, this looprig (its commands and its MCP server) and the harness command lines named (claude unless told). --print shows the Dockerfile and builds nothing.',
    options: {
      harness: {type: 'string', multiple: true},
      image: {type: 'string'},
      docker: {type: 'string'},
      print: {type: 'boolean'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      const spec = {harnesses: harnesses(args), sqliteVersion: sqliteVersion()};
      const image = text(args, 'image');
      if (args.values['print'] === true) {
        io.out(sandboxDockerfile(spec));
        io.out(
          [program, ...sandboxBuildArgs('<context>', image)]
            .map(shown)
            .join(' ')
        );
        return EXIT_OK;
      }
      const dist = selfDist();
      if (dist === null) {
        throw new LooprigError(
          'This is not the built looprig, so there is nothing to put in the image.',
          {
            code: 'E_NOT_FOUND',
            hint: 'Build it with `pnpm build`, then run the built CLI: node apps/cli/dist/looprig.js sandbox build',
          }
        );
      }
      const context = fs.mkdtempSync(
        path.join(os.tmpdir(), 'looprig-sandbox-')
      );
      try {
        writeSandboxContext(context, {
          ...spec,
          cliDist: dist,
          version:
            manifestVersion(path.join(dist, '..', 'package.json')) ?? '0.0.0',
        });
        const code = await startDocker(program)(
          sandboxBuildArgs(context, image)
        );
        if (code !== EXIT_OK) {
          io.err(
            `looprig: the image was not built (${program} exited ${code}).`
          );
          return EXIT_ERROR;
        }
      } finally {
        fs.rmSync(context, {recursive: true, force: true});
      }
      // A helper left running would go on using the image it was started
      // from. The next command starts one from this.
      const stopped = await stopHelpersIfAny(null);
      io.out(
        `Built ${image ?? SANDBOX_IMAGE}. Run a harness in it with: looprig sandbox run -- <command>`
      );
      if (stopped > 0) {
        io.out(
          `Stopped ${stopped} helper container(s) started from the earlier image.`
        );
      }
      return EXIT_OK;
    },
  },

  'sandbox mcp': {
    usage: `looprig sandbox mcp [--state <${SANDBOX_STATES.join('|')}>] [--image <name>] [--network <${SANDBOX_NETWORKS.join('|')}>] [--memory <4g>] [--pids <n>] [--docker <program>] [--print]`,
    summary:
      'Called by a harness. Serve looprig’s MCP tools from the sandbox over standard input and output: the harness runs on this machine as it always does, and the server, and the record it keeps, are in the container (a Docker volume, unless --state bind). `looprig mcp config <harness> --sandbox` prints the entry.',
    options: {
      image: {type: 'string'},
      state: {type: 'string'},
      network: {type: 'string'},
      memory: {type: 'string'},
      pids: {type: 'string'},
      docker: {type: 'string'},
      print: {type: 'boolean'},
    },
    needs: 'nothing',
    // The server records every call itself, in the store it serves. An
    // entry here would go to the repository's store, which it does not use.
    unrecorded: true,
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      if (args.positionals.length > 0) {
        throw new UsageError(
          `"${args.positionals.join(' ')}" was not expected: this command takes options only.`
        );
      }
      const options: SandboxRunOptions = {
        ...runOptions(io, args),
        command: ['looprig-mcp'],
        // Its own store unless told otherwise: with the repository's, every
        // looprig command on this machine would be refused for the session.
        state: text(args, 'state') ?? 'volume',
        // The server logs in to nothing, so it keeps no home.
        home: 'none',
        // Standard output carries the protocol; a terminal would alter it.
        terminal: false,
        // What the tools have run is run here, with this machine's tools.
        runner: true,
      };
      if (args.values['print'] === true) {
        io.out([program, ...sandboxRunArgs(options)].map(shown).join(' '));
        return EXIT_OK;
      }
      // The server is given a runner: what the repository's gates have run
      // is run on this machine. A person agrees to that here, first.
      if (requiresTrust(io)) {
        const problem = trustProblem(options.root);
        if (problem !== null) {
          throw new LooprigError(`The server was not started. ${problem}`, {
            code: 'E_UNTRUSTED',
            hint: 'A person reads what its loops and gates would run, then runs `looprig trust` in their own terminal.',
          });
        }
      }
      return withRunner(options.root, environment =>
        runInSandbox(options, startDocker(program, undefined, environment))
      );
    },
  },

  'sandbox run': {
    usage: `looprig sandbox run [--state <${SANDBOX_STATES.join('|')}>] [--home <${SANDBOX_HOMES.join('|')}>] [--image <name>] [--env <NAME>]... [--network <${SANDBOX_NETWORKS.join('|')}>] [--memory <4g>] [--pids <n>] [--writable-definitions] [--docker <program>] [--print] -- <command>`,
    summary: `Run a command in the sandbox: a container that holds this repository and nothing else of yours. Only ${SANDBOX_ENV_ALLOWED.join(', ')} and what --env names are passed in. Other looprig commands here are refused until it ends, unless --state volume keeps the sandbox’s record in a Docker volume of its own. In the container, ${SANDBOX_MCP_CONFIG} starts looprig’s MCP server. No API key is needed: log the harness in once inside the sandbox, and its home, a Docker volume, remembers it (--home none does not).`,
    options: {
      image: {type: 'string'},
      state: {type: 'string'},
      home: {type: 'string'},
      env: {type: 'string', multiple: true},
      network: {type: 'string'},
      memory: {type: 'string'},
      pids: {type: 'string'},
      docker: {type: 'string'},
      print: {type: 'boolean'},
      'writable-definitions': {type: 'boolean'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      const options = runOptions(io, args);
      if (args.values['print'] === true) {
        io.out([program, ...sandboxRunArgs(options)].map(shown).join(' '));
        return EXIT_OK;
      }
      const before = executableSurface(options.root);
      let left: string[];
      let code: number;
      try {
        code = await runInSandbox(options, startDocker(program));
      } finally {
        // Said however the run ended: this is what the person must read
        // before anything here is run on their own machine.
        left = surfaceChanges(before, executableSurface(options.root));
        if (left.length > 0) {
          io.err(
            `looprig: the sandboxed run left files that are run on this machine, by looprig, your harness or git:`
          );
          for (const change of left) io.err(`  ${change}`);
          io.err(
            // Not `git status` or `git diff`: where git's own files are
            // among them, running git is what would run them.
            'Open each in an editor, or list the folder, before you run looprig, a harness or git here. Do not use git to look: a changed .git/config or hook is run by git itself, for `git status` too.'
          );
        }
      }
      // A run that left such files did not end well, whatever it exited with.
      return left.length > 0 && code === EXIT_OK ? EXIT_NOT_YET : code;
    },
  },
};
