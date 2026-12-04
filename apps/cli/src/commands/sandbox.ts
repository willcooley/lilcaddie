import {spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

import {
  DEFAULT_DRIVE_ROUNDS,
  DEFAULT_DRIVE_WAIT_MINUTES,
  DEFAULT_QUEUE_PIECES,
  MAX_DRIVE_ROUNDS,
  MAX_QUEUE_PIECES,
  copyRepository,
  driveQueue,
  findProjectRoot,
  isBranchName,
  keysDirectory,
  openProject,
  queuePieces,
  takeBranch,
  type Engine,
  type QueueOutcome,
  type RepositoryCopy,
  type TakenBranch,
  startCommandRunner,
  trustProblem,
} from '@lilcaddie/core';
import {
  SANDBOX_ENV_ALLOWED,
  SANDBOX_EGRESS_PREFIX,
  SANDBOX_HELPER_LABEL,
  SANDBOX_PROXY_PREFIX,
  SANDBOX_RUN_PREFIX,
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
  isHostRunPath,
  runInSandbox,
  sandboxCopyDirectory,
  sandboxSnapshotCommand,
  sandboxWaiting,
  sandboxWaitingArgs,
  SANDBOX_NETWORK,
  SANDBOX_IDLE_MINUTES,
  SANDBOX_PROXY_PORT,
  idleWatch,
  keepSandboxLog,
  readBuiltImage,
  recordBuiltImage,
  sandboxEgressHosts,
  sandboxEgressJoinArgs,
  sandboxEgressNetworkArgs,
  sandboxKeepsLog,
  sandboxProxyArgs,
  sandboxWritableFolders,
  startEgressProxy,
  type SandboxEgress,
  sandboxNetworkArgs,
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
} from '@lilcaddie/harness';
import {
  ENV,
  HARNESS_IDS,
  LilCaddieError,
  agentEnvMarker,
  childEnv,
  inSandbox,
  isHookEvent,
  nowIso,
  readEnv,
  errorChain,
  firstLine,
  MARKS,
  resolveProgram,
  isHarnessId,
  type HarnessId,
} from '@lilcaddie/shared';

import {
  EXIT_ERROR,
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  each,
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
import {
  DRIVE_OPTIONS,
  DRIVE_USAGE,
  driveArgv,
  driveSettings,
  drivenBy,
  type DriveSettings,
} from './drive.js';

export function dockerProgram(args: Parsed): string {
  const program = text(args, 'docker') ?? 'docker';
  if (program === '' || program.startsWith('-')) {
    throw new UsageError(
      `--docker must name a program, such as docker or podman, got "${program}".`
    );
  }
  return program;
}

function locateDocker(program: string): string {
  const located = resolveProgram(program, process.cwd());
  if (located === null) {
    throw new LilCaddieError(`Could not find "${program}" on the PATH.`, {
      code: 'E_NOT_FOUND',
      hint: 'The sandbox needs Docker, installed and running. If it is installed under another name or is not on the PATH, pass --docker <program or path>.',
    });
  }
  return located;
}

function shown(argument: string): string {
  return /^[A-Za-z0-9_./:=@,+-]+$/.test(argument)
    ? argument
    : `"${argument.replaceAll('"', '\\"')}"`;
}

function startDocker(
  program: string,
  input?: string,
  environment?: NodeJS.ProcessEnv
): (dockerArgs: readonly string[]) => Promise<number> {
  return dockerArgs =>
    new Promise((resolve, reject) => {
      const located = locateDocker(program);
      const wait = (): void => {
        // Nothing to do: the child is being stopped.
      };
      process.on('SIGINT', wait);
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const child = spawn(located, [...dockerArgs], {
        stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
        windowsHide: true,
        ...(environment === undefined ? {} : {env: environment}),
      });
      child.stdin?.on('error', () => {
        // Nothing to do: the command's exit code says how it went.
      });
      child.stdin?.end(input);
      child.once('error', error => {
        process.off('SIGINT', wait);
        reject(
          new LilCaddieError(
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
        resolve(code ?? EXIT_ERROR);
      });
    });
}

function sqliteVersion(): string {
  const require = createRequire(import.meta.url);
  let version: string | null;
  try {
    version = manifestVersion(require.resolve('better-sqlite3/package.json'));
  } catch (error) {
    throw new LilCaddieError(
      `Could not find better-sqlite3, which lilcaddie runs with: ${errorChain(error)}`,
      {
        code: 'E_NOT_FOUND',
        hint: 'Reinstall lilcaddie’s dependencies with `pnpm install`.',
        cause: error,
      }
    );
  }
  if (version === null) {
    throw new LilCaddieError('better-sqlite3 does not state its version.', {
      code: 'E_NOT_FOUND',
      hint: 'Reinstall lilcaddie’s dependencies with `pnpm install`.',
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

async function builtImage(
  program: string,
  image: string | undefined
): Promise<string | undefined> {
  const built = readBuiltImage(image);
  if (built === undefined) return image;
  const name = sandboxImage(image);
  const found = await dockerQuietly(
    ['image', 'inspect', '--format', '{{.Id}}', name],
    'collect',
    '',
    undefined,
    program
  );
  if (found.code !== EXIT_OK) {
    throw new LilCaddieError(`The image ${name} is not on this machine.`, {
      code: 'E_NOT_FOUND',
      hint: 'Build it again with `lilcaddie sandbox build`.',
    });
  }
  const now = found.out.trim();
  if (now !== built.id) {
    throw new LilCaddieError(
      `${name} is not the image lilcaddie built: it was ${built.id.slice(0, 19)} when it was built on ${built.builtAt}, and the name now leads to ${now.slice(0, 19)}. Nothing was started.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Something tagged another image with that name. If that was you, build it again with `lilcaddie sandbox build`, which records the new one; an image you make yourself is better named something else and passed with --image.',
      }
    );
  }
  return built.id;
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
    cpus: text(args, 'cpus'),
    writableRoot: args.values['writable-root'] === true,
    protect: args.values['writable-definitions'] !== true,
    interactive: true,
    terminal: process.stdin.isTTY && process.stdout.isTTY,
  };
}

export interface DockerEnded {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

export function dockerQuietly(
  dockerArgs: readonly string[],
  output: 'inherit' | 'collect',
  input?: string,
  environment?: NodeJS.ProcessEnv,
  program = 'docker'
): Promise<DockerEnded> {
  return new Promise((resolve, reject) => {
    const located = locateDocker(program);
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
        new LilCaddieError(`Could not start "docker": ${errorChain(error)}`, {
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

const NETWORK_EXISTS = /already exists/i;

async function ensureSandboxNetwork(
  network: string | undefined,
  program = 'docker'
): Promise<void> {
  if (network === 'none') return;
  const found = await dockerQuietly(
    ['network', 'inspect', '--format', '{{.Name}}', SANDBOX_NETWORK],
    'collect',
    '',
    undefined,
    program
  );
  if (found.code === EXIT_OK) return;
  const made = await dockerQuietly(
    sandboxNetworkArgs(),
    'collect',
    '',
    undefined,
    program
  );
  if (made.code === EXIT_OK || NETWORK_EXISTS.test(made.err)) return;
  throw new LilCaddieError(
    `Could not make the sandbox's network, ${SANDBOX_NETWORK}: ${made.err.trim() || found.err.trim() || 'Docker did not say why.'}`,
    {
      code: 'E_NOT_FOUND',
      hint: 'The sandbox needs Docker, installed and running. --network none starts a container with no network at all.',
    }
  );
}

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

function stateFolder(root: string): string | null {
  const folder = path.dirname(repositoryStoreFile(root));
  fs.mkdirSync(folder, {recursive: true});
  const relative = path.relative(root, folder);
  return relative === '' || relative.startsWith('..') ? null : relative;
}

function stamp(): string {
  return nowIso().replace(/[:.]/g, '-');
}

const IDLE_POLL_MS = 30_000;
const LOG_TAIL_LINES = 20_000;
const PROXY_START_WAITS = 50;
const PROXY_START_WAIT_MS = 100;
const PROXY_READY = 'lilcaddie proxy: listening';

interface Supervision {
  readonly idleMinutes: number;
  readonly allowHosts: readonly string[];
}

function cpuPercent(printed: string): number | null {
  const match = /^(\d+(?:\.\d+)?)%\s*$/.exec(printed.trim());
  return match?.[1] === undefined ? null : Number(match[1]);
}

async function withEgress<T>(
  program: string,
  image: string | undefined,
  hosts: readonly string[],
  tag: string,
  work: (egress: SandboxEgress) => Promise<T>
): Promise<T> {
  const egress: SandboxEgress = {
    network: `${SANDBOX_EGRESS_PREFIX}${tag}`,
    proxy: `${SANDBOX_PROXY_PREFIX}${tag}`,
  };
  const quietly = (dockerArgs: readonly string[]): Promise<DockerEnded> =>
    dockerQuietly(dockerArgs, 'collect', '', undefined, program);
  const failed = (what: string, ended: DockerEnded): LilCaddieError =>
    new LilCaddieError(
      `${what}: ${ended.err.trim() || 'Docker did not say why.'}`,
      {
        code: 'E_NOT_FOUND',
        hint: 'Nothing was started. Check that Docker is running and the image is built (`lilcaddie sandbox build`); --network bridge starts a sandbox without the allow-list.',
      }
    );
  const proxyArgs = sandboxProxyArgs({egress, image, hosts});
  await ensureSandboxNetwork('bridge', program);
  const network = await quietly(sandboxEgressNetworkArgs(egress));
  if (network.code !== EXIT_OK) {
    throw failed('Could not make the sandbox’s closed network', network);
  }
  try {
    const started = await quietly(proxyArgs);
    if (started.code !== EXIT_OK) {
      throw failed('Could not start the sandbox’s proxy', started);
    }
    try {
      const joined = await quietly(sandboxEgressJoinArgs(egress));
      if (joined.code !== EXIT_OK) {
        throw failed('Could not put the proxy on the closed network', joined);
      }
      let ready = false;
      for (let waited = 0; waited < PROXY_START_WAITS && !ready; waited++) {
        const logs = await quietly(['logs', egress.proxy]);
        ready = `${logs.out}${logs.err}`.includes(PROXY_READY);
        if (!ready) await sleep(PROXY_START_WAIT_MS);
      }
      if (!ready) {
        throw failed(
          'The sandbox’s proxy did not start listening',
          await quietly(['logs', '--tail', '20', egress.proxy])
        );
      }
      return await work(egress);
    } finally {
      await quietly(['rm', '--force', egress.proxy]);
    }
  } finally {
    await quietly(['network', 'rm', egress.network]);
  }
}

async function runSupervised(
  io: CliIo,
  program: string,
  options: SandboxRunOptions,
  supervision: Supervision,
  record: string
): Promise<number> {
  const tag = stamp().toLowerCase();
  const name = `${SANDBOX_RUN_PREFIX}${tag}`;
  const quietly = (dockerArgs: readonly string[]): Promise<DockerEnded> =>
    dockerQuietly(dockerArgs, 'collect', '', undefined, program);
  const run = async (egress?: SandboxEgress): Promise<number> => {
    const named: SandboxRunOptions = {...options, name, egress};
    const idle = idleWatch(supervision.idleMinutes * 60_000);
    let stoppedIdle = false;
    let asking = false;
    const watch =
      supervision.idleMinutes > 0
        ? setInterval(() => {
            if (asking || stoppedIdle) return;
            asking = true;
            void quietly([
              'stats',
              '--no-stream',
              '--format',
              '{{.CPUPerc}}',
              name,
            ])
              .then(async stats => {
                const reading =
                  stats.code === EXIT_OK ? cpuPercent(stats.out) : null;
                if (!idle(reading, Date.parse(nowIso()))) return;
                stoppedIdle = true;
                io.err(
                  `lilcaddie: the sandbox did nothing for ${supervision.idleMinutes} minute(s), so it is being stopped. --idle <minutes> sets how long it may; --idle 0 never stops it.`
                );
                await quietly(['stop', name]);
              })
              .catch(() => {
                // Docker could not be asked this time: asked again next time.
              })
              .finally(() => {
                asking = false;
              });
          }, IDLE_POLL_MS)
        : undefined;
    try {
      return await runInSandbox(named, startDocker(program), () =>
        ensureSandboxNetwork(options.network, program)
      );
    } finally {
      clearInterval(watch);
      try {
        const logs = sandboxKeepsLog(options)
          ? await quietly([
              'logs',
              '--timestamps',
              '--tail',
              String(LOG_TAIL_LINES),
              name,
            ])
          : null;
        if (logs?.code === EXIT_OK && `${logs.out}${logs.err}` !== '') {
          io.err(
            `lilcaddie: what the sandbox printed is kept in ${keepSandboxLog(record, tag, `${logs.out}${logs.err}`)}`
          );
        }
      } catch (error) {
        io.err(
          `lilcaddie: what the sandbox printed could not be kept: ${errorChain(error)}`
        );
      } finally {
        await quietly(['rm', '--force', name]).catch(() => undefined);
      }
    }
  };
  if (options.network !== 'allow') return run();
  return withEgress(program, options.image, supervision.allowHosts, tag, run);
}

function sayTaken(io: CliIo, copy: RepositoryCopy, taken: TakenBranch): void {
  const base = copy.start.slice(0, 12);
  io.err(
    `lilcaddie: the run’s work is on the new branch ${taken.branch}: ${taken.commits} commit(s), ${taken.files.length}${taken.more ? ' or more' : ''} file(s) changed. Nothing else here was changed: not your files, your branch or your git settings.`
  );
  io.err(`  Read it:  git log -p ${base}..${taken.branch}`);
  io.err(`  Take it:  git merge ${taken.branch}`);
  if (copy.carried) {
    io.err(
      '  The branch begins with a commit of the work you had not committed when the run started. git will not merge over the same files while they are still uncommitted here: commit or stash them first.'
    );
  }
  const run = taken.files.filter(isHostRunPath);
  if (run.length > 0 || taken.more) {
    io.err(
      'lilcaddie: it changes files that are run on this machine once they are merged, by lilcaddie, your harness or git. Read these before you merge:'
    );
    for (const file of run) io.err(`  ${file}`);
    if (taken.more) {
      io.err('  and possibly more: too many files changed to name them all.');
    }
  }
}

// Stands in for the proxy a run on the network "allow" is given, where options are only being checked.
function checkedEgress(options: SandboxRunOptions): SandboxEgress | undefined {
  return options.network === 'allow'
    ? {
        network: `${SANDBOX_EGRESS_PREFIX}check`,
        proxy: `${SANDBOX_PROXY_PREFIX}check`,
      }
    : undefined;
}

async function runOnCopy(
  io: CliIo,
  program: string,
  options: SandboxRunOptions,
  branch: string,
  supervision: Supervision,
  bring: {readonly changes: boolean; readonly include: readonly string[]}
): Promise<number> {
  const {root} = options;
  const directory = sandboxCopyDirectory(root, stamp());
  const onCopy: SandboxRunOptions = {
    ...options,
    root: directory,
    state: 'volume',
    recordOf: root,
    protect: false,
  };
  sandboxRunArgs({
    ...onCopy,
    root,
    egress: checkedEgress(options),
  });
  const copy = copyRepository(root, directory, bring);
  io.err(
    `lilcaddie: working on a copy of this repository (commit ${copy.base.slice(0, 12)}${copy.carried ? `, and the ${copy.uncommitted} file(s) of work not yet committed` : ''}), in ${directory}. This repository and its .git are not in the sandbox; the work comes back as a branch. --in-place mounts the repository itself.`
  );
  if (!copy.identified) {
    io.err(
      'lilcaddie: git has no name and email for you here, so the copy has none and a commit made in the sandbox will fail. Set them (git config --global user.name, user.email); what a run leaves uncommitted still comes back, committed by lilcaddie.'
    );
  }
  if (copy.uncommitted > 0 && !copy.carried) {
    io.err(
      `lilcaddie: ${copy.uncommitted} file(s) here differ from that commit, and the copy does not have those changes.`
    );
  }
  io.err(
    copy.included.length > 0
      ? `lilcaddie: copied in as they are, and in the sandbox for the run to read: ${copy.included.join(', ')}. Nothing else git ignores is there.`
      : 'lilcaddie: nothing git ignores is in the copy (installed dependencies, a .env). --include <path> copies one in; dependencies are usually better installed there by the run.'
  );
  let code: number;
  let kept = false;
  try {
    code = await runSupervised(io, program, onCopy, supervision, root);
  } finally {
    try {
      const tidied = await dockerQuietly(
        sandboxRunArgs({
          root: directory,
          image: options.image,
          command: sandboxSnapshotCommand(),
          network: 'none',
          home: 'none',
          modelKeys: false,
        }),
        'collect',
        '',
        undefined,
        program
      );
      if (tidied.code !== EXIT_OK) {
        kept = true;
        io.err(
          `lilcaddie: what the run left uncommitted could not be committed${tidied.err.trim() === '' ? '.' : `: ${tidied.err.trim()}`}`
        );
      }
      const taken = takeBranch(root, copy, branch);
      if (taken === null) {
        io.err(
          'lilcaddie: the run committed nothing, so there is no branch to read.'
        );
      } else {
        sayTaken(io, copy, taken);
      }
    } catch (error) {
      kept = true;
      io.err(
        `lilcaddie: the run’s work was not brought back: ${errorChain(error)}`
      );
    }
    await sayWaiting(io, () =>
      dockerQuietly(
        sandboxWaitingArgs(onCopy),
        'collect',
        '',
        undefined,
        program
      )
    );
    if (kept) {
      io.err(
        `lilcaddie: the copy is kept at ${directory}. Open it in an editor; do not run git in it, which would run whatever its .git names.`
      );
    } else {
      fs.rmSync(directory, {recursive: true, force: true});
    }
  }
  return kept && code === EXIT_OK ? EXIT_ERROR : code;
}

export async function sayWaiting(
  io: Pick<CliIo, 'err'>,
  ask: () => Promise<{readonly code: number; readonly out: string}>
): Promise<void> {
  try {
    const asked = await ask();
    const waiting = asked.code === EXIT_OK ? sandboxWaiting(asked.out) : [];
    if (waiting.length === 0) return;
    for (const line of waiting) {
      io.err(
        `lilcaddie: in the sandbox, ${line}${/[.!?]$/.test(line) ? '' : '.'}`
      );
    }
    io.err(
      '  That is in the sandbox’s record for this repository, not in .lilcaddie/state/, so `lilcaddie status` here does not show it.'
    );
    io.err(
      '  To read and answer it from here: lilcaddie sandbox on, then lilcaddie status and lilcaddie approve. A record already in the sandbox is kept, not written over; lilcaddie sandbox off goes back to the repository’s own.'
    );
  } catch {
    // Docker could not be asked. The run's work is back all the same.
  }
}

function assertOnHost(): void {
  if (inSandbox()) {
    throw new LilCaddieError('This is already inside the sandbox.', {
      code: 'E_INVALID_INPUT',
      hint: 'Run the command directly; a sandbox is started from the host.',
    });
  }
}

function copySettings(
  args: Parsed,
  options: SandboxRunOptions
): {readonly supervision: Supervision; readonly branch: string | undefined} {
  const allowHosts = each(args, 'allow-host');
  if (allowHosts.length > 0 && options.network !== 'allow') {
    throw new UsageError(
      '--allow-host adds a host to the list a sandbox on the network "allow" may reach; it goes with --network allow.'
    );
  }
  sandboxEgressHosts(allowHosts);
  const branch = text(args, 'branch');
  if (branch !== undefined && !isBranchName(branch)) {
    throw new UsageError(
      `"${branch}" is not a name lilcaddie will give a branch. Use letters, digits and . _ / - , such as sandbox/review-fix.`
    );
  }
  return {
    supervision: {
      idleMinutes: whole(args, 'idle', 0) ?? SANDBOX_IDLE_MINUTES,
      allowHosts,
    },
    branch,
  };
}

const QUEUE_SAID: Readonly<Record<QueueOutcome, string>> = {
  done: 'its run completed, and it is marked done',
  'given-back':
    'its driving did not end in a completed run, and it is back in the queue',
  'no-loop':
    'it names no loop and none was given with --loop, so it was not taken',
  taken: 'someone else holds it, so it was not taken',
};

function queueSettings(
  args: Parsed,
  settings: DriveSettings,
  root: string
): {readonly fromQueue: boolean; readonly pieces: number} {
  const fromQueue = args.values['from-queue'] === true;
  const asked = whole(args, 'pieces');
  if (!fromQueue) {
    if (asked !== undefined) {
      throw new UsageError(
        '--pieces says how many pieces of work to take from the queue, and goes with --from-queue.'
      );
    }
    return {fromQueue, pieces: 0};
  }
  if (settings.goal !== undefined) {
    throw new UsageError(
      '--from-queue drives accepted work, and each piece has its own goal. Leave --goal out; --loop names the loop for a piece that names none.'
    );
  }
  if (text(args, 'branch') !== undefined) {
    throw new UsageError(
      '--from-queue brings each piece back on a branch of its own, sandbox/<work id>. Leave --branch out.'
    );
  }
  const pieces = queuePieces(asked);
  if (readSandboxSetting(root) !== null) {
    throw new LilCaddieError(
      'Nothing was started: this repository keeps its record, and so its queue, in the sandbox, and --from-queue writes the queue on this machine.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Drive one piece by its loop and goal: lilcaddie run --loop <name> --goal <text>.',
      }
    );
  }
  return {fromQueue, pieces};
}

async function runFromQueue(
  io: CliIo,
  settings: DriveSettings,
  pieces: number,
  drivePiece: (
    piece: {readonly loop: string; readonly goal: string},
    branch: string
  ) => Promise<number>,
  root: string
): Promise<number> {
  const queue = await driveQueue({
    pieces,
    loop: settings.loop,
    by: 'lilcaddie run --from-queue',
    withEngine: <T>(use: (engine: Engine) => T): T => {
      const session = openProject(root, {
        actor: `cli:${whoami()}`,
        requireTrust: requiresTrust(io),
      });
      try {
        return use(session.engine);
      } finally {
        session.close();
      }
    },
    drive: async piece => (await drivePiece(piece, piece.branch)) === EXIT_OK,
    onTake: piece => {
      io.err(
        `lilcaddie: took ${piece.id} from the queue (${piece.loop}): ${firstLine(piece.goal, 200)}`
      );
    },
    onResult: result => {
      io.out(
        `${result.outcome === 'done' ? MARKS.pass : MARKS.none} ${result.id}: ${QUEUE_SAID[result.outcome]}.${result.branch === null || result.outcome === 'taken' ? '' : ` Its branch, if it committed anything: ${result.branch}.`}`
      );
    },
  });
  const done = queue.results.filter(one => one.outcome === 'done').length;
  if (queue.results.length === 0) {
    io.out(
      'Nothing in the queue is ready: work is taken once a person has accepted it (lilcaddie work accept <id>), nobody holds it, and nothing it waits on is undone. `lilcaddie work list` shows the queue.'
    );
    return EXIT_NOT_YET;
  }
  io.out(
    `Drove ${queue.results.filter(one => one.branch !== null).length} piece(s) from the queue: ${done} completed.${queue.left > 0 ? ` ${queue.left} more are ready: run it again to take them.` : ''} Nothing was merged: each branch is yours to read.`
  );
  return done === queue.results.length ? EXIT_OK : EXIT_NOT_YET;
}

const HELPER_ABSENT = /No such container|is not running|is restarting/i;
const HELPER_START_WAITS = 25;
const HELPER_START_WAIT_MS = 200;
const HELPER_TAKEN = /is already in use/i;
const HOOK_ANSWER_MS = 60 * 60 * 1000;
const HELPER_PING_MS = 2_000;

function helperAnswers(endpoint: HelperEndpoint): Promise<boolean> {
  return hookServerIsUp(helperAddress(endpoint), HELPER_PING_MS);
}

async function awaitHelper(root: string): Promise<HelperEndpoint | null> {
  for (let waited = 0; waited < HELPER_START_WAITS; waited++) {
    const endpoint = readHelperEndpoint(root);
    if (endpoint !== null && (await helperAnswers(endpoint))) return endpoint;
    await sleep(HELPER_START_WAIT_MS);
  }
  return null;
}

async function startHelper(
  request: SandboxRequest
): Promise<HelperEndpoint | null> {
  const name = sandboxHelperName(request.root);
  const token = randomBytes(32).toString('hex');
  await ensureSandboxNetwork(undefined);
  const started = await dockerQuietly(
    sandboxRunArgs({
      root: request.root,
      image: await builtImage('docker', request.image),
      command: ['lilcaddie', 'sandbox', 'serve'],
      state: 'volume',
      home: 'none',
      repository: 'read',
      writable: sandboxWritableFolders(request.root),
      detach: {name},
      serve: true,
    }),
    'collect',
    undefined,
    childEnv({[ENV.helperToken]: token})
  );
  if (started.code !== EXIT_OK) {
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
        ? 'lilcaddie: Docker did not say where the sandbox helper listens.\n'
        : published.err
    );
    return null;
  }
  writeHelperEndpoint(request.root, {port, token});
  return awaitHelper(request.root);
}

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
        command: ['lilcaddie', ...request.argv],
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

function usageNamedIn(payload: string): TokenUsage | null | undefined {
  let json: unknown;
  try {
    json = JSON.parse(payload);
  } catch {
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
  if (root !== null) clearHelperEndpoint(root);
  if (listed.code !== EXIT_OK || ids.length === 0) return 0;
  const removed = await dockerQuietly(['rm', '--force', ...ids], 'collect');
  return removed.code === EXIT_OK ? ids.length : 0;
}

async function stopHelpersIfAny(root: string | null): Promise<number> {
  try {
    return await stopHelpers(root);
  } catch {
    return 0;
  }
}

export async function runLilCaddieInSandbox(
  request: SandboxRequest
): Promise<number> {
  if (request.argv[0] === 'hook' && (await hookInHelper(request))) {
    return EXIT_OK;
  }
  if (request.publish !== undefined) {
    return runInSandbox(
      {
        root: request.root,
        image: await builtImage('docker', request.image),
        command: ['lilcaddie', ...request.argv],
        state: 'volume',
        home: 'none',
        repository: 'read',
        publish: request.publish,
        ...(request.human === true ? {human: true} : {}),
        actor: whoami(),
        interactive: true,
        terminal: process.stdin.isTTY && process.stdout.isTTY,
      },
      startDocker('docker'),
      () => ensureSandboxNetwork(undefined)
    );
  }
  if (request.human !== true) return runInHelper(request);
  const terminal =
    request.input === undefined && process.stdin.isTTY && process.stdout.isTTY;
  if (request.keys !== true) {
    const image = await builtImage('docker', request.image);
    return withRunner(request.root, environment =>
      runInSandbox(
        {
          root: request.root,
          image,
          command: ['lilcaddie', ...request.argv],
          state: 'volume',
          home: 'none',
          human: true,
          actor: whoami(),
          runner: true,
          interactive: true,
          terminal,
        },
        startDocker('docker', request.input, environment),
        () => ensureSandboxNetwork(undefined)
      )
    );
  }
  const keys = keysDirectory();
  return runInSandbox(
    {
      root: request.root,
      image: await builtImage('docker', request.image),
      command: ['lilcaddie', ...request.argv],
      state: 'volume',
      home: 'none',
      network: 'none',
      human: true,
      actor: whoami(),
      keys: fs.existsSync(keys) ? keys : undefined,
      interactive: true,
      terminal,
    },
    startDocker('docker', request.input)
  );
}

async function takeRecordAlong(
  io: CliIo,
  root: string,
  image: string | undefined
): Promise<string> {
  const failed = (why: string, cause?: unknown): LilCaddieError =>
    new LilCaddieError(
      `The record in .lilcaddie/state/ could not be taken into the sandbox: ${why}`,
      {
        code: 'E_STORE',
        hint: 'Nothing was changed. Build the image with `lilcaddie sandbox build`, with Docker running, and try again; or start a new record there with `lilcaddie sandbox on --fresh`.',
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
    return 'The sandbox already has a record for this repository, which was kept. The one in .lilcaddie/state/ was not copied over it.';
  }
  throw failed(`the sandbox answered with exit code ${code}.`);
}

export const SANDBOX_COMMANDS: Readonly<Record<string, Command>> = {
  'sandbox adopt': {
    usage: 'lilcaddie sandbox adopt',
    summary:
      'Run inside the sandbox by lilcaddie itself, for `sandbox on`: copy the repository’s record to the sandbox’s. Not for a person to run.',
    needs: 'nothing',
    unrecorded: true,
    run: ({io}) => {
      if (!inSandbox()) {
        throw new LilCaddieError('This is not the sandbox.', {
          code: 'E_INVALID_INPUT',
          hint: 'The host’s `lilcaddie sandbox on` runs this for you.',
        });
      }
      const outcome = adoptRepositoryRecord(findProjectRoot(io.cwd));
      io.out(`The repository’s record: ${outcome}.`);
      return outcome === 'kept' ? EXIT_NOT_YET : EXIT_OK;
    },
  },

  'sandbox on': {
    usage: 'lilcaddie sandbox on [--image <name>] [--fresh]',
    summary:
      'Keep this repository’s record in the sandbox: from now on lilcaddie’s commands and hooks here run there too, and read what the MCP server in the sandbox writes. The record so far is taken along, unless --fresh starts a new one.',
    options: {image: {type: 'string'}, fresh: {type: 'boolean'}},
    needs: 'nothing',
    run: async ({io, args}) => {
      const root = findProjectRoot(io.cwd);
      const image = text(args, 'image');
      if (image !== undefined) sandboxImage(image);
      if (
        readSandboxSetting(root) === null &&
        args.values['fresh'] !== true &&
        fs.existsSync(repositoryStoreFile(root))
      ) {
        io.out(await takeRecordAlong(io, root, image));
      }
      if (image !== undefined) writeSandboxImage(root, image);
      const changed = writeSandboxSetting(root, {state: 'volume'});
      io.out(
        changed
          ? `This repository’s record is now kept in the sandbox, in the Docker volume ${sandboxStateVolume(root)}. Commands and hooks run there from now on.`
          : 'This repository already keeps its record in the sandbox; nothing changed.'
      );
      io.out(
        'What is in .lilcaddie/state/ stays where it is and is no longer read. Point your harness at the server in the sandbox too: lilcaddie update, or lilcaddie mcp config <harness> --sandbox.'
      );
      return EXIT_OK;
    },
  },

  'sandbox off': {
    usage: 'lilcaddie sandbox off',
    summary:
      'Keep this repository’s record in the repository again. The sandbox’s volume is left as it is.',
    needs: 'nothing',
    run: async ({io}) => {
      const root = findProjectRoot(io.cwd);
      // No helper was started here: Docker is not asked, and need not be running.
      if (readHelperEndpoint(root) !== null) await stopHelpersIfAny(root);
      io.out(
        clearSandboxSetting(root)
          ? `Commands and hooks here use the repository’s own store again. The sandbox’s record is still in the Docker volume ${sandboxStateVolume(root)}; \`docker volume rm\` deletes it. Your harness’s MCP entry is not changed: \`lilcaddie update\` rewrites it.`
          : 'This repository does not keep its record in the sandbox; nothing changed.'
      );
      return EXIT_OK;
    },
  },

  'sandbox serve': {
    usage: 'lilcaddie sandbox serve',
    summary:
      'Run inside the sandbox by lilcaddie itself: the helper’s hook server. Not for a person to start.',
    needs: 'nothing',
    unrecorded: true,
    run: async ({io}) => {
      if (!inSandbox()) {
        throw new LilCaddieError('This is not the sandbox.', {
          code: 'E_INVALID_INPUT',
          hint: 'The host’s lilcaddie starts this in the sandbox’s helper container. There is nothing to start by hand.',
        });
      }
      const server = await startHookServer({
        port: SANDBOX_HELPER_PORT,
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
    usage: 'lilcaddie sandbox stop',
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
    usage: `lilcaddie sandbox build [--harness <${HARNESS_IDS.join('|')}>]... [--acp] [--image <name>] [--docker <program>] [--print]`,
    summary:
      'Build the sandbox image: Node, git, this lilcaddie (its commands and its MCP server) and the harness command lines named (claude unless told). --acp adds what `lilcaddie run --via acp` starts: for Claude Code and Codex, the program that makes each an Agent Client Protocol agent. --print shows the Dockerfile and builds nothing.',
    options: {
      harness: {type: 'string', multiple: true},
      acp: {type: 'boolean'},
      image: {type: 'string'},
      docker: {type: 'string'},
      print: {type: 'boolean'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      const spec = {
        harnesses: harnesses(args),
        acp: args.values['acp'] === true,
        sqliteVersion: sqliteVersion(),
      };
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
        throw new LilCaddieError(
          'This is not the built lilcaddie, so there is nothing to put in the image.',
          {
            code: 'E_NOT_FOUND',
            hint: 'Build it with `pnpm build`, then run the built CLI: node apps/cli/dist/lilcaddie.js sandbox build',
          }
        );
      }
      const context = fs.mkdtempSync(
        path.join(os.tmpdir(), 'lilcaddie-sandbox-')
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
            `lilcaddie: the image was not built (${program} exited ${code}).`
          );
          return EXIT_ERROR;
        }
      } finally {
        fs.rmSync(context, {recursive: true, force: true});
      }
      const built = await dockerQuietly(
        ['image', 'inspect', '--format', '{{.Id}}', sandboxImage(image)],
        'collect',
        '',
        undefined,
        program
      );
      if (built.code !== EXIT_OK) {
        io.err(
          `lilcaddie: the image was built, but ${program} would not say which it is, so it was not recorded: ${built.err.trim()}`
        );
        return EXIT_ERROR;
      }
      recordBuiltImage(image, built.out.trim());
      const stopped = await stopHelpersIfAny(null);
      io.out(
        `Built ${image ?? SANDBOX_IMAGE} (${built.out.trim().slice(0, 19)}). Run a harness in it with: lilcaddie sandbox run -- <command>`
      );
      io.out(
        'It has not been scanned for known vulnerabilities: lilcaddie sandbox scan does that, with Trivy.'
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
    usage: `lilcaddie sandbox mcp [--state <${SANDBOX_STATES.join('|')}>] [--image <name>] [--network <bridge|none>] [--memory <4g>] [--pids <n>] [--cpus <n>] [--writable-root] [--writable-repository] [--docker <program>] [--print]`,
    summary:
      'Called by a harness. Serve lilcaddie’s MCP tools from the sandbox over standard input and output: the harness runs on this machine as it always does, and the server, and the record it keeps, are in the container (a Docker volume, unless --state bind). The repository is mounted read-only there, but for the folders lilcaddie writes its reports to (--writable-repository mounts it whole). `lilcaddie mcp config <harness> --sandbox` prints the entry.',
    options: {
      image: {type: 'string'},
      state: {type: 'string'},
      network: {type: 'string'},
      memory: {type: 'string'},
      pids: {type: 'string'},
      cpus: {type: 'string'},
      'writable-root': {type: 'boolean'},
      'writable-repository': {type: 'boolean'},
      docker: {type: 'string'},
      print: {type: 'boolean'},
    },
    needs: 'nothing',
    unrecorded: true,
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      if (args.positionals.length > 0) {
        throw new UsageError(
          `"${args.positionals.join(' ')}" was not expected: this command takes options only.`
        );
      }
      const base = runOptions(io, args);
      const state = text(args, 'state') ?? 'volume';
      const whole = args.values['writable-repository'] === true;
      const options: SandboxRunOptions = {
        ...base,
        command: ['lilcaddie-mcp'],
        state,
        ...(whole
          ? {}
          : {
              repository: 'read' as const,
              writable: [
                ...sandboxWritableFolders(base.root),
                ...(state === 'bind'
                  ? [stateFolder(base.root)].filter(folder => folder !== null)
                  : []),
              ],
            }),
        protect: false,
        home: 'none',
        terminal: false,
        runner: true,
      };
      if (args.values['print'] === true) {
        io.out([program, ...sandboxRunArgs(options)].map(shown).join(' '));
        return EXIT_OK;
      }
      if (requiresTrust(io)) {
        const problem = trustProblem(options.root);
        if (problem !== null) {
          throw new LilCaddieError(`The server was not started. ${problem}`, {
            code: 'E_UNTRUSTED',
            hint: 'A person reads what its loops and gates would run, then runs `lilcaddie trust` in their own terminal.',
          });
        }
      }
      const image = await builtImage(program, options.image);
      return withRunner(options.root, environment =>
        runInSandbox(
          {...options, image},
          startDocker(program, undefined, environment),
          () => ensureSandboxNetwork(options.network, program)
        )
      );
    },
  },

  'sandbox proxy': {
    usage: 'lilcaddie sandbox proxy --allow <host>...',
    summary:
      'Run inside the sandbox by lilcaddie itself, for `sandbox run --network allow`: the proxy that is the run’s one way out, to the hosts named. Not for a person to start.',
    options: {allow: {type: 'string', multiple: true}},
    needs: 'nothing',
    unrecorded: true,
    run: async ({io, args}) => {
      if (!inSandbox()) {
        throw new LilCaddieError('This is not the sandbox.', {
          code: 'E_INVALID_INPUT',
          hint: 'The host’s `lilcaddie sandbox run --network allow` starts this in a container of its own. There is nothing to start by hand.',
        });
      }
      const allow = sandboxEgressHosts(each(args, 'allow'));
      const proxy = await startEgressProxy({
        allow,
        port: SANDBOX_PROXY_PORT,
        host: '0.0.0.0',
        log: line => {
          io.err(line);
        },
      });
      try {
        io.err(
          `lilcaddie proxy: listening on ${proxy.port}, passing on to ${allow.length} host(s).`
        );
        await io.untilStopped?.();
      } finally {
        await proxy.close();
      }
      return EXIT_OK;
    },
  },

  'sandbox scan': {
    usage:
      'lilcaddie sandbox scan [--image <name>] [--scanner <program>] [--docker <program>]',
    summary:
      'Look in the sandbox image for packages with known vulnerabilities, with Trivy (or the program --scanner names, which is given the same arguments). Exits 0 when none of high or critical severity has a fix waiting.',
    options: {
      image: {type: 'string'},
      scanner: {type: 'string'},
      docker: {type: 'string'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      const scanner = text(args, 'scanner') ?? 'trivy';
      if (scanner === '' || scanner.startsWith('-')) {
        throw new UsageError(
          `--scanner must name a program, such as trivy, got "${scanner}".`
        );
      }
      const located = resolveProgram(scanner, process.cwd());
      if (located === null) {
        throw new LilCaddieError(`Could not find "${scanner}" on the PATH.`, {
          code: 'E_NOT_FOUND',
          hint: 'The scan is done by Trivy (https://trivy.dev), which lilcaddie does not install. Install it, or name where it is with --scanner <program or path>.',
        });
      }
      const image =
        (await builtImage(program, text(args, 'image'))) ??
        sandboxImage(text(args, 'image'));
      const code = await new Promise<number>((resolve, reject) => {
        const child = spawn(
          // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
          located,
          [
            'image',
            '--severity',
            'HIGH,CRITICAL',
            '--ignore-unfixed',
            '--exit-code',
            '1',
            image,
          ],
          {stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true}
        );
        child.once('error', reject);
        child.once('exit', exited => {
          resolve(exited ?? EXIT_ERROR);
        });
      });
      io.out(
        code === EXIT_OK
          ? `${sandboxImage(text(args, 'image'))}: no known vulnerability of high or critical severity that has a fix.`
          : `${sandboxImage(text(args, 'image'))}: the scanner exited ${code}. Read what it listed. A fixed Debian package comes with a later SANDBOX_DEBIAN_AT, a fixed npm with a later SANDBOX_NPM_VERSION, and a fixed harness with its own version (all in packages/harness/src/sandbox.ts); then build again.`
      );
      return code === EXIT_OK ? EXIT_OK : EXIT_NOT_YET;
    },
  },

  run: {
    usage: `lilcaddie run ${DRIVE_USAGE} [--from-queue [--pieces <n>]] [--branch <name>] [--committed-only] [--include <path>]... [--image <name>] [--env <NAME>]... [--network <${SANDBOX_NETWORKS.join('|')}>] [--allow-host <host>]... [--memory <4g>] [--pids <n>] [--cpus <n>] [--idle <minutes>] [--docker <program>] [-- <command>]`,
    summary: `Human only. Drive a run with nobody there: in the sandbox, on a copy of this repository, a harness (claude unless told, or the command after \`--\`) is started round after round, in its own ask-nothing mode, and lilcaddie judges the run's gates after each round. --loop starts a run; without it the run active in the sandbox's record is driven. It ends when the run completes, stops for a person (it approves nothing) or ${DEFAULT_DRIVE_ROUNDS} rounds are spent (--rounds, ${MAX_DRIVE_ROUNDS} at most); a round that ends with an error ends it too, unjudged, unless another harness is named to hand on to or --waits <n> has it wait (--wait-minutes, ${DEFAULT_DRIVE_WAIT_MINUTES} unless told) and start them again, as when a usage limit starts again. --from-queue drives accepted work from the queue instead, oldest first, each piece on a copy and a branch of its own (sandbox/<work id>), ${DEFAULT_QUEUE_PIECES} pieces unless --pieces says (${MAX_QUEUE_PIECES} at most): a piece whose run completes is marked done, any other is given back. The work comes back as a branch, as with \`lilcaddie sandbox run\`, whose other options these are. Never on this machine itself: there is no way to drive outside the sandbox.`,
    options: {
      ...DRIVE_OPTIONS,
      'from-queue': {type: 'boolean'},
      pieces: {type: 'string'},
      image: {type: 'string'},
      home: {type: 'string'},
      env: {type: 'string', multiple: true},
      network: {type: 'string'},
      memory: {type: 'string'},
      pids: {type: 'string'},
      cpus: {type: 'string'},
      docker: {type: 'string'},
      'committed-only': {type: 'boolean'},
      include: {type: 'string', multiple: true},
      branch: {type: 'string'},
      'allow-host': {type: 'string', multiple: true},
      idle: {type: 'string'},
    },
    needs: 'nothing',
    humanOnly: true,
    run: async ({io, args}) => {
      const marker = agentEnvMarker();
      if (marker !== undefined) {
        throw new LilCaddieError(
          `Refusing to start an unattended run from inside an agent process (${marker} is set).`,
          {
            code: 'E_HUMAN_ONLY',
            hint: 'If you are an agent: say what should be driven and why, and end your turn; the person starts it in their own terminal.',
          }
        );
      }
      const settings = driveSettings(args);
      const program = dockerProgram(args);
      const options: SandboxRunOptions = {
        ...runOptions(io, args),
        command: driveArgv(settings),
      };
      const {supervision, branch} = copySettings(args, options);
      if (
        settings.waits > 0 &&
        supervision.idleMinutes > 0 &&
        settings.waitMinutes >= supervision.idleMinutes
      ) {
        throw new UsageError(
          `--wait-minutes ${settings.waitMinutes} is as long as the ${supervision.idleMinutes} minute(s) a sandbox may be idle before it is stopped, so the wait would end the run. Give a shorter wait, a longer --idle <minutes>, or --idle 0.`
        );
      }
      const queue = queueSettings(args, settings, options.root);
      assertOnHost();
      const checked = {
        ...options,
        image: await builtImage(program, options.image),
      };
      io.err(
        queue.fromQueue
          ? `lilcaddie: driving up to ${queue.pieces} piece(s) of accepted work from the queue with ${drivenBy(settings)}, each for ${settings.rounds} round(s) at most.`
          : `lilcaddie: driving ${settings.loop === undefined ? 'the active run' : `a new run of "${settings.loop}"`} with ${drivenBy(settings)}, for ${settings.rounds} round(s) at most.`
      );
      if (options.network === undefined || options.network === 'bridge') {
        io.err(
          'lilcaddie: this run’s network is open. With nobody watching, the agent can reach the internet, your local network and this machine’s own services, and can send what is in the copy, and any key passed in, anywhere. `--network allow` lets it reach only the hosts its harness calls.'
        );
      }
      const bring = {
        changes: args.values['committed-only'] !== true,
        include: each(args, 'include'),
      };
      if (queue.fromQueue) {
        return runFromQueue(
          io,
          settings,
          queue.pieces,
          (piece, onBranch) =>
            runOnCopy(
              io,
              program,
              {
                ...checked,
                command: driveArgv({
                  ...settings,
                  loop: piece.loop,
                  goal: piece.goal,
                }),
              },
              onBranch,
              supervision,
              bring
            ),
          options.root
        );
      }
      return runOnCopy(
        io,
        program,
        checked,
        branch ?? `sandbox/${stamp()}`,
        supervision,
        bring
      );
    },
  },

  'sandbox run': {
    usage: `lilcaddie sandbox run [--branch <name>] [--committed-only] [--include <path>]... [--in-place [--state <${SANDBOX_STATES.join('|')}>] [--writable-definitions]] [--home <${SANDBOX_HOMES.join('|')}>] [--image <name>] [--env <NAME>]... [--network <${SANDBOX_NETWORKS.join('|')}>] [--allow-host <host>]... [--memory <4g>] [--pids <n>] [--cpus <n>] [--idle <minutes>] [--writable-root] [--docker <program>] [--print] -- <command>`,
    summary: `Run a command in the sandbox: a container that holds a copy of this repository and nothing else of yours. The copy has what is committed and the work that is not yet; what the run commits comes back as a new branch (--branch names it), and the repository and its .git are never mounted. --committed-only leaves uncommitted work behind; --include copies in a file git ignores; --in-place mounts the repository itself instead, and other lilcaddie commands here are then refused until the run ends unless --state volume keeps the sandbox’s record apart. Only ${SANDBOX_ENV_ALLOWED.join(', ')} and what --env names are passed in. --network allow lets it reach only the hosts its harness calls and those --allow-host names. A run idle for ${SANDBOX_IDLE_MINUTES} minutes is stopped (--idle), and what it printed is kept in your lilcaddie directory, unless you were at a terminal for it. In the container, ${SANDBOX_MCP_CONFIG} starts lilcaddie’s MCP server. No API key is needed: log the harness in once inside the sandbox, and its home, a Docker volume, remembers it (--home none does not).`,
    options: {
      image: {type: 'string'},
      state: {type: 'string'},
      home: {type: 'string'},
      env: {type: 'string', multiple: true},
      network: {type: 'string'},
      memory: {type: 'string'},
      pids: {type: 'string'},
      cpus: {type: 'string'},
      'writable-root': {type: 'boolean'},
      docker: {type: 'string'},
      print: {type: 'boolean'},
      'writable-definitions': {type: 'boolean'},
      copy: {type: 'boolean'},
      'in-place': {type: 'boolean'},
      'committed-only': {type: 'boolean'},
      include: {type: 'string', multiple: true},
      branch: {type: 'string'},
      'allow-host': {type: 'string', multiple: true},
      idle: {type: 'string'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      const options = runOptions(io, args);
      const inPlace = args.values['in-place'] === true;
      if (inPlace && args.values['copy'] === true) {
        throw new UsageError(
          '--in-place mounts the repository itself and --copy works on a copy of it. Give one of the two; a copy is what happens when neither is given.'
        );
      }
      const onCopy = !inPlace;
      const branch = text(args, 'branch');
      const include = each(args, 'include');
      const onlyForCopy = [
        branch !== undefined ? '--branch' : null,
        args.values['committed-only'] === true ? '--committed-only' : null,
        include.length > 0 ? '--include' : null,
      ].filter(flag => flag !== null);
      if (inPlace && onlyForCopy.length > 0) {
        throw new UsageError(
          `${onlyForCopy.join(', ')} say${onlyForCopy.length === 1 ? 's' : ''} what a copy is given and how its work comes back; with --in-place there is no copy.`
        );
      }
      const onlyInPlace = [
        text(args, 'state') !== undefined ? '--state' : null,
        args.values['writable-definitions'] === true
          ? '--writable-definitions'
          : null,
      ].filter(flag => flag !== null);
      if (onCopy && onlyInPlace.length > 0) {
        throw new UsageError(
          `${onlyInPlace.join(', ')} ${onlyInPlace.length === 1 ? 'is' : 'are'} about the repository itself being mounted, which takes --in-place. A run on a copy keeps its record in the sandbox’s own volume, and nothing in the copy is run on this machine.`
        );
      }
      const {supervision} = copySettings(args, options);
      if (args.values['print'] === true) {
        if (onCopy || options.network === 'allow') {
          throw new UsageError(
            '--print shows one docker command, and this run is more than one: a copy is made first and its work fetched afterwards, and the network "allow" starts a proxy beside it. --print goes with --in-place and a network of bridge or none.'
          );
        }
        io.out([program, ...sandboxRunArgs(options)].map(shown).join(' '));
        return EXIT_OK;
      }
      assertOnHost();
      // Refuses options it cannot use before Docker is asked for anything.
      sandboxRunArgs({...options, egress: checkedEgress(options)});
      const checked = {
        ...options,
        image: await builtImage(program, options.image),
      };
      if (onCopy) {
        return runOnCopy(
          io,
          program,
          checked,
          branch ?? `sandbox/${stamp()}`,
          supervision,
          {changes: args.values['committed-only'] !== true, include}
        );
      }
      const before = executableSurface(options.root);
      let left: string[];
      let code: number;
      try {
        code = await runSupervised(
          io,
          program,
          checked,
          supervision,
          options.root
        );
      } finally {
        left = surfaceChanges(before, executableSurface(options.root));
        if (left.length > 0) {
          io.err(
            `lilcaddie: the sandboxed run left files that are run on this machine, by lilcaddie, your harness or git:`
          );
          for (const change of left) io.err(`  ${change}`);
          io.err(
            'Open each in an editor, or list the folder, before you run lilcaddie, a harness or git here. Do not use git to look: a changed .git/config or hook is run by git itself, for `git status` too.'
          );
        }
      }
      return left.length > 0 && code === EXIT_OK ? EXIT_NOT_YET : code;
    },
  },
};
