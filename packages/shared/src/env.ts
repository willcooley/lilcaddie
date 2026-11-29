/**
 * The single source of truth for every environment variable looprig reads.
 * Reading env through `readEnv` keeps names in one place and makes the
 * full surface greppable.
 */
import * as os from 'node:os';

import {LooprigError} from './errors.js';

export const ENV = {
  /** Overrides project root discovery. */
  root: 'LOOPRIG_ROOT',
  /**
   * Overrides where a person's own looprig files are kept (by default
   * `~/.looprig`): their keys, and what they have chosen to trust.
   */
  home: 'LOOPRIG_HOME',
  /** Overrides the state store path. */
  db: 'LOOPRIG_DB',
  /** SQLite journal mode: `delete` (default) or `wal`. */
  journal: 'LOOPRIG_JOURNAL',
  /** Set to `1` inside the Docker sandbox image. */
  sandbox: 'LOOPRIG_SANDBOX',
  /**
   * Set to `1`, with `LOOPRIG_SANDBOX`, when the host's looprig runs a
   * person's own command in the sandbox for them: the person was checked on
   * the host, so being in the sandbox does not make the command an agent's.
   */
  sandboxHuman: 'LOOPRIG_SANDBOX_HUMAN',
  /**
   * Who a command is run for, when the host's looprig runs it in the
   * sandbox: the name the record gives, in place of the container's user.
   * A label, not proof of anything; a signature is the proof.
   */
  user: 'LOOPRIG_USER',
  /**
   * Where commands are sent to be run, instead of being run here: the
   * address of the runner the host's looprig started, for looprig in the
   * sandbox. Set by looprig itself.
   */
  runner: 'LOOPRIG_RUNNER',
  /**
   * The secret a request to the sandbox helper's hook server must carry.
   * Given to the helper by the host's looprig when it starts it.
   */
  helperToken: 'LOOPRIG_HELPER_TOKEN',
  /** Set to `1` in harness processes spawned by `looprig run`. */
  driver: 'LOOPRIG_DRIVER',
  /** The run a driver iteration belongs to. */
  run: 'LOOPRIG_RUN',
  /**
   * Overrides where a person's list of applications is kept (by default
   * `~/.looprig/applications.json`): the repositories the viewer shows
   * together.
   */
  applications: 'LOOPRIG_APPLICATIONS',
  /** Fixed ISO timestamp for reproducible tests. */
  now: 'LOOPRIG_NOW',
  /** Set to `1` while gate commands run. */
  gate: 'LOOPRIG_GATE',
  /**
   * The agent name a harness session sends and listens as, instead of its
   * harness's name: `claude:reviewer` rather than `claude`.
   */
  agent: 'LOOPRIG_AGENT',
  /**
   * Stands in for the user's home directory: where each harness's own
   * settings are, for an installation that serves every repository on the
   * machine. For tests, and for a machine whose harnesses keep their
   * settings somewhere else. looprig's own folder is `home`, above.
   */
  userHome: 'LOOPRIG_USER_HOME',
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

/** The user's home directory, or `LOOPRIG_USER_HOME` when that is set. */
export function userHome(): string {
  return readEnv(ENV.userHome) ?? os.homedir();
}

export function envFlag(name: EnvName): boolean {
  return readEnv(name) === '1';
}

/**
 * looprig variables a child process never inherits. Each says something
 * about the process that holds it which is not true of what it starts: that
 * a person is acting (`sandboxHuman`, `user`), or where a secret-bearing
 * service of looprig's own is (`runner`, `helperToken`). A child that needs
 * one is given it by name, in `extra`.
 */
const NOT_INHERITED: readonly EnvName[] = [
  ENV.sandboxHuman,
  ENV.user,
  ENV.runner,
  ENV.helperToken,
];

/**
 * On Windows, tells `cmd.exe` and `CreateProcess` callers that honour it
 * not to look for a program in the current directory before `PATH`. Without
 * it a `pnpm.cmd` in a repository is run in place of the real one by any
 * command line that names `pnpm`.
 */
const NO_CURRENT_DIRECTORY_LOOKUP = 'NoDefaultCurrentDirectoryInExePath';

/**
 * The environment for a child process: this process's environment, without
 * the looprig variables that must not be passed on, plus those set for the
 * child. Keys are restricted to `EnvName` so a child never receives an
 * unregistered looprig variable.
 */
export function childEnv(
  extra: Readonly<Partial<Record<EnvName, string>>> = {}
): NodeJS.ProcessEnv {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !NOT_INHERITED.some(dropped => dropped === name)
    )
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
 * Variables that mean "this process was spawned by an agent harness".
 * Human-only operations (approve, reject) refuse to run when any is set.
 */
export const AGENT_ENV_MARKERS: readonly string[] = [
  ENV.driver,
  // What a gate's command starts is part of a run, never a person.
  ENV.gate,
  // Whatever runs inside the sandbox is an agent, or was started by one.
  ENV.sandbox,
  'CLAUDECODE',
  'GEMINI_CLI',
  'CODEX_SANDBOX',
  'OPENCODE',
];

export function agentEnvMarker(): string | undefined {
  return AGENT_ENV_MARKERS.find(
    name =>
      readEnv(name) !== undefined &&
      // In the sandbox on a person's behalf: see `ENV.sandboxHuman`.
      !(name === ENV.sandbox && envFlag(ENV.sandboxHuman))
  );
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
