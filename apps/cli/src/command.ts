/**
 * What every command is built from: the I/O it is given, the shape of a
 * command, exit codes, and the helpers commands share.
 *
 * Commands live in `commands/`, one file per group. `cli.ts` assembles them
 * and runs one. This module imports neither.
 */
import * as os from 'node:os';
import {type ParseArgsConfig} from 'node:util';
import {
  codeMapBriefing,
  describeAppBrief,
  isOnboarding,
  describeStatus,
  relevantMemories,
  trustProblem,
  type Engine,
  type GateResult,
  type ProjectRecord,
} from '@looprig/core';
import {ENV, envFlag, firstLine, readEnv} from '@looprig/shared';

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
/** The command ran; the answer is "not yet". */
export const EXIT_NOT_YET = 2;

export interface CliIo {
  /** Directory the command acts in. */
  readonly cwd: string;
  out(text: string): void;
  err(text: string): void;
  /** Reads all of standard input. Only `hook` uses it. */
  stdin?(): Promise<string>;
  /**
   * Asks the person at the terminal for a secret, without showing what they
   * type. Absent when there is no terminal, and so no person to ask: a
   * command that needs one then refuses. There is deliberately no other way
   * to supply a secret.
   */
  readonly secret?: (prompt: string) => Promise<string>;
  /**
   * True when a person is at a terminal: standard input and the error
   * stream are both one. A command only a person may run is refused
   * without it. An agent's shell tool pipes both, and a variable cannot
   * make a pipe a terminal, which is why this is asked of the streams and
   * not of the environment.
   */
  readonly attended?: boolean;
  /**
   * True when what the repository defines may be run without asking whether
   * a person has agreed to it. Only tests set it, for projects they have
   * just written themselves. The command line never does: it runs a
   * repository's loops and gates only once `looprig trust` has been run for
   * them (see `trustProblem` in `@looprig/core`).
   */
  readonly trustsDefinitions?: boolean;
  /**
   * Runs a looprig command line in the sandbox, for a repository that keeps
   * its record there, and gives its exit code. What it prints goes straight
   * to this process's output. Absent where nothing can be started (the
   * tests' default): commands then use the repository's own store.
   */
  readonly inSandbox?: (request: SandboxRequest) => Promise<number>;
  /**
   * Resolves when the person asks a command that keeps running to stop
   * (Ctrl+C). Only `view` uses it; without it, `view` stops at once.
   */
  untilStopped?(): Promise<void>;
}

/** One looprig command line to run in the sandbox. */
export interface SandboxRequest {
  /** The repository root on this machine. */
  readonly root: string;
  /** The image to run, when the repository names one. */
  readonly image: string | undefined;
  /** The command line, without `looprig` itself. */
  readonly argv: readonly string[];
  /** What the command reads from standard input, when it reads any. */
  readonly input?: string | undefined;
  /**
   * The command comes from a person, not an agent: nothing on this machine
   * says a harness started it. Human-only commands are then allowed there.
   */
  readonly human?: boolean | undefined;
  /**
   * A port the command listens on, to be reachable at the same number on
   * this machine: the viewer's.
   */
  readonly publish?: number | undefined;
  /** The command signs, so it is given the person's keys to read. */
  readonly keys?: boolean | undefined;
}

export type Options = NonNullable<ParseArgsConfig['options']>;

export interface Parsed {
  readonly positionals: readonly string[];
  readonly values: Readonly<
    Record<string, string | boolean | string[] | undefined>
  >;
}

export interface CommandBase {
  readonly usage: string;
  readonly summary: string;
  readonly options?: Options;
  /**
   * True for a command that is not itself written to the activity record.
   * Only `hook`: a harness runs it around every tool call, and it records
   * those tool calls itself.
   */
  readonly unrecorded?: true;
  /**
   * True for a command that records what only a person may do, and so signs
   * it. The person is asked for their key's passphrase before it runs.
   */
  readonly signs?: true;
  /**
   * True for a command only a person may run although it signs nothing:
   * making a key, enrolling one, installing the hooks. Like a command that
   * signs, it is refused where nobody is at a terminal.
   */
  readonly humanOnly?: true;
}

/**
 * Whether what the repository defines is run only if a person has agreed to
 * it. Not inside the sandbox: there the definitions are run in a container,
 * and what they have run on the person's machine is asked about on that
 * machine, before it is sent.
 */
export function requiresTrust(io: CliIo): boolean {
  return io.trustsDefinitions !== true && !envFlag(ENV.sandbox);
}

/**
 * Why a repository's skills and commands may not be copied into the
 * harnesses, or null when they may: nobody has agreed to what the
 * repository defines. A skill is what every later session is told, and a
 * command may carry lines a harness runs; a cloned repository's are a
 * stranger's until a person has read them.
 */
export function unsyncable(io: CliIo, root: string): string | null {
  return requiresTrust(io) ? trustProblem(root) : null;
}

/** Said where a sync is left out for that reason. */
export const SYNC_AFTER_TRUST =
  'Read them, run `looprig trust`, then `looprig sync` writes them out.';

/** Whether only a person, at a terminal, may run this command. */
export function isHumanOnly(command: CommandBase): boolean {
  return command.signs === true || command.humanOnly === true;
}

/**
 * What a command is given depends on what it needs: a project's engine, only
 * its record (the ledger and the activity, readable even when a definition is
 * broken), or nothing. The type makes "no engine" unrepresentable as anything
 * a command could call by mistake.
 */
export type Command =
  | (CommandBase & {
      readonly needs: 'project';
      run(context: {
        readonly io: CliIo;
        readonly args: Parsed;
        readonly engine: Engine;
      }): number | Promise<number>;
    })
  | (CommandBase & {
      readonly needs: 'record';
      run(context: {
        readonly io: CliIo;
        readonly args: Parsed;
        readonly record: ProjectRecord;
      }): number | Promise<number>;
    })
  | (CommandBase & {
      readonly needs: 'nothing';
      run(context: {
        readonly io: CliIo;
        readonly args: Parsed;
      }): number | Promise<number>;
    });

/** How much of a passing gate's message one line of output holds. */
const MAX_PASS_MESSAGE_CHARS = 300;

/**
 * What the status and the gates call by their MCP tool names, as commands.
 * Printed with the status, because an agent at a terminal has only these.
 */
export const TERMINAL_NAMES =
  'From a terminal: loop_status is `looprig status`, loop_advance is `looprig advance`, gate_check is `looprig check`, evidence_add is `looprig evidence add`, evidence_observe is `looprig observe`, output_set is `looprig output set`, decision_record is `looprig decide`, memory_write is `looprig memory add`.';

/**
 * One gate result as a line: passed, failed, could not be judged, or — for a
 * gate in observe mode — found something that does not block.
 */
export function resultLine(result: GateResult): string {
  // What a passing gate found is the proof of the phase: say it, in a line.
  if (result.pass) {
    const found = firstLine(result.message, MAX_PASS_MESSAGE_CHARS);
    return found === '' ? `✓ ${result.gate}` : `✓ ${result.gate} — ${found}`;
  }
  if (!result.enforced) {
    return `~ ${result.gate} (observed only, does not block) — ${result.message}`;
  }
  return result.evaluated
    ? `✗ ${result.gate} — ${result.message}`
    : `? ${result.gate} (could not be judged) — ${result.message}`;
}

/** Thrown for a command line that cannot be understood. */
export class UsageError extends Error {}

export function text(args: Parsed, name: string): string | undefined {
  const value = args.values[name];
  return typeof value === 'string' ? value : undefined;
}

/** A non-empty option value; an empty one counts as not given. */
export function nonEmpty(args: Parsed, name: string): string | undefined {
  const value = text(args, name);
  return value === undefined || value.trim() === '' ? undefined : value;
}

/**
 * A whole-number option, or undefined when it was not given.
 *
 * @throws UsageError if the value is not a whole number of at least `min`.
 */
export function whole(args: Parsed, name: string, min = 1): number | undefined {
  const raw = text(args, name);
  if (raw === undefined) return undefined;
  if (!/^\d+$/.test(raw) || Number(raw) < min) {
    throw new UsageError(
      `--${name} must be a whole number of at least ${min}, got "${raw}".`
    );
  }
  return Number(raw);
}

export function required(args: Parsed, index: number, what: string): string {
  const value = args.positionals[index];
  if (value === undefined || value === '') {
    throw new UsageError(`Missing ${what}.`);
  }
  return value;
}

export function whoami(): string {
  // Run in the sandbox for someone: the host's looprig says who.
  const named = readEnv(ENV.user);
  if (named !== undefined) return named;
  try {
    return os.userInfo().username;
  } catch {
    // No user database entry (some containers): fall back to a fixed label.
    return 'human';
  }
}

/**
 * Prints where things stand, with what the code map says about the work in
 * hand: an agent without looprig's MCP server reads this instead.
 */
export async function printStatus(io: CliIo, engine: Engine): Promise<void> {
  const view = engine.status();
  const {cursor} = view;
  // The cursor is "running" for as long as it points at a live run, which
  // reads wrongly beside a run that is waiting: say what the run is doing.
  const waiting =
    view.run !== null &&
    view.run.status !== 'active' &&
    cursor.status === 'running'
      ? ` (its run is ${view.run.status})`
      : '';
  io.out(
    `cursor ${cursor.id} · epoch ${cursor.epoch} · ${cursor.status}${waiting} · hops ${cursor.hops}`
  );
  io.out('');
  io.out(
    describeStatus(
      view,
      relevantMemories(engine, view),
      await codeMapBriefing(engine, view),
      describeAppBrief(engine.appContext(), isOnboarding(view.run))
    )
  );
  if (view.run !== null) {
    io.out('');
    io.out(TERMINAL_NAMES);
  }
}
