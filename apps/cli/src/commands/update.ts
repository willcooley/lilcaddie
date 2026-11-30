/**
 * `update`: brings a repository that was set up with an earlier looprig in
 * line with this one.
 *
 * `setup` creates; `update` refreshes. It rewrites only what looprig itself
 * wrote — its MCP entry, its own hooks, the files `sync` generated, its
 * block in a context file — and never a file a person has changed. It also
 * rebuilds what is derived from the repository: the code map and the
 * application profile. Where it would have to, it says so and
 * names the command that does it deliberately.
 *
 * It refreshes looprig where it is installed and adds it nowhere new: the
 * person's own settings when `looprig install` put it there, the
 * repository's files where they hold it.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {PROJECT_DIR, findProjectRoot} from '@looprig/core';
import {
  AGENTS_TOML,
  hasLooprigHooks,
  hasMcpEntry,
  installCommands,
  hasEarlierNames,
  installFlow,
  readSandboxSetting,
  userInstallPresent,
  listFlows,
  readAgentsToml,
  syncHarnesses,
} from '@looprig/harness';
import {
  HARNESS_IDS,
  isLooprigError,
  userDirectory,
  userHome,
  type HarnessId,
} from '@looprig/shared';

import {
  EXIT_OK,
  SYNC_AFTER_TRUST,
  unsyncable,
  type Command,
} from '../command.js';
import {mcpStartFor, selfCommands} from '../self.js';
import {
  chooseHarnesses,
  indexWhereTheRecordIs,
  onboardHint,
  printCommands,
  reportOnboardFlow,
  writeContextFilesFor,
} from './setup.js';
import {
  harnessesIn,
  installForUser,
  installHooksFor,
  installMcpFor,
} from './wiring.js';

export const UPDATE_COMMANDS: Readonly<Record<string, Command>> = {
  update: {
    usage: `looprig update [--harness <${HARNESS_IDS.join('|')}>]... [--no-context-files]`,
    summary:
      'After upgrading looprig, or when the repository has changed: refresh its MCP entry, hooks, flows, skills, commands, code map, application profile and its block in each context file, in your own settings and in this repository, wherever looprig is installed. Leaves your edits alone.',
    options: {
      harness: {type: 'string', multiple: true},
      'no-context-files': {type: 'boolean'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      // Refuses, with what to do, where there is no project: that is setup's job.
      const root = findProjectRoot(io.cwd);
      const harnesses = chooseHarnesses(io, root, harnessesIn(args));
      const self = selfCommands();
      // Where the repository keeps its record is where its server runs.
      const sandboxed = readSandboxSetting(root) !== null;
      const mcpStart = mcpStartFor(sandboxed);
      const home = userHome();
      const userWide = userInstallPresent(userDirectory());

      // The person's own installation first: it serves this repository too.
      // Hooks only where they already are, as below.
      if (userWide) {
        installForUser(io, harnesses, {hooks: 'existing', repository: root});
      }

      // The repository's own entry: refreshed where there is one. Where
      // looprig is not installed for the person, the repository's entry is
      // the only one there can be, so it is added if it is missing.
      installMcpFor(
        io,
        root,
        harnesses.filter(
          harness => !userWide || sandboxed || hasMcpEntry(root, harness)
        ),
        mcpStart,
        'project',
        harness =>
          `Rewriting that file would lose its comments. \`looprig mcp config ${harness} --project\` prints the current one.`
      );

      // Only where hooks are already installed: update does not turn on what
      // setup was told to leave out.
      const hooked: HarnessId[] = harnesses.filter(harness =>
        hasLooprigHooks(root, harness)
      );
      if (hooked.length > 0) {
        installHooksFor(io, root, hooked, self.cli, false);
      } else if (!harnesses.some(harness => hasLooprigHooks(home, harness))) {
        io.out(
          '· No looprig hooks are installed here, so none were refreshed. `looprig setup` adds them.'
        );
      }

      // A flow counts as installed when its loop is here. Its files are taken
      // from this looprig only where that replaces nothing: a file that
      // differs may be the user's edit, or a variable they set.
      for (const flow of listFlows()) {
        const {name} = flow.manifest;
        const loop = path.join(root, PROJECT_DIR, 'loops', `${name}.json`);
        if (!fs.existsSync(loop)) continue;
        try {
          const installed = installFlow(root, flow);
          io.out(
            installed.written.length === 0
              ? `✓ Flow "${name}" is current.`
              : `✓ Flow "${name}": ${installed.written.length} new file(s) added.`
          );
          if (installed.earlier.length > 0) {
            io.out(
              `· Flow "${name}": ${installed.earlier.length} file(s) under the names an earlier looprig used, before skills and commands were named looprig-<name>, are still here. \`looprig flow install ${name} --force\` takes them out.`
            );
          }
        } catch (error) {
          if (!isLooprigError(error, 'E_SYNC_CONFLICT')) throw error;
          io.out(
            hasEarlierNames(root, flow)
              ? `· Flow "${name}" is as an earlier looprig installed it: its skills and commands are now named looprig-<name>, and its loop names them so. Left as it is, because its files may hold your changes or a value you set. To take this version: looprig flow install ${name} --force (add --set for each value you changed). That also takes out the files under the earlier names.`
              : `· Flow "${name}" differs from this looprig's version, in files that may hold your changes or a value you set; left as it is. To take this version: looprig flow install ${name} --force (add --set for each value you changed).`
          );
        }
      }

      // New with this looprig, so an earlier setup could not have added it.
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
      const unread = unsyncable(io, root);
      if (unread === null) {
        const synced = syncHarnesses(root, {harnesses});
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

      if (
        self.located &&
        harnesses.some(harness => hasMcpEntry(root, harness))
      ) {
        io.out(
          'Note: the settings in this repository name this checkout by its full path, so they suit this machine.'
        );
      }
      return EXIT_OK;
    },
  },
};
