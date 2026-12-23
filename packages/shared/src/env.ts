import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {LilCaddieError} from './errors.js';
import {
  UNCHECKED_TEXT,
  redactSecrets,
  redactValue,
  secretValuesOf,
} from './redact.js';

export const ENV = {
  root: 'LILCADDIE_ROOT',
  home: 'LILCADDIE_HOME',
  db: 'LILCADDIE_DB',
  journal: 'LILCADDIE_JOURNAL',
  sandbox: 'LILCADDIE_SANDBOX',
  sandboxHuman: 'LILCADDIE_SANDBOX_HUMAN',
  user: 'LILCADDIE_USER',
  runner: 'LILCADDIE_RUNNER',
  helperToken: 'LILCADDIE_HELPER_TOKEN',
  driver: 'LILCADDIE_DRIVER',
  run: 'LILCADDIE_RUN',
  applications: 'LILCADDIE_APPLICATIONS',
  now: 'LILCADDIE_NOW',
  gate: 'LILCADDIE_GATE',
  agent: 'LILCADDIE_AGENT',
  userHome: 'LILCADDIE_USER_HOME',
  keys: 'LILCADDIE_KEYS',
  pathValue: 'LILCADDIE_PATH_VALUE',
  pathChanged: 'LILCADDIE_PATH_CHANGED',
  noColor: 'NO_COLOR',
  forceColor: 'FORCE_COLOR',
  terminalColors: 'COLORFGBG',
  term: 'TERM',
  ghToken: 'GH_TOKEN',
  githubToken: 'GITHUB_TOKEN',
  ghEnterpriseToken: 'GH_ENTERPRISE_TOKEN',
  githubEnterpriseToken: 'GITHUB_ENTERPRISE_TOKEN',
} as const;

export type EnvName = (typeof ENV)[keyof typeof ENV];

export function readEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === undefined || value === '' ? undefined : value;
}

export function userHome(): string {
  return readEnv(ENV.userHome) ?? os.homedir();
}

export function secretEnvValues(): string[] {
  return secretValuesOf(process.env);
}

export function withoutSecrets(text: string): string {
  try {
    return redactSecrets(text, secretEnvValues());
  } catch {
    return UNCHECKED_TEXT;
  }
}

export function valueWithoutSecrets(value: unknown): unknown {
  try {
    return redactValue(value, secretEnvValues());
  } catch {
    return UNCHECKED_TEXT;
  }
}

export function envFlag(name: EnvName): boolean {
  return readEnv(name) === '1';
}

export const SANDBOX_MARKER_FILE = '/etc/lilcaddie-sandbox';

function rootsAlone(file: string, kind: 'file' | 'directory'): boolean {
  try {
    const stat = fs.lstatSync(file);
    const right = kind === 'file' ? stat.isFile() : stat.isDirectory();
    return right && stat.uid === 0 && (stat.mode & 0o022) === 0;
  } catch {
    return false;
  }
}

function markerPresent(): boolean {
  return (
    process.platform === 'linux' &&
    rootsAlone(path.posix.dirname(SANDBOX_MARKER_FILE), 'directory') &&
    rootsAlone(SANDBOX_MARKER_FILE, 'file')
  );
}

let sandboxProbe: () => boolean = markerPresent;

export function inSandbox(): boolean {
  return envFlag(ENV.sandbox) && sandboxProbe();
}

export function setSandboxProbeForTests(probe: (() => boolean) | null): void {
  sandboxProbe = probe ?? markerPresent;
}

/**
 * The folder a container is given, read-only, holding the host's agreement to the repository's files. A folder and
 * not a file, so that what the host writes there after the container started is seen in it.
 */
export const SANDBOX_AGREEMENT_FOLDER = '/etc/lilcaddie-agreement';

/** The file in {@link SANDBOX_AGREEMENT_FOLDER} that holds the agreement; the folder is empty where none stands. */
export const SANDBOX_AGREEMENT_FILE_NAME = 'agreement.json';

/** The folder of lilcaddie's home folder the sandbox keeps the bundle of each run done on a record of its own in. */
export const SANDBOX_BUNDLES_FOLDER = 'bundles';

let agreementFolder = SANDBOX_AGREEMENT_FOLDER;

export function sandboxAgreementFolder(): string {
  return agreementFolder;
}

export function setSandboxAgreementFolderForTests(folder: string | null): void {
  agreementFolder = folder ?? SANDBOX_AGREEMENT_FOLDER;
}

const NOT_INHERITED: readonly EnvName[] = [
  ENV.sandboxHuman,
  ENV.user,
  ENV.runner,
  ENV.helperToken,
];

/** The variables the `gh` program, and GitHub's own tools, take a token from. */
export const GITHUB_TOKEN_ENV: readonly EnvName[] = [
  ENV.ghToken,
  ENV.githubToken,
  ENV.ghEnterpriseToken,
  ENV.githubEnterpriseToken,
];

let tokensWithheld = 0;

/**
 * Runs `work` with the GitHub tokens kept out of every process lilcaddie
 * starts until it ends, so that a command a gate runs cannot write to GitHub
 * with the token a CI job gave lilcaddie. Windows does not tell `gh_token`
 * from `GH_TOKEN`, so neither is passed on.
 */
export async function withGitHubTokensWithheld<T>(
  work: () => Promise<T>
): Promise<T> {
  tokensWithheld++;
  try {
    return await work();
  } finally {
    tokensWithheld--;
  }
}

function inheritedBy(name: string): boolean {
  if (NOT_INHERITED.some(dropped => dropped === name)) return false;
  const upper = name.toUpperCase();
  return !(
    tokensWithheld > 0 && GITHUB_TOKEN_ENV.some(token => token === upper)
  );
}

const NO_CURRENT_DIRECTORY_LOOKUP = 'NoDefaultCurrentDirectoryInExePath';

export function childEnv(
  extra: Readonly<Partial<Record<EnvName, string>>> = {}
): NodeJS.ProcessEnv {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => inheritedBy(name))
  );
  return {
    ...inherited,
    ...(process.platform === 'win32'
      ? {[NO_CURRENT_DIRECTORY_LOOKUP]: '1'}
      : {}),
    ...extra,
  };
}

/**
 * Variables an agent's harness sets in the processes it starts, each with the name its sessions go by
 * where the person gave none. A harness's own variable comes before the shared ones (`AI_AGENT`, `AGENT`),
 * which several harnesses set. Detection by environment is a heuristic: a harness that sets none of
 * these is taken for a person.
 */
export const HARNESS_ENV_MARKERS: ReadonlyArray<
  readonly [variable: string, agent: string]
> = [
  ['CLAUDECODE', 'claude'],
  ['GEMINI_CLI', 'gemini'],
  ['CODEX_SANDBOX', 'codex'],
  ['OPENCODE', 'opencode'],
  ['CURSOR_AGENT', 'cursor'],
  ['CLINE_TASK_ID', 'cline'],
  ['COPILOT_AGENT_SESSION_ID', 'copilot'],
  ['AI_AGENT', 'agent'],
  ['AGENT', 'agent'],
];

export const AGENT_ENV_MARKERS: readonly string[] = [
  ENV.driver,
  ENV.gate,
  ENV.sandbox,
  ...HARNESS_ENV_MARKERS.map(([variable]) => variable),
];

export function agentEnvMarker(): string | undefined {
  return AGENT_ENV_MARKERS.find(
    name =>
      readEnv(name) !== undefined &&
      !(name === ENV.sandbox && envFlag(ENV.sandboxHuman))
  );
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

export const HOUR_MS = 3_600_000;
export const MINUTE_MS = 60_000;

export function nowIso(): string {
  const fixed = readEnv(ENV.now);
  if (fixed === undefined) return new Date().toISOString();
  if (!ISO_INSTANT.test(fixed) || Number.isNaN(Date.parse(fixed))) {
    throw new LilCaddieError(
      `${ENV.now} is "${fixed}", which is not a timestamp.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Unset ${ENV.now}, or set it to an ISO-8601 instant such as 2026-01-02T03:04:05.000Z.`,
      }
    );
  }
  return fixed;
}
