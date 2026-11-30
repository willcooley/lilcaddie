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
  findProjectRoot,
  loadSigner,
  logActivity,
  openProject,
  openRecord,
  signingKeyLocked,
  trustProblem,
  type Signer,
} from '@looprig/core';
import {
  readSandboxImage,
  readSandboxSetting,
  toSandboxPaths,
} from '@looprig/harness';
import {
  ENV,
  LooprigError,
  agentEnvMarker,
  assertNever,
  envFlag,
  errorChain,
} from '@looprig/shared';
import {
  EXIT_ERROR,
  EXIT_OK,
  UsageError,
  isHumanOnly,
  requiresTrust,
  type CliIo,
  type Command,
  type Parsed,
  whoami,
} from './command.js';
import {PROJECT_COMMANDS} from './commands/project.js';
import {INSTALL_COMMANDS} from './commands/install.js';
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
import {askCommands} from './commands/ask.js';
import {DOCTOR_COMMANDS} from './commands/doctor.js';
import {HUB_COMMANDS} from './commands/hub.js';
import {A2A_COMMANDS} from './commands/a2a.js';

export {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './command.js';
export type {CliIo} from './command.js';

/**
 * The commands as `looprig help` lists them: grouped by what a person is
 * trying to do, the everyday ones first.
 */
const GROUPS: ReadonlyArray<
  readonly [title: string, commands: Readonly<Record<string, Command>>]
> = [
  [
    'Install looprig, set a repository up, and keep both working',
    {
      ...INSTALL_COMMANDS,
      ...SETUP_COMMANDS,
      ...DOCTOR_COMMANDS,
      // Given the commands when it runs: they are assembled just below.
      ...askCommands(() => COMMANDS),
      ...UPDATE_COMMANDS,
    },
  ],
  ['Flows: ready-made ways of working, and your own', FLOW_COMMANDS],
  ['Definitions, and where things stand', PROJECT_COMMANDS],
  ['Run a loop', RUN_COMMANDS],
  ['What only a person decides', APPROVAL_COMMANDS],
  ['Record what happened', RECORD_COMMANDS],
  ['Know the code', MAP_COMMANDS],
  [
    'Watch the work, and let agents talk',
    {
      ...VIEW_COMMANDS,
      ...HUB_COMMANDS,
      ...A2A_COMMANDS,
    },
  ],
  [
    'Check the record',
    {
      ...ARTIFACT_COMMANDS,
      ...LEDGER_COMMANDS,
      ...TUNE_COMMANDS,
    },
  ],
  [
    'Wire a harness in, and the sandbox',
    {
      ...SYNC_COMMANDS,
      ...HOOK_COMMANDS,
      ...SANDBOX_COMMANDS,
    },
  ],
];

/** Every command, by name. */
const COMMANDS: Readonly<Record<string, Command>> = Object.fromEntries(
  GROUPS.flatMap(([, commands]) => Object.entries(commands))
);

/** A command a harness or looprig itself runs: named in help, not explained. */
function isPlumbing(command: Command): boolean {
  return /Called by a harness|Not for a person/.test(command.summary);
}

/** A summary's opening, enough to choose a command by: `--help` has the rest. */
function opening(summary: string): string {
  // A sentence ends at a full stop that a space follows: the dot in
  // `agents.toml` or `.looprig/` ends nothing.
  const sentences = summary.split(/(?<=[.!?])\s+/);
  let shown = '';
  for (const sentence of sentences) {
    shown += `${shown === '' ? '' : ' '}${sentence}`;
    // "Human only." alone says who, not what; take the sentence after it too.
    if (shown.trim().length >= HELP_OPENING_CHARS) break;
  }
  return shown.trim() || summary;
}

/** A summary's opening is at least this long before help stops reading it. */
const HELP_OPENING_CHARS = 28;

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
  io.out('Start here:');
  io.out(
    '  looprig install                    install looprig for you, in every repository'
  );
  io.out('  looprig setup                      set this repository up');
  io.out('  looprig doctor                     check it is set up to work');
  io.out('  looprig start <loop> --goal "…"    start a piece of work');
  io.out(
    '  looprig status                     where it stands, and what to do now'
  );
  io.out('  looprig view                       watch it in a browser');
  io.out(
    '  looprig ask "<question>"           how to do something with looprig'
  );
  const width = Math.max(...Object.keys(COMMANDS).map(name => name.length));
  const plumbing: string[] = [];
  for (const [title, commands] of GROUPS) {
    const shown = Object.entries(commands).filter(([name, command]) => {
      if (isPlumbing(command)) plumbing.push(name);
      return !isPlumbing(command);
    });
    if (shown.length === 0) continue;
    io.out('');
    io.out(`${title}:`);
    for (const [name, command] of shown) {
      io.out(`  ${name.padEnd(width)}  ${opening(command.summary)}`);
    }
  }
  if (plumbing.length > 0) {
    io.out('');
    io.out(
      `Run by a harness or by looprig itself, not by you: ${plumbing.join(', ')}.`
    );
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
  if (
    ended.record &&
    found?.command.unrecorded !== true &&
    !recordIsElsewhere(io)
  ) {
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

/**
 * Where a command's project keeps its record, when that is the sandbox and
 * this process is not already in it.
 *
 * @returns null for a repository that uses its own store, where there is no
 *     project, and where nothing here can start the sandbox.
 * @throws LooprigError `E_INVALID_INPUT` for a sandbox setting that cannot
 *     be read: using the repository's store instead would split the record.
 */
function sandboxedProject(
  io: CliIo
): {root: string; image: string | undefined} | null {
  if (io.inSandbox === undefined || envFlag(ENV.sandbox)) return null;
  let root: string;
  try {
    root = findProjectRoot(io.cwd);
  } catch {
    // No project: the command says so itself, if it needs one.
    return null;
  }
  const setting = readSandboxSetting(root);
  // The image is this person's own choice, never the repository's.
  return setting === null ? null : {root, image: readSandboxImage(root)};
}

/**
 * Whether this repository's record is kept in the sandbox, so that nothing
 * may be written to the store here: not even that a command ran. True for a
 * sandbox setting that cannot be read, too. Never throws.
 */
function recordIsElsewhere(io: CliIo): boolean {
  try {
    return sandboxedProject(io) !== null;
  } catch {
    // An unreadable setting: where the record belongs is not known.
    return true;
  }
}

/**
 * A hook payload as the sandbox can read it: the repository's paths moved
 * to where it is mounted. Anything that is not JSON is passed on as it is,
 * for the hook to ignore.
 */
function hookPayloadForSandbox(raw: string, root: string): string {
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    // Not JSON: the hook treats it as an empty payload either way.
    return raw;
  }
  return JSON.stringify(toSandboxPaths(payload, root));
}

/**
 * The commands that may have a gate's command, a custom gate or a route's
 * command run: the ones a sandboxed repository's runner runs on this machine.
 */
const RUNS_DEFINITIONS: ReadonlySet<string> = new Set([
  'advance',
  'check',
  'observe',
  'route',
  'artifact render',
  'hook',
]);

const TRUST_HINT =
  'A person reads what its loops and gates would run, then runs `looprig trust` in their own terminal.';

/**
 * Runs a command in the sandbox instead of here, for a repository that
 * keeps its record there: every command that reads or writes the record,
 * and the hooks. Commands that set a repository up, and the sandbox's own,
 * run here as always.
 *
 * @returns undefined when the command is to run here.
 */
async function runInItsSandbox(
  found: {name: string; command: Command; rest: string[]},
  io: CliIo
): Promise<number | undefined> {
  const {command} = found;
  const isHook = found.name === 'hook';
  if (command.needs === 'nothing' && !isHook) return undefined;
  let project: ReturnType<typeof sandboxedProject>;
  try {
    project = sandboxedProject(io);
  } catch (error) {
    // A hook must never trap the agent: say why on stderr and let it go on.
    if (!isHook) throw error;
    io.err(`looprig: ${errorChain(error)}`);
    return EXIT_OK;
  }
  if (project === null || io.inSandbox === undefined) return undefined;
  const argv = [...found.name.split(' '), ...found.rest];
  // What the sandbox's looprig has run for a gate is run here, on this
  // machine, by the runner it is given. So it is here that a person must
  // have agreed to what the repository defines, before anything is sent.
  if (RUNS_DEFINITIONS.has(found.name) && requiresTrust(io)) {
    const problem = trustProblem(project.root);
    if (problem !== null) {
      if (isHook) {
        // A hook must never trap the agent: say why and let it go on.
        io.err(`looprig: the hook did nothing. ${problem} ${TRUST_HINT}`);
        return EXIT_OK;
      }
      throw new LooprigError(`Nothing was run. ${problem}`, {
        code: 'E_UNTRUSTED',
        hint: TRUST_HINT,
      });
    }
  }
  // A harness that a gate's own command started is not the agent doing the
  // loop's work: its hooks do nothing, here as in `handleHook`, which the
  // sandbox could not tell.
  if (isHook && envFlag(ENV.gate)) return EXIT_OK;
  if (!isHook) {
    // The rule the engine applies here, applied here: a person is whoever
    // no harness started. The sandbox is told, and a command that signs is
    // given the person's keys to read.
    const human = agentEnvMarker() === undefined;
    const keys = human && command.signs === true;
    return io.inSandbox({...project, argv, human, keys});
  }
  try {
    const raw = io.stdin === undefined ? '' : await io.stdin();
    await io.inSandbox({
      ...project,
      argv,
      input: hookPayloadForSandbox(raw, project.root),
    });
  } catch (error) {
    io.err(
      `looprig: the hook could not run in the sandbox: ${errorChain(error)}`
    );
  }
  // Always 0, as the hook itself does: its reply has said all there is.
  return EXIT_OK;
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
    if (isHumanOnly(command) && io.attended !== true) {
      // Before anything is opened or sent anywhere: what the engine checks
      // (no harness started this) an agent's shell can arrange; a terminal
      // on both streams it cannot.
      throw new LooprigError(
        `\`looprig ${found.name}\` is for a person, and nobody is at a terminal here.`,
        {
          code: 'E_HUMAN_ONLY',
          hint: 'If you are an agent: say what needs doing and end your turn; the person runs this themselves. If you are the person: run it in your own terminal, not through a pipe or a script.',
        }
      );
    }
    const elsewhere = await runInItsSandbox(found, io);
    // Recorded there, by the looprig that ran it.
    if (elsewhere !== undefined) return {code: elsewhere, record: false};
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
          requireTrust: requiresTrust(io),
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
