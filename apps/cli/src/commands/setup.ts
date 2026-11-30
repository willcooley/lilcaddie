/**
 * One command that takes a repository from nothing to "an agent can run a
 * loop here", for whichever harnesses are in use — and the command that
 * installs what `agents.toml` declares.
 *
 * What belongs to the repository is always written into it: `.looprig/`,
 * `agents.toml`, its flows' skills and commands, the code map. What connects
 * a harness to looprig (the MCP entry and the hooks) goes into the person's
 * own settings, for every repository, unless `--project` asks for this
 * repository's files.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  ONBOARD_LOOP,
  PROJECT_DIR,
  describeRefresh,
  findProjectRoot,
  openProject,
  type AppContext,
} from '@looprig/core';
import {
  AGENTS_TOML,
  CONTEXT_FILE,
  detectHarnesses,
  ensureAgentsToml,
  hasLooprigHooks,
  hookConfig,
  installCommands,
  readSandboxImage,
  shippedCommand,
  readSandboxSetting,
  repositoryStoreFile,
  writeSandboxSetting,
  readAgentsToml,
  syncHarnesses,
  writeContextFiles,
  type CommandsResult,
  type ContextFileChange,
} from '@looprig/harness';
import {
  HARNESS_IDS,
  errorChain,
  firstLine,
  LooprigError,
  isLooprigError,
  userHome,
  type HarnessId,
} from '@looprig/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  SYNC_AFTER_TRUST,
  UsageError,
  unsyncable,
  type CliIo,
  type Command,
  whoami,
} from '../command.js';
import {mcpStartFor, selfCommands} from '../self.js';
import {
  DEFAULT_FLOW,
  ensureOnboardFlow,
  reportDefaultFlowTools,
  reportTestCommand,
  scaffoldProject,
} from './project.js';
import {DONE, FOUND} from './sync.js';
import {
  HARNESS_NAME,
  SCOPE_OPTIONS,
  SCOPE_USAGE,
  harnessesIn,
  installForUser,
  installHooksFor,
  installMcpFor,
  scopeIn,
} from './wiring.js';

/** The repository `setup` acts on: an existing project's root, else here. */
function repositoryRoot(cwd: string): string {
  try {
    return findProjectRoot(cwd);
  } catch (error) {
    if (isLooprigError(error, 'E_NOT_INITIALIZED')) return cwd;
    throw error;
  }
}

/**
 * Builds or refreshes the code map, and with it the application profile, and
 * says what each holds. A map that cannot be built is reported and does not
 * fail the command: everything else it did still stands, and `looprig index`
 * can be run again.
 *
 * @returns What is now known about the application, or null when the map
 *     could not be built.
 */
export async function indexCodeMap(
  io: CliIo,
  root: string
): Promise<AppContext | null> {
  try {
    const session = openProject(root, {actor: whoami()});
    try {
      const refreshed = await session.engine.refreshCodeMap();
      const [counts, holds] = describeRefresh(
        refreshed,
        session.engine.codeMapStats()
      ).split('\n');
      io.out(`✓ Code map: ${counts ?? ''} ${holds ?? ''}`);
      const context = session.engine.appContext();
      if (context !== null) {
        const {packages, commands} = context.profile;
        const test = commands.find(command => command.purpose === 'test');
        io.out(
          `✓ Application profile: ${packages.length} package(s) and ${commands.length} command(s) read from the manifests${test === undefined ? '' : `; tests run with \`${test.run}\``}. \`looprig context\` shows it.`
        );
      }
      return context;
    } finally {
      session.close();
    }
  } catch (error) {
    io.out(
      `· Code map not built: ${firstLine(errorChain(error), 300)} Run \`looprig index\` once that is fixed.`
    );
    return null;
  }
}

const CONTEXT_FILE_DONE: Readonly<Record<ContextFileChange, string>> = {
  created: 'created, holding looprig’s block',
  added: 'looprig’s block added at the end; the rest is as it was',
  updated: 'looprig’s block brought up to date; the rest is as it was',
  current: 'looprig’s block is current',
};

/**
 * Puts looprig's block into the context file of each harness and says what
 * changed. A file whose markers do not pair up is reported and left alone,
 * and does not fail the command.
 */
export function writeContextFilesFor(
  io: CliIo,
  root: string,
  harnesses: readonly HarnessId[],
  context: AppContext | null
): void {
  try {
    for (const result of writeContextFiles(root, harnesses, context)) {
      io.out(`✓ ${result.file}: ${CONTEXT_FILE_DONE[result.change]}.`);
    }
  } catch (error) {
    if (!isLooprigError(error, 'E_INVALID_DEFINITION')) throw error;
    io.out(
      `· Context files not written: ${errorChain(error).replaceAll('\n', ' ')}`
    );
  }
}

/** Says what installing the onboard flow into an existing project did. */
export function reportOnboardFlow(io: CliIo, root: string): void {
  switch (ensureOnboardFlow(root)) {
    case 'added':
      io.out(
        `✓ Flow "${ONBOARD_LOOP}" added: an agent surveys this application and records what it is.`
      );
      return;
    case 'differs':
      io.out(
        `· Flow "${ONBOARD_LOOP}" not added: gates or commands it shares with your other flows differ here. To take this looprig's: looprig flow install ${ONBOARD_LOOP} --force`
      );
      return;
    case 'present':
    case 'unavailable':
      return;
  }
}

/** What to do about the notes on the application, as a line under "Next". */
export function onboardHint(
  context: AppContext | null,
  cli: string
): string | null {
  if (context === null || context.knowledge === 'current') return null;
  return `  ${context.knowledge === 'missing' ? 'First, have an agent record what this application is' : 'The notes about this application are out of date; have an agent rewrite them'}: ${shippedCommand(ONBOARD_LOOP)} in your harness  (or: ${cli} start ${ONBOARD_LOOP})`;
}

/** Decides which harnesses to set up, and says how it decided. */
export function chooseHarnesses(
  io: CliIo,
  root: string,
  asked: HarnessId[] | undefined
): HarnessId[] {
  if (asked !== undefined) return asked;
  const configured = readAgentsToml(root).harnesses;
  if (configured !== null) {
    io.out(`Harnesses, from ${AGENTS_TOML}: ${configured.join(', ')}.`);
    return [...configured];
  }
  const detected = detectHarnesses(root);
  if (detected.length === 0) {
    throw new UsageError(
      `No harness was named and none was found here. Say which: --harness ${HARNESS_IDS.join(' | ')} (repeat it for several).`
    );
  }
  io.out('Harnesses found:');
  for (const found of detected) {
    io.out(`  ${HARNESS_NAME[found.harness]} — ${found.because}`);
  }
  return detected.map(found => found.harness);
}

export function printCommands(
  io: CliIo,
  result: CommandsResult,
  check: boolean
): void {
  const words = check ? FOUND : DONE;
  for (const entry of result.entries) {
    if (entry.state === 'current' && !check) continue;
    const from =
      entry.commit === undefined
        ? entry.source
        : `${entry.source} @ ${entry.commit.slice(0, 12)}`;
    io.out(
      `${entry.state === 'current' ? '✓' : check ? '✗' : '·'} ${entry.name} — ${words[entry.state]} (${from})`
    );
  }
}

/**
 * Builds the code map where the repository keeps its record. For one that
 * keeps it in the sandbox, that is `looprig index` run there: building it
 * here would write to a store nothing reads. Never fails the command.
 *
 * @returns What is now known about the application; null when the map was
 *     built in the sandbox, or could not be built.
 */
export async function indexWhereTheRecordIs(
  io: CliIo,
  root: string
): Promise<AppContext | null> {
  const setting = readSandboxSetting(root);
  if (setting === null || io.inSandbox === undefined) {
    return indexCodeMap(io, root);
  }
  const retry =
    'Build the image with `looprig sandbox build`, with Docker running, then run `looprig index`.';
  try {
    const code = await io.inSandbox({
      root,
      image: readSandboxImage(root),
      argv: ['index'],
    });
    io.out(
      code === EXIT_OK
        ? '✓ Code map: built in the sandbox, where the record is.'
        : `· Code map not built in the sandbox (exit ${code}). ${retry}`
    );
  } catch (error) {
    io.out(
      `· Code map not built in the sandbox: ${firstLine(errorChain(error), 300)} ${retry}`
    );
  }
  return null;
}

export const SETUP_COMMANDS: Readonly<Record<string, Command>> = {
  setup: {
    usage: `looprig setup ${SCOPE_USAGE} [--harness <${HARNESS_IDS.join('|')}>]... [--no-hooks] [--no-context-files] [--sandbox] [--force] [--dry-run]`,
    summary:
      'Set this repository up for the harnesses in use: project, MCP entry, hooks, commands, skills, code map, application profile, and looprig’s block in each context file. The MCP entry and hooks go into your own harness settings, for every repository, as `looprig install` does; --project writes them into this repository instead, and nothing outside it. --no-hooks leaves hooks out; --no-context-files leaves CLAUDE.md, AGENTS.md and GEMINI.md alone. --sandbox keeps the record in the sandbox: the MCP entry starts the server there, and commands and hooks follow it.',
    options: {
      ...SCOPE_OPTIONS,
      force: {type: 'boolean'},
      harness: {type: 'string', multiple: true},
      hooks: {type: 'boolean'},
      'no-hooks': {type: 'boolean'},
      'no-context-files': {type: 'boolean'},
      sandbox: {type: 'boolean'},
      'dry-run': {type: 'boolean'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const root = repositoryRoot(io.cwd);
      // Asked for now, or chosen before: setup does not undo that choice.
      const already = readSandboxSetting(root) !== null;
      const sandboxed = args.values['sandbox'] === true || already;
      if (sandboxed && !already && fs.existsSync(repositoryStoreFile(root))) {
        // Moving a record is a step of its own, with its own ways to fail.
        throw new LooprigError(
          'This repository already has a record in .looprig/state/, which --sandbox would leave behind.',
          {
            code: 'E_INVALID_INPUT',
            hint: 'Run `looprig sandbox on` first: it takes the record into the sandbox (or `looprig sandbox on --fresh` to start a new one). Then run `looprig setup` again.',
          }
        );
      }
      const mcpStart = mcpStartFor(sandboxed);
      // A record in the sandbox is one repository's, and so is the server
      // that reads it: its entry belongs in that repository's files.
      const scope = sandboxed ? 'project' : scopeIn(args);
      const home = userHome();
      const harnesses = chooseHarnesses(io, root, harnessesIn(args));
      // Hooks are the default. `--hooks` says they are required, so being
      // unable to install them is then an error and not a line of output.
      const hooksRequired = args.values['hooks'] === true;
      const withHooks = args.values['no-hooks'] !== true;
      if (hooksRequired && !withHooks) {
        throw new UsageError('--hooks and --no-hooks cannot both be given.');
      }
      const withContextFiles = args.values['no-context-files'] !== true;
      const self = selfCommands();
      const hasProject = fs.existsSync(path.join(root, PROJECT_DIR));
      const declared = readAgentsToml(root).commands.length;

      if (args.values['dry-run'] === true) {
        io.out(`Would set up ${root} for: ${harnesses.join(', ')}.`);
        io.out(
          hasProject
            ? `· ${PROJECT_DIR}/ exists; it would be left as it is`
            : `· create ${PROJECT_DIR}/ with an example loop`
        );
        io.out(`· make sure ${AGENTS_TOML} names these harnesses`);
        const where =
          scope === 'user'
            ? 'in your own settings, for every repository'
            : 'in this repository';
        if (scope === 'user') {
          io.out(
            '· copy looprig’s own commands and skill to ~/.looprig, write them out for each harness in your home directory, and write launchers to ~/.looprig/bin'
          );
        }
        for (const harness of harnesses) {
          io.out(
            `· ${HARNESS_NAME[harness]}: add the looprig MCP server ${where} (${[mcpStart.command, ...mcpStart.args].join(' ')})`
          );
          if (withHooks) {
            io.out(
              hookConfig(harness, self.cli) === null
                ? `· ${HARNESS_NAME[harness]}: no hooks (it has no hook settings file)`
                : `· ${HARNESS_NAME[harness]}: install hooks ${where} that run ${self.cli}`
            );
          }
        }
        io.out(
          `· install ${declared} command(s) declared in ${AGENTS_TOML}, then write skills and commands out for each harness`
        );
        io.out(
          '· build the code map of the source tree, and the application profile from its manifests'
        );
        if (withContextFiles) {
          io.out(
            `· put looprig’s block into ${[...new Set(harnesses.map(harness => CONTEXT_FILE[harness]))].sort().join(', ')}, leaving the rest of each file as it is`
          );
        }
        io.out('Nothing was changed.');
        return EXIT_OK;
      }

      const scaffolded = scaffoldProject(path.join(root, PROJECT_DIR));
      if (scaffolded === null) {
        io.out(`✓ ${PROJECT_DIR}/ already exists; left as it is.`);
        reportOnboardFlow(io, root);
      } else {
        io.out(
          `✓ Created ${PROJECT_DIR}/ with an example loop, and the \`${DEFAULT_FLOW}\` and \`${ONBOARD_LOOP}\` flows.`
        );
        reportTestCommand(io, scaffolded);
        reportDefaultFlowTools(io, scaffolded);
      }
      const toml = ensureAgentsToml(root, harnesses);
      io.out(
        toml === 'created'
          ? `✓ Created ${AGENTS_TOML}.`
          : toml === 'extended'
            ? `✓ Added a [looprig] table to ${AGENTS_TOML}.`
            : `✓ ${AGENTS_TOML} already has a [looprig] table; left as it is.`
      );

      if (sandboxed) {
        io.out(
          writeSandboxSetting(root, {state: 'volume'})
            ? '✓ The record is kept in the sandbox: commands and hooks here run there. Build its image once with `looprig sandbox build`; Docker must be running when your harness starts.'
            : '· The record is already kept in the sandbox.'
        );
      }

      const untried = new Set<HarnessId>();
      if (scope === 'user') {
        for (const harness of installForUser(io, harnesses, {
          hooks: !withHooks ? 'none' : hooksRequired ? 'required' : 'install',
          force: args.values['force'] === true,
          repository: root,
        })) {
          untried.add(harness);
        }
      } else {
        if (sandboxed && args.values['project'] !== true) {
          io.out(
            '· The record is kept in the sandbox, so the MCP entry and hooks are written into this repository, not your own settings.'
          );
        }
        for (const harness of installMcpFor(
          io,
          root,
          harnesses,
          mcpStart,
          'project',
          harness =>
            `\`looprig mcp config ${harness} --project\` prints the one setup would write.`
        )) {
          untried.add(harness);
        }
        if (withHooks) {
          // The person's own hooks already run here: a second set in the
          // repository would run looprig twice for every event.
          const served = hooksRequired
            ? []
            : harnesses.filter(harness => hasLooprigHooks(home, harness));
          for (const harness of served) {
            io.out(
              `· ${HARNESS_NAME[harness]}: hooks are already in your own settings, which serve every repository; not added here as well. --hooks adds them all the same.`
            );
          }
          for (const harness of installHooksFor(
            io,
            root,
            harnesses.filter(harness => !served.includes(harness)),
            self.cli,
            hooksRequired
          )) {
            untried.add(harness);
          }
        }
      }

      if (declared > 0) {
        const commands = installCommands(root);
        io.out(`✓ ${declared} command(s) from ${AGENTS_TOML} installed.`);
        printCommands(io, commands, false);
      }
      const unread = unsyncable(io, root);
      if (unread === null) {
        const synced = syncHarnesses(root, {harnesses});
        io.out(
          synced.entries.length === 0
            ? '· No skills or commands to write out yet.'
            : `✓ ${synced.skills.length} skill(s) and ${synced.commands.length} command(s) of this repository written out for each harness.`
        );
      } else {
        io.out(
          `· This repository's skills and commands were not written out for the harnesses. ${unread} ${SYNC_AFTER_TRUST}`
        );
      }
      const context = await indexWhereTheRecordIs(io, root);
      if (withContextFiles) writeContextFilesFor(io, root, harnesses, context);

      io.out('');
      io.out('Next:');
      const onboard = onboardHint(context, self.cli);
      if (onboard !== null) io.out(onboard);
      io.out(`  ${self.cli} start example --goal "Try looprig"`);
      io.out(
        `  Or build something real: ${self.cli} start ${DEFAULT_FLOW} --goal "<your idea>"  (in your harness: ${shippedCommand(DEFAULT_FLOW)} <your idea>)`
      );
      io.out(
        '  Then open the repository in your harness and ask it to call loop_status.'
      );
      if (!withHooks) {
        io.out(
          '  Hooks were left out. Without them the harness does not enforce gates when an agent stops; run setup again without --no-hooks to add them.'
        );
      }
      if (!self.located) {
        io.out(
          'Note: the built programs were not found beside this one, so the settings name `looprig` and `looprig-mcp`. They must be on the PATH.'
        );
      } else if (scope === 'project') {
        io.out(
          'Note: the settings written name this checkout by its full path, so they suit this machine. Review them before committing.'
        );
      }
      if (scope === 'user') {
        io.out(
          'Note: the MCP entry and hooks are in your own harness settings, so they work in every repository here and nothing machine-specific was written into this one. `looprig setup --project` writes them into the repository instead.'
        );
      }
      if (untried.size > 0) {
        io.out(
          `Not yet run in a real harness: ${[...untried].map(harness => HARNESS_NAME[harness]).join(', ')} settings follow documentation only. Check them against the harness's own docs.`
        );
      }
      return EXIT_OK;
    },
  },

  'commands install': {
    usage: 'looprig commands install [--check] [--force] [--no-sync]',
    summary: `Install the commands ${AGENTS_TOML} declares, then write them out for each harness. --check only reports.`,
    options: {
      check: {type: 'boolean'},
      force: {type: 'boolean'},
      'no-sync': {type: 'boolean'},
    },
    needs: 'nothing',
    run: ({io, args}) => {
      const root = findProjectRoot(io.cwd);
      const check = args.values['check'] === true;
      const config = readAgentsToml(root);
      if (!config.exists) {
        io.out(
          `There is no ${AGENTS_TOML} here. \`looprig setup\` creates one; a command is declared as [[commands]] with a name and a source.`
        );
        return EXIT_OK;
      }
      const result = installCommands(root, {
        check,
        force: args.values['force'] === true,
      });
      if (result.entries.length === 0) {
        io.out(
          `${AGENTS_TOML} declares no commands. Add one:\n\n[[commands]]\nname = "fix-issue"\nsource = "owner/repo"`
        );
        return EXIT_OK;
      }
      printCommands(io, result, check);
      if (check) {
        if (result.inSync) return EXIT_OK;
        io.out('Out of line. Run `looprig commands install`.');
        return EXIT_NOT_YET;
      }
      if (!result.applied) io.out('Every command is already installed.');
      if (args.values['no-sync'] === true) return EXIT_OK;
      const unread = unsyncable(io, root);
      if (unread !== null) {
        io.out(
          `Not written out for the harnesses. ${unread} ${SYNC_AFTER_TRUST}`
        );
        return EXIT_OK;
      }
      const synced = syncHarnesses(root, {
        harnesses: config.harnesses ?? undefined,
      });
      io.out(
        synced.applied
          ? `Written out for each harness (${synced.entries.filter(entry => entry.state !== 'current').length} file(s) changed).`
          : 'The harness files were already in sync.'
      );
      return EXIT_OK;
    },
  },
};
