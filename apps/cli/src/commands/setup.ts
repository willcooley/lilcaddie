import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  ONBOARD_LOOP,
  PROJECT_DIR,
  coverageNotes,
  describeRefresh,
  findProjectRoot,
  openProject,
  type AppContext,
} from '@lilcaddie/core';
import {
  AGENTS_TOML,
  CONTEXT_FILE,
  detectHarnesses,
  ensureAgentsToml,
  hasLilCaddieHooks,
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
} from '@lilcaddie/harness';
import {
  HARNESS_IDS,
  errorChain,
  firstLine,
  LilCaddieError,
  isLilCaddieError,
  userHome,
  type HarnessId,
} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  SYNC_AFTER_TRUST,
  UsageError,
  type CliIo,
  type Command,
  type Parsed,
  whoami,
} from '../command.js';
import {mcpStartFor, selfCommandsFor} from '../self.js';
import {
  DEFAULT_FLOW,
  INSTALLED_FLOW_NAMES,
  LARGER_FLOW,
  ensureOnboardFlow,
  hasLoopFile,
  installDefaultFlow,
  reportInstalledFlowTools,
  reportTestCommand,
  scaffoldProject,
  startWork,
} from './project.js';
import {DONE, FOUND, definitionsToWriteOut} from './sync.js';
import {
  HARNESS_NAME,
  SCOPE_OPTIONS,
  SCOPE_USAGE,
  harnessesIn,
  installForUser,
  installHooksFor,
  installMcpFor,
  scopeIn,
  writePluginLaunchers,
} from './wiring.js';

/**
 * What the plugin's setup cannot do. It connects Claude Code only, by being
 * there; what else would be written names the plugin's folder for this
 * version, which an update leaves behind.
 */
function refuseBesidePlugin(args: Parsed, sandboxed: boolean): void {
  const asked = harnessesIn(args) ?? [];
  const problem = sandboxed
    ? 'a record kept in the sandbox is reached through a server and hooks of the repository’s own'
    : args.values['project'] === true || args.values['hooks'] === true
      ? 'the plugin already gives Claude Code the hooks and the MCP server, and written out as well they would be there twice'
      : asked.some(harness => harness !== 'claude')
        ? 'the plugin connects Claude Code only'
        : null;
  if (problem === null) return;
  throw new LilCaddieError(
    `Nothing was set up: lilcaddie was started by its Claude Code plugin, and ${problem}.`,
    {
      code: 'E_INVALID_INPUT',
      hint: 'For Claude Code, run setup without that option. For anything else, a person installs lilcaddie itself (`npm install -g lilcaddie`) and runs `lilcaddie setup` with it.',
    }
  );
}

function repositoryRoot(cwd: string): string {
  try {
    return findProjectRoot(cwd);
  } catch (error) {
    if (isLilCaddieError(error, 'E_NOT_INITIALIZED')) return cwd;
    throw error;
  }
}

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
      for (const note of coverageNotes(refreshed)) io.out(note);
      const context = session.engine.appContext();
      if (context !== null) {
        const {packages, commands} = context.profile;
        const test = commands.find(command => command.purpose === 'test');
        io.out(
          `✓ Application profile: ${packages.length} package(s) and ${commands.length} command(s) read from the manifests${test === undefined ? '' : `; tests run with \`${test.run}\``}. \`lilcaddie context\` shows it.`
        );
      }
      return context;
    } finally {
      session.close();
    }
  } catch (error) {
    io.out(
      `· Code map not built: ${firstLine(errorChain(error), 300)} Run \`lilcaddie index\` once that is fixed.`
    );
    return null;
  }
}

const CONTEXT_FILE_DONE: Readonly<Record<ContextFileChange, string>> = {
  created: 'created, holding lilcaddie’s block',
  added: 'lilcaddie’s block added at the end; the rest is as it was',
  updated: 'lilcaddie’s block brought up to date; the rest is as it was',
  current: 'lilcaddie’s block is current',
};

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
    if (!isLilCaddieError(error, 'E_INVALID_DEFINITION')) throw error;
    io.out(
      `· Context files not written: ${errorChain(error).replaceAll('\n', ' ')}`
    );
  }
}

export function reportOnboardFlow(io: CliIo, root: string): void {
  switch (ensureOnboardFlow(root)) {
    case 'added':
      io.out(
        `✓ Flow "${ONBOARD_LOOP}" added: an agent surveys this application and records what it is.`
      );
      return;
    case 'differs':
      io.out(
        `· Flow "${ONBOARD_LOOP}" not added: gates or commands it shares with your other flows differ here. To take this lilcaddie's: lilcaddie flow install ${ONBOARD_LOOP} --force`
      );
      return;
    case 'present':
    case 'unavailable':
      return;
  }
}

export function onboardHint(
  context: AppContext | null,
  cli: string
): string | null {
  if (context === null || context.knowledge === 'current') return null;
  return `  ${context.knowledge === 'missing' ? 'First, have an agent record what this application is' : 'The notes about this application are out of date; have an agent rewrite them'}: ${shippedCommand(ONBOARD_LOOP)} in your harness  (or: ${cli} start ${ONBOARD_LOOP})`;
}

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

export async function indexWhereTheRecordIs(
  io: CliIo,
  root: string
): Promise<AppContext | null> {
  const setting = readSandboxSetting(root);
  if (setting === null || io.inSandbox === undefined) {
    return indexCodeMap(io, root);
  }
  const retry =
    'Build the image with `lilcaddie sandbox build`, with Docker running, then run `lilcaddie index`.';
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
    usage: `lilcaddie setup ${SCOPE_USAGE} [--harness <${HARNESS_IDS.join('|')}>]... [--no-hooks] [--no-context-files] [--sandbox] [--force] [--dry-run]`,
    summary:
      'Set this repository up for the harnesses in use: project, MCP entry, hooks, commands, skills, code map, application profile, and lilcaddie’s block in each context file. The MCP entry and hooks go into your own harness settings, for every repository, as `lilcaddie install` does; --project writes them into this repository instead, and nothing outside it. --no-hooks leaves hooks out; --no-context-files leaves CLAUDE.md, AGENTS.md and GEMINI.md alone. --sandbox keeps the record in the sandbox: the MCP entry starts the server there, and commands and hooks follow it.',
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
      const already = readSandboxSetting(root) !== null;
      const sandboxed = args.values['sandbox'] === true || already;
      if (sandboxed && !already && fs.existsSync(repositoryStoreFile(root))) {
        throw new LilCaddieError(
          'This repository already has a record in .lilcaddie/state/, which --sandbox would leave behind.',
          {
            code: 'E_INVALID_INPUT',
            hint: 'Run `lilcaddie sandbox on` first: it takes the record into the sandbox (or `lilcaddie sandbox on --fresh` to start a new one). Then run `lilcaddie setup` again.',
          }
        );
      }
      const fromPlugin = io.fromPlugin === true;
      if (fromPlugin) refuseBesidePlugin(args, sandboxed);
      const mcpStart = mcpStartFor(sandboxed);
      const scope = sandboxed ? 'project' : scopeIn(args);
      const home = userHome();
      const harnesses =
        fromPlugin && readAgentsToml(root).harnesses === null
          ? (['claude'] satisfies HarnessId[])
          : chooseHarnesses(io, root, harnessesIn(args));
      const hooksRequired = args.values['hooks'] === true;
      const withHooks = args.values['no-hooks'] !== true;
      if (hooksRequired && !withHooks) {
        throw new UsageError('--hooks and --no-hooks cannot both be given.');
      }
      const withContextFiles = args.values['no-context-files'] !== true;
      const self = selfCommandsFor(io);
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
        if (fromPlugin) {
          io.out('· write launchers to ~/.lilcaddie/bin');
        } else if (scope === 'user') {
          io.out(
            '· copy lilcaddie’s own commands and skill to ~/.lilcaddie, write them out for each harness in your home directory, and write launchers to ~/.lilcaddie/bin'
          );
        }
        for (const harness of fromPlugin ? [] : harnesses) {
          io.out(
            `· ${HARNESS_NAME[harness]}: add the lilcaddie MCP server ${where} (${[mcpStart.command, ...mcpStart.args].join(' ')})`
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
            `· put lilcaddie’s block into ${[...new Set(harnesses.map(harness => CONTEXT_FILE[harness]))].sort().join(', ')}, leaving the rest of each file as it is`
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
          `✓ Created ${PROJECT_DIR}/ with an example loop, and the ${INSTALLED_FLOW_NAMES} flows.`
        );
        reportTestCommand(io, scaffolded);
        reportInstalledFlowTools(io, scaffolded);
      }
      const toml = ensureAgentsToml(root, harnesses);
      io.out(
        toml === 'created'
          ? `✓ Created ${AGENTS_TOML}.`
          : toml === 'extended'
            ? `✓ Added a [lilcaddie] table to ${AGENTS_TOML}.`
            : `✓ ${AGENTS_TOML} already has a [lilcaddie] table; left as it is.`
      );

      if (sandboxed) {
        io.out(
          writeSandboxSetting(root, {state: 'volume'})
            ? '✓ The record is kept in the sandbox: commands and hooks here run there. Build its image once with `lilcaddie sandbox build`; Docker must be running when your harness starts.'
            : '· The record is already kept in the sandbox.'
        );
      }

      const untried = new Set<HarnessId>();
      if (fromPlugin) {
        io.out(
          `✓ ${HARNESS_NAME.claude}: the plugin gives it the MCP server, the hooks and lilcaddie’s own commands. Nothing was added to its settings.`
        );
        const others = harnesses.filter(harness => harness !== 'claude');
        if (others.length > 0) {
          io.out(
            `· ${others.map(harness => HARNESS_NAME[harness]).join(', ')}: not connected by the plugin. Install lilcaddie itself for that: npm install -g lilcaddie, then lilcaddie install${others.map(harness => ` --harness ${harness}`).join('')}`
          );
        }
        writePluginLaunchers(io);
      } else if (scope === 'user') {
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
            `\`lilcaddie mcp config ${harness} --project\` prints the one setup would write.`
        )) {
          untried.add(harness);
        }
        if (withHooks) {
          const served = hooksRequired
            ? []
            : harnesses.filter(harness => hasLilCaddieHooks(home, harness));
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
      const {definitions, problem: unread} = definitionsToWriteOut(io, root);
      if (unread === null) {
        const synced = syncHarnesses(root, {harnesses, definitions});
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
      if (unread !== null) {
        io.out(
          `  Before the rest, agree to what this repository’s loops and gates may run: ${self.cli} trust  (a person runs it, not an agent; it also writes the skills and commands out, so the commands below exist in your harness)`
        );
      }
      const onboard = onboardHint(context, self.cli);
      if (onboard !== null) io.out(onboard);
      if (!hasLoopFile(root, DEFAULT_FLOW)) {
        io.out(
          `  This project has no \`${DEFAULT_FLOW}\` loop, which the next step starts. Install it first: ${installDefaultFlow(self.cli)}`
        );
      }
      io.out(
        `  ${startWork(self.cli)}  (in your harness: ${shippedCommand(DEFAULT_FLOW)} <what to change>)`
      );
      io.out(
        `  For larger work: ${self.cli} start ${LARGER_FLOW} --goal "<your idea>"  (in your harness: ${shippedCommand(LARGER_FLOW)} <your idea>)`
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
          'Note: the built programs were not found beside this one, so the settings name `lilcaddie` and `lilcaddie-mcp`. They must be on the PATH.'
        );
      } else if (scope === 'project') {
        io.out(
          'Note: the settings written name this checkout by its full path, so they suit this machine. Review them before committing.'
        );
      }
      if (scope === 'user' && !fromPlugin) {
        io.out(
          'Note: the MCP entry and hooks are in your own harness settings, so they work in every repository here and nothing machine-specific was written into this one. `lilcaddie setup --project` writes them into the repository instead.'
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
    usage: 'lilcaddie commands install [--check] [--force] [--no-sync]',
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
          `There is no ${AGENTS_TOML} here. \`lilcaddie setup\` creates one; a command is declared as [[commands]] with a name and a source.`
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
        io.out('Out of line. Run `lilcaddie commands install`.');
        return EXIT_NOT_YET;
      }
      if (!result.applied) io.out('Every command is already installed.');
      if (args.values['no-sync'] === true) return EXIT_OK;
      const {definitions, problem: unread} = definitionsToWriteOut(io, root);
      if (unread !== null) {
        io.out(
          `Not written out for the harnesses. ${unread} ${SYNC_AFTER_TRUST}`
        );
        return EXIT_OK;
      }
      const synced = syncHarnesses(root, {
        harnesses: config.harnesses ?? undefined,
        definitions,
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
