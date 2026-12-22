import * as os from 'node:os';
import {type ParseArgsConfig} from 'node:util';
import {
  codeMapBriefing,
  describeAppBrief,
  isOnboarding,
  describeStatus,
  recordExposure,
  relevantMemories,
  shownMemories,
  TOOL_COMMANDS,
  forTerminal,
  trustProblem,
  type Engine,
  type GateResult,
  type ProjectRecord,
} from '@lilcaddie/core';
import {
  ENV,
  agentEnvMarker,
  firstLine,
  inSandbox,
  readEnv,
  type RunId,
} from '@lilcaddie/shared';

import type {GhRun} from './commands/github.js';

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
export const EXIT_NOT_YET = 2;

export interface CliIo {
  readonly cwd: string;
  out(text: string): void;
  err(text: string): void;
  stdin?(): Promise<string>;
  readonly secret?: (prompt: string) => Promise<string>;
  readonly attended?: boolean;
  /** What `out` writes is read by a person at a terminal, not piped or kept in a file. */
  readonly terminal?: boolean;
  readonly trustsDefinitions?: boolean;
  /** lilcaddie was started by its Claude Code plugin, which gives Claude Code the hooks and the MCP server itself. */
  readonly fromPlugin?: boolean;
  readonly inSandbox?: (request: SandboxRequest) => Promise<number>;
  untilStopped?(): Promise<void>;
  /** Runs the `gh` program. A test gives recorded answers here; left out, the real program is run. */
  readonly gh?: GhRun;
}

export interface SandboxRequest {
  readonly root: string;
  readonly image: string | undefined;
  readonly argv: readonly string[];
  readonly input?: string | undefined;
  readonly human?: boolean | undefined;
  readonly publish?: number | undefined;
  readonly keys?: boolean | undefined;
  /** The command is for a run kept on a record of its own, and `settles` says it may change where that run stands. */
  readonly kept?: {readonly run: RunId; readonly settles: boolean} | undefined;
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
  readonly unrecorded?: true;
  /** A person's command whose record is signed: their key is unlocked first, and given to the sandbox. It implies `humanOnly`. */
  readonly signs?: true;
  readonly humanOnly?: true;
  readonly json?: true;
  /** Takes --kept <run id>: it can be given a run that stopped on a record of its own. */
  readonly kept?: true;
  /** Its words are joined into one text, so any number of them may be given without quotes. */
  readonly joinsWords?: true;
}

const OTHER_FORM = ' | lilcaddie ';
const BARE_DASHES = /(?:^|[\s[(])--(?=[\s\])]|$)/;
const OPTION_GROUP = /\[--[^[\]]*\](?:\.\.\.)?/g;
const OPTION = /--[\w-]+(?: (?:<[^>]*>|[\w.|-]+))?(?:\.\.\.)?/g;
const WORD = /\[<[^\]]*\]|"?<[^>]*>"?(?:\.\.\.)?/g;

/**
 * How many words a command takes besides its options, read from its usage
 * line: `<name>` and `[<name>]` are one each, and `...` after one, or a bare
 * `--`, means any number.
 */
export function wordsTaken(command: CommandBase): number | 'any' {
  if (command.joinsWords === true) return 'any';
  let usage = command.usage.split(OTHER_FORM)[0] ?? '';
  if (BARE_DASHES.test(usage)) return 'any';
  let before: string;
  do {
    before = usage;
    usage = usage.replace(OPTION_GROUP, '');
  } while (usage !== before);
  const words = usage.replace(OPTION, '').match(WORD) ?? [];
  return words.some(word => word.includes('...')) ? 'any' : words.length;
}

export function requiresTrust(io: CliIo): boolean {
  return io.trustsDefinitions !== true && !inSandbox();
}

export function unsyncable(io: CliIo, root: string): string | null {
  return requiresTrust(io) ? trustProblem(root) : null;
}

export const SYNC_AFTER_TRUST =
  'Read them, then run `lilcaddie trust`: it writes them out for the harnesses agents.toml names. Where there is no agents.toml, `lilcaddie sync` does that afterwards.';

export function isHumanOnly(command: CommandBase): boolean {
  return command.signs === true || command.humanOnly === true;
}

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

const MAX_PASS_MESSAGE_CHARS = 300;

const NAMED_AT_A_TERMINAL = [
  'loop_status',
  'loop_advance',
  'gate_check',
  'evidence_add',
  'evidence_observe',
  'output_set',
  'decision_record',
  'memory_write',
] as const;

export const TERMINAL_NAMES = `From a terminal: ${NAMED_AT_A_TERMINAL.map(
  tool =>
    `${tool} is \`${(TOOL_COMMANDS[tool] ?? '').split(/ [<-]/)[0] ?? ''}\``
).join(', ')}.`;

export function resultLine(result: GateResult): string {
  const message = forTerminal(result.message);
  if (result.pass) {
    const found = firstLine(message, MAX_PASS_MESSAGE_CHARS);
    return found === '' ? `✓ ${result.gate}` : `✓ ${result.gate} — ${found}`;
  }
  if (!result.enforced) {
    return `~ ${result.gate} (observed only, does not block) — ${message}`;
  }
  return result.evaluated
    ? `✗ ${result.gate} — ${message}`
    : `? ${result.gate} (could not be judged) — ${message}`;
}

export class UsageError extends Error {}

export function text(args: Parsed, name: string): string | undefined {
  const value = args.values[name];
  return typeof value === 'string' ? value : undefined;
}

export function each(args: Parsed, name: string): string[] {
  const value = args.values[name];
  return Array.isArray(value) ? value : [];
}

export function nonEmpty(args: Parsed, name: string): string | undefined {
  const value = text(args, name);
  return value === undefined || value.trim() === '' ? undefined : value;
}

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

const PLAIN_WORD = /^[^\s"'`$\\]+$/;

/**
 * The words after `--` as one command line. The shell that started lilcaddie took the quotes off each word, so a word
 * that holds a space or a quote is quoted again here. One word alone is the whole command line, as it was typed.
 */
export function commandLine(words: readonly string[]): string {
  const [only = ''] = words;
  if (words.length <= 1) return only.trim();
  const escaped = process.platform === 'win32' ? /(")/g : /(["\\$`])/g;
  return words
    .map(word =>
      PLAIN_WORD.test(word) ? word : `"${word.replace(escaped, '\\$1')}"`
    )
    .join(' ');
}

export function whoami(): string {
  const named = readEnv(ENV.user);
  if (named !== undefined) return named;
  try {
    return os.userInfo().username;
  } catch {
    return 'human';
  }
}

export function recordStatusShown(engine: Engine): void {
  if (agentEnvMarker() === undefined) return;
  const view = engine.status();
  recordExposure(engine, view, relevantMemories(engine, view), 'cli');
}

export async function printStatus(io: CliIo, engine: Engine): Promise<void> {
  recordStatusShown(engine);
  const view = engine.status();
  const {memories, faded} = shownMemories(engine, view);
  const {cursor} = view;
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
    forTerminal(
      describeStatus(
        view,
        memories,
        await codeMapBriefing(engine, view),
        describeAppBrief(engine.appContext(), isOnboarding(view.run)),
        faded
      )
    )
  );
  if (view.run !== null) {
    io.out('');
    io.out(TERMINAL_NAMES);
  }
}
