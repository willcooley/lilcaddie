/**
 * One command that takes a repository from nothing to "an agent can run a
 * loop here", for whichever harnesses are in use — and the command that
 * installs what `agents.toml` declares.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {PROJECT_DIR, findProjectRoot} from '@looprig/core';
import {
  AGENTS_TOML,
  detectHarnesses,
  ensureAgentsToml,
  hookConfig,
  installCommands,
  installHooks,
  installMcp,
  readAgentsToml,
  syncHarnesses,
  type CommandsResult,
} from '@looprig/harness';
import {
  HARNESS_IDS,
  isHarnessId,
  isLooprigError,
  type HarnessId,
} from '@looprig/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {selfCommands} from '../self.js';
import {scaffoldProject} from './project.js';
import {DONE, FOUND} from './sync.js';

/** What each harness is called when talking to a person. */
const HARNESS_NAME: Readonly<Record<HarnessId, string>> = {
  claude: 'Claude Code',
  codex: 'Codex CLI',
  gemini: 'Gemini CLI',
  opencode: 'OpenCode',
};

/** The harnesses named with `--harness`, or undefined when none were. */
export function harnessesIn(args: Parsed): HarnessId[] | undefined {
  const given = args.values['harness'];
  if (!Array.isArray(given) || given.length === 0) return undefined;
  return [
    ...new Set(
      given.map(name => {
        if (!isHarnessId(name)) {
          throw new UsageError(
            `Unknown harness "${name}". Use one of: ${HARNESS_IDS.join(', ')}.`
          );
        }
        return name;
      })
    ),
  ];
}

/** The repository `setup` acts on: an existing project's root, else here. */
function repositoryRoot(cwd: string): string {
  try {
    return findProjectRoot(cwd);
  } catch (error) {
    if (isLooprigError(error, 'E_NOT_INITIALIZED')) return cwd;
    throw error;
  }
}

/** Decides which harnesses to set up, and says how it decided. */
function chooseHarnesses(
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

function printCommands(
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

export const SETUP_COMMANDS: Readonly<Record<string, Command>> = {
  setup: {
    usage: `looprig setup [--harness <${HARNESS_IDS.join('|')}>]... [--hooks] [--dry-run]`,
    summary:
      'Set this repository up for the harnesses in use: project, MCP entry, commands, skills. --hooks adds hooks.',
    options: {
      harness: {type: 'string', multiple: true},
      hooks: {type: 'boolean'},
      'dry-run': {type: 'boolean'},
    },
    needs: 'nothing',
    run: ({io, args}) => {
      const root = repositoryRoot(io.cwd);
      const harnesses = chooseHarnesses(io, root, harnessesIn(args));
      const withHooks = args.values['hooks'] === true;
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
        for (const harness of harnesses) {
          io.out(
            `· ${HARNESS_NAME[harness]}: add the looprig MCP server (${[self.mcp.command, ...self.mcp.args].join(' ')})`
          );
          if (withHooks) {
            io.out(
              hookConfig(harness, self.cli) === null
                ? `· ${HARNESS_NAME[harness]}: no hooks (it has no hook settings file)`
                : `· ${HARNESS_NAME[harness]}: install hooks that run ${self.cli}`
            );
          }
        }
        io.out(
          `· install ${declared} command(s) declared in ${AGENTS_TOML}, then write skills and commands out for each harness`
        );
        io.out('Nothing was changed.');
        return EXIT_OK;
      }

      if (scaffoldProject(path.join(root, PROJECT_DIR))) {
        io.out(`✓ Created ${PROJECT_DIR}/ with an example loop.`);
      } else {
        io.out(`✓ ${PROJECT_DIR}/ already exists; left as it is.`);
      }
      const toml = ensureAgentsToml(root, harnesses);
      io.out(
        toml === 'created'
          ? `✓ Created ${AGENTS_TOML}.`
          : toml === 'extended'
            ? `✓ Added a [looprig] table to ${AGENTS_TOML}.`
            : `✓ ${AGENTS_TOML} already has a [looprig] table; left as it is.`
      );

      const untried = new Set<HarnessId>();
      for (const harness of harnesses) {
        const mcp = installMcp(root, harness, self.mcp.command, self.mcp.args);
        if (!mcp.verified) untried.add(harness);
        io.out(
          mcp.change === 'kept'
            ? `· ${HARNESS_NAME[harness]}: ${mcp.file} already has a different looprig entry; left as it is. \`looprig mcp config ${harness}\` prints the one setup would write.`
            : `✓ ${HARNESS_NAME[harness]}: MCP server ${mcp.change} in ${mcp.file}.`
        );
      }

      if (withHooks) {
        for (const harness of harnesses) {
          if (hookConfig(harness, self.cli) === null) {
            io.out(
              `· ${HARNESS_NAME[harness]}: no hooks. It loads plugins, and looprig does not generate one.`
            );
            continue;
          }
          const hooks = installHooks(root, harness, self.cli);
          untried.add(harness);
          io.out(
            hooks.changed.length === 0
              ? `✓ ${HARNESS_NAME[harness]}: hooks already in ${hooks.file}.`
              : `✓ ${HARNESS_NAME[harness]}: hooks added to ${hooks.file} (${hooks.changed.join(', ')}).`
          );
        }
      }

      if (declared > 0) {
        const commands = installCommands(root);
        io.out(`✓ ${declared} command(s) from ${AGENTS_TOML} installed.`);
        printCommands(io, commands, false);
      }
      const synced = syncHarnesses(root, {harnesses});
      io.out(
        synced.entries.length === 0
          ? '· No skills or commands to write out yet.'
          : `✓ ${synced.skills.length} skill(s) and ${synced.commands.length} command(s) written out for each harness.`
      );

      io.out('');
      io.out('Next:');
      io.out(`  ${self.cli} start example --goal "Try looprig"`);
      io.out(
        '  Then open the repository in your harness and ask it to call loop_status.'
      );
      if (!withHooks) {
        io.out(
          '  To have the harness enforce gates when an agent stops, run setup again with --hooks.'
        );
      }
      if (!self.located) {
        io.out(
          'Note: the built programs were not found beside this one, so the settings name `looprig` and `looprig-mcp`. They must be on the PATH.'
        );
      } else {
        io.out(
          'Note: the settings written name this checkout by its full path, so they suit this machine. Review them before committing.'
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
