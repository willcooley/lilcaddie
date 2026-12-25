import {findProjectRoot, limitsLine, recordLimits} from '@lilcaddie/core';
import {
  handleHook,
  hasLilCaddieHooks,
  hookConfig,
  opencodePlugin,
  installHooks,
  installStatusLine,
  mcpConfig,
  shownPath,
  uninstallHooks,
  type HooksChange,
  type InstallScope,
} from '@lilcaddie/harness';
import {
  HARNESS_IDS,
  HOOK_EVENTS,
  isHarnessId,
  isHookEvent,
  readEnv,
  userHome,
  type HarnessId,
} from '@lilcaddie/shared';
import {
  EXIT_OK,
  UsageError,
  required,
  requiresTrust,
  text,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {selfCommands, selfSandboxMcp} from '../self.js';
import {SCOPE_OPTIONS, SCOPE_USAGE, scopeFlag, scopeIn} from './wiring.js';

const SESSION_ROOT_VARIABLES: readonly string[] = [
  'CLAUDE_PROJECT_DIR',
  'GEMINI_PROJECT_DIR',
];

/** The root of the session's repository, where the harness names it. */
export function sessionRoot(): string | undefined {
  return SESSION_ROOT_VARIABLES.map(readEnv).find(value => value !== undefined);
}

function holdsHooks(base: string): boolean {
  try {
    return hasLilCaddieHooks(base, 'claude');
  } catch {
    // Settings lilcaddie cannot read are none Claude Code runs a hook from.
    return false;
  }
}

/**
 * Whether a hook of the plugin's leaves the event to lilcaddie's hooks in
 * the person's or the repository's own settings. Claude Code runs both, and
 * a stop judged twice uses two of a phase's attempts. It is said once, as
 * the session starts, where there is a project to say it about.
 */
export function pluginHookStandsAside(io: CliIo, args: Parsed): boolean {
  if (io.fromPlugin !== true) return false;
  const root = sessionRoot() ?? io.cwd;
  if (!holdsHooks(userHome()) && !holdsHooks(root)) return false;
  if (args.positionals[1] === 'session-start') {
    try {
      findProjectRoot(root);
    } catch {
      return true;
    }
    io.out(
      JSON.stringify({
        systemMessage:
          'lilcaddie is connected twice: by its plugin, and by hooks in your settings or this repository’s. The plugin’s hooks stand aside, so nothing is judged twice. To keep only the plugin, run `lilcaddie uninstall --harness claude` (your settings) or `lilcaddie hooks uninstall claude --project` (this repository’s) in a terminal.',
      })
    );
  }
  return true;
}

export function harnessArgument(args: Parsed): HarnessId {
  const harness = required(args, 0, 'the harness');
  if (!isHarnessId(harness)) {
    throw new UsageError(
      `Unknown harness "${harness}". Use one of: ${HARNESS_IDS.join(', ')}.`
    );
  }
  return harness;
}

function baseOf(scope: InstallScope, cwd: string): string {
  return scope === 'user' ? userHome() : findProjectRoot(cwd);
}

function reportChange(
  io: CliIo,
  change: HooksChange,
  verb: string,
  scope: InstallScope
): void {
  const file = shownPath(scope, change.file);
  if (change.changed.length === 0) {
    io.out(`${file} needed no change.`);
    return;
  }
  io.out(`${verb} ${file}: ${change.changed.join(', ')}.`);
  if (change.unchanged.length > 0) {
    io.out(`Left as they were: ${change.unchanged.join(', ')}.`);
  }
}

export const HOOK_COMMANDS: Readonly<Record<string, Command>> = {
  hook: {
    usage: `lilcaddie hook <${HARNESS_IDS.join('|')}> <${HOOK_EVENTS.join('|')}>`,
    summary: 'Called by a harness, with its hook payload on stdin.',
    needs: 'nothing',
    unrecorded: true,
    run: async ({io, args}) => {
      const harness = args.positionals[0];
      const event = args.positionals[1];
      if (!isHarnessId(harness) || !isHookEvent(event)) {
        io.err(
          `lilcaddie: hook was called with harness "${harness ?? ''}" and event "${event ?? ''}", which it does not know. It did nothing.`
        );
        return EXIT_OK;
      }
      const reply = await handleHook(
        harness,
        event,
        io.stdin === undefined ? '' : await io.stdin(),
        {
          cwd: io.cwd,
          requireTrust: requiresTrust(io),
          sessionRoot: sessionRoot(),
        }
      );
      if (reply.note !== undefined) io.err(reply.note);
      if (reply.output !== null) io.out(JSON.stringify(reply.output));
      return EXIT_OK;
    },
  },

  statusline: {
    usage: 'lilcaddie statusline',
    summary:
      'Called by a harness, Claude Code, as its status line: keeps how much of the subscription’s limits is used, for the dashboard, and prints it.',
    needs: 'nothing',
    unrecorded: true,
    run: async ({io}) => {
      const limits = recordLimits(
        'claude',
        io.stdin === undefined ? '' : await io.stdin()
      );
      io.out(
        limits.length === 0 ? 'lilcaddie' : `lilcaddie · ${limitsLine(limits)}`
      );
      return EXIT_OK;
    },
  },

  'statusline install': {
    usage: `lilcaddie statusline install ${SCOPE_USAGE} [--command <how to run lilcaddie>]`,
    summary:
      'Human only. Make `lilcaddie statusline` Claude Code’s status line, in your own settings or with --project this repository’s. It is the only way Claude Code says how much of a subscription is used.',
    options: {...SCOPE_OPTIONS, command: {type: 'string'}},
    needs: 'nothing',
    humanOnly: true,
    run: ({io, args}) => {
      const scope = scopeIn(args);
      const change = installStatusLine(
        baseOf(scope, io.cwd),
        text(args, 'command') ?? selfCommands().cli
      );
      const file = shownPath(scope, change.file);
      if (change.outcome === 'other') {
        io.out(
          `${file} already has a status line of your own, so it was left as it is. To record the limits as well, have your status line script pass its input on: pipe what it reads to \`${selfCommands().cli} statusline\`.`
        );
        return EXIT_OK;
      }
      io.out(
        change.outcome === 'unchanged'
          ? `${file} needed no change.`
          : `Added lilcaddie's status line to ${file}.`
      );
      io.out(
        'Claude Code names the limits only to subscribers, and only after a session’s first reply. From then on `lilcaddie view` shows how much of the 5-hour and weekly limits is used and left.'
      );
      return EXIT_OK;
    },
  },

  'hooks config': {
    usage: `lilcaddie hooks config <${HARNESS_IDS.join('|')}> ${SCOPE_USAGE} [--command <how to run lilcaddie>]`,
    summary:
      "Print the hook settings to add to a harness's configuration: your own, or with --project this repository's.",
    options: {...SCOPE_OPTIONS, command: {type: 'string'}},
    needs: 'nothing',
    run: ({io, args}) => {
      const harness = harnessArgument(args);
      const scope = scopeIn(args);
      const config = hookConfig(harness, text(args, 'command') ?? 'lilcaddie', {
        scope,
      });
      if (config === null) {
        const plugin = opencodePlugin(text(args, 'command') ?? 'lilcaddie');
        io.out(
          `${harness} has no hook configuration file: it loads plugins, which are code. Save this as ${plugin.file} in the repository, after reading it:`
        );
        io.out('');
        io.out(plugin.text);
        io.out(
          'This file is written from OpenCode’s documentation of its first plugin interface and has never been run in OpenCode. Its documentation says plugins of that interface do not run under its second one. Nothing installs it for you: it is code that would run on every tool call, so read it, and try it, before you rely on it. Its MCP tools work there without hooks.'
        );
        return EXIT_OK;
      }
      io.out(`Merge this into ${shownPath(scope, config.file)}:`);
      io.out('');
      io.out(JSON.stringify(config.content, null, 2));
      io.out('');
      io.out(
        config.verified
          ? 'This shape has been run in that harness.'
          : 'This shape follows the harness’s documentation and has not been run in that harness. Check it against the harness’s own docs.'
      );
      io.out(
        'This prints and changes nothing. `lilcaddie hooks install` merges it into the file for you.'
      );
      return EXIT_OK;
    },
  },

  'hooks install': {
    usage: `lilcaddie hooks install <${HARNESS_IDS.join('|')}> ${SCOPE_USAGE} [--command <how to run lilcaddie>] [--all]`,
    summary:
      "Human only. Merge lilcaddie's hooks into a harness's settings: your own, for every repository, or with --project this repository's. --all adds the per-tool-call recorders.",
    options: {
      ...SCOPE_OPTIONS,
      command: {type: 'string'},
      all: {type: 'boolean'},
    },
    needs: 'nothing',
    humanOnly: true,
    run: ({io, args}) => {
      const harness = harnessArgument(args);
      const scope = scopeIn(args);
      const all = args.values['all'] === true;
      const change = installHooks(
        baseOf(scope, io.cwd),
        harness,
        text(args, 'command') ?? selfCommands().cli,
        {perToolCall: all, scope}
      );
      reportChange(io, change, 'Added hooks to', scope);
      io.out(
        `From now on, sessions in ${scope === 'user' ? 'every repository that has a lilcaddie project' : 'this repository'} are sent back to work while gates fail. Undo with: lilcaddie hooks uninstall ${harness}${scopeFlag(scope)}`
      );
      if (!change.recordsToolCalls) {
        io.out(
          'Not installed: the hooks that record every tool call. Each starts a process per call; add them with --all.'
        );
      }
      if (!change.verified) {
        io.out(
          'These settings follow the harness’s documentation and have not been run in that harness.'
        );
      }
      return EXIT_OK;
    },
  },

  'hooks uninstall': {
    usage: `lilcaddie hooks uninstall <${HARNESS_IDS.join('|')}> ${SCOPE_USAGE}`,
    summary:
      "Human only. Remove lilcaddie's hooks from a harness's settings: your own, or with --project this repository's.",
    options: {...SCOPE_OPTIONS},
    needs: 'nothing',
    humanOnly: true,
    run: ({io, args}) => {
      const harness = harnessArgument(args);
      const scope = scopeIn(args);
      reportChange(
        io,
        uninstallHooks(baseOf(scope, io.cwd), harness),
        'Removed hooks from',
        scope
      );
      return EXIT_OK;
    },
  },

  'mcp config': {
    usage: `lilcaddie mcp config <${HARNESS_IDS.join('|')}> ${SCOPE_USAGE} [--sandbox] [--command <executable>] [--arg <argument>]...`,
    summary:
      "Print the MCP server entry to add to a harness's configuration: your own, or with --project this repository's. --sandbox: the entry that runs the server in the sandbox, where its record is kept; that one is always a repository's.",
    options: {
      ...SCOPE_OPTIONS,
      command: {type: 'string'},
      arg: {type: 'string', multiple: true},
      sandbox: {type: 'boolean'},
    },
    needs: 'nothing',
    run: ({io, args}) => {
      const harness = harnessArgument(args);
      const extra = args.values['arg'];
      const sandboxed = args.values['sandbox'] === true;
      if (
        sandboxed &&
        (text(args, 'command') !== undefined || extra !== undefined)
      ) {
        throw new UsageError(
          '--sandbox names the server itself; leave out --command and --arg.'
        );
      }
      const inSandbox = selfSandboxMcp();
      const scope = sandboxed ? 'project' : scopeIn(args);
      const config = sandboxed
        ? mcpConfig(harness, inSandbox.command, inSandbox.args, scope)
        : mcpConfig(
            harness,
            text(args, 'command') ?? 'lilcaddie-mcp',
            Array.isArray(extra) ? extra : [],
            scope
          );
      io.out(`Merge this into ${shownPath(scope, config.file)}:`);
      io.out('');
      io.out(config.text);
      io.out('');
      io.out(
        config.verified
          ? 'This shape has been run in that harness.'
          : 'This shape follows the harness’s documentation and has not been run in that harness. Check it against the harness’s own docs.'
      );
      io.out(
        sandboxed
          ? 'The harness stays on this machine and needs nothing new: the server and its record are in the sandbox. Build the image first: lilcaddie sandbox build. Docker must be running when the harness starts.'
          : '`lilcaddie install` writes this for you, and puts `lilcaddie-mcp` in ~/.lilcaddie/bin. Without that folder on the PATH, pass the built server: --command node --arg <path-to>/apps/mcp/dist/bin.js'
      );
      return EXIT_OK;
    },
  },
};
