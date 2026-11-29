/**
 * The single source of truth for every environment variable looprig reads.
 * Reading env through `readEnv` keeps names in one place (DRY) and makes the
 * full surface greppable.
 */
import {LooprigError} from './errors.js';

export const ENV = {
  /** Overrides project root discovery. */
  root: 'LOOPRIG_ROOT',
  /** Overrides the state store path. */
  db: 'LOOPRIG_DB',
  /** SQLite journal mode: `delete` (default) or `wal`. */
  journal: 'LOOPRIG_JOURNAL',
  /** Set to `1` inside the Docker sandbox image. */
  sandbox: 'LOOPRIG_SANDBOX',
  /** Set to `1` in harness processes spawned by `looprig run`. */
  driver: 'LOOPRIG_DRIVER',
  /** The run a driver iteration belongs to. */
  run: 'LOOPRIG_RUN',
  /** Fixed ISO timestamp for reproducible tests. */
  now: 'LOOPRIG_NOW',
  /** Escape hatch for tests: allow approvals from agent processes. */
  allowAgentApproval: 'LOOPRIG_ALLOW_AGENT_APPROVAL',
  /** Set to `1` while gate commands run. */
  gate: 'LOOPRIG_GATE',
  /** Where this user's signing key is kept, instead of `~/.looprig/keys`. */
  keys: 'LOOPRIG_KEYS',
  /** The convention for switching colour off: set to anything. */
  noColor: 'NO_COLOR',
  /** The convention for switching colour on where it would be off. */
  forceColor: 'FORCE_COLOR',
  /** Set by some terminals to `<foreground>;<background>` colour numbers. */
  terminalColors: 'COLORFGBG',
} as const;

export type EnvName = (typeof ENV)[keyof typeof ENV];

/**
 * Reads an environment variable, treating empty as unset. Takes any name
 * because harness markers (CLAUDECODE, GEMINI_CLI, …) are not looprig's own;
 * for looprig's variables pass a member of `ENV`, never a string literal.
 */
export function readEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === undefined || value === '' ? undefined : value;
}

export function envFlag(name: EnvName): boolean {
  return readEnv(name) === '1';
}

/**
 * The environment for a child process: this process's environment plus
 * looprig variables set for the child. Keys are restricted to `EnvName` so a
 * child never receives an unregistered looprig variable.
 */
export function childEnv(
  extra: Readonly<Partial<Record<EnvName, string>>> = {}
): NodeJS.ProcessEnv {
  return {...process.env, ...extra};
}

/**
 * Variables that mean "this process was spawned by an agent harness".
 * Human-only operations (approve, reject) refuse to run when any is set.
 */
export const AGENT_ENV_MARKERS: readonly string[] = [
  ENV.driver,
  // Whatever runs inside the sandbox is an agent, or was started by one.
  ENV.sandbox,
  'CLAUDECODE',
  'GEMINI_CLI',
  'CODEX_SANDBOX',
  'OPENCODE',
];

export function agentEnvMarker(): string | undefined {
  return AGENT_ENV_MARKERS.find(name => readEnv(name) !== undefined);
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Wall clock as ISO-8601, overridable with LOOPRIG_NOW for reproducible tests. */
export function nowIso(): string {
  const fixed = readEnv(ENV.now);
  if (fixed === undefined) return new Date().toISOString();
  // The value is written into the ledger as a timestamp, so it must be one.
  if (!ISO_INSTANT.test(fixed) || Number.isNaN(Date.parse(fixed))) {
    throw new LooprigError(
      `${ENV.now} is "${fixed}", which is not a timestamp.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Unset ${ENV.now}, or set it to an ISO-8601 instant such as 2026-01-02T03:04:05.000Z.`,
      }
    );
  }
  return fixed;
}
