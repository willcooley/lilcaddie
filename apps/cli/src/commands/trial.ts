import {
  TRIAL_TIMEOUT_MS,
  runTrial,
  trialPassed,
  trialVersionCommand,
  type TrialCheck,
  type TrialOutcome,
  type TrialResult,
} from '@lilcaddie/harness';

import {HARNESS_IDS} from '@lilcaddie/shared';

import {EXIT_ERROR, EXIT_OK, type Command} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';
import {selfCommands} from '../self.js';
import {harnessArgument} from './hooks.js';

const MS_PER_MINUTE = 60_000;

const MARKS: Readonly<Record<TrialOutcome, string>> = {
  seen: '✓',
  'not seen': '✗',
  'not tried': '·',
};

function checkLine(check: TrialCheck): string {
  return `  ${MARKS[check.outcome]} ${check.id}: ${check.outcome}. ${check.meaning}`;
}

export function trialLines(result: TrialResult): string[] {
  const {harness} = result;
  const passed = trialPassed(result.checks);
  return [
    ...(result.version === null
      ? []
      : [`${harness} reported version ${result.version}.`]),
    ...(result.timedOut
      ? [
          `The harness had not ended after ${TRIAL_TIMEOUT_MS / MS_PER_MINUTE} minutes and was stopped; the checks are from what was recorded up to then.`,
        ]
      : []),
    ...(result.started
      ? []
      : [
          `The command could not be started: ${harness} does not seem to be installed, or is not on the PATH.`,
        ]),
    ...result.checks.map(checkLine),
    passed
      ? `${harness} honoured every check.`
      : `${harness} did not honour every check. A check can also read "not seen" because the command line used did not load the trial repository’s settings: try your own after \`--\`.`,
    ...(passed || result.tail === ''
      ? []
      : ['The last lines it printed:', result.tail]),
    ...(result.kept === null ? [] : [`Kept: ${result.kept}`]),
    ...(result.leftover === null
      ? []
      : [
          `The trial repository could not be removed: delete ${result.leftover}.`,
        ]),
    ...(result.stillAgreed === null
      ? []
      : [
          `The trial repository is still agreed to, because the record of what you agreed to could not be changed: remove ${result.stillAgreed} from trusted.json in your own lilcaddie directory.`,
        ]),
  ];
}

export const TRIAL_COMMANDS: Readonly<Record<string, Command>> = {
  'harness try': {
    usage: `lilcaddie harness try <${HARNESS_IDS.join('|')}> [--keep] [--json] [-- <command>]`,
    summary:
      'Human only. Try a harness against lilcaddie for real: make a throwaway repository with a one-phase loop and lilcaddie’s hooks and tools for that harness, start the harness in it once on a fixed instruction, and report check by check what it honoured. Uses your own subscription or key. Nothing here is touched; --keep leaves the throwaway repository to look at; a command after -- is started in place of lilcaddie’s own.',
    options: {keep: {type: 'boolean'}},
    needs: 'nothing',
    humanOnly: true,
    json: true,
    unrecorded: true,
    run: async ({io, args}) => {
      const harness = harnessArgument(args);
      const own = args.positionals.slice(1).join(' ').trim();
      const json = wantsJson(args);
      const notice = `This starts a real session of ${harness} with your own subscription or key.`;
      if (json) io.err(notice);
      else io.out(notice);
      const self = selfCommands();
      const result = await runTrial({
        harness,
        lilcaddie: self.cli,
        mcp: self.mcp,
        command: own === '' ? undefined : own,
        versionCommand: own === '' ? trialVersionCommand(harness) : undefined,
        keep: args.values['keep'] === true,
      });
      if (json) {
        printJson(io, 'harness-trial', {
          harness: result.harness,
          version: result.version,
          started: result.started,
          timedOut: result.timedOut,
          passed: trialPassed(result.checks),
          checks: result.checks.map(check => ({...check})),
          printed: agentText(result.tail),
          kept: result.kept,
          leftover: result.leftover,
          stillAgreed: result.stillAgreed,
        });
      } else {
        for (const line of trialLines(result)) io.out(line);
      }
      return trialPassed(result.checks) ? EXIT_OK : EXIT_ERROR;
    },
  },
};
