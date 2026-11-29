/**
 * `install` and `uninstall`: looprig for the person, in every repository on
 * the machine, and its removal.
 *
 * `install` needs no repository. It puts the launchers in `~/.looprig/bin`,
 * looprig's own commands and skill in each harness's folders in the home
 * directory, and the MCP entry and hooks in each harness's own settings.
 * A repository still gets its `.looprig/` from `looprig setup`, which runs
 * this first.
 *
 * `install --project` is `setup --project`: everything written into this
 * repository's files, and nothing outside it.
 */
import {
  hasLooprigHooks,
  hookConfig,
  removeLaunchers,
  removeSharedFiles,
  shownPath,
  syncHarnesses,
  uninstallHooks,
  uninstallMcp,
} from '@looprig/harness';
import {
  HARNESS_IDS,
  isLooprigError,
  toPosix,
  userDirectory,
  userHome,
} from '@looprig/shared';

import {EXIT_OK, UsageError, type Command} from '../command.js';
import {selfCommands} from '../self.js';
import {SETUP_COMMANDS} from './setup.js';
import {
  HARNESS_NAME,
  SCOPE_OPTIONS,
  SCOPE_USAGE,
  harnessesIn,
  installForUser,
  scopeIn,
  userHarnesses,
} from './wiring.js';

/** The programs `install` writes a launcher for. */
const LAUNCHERS = ['looprig', 'looprig-mcp'] as const;

export const INSTALL_COMMANDS: Readonly<Record<string, Command>> = {
  install: {
    usage: `looprig install ${SCOPE_USAGE} [--harness <${HARNESS_IDS.join('|')}>]... [--no-hooks] [--hooks] [--force] [--dry-run]`,
    summary:
      'Install looprig for you, in every repository on this machine: launchers for `looprig` and `looprig-mcp`, its own commands and skill, and the MCP entry and hooks in each harness’s own settings. --project installs into this repository instead, as `looprig setup --project` does. --no-hooks leaves hooks out; --force replaces files in your home directory that differ from looprig’s.',
    options: {
      ...SCOPE_OPTIONS,
      harness: {type: 'string', multiple: true},
      hooks: {type: 'boolean'},
      'no-hooks': {type: 'boolean'},
      force: {type: 'boolean'},
      'dry-run': {type: 'boolean'},
    },
    needs: 'nothing',
    run: async context => {
      const {io, args} = context;
      if (scopeIn(args) === 'project') {
        // One way to set a repository up, under either name.
        const setup = SETUP_COMMANDS['setup'];
        if (setup?.needs !== 'nothing') {
          throw new UsageError('`looprig setup --project` does this.');
        }
        return setup.run(context);
      }
      const hooksRequired = args.values['hooks'] === true;
      const withHooks = args.values['no-hooks'] !== true;
      if (hooksRequired && !withHooks) {
        throw new UsageError('--hooks and --no-hooks cannot both be given.');
      }
      const harnesses = userHarnesses(io, harnessesIn(args));
      const self = selfCommands();

      if (args.values['dry-run'] === true) {
        io.out(
          `Would install looprig for you, for: ${harnesses.join(', ')}. Paths are in your home directory.`
        );
        io.out(
          '· copy looprig’s own commands and skill to ~/.looprig, and write them out for each harness'
        );
        io.out(
          '· write launchers for `looprig` and `looprig-mcp` to ~/.looprig/bin'
        );
        for (const harness of harnesses) {
          io.out(
            `· ${HARNESS_NAME[harness]}: add the looprig MCP server to its own settings (${[self.mcp.command, ...self.mcp.args].join(' ')})`
          );
          if (withHooks) {
            io.out(
              hookConfig(harness, self.cli) === null
                ? `· ${HARNESS_NAME[harness]}: no hooks (it has no hook settings file)`
                : `· ${HARNESS_NAME[harness]}: install hooks in its own settings that run ${self.cli}`
            );
          }
        }
        io.out('Nothing was changed.');
        return EXIT_OK;
      }

      const untried = installForUser(io, harnesses, {
        hooks: !withHooks ? 'none' : hooksRequired ? 'required' : 'install',
        force: args.values['force'] === true,
      });

      io.out('');
      io.out(
        'looprig is now in every repository you open with these harnesses. In one that has no `.looprig/` its hooks do nothing and its tools say so.'
      );
      io.out('Next, in a repository you want to work in:');
      io.out(
        `  ${self.cli} setup    (creates .looprig/ there, with the example loop and the first flows)`
      );
      if (!withHooks) {
        io.out(
          '  Hooks were left out. Without them the harness does not enforce gates when an agent stops; run install again without --no-hooks to add them.'
        );
      }
      if (self.located) {
        io.out(
          'Note: the launchers and settings name this checkout by its full path. If you move it, run install again from the new place.'
        );
      } else {
        io.out(
          'Note: the built programs were not found beside this one, so the settings name `looprig` and `looprig-mcp`. They must be on the PATH.'
        );
      }
      if (untried.length > 0) {
        io.out(
          `Not yet run in a real harness from your own settings: ${untried.map(harness => HARNESS_NAME[harness]).join(', ')}. These follow documentation only; check them against the harness's own docs.`
        );
      }
      return EXIT_OK;
    },
  },

  uninstall: {
    usage: `looprig uninstall [--harness <${HARNESS_IDS.join('|')}>]...`,
    summary:
      'Take out what `looprig install` put in your home directory: the hooks and MCP entry in each harness’s own settings, looprig’s own commands and skill, and the launchers. Leaves every repository, and anything you changed, as it is.',
    options: {harness: {type: 'string', multiple: true}},
    needs: 'nothing',
    run: ({io, args}) => {
      const home = userHome();
      const own = userDirectory();
      const asked = harnessesIn(args);
      const harnesses = asked ?? HARNESS_IDS;
      for (const harness of harnesses) {
        // Asked first: removing is refused inside an agent, and that is only
        // worth saying where there is something to remove.
        if (hasLooprigHooks(home, harness)) {
          try {
            const hooks = uninstallHooks(home, harness);
            if (hooks.changed.length > 0) {
              io.out(
                `✓ ${HARNESS_NAME[harness]}: hooks removed from ${shownPath('user', hooks.file)}.`
              );
            }
          } catch (error) {
            if (!isLooprigError(error, 'E_HUMAN_ONLY')) throw error;
            io.out(
              `· ${HARNESS_NAME[harness]}: hooks not removed, because this is running inside an agent. A person removes them: looprig hooks uninstall ${harness}`
            );
          }
        }
        const mcp = uninstallMcp(home, harness, 'user');
        const file = shownPath('user', mcp.file);
        if (mcp.change === 'removed') {
          io.out(
            `✓ ${HARNESS_NAME[harness]}: MCP server removed from ${file}.`
          );
        } else if (mcp.change === 'kept') {
          io.out(
            `· ${HARNESS_NAME[harness]}: ${file} still has looprig’s MCP entry. looprig does not rewrite that file, which would lose its comments; delete the [mcp_servers.looprig] table by hand.`
          );
        }
      }
      // Named harnesses only: the rest keep looprig, and so its files stay.
      if (asked !== undefined) {
        io.out(
          'looprig’s own commands, skill and launchers were left in place, for the harnesses not named. `looprig uninstall` with no harness removes them.'
        );
        return EXIT_OK;
      }
      const shared = removeSharedFiles(own);
      // With their source gone, sync removes each copy it wrote and nothing
      // else; a copy that was edited stops it, and is named.
      const synced = syncHarnesses(home, {scope: 'user', sources: own});
      const gone = synced.entries.filter(entry => entry.state === 'orphan');
      io.out(
        `✓ ${shared.removed.length} file(s) removed from ~/.looprig, and ${gone.length} written out for the harnesses.`
      );
      for (const kept of shared.kept) {
        io.out(
          `· ~/${kept} was changed since looprig wrote it; left as it is.`
        );
      }
      const launchers = removeLaunchers(own, LAUNCHERS);
      if (launchers.length > 0) {
        io.out(
          `✓ Launchers removed: ${launchers.join(', ')}. If you added ${toPosix(own)}/bin to your PATH, take it out again.`
        );
      }
      io.out(
        'Repositories were not touched: each `.looprig/` and its record are as they were.'
      );
      return EXIT_OK;
    },
  },
};
