import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  claimStoreForSandbox,
  hostAgreementFolder,
  resolveStoreFile,
} from '@lilcaddie/core';
import {
  ENV,
  LilCaddieError,
  PROJECT_DIR,
  SANDBOX_AGREEMENT_FILE_NAME,
  SANDBOX_AGREEMENT_FOLDER,
  SANDBOX_BUNDLES_FOLDER,
  SANDBOX_MARKER_FILE,
  inSandbox,
  errorChain,
  isIdOf,
  isInside,
  readSmallFile,
  nowIso,
  oneLine,
  parseId,
  readEnv,
  sha256,
  stripBom,
  userDirectory,
  type HarnessId,
  type RunId,
} from '@lilcaddie/shared';

import {nestedRepositories} from './nested_repositories.js';

export const SANDBOX_IMAGE = 'lilcaddie-sandbox:local';
export const SANDBOX_WORKDIR = '/workspace';
const SANDBOX_LILCADDIE_DIR = '/opt/lilcaddie';
export const SANDBOX_MCP_CONFIG = `${SANDBOX_LILCADDIE_DIR}/mcp.json`;
const SANDBOX_HOME_DIR = '/home/agent';
export const SANDBOX_HOME_VOLUME = 'lilcaddie-sandbox-home';
export const SANDBOX_HOMES = ['volume', 'none'] as const;
export type SandboxHome = (typeof SANDBOX_HOMES)[number];
const SANDBOX_KEYS_DIR = '/lilcaddie-keys';
export const SANDBOX_HELPER_PORT = 4860;
export const SANDBOX_HELPER_LABEL = 'lilcaddie.sandbox=helper';
export const SANDBOX_STATE_DIR = '/lilcaddie-state';

export const SANDBOX_STATES = ['bind', 'volume'] as const;
export type SandboxState = (typeof SANDBOX_STATES)[number];

export const SANDBOX_BASE_IMAGE =
  'node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb';

export const SANDBOX_ENV_ALLOWED: readonly string[] = [
  'ANTHROPIC_API_KEY',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENROUTER_API_KEY',
];

export const SANDBOX_HARNESS_PACKAGES: Readonly<Record<HarnessId, string>> = {
  claude: '@anthropic-ai/claude-code',
  codex: '@openai/codex',
  gemini: '@google/gemini-cli',
  opencode: 'opencode-ai',
  copilot: '@github/copilot',
};

export const SANDBOX_HARNESS_VERSIONS: Readonly<Record<HarnessId, string>> = {
  claude: '2.1.330',
  codex: '0.171.0',
  gemini: '0.70.0',
  opencode: '1.19.6',
  copilot: '1.0.114',
};

export const SANDBOX_ACP_PACKAGES: Readonly<
  Partial<Record<HarnessId, {readonly name: string; readonly version: string}>>
> = {
  claude: {name: '@agentclientprotocol/claude-agent-acp', version: '0.107.0'},
  codex: {name: '@agentclientprotocol/codex-acp', version: '2.6.0'},
};

export const SANDBOX_RESOLVED_BEFORE = '2026-11-22T00:00:00.000Z';

export const SANDBOX_NPM_VERSION = '11.21.3';

export const SANDBOX_DEBIAN_AT = '2026-11-30T00:00:00.000Z';

const SANDBOX_DEBIAN_SNAPSHOT = 'http://snapshot.debian.org/archive';
const SANDBOX_DEBIAN_RELEASE = 'bookworm';
const SANDBOX_HARNESS_DIR = '/opt/harness';

function snapshotStamp(): string {
  return SANDBOX_DEBIAN_AT.replace(/[-:]|\.\d+/g, '');
}

function debianSources(): string[] {
  const stamp = snapshotStamp();
  const source = (archive: string, suites: string): string[] => [
    'Types: deb',
    `URIs: ${SANDBOX_DEBIAN_SNAPSHOT}/${archive}/${stamp}`,
    `Suites: ${suites}`,
    'Components: main',
    'Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg',
  ];
  return [
    ...source(
      'debian',
      `${SANDBOX_DEBIAN_RELEASE} ${SANDBOX_DEBIAN_RELEASE}-updates`
    ),
    '',
    ...source('debian-security', `${SANDBOX_DEBIAN_RELEASE}-security`),
  ];
}

export const SANDBOX_PROTECTED_PATHS: readonly string[] = [
  `${PROJECT_DIR}/loops`,
  `${PROJECT_DIR}/gates`,
  `${PROJECT_DIR}/artifacts`,
  `${PROJECT_DIR}/config.json`,
  `${PROJECT_DIR}/orchestrator.json`,
  `${PROJECT_DIR}/approvers.json`,
  `${PROJECT_DIR}/origins.json`,
  `${PROJECT_DIR}/clubhouse.json`,
  `${PROJECT_DIR}/sandbox.json`,
  `${PROJECT_DIR}/skills`,
  `${PROJECT_DIR}/commands`,
  `${PROJECT_DIR}/sync.lock.json`,
  '.claude',
  '.codex',
  '.gemini',
  '.opencode',
  '.github/hooks',
  '.github/copilot',
  '.github/mcp.json',
  '.github/skills',
  '.github/agents',
  '.github/instructions',
  '.github/copilot-instructions.md',
  '.cursor',
  '.vscode',
  '.husky',
  '.mcp.json',
  'opencode.json',
  'opencode.jsonc',
  'agents.toml',
  'CLAUDE.md',
  'AGENTS.md',
  'GEMINI.md',
  '.gitattributes',
  '.gitmodules',
  '.envrc',
  '.git/config',
  '.git/config.worktree',
  '.git/hooks',
  '.git/info',
  '.git/commondir',
];

const DOT_GIT = '.git';
const SANDBOX_WATCHED_FOLDERS: readonly string[] = [DOT_GIT, PROJECT_DIR];

const folderItself = (relative: string): string =>
  `${relative} (the folder itself)`;

/** Before the path of a repository inside this one, in the surface: apart from a file of the same path. */
const NESTED = 'a repository inside: ';
const NOT_ALL_LOOKED_AT =
  'more folders than are looked through for a git repository: one may have been made or changed';

const MAX_SURFACE_FILES = 2_000;

function kindOf(file: string): 'file' | 'directory' | null {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() ? 'file' : stat.isDirectory() ? 'directory' : null;
  } catch {
    return null;
  }
}

/** Whether `.git` is a file, as in a linked worktree: the one line in it decides whose settings git reads. */
function dotGitIsFile(root: string): boolean {
  return (
    fs
      .lstatSync(path.join(root, DOT_GIT), {throwIfNoEntry: false})
      ?.isFile() === true
  );
}

function protectedMounts(root: string): string[] {
  return [...SANDBOX_PROTECTED_PATHS, ...(dotGitIsFile(root) ? [DOT_GIT] : [])]
    .filter(relative => {
      const file = path.join(root, relative);
      if (kindOf(file) === null) return false;
      if (!isInside(root, file)) {
        throw invalid(
          `${file} is a link, or lies behind one, that leads out of the repository, so it is not mounted into the sandbox.`,
          'Look at where it points and remove it: nothing lilcaddie or a harness writes there is a link. If you did not put it there, treat the repository as tampered with.'
        );
      }
      return true;
    })
    .flatMap(relative => [
      '--mount',
      `type=bind,source=${path.join(root, relative)},target=${SANDBOX_WORKDIR}/${relative},readonly`,
    ]);
}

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
        .filter(entry => entry.isFile() || entry.isSymbolicLink())
        .map(entry => ({
          at: path.join(entry.parentPath, entry.name),
          link: entry.isSymbolicLink(),
        }))
        .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      if (entries.length > MAX_SURFACE_FILES) {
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
  if (dotGitIsFile(root)) {
    surface.set(DOT_GIT, sha256(fs.readFileSync(path.join(root, DOT_GIT))));
  }
  const nested = nestedRepositories(root);
  for (const [at, settings] of nested.settings) {
    surface.set(`${NESTED}${at}`, settings);
  }
  if (!nested.complete) surface.set(NOT_ALL_LOOKED_AT, '');
  return surface;
}

export function surfaceChanges(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>
): string[] {
  const changes: string[] = [];
  const compare = (key: string, shown: string): void => {
    const was = before.get(key);
    const is = after.get(key);
    if (was === is) return;
    changes.push(
      `${shown} (${was === undefined ? 'created' : is === undefined ? 'removed' : 'changed'})`
    );
  };
  for (const relative of SANDBOX_PROTECTED_PATHS) compare(relative, relative);
  compare(DOT_GIT, DOT_GIT);
  for (const relative of SANDBOX_WATCHED_FOLDERS) {
    const was = before.get(folderItself(relative));
    const is = after.get(folderItself(relative));
    // A file in the folder's place was told of above.
    if (was === undefined || was === is || after.has(relative)) continue;
    changes.push(
      `${relative} (${is === undefined ? 'removed' : 'replaced by another folder of the same name: nothing in it is as it was mounted, whatever it now holds'})`
    );
  }
  const nested = new Set(
    [...before.keys(), ...after.keys()].filter(key => key.startsWith(NESTED))
  );
  for (const key of [...nested].sort()) compare(key, key.slice(NESTED.length));
  if (after.has(NOT_ALL_LOOKED_AT)) changes.push(NOT_ALL_LOOKED_AT);
  return changes;
}

export const SANDBOX_NETWORKS = ['bridge', 'allow', 'none'] as const;
export type SandboxNetwork = (typeof SANDBOX_NETWORKS)[number];

export const SANDBOX_NETWORK = 'lilcaddie-sandbox';

export const SANDBOX_PROXY_PORT = 3128;
const SANDBOX_EGRESS_LABEL = 'lilcaddie.sandbox=egress';
export const SANDBOX_RUN_LABEL = 'lilcaddie.sandbox=run';

export const SANDBOX_EGRESS_HOSTS: readonly string[] = [
  'api.anthropic.com',
  'claude.ai',
  'console.anthropic.com',
  'platform.claude.com',
  'api.openai.com',
  'auth.openai.com',
  'chatgpt.com',
  'generativelanguage.googleapis.com',
  'cloudcode-pa.googleapis.com',
  'oauth2.googleapis.com',
  'accounts.google.com',
  'openrouter.ai',
  'opencode.ai',
  'models.dev',
];

export interface SandboxEgress {
  readonly network: string;
  readonly proxy: string;
}

const EGRESS_HOST =
  /^\.?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const MAX_EGRESS_HOSTS = 128;
const DOCKER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;

export function sandboxEgressHosts(extra: readonly string[] = []): string[] {
  const hosts = [
    ...new Set([...SANDBOX_EGRESS_HOSTS, ...extra.map(h => h.toLowerCase())]),
  ];
  for (const host of hosts) {
    if (!EGRESS_HOST.test(host)) {
      throw invalid(
        `"${host}" is not the name of a host.`,
        'Give a name such as registry.npmjs.org, or .example.com for every host under example.com. An address is not taken: the proxy allows hosts by name.'
      );
    }
  }
  if (hosts.length > MAX_EGRESS_HOSTS) {
    throw invalid(
      `${hosts.length} hosts were named, and a proxy allows at most ${MAX_EGRESS_HOSTS}.`,
      'Name fewer hosts; .example.com stands for every host under example.com.'
    );
  }
  return hosts;
}

function egressNames(egress: SandboxEgress): SandboxEgress {
  for (const name of [egress.network, egress.proxy]) {
    if (!DOCKER_NAME.test(name)) {
      throw invalid(
        `"${name}" is not a name Docker gives a container or a network.`,
        'This is a fault in lilcaddie, not in what you typed.'
      );
    }
  }
  return egress;
}

export function sandboxEgressNetworkArgs(egress: SandboxEgress): string[] {
  return [
    'network',
    'create',
    '--driver',
    'bridge',
    '--internal',
    '--label',
    SANDBOX_EGRESS_LABEL,
    egressNames(egress).network,
  ];
}

export function sandboxProxyArgs(options: {
  readonly egress: SandboxEgress;
  readonly image?: string | undefined;
  readonly hosts: readonly string[];
}): string[] {
  const egress = egressNames(options.egress);
  return [
    'run',
    '--detach',
    '--rm',
    '--name',
    egress.proxy,
    '--label',
    SANDBOX_EGRESS_LABEL,
    '--pull=never',
    '--init',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--pids-limit',
    '128',
    '--memory',
    '256m',
    '--cpus',
    '1',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,nodev,size=16m',
    '--network',
    SANDBOX_NETWORK,
    '--env',
    `${ENV.sandbox}=1`,
    sandboxImage(options.image),
    'lilcaddie',
    'sandbox',
    'proxy',
    ...sandboxEgressHosts(options.hosts).flatMap(host => ['--allow', host]),
  ];
}

export function sandboxEgressJoinArgs(egress: SandboxEgress): string[] {
  const {network, proxy} = egressNames(egress);
  return ['network', 'connect', network, proxy];
}

export function sandboxNetworkArgs(): string[] {
  return [
    'network',
    'create',
    '--driver',
    'bridge',
    '--opt',
    'com.docker.network.bridge.enable_icc=false',
    '--label',
    'lilcaddie.sandbox=network',
    SANDBOX_NETWORK,
  ];
}

const DEFAULT_MEMORY = '4g';
const DEFAULT_CPUS = '2';
const DEFAULT_PIDS = 512;
const MIN_PIDS = 16;
const SCRATCH = 'rw,exec,nosuid,nodev,size=1g';
const CPU_COUNT = /^(?:[1-9]\d{0,2}(?:\.\d{1,2})?|0\.(?:[1-9]\d?|0[1-9]))$/;

const IMAGE_NAME = /^[a-z0-9][a-z0-9._/:@-]*$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MEMORY_SIZE = /^[1-9]\d*[bkmg]?$/i;
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

function invalid(message: string, hint: string): LilCaddieError {
  return new LilCaddieError(message, {code: 'E_INVALID_INPUT', hint});
}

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

export interface SandboxImageSpec {
  readonly harnesses: readonly HarnessId[];
  readonly acp?: boolean | undefined;
  readonly sqliteVersion: string;
}

export function sandboxDockerfile(spec: SandboxImageSpec): string {
  if (!SEMVER.test(spec.sqliteVersion)) {
    throw invalid(
      `"${spec.sqliteVersion}" is not a version of better-sqlite3.`,
      'Reinstall lilcaddie’s dependencies with `pnpm install`.'
    );
  }
  const packages = [...new Set(spec.harnesses)].flatMap(harness => {
    const adapter =
      spec.acp === true ? SANDBOX_ACP_PACKAGES[harness] : undefined;
    return [
      `${SANDBOX_HARNESS_PACKAGES[harness]}@${SANDBOX_HARNESS_VERSIONS[harness]}`,
      ...(adapter === undefined ? [] : [`${adapter.name}@${adapter.version}`]),
    ];
  });
  return [
    `FROM ${SANDBOX_BASE_IMAGE}`,
    '',
    '# git: lilcaddie fingerprints the working tree, and harnesses use it.',
    '# From Debian as it stood on a chosen day, not as it is today: the',
    '# index is older than apt accepts by default, which is the point.',
    `RUN rm -f /etc/apt/sources.list /etc/apt/sources.list.d/* \\`,
    ` && printf '%s\\n' ${debianSources()
      .map(line => `'${line}'`)
      .join(' ')} > /etc/apt/sources.list.d/lilcaddie.sources \\`,
    ' && apt-get -o Acquire::Check-Valid-Until=false update \\',
    '# What the base image already holds is brought up to that day too: a',
    '# base image is not rebuilt each time Debian fixes a package in it.',
    ' && apt-get upgrade -y --no-install-recommends \\',
    ' && apt-get install -y --no-install-recommends git ca-certificates \\',
    ' && rm -rf /var/lib/apt/lists/*',
    '',
    '# npm itself, at a chosen version. It has no install script, and none',
    '# is run: this is the one install made as root.',
    `RUN npm install -g --ignore-scripts --no-audit --no-fund --before=${SANDBOX_RESOLVED_BEFORE} npm@${SANDBOX_NPM_VERSION} \\`,
    ' && npm cache clean --force',
    '',
    '# What npm installs, and the scripts its packages run while it does,',
    '# are the unprivileged user’s: never root’s.',
    `RUN mkdir -p ${SANDBOX_HARNESS_DIR} ${SANDBOX_LILCADDIE_DIR} \\`,
    ` && chown node:node ${SANDBOX_HARNESS_DIR} ${SANDBOX_LILCADDIE_DIR}`,
    'USER node',
    ...(packages.length === 0
      ? []
      : [
          '# The harnesses, at chosen versions, with nothing newer beneath them.',
          `RUN npm install -g --prefix ${SANDBOX_HARNESS_DIR} --before=${SANDBOX_RESOLVED_BEFORE} ${packages.join(' ')} && npm cache clean --force`,
          '# A harness that replaced itself with a newer one would undo that.',
          'ENV DISABLE_AUTOUPDATER=1',
        ]),
    `ENV PATH=${SANDBOX_HARNESS_DIR}/bin:$PATH`,
    '',
    '# lilcaddie: its command line and its MCP server, one bundled file each,',
    '# and the one native module they load.',
    `COPY --chown=node:node lilcaddie ${SANDBOX_LILCADDIE_DIR}`,
    `RUN cd ${SANDBOX_LILCADDIE_DIR} \\`,
    ` && npm install --omit=dev --no-audit --no-fund --before=${SANDBOX_RESOLVED_BEFORE} \\`,
    ' && npm cache clean --force',
    '',
    '# Root again, for what only root does. The tools are made root’s, so',
    '# the user a container runs as cannot change them.',
    'USER root',
    `RUN chown -R root:root ${SANDBOX_HARNESS_DIR} ${SANDBOX_LILCADDIE_DIR} \\`,
    ` && printf '#!/bin/sh\\nexec node ${SANDBOX_LILCADDIE_DIR}/dist/lilcaddie.js "$@"\\n' > /usr/local/bin/lilcaddie \\`,
    ` && printf '#!/bin/sh\\nexec node ${SANDBOX_LILCADDIE_DIR}/dist/lilcaddie-mcp.js "$@"\\n' > /usr/local/bin/lilcaddie-mcp \\`,
    ' && chmod 0755 /usr/local/bin/lilcaddie /usr/local/bin/lilcaddie-mcp',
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
    '',
    '# What says "this is the sandbox" to lilcaddie, beside the variable below:',
    '# root’s own file, which the user a container runs as cannot make. The',
    '# variable alone is something any shell on any machine can set.',
    `RUN printf 'lilcaddie sandbox\\n' > ${SANDBOX_MARKER_FILE} && chmod 0444 ${SANDBOX_MARKER_FILE}`,
    `ENV HOME=${SANDBOX_HOME_DIR}`,
    `ENV ${ENV.sandbox}=1`,
    '',
    'USER node',
    `WORKDIR ${SANDBOX_WORKDIR}`,
    '',
  ].join('\n');
}

export interface SandboxContextSource extends SandboxImageSpec {
  readonly cliDist: string;
  readonly version: string;
}

export function writeSandboxContext(
  directory: string,
  source: SandboxContextSource
): void {
  const dockerfile = sandboxDockerfile(source);
  for (const bundle of [
    'lilcaddie.js',
    'lilcaddie-mcp.js',
    'wide_reads_worker.js',
  ]) {
    if (!fs.existsSync(path.join(source.cliDist, bundle))) {
      throw new LilCaddieError(
        `The bundled lilcaddie was not found at ${path.join(source.cliDist, bundle)}.`,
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
  const lilcaddie = path.join(directory, 'lilcaddie');
  fs.mkdirSync(lilcaddie, {recursive: true});
  fs.cpSync(source.cliDist, path.join(lilcaddie, 'dist'), {
    recursive: true,
    filter: file => !/\.(map|d\.ts)$/.test(file),
  });
  fs.writeFileSync(
    path.join(lilcaddie, 'package.json'),
    `${JSON.stringify(
      {
        name: 'lilcaddie',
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
    path.join(lilcaddie, path.posix.basename(SANDBOX_MCP_CONFIG)),
    `${JSON.stringify(
      {mcpServers: {lilcaddie: {command: 'lilcaddie-mcp', args: []}}},
      null,
      2
    )}\n`
  );
  fs.writeFileSync(path.join(directory, 'Dockerfile'), dockerfile);
}

export function sandboxBuildArgs(
  contextDir: string,
  image: string | undefined
): string[] {
  return ['build', '--tag', sandboxImage(image), contextDir];
}

export interface SandboxRunOptions {
  readonly root: string;
  readonly command: readonly string[];
  readonly image?: string | undefined;
  readonly state?: string | undefined;
  readonly home?: string | undefined;
  readonly env?: readonly string[] | undefined;
  readonly network?: string | undefined;
  readonly memory?: string | undefined;
  readonly pids?: number | undefined;
  readonly cpus?: string | undefined;
  readonly egress?: SandboxEgress | undefined;
  readonly name?: string | undefined;
  readonly repository?: 'write' | 'read' | undefined;
  readonly writable?: readonly string[] | undefined;
  readonly recordOf?: string | undefined;
  readonly ownRecord?: string | undefined;
  readonly modelKeys?: boolean | undefined;
  readonly writableRoot?: boolean | undefined;
  readonly interactive?: boolean | undefined;
  readonly terminal?: boolean | undefined;
  readonly detach?: {readonly name: string} | undefined;
  readonly serve?: boolean | undefined;
  readonly actor?: string | undefined;
  readonly publish?: number | undefined;
  readonly runner?: boolean | undefined;
  readonly human?: boolean | undefined;
  readonly keys?: string | undefined;
  readonly protect?: boolean | undefined;
  readonly user?: {readonly uid: number; readonly gid: number} | undefined;
}

function passedEnv(extra: readonly string[], modelKeys: boolean): string[] {
  for (const name of extra) {
    if (!ENV_NAME.test(name)) {
      throw invalid(
        `"${name}" is not the name of an environment variable.`,
        'Pass a name only, such as --env MY_API_KEY. Its value is taken from your environment.'
      );
    }
    if (name.toUpperCase().startsWith('LILCADDIE_')) {
      throw invalid(
        `${name} is one of lilcaddie's own variables and is not passed into the sandbox.`,
        'The sandbox sets what lilcaddie needs inside it.'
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

export function sandboxStateVolume(root: string): string {
  return sandboxStateVolumeOf(repositoryId(root));
}

/** The name of the volume a repository's record is in, from the repository's id. */
export function sandboxStateVolumeOf(repository: string): string {
  return `lilcaddie-state-${repository}`;
}

const RUN_RECORD_TAG = /^[a-z0-9][a-z0-9_-]{0,99}$/;

export function isRunRecordTag(tag: string): boolean {
  return RUN_RECORD_TAG.test(tag);
}

export function sandboxRunStateVolume(root: string, tag: string): string {
  if (!isRunRecordTag(tag)) {
    throw invalid(
      `"${tag}" cannot name a run’s own record.`,
      'A run’s record is named by lilcaddie, from the time the run started: lowercase letters, digits, _ and -.'
    );
  }
  return `${sandboxStateVolume(root)}-${tag}`;
}

export function sandboxRepositoryId(root: string): string {
  return repositoryId(root);
}

function repositoryId(root: string): string {
  const resolved = path.resolve(root);
  const key =
    process.platform === 'win32' || process.platform === 'darwin'
      ? resolved.toLowerCase()
      : resolved;
  return sha256(key).slice(0, 16);
}

export function sandboxHelperName(root: string): string {
  return `lilcaddie-sandbox-${repositoryId(root)}`;
}

export function sandboxCopiesDirectory(): string {
  return path.join(userDirectory(), 'copies');
}

export function sandboxCopyDirectory(root: string, stamp: string): string {
  return path.join(sandboxCopiesDirectory(), `${repositoryId(root)}-${stamp}`);
}

export function sandboxSnapshotCommand(): string[] {
  return [
    'sh',
    '-c',
    [
      'git add -A',
      'if git diff --cached --quiet; then exit 0; fi',
      'git -c user.name=lilcaddie -c user.email=lilcaddie@localhost commit --quiet --no-verify -m "Work left uncommitted when the sandboxed run ended"',
    ].join('\n'),
  ];
}

export function sandboxWaitingCommand(): string[] {
  return [
    'sh',
    '-c',
    `[ -f "$${ENV.db}" ] || exit 0\nexec lilcaddie status --json`,
  ];
}

type SandboxRecordOf = Pick<
  SandboxRunOptions,
  'root' | 'image' | 'recordOf' | 'ownRecord' | 'user'
>;

const SANDBOX_BUNDLE_FILE = '/tmp/lilcaddie-bundle.json';

// Only what says which record: a run's other options (its terminal, its network, what it was passed) are not this container's.
function recordOnly(of: SandboxRecordOf): SandboxRecordOf {
  return {
    root: of.root,
    image: of.image,
    recordOf: of.recordOf,
    ownRecord: of.ownRecord,
    user: of.user,
  };
}

export function sandboxBundleArgs(of: SandboxRecordOf, run: RunId): string[] {
  return sandboxRunArgs({
    ...recordOnly(of),
    state: 'volume',
    command: [
      'sh',
      '-c',
      `lilcaddie bundle export "$1" --out ${SANDBOX_BUNDLE_FILE} >/dev/null && cat ${SANDBOX_BUNDLE_FILE}`,
      'sh',
      run,
    ],
    network: 'none',
    home: 'none',
    modelKeys: false,
  });
}

export function sandboxWaitingArgs(of: SandboxRecordOf): string[] {
  return sandboxRunArgs({
    ...recordOnly(of),
    state: 'volume',
    command: sandboxWaitingCommand(),
    network: 'none',
    home: 'none',
    modelKeys: false,
    human: true,
  });
}

const waitingSchema = z.object({
  run: z
    .object({
      id: z.string().max(100),
      loop: z.string().max(200),
      status: z.string().max(50),
      reason: z.string().nullable(),
    })
    .nullable(),
  pendingDecisions: z.array(z.object({id: z.string().max(100)})),
});

const MAX_WAITING_REASON = 300;

export interface SandboxRun {
  readonly id: RunId;
  readonly loop: string;
  readonly status: string;
  readonly reason: string | null;
}

/** The run a sandbox's record is on, from what `lilcaddie status --json` printed there. */
export function sandboxRunOf(printed: string): SandboxRun | null {
  let json: unknown;
  try {
    json = JSON.parse(printed);
  } catch {
    return null;
  }
  const parsed = waitingSchema.safeParse(json);
  if (!parsed.success || parsed.data.run === null) return null;
  const {id, loop, status, reason} = parsed.data.run;
  if (!isIdOf('run', id)) return null;
  return {
    id: parseId('run', id),
    loop: oneLine(loop),
    status,
    reason:
      reason === null ? null : oneLine(reason).slice(0, MAX_WAITING_REASON),
  };
}

/** Whether what `lilcaddie status --json` printed there says the record has no run on it. */
export function sandboxHasNoRun(printed: string): boolean {
  let json: unknown;
  try {
    json = JSON.parse(printed);
  } catch {
    // Not a status: it says nothing about the record.
    return false;
  }
  const parsed = waitingSchema.safeParse(json);
  return parsed.success && parsed.data.run === null;
}

export function sandboxWaiting(printed: string): string[] {
  let json: unknown;
  try {
    json = JSON.parse(printed);
  } catch {
    return [];
  }
  const parsed = waitingSchema.safeParse(json);
  if (!parsed.success) return [];
  const {run, pendingDecisions} = parsed.data;
  const lines: string[] = [];
  if (run !== null && (run.status === 'escalated' || run.status === 'paused')) {
    const reason = oneLine(run.reason ?? '').slice(0, MAX_WAITING_REASON);
    lines.push(
      run.status === 'paused'
        ? `run ${run.id} (${oneLine(run.loop)}) is paused`
        : `run ${run.id} (${oneLine(run.loop)}) has stopped and waits for you${reason === '' ? '' : `: ${reason}`}`
    );
  }
  if (pendingDecisions.length > 0) {
    lines.push(
      `${pendingDecisions.length} decision(s) of the agent's wait for your approval`
    );
  }
  return lines;
}

export function isHostRunPath(relative: string): boolean {
  return SANDBOX_PROTECTED_PATHS.some(
    known => relative === known || relative.startsWith(`${known}/`)
  );
}

const LILCADDIE_PROGRAMS: ReadonlySet<string> = new Set([
  'lilcaddie',
  'lilcaddie-mcp',
]);
const HOST_ALIAS = ['--add-host', 'host.docker.internal:host-gateway'];

function runnerEnv(runner: boolean | undefined, program: string): string[] {
  if (runner !== true) return [];
  if (!LILCADDIE_PROGRAMS.has(program)) {
    throw invalid(
      `"${program}" may not be given the host's command runner.`,
      'Only lilcaddie itself is. This is a fault in lilcaddie, not in what you typed.'
    );
  }
  return ['--env', ENV.runner];
}

function actorEnv(actor: string | undefined): string[] {
  const name = actor?.trim() ?? '';
  return name === '' ? [] : ['--env', `${ENV.user}=${name}`];
}

export function sandboxExecArgs(options: {
  readonly name: string;
  readonly command: readonly string[];
  readonly actor?: string | undefined;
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
  const uid = process.getuid?.();
  const gid = process.getgid?.();
  return uid === undefined || gid === undefined ? undefined : {uid, gid};
}

/**
 * Gives a container, read-only, the folder the host keeps the agreements to what the repository's checkouts define
 * in, where lilcaddie there reads the one to its own: a folder and not a file, so that agreeing or withdrawing after
 * the container started counts in it. An empty folder stands in where the repository has no Clubhouse setting, and
 * so nothing there reads it, and where Docker cannot mount the folder, its path having a comma, and there is no
 * agreement in it to give.
 */
function agreementMount(root: string): string[] {
  const folder = hostAgreementFolder(root);
  const empty = [
    '--mount',
    `type=tmpfs,target=${SANDBOX_AGREEMENT_FOLDER},readonly`,
  ];
  if (folder === null) return empty;
  if (folder.includes(',')) {
    if (fs.existsSync(path.join(folder, SANDBOX_AGREEMENT_FILE_NAME))) {
      throw invalid(
        `The folder ${folder}, which holds your agreement to this repository's files, contains a comma, which Docker cannot mount.`,
        `Point ${ENV.home} at a folder without one, and run \`lilcaddie trust\` again. Nothing was started.`
      );
    }
    return empty;
  }
  return [
    '--mount',
    `type=bind,source=${folder},target=${SANDBOX_AGREEMENT_FOLDER},readonly`,
  ];
}

/**
 * The arguments of `docker run` for a container. Of the containers it gives these to, only a helper is given the
 * folder of the repository's agreements (`agreementMount`); `runInSandbox` gives it to any other.
 */
export function sandboxRunArgs(options: SandboxRunOptions): string[] {
  return runArgs(options, options.detach !== undefined);
}

function runArgs(options: SandboxRunOptions, agreement: boolean): string[] {
  const image = sandboxImage(options.image);
  const [program] = options.command;
  if (program === undefined || program === '') {
    throw invalid(
      'There is no command to run in the sandbox.',
      'Give one after `--`, such as: lilcaddie sandbox run -- claude'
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
  const cpus = options.cpus ?? DEFAULT_CPUS;
  if (!CPU_COUNT.test(cpus)) {
    throw invalid(
      `"${cpus}" is not a number of processors.`,
      'Write it as Docker does: 2, 0.5.'
    );
  }
  const root = path.resolve(options.root);
  if (root.includes(',')) {
    throw invalid(
      `The repository path ${root} contains a comma, which Docker cannot mount.`,
      'Move or rename the repository.'
    );
  }
  const {name} = options;
  if (
    name !== undefined &&
    (!DOCKER_NAME.test(name) || options.detach !== undefined)
  ) {
    throw invalid(
      `"${name}" is not a name Docker gives a container, or the container already has one.`,
      'This is a fault in lilcaddie, not in what you typed.'
    );
  }
  if (
    network === 'allow' &&
    (options.runner === true || options.detach !== undefined)
  ) {
    throw invalid(
      'A container that reaches this machine’s command runner cannot be on the network "allow", which reaches no address of this machine.',
      'Use --network allow with `lilcaddie sandbox run`, where a harness works. lilcaddie’s own programs call no model and need no way out.'
    );
  }
  if ((network === 'allow') !== (options.egress !== undefined)) {
    throw invalid(
      'The network "allow" needs a proxy made for the run, and no other network takes one.',
      'This is a fault in lilcaddie, not in what you typed.'
    );
  }
  const egress =
    options.egress === undefined ? undefined : egressNames(options.egress);
  const proxyAddress =
    egress === undefined
      ? undefined
      : `http://${egress.proxy}:${SANDBOX_PROXY_PORT}`;
  const user = options.user ?? hostUser();
  const readOnlyRepository = options.repository === 'read';
  if (!readOnlyRepository && (options.writable ?? []).length > 0) {
    throw invalid(
      'Writable folders are named only for a repository that is otherwise mounted read-only.',
      'This is a fault in lilcaddie, not in what you typed.'
    );
  }
  const writableMounts = (options.writable ?? []).flatMap(relative => {
    const folder = path.join(root, relative);
    if (
      relative === '' ||
      path.isAbsolute(relative) ||
      folder.includes(',') ||
      kindOf(folder) !== 'directory' ||
      !isInside(root, folder) ||
      path.resolve(folder) === root ||
      isHostRunPath(relative.split(path.sep).join('/'))
    ) {
      throw invalid(
        `${relative} cannot be left writable in a repository mounted read-only: it is not a folder inside the repository, or it holds what this machine runs.`,
        'This is a fault in lilcaddie, not in what you typed.'
      );
    }
    return [
      '--mount',
      `type=bind,source=${folder},target=${SANDBOX_WORKDIR}/${relative.split(path.sep).join('/')}`,
    ];
  });
  if (
    options.ownRecord !== undefined &&
    sandboxState(options.state) !== 'volume'
  ) {
    throw invalid(
      'A record of a run’s own is a Docker volume, and this run keeps its record in the repository.',
      'It goes with a run on a copy, which keeps its record in a volume.'
    );
  }
  const ownStore =
    sandboxState(options.state) === 'volume'
      ? {
          mount: [
            '--mount',
            `type=volume,source=${
              options.ownRecord === undefined
                ? sandboxStateVolume(options.recordOf ?? root)
                : sandboxRunStateVolume(
                    options.recordOf ?? root,
                    options.ownRecord
                  )
            },target=${SANDBOX_STATE_DIR}`,
          ],
          env: ['--env', `${ENV.db}=${SANDBOX_STATE_DIR}/lilcaddie.db`],
        }
      : {mount: [], env: []};
  if (options.keys !== undefined) {
    if (options.human !== true || options.detach !== undefined) {
      throw invalid(
        'Signing keys are given only to a person’s own command, in a container that ends with it.',
        'This is a fault in lilcaddie, not in what you typed.'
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
  const keepsHome = sandboxHome(options.home) === 'volume';
  const keptHome = keepsHome
    ? [
        '--mount',
        `type=volume,source=${SANDBOX_HOME_VOLUME},target=${SANDBOX_HOME_DIR}`,
      ]
    : [];
  const readOnlyRoot =
    options.writableRoot === true
      ? []
      : [
          '--read-only',
          '--tmpfs',
          `/tmp:${SCRATCH}`,
          ...(keepsHome
            ? []
            : ['--tmpfs', `${SANDBOX_HOME_DIR}:${SCRATCH},mode=1777`]),
        ];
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
    ...(name === undefined
      ? ['--rm']
      : ['--name', name, '--label', SANDBOX_RUN_LABEL]),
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
    '--cpus',
    cpus,
    ...readOnlyRoot,
    '--network',
    egress?.network ?? (network === 'bridge' ? SANDBOX_NETWORK : network),
    ...(options.runner === true || options.detach !== undefined
      ? HOST_ALIAS
      : []),
    ...(user === undefined ? [] : ['--user', `${user.uid}:${user.gid}`]),
    '--mount',
    `type=bind,source=${root},target=${SANDBOX_WORKDIR}${readOnlyRepository ? ',readonly' : ''}`,
    ...writableMounts,
    ...(options.protect === true ? protectedMounts(root) : []),
    ...keptHome,
    ...ownStore.mount,
    ...keyMount.mount,
    ...(agreement ? agreementMount(options.recordOf ?? root) : []),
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
    ...(proxyAddress === undefined
      ? []
      : [
          ...[
            'HTTPS_PROXY',
            'https_proxy',
            'HTTP_PROXY',
            'http_proxy',
            'ALL_PROXY',
            'all_proxy',
          ].flatMap(variable => ['--env', `${variable}=${proxyAddress}`]),
          '--env',
          'NO_PROXY=localhost,127.0.0.1,::1',
          '--env',
          'no_proxy=localhost,127.0.0.1,::1',
          '--env',
          'NODE_USE_ENV_PROXY=1',
        ]),
    ...passedEnv(
      options.env ?? [],
      options.modelKeys ?? !LILCADDIE_PROGRAMS.has(program)
    ).flatMap(name => ['--env', name]),
    image,
    ...options.command,
  ];
}

export async function runInSandbox(
  options: SandboxRunOptions,
  start: (dockerArgs: readonly string[]) => Promise<number>,
  prepare: () => Promise<void> = () => Promise.resolve()
): Promise<number> {
  if (inSandbox()) {
    throw invalid(
      'This is already inside the sandbox.',
      'Run the command directly; a sandbox is started from the host.'
    );
  }
  const args = runArgs(options, true);
  if (sandboxState(options.state) === 'volume') {
    await prepare();
    return start(args);
  }
  const stateDir = path.dirname(resolveStoreFile(options.root));
  if (!isInside(options.root, stateDir)) {
    throw invalid(
      `The state store is at ${stateDir}, outside the repository, so the sandbox would not see it.`,
      `Unset ${ENV.db} for a sandboxed run.`
    );
  }
  await prepare();
  const release = claimStoreForSandbox(stateDir, nowIso());
  try {
    return await start(args);
  } finally {
    release();
  }
}

const sandboxSettingSchema = z.strictObject({
  state: z.literal('volume'),
});
export type SandboxSetting = z.infer<typeof sandboxSettingSchema>;

const sandboxImagesSchema = z.strictObject({
  images: z.record(z.string(), z.string().regex(IMAGE_NAME)).default({}),
});

const SANDBOX_IMAGES_FILE = 'sandbox-images.json';

function sandboxImagesPath(): string {
  return path.join(userDirectory(), SANDBOX_IMAGES_FILE);
}

function rootKey(root: string): string {
  const resolved = path.resolve(root);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function readSandboxImages(): Record<string, string> {
  const file = sandboxImagesPath();
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return {};
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(raw));
  } catch (error) {
    throw new LilCaddieError(
      `${file} is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Fix it, or delete it and choose the image again with `lilcaddie sandbox on --image <name>`.',
        cause: error,
      }
    );
  }
  const parsed = sandboxImagesSchema.safeParse(json);
  if (!parsed.success) {
    throw invalid(
      `${file} is not a list of sandbox images: ${z.prettifyError(parsed.error)}`,
      'Fix it, or delete it and choose the image again with `lilcaddie sandbox on --image <name>`.'
    );
  }
  return parsed.data.images;
}

export function readSandboxImage(root: string): string | undefined {
  const images = readSandboxImages();
  const key = rootKey(root);
  return Object.hasOwn(images, key) ? images[key] : undefined;
}

export function writeSandboxImage(
  root: string,
  image: string | undefined
): void {
  const images = {...readSandboxImages()};
  const key = rootKey(root);
  if (image === undefined) {
    if (!Object.hasOwn(images, key)) return;
    Reflect.deleteProperty(images, key);
  } else {
    images[key] = sandboxImage(image);
  }
  const file = sandboxImagesPath();
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify({images}, null, 2)}\n`);
}

const builtImageSchema = z.strictObject({
  id: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  builtAt: z.string().min(1),
});
export type BuiltImage = z.infer<typeof builtImageSchema>;
const builtImagesSchema = z.strictObject({
  images: z.record(z.string(), builtImageSchema).default({}),
});

const BUILT_IMAGES_FILE = 'sandbox-built.json';

function readBuiltImages(): Record<string, BuiltImage> {
  const file = path.join(userDirectory(), BUILT_IMAGES_FILE);
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return {};
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(raw));
  } catch (error) {
    throw new LilCaddieError(
      `${file} is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Delete it and build the image again with `lilcaddie sandbox build`.',
        cause: error,
      }
    );
  }
  const parsed = builtImagesSchema.safeParse(json);
  if (!parsed.success) {
    throw invalid(
      `${file} is not a list of built images: ${z.prettifyError(parsed.error)}`,
      'Delete it and build the image again with `lilcaddie sandbox build`.'
    );
  }
  return parsed.data.images;
}

export function readBuiltImage(
  name: string | undefined
): BuiltImage | undefined {
  const images = readBuiltImages();
  const key = sandboxImage(name);
  return Object.hasOwn(images, key) ? images[key] : undefined;
}

export function recordBuiltImage(name: string | undefined, id: string): void {
  const entry = builtImageSchema.safeParse({id, builtAt: nowIso()});
  if (!entry.success) {
    throw invalid(
      `"${id}" is not the identity of an image.`,
      'Docker did not say which image it built. Build it again.'
    );
  }
  const images = {...readBuiltImages(), [sandboxImage(name)]: entry.data};
  const file = path.join(userDirectory(), BUILT_IMAGES_FILE);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify({images}, null, 2)}\n`);
}

const artifactOutputSchema = z.looseObject({output: z.string().min(1)});

export function sandboxWritableFolders(root: string): string[] {
  const definitions = path.join(root, PROJECT_DIR, 'artifacts');
  let names: string[];
  try {
    names = fs.readdirSync(definitions).filter(name => name.endsWith('.json'));
  } catch {
    return [];
  }
  const folders = new Set<string>();
  for (const name of names.sort()) {
    let json: unknown;
    try {
      json = JSON.parse(
        stripBom(fs.readFileSync(path.join(definitions, name), 'utf8'))
      );
    } catch {
      continue;
    }
    const parsed = artifactOutputSchema.safeParse(json);
    if (!parsed.success) continue;
    const fixed = parsed.data.output.split('{{')[0] ?? '';
    const folder = fixed.endsWith('/')
      ? fixed.slice(0, -1)
      : path.posix.dirname(fixed);
    if (
      folder === '' ||
      folder === '.' ||
      path.posix.isAbsolute(folder) ||
      folder.split('/').includes('..') ||
      folder.includes('\\') ||
      folder.includes(',') ||
      isHostRunPath(folder)
    ) {
      continue;
    }
    const absolute = path.join(root, folder);
    fs.mkdirSync(absolute, {recursive: true});
    if (isInside(root, absolute)) folders.add(folder);
  }
  return [...folders].sort();
}

export const SANDBOX_IDLE_CPU_PERCENT = 1;
export const SANDBOX_IDLE_MINUTES = 60;

export function idleWatch(
  limitMs: number
): (cpuPercent: number | null, atMs: number) => boolean {
  let idleSince: number | null = null;
  return (cpuPercent, atMs) => {
    if (cpuPercent === null || !(cpuPercent < SANDBOX_IDLE_CPU_PERCENT)) {
      idleSince = null;
      return false;
    }
    idleSince ??= atMs;
    return atMs - idleSince >= limitMs;
  };
}

const MAX_SANDBOX_LOGS = 20;

export function sandboxLogDirectory(): string {
  return path.join(userDirectory(), 'logs');
}

export function sandboxLogFile(root: string, stamp: string): string {
  return path.join(
    sandboxLogDirectory(),
    `sandbox-${repositoryId(root)}-${stamp}.log`
  );
}

export function sandboxKeepsLog(options: {
  readonly terminal?: boolean | undefined;
}): boolean {
  return options.terminal !== true;
}

export function keepSandboxLog(
  root: string,
  stamp: string,
  output: string
): string {
  const file = sandboxLogFile(root, stamp);
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  fs.writeFileSync(file, output, {mode: 0o600});
  const prefix = `sandbox-${repositoryId(root)}-`;
  const logs = fs
    .readdirSync(sandboxLogDirectory())
    .filter(name => name.startsWith(prefix) && name.endsWith('.log'))
    .sort();
  for (const old of logs.slice(0, -MAX_SANDBOX_LOGS)) {
    fs.rmSync(path.join(sandboxLogDirectory(), old), {force: true});
  }
  return file;
}

const MAX_SANDBOX_BUNDLES = 50;

export function sandboxBundleDirectory(): string {
  return path.join(userDirectory(), SANDBOX_BUNDLES_FOLDER);
}

/** Keeps the bundle of a run done on a record of its own, the newest fifty to a repository. */
export function keepSandboxBundle(
  root: string,
  run: RunId,
  bundle: string
): string {
  const directory = sandboxBundleDirectory();
  const prefix = `sandbox-${repositoryId(root)}-`;
  const file = path.join(directory, `${prefix}${run}.json`);
  fs.mkdirSync(directory, {recursive: true, mode: 0o700});
  fs.writeFileSync(file, bundle, {mode: 0o600});
  const kept = fs
    .readdirSync(directory)
    .filter(name => name.startsWith(prefix) && name.endsWith('.json'))
    .map(name => ({
      name,
      at: fs.statSync(path.join(directory, name)).mtimeMs,
    }))
    .sort((a, b) =>
      a.at === b.at ? a.name.localeCompare(b.name) : a.at - b.at
    );
  for (const old of kept.slice(0, -MAX_SANDBOX_BUNDLES)) {
    if (old.name !== path.basename(file)) {
      fs.rmSync(path.join(directory, old.name), {force: true});
    }
  }
  return file;
}

const SANDBOX_SETTING_FILE = 'sandbox.json';
const REWRITE_SETTING_HINT =
  'Remove it with `lilcaddie sandbox off`. `lilcaddie sandbox on` then writes a new one.';

function sandboxSettingPath(root: string): string {
  return path.join(root, PROJECT_DIR, SANDBOX_SETTING_FILE);
}

const MAX_SETTING_KB = 64;

/** Whether anything stands at a path, a link to what is not there included. */
function isThere(file: string): boolean {
  try {
    return fs.lstatSync(file, {throwIfNoEntry: false}) !== undefined;
  } catch {
    // What cannot be looked at is there for all that is known.
    return true;
  }
}

export function readSandboxSetting(root: string): SandboxSetting | null {
  const file = sandboxSettingPath(root);
  const raw = readSmallFile(file, MAX_SETTING_KB * 1024);
  if (raw === null) {
    if (!isThere(file)) return null;
    throw invalid(
      `${file} is not an ordinary file of at most ${MAX_SETTING_KB} KB, or could not be read.`,
      REWRITE_SETTING_HINT
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(raw));
  } catch (error) {
    throw new LilCaddieError(
      `${file} is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_INPUT',
        hint: REWRITE_SETTING_HINT,
        cause: error,
      }
    );
  }
  if (
    json !== null &&
    typeof json === 'object' &&
    Object.hasOwn(json, 'image')
  ) {
    throw invalid(
      `${file} names an image for the sandbox, and a repository may not: the image is given the means to run commands on this machine.`,
      'Remove "image" from the file. If you want this repository to use another image, say so yourself with `lilcaddie sandbox on --image <name>`, which records it in your own lilcaddie directory.'
    );
  }
  const parsed = sandboxSettingSchema.safeParse(json);
  if (!parsed.success) {
    throw invalid(
      `${file} is not a sandbox setting: ${z.prettifyError(parsed.error)}`,
      REWRITE_SETTING_HINT
    );
  }
  return parsed.data;
}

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

export function clearSandboxSetting(root: string): boolean {
  const file = sandboxSettingPath(root);
  if (!fs.existsSync(file)) return false;
  fs.rmSync(file);
  return true;
}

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

const helperEndpointSchema = z.strictObject({
  port: z.number().int().min(1).max(65_535),
  token: z.string().regex(/^[0-9a-f]{64}$/),
});
export type HelperEndpoint = z.infer<typeof helperEndpointSchema>;

function helperEndpointPath(root: string): string {
  return path.join(userDirectory(), 'run', `${sandboxHelperName(root)}.json`);
}

export function helperAddress(endpoint: HelperEndpoint): string {
  return `http://127.0.0.1:${endpoint.port}/${endpoint.token}`;
}

export function readHelperEndpoint(root: string): HelperEndpoint | null {
  let json: unknown;
  try {
    json = JSON.parse(fs.readFileSync(helperEndpointPath(root), 'utf8'));
  } catch {
    return null;
  }
  const parsed = helperEndpointSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export function writeHelperEndpoint(
  root: string,
  endpoint: HelperEndpoint
): void {
  const parsed = helperEndpointSchema.parse(endpoint);
  const file = helperEndpointPath(root);
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  fs.rmSync(file, {force: true});
  fs.writeFileSync(file, JSON.stringify(parsed), {mode: 0o600});
}

export function clearHelperEndpoint(root: string): void {
  fs.rmSync(helperEndpointPath(root), {force: true});
}

export function repositoryStoreFile(root: string): string {
  return path.join(root, PROJECT_DIR, 'state', 'lilcaddie.db');
}

export type RecordAdoption = 'moved' | 'none' | 'kept';

export function adoptRepositoryRecord(root: string): RecordAdoption {
  const from = repositoryStoreFile(root);
  const to = resolveStoreFile(root);
  if (path.resolve(from) === path.resolve(to)) {
    throw invalid(
      'This lilcaddie keeps its record in the repository, so there is nowhere to move it to.',
      'The host’s `lilcaddie sandbox on` runs this in the sandbox. There is nothing to run by hand.'
    );
  }
  if (!fs.existsSync(from)) return 'none';
  if (fs.existsSync(to)) return 'kept';
  if (fs.existsSync(`${from}-journal`) || fs.existsSync(`${from}-wal`)) {
    throw new LilCaddieError(
      `The record at ${from} is being written, or was left half-written.`,
      {
        code: 'E_STORE',
        hint: 'Close the harness and any lilcaddie still running here, run `lilcaddie status` once to let the store recover, then try again.',
      }
    );
  }
  try {
    fs.mkdirSync(path.dirname(to), {recursive: true});
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
  } catch (error) {
    throw new LilCaddieError(
      `The record could not be copied to ${to}: ${errorChain(error)}`,
      {code: 'E_STORE', hint: 'Nothing was changed. Try again.', cause: error}
    );
  }
  return 'moved';
}
