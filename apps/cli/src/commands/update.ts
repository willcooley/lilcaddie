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
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {PROJECT_DIR, findProjectRoot} from '@looprig/core';
import {
  AGENTS_TOML,
  hasLooprigHooks,
  installCommands,
  installFlow,
  installMcp,
  readSandboxSetting,
  listFlows,
  readAgentsToml,
  syncHarnesses,
} from '@looprig/harness';
import {HARNESS_IDS, isLooprigError, type HarnessId} from '@looprig/shared';

import {EXIT_OK, type Command} from '../command.js';
import {mcpStartFor, selfCommands} from '../self.js';
import {
  HARNESS_NAME,
  chooseHarnesses,
  harnessesIn,
  indexWhereTheRecordIs,
  installHooksFor,
  onboardHint,
  printCommands,
  reportOnboardFlow,
  writeContextFilesFor,
} from './setup.js';

export const UPDATE_COMMANDS: Readonly<Record<string, Command>> = {
  update: {
    usage: `looprig update [--harness <${HARNESS_IDS.join('|')}>]... [--no-context-files]`,
    summary:
      'After upgrading looprig, or when the repository has changed: refresh its MCP entry, hooks, flows, skills, commands, code map, application profile and its block in each context file. Leaves your edits alone.',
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
      const mcpStart = mcpStartFor(readSandboxSetting(root) !== null);

      for (const harness of harnesses) {
        const mcp = installMcp(root, harness, mcpStart.command, mcpStart.args);
        io.out(
          mcp.change === 'kept'
            ? `· ${HARNESS_NAME[harness]}: ${mcp.file} has a different looprig entry, and rewriting that file would lose its comments; left as it is. \`looprig mcp config ${harness}\` prints the current one.`
            : `✓ ${HARNESS_NAME[harness]}: MCP server ${mcp.change} in ${mcp.file}.`
        );
      }

      // Only where hooks are already installed: update does not turn on what
      // setup was told to leave out.
      const hooked: HarnessId[] = harnesses.filter(harness =>
        hasLooprigHooks(root, harness)
      );
      if (hooked.length === 0) {
        io.out(
          '· No looprig hooks are installed here, so none were refreshed. `looprig setup` adds them.'
        );
      } else {
        installHooksFor(io, root, hooked, self.cli, false);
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
        } catch (error) {
          if (!isLooprigError(error, 'E_SYNC_CONFLICT')) throw error;
          io.out(
            `· Flow "${name}" differs from this looprig's version, in files that may hold your changes or a value you set; left as it is. To take this version: looprig flow install ${name} --force (add --set for each value you changed).`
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
      const synced = syncHarnesses(root, {harnesses});
      io.out(
        synced.applied
          ? `✓ Skills and commands written out again for each harness (${synced.entries.filter(entry => entry.state !== 'current').length} file(s) changed).`
          : '✓ Skills and commands for each harness are current.'
      );

      const context = await indexWhereTheRecordIs(io, root);
      if (args.values['no-context-files'] !== true) {
        writeContextFilesFor(io, root, harnesses, context);
      }
      const onboard = onboardHint(context, self.cli);
      if (onboard !== null) io.out(`Next:\n${onboard}`);

      if (self.located) {
        io.out(
          'Note: the settings name this checkout by its full path, so they suit this machine.'
        );
      }
      return EXIT_OK;
    },
  },
};
