import {
  DEFAULT_DRIVE_ROUNDS,
  MAX_DRIVE_AGENTS,
  MAX_DRIVE_ROUNDS,
  driveRun,
  driveRecovery,
  driveWaits,
  findProjectRoot,
  roundCount,
  roundTime,
  shellAgent,
  type Drive,
  type DriveAgent,
} from '@lilcaddie/core';
import {
  DRIVE_VIAS,
  HARNESS_ACP,
  HARNESS_DRIVERS,
  driverCommand,
  type DriveVia,
} from '@lilcaddie/harness';
import {HARNESS_IDS, isHarnessId, type HarnessId} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  commandLine,
  nonEmpty,
  text,
  whole,
  type Command,
  type Parsed,
} from '../command.js';
import {HARNESS_NAME} from './wiring.js';

const DEFAULT_DRIVEN: HarnessId = 'claude';

export const DRIVE_USAGE = `[--harness <${HARNESS_IDS.join('|')}>[:<role>]]... [--then <harness>]... [--via <${DRIVE_VIAS.join('|')}>] [--loop <name> [--goal <text>]] [--rounds <n>] [--round-timeout-ms <n>] [--waits <n> [--wait-minutes <n>]] [--retries <n>] [--stall-minutes <n>]`;

export const DRIVE_OPTIONS = {
  harness: {type: 'string', multiple: true},
  then: {type: 'string', multiple: true},
  via: {type: 'string'},
  loop: {type: 'string'},
  goal: {type: 'string'},
  rounds: {type: 'string'},
  'round-timeout-ms': {type: 'string'},
  waits: {type: 'string'},
  'wait-minutes': {type: 'string'},
  retries: {type: 'string'},
  'stall-minutes': {type: 'string'},
} as const;

export interface DrivenHarness {
  readonly id: HarnessId;
  readonly name: string;
}

const NAMED_HARNESS = /^([a-z]+)(?::[a-z0-9][a-z0-9._-]{0,40})?$/;

export interface DriveSettings {
  readonly harnesses: readonly DrivenHarness[];
  readonly via: DriveVia;
  readonly command: string | null;
  readonly loop: string | undefined;
  readonly goal: string | undefined;
  readonly rounds: number;
  readonly timeoutMs: number | undefined;
  readonly waits: number;
  readonly waitMinutes: number;
  readonly retries: number;
  readonly stallMinutes: number | undefined;
}

function thenNamed(args: Parsed, first: readonly string[]): string[] {
  const given = args.values['then'];
  const then = Array.isArray(given)
    ? given.filter(value => typeof value === 'string')
    : [];
  const before = first.length === 0 ? [DEFAULT_DRIVEN] : [...first];
  then.forEach((name, at) => {
    if ([...before, ...then.slice(0, at)].includes(name)) {
      const id = NAMED_HARNESS.exec(name)?.[1];
      const known =
        id !== undefined && isHarnessId(id) ? HARNESS_NAME[id] : name;
      throw new UsageError(
        `${known} is named twice. Two of one harness are told apart by a role: ${name}:builder, ${name}:reviewer.`
      );
    }
  });
  return then;
}

export function driveSettings(args: Parsed): DriveSettings {
  const given = args.values['harness'];
  const first = Array.isArray(given)
    ? given.filter(value => typeof value === 'string')
    : [];
  const then = thenNamed(args, first);
  const command = commandLine(args.positionals);
  if (then.length > 0 && command !== '') {
    throw new UsageError(
      '--then names a harness to hand the work on to, and a command of your own after `--` has none. Leave one of them out.'
    );
  }
  const named =
    then.length > 0 && first.length === 0
      ? [DEFAULT_DRIVEN, ...then]
      : [...first, ...then];
  if (named.length > 0 && command !== '') {
    throw new UsageError(
      '--harness names the harness lilcaddie starts, and what follows `--` is a command of your own to start instead. Give one of the two.'
    );
  }
  const harnesses: DrivenHarness[] = [];
  for (const name of named) {
    const id = NAMED_HARNESS.exec(name)?.[1];
    if (id === undefined || !isHarnessId(id)) {
      throw new UsageError(
        `"${name}" is not a harness lilcaddie drives. One of: ${HARNESS_IDS.join(', ')}, with a role after a colon if a phase is for one (codex:reviewer).`
      );
    }
    if (harnesses.some(other => other.name === name)) {
      throw new UsageError(
        `--harness ${name} is given twice. Two of one harness are told apart by a role: ${id}:builder, ${id}:reviewer.`
      );
    }
    harnesses.push({id, name});
  }
  if (harnesses.length > MAX_DRIVE_AGENTS) {
    throw new UsageError(
      `At most ${MAX_DRIVE_AGENTS} harnesses drive one run; ${harnesses.length} were named.`
    );
  }
  const viaGiven = text(args, 'via');
  const via = DRIVE_VIAS.find(known => known === viaGiven);
  if (viaGiven !== undefined && via === undefined) {
    throw new UsageError(
      `--via says how a harness is started: one of ${DRIVE_VIAS.join(', ')}. Got "${viaGiven}".`
    );
  }
  if (via === 'acp' && command !== '') {
    throw new UsageError(
      '--via acp starts a harness as an Agent Client Protocol agent, and a command of your own is started as it stands. Give one of the two.'
    );
  }
  const loop = nonEmpty(args, 'loop');
  const goal = nonEmpty(args, 'goal');
  if (goal !== undefined && loop === undefined) {
    throw new UsageError(
      '--goal says what a new run is for, and no run is started without --loop <name>. Left out, the run that is active is driven.'
    );
  }
  const timeoutMs = whole(args, 'round-timeout-ms');
  if (timeoutMs !== undefined) roundTime(timeoutMs);
  const waitMinutes = whole(args, 'wait-minutes');
  const waiting = driveWaits(whole(args, 'waits', 0), waitMinutes);
  if (waitMinutes !== undefined && waiting.waits === 0) {
    throw new UsageError(
      '--wait-minutes says how long one wait lasts, and nothing waits without --waits <n>: how many times to wait and start every harness again once each has ended with an error.'
    );
  }
  const stallMinutes = whole(args, 'stall-minutes', 0);
  const recovery = driveRecovery(
    whole(args, 'retries', 0),
    stallMinutes,
    roundTime(timeoutMs)
  );
  return {
    harnesses:
      command !== ''
        ? []
        : harnesses.length > 0
          ? harnesses
          : [{id: DEFAULT_DRIVEN, name: DEFAULT_DRIVEN}],
    via: via ?? 'cli',
    command: command === '' ? null : command,
    loop,
    goal,
    rounds: roundCount(
      whole(args, 'rounds'),
      DEFAULT_DRIVE_ROUNDS,
      MAX_DRIVE_ROUNDS
    ),
    timeoutMs,
    waits: waiting.waits,
    waitMinutes: waiting.minutes,
    retries: recovery.retries,
    stallMinutes,
  };
}

export function driveArgv(settings: DriveSettings): string[] {
  return [
    'lilcaddie',
    'drive',
    ...settings.harnesses.flatMap(harness => ['--harness', harness.name]),
    ...(settings.via === 'cli' ? [] : ['--via', settings.via]),
    ...(settings.loop === undefined ? [] : ['--loop', settings.loop]),
    ...(settings.goal === undefined ? [] : ['--goal', settings.goal]),
    '--rounds',
    String(settings.rounds),
    ...(settings.timeoutMs === undefined
      ? []
      : ['--round-timeout-ms', String(settings.timeoutMs)]),
    ...(settings.waits === 0
      ? []
      : [
          '--waits',
          String(settings.waits),
          '--wait-minutes',
          String(settings.waitMinutes),
        ]),
    ...(settings.retries === 0 ? [] : ['--retries', String(settings.retries)]),
    ...(settings.stallMinutes === undefined
      ? []
      : ['--stall-minutes', String(settings.stallMinutes)]),
    ...(settings.command === null ? [] : ['--', settings.command]),
  ];
}

function shownAs(harness: DrivenHarness): string {
  return harness.name === harness.id
    ? HARNESS_NAME[harness.id]
    : `${HARNESS_NAME[harness.id]} as ${harness.name}`;
}

export function drivenBy(settings: DriveSettings): string {
  if (settings.command !== null) return 'your command';
  const names = settings.harnesses.map(shownAs);
  return `${names.join(', then ')}${settings.via === 'acp' ? ' (over the Agent Client Protocol)' : ''}`;
}

export function untriedNote(settings: DriveSettings): string | null {
  const table = settings.via === 'acp' ? HARNESS_ACP : HARNESS_DRIVERS;
  const untried = [
    ...new Set(
      settings.harnesses
        .filter(harness => !table[harness.id].tried)
        .map(harness => HARNESS_NAME[harness.id])
    ),
  ];
  if (untried.length === 0) return null;
  return `lilcaddie: the way ${untried.join(' and ')} ${untried.length === 1 ? 'is' : 'are'} started here${settings.via === 'acp' ? ', over the Agent Client Protocol,' : ''} follows ${untried.length === 1 ? 'its' : 'their'} documentation and has not been tried in a real sandbox. If a round ends at once, read what it printed.`;
}

async function drivenAgents(
  settings: DriveSettings
): Promise<readonly DriveAgent[] | undefined> {
  if (settings.command !== null) return undefined;
  if (settings.via === 'cli') {
    return settings.harnesses.map(harness =>
      shellAgent(harness.name, driverCommand(harness.id))
    );
  }
  const {acpAgent} = await import('@lilcaddie/harness/acp');
  return settings.harnesses.map(harness => acpAgent(harness.id, harness.name));
}

function ending(drive: Drive, by: string): string {
  switch (drive.end) {
    case 'completed':
      return `Run ${drive.run} (${drive.loop}) completed.`;
    case 'stopped':
      return `Run ${drive.run} (${drive.loop}) is ${drive.status} and was driven no further: it waits for you. \`lilcaddie status\` says what it needs.`;
    case 'rounds':
      return `Run ${drive.run} (${drive.loop}) is still active${drive.phase === null ? '' : `, in phase "${drive.phase}"`}: the rounds were spent. Drive it again to go on.`;
    case 'command':
      return `Run ${drive.run} (${drive.loop}) was driven no further: ${by} ended with an error or ran out of time, and what it left was not judged.`;
    case 'unstaffed':
      return `Run ${drive.run} (${drive.loop}) was driven no further: phase "${drive.phase ?? ''}" is not one any harness named here may do. It is for another agent, or apart from the one that did an earlier phase. Drive it again with --harness <harness>:<role> for it.`;
  }
}

export const DRIVE_COMMANDS: Readonly<Record<string, Command>> = {
  drive: {
    usage: `lilcaddie drive ${DRIVE_USAGE} [-- <command>]`,
    summary:
      'Inside the sandbox only: start a harness on the active run round after round, judging its gates after each, until the run ends, stops for a person or the rounds are spent. `lilcaddie run` is what a person types; it starts the sandbox with this in it.',
    options: DRIVE_OPTIONS,
    needs: 'project',
    run: async ({io, args, engine}) => {
      const settings = driveSettings(args);
      const by = drivenBy(settings);
      const untried = untriedNote(settings);
      let rounds = 0;
      const drive = await driveRun(engine, findProjectRoot(io.cwd), {
        command: settings.command ?? undefined,
        agents: await drivenAgents(settings),
        loop: settings.loop,
        goal: settings.goal,
        rounds: settings.rounds,
        timeoutMs: settings.timeoutMs,
        waits: settings.waits,
        waitMinutes: settings.waitMinutes,
        retries: settings.retries,
        stallMinutes: settings.stallMinutes,
        onRetry: retry => {
          io.out(
            `Round ${rounds} ended as ${retry.ending}. Waiting ${retry.seconds} second(s), then starting it again (retry ${retry.attempt} of ${settings.retries}).`
          );
        },
        onWait: (wait, minutes) => {
          io.out(
            `Every harness named here has ended a round with an error. Waiting ${minutes} minute(s), then starting ${settings.harnesses.length === 1 ? 'it' : 'them'} again (wait ${wait} of ${settings.waits}): a usage limit starts again by itself.`
          );
        },
        onStart: () => {
          if (untried !== null) io.err(untried);
        },
        onRound: round => {
          const worker = settings.harnesses.find(
            harness => harness.name === round.agent
          );
          rounds = round.round;
          io.out(
            `Round ${round.round}: ${worker === undefined ? by : shownAs(worker)} ${round.ending === 'stalled' ? `was stopped: nothing was recorded for ${settings.stallMinutes ?? 0} minute(s)` : round.timedOut ? 'ran out of time' : `ended (exit ${round.code})`}. The run is ${round.status}${round.status !== 'active' || round.phase === null ? '' : `, in phase "${round.phase}"`}.`
          );
        },
      });
      io.out(
        `${drive.started ? 'Started and drove' : 'Drove'} run ${drive.run} for ${drive.rounds} round(s) of ${by}.`
      );
      io.out(ending(drive, by));
      if (drive.waited > 0) {
        io.out(
          `Waited ${drive.waited} time(s) for ${by} after a round that ended with an error.`
        );
      }
      if (drive.failed.length > 0 && drive.end !== 'command') {
        io.out(
          `Handed on from ${drive.failed.join(', ')}, whose round ended with an error or ran out of time: what it left was not judged.`
        );
      }
      if (drive.failures.length > 0) {
        io.out(
          `Rounds that did not work: ${drive.failures.map(failure => `round ${failure.round} (${failure.agent === null ? '' : `${failure.agent}: `}${failure.ending})`).join(', ')}.`
        );
      }
      if (drive.end === 'command') {
        if (drive.output.trim() !== '') {
          io.out('It last printed:');
          io.out(drive.output.trimEnd());
        }
        io.out(
          'If the harness is not logged in: start it once yourself with `lilcaddie sandbox run -- <harness>` and log in; the sandbox’s home remembers. If it is not in the image: `lilcaddie sandbox build --harness <name>`.'
        );
      }
      return drive.end === 'completed' ? EXIT_OK : EXIT_NOT_YET;
    },
  },
};
