import * as fs from 'node:fs';
import * as path from 'node:path';

import {PROJECT_DIR, findProjectRoot} from '@lilcaddie/core';
import {
  AGENTS_TOML,
  hasLilCaddieHooks,
  hasMcpEntry,
  installCommands,
  hasEarlierNames,
  readSandboxSetting,
  userInstallPresent,
  listFlows,
  readAgentsToml,
  syncHarnesses,
} from '@lilcaddie/harness';
import {
  HARNESS_IDS,
  isLilCaddieError,
  userDirectory,
  userHome,
  type HarnessId,
} from '@lilcaddie/shared';

import {EXIT_OK, SYNC_AFTER_TRUST, type Command} from '../command.js';
import {lastingCli, mcpStartFor, selfCommandsFor} from '../self.js';
import {installKeepingScannersOut, selfVariables} from './flow.js';
import {
  chooseHarnesses,
  indexWhereTheRecordIs,
  onboardHint,
  printCommands,
  reportOnboardFlow,
  writeContextFilesFor,
} from './setup.js';
import {definitionsToWriteOut} from './sync.js';
import {
  harnessesIn,
  installForUser,
  installHooksFor,
  installMcpFor,
  writePluginLaunchers,
} from './wiring.js';

export const UPDATE_COMMANDS: Readonly<Record<string, Command>> = {
  update: {
    usage: `lilcaddie update [--harness <${HARNESS_IDS.join('|')}>]... [--no-context-files]`,
    summary:
      'After upgrading lilcaddie, or when the repository has changed: refresh its MCP entry, hooks, flows, skills, commands, code map, application profile and its block in each context file, in your own settings and in this repository, wherever lilcaddie is installed. Leaves your edits alone.',
    options: {
      harness: {type: 'string', multiple: true},
      'no-context-files': {type: 'boolean'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const root = findProjectRoot(io.cwd);
      const harnesses = chooseHarnesses(io, root, harnessesIn(args));
      const self = selfCommandsFor(io);
      const fromPlugin = io.fromPlugin === true;
      const sandboxed = readSandboxSetting(root) !== null;
      const mcpStart = mcpStartFor(sandboxed);
      const home = userHome();
      const userWide = userInstallPresent(userDirectory());

      if (fromPlugin) {
        writePluginLaunchers(io);
      } else if (userWide) {
        installForUser(io, harnesses, {hooks: 'existing', repository: root});
      }

      // What names a program by its path belongs to the installation that wrote it, not to the plugin.
      const wired = fromPlugin ? [] : harnesses;
      installMcpFor(
        io,
        root,
        wired.filter(
          harness => !userWide || sandboxed || hasMcpEntry(root, harness)
        ),
        mcpStart,
        'project',
        harness =>
          `Rewriting that file would lose its comments. \`lilcaddie mcp config ${harness} --project\` prints the current one.`
      );

      const hooked: HarnessId[] = wired.filter(harness =>
        hasLilCaddieHooks(root, harness)
      );
      if (hooked.length > 0) {
        installHooksFor(io, root, hooked, self.cli, false);
      } else if (
        !fromPlugin &&
        !harnesses.some(harness => hasLilCaddieHooks(home, harness))
      ) {
        io.out(
          '· No lilcaddie hooks are installed here, so none were refreshed. `lilcaddie setup` adds them.'
        );
      }

      for (const flow of listFlows()) {
        const {name} = flow.manifest;
        const loop = path.join(root, PROJECT_DIR, 'loops', `${name}.json`);
        if (!fs.existsSync(loop)) continue;
        try {
          const {install: installed, without} = installKeepingScannersOut(
            root,
            flow,
            selfVariables(flow, lastingCli(io))
          );
          const kept =
            without.length === 0
              ? ''
              : ` It is installed without ${without.join(', ')}, and stays so.`;
          io.out(
            installed.written.length === 0
              ? `✓ Flow "${name}" is current.${kept}`
              : `✓ Flow "${name}": ${installed.written.length} new file(s) added.${kept}`
          );
          if (installed.earlier.length > 0) {
            io.out(
              `· Flow "${name}": ${installed.earlier.length} file(s) under the names an earlier lilcaddie used, before skills and commands were named lilcaddie-<name>, are still here. \`lilcaddie flow install ${name} --force\` takes them out.`
            );
          }
        } catch (error) {
          if (!isLilCaddieError(error, 'E_SYNC_CONFLICT')) throw error;
          io.out(
            hasEarlierNames(root, flow)
              ? `· Flow "${name}" is as an earlier lilcaddie installed it: its skills and commands are now named lilcaddie-<name>, and its loop names them so. Left as it is, because its files may hold your changes or a value you set. To take this version: lilcaddie flow install ${name} --force (add --set for each value you changed). That also takes out the files under the earlier names.`
              : `· Flow "${name}" differs from this lilcaddie's version, in files that may hold your changes or a value you set; left as it is. To take this version: lilcaddie flow install ${name} --force (add --set for each value you changed).`
          );
        }
      }

      reportOnboardFlow(io, root);

      if (readAgentsToml(root).commands.length > 0) {
        const commands = installCommands(root);
        io.out(
          commands.applied
            ? `✓ Commands from ${AGENTS_TOML} brought up to date.`
            : `✓ Commands from ${AGENTS_TOML} are current.`
        );
        printCommands(io, commands, false);
      }
      const {definitions, problem: unread} = definitionsToWriteOut(io, root);
      if (unread === null) {
        const synced = syncHarnesses(root, {harnesses, definitions});
        io.out(
          synced.applied
            ? `✓ Skills and commands written out again for each harness (${synced.entries.filter(entry => entry.state !== 'current').length} file(s) changed).`
            : '✓ Skills and commands for each harness are current.'
        );
      } else {
        io.out(
          `· This repository's skills and commands were not written out for the harnesses. ${unread} ${SYNC_AFTER_TRUST}`
        );
      }

      const context = await indexWhereTheRecordIs(io, root);
      if (args.values['no-context-files'] !== true) {
        writeContextFilesFor(io, root, harnesses, context);
      }
      const onboard = onboardHint(context, self.cli);
      if (onboard !== null) io.out(`Next:\n${onboard}`);

      if (self.located && wired.some(harness => hasMcpEntry(root, harness))) {
        io.out(
          'Note: the settings in this repository name this checkout by its full path, so they suit this machine.'
        );
      }
      return EXIT_OK;
    },
  },
};
