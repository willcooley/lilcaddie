/**
 * The single source of truth for every environment variable looprig reads.
 * Reading env through `readEnv` keeps names in one place (DRY) and makes the
 * full surface greppable.
 */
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
 * Variables that mean "this process was spawned by an agent harness".
 * Human-only operations (approve, reject) refuse to run when any is set.
 */
export const AGENT_ENV_MARKERS: readonly string[] = [
  ENV.driver,
  'CLAUDECODE',
  'GEMINI_CLI',
  'CODEX_SANDBOX',
  'OPENCODE',
];

export function agentEnvMarker(): string | undefined {
  return AGENT_ENV_MARKERS.find(name => readEnv(name) !== undefined);
}

/** Wall clock as ISO-8601, overridable with LOOPRIG_NOW for reproducible tests. */
export function nowIso(): string {
  return readEnv(ENV.now) ?? new Date().toISOString();
}
