import * as fs from 'node:fs';
import {parseArgs} from 'node:util';
import {
  TRUST_HINT,
  agreementProblem,
  forTerminal,
  describeFailure,
  findProjectRoot,
  isLinkRefusal,
  loadProject,
  loadSigner,
  logActivity,
  openProject,
  openRecord,
  signingKeyLocked,
  trustProblem,
  type Signer,
} from '@lilcaddie/core';
import {
  parsePayload,
  projectDirectory,
  readSandboxImage,
  readSandboxSetting,
  toSandboxPaths,
} from '@lilcaddie/harness';
import {
  ENV,
  LilCaddieError,
  agentEnvMarker,
  assertNever,
  envFlag,
  errorChain,
  inSandbox,
  isIdOf,
  parseId,
  type HookEvent,
} from '@lilcaddie/shared';
import {
  EXIT_ERROR,
  EXIT_OK,
  UsageError,
  isHumanOnly,
  wordsTaken,
  requiresTrust,
  type CliIo,
  type Command,
  type Options,
  type Parsed,
  whoami,
} from './command.js';
import {showBanner} from './banner.js';
import {JSON_OPTION, JSON_OPTIONS, printJson} from './json.js';
import {closest, didYouMean, optionProblem} from './suggest.js';
import {NO_COLOR_FLAG} from './theme.js';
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
import {
  HOOK_COMMANDS,
  pluginHookStandsAside,
  sessionRoot,
} from './commands/hooks.js';
import {DRIVE_COMMANDS} from './commands/drive.js';
import {SANDBOX_COMMANDS} from './commands/sandbox.js';
import {SANDBOX_DISK_COMMANDS} from './commands/sandbox_disk.js';
import {TUNE_COMMANDS} from './commands/tune.js';
import {askCommands} from './commands/ask.js';
import {DOCTOR_COMMANDS} from './commands/doctor.js';
import {HUB_COMMANDS} from './commands/hub.js';
import {A2A_COMMANDS} from './commands/a2a.js';
import {BUNDLE_COMMANDS} from './commands/bundle.js';
import {CI_COMMANDS} from './commands/ci.js';
import {CLUBHOUSE_COMMANDS} from './commands/clubhouse.js';
import {PR_COMMANDS} from './commands/pr.js';
import {LAND_COMMANDS} from './commands/land.js';
import {AWAY_COMMANDS} from './commands/away.js';
import {BRIEF_COMMANDS} from './commands/brief.js';
import {REPORT_COMMANDS} from './commands/report.js';
import {DEMO_COMMANDS} from './commands/demo.js';
import {TRIAL_COMMANDS} from './commands/trial.js';
import {GATE_COMMANDS} from './commands/gate.js';
import {CHECKOUT_COMMANDS} from './commands/checkout.js';
import {CLAIM_COMMANDS} from './commands/claim.js';
import {GUARD_COMMANDS} from './commands/guard.js';
import {WAIVER_COMMANDS} from './commands/waiver.js';
import {STANDARDS_COMMANDS} from './commands/standards.js';
import {DESIGN_COMMANDS} from './commands/design.js';
import {DEVICE_COMMANDS} from './commands/device.js';
import {FILES_COMMANDS} from './commands/files.js';
import {WORK_COMMANDS} from './commands/work.js';

export {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './command.js';
export type {CliIo} from './command.js';

const GROUPS: ReadonlyArray<
  readonly [title: string, commands: Readonly<Record<string, Command>>]
> = [
  [
    'Install lilcaddie, set a repository up, and keep both working',
    {
      ...INSTALL_COMMANDS,
      ...SETUP_COMMANDS,
      ...DOCTOR_COMMANDS,
      ...DEMO_COMMANDS,
      ...askCommands(() => COMMANDS),
      ...UPDATE_COMMANDS,
    },
  ],
  ['Flows: ready-made ways of working, and your own', FLOW_COMMANDS],
  [
    'Definitions, and where things stand',
    {
      ...PROJECT_COMMANDS,
      ...BRIEF_COMMANDS,
      ...REPORT_COMMANDS,
      ...GATE_COMMANDS,
    },
  ],
  [
    'Rule packs: published standards, checked by fixed tests',
    STANDARDS_COMMANDS,
  ],
  ['A site’s theme', DESIGN_COMMANDS],
  ['Run a loop', RUN_COMMANDS],
  [
    'The queue: work waiting to be done',
    {
      ...WORK_COMMANDS,
      ...CHECKOUT_COMMANDS,
      ...FILES_COMMANDS,
      ...GUARD_COMMANDS,
      ...WAIVER_COMMANDS,
    },
  ],
  ['What only a person decides', {...APPROVAL_COMMANDS, ...DEVICE_COMMANDS}],
  ['Record what happened', RECORD_COMMANDS],
  ['Know the code', MAP_COMMANDS],
  [
    'Watch the work, and let agents talk',
    {
      ...VIEW_COMMANDS,
      ...AWAY_COMMANDS,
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
      ...CI_COMMANDS,
      ...PR_COMMANDS,
      ...LAND_COMMANDS,
      ...BUNDLE_COMMANDS,
      ...CLAIM_COMMANDS,
    },
  ],
  ['Send records to your organisation’s Clubhouse server', CLUBHOUSE_COMMANDS],
  [
    'Wire a harness in, and the sandbox',
    {
      ...SYNC_COMMANDS,
      ...HOOK_COMMANDS,
      ...TRIAL_COMMANDS,
      ...SANDBOX_COMMANDS,
      ...SANDBOX_DISK_COMMANDS,
      ...DRIVE_COMMANDS,
    },
  ],
];

const COMMANDS: Readonly<Record<string, Command>> = Object.fromEntries(
  GROUPS.flatMap(([, commands]) => Object.entries(commands))
);

export function commandNames(): readonly string[] {
  return Object.keys(COMMANDS);
}

function isPlumbing(command: Command): boolean {
  return /Called by a harness|Not for a person/.test(command.summary);
}

function opening(summary: string): string {
  const sentences = summary.split(/(?<=[.!?])\s+/);
  let shown = '';
  for (const sentence of sentences) {
    shown += `${shown === '' ? '' : ' '}${sentence}`;
    if (shown.trim().length >= HELP_OPENING_CHARS) break;
  }
  return shown.trim() || summary;
}

const HELP_OPENING_CHARS = 28;

const HELP_WORDS: ReadonlySet<string> = new Set(['help', '--help', '-h']);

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
  showBanner(io);
  io.out('lilcaddie — loops, gates and memory for coding agents');
  io.out('');
  io.out('Start here:');
  io.out(
    '  lilcaddie install                    install lilcaddie for you, in every repository'
  );
  io.out(
    '  lilcaddie demo                       see a loop run, in a temporary folder'
  );
  io.out('  lilcaddie setup                      set this repository up');
  io.out('  lilcaddie doctor                     check it is set up to work');
  io.out('  lilcaddie start <loop> --goal "…"    start a piece of work');
  io.out(
    '  lilcaddie status                     where it stands, and what to do now'
  );
  io.out('  lilcaddie view                       watch it in a browser');
  io.out(
    '  lilcaddie ask "<question>"           how to do something with lilcaddie'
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
      `Run by a harness or by lilcaddie itself, not by you: ${plumbing.join(', ')}.`
    );
  }
  io.out('');
  io.out(
    'lilcaddie help <command> (or <command> --help, -h) shows a command’s usage; lilcaddie --version, the version.'
  );
  io.out(
    `${NO_COLOR_FLAG} anywhere turns the colour off, as NO_COLOR and TERM=dumb do.`
  );
  io.out(
    'Exit codes: 0 ok · 1 error · 2 not yet (gates failing, not advanced).'
  );
}

function commandHelp(io: CliIo, command: Command): void {
  io.out(`${command.summary}\n\n  ${command.usage}`);
}

// What to say when the words name no command: the nearest commands, or the words a group takes.
function unknownCommand(argv: readonly string[]): readonly string[] {
  const first = argv[0] ?? '';
  if (first.startsWith('-')) {
    return [
      `unknown option "${first}".`,
      `Options go after the command, as in \`lilcaddie status --json\`; before one, lilcaddie takes only --help, --version and ${NO_COLOR_FLAG}.`,
    ];
  }
  const names = Object.keys(COMMANDS);
  const group = names
    .filter(name => name.startsWith(`${first} `))
    .map(name => name.slice(first.length + 1));
  const second = argv[1];
  if (group.length > 0 && (second === undefined || second.startsWith('-'))) {
    return [
      `"${first}" needs one more word: ${group.join(', ')}.`,
      `Run \`lilcaddie help ${first} ${group[0] ?? ''}\` for what one of them does.`,
    ];
  }
  const typed = group.length > 0 ? `${first} ${second ?? ''}` : first;
  const guess = didYouMean(
    closest(typed, names).map(name => `lilcaddie ${name}`)
  );
  return [
    `unknown command "${typed}".`,
    ...(guess === undefined ? [] : [guess]),
    'Run `lilcaddie help` for the list of commands.',
  ];
}

// What to say of a word past the ones a command takes; null when it takes them all.
function unexpectedWord(
  name: string,
  command: Command,
  words: readonly string[]
): string | null {
  const taken = wordsTaken(command);
  const extra = taken === 'any' ? undefined : words[taken];
  if (taken === 'any' || extra === undefined) return null;
  const under = Object.keys(COMMANDS).filter(other =>
    other.startsWith(`${name} `)
  );
  if (taken === 0 && under.length > 0) {
    const guess = didYouMean(
      closest(`${name} ${extra}`, under).map(other => `lilcaddie ${other}`)
    );
    return `\`lilcaddie ${name}\` has no "${extra}". ${guess ?? `It has ${under.map(other => other.slice(name.length + 1)).join(', ')}.`} Nothing was done.`;
  }
  const takes =
    taken === 0
      ? 'takes options only'
      : taken === 1
        ? 'takes one word'
        : `takes ${taken} words`;
  return `"${extra}" was not expected: \`lilcaddie ${name}\` ${takes}. Put text that has spaces in quotes, and a value after its option. Nothing was done.`;
}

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

interface Ended {
  readonly code: number;
  readonly failure?: {errorCode: string | undefined; errorMessage: string};
  readonly record: boolean;
}

export async function runCli(
  argv: readonly string[],
  io: CliIo
): Promise<number> {
  if (argv.length === 0 || HELP_WORDS.has(argv[0] ?? '')) {
    const asked = argv.slice(1);
    if (asked.length === 0) {
      help(io);
      return EXIT_OK;
    }
    const wanted = resolve(asked);
    if (wanted === null) {
      const [first, ...more] = unknownCommand(asked);
      io.err(`lilcaddie: ${first ?? ''}`);
      for (const line of more) io.err(line);
      return EXIT_ERROR;
    }
    commandHelp(io, wanted.command);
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
    const [message = '', ...more] = unknownCommand(argv);
    io.err(`lilcaddie: ${message}`);
    for (const line of more) io.err(line);
    ended = {
      code: EXIT_ERROR,
      failure: {errorCode: undefined, errorMessage: message},
      record: true,
    };
  } else {
    ended = await execute(
      found,
      found.name === 'hook' ? withInputKept(io) : io
    );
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
        ok: ended.failure === undefined && ended.code !== EXIT_ERROR,
        ...ended.failure,
        durationMs: performance.now() - startedAt,
      },
      `cli:${whoami()}`
    );
    if (!outcome.recorded && !outcome.noProject) {
      io.err(`lilcaddie: this command was not recorded: ${outcome.problem}`);
    }
  }
  return ended.code;
}

async function unlockedSigner(
  io: CliIo
): Promise<(() => Signer | null) | undefined> {
  if (!signingKeyLocked() || io.secret === undefined) return undefined;
  const signer = loadSigner(
    await io.secret('Passphrase for your signing key: ')
  );
  return () => signer;
}

function sandboxedProject(
  io: CliIo,
  cwd = io.cwd
): {root: string; image: string | undefined} | null {
  if (io.inSandbox === undefined || inSandbox()) return null;
  let root: string;
  try {
    root = findProjectRoot(cwd);
  } catch {
    return null;
  }
  const setting = readSandboxSetting(root);
  return setting === null ? null : {root, image: readSandboxImage(root)};
}

function recordIsElsewhere(io: CliIo): boolean {
  try {
    return sandboxedProject(io) !== null;
  } catch {
    return true;
  }
}

/** The same input for every reader of it: standard input can be read once only. */
function withInputKept(io: CliIo): CliIo {
  let input: Promise<string> | undefined;
  return {
    ...io,
    stdin: () => (input ??= io.stdin?.() ?? Promise.resolve('')),
  };
}

/** The folder whose project a hook is for, by the rule the hook itself goes by. */
async function hookDirectory(io: CliIo): Promise<string> {
  const raw = io.stdin === undefined ? '' : await io.stdin();
  return projectDirectory(parsePayload(raw).cwd ?? io.cwd, sessionRoot());
}

function hookPayloadForSandbox(raw: string, root: string): string {
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return raw;
  }
  return JSON.stringify(toSandboxPaths(payload, root));
}

/** Runs the project's own commands, which needs an agreement even where nothing is defined. */
const RULE_CHECK = 'map check';

const RUNS_DEFINITIONS: ReadonlySet<string> = new Set([
  'advance',
  'check',
  'observe',
  'route',
  'artifact render',
  'standards check',
  'hook',
  RULE_CHECK,
]);

const KEPT_OPTION = 'kept';

// The words of a command without --kept and its run id: what is run on the kept run's own record.
function withoutKept(rest: readonly string[]): string[] {
  const words: string[] = [];
  for (let index = 0; index < rest.length; index++) {
    const word = rest[index] ?? '';
    if (word === `--${KEPT_OPTION}`) {
      index += 1;
    } else if (!word.startsWith(`--${KEPT_OPTION}=`)) {
      words.push(word);
    }
  }
  return words;
}

async function runOnKeptRecord(
  found: {name: string; command: Command; rest: string[]},
  io: CliIo,
  asked: string
): Promise<number> {
  if (!isIdOf('run', asked)) {
    throw new UsageError(
      `"${asked}" is not a run id. \`lilcaddie sandbox kept\` lists the runs kept on records of their own.`
    );
  }
  if (inSandbox() || io.inSandbox === undefined) {
    throw new LilCaddieError(
      'Nothing was done: a run kept on a record of its own is reached from the person’s machine, which starts a container for it.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Run this in the repository itself, outside the sandbox.',
      }
    );
  }
  const root = findProjectRoot(io.cwd);
  const human = agentEnvMarker() === undefined;
  const settles = isHumanOnly(found.command) || found.command.signs === true;
  if (settles && !human) {
    throw new LilCaddieError(
      `\`lilcaddie ${found.name}\` answers a run, and that is for a person.`,
      {
        code: 'E_HUMAN_ONLY',
        hint: 'If you are an agent: say what waits and end your turn. `lilcaddie status --kept <run id>` reads it.',
      }
    );
  }
  return io.inSandbox({
    root,
    image: readSandboxImage(root),
    argv: [...found.name.split(' '), ...withoutKept(found.rest)],
    human,
    keys: human && found.command.signs === true,
    kept: {run: parseId('run', asked), settles},
  });
}

const WRITE_GUARD: HookEvent = 'pre-tool';

/** Whether a link in the place of a definition is what keeps the project from loading. */
function linkKeepsFromLoading(root: string): boolean {
  try {
    loadProject(root);
    return false;
  } catch (error) {
    // Any other reason leaves the hook as it is where nobody agreed, which the caller says.
    return isLinkRefusal(error);
  }
}

async function runInItsSandbox(
  found: {name: string; command: Command; rest: string[]},
  io: CliIo,
  parsed: Parsed
): Promise<number | undefined> {
  const {command} = found;
  const isHook = found.name === 'hook';
  const kept = command.kept === true ? parsed.values[KEPT_OPTION] : undefined;
  if (typeof kept === 'string') return runOnKeptRecord(found, io, kept);
  if (command.needs === 'nothing' && !isHook) return undefined;
  let project: ReturnType<typeof sandboxedProject>;
  try {
    project = sandboxedProject(io, isHook ? await hookDirectory(io) : io.cwd);
  } catch (error) {
    if (!isHook) throw error;
    io.err(`lilcaddie: ${errorChain(error)}`);
    return EXIT_OK;
  }
  if (project === null || io.inSandbox === undefined) return undefined;
  const argv = [...found.name.split(' '), ...found.rest];
  if (RUNS_DEFINITIONS.has(found.name) && requiresTrust(io)) {
    const problem =
      found.name === RULE_CHECK
        ? agreementProblem(project.root)
        : trustProblem(project.root);
    if (problem !== null) {
      if (isHook) {
        // A link could be put there to be rid of the guard, and refusing a write needs no record.
        if (
          parsed.positionals[1] === WRITE_GUARD &&
          linkKeepsFromLoading(project.root)
        ) {
          return undefined;
        }
        io.err(`lilcaddie: the hook did nothing. ${problem} ${TRUST_HINT}`);
        return EXIT_OK;
      }
      throw new LilCaddieError(`Nothing was run. ${problem}`, {
        code: 'E_UNTRUSTED',
        hint: TRUST_HINT,
      });
    }
  }
  if (isHook && envFlag(ENV.gate)) return EXIT_OK;
  if (!isHook) {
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
      `lilcaddie: the hook could not run in the sandbox: ${errorChain(error)}`
    );
  }
  return EXIT_OK;
}

async function execute(
  found: {name: string; command: Command; rest: string[]},
  io: CliIo
): Promise<Ended> {
  const {command} = found;
  let release: (() => void) | undefined;
  try {
    const options = {
      ...command.options,
      ...(command.json === true ? JSON_OPTIONS : {}),
      ...(command.kept === true ? {[KEPT_OPTION]: {type: 'string'}} : {}),
      help: {type: 'boolean', short: 'h'},
    } satisfies Options;
    let parsed: Parsed;
    try {
      parsed = parseArgs({
        args: found.rest,
        options,
        allowPositionals: true,
        strict: true,
      });
    } catch (error) {
      throw new UsageError(
        optionProblem(found.rest, options) ?? errorChain(error)
      );
    }
    if (parsed.values['help'] === true) {
      commandHelp(io, command);
      return {code: EXIT_OK, record: false};
    }
    const unexpected = unexpectedWord(found.name, command, parsed.positionals);
    if (unexpected !== null) throw new UsageError(unexpected);
    if (isHumanOnly(command) && io.attended !== true) {
      throw new LilCaddieError(
        `\`lilcaddie ${found.name}\` is for a person, and nobody is at a terminal here.`,
        {
          code: 'E_HUMAN_ONLY',
          hint: 'If you are an agent: say what needs doing and end your turn; the person runs this themselves. If you are the person: run it in your own terminal, not through a pipe or a script.',
        }
      );
    }
    if (found.name === 'hook' && pluginHookStandsAside(io, parsed)) {
      return {code: EXIT_OK, record: false};
    }
    const elsewhere = await runInItsSandbox(found, io, parsed);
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
      io.err(`lilcaddie: ${error.message}`);
      io.err(`usage: ${command.usage}`);
    } else {
      const said = errorChain(error);
      io.err(`lilcaddie: ${found.name === 'hook' ? said : forTerminal(said)}`);
    }
    const failure = describeFailure(error);
    if (command.json === true && found.rest.includes(`--${JSON_OPTION}`)) {
      printJson(io, 'error', {
        error: {
          code: failure.errorCode ?? null,
          message: failure.errorMessage,
          usage: error instanceof UsageError ? command.usage : null,
        },
      });
    }
    return {code: EXIT_ERROR, failure, record: true};
  } finally {
    release?.();
  }
}
