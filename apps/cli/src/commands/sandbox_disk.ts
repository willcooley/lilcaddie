import * as path from 'node:path';

import {findProjectRoot} from '@lilcaddie/core';
import {
  DEFAULT_CLEAR_HOURS,
  DOCKER_NETWORKS_ARGS,
  DOCKER_USAGE_ARGS,
  forgetKeptRun,
  forgetKeptVolume,
  keptRuns,
  keptVolumes,
  SANDBOX_USAGE_WARN_BYTES,
  parseDockerUsage,
  readSandboxCopies,
  readSandboxLogs,
  runClearPlan,
  sandboxClearPlan,
  sandboxUsage,
  sandboxUsageTotal,
  shownBytes,
  type ClearStep,
  type ClearOutcome,
  type DockerUsage,
  type KeptRun,
  type SandboxUsageItem,
} from '@lilcaddie/harness';
import {LilCaddieError, nowIso, oneLine} from '@lilcaddie/shared';

import {
  EXIT_ERROR,
  EXIT_OK,
  text,
  whole,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {printJson, wantsJson} from '../json.js';
import {
  dockerProgram,
  dockerQuietly,
  recordThere,
  type DockerEnded,
} from './sandbox.js';

const HOUR_MS = 3_600_000;
const KEPT_VOLUMES_ARGS: readonly string[] = [
  'system',
  'df',
  '--verbose',
  '--format',
  '{{range .Volumes}}{{.Name}} {{.Links}}{{println}}{{end}}',
];

export interface Measured {
  readonly docker: DockerUsage;
  readonly items: readonly SandboxUsageItem[];
}

/** Runs Docker with these arguments and answers how it ended and what it printed. */
export type AskDocker = (args: readonly string[]) => Promise<DockerEnded>;

export function projectRootOrNull(cwd: string): string | null {
  try {
    return findProjectRoot(cwd);
  } catch {
    // Not in a repository lilcaddie is set up in: no record is called this repository's.
    return null;
  }
}

const DOCKER_SILENT_HINT =
  'Start Docker and run this again. --docker <program> names another program, such as podman.';

/** What Docker printed for these arguments; a Docker that will not answer is an error saying so. */
export async function dockerSays(
  docker: AskDocker,
  args: readonly string[],
  hint = DOCKER_SILENT_HINT
): Promise<string> {
  const ended = await docker(args);
  if (ended.code !== EXIT_OK) {
    throw new LilCaddieError(
      `Docker would not say what it holds: ${ended.err.trim() || `it exited ${ended.code}`}`,
      {
        code: 'E_NOT_FOUND',
        hint,
      }
    );
  }
  return ended.out;
}

/** Everything the sandbox holds on this machine, asked of Docker and read from the disk. */
export async function measureSandbox(
  docker: AskDocker,
  root: string | null,
  hint = DOCKER_SILENT_HINT
): Promise<Measured> {
  const usage = parseDockerUsage(
    await dockerSays(docker, DOCKER_USAGE_ARGS, hint)
  );
  const networks = (await dockerSays(docker, DOCKER_NETWORKS_ARGS, hint))
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line !== '');
  return {
    docker: usage,
    items: sandboxUsage({
      docker: usage,
      networks,
      copies: readSandboxCopies(),
      logs: readSandboxLogs(),
      root,
    }),
  };
}

function measure(io: CliIo, program: string): Promise<Measured> {
  return measureSandbox(
    args => dockerQuietly(args, 'collect', '', undefined, program),
    projectRootOrNull(io.cwd)
  );
}

function itemLine(item: SandboxUsageItem): string {
  const size = `${item.complete ? '' : 'about '}${shownBytes(item.bytes)}`;
  return `  ${size.padStart(14)}  ${item.name}: ${item.note}${item.at === null ? '' : `, since ${item.at}`}`;
}

function stepLine(step: ClearStep): string {
  return `  - ${step.what}. Frees ${step.bytes === null ? 'an amount Docker did not give' : `about ${shownBytes(step.bytes)}`}.`;
}

function clearOptions(args: Parsed): string[] {
  return [
    ...(text(args, 'older-than') === undefined
      ? []
      : ['--older-than', text(args, 'older-than') ?? '']),
    ...(args.values['copies'] === true ? ['--copies'] : []),
    ...(args.values['build-cache'] === true ? ['--build-cache'] : []),
    ...(args.values['kept'] === true ? ['--kept'] : []),
    ...(text(args, 'state-of') === undefined
      ? []
      : ['--state-of', `"${text(args, 'state-of') ?? ''}"`]),
  ];
}

export interface KeptThere {
  readonly kept: readonly KeptRun[];
  /** The record volumes Docker listed, and whether a container has each open. */
  readonly volumes: ReadonlyMap<string, boolean>;
}

/** The runs noted as kept whose records Docker still has. One is forgotten only where Docker, asked for its volume by name, says there is none. */
export async function keptStillThere(
  root: string,
  docker: AskDocker
): Promise<KeptThere> {
  const noted = keptRuns(root);
  const listed =
    noted.length === 0 ? '' : await dockerSays(docker, KEPT_VOLUMES_ARGS);
  const volumes = new Map(
    listed
      .split('\n')
      .map(line => line.trim().split(/\s+/))
      .map(([name, links]) => [name ?? '', links !== '0'])
  );
  const kept: KeptRun[] = [];
  for (const one of noted) {
    if (!volumes.has(one.volume)) {
      const there = await recordThere(docker, one.volume);
      if (!there.there && there.gone) {
        forgetKeptRun(root, one.run);
        continue;
      }
    }
    kept.push(one);
  }
  return {kept, volumes};
}

/** The Docker volumes a clearing removed: a run noted as waiting on one of them waits no more. */
export function removedVolumes(outcomes: readonly ClearOutcome[]): string[] {
  return outcomes.flatMap(({step, problem}) => {
    if (problem !== null || !('docker' in step.action)) return [];
    const [what, how, name] = step.action.docker;
    return what === 'volume' && how === 'rm' && name !== undefined
      ? [name]
      : [];
  });
}

export const SANDBOX_DISK_COMMANDS: Readonly<Record<string, Command>> = {
  'sandbox usage': {
    usage: 'lilcaddie sandbox usage [--docker <program>]',
    summary:
      'Show what the sandbox takes on this machine’s disk, largest first: its images, Docker’s build cache, the login and record volumes, containers and networks runs left behind, the copies kept in your own directory, and the kept logs. Reads only; changes nothing.',
    options: {docker: {type: 'string'}},
    needs: 'nothing',
    unrecorded: true,
    run: async ({io, args}) => {
      const {items} = await measure(io, dockerProgram(args));
      const total = sandboxUsageTotal(items);
      if (items.length === 0) {
        io.out('The sandbox holds nothing on this machine.');
        return EXIT_OK;
      }
      io.out(`The sandbox takes about ${shownBytes(total)} on this machine.`);
      io.out('');
      for (const item of [...items].sort(
        (a, b) => (b.bytes ?? 0) - (a.bytes ?? 0)
      )) {
        io.out(itemLine(item));
      }
      const cutoff = Date.parse(nowIso()) - DEFAULT_CLEAR_HOURS * HOUR_MS;
      const leftover = items.filter(
        item =>
          (item.kind === 'run' ||
            item.kind === 'copy' ||
            item.kind === 'run-record') &&
          item.at !== null &&
          Date.parse(item.at) < cutoff
      ).length;
      if (leftover > 0 || total > SANDBOX_USAGE_WARN_BYTES) {
        io.out('');
        io.out(
          `${leftover > 0 ? `${leftover} run(s), copies or records of a run are more than ${DEFAULT_CLEAR_HOURS} hours old. ` : ''}${total > SANDBOX_USAGE_WARN_BYTES ? `That is more than ${shownBytes(SANDBOX_USAGE_WARN_BYTES)}. ` : ''}\`lilcaddie sandbox clear\`, in your own terminal, lists what it would remove and removes nothing until told.`
        );
      }
      return EXIT_OK;
    },
  },

  'sandbox kept': {
    usage: 'lilcaddie sandbox kept [--json] [--docker <program>]',
    summary:
      'List the runs of this repository that stopped on a record of their own and have not ended: the run, its loop, where it stood when last seen, the branch its work is on, and whether something has its record open now. Each is read with `lilcaddie status --kept <run id>`, answered with `approve`, `reject`, `resume`, `repin` or `abort` and --kept, and driven on with `lilcaddie run --kept <run id>`. Reads only, but for forgetting a run whose record is gone.',
    options: {docker: {type: 'string'}},
    needs: 'nothing',
    unrecorded: true,
    json: true,
    run: async ({io, args}) => {
      const root = findProjectRoot(io.cwd);
      const program = dockerProgram(args);
      const {kept, volumes} = await keptStillThere(root, dockerArgs =>
        dockerQuietly(dockerArgs, 'collect', '', undefined, program)
      );
      if (wantsJson(args)) {
        printJson(io, 'sandbox-kept', {
          kept: kept.map(one => ({
            run: one.run,
            loop: one.loop,
            status: one.status,
            reason: one.reason,
            branch: one.branch,
            work: one.work,
            at: one.at,
            volume: one.volume,
            open: volumes.get(one.volume) ?? false,
          })),
        });
        return EXIT_OK;
      }
      if (kept.length === 0) {
        io.out(
          'No run of this repository waits on a record of its own. A run on the repository’s own record is shown by `lilcaddie status`.'
        );
        return EXIT_OK;
      }
      io.out(
        `${kept.length} run(s) of this repository stopped on a record of their own and have not ended:`
      );
      for (const one of kept) {
        io.out('');
        io.out(
          `  ${one.run} (${oneLine(one.loop)}), ${one.status} when last seen${one.reason === null || one.reason === '' ? '' : `: ${oneLine(one.reason)}`}`
        );
        io.out(
          `    branch ${one.branch}, kept since ${one.at}${one.work === null ? '' : `, for ${one.work}`}${volumes.get(one.volume) === true ? '. Something has its record open now' : ''}`
        );
      }
      io.out('');
      io.out(
        'Read one with `lilcaddie status --kept <run id>`; answer it with `lilcaddie approve --kept <run id>` (or reject, resume, repin, abort); have it driven on with `lilcaddie run --kept <run id>`.'
      );
      return EXIT_OK;
    },
  },

  'sandbox clear': {
    usage:
      'lilcaddie sandbox clear [--older-than <hours>] [--copies] [--build-cache] [--kept] [--state-of <repository>] [--remove] [--docker <program>]',
    summary: `Human only. List what old sandbox runs left behind and how much removing it frees: run containers, their proxies and networks older than --older-than hours (${DEFAULT_CLEAR_HOURS} unless told). --copies adds the kept copies of runs, which may hold work that was not brought back; --build-cache adds Docker’s build cache last used before then, which belongs to every image built on this machine; --state-of adds the record one repository keeps in the sandbox. The record of a run of its own is removed once it is that old, unless the run still waits there for a person: --kept removes those too. Nothing is removed without --remove. The login, the images, helper containers and every record not named are never removed.`,
    options: {
      'older-than': {type: 'string'},
      copies: {type: 'boolean'},
      'build-cache': {type: 'boolean'},
      kept: {type: 'boolean'},
      'state-of': {type: 'string'},
      remove: {type: 'boolean'},
      docker: {type: 'string'},
    },
    needs: 'nothing',
    humanOnly: true,
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      const named = text(args, 'state-of');
      const options = {
        olderThanHours: whole(args, 'older-than') ?? DEFAULT_CLEAR_HOURS,
        copies: args.values['copies'] === true,
        buildCache: args.values['build-cache'] === true,
        stateOf: named === undefined ? null : path.resolve(io.cwd, named),
        waiting: keptVolumes(),
        kept: args.values['kept'] === true,
        now: nowIso(),
      };
      const {docker, items} = await measure(io, program);
      const plan = sandboxClearPlan(items, docker, options);
      const remove = args.values['remove'] === true;
      if (plan.steps.length === 0) {
        io.out('There is nothing to remove.');
      } else {
        const frees = plan.steps.reduce(
          (sum, step) => sum + (step.bytes ?? 0),
          0
        );
        io.out(
          `${remove ? 'Removing' : 'Would remove'} ${plan.steps.length} thing(s), freeing about ${shownBytes(frees)}:`
        );
        for (const step of plan.steps) io.out(stepLine(step));
      }
      if (plan.kept.length > 0) {
        io.out('');
        io.out('Kept:');
        for (const line of plan.kept) io.out(`  - ${line}`);
      }
      if (plan.steps.length === 0) return EXIT_OK;
      io.out('');
      if (!remove) {
        io.out(
          `Nothing was removed. To remove what is listed: lilcaddie sandbox clear ${[...clearOptions(args), '--remove'].join(' ')}`
        );
        return EXIT_OK;
      }
      const outcomes = await runClearPlan(plan, dockerArgs =>
        dockerQuietly(dockerArgs, 'collect', '', undefined, program)
      );
      for (const volume of removedVolumes(outcomes)) forgetKeptVolume(volume);
      const failed = outcomes.filter(outcome => outcome.problem !== null);
      for (const outcome of failed) {
        io.err(
          `lilcaddie: not removed: ${outcome.step.what}: ${outcome.problem ?? ''}`
        );
      }
      io.out(
        `Removed ${outcomes.length - failed.length} of ${outcomes.length}. Docker Desktop’s own disk file does not shrink by itself when space is freed inside it.`
      );
      return failed.length === 0 ? EXIT_OK : EXIT_ERROR;
    },
  },
};
