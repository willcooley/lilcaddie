import {
  PLUGIN_NAME,
  claudePluginEnabled,
  detectHarnesses,
  hasLilCaddieHooks,
  hookConfig,
  installHooks,
  installMcp,
  installSharedFiles,
  shownPath,
  syncHarnesses,
  userInstallPresent,
  writeLaunchers,
  type InstallScope,
} from '@lilcaddie/harness';
import {
  HARNESS_IDS,
  isHarnessId,
  isLilCaddieError,
  toPosix,
  userDirectory,
  userHome,
  type HarnessId,
} from '@lilcaddie/shared';

import {UsageError, type CliIo, type Options, type Parsed} from '../command.js';
import {selfCommands, selfCommandsFor} from '../self.js';

export const HARNESS_NAME: Readonly<Record<HarnessId, string>> = {
  claude: 'Claude Code',
  codex: 'Codex CLI',
  gemini: 'Gemini CLI',
  opencode: 'OpenCode',
  copilot: 'Copilot CLI',
};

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

export const SCOPE_OPTIONS = {
  user: {type: 'boolean'},
  project: {type: 'boolean'},
} as const satisfies Options;

export const SCOPE_USAGE = '[--user|--project]';

export function scopeIn(args: Parsed): InstallScope {
  const project = args.values['project'] === true;
  if (project && args.values['user'] === true) {
    throw new UsageError('--user and --project cannot both be given.');
  }
  return project ? 'project' : 'user';
}

export function scopeFlag(scope: InstallScope): string {
  return scope === 'project' ? ' --project' : '';
}

/**
 * Copilot CLI's documentation says it also runs the hooks in a repository's
 * `.claude/settings.json`. With lilcaddie's there and its own installed, each
 * would run twice in Copilot CLI, and a stop judged twice uses two attempts.
 */
function noteHooksCopilotAlsoReads(io: CliIo, repository: string): void {
  let claudeHooks: boolean;
  try {
    claudeHooks = hasLilCaddieHooks(repository, 'claude');
  } catch {
    return;
  }
  if (!claudeHooks) return;
  io.out(
    `· ${HARNESS_NAME.copilot}: its documentation says it also runs the hooks in a repository’s .claude/settings.json, and this repository has lilcaddie’s there. In Copilot CLI each would then run twice here, and a stop judged twice uses two of a phase’s attempts. This has not been tried in Copilot CLI. To keep one set, take the repository’s Claude Code hooks out and install them for yourself: lilcaddie hooks uninstall claude --project, then lilcaddie hooks install claude`
  );
}

export function installHooksFor(
  io: CliIo,
  base: string,
  harnesses: readonly HarnessId[],
  command: string,
  required: boolean,
  scope: InstallScope = 'project'
): HarnessId[] {
  const done: HarnessId[] = [];
  for (const harness of harnesses) {
    if (hookConfig(harness, command) === null) {
      io.out(
        `· ${HARNESS_NAME[harness]}: no hooks. It loads plugins, and lilcaddie does not generate one.`
      );
      continue;
    }
    try {
      const hooks = installHooks(base, harness, command, {scope});
      const file = shownPath(scope, hooks.file);
      done.push(harness);
      io.out(
        hooks.changed.length === 0
          ? `✓ ${HARNESS_NAME[harness]}: hooks already in ${file}.`
          : `✓ ${HARNESS_NAME[harness]}: hooks added to ${file} (${hooks.changed.join(', ')}).`
      );
      if (harness === 'copilot' && scope === 'project') {
        noteHooksCopilotAlsoReads(io, base);
      }
    } catch (error) {
      if (required || !isLilCaddieError(error, 'E_HUMAN_ONLY')) throw error;
      io.out(
        `· ${HARNESS_NAME[harness]}: hooks not installed, because this is running inside an agent. A person installs them: lilcaddie hooks install ${harness}${scopeFlag(scope)}`
      );
    }
  }
  return done;
}

export function installMcpFor(
  io: CliIo,
  base: string,
  harnesses: readonly HarnessId[],
  start: {readonly command: string; readonly args: readonly string[]},
  scope: InstallScope,
  kept: (harness: HarnessId) => string
): HarnessId[] {
  const untried: HarnessId[] = [];
  for (const harness of harnesses) {
    const mcp = installMcp(base, harness, start.command, start.args, scope);
    if (!mcp.verified) untried.push(harness);
    const file = shownPath(scope, mcp.file);
    io.out(
      mcp.change === 'kept'
        ? `· ${HARNESS_NAME[harness]}: ${file} already has a different lilcaddie entry; left as it is. ${kept(harness)}`
        : `✓ ${HARNESS_NAME[harness]}: MCP server ${mcp.change} in ${file}.`
    );
  }
  return untried;
}

export function userHarnesses(
  io: CliIo,
  asked: HarnessId[] | undefined
): HarnessId[] {
  if (asked !== undefined) return asked;
  const detected = detectHarnesses(userHome(), {
    place: 'your home directory',
  });
  if (detected.length === 0) {
    throw new UsageError(
      `No harness was named and none was found on this machine. Say which: --harness ${HARNESS_IDS.join(' | ')} (repeat it for several).`
    );
  }
  io.out('Harnesses found:');
  for (const found of detected) {
    io.out(`  ${HARNESS_NAME[found.harness]} — ${found.because}`);
  }
  return detected.map(found => found.harness);
}

/** `/lilcaddie:update` in Claude Code, and the like: a command the plugin adds. */
export function pluginCommand(name: string): string {
  return `/${PLUGIN_NAME}:${name}`;
}

/**
 * All that a repository needs from the person's own folders when the plugin
 * set it up: launchers, which start the plugin's copy. One that `lilcaddie
 * install` wrote starts that installation, and is left to it.
 */
export function writePluginLaunchers(io: CliIo): void {
  const own = userDirectory();
  if (userInstallPresent(own)) {
    io.out(
      '· lilcaddie is also installed for you by `lilcaddie install`. Its launchers were left as they are, and `lilcaddie doctor` says what is there twice.'
    );
    return;
  }
  const {scripts} = selfCommandsFor(io);
  if (scripts === null) return;
  const launchers = writeLaunchers(own, [
    {name: 'lilcaddie', script: scripts.cli},
    {name: 'lilcaddie-mcp', script: scripts.mcp},
  ]);
  const directory = toPosix(launchers.directory);
  io.out(
    `✓ Launchers in ${directory} start this version of the plugin.${launchers.onPath ? '' : ' That folder is not on your PATH; add it to run `lilcaddie` by name.'}`
  );
}

export interface UserInstallOptions {
  readonly hooks: 'install' | 'required' | 'existing' | 'none';
  readonly force?: boolean;
  readonly repository?: string | undefined;
  readonly addsToPath?: boolean;
}

export function installForUser(
  io: CliIo,
  harnesses: readonly HarnessId[],
  options: UserInstallOptions
): HarnessId[] {
  const home = userHome();
  const own = userDirectory();
  const self = selfCommands();
  const force = options.force === true;

  const shared = installSharedFiles(own, {force});
  const synced = syncHarnesses(home, {
    harnesses,
    scope: 'user',
    sources: own,
    force,
  });
  io.out(
    shared.written.length === 0 &&
      shared.retired.length === 0 &&
      !synced.applied
      ? `✓ lilcaddie’s own commands and skill are current in your home directory (${synced.commands.length} command(s), ${synced.skills.length} skill(s)).`
      : `✓ lilcaddie’s own commands and skill written out for each harness in your home directory (${synced.commands.length} command(s), ${synced.skills.length} skill(s)). Their source is ~/.lilcaddie.`
  );

  if (self.scripts === null) {
    io.out(
      '· No launchers written: the built programs were not found beside this one, so there is nothing for them to start.'
    );
  } else {
    const launchers = writeLaunchers(own, [
      {name: 'lilcaddie', script: self.scripts.cli},
      {name: 'lilcaddie-mcp', script: self.scripts.mcp},
    ]);
    const directory = toPosix(launchers.directory);
    io.out(
      launchers.written.length === 0
        ? `✓ Launchers in ${directory} are current.`
        : `✓ Launchers written to ${directory}: lilcaddie, lilcaddie-mcp.`
    );
    if (!launchers.onPath && options.addsToPath !== true) {
      io.out(
        `· ${directory} is not on your PATH, so \`lilcaddie\` does not run by name yet. To add it: ${self.cli} install --add-to-path  (a person runs it, not an agent)`
      );
    }
  }

  const untried = new Set(
    installMcpFor(
      io,
      home,
      harnesses,
      self.mcp,
      'user',
      harness =>
        `\`lilcaddie mcp config ${harness}\` prints the one this would write.`
    )
  );

  if (options.hooks !== 'none') {
    const wanted =
      options.hooks === 'existing'
        ? harnesses.filter(harness => hasLilCaddieHooks(home, harness))
        : harnesses;
    const hooked = installHooksFor(
      io,
      home,
      wanted,
      self.cli,
      options.hooks === 'required',
      'user'
    );
    for (const harness of hooked) {
      untried.add(harness);
      if (harness === 'copilot' && options.repository !== undefined) {
        noteHooksCopilotAlsoReads(io, options.repository);
      }
      if (
        options.repository !== undefined &&
        hasLilCaddieHooks(options.repository, harness)
      ) {
        io.out(
          `· ${HARNESS_NAME[harness]}: this repository has lilcaddie’s hooks in its own settings too, so each would run twice here. Take the repository’s out: lilcaddie hooks uninstall ${harness} --project`
        );
      }
    }
  }
  if (harnesses.includes('claude') && claudePluginEnabled(home)) {
    io.out(
      `· ${HARNESS_NAME.claude}: the lilcaddie plugin is on there too, so its server is listed twice. The plugin’s hooks stand aside for these. To keep one: \`lilcaddie uninstall --harness claude\`, or turn the plugin off in /plugin.`
    );
  }
  return [...untried];
}
