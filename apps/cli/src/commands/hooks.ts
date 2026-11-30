/**
 * What a harness calls, and the settings that make it call.
 *
 * The settings commands act on the person's own harness settings, which
 * serve every repository, unless `--project` names this repository's.
 */
import {findProjectRoot} from '@looprig/core';
import {
  handleHook,
  hookConfig,
  installHooks,
  mcpConfig,
  shownPath,
  uninstallHooks,
  type HooksChange,
  type InstallScope,
} from '@looprig/harness';
import {
  HARNESS_IDS,
  HOOK_EVENTS,
  isHarnessId,
  isHookEvent,
  readEnv,
  userHome,
  type HarnessId,
} from '@looprig/shared';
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

/**
 * Where a harness says, to the hooks it starts, which directory its session
 * was started in. Not looprig's own variables.
 */
const SESSION_ROOT_VARIABLES: readonly string[] = [
  'CLAUDE_PROJECT_DIR',
  'GEMINI_PROJECT_DIR',
];

function harnessArgument(args: Parsed): HarnessId {
  const harness = required(args, 0, 'the harness');
  if (!isHarnessId(harness)) {
    throw new UsageError(
      `Unknown harness "${harness}". Use one of: ${HARNESS_IDS.join(', ')}.`
    );
  }
  return harness;
}

/** Where a scope's settings are: the home directory, or this repository. */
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
    usage: `looprig hook <${HARNESS_IDS.join('|')}> <${HOOK_EVENTS.join('|')}>`,
    summary: 'Called by a harness, with its hook payload on stdin.',
    needs: 'nothing',
    unrecorded: true,
    run: async ({io, args}) => {
      const harness = args.positionals[0];
      const event = args.positionals[1];
      if (!isHarnessId(harness) || !isHookEvent(event)) {
        // Fail open: a misconfigured hook must not break the agent. Say what
        // is wrong on stderr and let the harness carry on.
        io.err(
          `looprig: hook was called with harness "${harness ?? ''}" and event "${event ?? ''}", which it does not know. It did nothing.`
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
          // Set by the harness for the hooks it starts, not by the agent.
          sessionRoot: SESSION_ROOT_VARIABLES.map(readEnv).find(
            value => value !== undefined
          ),
        }
      );
      if (reply.note !== undefined) io.err(reply.note);
      if (reply.output !== null) io.out(JSON.stringify(reply.output));
      // Always 0. A hook that exits non-zero can block the agent, and the
      // reply above already says everything looprig wants to say.
      return EXIT_OK;
    },
  },

  'hooks config': {
    usage: `looprig hooks config <${HARNESS_IDS.join('|')}> ${SCOPE_USAGE} [--command <how to run looprig>]`,
    summary:
      "Print the hook settings to add to a harness's configuration: your own, or with --project this repository's.",
    options: {...SCOPE_OPTIONS, command: {type: 'string'}},
    needs: 'nothing',
    run: ({io, args}) => {
      const harness = harnessArgument(args);
      const scope = scopeIn(args);
      const config = hookConfig(harness, text(args, 'command') ?? 'looprig', {
        scope,
      });
      if (config === null) {
        io.out(
          `${harness} has no hook configuration file: it loads plugins, which are code. looprig does not generate one yet. Its MCP tools work there without hooks.`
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
        'This prints and changes nothing. `looprig hooks install` merges it into the file for you.'
      );
      return EXIT_OK;
    },
  },

  'hooks install': {
    usage: `looprig hooks install <${HARNESS_IDS.join('|')}> ${SCOPE_USAGE} [--command <how to run looprig>] [--all]`,
    summary:
      "Human only. Merge looprig's hooks into a harness's settings: your own, for every repository, or with --project this repository's. --all adds the per-tool-call recorders.",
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
        // As `install` and `setup` write it: by this program's own path
        // where that is known, so it runs without being on the PATH.
        text(args, 'command') ?? selfCommands().cli,
        {perToolCall: all, scope}
      );
      reportChange(io, change, 'Added hooks to', scope);
      io.out(
        `From now on, sessions in ${scope === 'user' ? 'every repository that has a looprig project' : 'this repository'} are sent back to work while gates fail. Undo with: looprig hooks uninstall ${harness}${scopeFlag(scope)}`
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
    usage: `looprig hooks uninstall <${HARNESS_IDS.join('|')}> ${SCOPE_USAGE}`,
    summary:
      "Human only. Remove looprig's hooks from a harness's settings: your own, or with --project this repository's.",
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
    usage: `looprig mcp config <${HARNESS_IDS.join('|')}> ${SCOPE_USAGE} [--sandbox] [--command <executable>] [--arg <argument>]...`,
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
      // A record in the sandbox is one repository's, and so is its server.
      const scope = sandboxed ? 'project' : scopeIn(args);
      const config = sandboxed
        ? mcpConfig(harness, inSandbox.command, inSandbox.args, scope)
        : mcpConfig(
            harness,
            text(args, 'command') ?? 'looprig-mcp',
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
          ? 'The harness stays on this machine and needs nothing new: the server and its record are in the sandbox. Build the image first: looprig sandbox build. Docker must be running when the harness starts.'
          : '`looprig install` writes this for you, and puts `looprig-mcp` in ~/.looprig/bin. Without that folder on the PATH, pass the built server: --command node --arg <path-to>/apps/mcp/dist/bin.js'
      );
      return EXIT_OK;
    },
  },
};
