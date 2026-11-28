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
  describeStatus,
  relevantMemories,
  type Engine,
  type ProjectRecord,
} from '@looprig/core';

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
  try {
    return os.userInfo().username;
  } catch {
    // No user database entry (some containers): fall back to a fixed label.
    return 'human';
  }
}

export function printStatus(io: CliIo, engine: Engine): void {
  const view = engine.status();
  const {cursor} = view;
  io.out(
    `cursor ${cursor.id} · epoch ${cursor.epoch} · ${cursor.status} · hops ${cursor.hops}`
  );
  io.out('');
  io.out(describeStatus(view, relevantMemories(engine, view)));
}
