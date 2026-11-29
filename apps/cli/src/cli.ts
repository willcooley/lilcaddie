/**
 * The looprig command line.
 *
 * It is the human's interface. Agents use the MCP server; a person uses this
 * to start and inspect loops and — the part nothing else can do — to approve,
 * reject and abort them. Approval commands refuse to run inside an agent
 * process.
 *
 * `runCli` takes its arguments, working directory and output streams as
 * parameters and returns an exit code, so every command is testable without
 * starting a process.
 *
 * Exit codes: 0 success · 1 error · 2 the command worked and the answer is
 * "not yet" (gates failing, run not advanced).
 */
import * as fs from 'node:fs';
import {parseArgs} from 'node:util';
import {
  describeFailure,
  loadSigner,
  logActivity,
  openProject,
  openRecord,
  signingKeyLocked,
  type Signer,
} from '@looprig/core';
import {assertNever, errorChain} from '@looprig/shared';
import {
  EXIT_ERROR,
  EXIT_OK,
  UsageError,
  type CliIo,
  type Command,
  type Parsed,
  whoami,
} from './command.js';
import {PROJECT_COMMANDS} from './commands/project.js';
import {SETUP_COMMANDS} from './commands/setup.js';
import {UPDATE_COMMANDS} from './commands/update.js';
import {VIEW_COMMANDS} from './commands/view.js';
import {FLOW_COMMANDS} from './commands/flow.js';
import {RUN_COMMANDS} from './commands/run.js';
import {APPROVAL_COMMANDS} from './commands/approval.js';
import {RECORD_COMMANDS} from './commands/record.js';
import {MAP_COMMANDS} from './commands/map.js';
import {ARTIFACT_COMMANDS} from './commands/artifact.js';
import {LEDGER_COMMANDS} from './commands/ledger.js';
import {SYNC_COMMANDS} from './commands/sync.js';
import {HOOK_COMMANDS} from './commands/hooks.js';
import {SANDBOX_COMMANDS} from './commands/sandbox.js';
import {TUNE_COMMANDS} from './commands/tune.js';

export {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './command.js';
export type {CliIo} from './command.js';

/** Every command, in the order `looprig help` lists them. */
const COMMANDS: Readonly<Record<string, Command>> = {
  ...SETUP_COMMANDS,
  ...UPDATE_COMMANDS,
  ...FLOW_COMMANDS,
  ...PROJECT_COMMANDS,
  ...RUN_COMMANDS,
  ...APPROVAL_COMMANDS,
  ...RECORD_COMMANDS,
  ...MAP_COMMANDS,
  ...VIEW_COMMANDS,
  ...ARTIFACT_COMMANDS,
  ...LEDGER_COMMANDS,
  ...TUNE_COMMANDS,
  ...SYNC_COMMANDS,
  ...HOOK_COMMANDS,
  ...SANDBOX_COMMANDS,
};

/** The version in this package's own manifest: the one place it is stated. */
function cliVersion(): string {
  const manifest: unknown = JSON.parse(
    fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')
  );
  return typeof manifest === 'object' &&
    manifest !== null &&
    'version' in manifest &&
    typeof manifest.version === 'string'
    ? manifest.version
    : 'unknown';
}

function help(io: CliIo): void {
  io.out('looprig — loops, gates and memory for coding agents');
  io.out('');
  const width = Math.max(...Object.keys(COMMANDS).map(name => name.length));
  for (const [name, command] of Object.entries(COMMANDS)) {
    io.out(`  ${name.padEnd(width)}  ${command.summary}`);
  }
  io.out('');
  io.out(
    'looprig <command> --help shows a command’s usage; looprig --version, the version.'
  );
  io.out(
    'Exit codes: 0 ok · 1 error · 2 not yet (gates failing, not advanced).'
  );
}

/** Finds the command named by the first one or two words. */
function resolve(
  argv: readonly string[]
): {name: string; command: Command; rest: string[]} | null {
  const two = `${argv[0] ?? ''} ${argv[1] ?? ''}`;
  if (Object.hasOwn(COMMANDS, two)) {
    const command = COMMANDS[two];
    if (command !== undefined) return {name: two, command, rest: argv.slice(2)};
  }
  const one = argv[0] ?? '';
  if (Object.hasOwn(COMMANDS, one)) {
    const command = COMMANDS[one];
    if (command !== undefined) return {name: one, command, rest: argv.slice(1)};
  }
  return null;
}

/** How one command ended: its exit code and, if it failed, why. */
interface Ended {
  readonly code: number;
  readonly failure?: {errorCode: string | undefined; errorMessage: string};
  /** False for `--help`, which is not a use of the command. */
  readonly record: boolean;
}

/**
 * Runs one command line. Never throws: every failure is reported on `io.err`
 * and returned as an exit code.
 *
 * Every command is also written to the project's activity record, with its
 * arguments, whether it worked and the error if it did not.
 */
export async function runCli(
  argv: readonly string[],
  io: CliIo
): Promise<number> {
  if (argv.length === 0 || argv[0] === 'help' || argv[0] === '--help') {
    help(io);
    return EXIT_OK;
  }
  if (argv[0] === '--version' || argv[0] === 'version') {
    io.out(cliVersion());
    return EXIT_OK;
  }
  const found = resolve(argv);
  const startedAt = performance.now();
  let ended: Ended;
  if (found === null) {
    const message = `unknown command "${argv.slice(0, 2).join(' ')}".`;
    io.err(`looprig: ${message}`);
    io.err('Run `looprig help` for the list of commands.');
    ended = {
      code: EXIT_ERROR,
      failure: {errorCode: undefined, errorMessage: message},
      record: true,
    };
  } else {
    ended = await execute(found, io);
  }
  if (ended.record && found?.command.unrecorded !== true) {
    const outcome = logActivity(
      io.cwd,
      {
        source: 'cli',
        name: found?.name ?? 'unknown',
        args: found?.rest ?? argv,
        ok: ended.failure === undefined,
        ...ended.failure,
        durationMs: performance.now() - startedAt,
      },
      `cli:${whoami()}`
    );
    // No project means nowhere to record; anything else the user should know.
    if (!outcome.recorded && !outcome.noProject) {
      io.err(`looprig: this command was not recorded: ${outcome.problem}`);
    }
  }
  return ended.code;
}

/**
 * The person's signing key, unlocked with a passphrase they type now, for a
 * command that signs. Undefined when the key has no passphrase or there is
 * no key: the engine then reads it, or signs nothing, as it would anyway.
 *
 * With no terminal the key stays locked, and the engine refuses when it
 * comes to sign: after it has refused an agent for being one, which is the
 * more useful thing to be told.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a wrong passphrase, before
 *     anything is done.
 */
async function unlockedSigner(
  io: CliIo
): Promise<(() => Signer | null) | undefined> {
  if (!signingKeyLocked() || io.secret === undefined) return undefined;
  const signer = loadSigner(
    await io.secret('Passphrase for your signing key: ')
  );
  return () => signer;
}

/** Runs a resolved command and reports how it ended. Never throws. */
async function execute(
  found: {name: string; command: Command; rest: string[]},
  io: CliIo
): Promise<Ended> {
  const {command} = found;
  let release: (() => void) | undefined;
  try {
    let parsed: Parsed;
    try {
      parsed = parseArgs({
        args: found.rest,
        options: {...command.options, help: {type: 'boolean'}},
        allowPositionals: true,
        strict: true,
      });
    } catch (error) {
      // parseArgs reports an unknown or malformed option.
      throw new UsageError(errorChain(error));
    }
    if (parsed.values['help'] === true) {
      io.out(`${command.summary}\n\n  ${command.usage}`);
      return {code: EXIT_OK, record: false};
    }
    switch (command.needs) {
      case 'nothing':
        return {code: await command.run({io, args: parsed}), record: true};
      case 'record': {
        const record = openRecord(io.cwd);
        release = () => {
          record.close();
        };
        const code = await command.run({io, args: parsed, record});
        return {code, record: true};
      }
      case 'project': {
        const session = openProject(io.cwd, {
          actor: `cli:${whoami()}`,
          signer: command.signs === true ? await unlockedSigner(io) : undefined,
        });
        release = () => {
          session.close();
        };
        const code = await command.run({
          io,
          args: parsed,
          engine: session.engine,
        });
        return {code, record: true};
      }
      default:
        return assertNever(command, 'command');
    }
  } catch (error) {
    if (error instanceof UsageError) {
      io.err(`looprig: ${error.message}`);
      io.err(`usage: ${command.usage}`);
    } else {
      io.err(`looprig: ${errorChain(error)}`);
    }
    return {code: EXIT_ERROR, failure: describeFailure(error), record: true};
  } finally {
    // Released before the caller records the command, which opens the store
    // itself.
    release?.();
  }
}
