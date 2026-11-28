/** What a harness calls, and the settings that make it call. */
import {handleHook, hookConfig} from '@looprig/harness';
import {
  HARNESS_IDS,
  HOOK_EVENTS,
  isHarnessId,
  isHookEvent,
} from '@looprig/shared';
import {EXIT_OK, UsageError, required, text, type Command} from '../command.js';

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
        {cwd: io.cwd}
      );
      if (reply.note !== undefined) io.err(reply.note);
      if (reply.output !== null) io.out(JSON.stringify(reply.output));
      // Always 0. A hook that exits non-zero can block the agent, and the
      // reply above already says everything looprig wants to say.
      return EXIT_OK;
    },
  },

  'hooks config': {
    usage: `looprig hooks config <${HARNESS_IDS.join('|')}> [--command <how to run looprig>]`,
    summary: "Print the hook settings to add to a harness's configuration.",
    options: {command: {type: 'string'}},
    needs: 'nothing',
    run: ({io, args}) => {
      const harness = required(args, 0, 'the harness');
      if (!isHarnessId(harness)) {
        throw new UsageError(
          `Unknown harness "${harness}". Use one of: ${HARNESS_IDS.join(', ')}.`
        );
      }
      const config = hookConfig(harness, text(args, 'command') ?? 'looprig');
      if (config === null) {
        io.out(
          `${harness} has no hook configuration file: it loads plugins, which are code. looprig does not generate one yet. Its MCP tools work there without hooks.`
        );
        return EXIT_OK;
      }
      io.out(`Merge this into ${config.file}:`);
      io.out('');
      io.out(JSON.stringify(config.content, null, 2));
      io.out('');
      io.out(
        config.verified
          ? 'This shape has been run in that harness.'
          : 'This shape follows the harness’s documentation and has not been run in that harness. Check it against the harness’s own docs.'
      );
      io.out(
        'looprig prints this and changes nothing: a stop hook affects every session in the repository, so installing it is your decision.'
      );
      return EXIT_OK;
    },
  },
};
