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
  MAX_QUEUE_AT_ONCE,
  MAX_QUEUE_PIECES,
  advanceBranch,
  branchHead,
  copyRepository,
  driveQueue,
  findProjectRoot,
  isBranchName,
  keysDirectory,
  openProject,
  parseBundle,
  queueAtOnce,
  queuePieces,
  takeBranch,
  type Engine,
  type QueueDriven,
  type QueueDrive,
  type QueuePiece,
  type QueueOutcome,
  type QueueResult,
  type RepositoryCopy,
  type RunBundle,
  type TakenBranch,
  startCommandRunner,
  TRUST_HINT,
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
  forgetKeptRun,
  isKeptStatus,
  keptRun,
  keptRuns,
  lockKeptRun,
  noteKeptRun,
  type KeptRun,
  type SandboxRun,
  executableSurface,
  isHostRunPath,
  runInSandbox,
  sandboxCopyDirectory,
  sandboxSnapshotCommand,
  sandboxBundleArgs,
  sandboxHasNoRun,
  sandboxRunOf,
  sandboxRunStateVolume,
  sandboxWaiting,
  sandboxWaitingArgs,
  SANDBOX_NETWORK,
  SANDBOX_IDLE_MINUTES,
  SANDBOX_PROXY_PORT,
  idleWatch,
  keepSandboxBundle,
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
  removeTree,
  MARKS,
  resolveProgram,
  isHarnessId,
  isIdOf,
  parseId,
  type HarnessId,
  type RunId,
  type WorkId,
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

export interface SignalHold {
  readonly came: () => boolean;
  readonly release: () => void;
}

/**
 * Keeps this process running through the signals named, so that what it started is tidied and brought back
 * instead of being left half done. Says whether one came.
 */
export function holdSignals(signals: readonly NodeJS.Signals[]): SignalHold {
  let came = false;
  const note = (): void => {
    came = true;
  };
  for (const signal of signals) process.on(signal, note);
  return {
    came: () => came,
    release: () => {
      for (const signal of signals) process.off(signal, note);
    },
  };
}

const INTERRUPT: readonly NodeJS.Signals[] = ['SIGINT'];
const CLOSING_SIGNALS: readonly NodeJS.Signals[] = ['SIGTERM', 'SIGHUP'];

/** Removes a run's copy, and says so where it could not be removed: never throws, so that it cannot hide how the run went. */
function removeCopy(io: Pick<CliIo, 'err'>, directory: string): void {
  const why = removeTree(directory);
  if (why !== null) {
    io.err(
      `lilcaddie: the copy at ${directory} could not be removed (${firstLine(why, 300)}). Nothing more is needed from it: delete it yourself.`
    );
  }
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

/**
 * A command that lilcaddie sends to a repository's sandbox always waits for a
 * person's agreement, whoever typed it: it is sent only from this machine,
 * and what the container sends back is run here.
 */
const SENT_COMMAND_NEEDS_TRUST = true;

async function withRunner<T>(
  root: string,
  requireTrust: boolean,
  work: (environment: NodeJS.ProcessEnv, address: string) => Promise<T>
): Promise<T> {
  const runner = await startCommandRunner(root, {requireTrust});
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
  record: string,
  tag = stamp().toLowerCase(),
  onRan?: () => void
): Promise<number> {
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
      return await runInSandbox(
        named,
        async dockerArgs => {
          const code = await startDocker(program)(dockerArgs);
          onRan?.();
          return code;
        },
        () => ensureSandboxNetwork(options.network, program)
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

function sayTaken(
  io: CliIo,
  copy: RepositoryCopy,
  taken: TakenBranch,
  advanced = false
): void {
  const base = copy.start.slice(0, 12);
  io.err(
    `lilcaddie: the run’s work is on ${advanced ? `the branch ${taken.branch}, which it went on from` : `the new branch ${taken.branch}`}: ${taken.commits} ${advanced ? 'more ' : ''}commit(s), ${taken.files.length}${taken.more ? ' or more' : ''} file(s) changed. Nothing else here was changed: not your files, your branch or your git settings.`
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

interface CopyRecord {
  /** The run keeps a record of its own, and not the repository's in the sandbox. */
  readonly own: boolean;
  /** Tells apart runs one command starts together. */
  readonly label?: string | undefined;
  /** The piece of work the run does, where it was taken from the queue. */
  readonly work?: WorkId | undefined;
  /** A run that stopped on a record of its own and is driven on, from the commit its branch is at. */
  readonly kept?: {readonly run: KeptRun; readonly head: string} | undefined;
}

export interface CopyRun {
  readonly code: number;
  /** The run's record, where it had one of its own and it was brought back. */
  readonly bundle: RunBundle | null;
  /** The run, where it has not ended and its record is kept for a person. */
  readonly kept: RunId | null;
}

const SHARED_RECORD: CopyRecord = {own: false};

export interface OwnRecordLeft {
  readonly bundle: RunBundle | null;
  /** The run, where it has not ended: its record is kept. */
  readonly waits: SandboxRun | null;
  /** The record is gone: nothing was written to it, or its run ended and its bundle is kept. */
  readonly removed: boolean;
}

const OWN_RECORD_ASKS = 3;
const OWN_RECORD_ASK_WAIT_MS = 1_000;

/** Asks a run's own record where its run stands, again where Docker did not answer: a run that waits is only noted once this is known. */
async function askOwnRecord(
  quietly: (dockerArgs: readonly string[]) => Promise<DockerEnded>,
  onCopy: SandboxRunOptions,
  wait: (ms: number) => Promise<unknown>
): Promise<DockerEnded> {
  let asked = await quietly(sandboxWaitingArgs(onCopy));
  for (
    let again = 1;
    again < OWN_RECORD_ASKS && asked.code !== EXIT_OK;
    again++
  ) {
    await wait(OWN_RECORD_ASK_WAIT_MS);
    asked = await quietly(sandboxWaitingArgs(onCopy));
  }
  return asked;
}

/** Brings back the bundle of a run that had a record of its own, and removes the record once the run has ended. */
export async function takeOwnRecord(
  io: Pick<CliIo, 'err'>,
  quietly: (dockerArgs: readonly string[]) => Promise<DockerEnded>,
  onCopy: SandboxRunOptions,
  root: string,
  volume: string,
  wait: (ms: number) => Promise<unknown> = sleep
): Promise<OwnRecordLeft> {
  let bundle: RunBundle | null = null;
  let run: SandboxRun | null = null;
  let empty = false;
  let unread = false;
  try {
    const asked = await askOwnRecord(quietly, onCopy, wait);
    unread = asked.code !== EXIT_OK;
    run = asked.code === EXIT_OK ? sandboxRunOf(asked.out) : null;
    empty =
      asked.code === EXIT_OK &&
      (asked.out.trim() === '' || sandboxHasNoRun(asked.out));
    if (empty && asked.out.trim() !== '') {
      io.err(
        'lilcaddie: no run was started on this run’s own record, so the record is removed, with any note written to it.'
      );
    }
    if (asked.code !== EXIT_OK) {
      io.err(
        `lilcaddie: the run’s own record could not be asked where its run stands: ${firstLine(asked.err.trim() || `exit ${asked.code}`, 300)}`
      );
    }
    if (run !== null) {
      const exported = await quietly(sandboxBundleArgs(onCopy, run.id));
      if (exported.code !== EXIT_OK) {
        throw new LilCaddieError(
          `the sandbox could not write it (${firstLine(exported.err.trim() || `exit ${exported.code}`, 300)})`,
          {
            code: 'E_NOT_FOUND',
            hint: 'The run’s record is still in its Docker volume.',
          }
        );
      }
      const read = parseBundle(exported.out);
      const file = keepSandboxBundle(root, run.id, exported.out);
      bundle = read;
      io.err(
        `lilcaddie: the record of run ${read.run.id} (${read.run.status}, ${read.events.length} event(s)) is kept in ${file}. \`lilcaddie bundle verify\` checks it.`
      );
    }
    for (const line of asked.code === EXIT_OK
      ? sandboxWaiting(asked.out)
      : []) {
      io.err(
        `lilcaddie: in the sandbox, ${line}${/[.!?]$/.test(line) ? '' : '.'}`
      );
    }
  } catch (error) {
    io.err(
      `lilcaddie: the run’s record was not brought back: ${errorChain(error)}`
    );
  }
  const waits = run !== null && isKeptStatus(run.status) ? run : null;
  if (empty || (bundle !== null && waits === null)) {
    const removed = await quietly(['volume', 'rm', volume]).catch(() => null);
    if (removed?.code !== EXIT_OK) {
      io.err(
        `lilcaddie: the run’s own record, the Docker volume ${volume}, could not be removed. \`lilcaddie sandbox clear\` removes it once it is old.`
      );
    }
    return {bundle, waits: null, removed: removed?.code === EXIT_OK};
  }
  if (waits === null) {
    io.err(
      unread
        ? `lilcaddie: this run had a record of its own, and that record is kept, in the Docker volume ${volume}: it could not be read after ${OWN_RECORD_ASKS} tries. If its run waits for you, it is not listed by \`lilcaddie sandbox kept\` and no command here answers it; what it wrote is on its branch. \`lilcaddie sandbox clear\` removes the record once it is old.`
        : `lilcaddie: this run had a record of its own, and that record is kept, in the Docker volume ${volume}. \`lilcaddie sandbox clear\` removes it once it is old.`
    );
  }
  return {bundle, waits, removed: false};
}

/** Notes that a run's own record is kept, and says how the person reads it, answers it and has it driven on. */
function keepRun(
  io: Pick<CliIo, 'err'>,
  root: string,
  waits: SandboxRun,
  where: {
    readonly tag: string;
    readonly branch: string;
    readonly work: WorkId | null;
  }
): void {
  noteKeptRun(root, {
    run: waits.id,
    loop: waits.loop,
    status: waits.status,
    reason: waits.reason,
    tag: where.tag,
    branch: where.branch,
    work: where.work,
    at: nowIso(),
  });
  io.err(
    `lilcaddie: run ${waits.id} has not ended, and it has a record of its own, which is kept. It is not this repository’s record, so each command names the run:`
  );
  io.err(`  Read it:    lilcaddie status --kept ${waits.id}`);
  if (waits.status === 'active') {
    io.err(`  Go on:      lilcaddie run --kept ${waits.id}`);
  } else {
    io.err(
      `  Answer it:  lilcaddie ${waits.status === 'paused' ? 'resume' : 'approve'} --kept ${waits.id}, then lilcaddie run --kept ${waits.id}`
    );
  }
  io.err(`  End it:     lilcaddie abort --kept ${waits.id}`);
  io.err(
    `  Its work is on the branch ${where.branch}, which is what an approval is of and what it goes on from.`
  );
}

/** Records on this machine that a run done on a record of its own was shown, where the record is kept here. */
export function importOwnRecord(
  io: Pick<CliIo, 'err' | 'trustsDefinitions'>,
  root: string,
  bundle: RunBundle,
  work: WorkId | null = null
): void {
  if (readSandboxSetting(root) !== null) {
    io.err(
      'lilcaddie: this repository keeps its record in the sandbox, so the run was not noted in it. Its bundle is kept, above.'
    );
    return;
  }
  try {
    let sending = '';
    const session = openProject(root, {
      actor: `cli:${whoami()}`,
      requireTrust: io.trustsDefinitions !== true,
    });
    try {
      if (work !== null && bundle.run.status === 'completed') {
        tellOfWork(io, session.engine, work, bundle);
        return;
      }
      session.engine.importBundle(bundle, {ownRecord: true});
      sending = ownRecordSending(session.engine, bundle);
    } finally {
      session.close();
    }
    io.err(
      `lilcaddie: run ${bundle.run.id} is noted in this repository’s record, as run.imported.${sending}`
    );
  } catch (error) {
    io.err(
      `lilcaddie: run ${bundle.run.id} was not noted in this repository’s record: ${errorChain(error)}`
    );
  }
}

/** What to add to a message about a run taken in on a record of its own: that its record waits, where it does. */
function ownRecordSending(engine: Engine, bundle: RunBundle): string {
  const waits = engine
    .sentRecords()
    .some(record => record.run === bundle.run.id && record.state === 'waiting');
  return waits
    ? ' Its record waits to be sent, at the next send: when a run changes, or with lilcaddie clubhouse send.'
    : '';
}

/** Marks a kept run's work done where its record proves it, and otherwise notes the run and says what the person is to do. */
function tellOfWork(
  io: Pick<CliIo, 'err'>,
  engine: Engine,
  work: WorkId,
  bundle: RunBundle
): void {
  let taken: ReturnType<Engine['takeDrivenBundle']>;
  try {
    taken = engine.takeDrivenBundle(
      work,
      bundle,
      'Driven in the sandbox on a record of its own; its run completed after a person answered it.'
    );
  } catch (error) {
    engine.importBundle(bundle, {ownRecord: true});
    io.err(
      `lilcaddie: run ${bundle.run.id} is noted in this repository’s record, as run.imported, and ${work} was not marked done on it: ${errorChain(error)}${ownRecordSending(engine, bundle)}`
    );
    return;
  }
  if (taken.item !== null) {
    io.err(
      `lilcaddie: run ${bundle.run.id} is noted in this repository’s record, and ${work} is marked done on it.${ownRecordSending(engine, bundle)}`
    );
    return;
  }
  io.err(
    `lilcaddie: run ${bundle.run.id} is noted in this repository’s record, as run.imported. It reports that it completed, but nobody enrolled signed its record, so ${work} is not marked done on it: look at what it left, and mark it done with lilcaddie work done ${work}, or the queue will drive it again.${ownRecordSending(engine, bundle)}`
  );
}

function warnOfOpenNetwork(
  io: Pick<CliIo, 'err'>,
  options: Pick<SandboxRunOptions, 'network'>
): void {
  if (options.network === undefined || options.network === 'bridge') {
    io.err(
      'lilcaddie: this run’s network is open. With nobody watching, the agent can reach the internet, your local network and this machine’s own services, and can send what is in the copy, and any key passed in, anywhere. `--network allow` lets it reach only the hosts its harness calls.'
    );
  }
}

/** Notes a kept run that was driven on and has ended. Its piece of work is marked done only where the run's work came back too. */
export function settleDrivenOn(
  io: Pick<CliIo, 'err' | 'trustsDefinitions'>,
  root: string,
  went: CopyRun,
  work: WorkId | null
): void {
  if (went.bundle === null || went.kept !== null) return;
  const back = went.code === EXIT_OK;
  importOwnRecord(io, root, went.bundle, back ? work : null);
  if (!back && work !== null && went.bundle.run.status === 'completed') {
    io.err(
      `lilcaddie: ${work} is not marked done: the run completed, and its driving did not end well or its work was not brought back. Once its work is on a branch, close it yourself: lilcaddie work done ${work}`
    );
  }
}

/** Refuses, before anything is started, a branch name the repository already has: a run's work comes back as a new branch. */
export function assertBranchFree(root: string, branch: string): void {
  if (branchHead(root, branch) === null) return;
  throw new LilCaddieError(
    `Nothing was started: there is already a branch called ${branch}, and the run’s work comes back as a new one.`,
    {
      code: 'E_INVALID_INPUT',
      hint: 'Name another with --branch, or delete that one first.',
    }
  );
}

const MAX_BRANCHES_BESIDE = 9;

export function bringBack(
  root: string,
  copy: RepositoryCopy,
  branch: string,
  onto: boolean
): TakenBranch | null {
  if (!onto) return takeBranch(root, copy, branch);
  try {
    return advanceBranch(root, copy, branch);
  } catch (error) {
    for (let beside = 2; beside <= MAX_BRANCHES_BESIDE; beside++) {
      const name = `${branch}-${beside}`;
      if (branchHead(root, name) === null) return takeBranch(root, copy, name);
    }
    throw error;
  }
}

// A kept run always has a branch, so that there is a commit to approve and to go on from: one is made at the commit it started from where it committed nothing.
export function branchKeptWith(
  root: string,
  copy: RepositoryCopy,
  branch: string,
  taken: TakenBranch | null,
  onto: boolean
): string {
  if (taken !== null) return taken.branch;
  if (onto) return branch;
  const made = takeBranch(root, copy, branch, {always: true});
  if (made === null) {
    throw new LilCaddieError('there is no branch to keep it with.', {
      code: 'E_INVARIANT',
      hint: `This is a fault in lilcaddie, not in what you typed. Make the branch yourself, at the commit the run started from: git branch ${branch} ${copy.start}`,
    });
  }
  return made.branch;
}

/**
 * Runs on a copy, with an interrupt held from the copying to the end: Ctrl-C stops the container, and what the run
 * wrote is still brought back and the copy removed.
 */
async function runOnCopy(
  io: CliIo,
  program: string,
  options: SandboxRunOptions,
  branch: string,
  supervision: Supervision,
  bring: {readonly changes: boolean; readonly include: readonly string[]},
  record: CopyRecord = SHARED_RECORD
): Promise<CopyRun> {
  const hold = holdSignals(INTERRUPT);
  try {
    return await runOnCopyHeld(
      io,
      program,
      options,
      branch,
      supervision,
      bring,
      record
    );
  } finally {
    hold.release();
  }
}

async function runOnCopyHeld(
  io: CliIo,
  program: string,
  options: SandboxRunOptions,
  branch: string,
  supervision: Supervision,
  bring: {readonly changes: boolean; readonly include: readonly string[]},
  record: CopyRecord
): Promise<CopyRun> {
  const {root} = options;
  const {kept} = record;
  const tag =
    record.label === undefined ? stamp() : `${record.label}-${stamp()}`;
  const ownRecord =
    kept !== undefined
      ? kept.run.tag
      : record.own
        ? tag.toLowerCase()
        : undefined;
  const directory = sandboxCopyDirectory(root, tag);
  const onCopy: SandboxRunOptions = {
    ...options,
    root: directory,
    state: 'volume',
    recordOf: root,
    ownRecord,
    protect: false,
  };
  sandboxRunArgs({
    ...onCopy,
    root,
    egress: checkedEgress(options),
  });
  if (kept === undefined) assertBranchFree(root, branch);
  const copy = copyRepository(
    root,
    directory,
    kept === undefined ? bring : {at: kept.head, include: bring.include}
  );
  io.err(
    kept === undefined
      ? `lilcaddie: working on a copy of this repository (commit ${copy.base.slice(0, 12)}${copy.carried ? `, and the ${copy.uncommitted} file(s) of work not yet committed` : ''}), in ${directory}. This repository and its .git are not in the sandbox; the work comes back as a branch. --in-place mounts the repository itself.`
      : `lilcaddie: run ${kept.run.run} goes on, on a copy of its branch ${kept.run.branch} (commit ${copy.base.slice(0, 12)}), in ${directory}, with the record it stopped on. This repository and its .git are not in the sandbox; the work comes back on that branch.`
  );
  if (!copy.identified) {
    io.err(
      'lilcaddie: git has no name and email for you here, so the copy has none and a commit made in the sandbox will fail. Set them (git config --global user.name, user.email); what a run leaves uncommitted still comes back, committed by lilcaddie.'
    );
  }
  if (kept === undefined && copy.uncommitted > 0 && !copy.carried) {
    io.err(
      `lilcaddie: ${copy.uncommitted} file(s) here differ from that commit, and the copy does not have those changes.`
    );
  }
  io.err(
    copy.included.length > 0
      ? `lilcaddie: copied in as they are, and in the sandbox for the run to read: ${copy.included.join(', ')}. Nothing else git ignores is there.`
      : 'lilcaddie: nothing git ignores is in the copy (installed dependencies, a .env). --include <path> copies one in; dependencies are usually better installed there by the run.'
  );
  if (ownRecord !== undefined && kept === undefined) {
    io.err(
      'lilcaddie: this run has a record of its own, which starts empty: it is shown no notes or decisions from earlier sessions, and other runs of this repository can go beside it.'
    );
  }
  let code: number;
  let held = false;
  let bundle: RunBundle | null = null;
  let waiting: RunId | null = null;
  const container = {ran: false};
  try {
    code = await runSupervised(
      io,
      program,
      onCopy,
      supervision,
      root,
      tag.toLowerCase(),
      () => {
        container.ran = true;
      }
    );
  } finally {
    const closing = holdSignals(CLOSING_SIGNALS);
    try {
      if (!container.ran) {
        // The container never ran, so the copy holds nothing a run wrote and there is nothing to bring back.
        io.err('lilcaddie: nothing was started, so the copy is removed.');
        removeCopy(io, directory);
        if (ownRecord !== undefined && kept === undefined) {
          await dockerQuietly(
            ['volume', 'rm', sandboxRunStateVolume(root, ownRecord)],
            'collect',
            '',
            undefined,
            program
          ).catch(() => {
            // Docker could not be asked, or made no record: there is none to remove.
          });
        }
      } else {
        let taken: TakenBranch | null = null;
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
            held = true;
            io.err(
              `lilcaddie: what the run left uncommitted could not be committed${tidied.err.trim() === '' ? '.' : `: ${tidied.err.trim()}`}`
            );
          }
          taken = bringBack(root, copy, branch, kept !== undefined);
          if (taken === null) {
            io.err(
              kept === undefined
                ? 'lilcaddie: the run committed nothing, so there is no branch to read.'
                : `lilcaddie: the run committed nothing more, so the branch ${branch} is where it was.`
            );
          } else {
            sayTaken(
              io,
              copy,
              taken,
              kept !== undefined && taken.branch === branch
            );
          }
        } catch (error) {
          held = true;
          io.err(
            `lilcaddie: the run’s work was not brought back: ${errorChain(error)}`
          );
        }
        if (ownRecord === undefined) {
          await sayWaiting(io, () =>
            dockerQuietly(
              sandboxWaitingArgs(onCopy),
              'collect',
              '',
              undefined,
              program
            )
          );
        } else {
          const left = await takeOwnRecord(
            io,
            dockerArgs =>
              dockerQuietly(dockerArgs, 'collect', '', undefined, program),
            onCopy,
            root,
            sandboxRunStateVolume(root, ownRecord)
          );
          bundle = left.bundle;
          if (left.waits !== null) {
            try {
              const on = branchKeptWith(
                root,
                copy,
                branch,
                taken,
                kept !== undefined
              );
              keepRun(io, root, left.waits, {
                tag: ownRecord,
                branch: on,
                work: record.work ?? kept?.run.work ?? null,
              });
              waiting = left.waits.id;
            } catch (error) {
              held = true;
              io.err(
                `lilcaddie: run ${left.waits.id} waits on a record of its own, in the Docker volume ${sandboxRunStateVolume(root, ownRecord)}, and could not be noted as kept, so nothing here can answer it: ${errorChain(error)}`
              );
            }
          } else if (kept !== undefined && left.removed) {
            forgetKeptRun(root, kept.run.run);
          }
        }
        if (held) {
          io.err(
            `lilcaddie: the copy is kept at ${directory}. Open it in an editor; do not run git in it, which would run whatever its .git names.`
          );
        } else {
          removeCopy(io, directory);
        }
      }
    } finally {
      closing.release();
    }
  }
  return {
    code: held && code === EXIT_OK ? EXIT_ERROR : code,
    bundle,
    kept: waiting,
  };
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
  'no-room':
    'as many pieces of work are claimed as may be at once (work.maxClaimed in .lilcaddie/config.json), so it was not taken',
  problem: 'it was not taken',
  taken: 'someone else holds it, so it was not taken',
  unproven:
    'its run reports that it completed, but nobody enrolled signed its record, so it is back in the queue: look at its branch and mark it done with lilcaddie work done',
  waits:
    'a run of it has stopped on a record of its own and waits for you (lilcaddie sandbox kept), so it was not taken again',
};

export function queueResultLine(result: QueueResult): string {
  const mark = result.outcome === 'done' ? MARKS.pass : MARKS.none;
  if (result.outcome === 'waits' && result.branch !== null) {
    return `${mark} ${result.id}: its run stopped on a record of its own and waits for you (lilcaddie sandbox kept). Its work is on the branch ${result.branch}.`;
  }
  const problem =
    result.problem === undefined
      ? ''
      : ` ${result.problem}${/[.!?]$/.test(result.problem) ? '' : '.'}`;
  return `${mark} ${result.id}: ${QUEUE_SAID[result.outcome]}.${problem}${result.branch === null || result.outcome === 'taken' ? '' : ` Its branch, if it committed anything: ${result.branch}.`}`;
}

function queueSettings(
  args: Parsed,
  settings: DriveSettings,
  root: string
): {
  readonly fromQueue: boolean;
  readonly pieces: number;
  readonly atOnce: number;
} {
  const fromQueue = args.values['from-queue'] === true;
  const asked = whole(args, 'pieces');
  const askedAtOnce = whole(args, 'at-once');
  if (!fromQueue) {
    if (asked !== undefined) {
      throw new UsageError(
        '--pieces says how many pieces of work to take from the queue, and goes with --from-queue.'
      );
    }
    if (askedAtOnce !== undefined) {
      throw new UsageError(
        '--at-once says how many pieces of work from the queue are driven at the same time, and goes with --from-queue.'
      );
    }
    return {fromQueue, pieces: 0, atOnce: 1};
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
  const atOnce = queueAtOnce(askedAtOnce);
  if (readSandboxSetting(root) !== null) {
    throw new LilCaddieError(
      'Nothing was started: this repository keeps its record, and so its queue, in the sandbox, and --from-queue writes the queue on this machine.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Drive one piece by its loop and goal: lilcaddie run --loop <name> --goal <text>.',
      }
    );
  }
  return {fromQueue, pieces, atOnce};
}

async function runFromQueue(
  io: CliIo,
  settings: DriveSettings,
  asked: {readonly pieces: number; readonly atOnce: number},
  drivePiece: (piece: QueuePiece) => Promise<QueueDriven>,
  root: string
): Promise<number> {
  const hold = holdSignals(INTERRUPT);
  let queue: QueueDrive;
  try {
    queue = await driveQueue({
      pieces: asked.pieces,
      atOnce: asked.atOnce,
      loop: settings.loop,
      // Named for this process, so that two of these commands do not take each other's claims for their own.
      by: `lilcaddie run --from-queue (${process.pid}, ${stamp()})`,
      stopped: hold.came,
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
      drive: drivePiece,
      waitsOn: id => keptRuns(root).find(kept => kept.work === id)?.run ?? null,
      hasBranch: name => branchHead(root, name) !== null,
      onTake: piece => {
        io.err(
          `lilcaddie: took ${piece.id} from the queue (${piece.loop}): ${firstLine(piece.goal, 200)}`
        );
      },
      onResult: result => {
        io.out(queueResultLine(result));
      },
    });
  } finally {
    hold.release();
  }
  if (hold.came()) {
    io.err(
      'lilcaddie: interrupted, so no more pieces were taken from the queue.'
    );
  }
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
  return withRunner(request.root, SENT_COMMAND_NEEDS_TRUST, environment =>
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
    // Not JSON, so it names no transcript to read usage from.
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
  return withRunner(
    request.root,
    SENT_COMMAND_NEEDS_TRUST,
    async (_environment, runner) => {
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
    }
  );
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
    // Docker could not be asked: no helper is known to have been stopped.
    return 0;
  }
}

export type AskDockerQuietly = (
  dockerArgs: readonly string[]
) => Promise<DockerEnded>;

export type RecordThere =
  | {readonly there: true}
  | {readonly there: false; readonly gone: boolean; readonly said: string};

const NO_SUCH_VOLUME = /no such volume/i;

/** Whether Docker has this record, asked of the volume itself: `gone` only where Docker says there is no such volume. */
export async function recordThere(
  quietly: AskDockerQuietly,
  volume: string
): Promise<RecordThere> {
  const asked = await quietly([
    'volume',
    'inspect',
    '--format',
    '{{.Name}}',
    volume,
  ]);
  if (asked.code === EXIT_OK) return {there: true};
  return {
    there: false,
    gone: NO_SUCH_VOLUME.test(asked.err),
    said: firstLine(asked.err.trim() || `exit ${asked.code}`, 300),
  };
}

/** A kept run that can be answered or driven on now: its record is there, nothing has it open, and its branch is there. */
export async function keptToAnswer(
  root: string,
  run: RunId,
  quietly: AskDockerQuietly
): Promise<{readonly kept: KeptRun; readonly head: string}> {
  const kept = keptRun(root, run);
  const there = await recordThere(quietly, kept.volume);
  if (!there.there) {
    const {gone} = there;
    if (gone) forgetKeptRun(root, run);
    throw new LilCaddieError(
      gone
        ? `The record of run ${run} is gone: the Docker volume ${kept.volume} was removed. It is no longer listed as kept.`
        : `Docker could not be asked for the record of run ${run}: ${there.said}`,
      {
        code: 'E_NOT_FOUND',
        hint: gone
          ? `What the run wrote is still on the branch ${kept.branch}, and its record as it last stood is in the bundle kept for it.`
          : 'Start Docker and run this again.',
      }
    );
  }
  const using = await quietly([
    'ps',
    '--quiet',
    '--filter',
    `volume=${kept.volume}`,
  ]);
  if (using.code !== EXIT_OK || using.out.trim() !== '') {
    throw new LilCaddieError(
      `Run ${run} is being driven or answered now: a container has its record open.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A record has one writer at a time. Wait for that to end; `lilcaddie sandbox kept` says when nothing has it open.',
      }
    );
  }
  const head = branchHead(root, kept.branch);
  if (head === null) {
    throw new LilCaddieError(
      `The branch ${kept.branch}, which holds what run ${run} wrote, is not in this repository any more.`,
      {
        code: 'E_NOT_FOUND',
        hint: `An approval is of that branch, and the run goes on from it. Put it back (git branch ${kept.branch} <commit>), or remove the run’s record with: lilcaddie sandbox clear --kept`,
      }
    );
  }
  return {kept, head};
}

/** Runs one of a person's commands on a kept run's own record, with a copy of the run's branch as the files it is about. */
async function answerKeptRun(
  request: SandboxRequest,
  asked: NonNullable<SandboxRequest['kept']>
): Promise<number> {
  const release = lockKeptRun(request.root, asked.run);
  try {
    return await answerHeldRun(request, asked);
  } finally {
    release();
  }
}

async function answerHeldRun(
  request: SandboxRequest,
  asked: NonNullable<SandboxRequest['kept']>
): Promise<number> {
  const io: Pick<CliIo, 'err'> = {
    err: line => {
      process.stderr.write(`${line}\n`);
    },
  };
  const {root} = request;
  const {kept, head} = await keptToAnswer(root, asked.run, dockerArgs =>
    dockerQuietly(dockerArgs, 'collect')
  );
  const image = await builtImage('docker', request.image);
  const directory = sandboxCopyDirectory(root, `kept-${stamp()}`);
  copyRepository(root, directory, {at: head});
  try {
    const of: SandboxRunOptions = {
      root: directory,
      image,
      command: ['lilcaddie', ...request.argv],
      recordOf: root,
      ownRecord: kept.tag,
    };
    io.err(
      `lilcaddie: run ${kept.run} of "${kept.loop}" is on a record of its own. The files it is read with, and that an approval is of, are its branch ${kept.branch} at commit ${head.slice(0, 12)}. Read what it wrote: git log -p ${kept.branch}`
    );
    const keys = keysDirectory();
    const code = await runInSandbox(
      {
        ...of,
        state: 'volume',
        home: 'none',
        network: 'none',
        repository: 'read',
        modelKeys: false,
        protect: false,
        ...(request.human === true ? {human: true, actor: whoami()} : {}),
        ...(request.keys === true && fs.existsSync(keys) ? {keys} : {}),
        interactive: true,
        terminal:
          request.input === undefined &&
          process.stdin.isTTY &&
          process.stdout.isTTY,
      },
      startDocker('docker', request.input)
    );
    if (asked.settles) {
      const left = await takeOwnRecord(
        io,
        dockerArgs => dockerQuietly(dockerArgs, 'collect'),
        of,
        root,
        kept.volume
      );
      if (left.waits !== null) {
        noteKeptRun(root, {
          run: kept.run,
          loop: kept.loop,
          status: left.waits.status,
          reason: left.waits.reason,
          tag: kept.tag,
          branch: kept.branch,
          work: kept.work,
          at: kept.at,
        });
        if (left.waits.status === 'active') {
          io.err(
            `lilcaddie: run ${kept.run} is active again. Have it driven on with: lilcaddie run --kept ${kept.run}`
          );
        }
      } else if (left.removed) {
        forgetKeptRun(root, kept.run);
        if (left.bundle !== null) importOwnRecord(io, root, left.bundle);
        io.err(
          `lilcaddie: run ${kept.run} has ended, so its own record was removed. What it wrote stays on the branch ${kept.branch}.`
        );
      }
    }
    return code;
  } finally {
    removeCopy(io, directory);
  }
}

export async function runLilCaddieInSandbox(
  request: SandboxRequest
): Promise<number> {
  if (request.kept !== undefined) return answerKeptRun(request, request.kept);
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
    return withRunner(request.root, SENT_COMMAND_NEEDS_TRUST, environment =>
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
            hint: TRUST_HINT,
          });
        }
      }
      const image = await builtImage(program, options.image);
      return withRunner(options.root, requiresTrust(io), environment =>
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
    usage: `lilcaddie run ${DRIVE_USAGE} [--from-queue [--pieces <n>] [--at-once <n>]] [--own-record] [--kept <run-id>] [--branch <name>] [--committed-only] [--include <path>]... [--image <name>] [--env <NAME>]... [--network <${SANDBOX_NETWORKS.join('|')}>] [--allow-host <host>]... [--memory <4g>] [--pids <n>] [--cpus <n>] [--idle <minutes>] [--docker <program>] [-- <command>]`,
    summary: `Human only. Drive a run with nobody there: in the sandbox, on a copy of this repository, a harness (claude unless told, or the command after \`--\`) is started round after round, in its own ask-nothing mode, and lilcaddie judges the run's gates after each round. --loop starts a run; without it the run active in the sandbox's record is driven. It ends when the run completes, stops for a person (it approves nothing) or ${DEFAULT_DRIVE_ROUNDS} rounds are spent (--rounds, ${MAX_DRIVE_ROUNDS} at most); a round that ends with an error ends it too, unjudged, unless another harness is named to hand on to or --waits <n> has it wait (--wait-minutes, ${DEFAULT_DRIVE_WAIT_MINUTES} unless told) and start them again, as when a usage limit starts again. --from-queue drives accepted work from the queue instead, oldest first, each piece on a copy and a branch of its own (sandbox/<work id>), ${DEFAULT_QUEUE_PIECES} pieces unless --pieces says (${MAX_QUEUE_PIECES} at most): a piece whose run completes is marked done, any other is given back. --at-once <n> drives that many pieces at the same time (${MAX_QUEUE_AT_ONCE} at most), each in a container of its own. --own-record, which --at-once above 1 implies, gives a run a new, empty record of its own in place of the repository’s in the sandbox, so that other runs can go beside it: it is shown no notes from earlier sessions, its record comes back as a bundle, and one that stops for a person is kept, and read and answered with --kept on \`status\`, \`approve\`, \`reject\`, \`resume\`, \`repin\` and \`abort\` (\`lilcaddie sandbox kept\` lists them). --kept <run-id> drives such a run on once it is active again, on a copy of the branch its work is on and with the record it stopped on. The work comes back as a branch, as with \`lilcaddie sandbox run\`, whose other options these are. Never on this machine itself: there is no way to drive outside the sandbox.`,
    options: {
      ...DRIVE_OPTIONS,
      'from-queue': {type: 'boolean'},
      pieces: {type: 'string'},
      'at-once': {type: 'string'},
      'own-record': {type: 'boolean'},
      kept: {type: 'string'},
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
      const askedOwnRecord = args.values['own-record'] === true;
      const keptId = text(args, 'kept');
      if (keptId !== undefined) {
        if (!isIdOf('run', keptId)) {
          throw new UsageError(
            `"${keptId}" is not a run id. \`lilcaddie sandbox kept\` lists the runs kept on records of their own.`
          );
        }
        if (
          settings.loop !== undefined ||
          settings.goal !== undefined ||
          queue.fromQueue ||
          askedOwnRecord ||
          branch !== undefined ||
          args.values['committed-only'] === true
        ) {
          throw new UsageError(
            '--kept drives on a run that already has its loop, its goal, its record and its branch. Leave out --loop, --goal, --from-queue, --own-record, --branch and --committed-only.'
          );
        }
        assertOnHost();
        const keptRunId = parseId('run', keptId);
        const release = lockKeptRun(options.root, keptRunId);
        try {
          const target = await keptToAnswer(
            options.root,
            keptRunId,
            dockerArgs =>
              dockerQuietly(dockerArgs, 'collect', '', undefined, program)
          );
          warnOfOpenNetwork(io, options);
          io.err(
            `lilcaddie: driving run ${target.kept.run} of "${target.kept.loop}" on with ${drivenBy(settings)}, for ${settings.rounds} round(s) at most.`
          );
          const went = await runOnCopy(
            io,
            program,
            {...options, image: await builtImage(program, options.image)},
            target.kept.branch,
            supervision,
            {changes: false, include: each(args, 'include')},
            {own: true, kept: {run: target.kept, head: target.head}}
          );
          settleDrivenOn(io, options.root, went, target.kept.work);
          return went.code;
        } finally {
          release();
        }
      }
      if (askedOwnRecord && !queue.fromQueue && settings.loop === undefined) {
        throw new UsageError(
          '--own-record gives the run a new, empty record, and an empty record has no active run to drive. Name the loop to start a run of: --loop <name> --goal <text>.'
        );
      }
      const ownRecord = askedOwnRecord || queue.atOnce > 1;
      assertOnHost();
      const checked = {
        ...options,
        image: await builtImage(program, options.image),
      };
      io.err(
        queue.fromQueue
          ? `lilcaddie: driving up to ${queue.pieces} piece(s) of accepted work from the queue with ${drivenBy(settings)}, each for ${settings.rounds} round(s) at most${queue.atOnce > 1 ? `, ${queue.atOnce} at once, each in a container of its own with the memory, processes and processors one run may use` : ''}.`
          : `lilcaddie: driving ${settings.loop === undefined ? 'the active run' : `a new run of "${settings.loop}"`} with ${drivenBy(settings)}, for ${settings.rounds} round(s) at most.`
      );
      warnOfOpenNetwork(io, options);
      const bring = {
        changes: args.values['committed-only'] !== true,
        include: each(args, 'include'),
      };
      if (queue.fromQueue) {
        return runFromQueue(
          io,
          settings,
          queue,
          async piece => {
            const pieceIo: CliIo =
              queue.atOnce > 1
                ? {
                    ...io,
                    err: line => {
                      io.err(`[${piece.id}] ${line}`);
                    },
                  }
                : io;
            const ran = await runOnCopy(
              pieceIo,
              program,
              {
                ...checked,
                command: driveArgv({
                  ...settings,
                  loop: piece.loop,
                  goal: piece.goal,
                }),
              },
              piece.branch,
              supervision,
              bring,
              {
                own: ownRecord,
                label: ownRecord ? piece.id : undefined,
                work: piece.id,
              }
            );
            if (
              ran.bundle !== null &&
              ran.code !== EXIT_OK &&
              ran.kept === null
            ) {
              importOwnRecord(pieceIo, options.root, ran.bundle);
            }
            return {
              completed: ran.code === EXIT_OK,
              bundle: ran.bundle,
              kept: ran.kept,
            };
          },
          options.root
        );
      }
      const ran = await runOnCopy(
        io,
        program,
        checked,
        branch ?? `sandbox/${stamp()}`,
        supervision,
        bring,
        {own: ownRecord}
      );
      if (ran.bundle !== null && ran.kept === null) {
        importOwnRecord(io, options.root, ran.bundle);
      }
      return ran.code;
    },
  },

  'sandbox run': {
    usage: `lilcaddie sandbox run [--branch <name>] [--committed-only] [--include <path>]... [--own-record] [--in-place [--state <${SANDBOX_STATES.join('|')}>] [--writable-definitions]] [--home <${SANDBOX_HOMES.join('|')}>] [--image <name>] [--env <NAME>]... [--network <${SANDBOX_NETWORKS.join('|')}>] [--allow-host <host>]... [--memory <4g>] [--pids <n>] [--cpus <n>] [--idle <minutes>] [--writable-root] [--docker <program>] [--print] -- <command>`,
    summary: `Run a command in the sandbox: a container that holds a copy of this repository and nothing else of yours. The copy has what is committed and the work that is not yet; what the run commits comes back as a new branch (--branch names it), and the repository and its .git are never mounted. --committed-only leaves uncommitted work behind; --include copies in a file git ignores; --own-record gives the run a new, empty record of its own, so that another run of this repository can go beside it; --in-place mounts the repository itself instead, and other lilcaddie commands here are then refused until the run ends unless --state volume keeps the sandbox’s record apart. Only ${SANDBOX_ENV_ALLOWED.join(', ')} and what --env names are passed in. --network allow lets it reach only the hosts its harness calls and those --allow-host names. A run idle for ${SANDBOX_IDLE_MINUTES} minutes is stopped (--idle), and what it printed is kept in your lilcaddie directory, unless you were at a terminal for it. In the container, ${SANDBOX_MCP_CONFIG} starts lilcaddie’s MCP server. No API key is needed: log the harness in once inside the sandbox, and its home, a Docker volume, remembers it (--home none does not).`,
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
      'own-record': {type: 'boolean'},
      branch: {type: 'string'},
      'allow-host': {type: 'string', multiple: true},
      idle: {type: 'string'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      const options = runOptions(io, args);
      const ownRecord = args.values['own-record'] === true;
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
        ownRecord ? '--own-record' : null,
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
        const ran = await runOnCopy(
          io,
          program,
          checked,
          branch ?? `sandbox/${stamp()}`,
          supervision,
          {changes: args.values['committed-only'] !== true, include},
          {own: ownRecord}
        );
        if (ran.bundle !== null && ran.kept === null) {
          importOwnRecord(io, options.root, ran.bundle);
        }
        return ran.code;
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
