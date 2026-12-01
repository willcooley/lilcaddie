import {
  hasLilCaddieHooks,
  hookConfig,
  removeLaunchers,
  removeSharedFiles,
  shownPath,
  syncHarnesses,
  uninstallHooks,
  uninstallMcp,
} from '@lilcaddie/harness';
import {
  HARNESS_IDS,
  isLilCaddieError,
  toPosix,
  userDirectory,
  userHome,
} from '@lilcaddie/shared';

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

const LAUNCHERS = ['lilcaddie', 'lilcaddie-mcp'] as const;

export const INSTALL_COMMANDS: Readonly<Record<string, Command>> = {
  install: {
    usage: `lilcaddie install ${SCOPE_USAGE} [--harness <${HARNESS_IDS.join('|')}>]... [--no-hooks] [--hooks] [--force] [--dry-run]`,
    summary:
      'Install lilcaddie for you, in every repository on this machine: launchers for `lilcaddie` and `lilcaddie-mcp`, its own commands and skill, and the MCP entry and hooks in each harness’s own settings. --project installs into this repository instead, as `lilcaddie setup --project` does. --no-hooks leaves hooks out; --force replaces files in your home directory that differ from lilcaddie’s.',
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
        const setup = SETUP_COMMANDS['setup'];
        if (setup?.needs !== 'nothing') {
          throw new UsageError('`lilcaddie setup --project` does this.');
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
          `Would install lilcaddie for you, for: ${harnesses.join(', ')}. Paths are in your home directory.`
        );
        io.out(
          '· copy lilcaddie’s own commands and skill to ~/.lilcaddie, and write them out for each harness'
        );
        io.out(
          '· write launchers for `lilcaddie` and `lilcaddie-mcp` to ~/.lilcaddie/bin'
        );
        for (const harness of harnesses) {
          io.out(
            `· ${HARNESS_NAME[harness]}: add the lilcaddie MCP server to its own settings (${[self.mcp.command, ...self.mcp.args].join(' ')})`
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
        'lilcaddie is now in every repository you open with these harnesses. In one that has no `.lilcaddie/` its hooks do nothing and its tools say so.'
      );
      io.out('Next, in a repository you want to work in:');
      io.out(
        `  ${self.cli} setup    (creates .lilcaddie/ there, with the example loop and the first flows)`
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
          'Note: the built programs were not found beside this one, so the settings name `lilcaddie` and `lilcaddie-mcp`. They must be on the PATH.'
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
    usage: `lilcaddie uninstall [--harness <${HARNESS_IDS.join('|')}>]...`,
    summary:
      'Take out what `lilcaddie install` put in your home directory: the hooks and MCP entry in each harness’s own settings, lilcaddie’s own commands and skill, and the launchers. Leaves every repository, and anything you changed, as it is.',
    options: {harness: {type: 'string', multiple: true}},
    needs: 'nothing',
    run: ({io, args}) => {
      const home = userHome();
      const own = userDirectory();
      const asked = harnessesIn(args);
      const harnesses = asked ?? HARNESS_IDS;
      for (const harness of harnesses) {
        if (hasLilCaddieHooks(home, harness)) {
          try {
            const hooks = uninstallHooks(home, harness);
            if (hooks.changed.length > 0) {
              io.out(
                `✓ ${HARNESS_NAME[harness]}: hooks removed from ${shownPath('user', hooks.file)}.`
              );
            }
          } catch (error) {
            if (!isLilCaddieError(error, 'E_HUMAN_ONLY')) throw error;
            io.out(
              `· ${HARNESS_NAME[harness]}: hooks not removed, because this is running inside an agent. A person removes them: lilcaddie hooks uninstall ${harness}`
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
            `· ${HARNESS_NAME[harness]}: ${file} still has lilcaddie’s MCP entry. lilcaddie does not rewrite that file, which would lose its comments; delete the [mcp_servers.lilcaddie] table by hand.`
          );
        }
      }
      if (asked !== undefined) {
        io.out(
          'lilcaddie’s own commands, skill and launchers were left in place, for the harnesses not named. `lilcaddie uninstall` with no harness removes them.'
        );
        return EXIT_OK;
      }
      const shared = removeSharedFiles(own);
      const synced = syncHarnesses(home, {scope: 'user', sources: own});
      const gone = synced.entries.filter(entry => entry.state === 'orphan');
      io.out(
        `✓ ${shared.removed.length} file(s) removed from ~/.lilcaddie, and ${gone.length} written out for the harnesses.`
      );
      for (const kept of shared.kept) {
        io.out(
          `· ~/${kept} was changed since lilcaddie wrote it; left as it is.`
        );
      }
      const launchers = removeLaunchers(own, LAUNCHERS);
      if (launchers.length > 0) {
        io.out(
          `✓ Launchers removed: ${launchers.join(', ')}. If you added ${toPosix(own)}/bin to your PATH, take it out again.`
        );
      }
      io.out(
        'Repositories were not touched: each `.lilcaddie/` and its record are as they were.'
      );
      return EXIT_OK;
    },
  },
};
