/**
 * Connecting harnesses to looprig: what `install`, `setup`, `update` and the
 * `hooks` commands share.
 *
 * There are two places to connect one. The person's own harness settings, in
 * their home directory, serve every repository on the machine: that is the
 * default. A repository's files serve everyone who clones it, and touch
 * nothing outside it: that is `--project`.
 */
import {
  detectHarnesses,
  hasLooprigHooks,
  hookConfig,
  installHooks,
  installMcp,
  installSharedFiles,
  shownPath,
  syncHarnesses,
  writeLaunchers,
  type InstallScope,
} from '@looprig/harness';
import {
  HARNESS_IDS,
  isHarnessId,
  isLooprigError,
  toPosix,
  userDirectory,
  userHome,
  type HarnessId,
} from '@looprig/shared';

import {UsageError, type CliIo, type Options, type Parsed} from '../command.js';
import {selfCommands} from '../self.js';

/** What each harness is called when talking to a person. */
export const HARNESS_NAME: Readonly<Record<HarnessId, string>> = {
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

/** The two options that say where to install; see {@link scopeIn}. */
export const SCOPE_OPTIONS = {
  user: {type: 'boolean'},
  project: {type: 'boolean'},
} as const satisfies Options;

/** How the scope options read in a command's usage line. */
export const SCOPE_USAGE = '[--user|--project]';

/**
 * Where a command was asked to install: the person's own settings unless
 * `--project` says this repository's.
 *
 * @throws UsageError when both were given.
 */
export function scopeIn(args: Parsed): InstallScope {
  const project = args.values['project'] === true;
  if (project && args.values['user'] === true) {
    throw new UsageError('--user and --project cannot both be given.');
  }
  return project ? 'project' : 'user';
}

/** ` --project` for a command line that must name the repository's scope. */
export function scopeFlag(scope: InstallScope): string {
  return scope === 'project' ? ' --project' : '';
}

/**
 * Installs or refreshes hooks for the harnesses that take them.
 *
 * @param base The repository root, or the home directory for `user`.
 * @param required True when the user asked for hooks by name: then a refusal
 *     (inside an agent process) is an error. Otherwise it is reported and
 *     skipped, because hooks were only the default.
 * @returns The harnesses whose hook settings were written.
 */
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
        `· ${HARNESS_NAME[harness]}: no hooks. It loads plugins, and looprig does not generate one.`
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
    } catch (error) {
      if (required || !isLooprigError(error, 'E_HUMAN_ONLY')) throw error;
      io.out(
        `· ${HARNESS_NAME[harness]}: hooks not installed, because this is running inside an agent. A person installs them: looprig hooks install ${harness}${scopeFlag(scope)}`
      );
    }
  }
  return done;
}

/**
 * Sets looprig's MCP entry for each harness and says what changed.
 *
 * @param base The repository root, or the home directory for `user`.
 * @param kept What to say after "left as it is" where a different entry was
 *     not rewritten.
 * @returns The harnesses whose entry has not been run in that harness.
 */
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
        ? `· ${HARNESS_NAME[harness]}: ${file} already has a different looprig entry; left as it is. ${kept(harness)}`
        : `✓ ${HARNESS_NAME[harness]}: MCP server ${mcp.change} in ${file}.`
    );
  }
  return untried;
}

/**
 * The harnesses to install for the person: the ones asked for, else the
 * ones this machine has, by their folder in the home directory or their
 * program on the PATH.
 *
 * @throws UsageError when none was named and none was found.
 */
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

/** How to put a folder on the PATH for good, on this platform. */
function pathAdvice(directory: string): string {
  return process.platform === 'win32'
    ? `In PowerShell, once: [Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path', 'User') + ';${directory.replaceAll('/', '\\')}', 'User')  — then open a new terminal.`
    : `Add this line to your shell's profile, then open a new terminal: export PATH="${directory}:$PATH"`;
}

export interface UserInstallOptions {
  /**
   * What to do about hooks: install them, install them or fail (`required`),
   * refresh them only where they already are (`existing`), or leave them.
   */
  readonly hooks: 'install' | 'required' | 'existing' | 'none';
  /** Replace files in the home directory that differ from looprig's. */
  readonly force?: boolean;
  /**
   * The repository this was run in, if any: its own hooks would run beside
   * the person's, and that is said.
   */
  readonly repository?: string | undefined;
}

/**
 * Installs looprig for the person: the commands and the skill about looprig
 * itself, written out for each harness; launchers for the PATH; and each
 * harness's own MCP entry and hooks. Afterwards looprig is there in every
 * repository on the machine. Safe to run again: it changes only what differs.
 *
 * @returns The harnesses whose settings have not been run in that harness.
 * @throws LooprigError `E_SYNC_CONFLICT` when files in the home directory
 *     would be replaced, before anything is written.
 */
export function installForUser(
  io: CliIo,
  harnesses: readonly HarnessId[],
  options: UserInstallOptions
): HarnessId[] {
  const home = userHome();
  const own = userDirectory();
  const self = selfCommands();
  const force = options.force === true;

  // First the two steps that can refuse, so a refusal leaves nothing behind.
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
      ? `✓ looprig’s own commands and skill are current in your home directory (${synced.commands.length} command(s), ${synced.skills.length} skill(s)).`
      : `✓ looprig’s own commands and skill written out for each harness in your home directory (${synced.commands.length} command(s), ${synced.skills.length} skill(s)). Their source is ~/.looprig.`
  );

  if (self.scripts === null) {
    io.out(
      '· No launchers written: the built programs were not found beside this one, so there is nothing for them to start.'
    );
  } else {
    const launchers = writeLaunchers(own, [
      {name: 'looprig', script: self.scripts.cli},
      {name: 'looprig-mcp', script: self.scripts.mcp},
    ]);
    const directory = toPosix(launchers.directory);
    io.out(
      launchers.written.length === 0
        ? `✓ Launchers in ${directory} are current.`
        : `✓ Launchers written to ${directory}: looprig, looprig-mcp.`
    );
    if (!launchers.onPath) {
      io.out(
        `· ${directory} is not on your PATH, so \`looprig\` does not run by name yet. ${pathAdvice(directory)}`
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
        `\`looprig mcp config ${harness}\` prints the one this would write.`
    )
  );

  if (options.hooks !== 'none') {
    const wanted =
      options.hooks === 'existing'
        ? harnesses.filter(harness => hasLooprigHooks(home, harness))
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
      if (
        options.repository !== undefined &&
        hasLooprigHooks(options.repository, harness)
      ) {
        io.out(
          `· ${HARNESS_NAME[harness]}: this repository has looprig’s hooks in its own settings too, so each would run twice here. Take the repository’s out: looprig hooks uninstall ${harness} --project`
        );
      }
    }
  }
  return [...untried];
}
