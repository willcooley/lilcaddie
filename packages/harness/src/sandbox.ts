/**
 * The sandbox: a container an agent harness runs in, so that permissive
 * harness flags have somewhere safe to be used.
 *
 * WHAT IS INSIDE: Node, git, looprig (its command line and its MCP server)
 * and the chosen harness CLIs, and the repository, bind-mounted read-write
 * at `/workspace`. Nothing else of the
 * host: not the home directory, so not the person's signing key, their
 * harness logins or their SSH keys, and no environment variable that is not
 * on the allow-list. The container's own home is a Docker volume, so a
 * harness logged in there once stays logged in; no API key is needed.
 *
 * WHAT THE AGENT CANNOT WRITE: the files the host runs afterwards. Loop
 * definitions, custom gates, the harnesses' hook and MCP settings, and
 * git's configuration and hooks are mounted read-only for a harness run
 * in the sandbox ({@link SANDBOX_PROTECTED_PATHS}), and what such a run
 * created among them is reported when it ends.
 *
 * WHAT IT DOES NOT DO: it does not make everything the agent leaves in the
 * repository safe. The agent's own work is run on the host by design: a
 * gate's command (`npm test`) runs the tests and scripts it wrote. A
 * protected file that did not exist can be created. And a repository that
 * holds looprig itself (a clone of looprig) gives the agent the program too.
 *
 * WHERE THE RECORD IS KEPT: by default in the repository's own store, which
 * the host is then kept out of while the container runs. With `state:
 * 'volume'` it is kept in a Docker volume instead, one per repository: the
 * sandbox then has a store of its own, which nothing on the host opens, and
 * the repository's store is left alone.
 *
 * This module builds the image's files and the `docker` arguments. It starts
 * nothing itself: the caller passes what runs `docker`.
 *
 * FAILURE DIRECTION: closed. An option that could weaken the container (an
 * image name that reads as an option, a looprig variable passed in, a store
 * outside the mount) is refused before anything is started.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {claimStoreForSandbox, resolveStoreFile} from '@looprig/core';
import {
  ENV,
  LooprigError,
  PROJECT_DIR,
  envFlag,
  errorChain,
  isInside,
  nowIso,
  readEnv,
  sha256,
  stripBom,
  userDirectory,
  type HarnessId,
} from '@looprig/shared';

/** The image `sandbox build` makes and `sandbox run` starts, unless told otherwise. */
export const SANDBOX_IMAGE = 'looprig-sandbox:local';
/** Where the repository is mounted in the container. */
export const SANDBOX_WORKDIR = '/workspace';
/** Where the image keeps looprig. */
const SANDBOX_LOOPRIG_DIR = '/opt/looprig';
/**
 * An MCP configuration, in the image, that starts looprig's server there. A
 * repository's own `.mcp.json` names a path on the host, which the container
 * does not have; a harness is pointed at this file instead.
 */
export const SANDBOX_MCP_CONFIG = `${SANDBOX_LOOPRIG_DIR}/mcp.json`;
/** The home directory in the container. */
const SANDBOX_HOME_DIR = '/home/agent';
/**
 * The Docker volume that is the sandbox's home directory, in every
 * repository: where a harness keeps the login made inside the sandbox, so
 * that it is made once. It holds nothing of the host's.
 */
export const SANDBOX_HOME_VOLUME = 'looprig-sandbox-home';
/**
 * Whether the sandbox's home is kept: `volume`, in
 * {@link SANDBOX_HOME_VOLUME}; or `none`, gone when the container exits.
 */
export const SANDBOX_HOMES = ['volume', 'none'] as const;
export type SandboxHome = (typeof SANDBOX_HOMES)[number];
/** Where a person's signing keys are mounted, for a command that signs. */
const SANDBOX_KEYS_DIR = '/looprig-keys';
/** The port the helper's hook server listens on, inside the container. */
export const SANDBOX_HELPER_PORT = 4860;
/** The label on a repository's helper container, by which all are found. */
export const SANDBOX_HELPER_LABEL = 'looprig.sandbox=helper';
/** Where a sandbox that keeps its own record keeps it. */
export const SANDBOX_STATE_DIR = '/looprig-state';

/**
 * Where a sandboxed run's record is kept: `bind`, the repository's own
 * store; or `volume`, a Docker volume only the sandbox opens.
 */
export const SANDBOX_STATES = ['bind', 'volume'] as const;
export type SandboxState = (typeof SANDBOX_STATES)[number];

/**
 * The base image: Debian, so `better-sqlite3`'s glibc binary is used. Named
 * by its digest as well as its tag, so that the image built next month is
 * built on the same bytes as the one built today; the tag is there for a
 * person to read. Move it deliberately: `docker buildx imagetools inspect
 * node:22-bookworm-slim` prints the current digest.
 */
export const SANDBOX_BASE_IMAGE =
  'node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb';

/**
 * The environment variables passed into the container when they are set on
 * the host: the keys and tokens the harness CLIs read. Nothing else crosses.
 * None is needed: a harness can be logged in inside the sandbox instead,
 * and the sandbox's home remembers it ({@link SANDBOX_HOME_VOLUME}).
 */
export const SANDBOX_ENV_ALLOWED: readonly string[] = [
  'ANTHROPIC_API_KEY',
  // A long-lived Claude Code login, made with `claude setup-token`.
  'CLAUDE_CODE_OAUTH_TOKEN',
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENROUTER_API_KEY',
];

/** The npm package that installs each harness's command line. */
export const SANDBOX_HARNESS_PACKAGES: Readonly<Record<HarnessId, string>> = {
  claude: '@anthropic-ai/claude-code',
  codex: '@openai/codex',
  gemini: '@google/gemini-cli',
  opencode: 'opencode-ai',
};

/**
 * The version of each harness the image holds: the newest that was at
 * least a week old on {@link SANDBOX_RESOLVED_BEFORE}, the same wait this
 * repository puts on its own dependencies, because most malicious releases
 * are found and withdrawn within days. An image is what an agent is given
 * a shell in; what goes into it is chosen, not whatever was newest on the
 * day it happened to be built. To move one: change it and the date here
 * together, and build.
 */
export const SANDBOX_HARNESS_VERSIONS: Readonly<Record<HarnessId, string>> = {
  claude: '2.1.330',
  codex: '0.171.0',
  gemini: '0.70.0',
  opencode: '1.19.6',
};

/**
 * No package published on or after this instant goes into the image: not a
 * harness, and not anything a harness depends on. npm resolves every
 * dependency as the registry stood then (`--before`), so two builds of the
 * same looprig install the same versions throughout.
 */
export const SANDBOX_RESOLVED_BEFORE = '2026-11-22T00:00:00.000Z';

/**
 * The files in a repository that are run on the person's machine: by
 * looprig, by a harness, or by git. An agent that could write them in the
 * sandbox would be choosing what runs outside it afterwards, which is the
 * one thing a sandbox is for preventing.
 *
 *   looprig   loop definitions (a gate's command), custom gates (code looprig
 *             imports), the policy and invariants, the routes, who may
 *             approve, and whether the repository is sandboxed at all
 *   harness   the settings that hold hooks and MCP servers, each of which
 *             names a command the harness starts
 *   git       its configuration, which can name programs git runs for any
 *             command, and its hooks
 *
 * Paths are relative to the repository root, with forward slashes. A
 * directory stands for everything under it.
 */
export const SANDBOX_PROTECTED_PATHS: readonly string[] = [
  `${PROJECT_DIR}/loops`,
  `${PROJECT_DIR}/gates`,
  `${PROJECT_DIR}/artifacts`,
  `${PROJECT_DIR}/config.json`,
  `${PROJECT_DIR}/orchestrator.json`,
  `${PROJECT_DIR}/approvers.json`,
  `${PROJECT_DIR}/sandbox.json`,
  // What `looprig sync` copies into each harness, and its record of them.
  `${PROJECT_DIR}/skills`,
  `${PROJECT_DIR}/commands`,
  `${PROJECT_DIR}/sync.lock.json`,
  // Each harness's own folder, whole: its settings name commands the
  // harness starts on this machine, and its skills, commands and agents are
  // what the next session here is told. Whole, and not file by file: a file
  // mounted read-only inside a writable folder is got round by renaming the
  // folder and making another, which a folder at the root cannot be.
  '.claude',
  '.codex',
  '.gemini',
  '.opencode',
  '.cursor',
  // An editor's tasks and settings, and hooks kept in the tree.
  '.vscode',
  '.husky',
  '.mcp.json',
  'opencode.json',
  'opencode.jsonc',
  'agents.toml',
  // What every later session in this repository reads as its instructions.
  'CLAUDE.md',
  'AGENTS.md',
  'GEMINI.md',
  // What tells git to run a filter, or where a submodule comes from.
  '.gitattributes',
  '.gitmodules',
  '.envrc',
  '.git/config',
  '.git/config.worktree',
  '.git/hooks',
  '.git/info',
];

/**
 * Folders that hold protected paths and must themselves stay writable: git
 * writes its locks and objects in one, and looprig its record and reports
 * in the other. A file mounted read-only inside one of them is got round by
 * renaming the folder and making another in its place, and no mount stops
 * that. So what cannot be prevented is found out: each is known by the
 * file system's own number for it, and a run that ends with another folder
 * under the same name has replaced it. See {@link executableSurface}.
 */
const SANDBOX_WATCHED_FOLDERS: readonly string[] = ['.git', PROJECT_DIR];

/** How a watched folder's own identity is named among the surface's paths. */
const folderItself = (relative: string): string =>
  `${relative} (the folder itself)`;

/** Files hashed under one protected directory before the rest are left out. */
const MAX_SURFACE_FILES = 2_000;

/** What is at `file`: a file, a directory, or nothing that can be mounted. */
function kindOf(file: string): 'file' | 'directory' | null {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() ? 'file' : stat.isDirectory() ? 'directory' : null;
  } catch {
    // Absent, or not readable: there is nothing here to protect or to hash.
    return null;
  }
}

/**
 * The `docker` arguments that mount every protected path that exists
 * read-only, over the repository's own read-write mount. The kernel then
 * refuses a write to one, a file created in one, and a rename or removal
 * that would replace one, whoever in the container asks.
 *
 * A path that does not exist cannot be mounted, so a file an agent creates
 * where there was none (a first `.claude/settings.json`) is not prevented:
 * {@link surfaceChanges} is what reports it.
 */
function protectedMounts(root: string): string[] {
  return SANDBOX_PROTECTED_PATHS.filter(relative => {
    const file = path.join(root, relative);
    if (kindOf(file) === null) return false;
    // Docker mounts what a link points at. A repository that ships one of
    // these paths as a link to `~/.ssh`, or an agent that left one behind
    // in an earlier run, would have that directory mounted into a
    // container that has the network.
    if (!isInside(root, file)) {
      throw invalid(
        `${file} is a link, or lies behind one, that leads out of the repository, so it is not mounted into the sandbox.`,
        'Look at where it points and remove it: nothing looprig or a harness writes there is a link. If you did not put it there, treat the repository as tampered with.'
      );
    }
    return true;
  }).flatMap(relative => [
    '--mount',
    `type=bind,source=${path.join(root, relative)},target=${SANDBOX_WORKDIR}/${relative},readonly`,
  ]);
}

/**
 * A fingerprint of each protected path that exists in the repository at
 * `root`: the hash of a file, or of every file under a directory with its
 * name. Take one before a sandboxed run and one after, and
 * {@link surfaceChanges} says what the run left for the host to execute.
 */
export function executableSurface(root: string): ReadonlyMap<string, string> {
  const surface = new Map<string, string>();
  for (const relative of SANDBOX_PROTECTED_PATHS) {
    const file = path.join(root, relative);
    const kind = kindOf(file);
    if (kind === null) continue;
    try {
      if (kind === 'file') {
        surface.set(relative, sha256(fs.readFileSync(file)));
        continue;
      }
      const entries = fs
        .readdirSync(file, {recursive: true, withFileTypes: true})
        // A link counts too, by where it points: one left among the hooks
        // is run as what it leads to.
        .filter(entry => entry.isFile() || entry.isSymbolicLink())
        .map(entry => ({
          at: path.join(entry.parentPath, entry.name),
          link: entry.isSymbolicLink(),
        }))
        .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      if (entries.length > MAX_SURFACE_FILES) {
        // More than is hashed: said to be so, and never taken for the same.
        surface.set(
          relative,
          `too many files to vouch for (${entries.length})`
        );
        continue;
      }
      surface.set(
        relative,
        sha256(
          entries
            .map(
              entry =>
                `${path.relative(file, entry.at).split(path.sep).join('/')}\0${
                  entry.link
                    ? `link to ${fs.readlinkSync(entry.at)}`
                    : sha256(fs.readFileSync(entry.at))
                }`
            )
            .join('\n')
        )
      );
    } catch (error) {
      // What cannot be read cannot be vouched for: it counts as changed.
      surface.set(relative, `unreadable: ${errorChain(error)}`);
    }
  }
  for (const relative of SANDBOX_WATCHED_FOLDERS) {
    try {
      const stat = fs.lstatSync(path.join(root, relative), {bigint: true});
      if (!stat.isDirectory()) continue;
      surface.set(folderItself(relative), `${stat.dev}:${stat.ino}`);
    } catch {
      // Not there: there is no folder to have been replaced.
    }
  }
  return surface;
}

/**
 * What differs between two fingerprints of the executable surface, as lines
 * a person can read: each path that was created, changed or removed.
 */
export function surfaceChanges(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>
): string[] {
  const changes: string[] = [];
  for (const relative of SANDBOX_PROTECTED_PATHS) {
    const was = before.get(relative);
    const is = after.get(relative);
    if (was === is) continue;
    changes.push(
      `${relative} (${was === undefined ? 'created' : is === undefined ? 'removed' : 'changed'})`
    );
  }
  for (const relative of SANDBOX_WATCHED_FOLDERS) {
    const was = before.get(folderItself(relative));
    const is = after.get(folderItself(relative));
    // Made during the run where there was none is ordinary (`git init`);
    // another folder under the same name is not.
    if (was === undefined || was === is) continue;
    changes.push(
      `${relative} (${is === undefined ? 'removed' : 'replaced by another folder of the same name: nothing in it is as it was mounted, whatever it now holds'})`
    );
  }
  return changes;
}

export const SANDBOX_NETWORKS = ['bridge', 'none'] as const;
export type SandboxNetwork = (typeof SANDBOX_NETWORKS)[number];

const DEFAULT_MEMORY = '4g';
const DEFAULT_PIDS = 512;
const MIN_PIDS = 16;

/** A Docker image reference; never something `docker` could read as an option. */
const IMAGE_NAME = /^[a-z0-9][a-z0-9._/:@-]*$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** A whole number of bytes, or one with Docker's `k`, `m` or `g` suffix. */
const MEMORY_SIZE = /^[1-9]\d*[bkmg]?$/i;
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

function invalid(message: string, hint: string): LooprigError {
  return new LooprigError(message, {code: 'E_INVALID_INPUT', hint});
}

/** An image name `docker` will take as one, or a refusal. */
export function sandboxImage(name: string | undefined): string {
  const image = name ?? SANDBOX_IMAGE;
  if (!IMAGE_NAME.test(image)) {
    throw invalid(
      `"${image}" is not an image name.`,
      `Use lowercase letters, digits and . _ / : - only, such as ${SANDBOX_IMAGE}.`
    );
  }
  return image;
}

/** What goes into the image. */
export interface SandboxImageSpec {
  /** Harness command lines to install. None is allowed: looprig alone. */
  readonly harnesses: readonly HarnessId[];
  /** The exact `better-sqlite3` this looprig runs with. */
  readonly sqliteVersion: string;
}

/**
 * The Dockerfile of the sandbox image. It expects a build context holding
 * `looprig/`, as {@link writeSandboxContext} lays it out.
 *
 * The harness packages are installed at the versions looprig names
 * ({@link SANDBOX_HARNESS_VERSIONS}), with their dependencies as the registry
 * stood on {@link SANDBOX_RESOLVED_BEFORE}, on a base image named by digest.
 * They may run their own install scripts; that happens inside the build,
 * not on the host.
 */
export function sandboxDockerfile(spec: SandboxImageSpec): string {
  if (!SEMVER.test(spec.sqliteVersion)) {
    throw invalid(
      `"${spec.sqliteVersion}" is not a version of better-sqlite3.`,
      'Reinstall looprig’s dependencies with `pnpm install`.'
    );
  }
  const packages = [...new Set(spec.harnesses)].map(
    harness =>
      `${SANDBOX_HARNESS_PACKAGES[harness]}@${SANDBOX_HARNESS_VERSIONS[harness]}`
  );
  return [
    `FROM ${SANDBOX_BASE_IMAGE}`,
    '',
    '# git: looprig fingerprints the working tree, and harnesses use it.',
    'RUN apt-get update \\',
    ' && apt-get install -y --no-install-recommends git ca-certificates \\',
    ' && rm -rf /var/lib/apt/lists/*',
    '',
    ...(packages.length === 0
      ? []
      : [
          '# The harnesses, at chosen versions, with nothing newer beneath them.',
          `RUN npm install -g --before=${SANDBOX_RESOLVED_BEFORE} ${packages.join(' ')} && npm cache clean --force`,
          '# A harness that replaced itself with a newer one would undo that.',
          'ENV DISABLE_AUTOUPDATER=1',
        ]),
    '',
    '# looprig: its command line and its MCP server, one bundled file each,',
    '# and the one native module they load.',
    `COPY looprig ${SANDBOX_LOOPRIG_DIR}`,
    `RUN cd ${SANDBOX_LOOPRIG_DIR} \\`,
    ' && npm install --omit=dev --no-audit --no-fund \\',
    ' && npm cache clean --force \\',
    ` && printf '#!/bin/sh\\nexec node ${SANDBOX_LOOPRIG_DIR}/dist/looprig.js "$@"\\n' > /usr/local/bin/looprig \\`,
    ` && printf '#!/bin/sh\\nexec node ${SANDBOX_LOOPRIG_DIR}/dist/looprig-mcp.js "$@"\\n' > /usr/local/bin/looprig-mcp \\`,
    ' && chmod 0755 /usr/local/bin/looprig /usr/local/bin/looprig-mcp',
    '',
    '# The repository is mounted from the host and owned by whoever owns it',
    '# there, which git would otherwise refuse to work in.',
    `RUN git config --system --add safe.directory ${SANDBOX_WORKDIR}`,
    '',
    '# A home any user id can write to: on Linux the container runs as the',
    '# host user, so that files it creates in the repository are theirs.',
    `RUN mkdir -p ${SANDBOX_HOME_DIR} && chmod 1777 ${SANDBOX_HOME_DIR}`,
    '',
    '# Where a volume holding the sandbox’s own record is mounted. A new',
    '# volume takes this directory’s permissions.',
    `RUN mkdir -p ${SANDBOX_STATE_DIR} && chmod 1777 ${SANDBOX_STATE_DIR}`,
    `ENV HOME=${SANDBOX_HOME_DIR}`,
    `ENV ${ENV.sandbox}=1`,
    '',
    'USER node',
    `WORKDIR ${SANDBOX_WORKDIR}`,
    '',
  ].join('\n');
}

/** What {@link writeSandboxContext} needs to know about this looprig. */
export interface SandboxContextSource extends SandboxImageSpec {
  /**
   * The CLI's built `dist` directory: `looprig.js`, `looprig-mcp.js` and
   * what they read.
   */
  readonly cliDist: string;
  /** This looprig's version, which the copy in the image reports. */
  readonly version: string;
}

/**
 * Lays out a Docker build context in `directory`, which must be empty or
 * absent: the Dockerfile, and looprig's bundled CLI with a manifest that
 * names the one module to install beside it.
 *
 * @throws LooprigError `E_NOT_FOUND` when the bundled CLI is not at
 *     `cliDist`, and `E_INVALID_INPUT` for a directory that is not empty.
 */
export function writeSandboxContext(
  directory: string,
  source: SandboxContextSource
): void {
  // Everything is checked before the first file is written.
  const dockerfile = sandboxDockerfile(source);
  for (const bundle of ['looprig.js', 'looprig-mcp.js']) {
    if (!fs.existsSync(path.join(source.cliDist, bundle))) {
      throw new LooprigError(
        `The bundled looprig was not found at ${path.join(source.cliDist, bundle)}.`,
        {
          code: 'E_NOT_FOUND',
          hint: 'Build it with `pnpm build`, then run this again from the built CLI.',
        }
      );
    }
  }
  if (fs.existsSync(directory) && fs.readdirSync(directory).length > 0) {
    throw invalid(
      `${directory} is not empty.`,
      'Give a directory that does not exist yet, or an empty one.'
    );
  }
  const looprig = path.join(directory, 'looprig');
  fs.mkdirSync(looprig, {recursive: true});
  fs.cpSync(source.cliDist, path.join(looprig, 'dist'), {
    recursive: true,
    // Source maps and type declarations are of no use in the image.
    filter: file => !/\.(map|d\.ts)$/.test(file),
  });
  fs.writeFileSync(
    path.join(looprig, 'package.json'),
    `${JSON.stringify(
      {
        name: 'looprig',
        version: source.version,
        private: true,
        type: 'module',
        dependencies: {'better-sqlite3': source.sqliteVersion},
      },
      null,
      2
    )}\n`
  );
  fs.writeFileSync(
    path.join(looprig, path.posix.basename(SANDBOX_MCP_CONFIG)),
    `${JSON.stringify(
      {mcpServers: {looprig: {command: 'looprig-mcp', args: []}}},
      null,
      2
    )}\n`
  );
  fs.writeFileSync(path.join(directory, 'Dockerfile'), dockerfile);
}

/** The `docker` arguments that build the image from a context directory. */
export function sandboxBuildArgs(
  contextDir: string,
  image: string | undefined
): string[] {
  return ['build', '--tag', sandboxImage(image), contextDir];
}

export interface SandboxRunOptions {
  /** The repository root on the host. */
  readonly root: string;
  /** What to run in the container: a program and its arguments. */
  readonly command: readonly string[];
  readonly image?: string | undefined;
  /** Where the record is kept: one of {@link SANDBOX_STATES}; `bind` unless told. */
  readonly state?: string | undefined;
  /** Whether the home is kept: one of {@link SANDBOX_HOMES}; `volume` unless told. */
  readonly home?: string | undefined;
  /** Names of further environment variables to pass in, when set. */
  readonly env?: readonly string[] | undefined;
  readonly network?: string | undefined;
  /** Memory limit, as Docker writes it: `4g`, `512m`. */
  readonly memory?: string | undefined;
  /** The most processes the container may hold. */
  readonly pids?: number | undefined;
  /** Keep standard input open, and give the command a terminal. */
  readonly interactive?: boolean | undefined;
  readonly terminal?: boolean | undefined;
  /**
   * Start the container in the background under this name and leave it
   * running: a repository's helper, which later commands are run inside
   * instead of each starting a container of its own.
   */
  readonly detach?: {readonly name: string} | undefined;
  /**
   * With `detach`: the container serves hooks. Its port is published on
   * this machine's loopback address, at a port Docker chooses, and it is
   * given the secret requests must carry, which `docker` reads from its own
   * environment (`LOOPRIG_HELPER_TOKEN`).
   */
  readonly serve?: boolean | undefined;
  /** Who the command is run for: the name the record gives. */
  readonly actor?: string | undefined;
  /**
   * A port of the container to publish at the same number on this machine's
   * loopback address, and nowhere else: the viewer's.
   */
  readonly publish?: number | undefined;
  /**
   * Send the commands looprig has run (gates, observed runs) to the host's
   * runner, whose address `docker` reads from its own environment
   * (`LOOPRIG_RUNNER`), never from these arguments. Only for looprig's own
   * programs: a harness in the sandbox must never be able to run commands
   * on the host.
   */
  readonly runner?: boolean | undefined;
  /**
   * The command is a person's own, checked on the host: human-only commands
   * are not refused for being in the sandbox.
   */
  readonly human?: boolean | undefined;
  /**
   * The person's signing-key directory on the host, mounted read-only, for
   * a command that signs. Only with `human`, and never in a container that
   * is left running.
   */
  readonly keys?: string | undefined;
  /**
   * Mount the files the host later runs read-only
   * ({@link SANDBOX_PROTECTED_PATHS}). For a container an agent has a
   * shell in. Off unless asked, because looprig's own commands run in a
   * container too, and some of them write those files for a person.
   */
  readonly protect?: boolean | undefined;
  /**
   * The user and group ids to run as, where the host has them (not on
   * Windows). Only tests pass it.
   */
  readonly user?: {readonly uid: number; readonly gid: number} | undefined;
}

/**
 * The names of the variables that cross into the container, in order.
 *
 * @param modelKeys Whether the keys a harness reads are among them. They
 *     are for a container that runs a harness, and for no other: looprig's
 *     own programs (the helper, the MCP server, the viewer, a command that
 *     signs) call no model, some of them stay up for hours with the network
 *     on, and a key they were given would be there for anything that got to
 *     run in them.
 */
function passedEnv(extra: readonly string[], modelKeys: boolean): string[] {
  for (const name of extra) {
    if (!ENV_NAME.test(name)) {
      throw invalid(
        `"${name}" is not the name of an environment variable.`,
        'Pass a name only, such as --env MY_API_KEY. Its value is taken from your environment.'
      );
    }
    // LOOPRIG_SANDBOX_HUMAN and the like would undo what the sandbox is for.
    if (name.toUpperCase().startsWith('LOOPRIG_')) {
      throw invalid(
        `${name} is one of looprig's own variables and is not passed into the sandbox.`,
        'The sandbox sets what looprig needs inside it.'
      );
    }
  }
  return [
    ...new Set([...(modelKeys ? SANDBOX_ENV_ALLOWED : []), ...extra]),
  ].filter(name => readEnv(name) !== undefined);
}

function sandboxHome(home: string | undefined): SandboxHome {
  const found = SANDBOX_HOMES.find(known => known === (home ?? 'volume'));
  if (found === undefined) {
    throw invalid(
      `"${home}" is not a way the sandbox can keep its home directory.`,
      `Use one of: ${SANDBOX_HOMES.join(', ')}. "volume" remembers a harness login made in the sandbox; "none" starts empty every time.`
    );
  }
  return found;
}

function sandboxState(state: string | undefined): SandboxState {
  const found = SANDBOX_STATES.find(known => known === (state ?? 'bind'));
  if (found === undefined) {
    throw invalid(
      `"${state}" is not a place the sandbox can keep its record.`,
      `Use one of: ${SANDBOX_STATES.join(', ')}. "bind" is the repository's own store; "volume" is a Docker volume only the sandbox opens.`
    );
  }
  return found;
}

/**
 * The Docker volume that holds the record of sandboxed runs in the
 * repository at `root`, when they keep one of their own. Named after the
 * repository's path, so each repository has its own and gets it back.
 */
export function sandboxStateVolume(root: string): string {
  return `looprig-state-${repositoryId(root)}`;
}

/** A short name for a repository, the same every time, from its path. */
function repositoryId(root: string): string {
  const resolved = path.resolve(root);
  // Windows and macOS name one directory in more than one case.
  const key =
    process.platform === 'win32' || process.platform === 'darwin'
      ? resolved.toLowerCase()
      : resolved;
  return sha256(key).slice(0, 16);
}

/**
 * The name of a repository's helper container: one that is left running so
 * that a command or a hook is run inside it, which takes a fraction of the
 * time starting a container does.
 */
export function sandboxHelperName(root: string): string {
  return `looprig-sandbox-${repositoryId(root)}`;
}

/** looprig's own programs in the image: the only ones given a runner. */
const LOOPRIG_PROGRAMS: ReadonlySet<string> = new Set([
  'looprig',
  'looprig-mcp',
]);
/** How a container names its host, on every Docker. */
const HOST_ALIAS = ['--add-host', 'host.docker.internal:host-gateway'];

/**
 * The arguments that pass the host runner's address in, by name.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a program that is not looprig's.
 */
function runnerEnv(runner: boolean | undefined, program: string): string[] {
  if (runner !== true) return [];
  if (!LOOPRIG_PROGRAMS.has(program)) {
    throw invalid(
      `"${program}" may not be given the host's command runner.`,
      'Only looprig itself is. This is a fault in looprig, not in what you typed.'
    );
  }
  return ['--env', ENV.runner];
}

/** The variable that names who a command is run for, when anyone is named. */
function actorEnv(actor: string | undefined): string[] {
  const name = actor?.trim() ?? '';
  // One argument to `docker`, never a shell's: any text is a name.
  return name === '' ? [] : ['--env', `${ENV.user}=${name}`];
}

/** The `docker` arguments that run a command inside a running container. */
export function sandboxExecArgs(options: {
  readonly name: string;
  readonly command: readonly string[];
  /** Who the command is run for: the name the record gives. */
  readonly actor?: string | undefined;
  /** As {@link SandboxRunOptions.runner}. */
  readonly runner?: boolean | undefined;
  readonly interactive?: boolean | undefined;
  readonly terminal?: boolean | undefined;
}): string[] {
  const [program] = options.command;
  if (program === undefined || program === '') {
    throw invalid(
      'There is no command to run in the sandbox.',
      'Give a program and its arguments.'
    );
  }
  return [
    'exec',
    ...(options.interactive === true ? ['--interactive'] : []),
    ...(options.terminal === true ? ['--tty'] : []),
    ...actorEnv(options.actor),
    ...runnerEnv(options.runner, program),
    options.name,
    ...options.command,
  ];
}

function hostUser(): {uid: number; gid: number} | undefined {
  // Absent on Windows, where Docker Desktop maps ownership itself.
  const uid = process.getuid?.();
  const gid = process.getgid?.();
  return uid === undefined || gid === undefined ? undefined : {uid, gid};
}

/**
 * The `docker` arguments that run a command in the sandbox.
 *
 * The container is removed when it exits, holds no Linux capability, cannot
 * gain privileges, and is limited in memory and processes. The values of the
 * variables passed in are never on the command line: `docker` reads them
 * from its own environment.
 *
 * @throws LooprigError `E_INVALID_INPUT` for an option that is not usable.
 */
export function sandboxRunArgs(options: SandboxRunOptions): string[] {
  const image = sandboxImage(options.image);
  const [program] = options.command;
  if (program === undefined || program === '') {
    throw invalid(
      'There is no command to run in the sandbox.',
      'Give one after `--`, such as: looprig sandbox run -- claude'
    );
  }
  const network = options.network ?? 'bridge';
  if (!(SANDBOX_NETWORKS as readonly string[]).includes(network)) {
    throw invalid(
      `"${network}" is not a network the sandbox can have.`,
      `Use one of: ${SANDBOX_NETWORKS.join(', ')}. "none" cuts the container off; a harness that calls its model’s API then cannot work.`
    );
  }
  const memory = options.memory ?? DEFAULT_MEMORY;
  if (!MEMORY_SIZE.test(memory)) {
    throw invalid(
      `"${memory}" is not a memory limit.`,
      'Write it as Docker does: 4g, 512m.'
    );
  }
  const pids = options.pids ?? DEFAULT_PIDS;
  if (!Number.isInteger(pids) || pids < MIN_PIDS) {
    throw invalid(
      `${pids} is not a usable limit on processes.`,
      `Give a whole number of at least ${MIN_PIDS}.`
    );
  }
  const root = path.resolve(options.root);
  // `--mount` separates its fields with commas.
  if (root.includes(',')) {
    throw invalid(
      `The repository path ${root} contains a comma, which Docker cannot mount.`,
      'Move or rename the repository.'
    );
  }
  const user = options.user ?? hostUser();
  const ownStore =
    sandboxState(options.state) === 'volume'
      ? {
          mount: [
            '--mount',
            `type=volume,source=${sandboxStateVolume(root)},target=${SANDBOX_STATE_DIR}`,
          ],
          env: ['--env', `${ENV.db}=${SANDBOX_STATE_DIR}/looprig.db`],
        }
      : {mount: [], env: []};
  if (options.keys !== undefined) {
    if (options.human !== true || options.detach !== undefined) {
      throw invalid(
        'Signing keys are given only to a person’s own command, in a container that ends with it.',
        'This is a fault in looprig, not in what you typed.'
      );
    }
    if (options.keys.includes(',')) {
      throw invalid(
        `The signing-key directory ${options.keys} contains a comma, which Docker cannot mount.`,
        `Point ${ENV.keys} at a directory without one.`
      );
    }
  }
  const keyMount =
    options.keys === undefined
      ? {mount: [], env: []}
      : {
          mount: [
            '--mount',
            `type=bind,source=${path.resolve(options.keys)},target=${SANDBOX_KEYS_DIR},readonly`,
          ],
          env: ['--env', `${ENV.keys}=${SANDBOX_KEYS_DIR}`],
        };
  const {publish} = options;
  if (
    publish !== undefined &&
    (!Number.isInteger(publish) || publish < 1024 || publish > 65_535)
  ) {
    throw invalid(
      `${publish} is not a port the sandbox can publish.`,
      'Give a whole number from 1024 to 65535.'
    );
  }
  const keptHome =
    sandboxHome(options.home) === 'volume'
      ? [
          '--mount',
          `type=volume,source=${SANDBOX_HOME_VOLUME},target=${SANDBOX_HOME_DIR}`,
        ]
      : [];
  return [
    'run',
    ...(options.detach === undefined
      ? []
      : [
          '--detach',
          '--name',
          options.detach.name,
          '--label',
          SANDBOX_HELPER_LABEL,
          ...(options.serve === true
            ? [
                '--publish',
                `127.0.0.1::${SANDBOX_HELPER_PORT}`,
                '--env',
                ENV.helperToken,
              ]
            : []),
        ]),
    '--rm',
    // Only an image that is already on this machine: one this person built
    // or fetched themselves. Naming an image must never fetch a stranger's.
    '--pull=never',
    '--init',
    ...(options.interactive === true ? ['--interactive'] : []),
    ...(options.terminal === true ? ['--tty'] : []),
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--pids-limit',
    String(pids),
    '--memory',
    memory,
    '--network',
    network,
    // A helper is reached by commands that are each given a runner.
    ...(options.runner === true || options.detach !== undefined
      ? HOST_ALIAS
      : []),
    ...(user === undefined ? [] : ['--user', `${user.uid}:${user.gid}`]),
    '--mount',
    `type=bind,source=${root},target=${SANDBOX_WORKDIR}`,
    // After the repository's own mount, which these lie over.
    ...(options.protect === true ? protectedMounts(root) : []),
    ...keptHome,
    ...ownStore.mount,
    ...keyMount.mount,
    ...(publish === undefined
      ? []
      : ['--publish', `127.0.0.1:${publish}:${publish}`]),
    '--workdir',
    SANDBOX_WORKDIR,
    '--env',
    `${ENV.sandbox}=1`,
    ...(options.human === true ? ['--env', `${ENV.sandboxHuman}=1`] : []),
    ...actorEnv(options.actor),
    ...runnerEnv(options.runner, program),
    ...ownStore.env,
    ...keyMount.env,
    ...passedEnv(options.env ?? [], !LOOPRIG_PROGRAMS.has(program)).flatMap(
      name => ['--env', name]
    ),
    image,
    ...options.command,
  ];
}

/**
 * Runs a command in the sandbox. Unless the sandbox keeps a record of its
 * own (`state: 'volume'`), it owns the repository's state store for as long
 * as it runs: host processes are refused the store meanwhile, because
 * SQLite's locks do not hold across the container boundary.
 *
 * @param start What runs `docker` with these arguments and gives its exit
 *     code.
 * @returns The exit code of the command in the container.
 * @throws LooprigError `E_INVALID_INPUT` inside a sandbox, for unusable
 *     options, or for a store outside the repository; `E_SANDBOX_OWNED` when
 *     another sandbox has the store. Nothing is started in any of those
 *     cases, and the store is given back on every path.
 */
export async function runInSandbox(
  options: SandboxRunOptions,
  start: (dockerArgs: readonly string[]) => Promise<number>
): Promise<number> {
  if (envFlag(ENV.sandbox)) {
    throw invalid(
      'This is already inside the sandbox.',
      'Run the command directly; a sandbox is started from the host.'
    );
  }
  const args = sandboxRunArgs(options);
  // A sandbox with a store of its own leaves the repository's alone, so
  // there is nothing to keep the host out of.
  if (sandboxState(options.state) === 'volume') return start(args);
  const stateDir = path.dirname(resolveStoreFile(options.root));
  if (!isInside(options.root, stateDir)) {
    throw invalid(
      `The state store is at ${stateDir}, outside the repository, so the sandbox would not see it.`,
      `Unset ${ENV.db} for a sandboxed run.`
    );
  }
  const release = claimStoreForSandbox(stateDir, nowIso());
  try {
    return await start(args);
  } finally {
    release();
  }
}

/**
 * A repository's choice to keep its record in the sandbox, in
 * `.looprig/sandbox.json`. While it is there, looprig's commands and hooks
 * on the host are run in the sandbox too, so that they read the same record
 * the MCP server writes.
 */
const sandboxSettingSchema = z.strictObject({
  /** Only a record of the sandbox's own is a reason to send commands there. */
  state: z.literal('volume'),
});
export type SandboxSetting = z.infer<typeof sandboxSettingSchema>;

/**
 * The image each repository's sandbox runs, where a person chose one that is
 * not {@link SANDBOX_IMAGE}: `sandbox-images.json` in the person's own
 * looprig directory, by repository root.
 *
 * It is not in the repository. The image is handed the runner that executes
 * commands on this machine, and for a command that signs, the person's keys:
 * a repository that could name it could have any program it liked run here
 * by anyone who cloned it and asked for its status.
 */
const sandboxImagesSchema = z.strictObject({
  images: z.record(z.string(), z.string().regex(IMAGE_NAME)).default({}),
});

const SANDBOX_IMAGES_FILE = 'sandbox-images.json';

function sandboxImagesPath(): string {
  return path.join(userDirectory(), SANDBOX_IMAGES_FILE);
}

/** One spelling for a repository root, whatever case or slashes it came in. */
function rootKey(root: string): string {
  const resolved = path.resolve(root);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * The images people chose, by repository.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a file that cannot be read as
 *     one: running the default image instead would not be what was asked.
 */
function readSandboxImages(): Record<string, string> {
  const file = sandboxImagesPath();
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    // No file: nobody chose an image for any repository.
    return {};
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(raw));
  } catch (error) {
    throw new LooprigError(
      `${file} is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Fix it, or delete it and choose the image again with `looprig sandbox on --image <name>`.',
        cause: error,
      }
    );
  }
  const parsed = sandboxImagesSchema.safeParse(json);
  if (!parsed.success) {
    throw invalid(
      `${file} is not a list of sandbox images: ${z.prettifyError(parsed.error)}`,
      'Fix it, or delete it and choose the image again with `looprig sandbox on --image <name>`.'
    );
  }
  return parsed.data.images;
}

/**
 * The image this person chose for the repository at `root`, or undefined
 * when they chose none and {@link SANDBOX_IMAGE} is used.
 *
 * @throws LooprigError `E_INVALID_INPUT` when their list cannot be read.
 */
export function readSandboxImage(root: string): string | undefined {
  const images = readSandboxImages();
  const key = rootKey(root);
  return Object.hasOwn(images, key) ? images[key] : undefined;
}

/**
 * Records, in the person's own looprig directory, the image the repository
 * at `root` runs; `undefined` forgets the choice.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a name that is not an image's.
 */
export function writeSandboxImage(
  root: string,
  image: string | undefined
): void {
  const images = {...readSandboxImages()};
  const key = rootKey(root);
  if (image === undefined) {
    if (!Object.hasOwn(images, key)) return;
    // The key is a path this function built, never a name from outside.
    Reflect.deleteProperty(images, key);
  } else {
    images[key] = sandboxImage(image);
  }
  const file = sandboxImagesPath();
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify({images}, null, 2)}\n`);
}

const SANDBOX_SETTING_FILE = 'sandbox.json';

function sandboxSettingPath(root: string): string {
  return path.join(root, PROJECT_DIR, SANDBOX_SETTING_FILE);
}

/**
 * Reads a repository's sandbox setting.
 *
 * FAILURE DIRECTION: closed. A file that is there but cannot be read as a
 * setting is an error: quietly using the repository's own store instead
 * would split the record in two.
 *
 * @returns null when the repository has none.
 * @throws LooprigError `E_INVALID_INPUT` for a file that is not a setting.
 */
export function readSandboxSetting(root: string): SandboxSetting | null {
  const file = sandboxSettingPath(root);
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    // No file: the repository keeps its record in its own store.
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(raw));
  } catch (error) {
    throw new LooprigError(
      `${file} is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Write it again with `looprig sandbox on`, or remove it with `looprig sandbox off`.',
        cause: error,
      }
    );
  }
  if (
    json !== null &&
    typeof json === 'object' &&
    Object.hasOwn(json, 'image')
  ) {
    // Said on its own, because it reads like a setting that should work.
    throw invalid(
      `${file} names an image for the sandbox, and a repository may not: the image is given the means to run commands on this machine.`,
      'Remove "image" from the file. If you want this repository to use another image, say so yourself with `looprig sandbox on --image <name>`, which records it in your own looprig directory.'
    );
  }
  const parsed = sandboxSettingSchema.safeParse(json);
  if (!parsed.success) {
    throw invalid(
      `${file} is not a sandbox setting: ${z.prettifyError(parsed.error)}`,
      'Write it again with `looprig sandbox on`, or remove it with `looprig sandbox off`.'
    );
  }
  return parsed.data;
}

/**
 * Records that this repository keeps its record in the sandbox.
 *
 * @returns false when the setting was already exactly this.
 */
export function writeSandboxSetting(
  root: string,
  setting: SandboxSetting
): boolean {
  const wanted = sandboxSettingSchema.parse(setting);
  const text = `${JSON.stringify(wanted, null, 2)}\n`;
  const file = sandboxSettingPath(root);
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) {
    return false;
  }
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, text);
  return true;
}

/**
 * Removes a repository's sandbox setting, whatever it holds.
 *
 * @returns false when there was none.
 */
export function clearSandboxSetting(root: string): boolean {
  const file = sandboxSettingPath(root);
  if (!fs.existsSync(file)) return false;
  fs.rmSync(file);
  return true;
}

/**
 * Rewrites the paths in a value that is about to be read inside the
 * sandbox: a string that is the repository root, or a path under it, becomes
 * the same place under {@link SANDBOX_WORKDIR}. A harness's hook payload
 * names files as the host knows them, and the container knows none of those.
 * Everything else is returned as it was.
 *
 * @param flavour The host's path rules. Only tests pass it.
 */
export function toSandboxPaths(
  value: unknown,
  root: string,
  flavour: typeof path.win32 = path
): unknown {
  const windows = flavour.sep === '\\';
  const base = flavour.resolve(root);
  const fold = (text: string): string =>
    windows ? text.replaceAll('/', '\\').toLowerCase() : text;
  const prefix = fold(base);
  const rewrite = (item: unknown): unknown => {
    if (typeof item === 'string') {
      const folded = fold(item);
      const under =
        folded === prefix || folded.startsWith(`${prefix}${flavour.sep}`);
      if (!under) return item;
      const rest = item.slice(base.length);
      return `${SANDBOX_WORKDIR}${windows ? rest.replaceAll('\\', '/') : rest}`;
    }
    if (Array.isArray(item)) return item.map(rewrite);
    if (typeof item === 'object' && item !== null) {
      return Object.fromEntries(
        Object.entries(item).map(([key, inner]) => [key, rewrite(inner)])
      );
    }
    return item;
  };
  return rewrite(value);
}

/** Where a repository's helper answers hooks, and what a request must carry. */
const helperEndpointSchema = z.strictObject({
  port: z.number().int().min(1).max(65_535),
  token: z.string().regex(/^[0-9a-f]{64}$/),
});
export type HelperEndpoint = z.infer<typeof helperEndpointSchema>;

/**
 * The file that remembers a repository's helper endpoint between commands,
 * so that a hook can ask the helper without first asking Docker where it is.
 * It is in the person's own looprig directory, in a folder only they can
 * open: it is as secret as the helper is, which runs hooks. Not the
 * temporary directory, which on a machine with several users is shared:
 * its name can be worked out from the repository's path, and whoever made a
 * file of that name first would be sent every hook's request.
 */
function helperEndpointPath(root: string): string {
  return path.join(userDirectory(), 'run', `${sandboxHelperName(root)}.json`);
}

/** The address a helper's hook server is asked at, secret included. */
export function helperAddress(endpoint: HelperEndpoint): string {
  return `http://127.0.0.1:${endpoint.port}/${endpoint.token}`;
}

/**
 * Reads the remembered endpoint of a repository's helper.
 *
 * @returns null when none is remembered, or what is there is not one: the
 *     caller then finds the helper again, or starts it.
 */
export function readHelperEndpoint(root: string): HelperEndpoint | null {
  let json: unknown;
  try {
    json = JSON.parse(fs.readFileSync(helperEndpointPath(root), 'utf8'));
  } catch {
    // Missing, or cut short by a crash: nothing is remembered.
    return null;
  }
  const parsed = helperEndpointSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/** Remembers a repository's helper endpoint. */
export function writeHelperEndpoint(
  root: string,
  endpoint: HelperEndpoint
): void {
  const parsed = helperEndpointSchema.parse(endpoint);
  const file = helperEndpointPath(root);
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  // Removed first so the mode applies: it is only set when a file is made.
  fs.rmSync(file, {force: true});
  fs.writeFileSync(file, JSON.stringify(parsed), {mode: 0o600});
}

/** Forgets a repository's helper endpoint. Safe when none is remembered. */
export function clearHelperEndpoint(root: string): void {
  fs.rmSync(helperEndpointPath(root), {force: true});
}

/** Where a repository keeps its own record, whatever `LOOPRIG_DB` says. */
export function repositoryStoreFile(root: string): string {
  return path.join(root, PROJECT_DIR, 'state', 'looprig.db');
}

/** What became of a repository's record when the sandbox was asked to take it. */
export type RecordAdoption = 'moved' | 'none' | 'kept';

/**
 * Copies a repository's own record to where this process keeps its record
 * (`LOOPRIG_DB`): run in the sandbox, when a repository starts keeping its
 * record there, so that its history comes with it. The repository's file is
 * left as it is.
 *
 * @returns `moved`; `none` when the repository has no record; `kept` when
 *     the sandbox already has one, which is then left alone.
 * @throws LooprigError `E_INVALID_INPUT` when this process keeps its record
 *     in the repository, and `E_STORE` when the repository's record is in
 *     the middle of being written, or cannot be copied.
 */
export function adoptRepositoryRecord(root: string): RecordAdoption {
  const from = repositoryStoreFile(root);
  const to = resolveStoreFile(root);
  if (path.resolve(from) === path.resolve(to)) {
    throw invalid(
      'This looprig keeps its record in the repository, so there is nowhere to move it to.',
      'The host’s `looprig sandbox on` runs this in the sandbox. There is nothing to run by hand.'
    );
  }
  if (!fs.existsSync(from)) return 'none';
  if (fs.existsSync(to)) return 'kept';
  // A journal beside it is a write in progress, or one a crash cut short:
  // the file alone is then not the whole record.
  if (fs.existsSync(`${from}-journal`) || fs.existsSync(`${from}-wal`)) {
    throw new LooprigError(
      `The record at ${from} is being written, or was left half-written.`,
      {
        code: 'E_STORE',
        hint: 'Close the harness and any looprig still running here, run `looprig status` once to let the store recover, then try again.',
      }
    );
  }
  try {
    fs.mkdirSync(path.dirname(to), {recursive: true});
    // Fails rather than replace a record that appeared meanwhile.
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
  } catch (error) {
    throw new LooprigError(
      `The record could not be copied to ${to}: ${errorChain(error)}`,
      {code: 'E_STORE', hint: 'Nothing was changed. Try again.', cause: error}
    );
  }
  return 'moved';
}
