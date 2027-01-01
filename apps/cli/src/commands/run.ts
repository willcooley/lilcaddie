import {LilCaddieError, parseId} from '@lilcaddie/shared';
import {
  assertHuman,
  describePrepared,
  gatesPass,
  startBeside,
  type Engine,
  type TicketReading,
} from '@lilcaddie/core';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  nonEmpty,
  printStatus,
  requiresTrust,
  resultLine,
  text,
  whoami,
  type CliIo,
  type Command,
} from '../command.js';
import {evaluatedGateJson, printJson, wantsJson} from '../json.js';
import {DEFAULT_FLOW, installDefaultFlow, startWork} from './project.js';

const CLI = 'lilcaddie';

const NAME_A_LOOP = `${CLI} start <loop>`;

const NOTHING_TO_START = `Nothing to start. Give a goal with --goal, which starts \`${DEFAULT_FLOW}\` where the project has it: ${startWork(CLI)}. Or name a loop.`;

const DEFAULT_BEGUN = `No loop was named: starting \`${DEFAULT_FLOW}\`, the short flow for a small change. For larger work, name the loop: ${NAME_A_LOOP}`;

/** Says what was read of the ticket a run was started on, and from where, or why it was not. */
function sayReading(
  io: CliIo,
  ticket: string | undefined,
  {title, readFrom, warnings}: TicketReading
): void {
  if (ticket !== undefined && readFrom !== undefined) {
    io.out(`Read ticket ${ticket} from ${readFrom}: “${title}”.`);
  }
  warn(io, warnings);
}

function defaultLoop(engine: Engine): string {
  if (engine.loopNames().includes(DEFAULT_FLOW)) return DEFAULT_FLOW;
  throw new LilCaddieError(
    `No loop was named, and this project has no \`${DEFAULT_FLOW}\` loop.`,
    {
      code: 'E_NOT_FOUND',
      hint: `Install it with: ${installDefaultFlow(CLI)}. Or name one of this project’s loops: ${NAME_A_LOOP}  (\`lilcaddie loops\` lists them).`,
    }
  );
}

/** The run has started, moved or ended whatever happened after, so what went wrong is only a warning. */
export function warn(io: CliIo, warnings: readonly string[] = []): void {
  for (const warning of warnings) io.err(`lilcaddie: ${warning}`);
}

export const RUN_COMMANDS: Readonly<Record<string, Command>> = {
  start: {
    usage:
      'lilcaddie start [<loop>] [--goal <text>] [--ticket <key>] [--force] [--worktree <name>]',
    summary: `Start a loop; with none named, \`${DEFAULT_FLOW}\`. --ticket <key> records the ticket the run is work on, such as T-12. In a checkout linked to a Clubhouse server the ticket is read there first, and its title is the goal where none is given. --force aborts a live run first. --worktree <name> starts it in a new checkout beside this one instead; only a person may.`,
    options: {
      goal: {type: 'string'},
      ticket: {type: 'string'},
      force: {type: 'boolean'},
      worktree: {type: 'string'},
    },
    needs: 'project',
    run: async ({io, args, engine}) => {
      const force = args.values['force'] === true;
      if (force && io.attended !== true) {
        throw new LilCaddieError(
          '`lilcaddie start --force` ends a live run, and only a person may end one early. Nobody is at a terminal here.',
          {
            code: 'E_HUMAN_ONLY',
            hint: 'If you are an agent: say why the run should end and stop; the person decides. If you are the person: run it in your own terminal.',
          }
        );
      }
      if (force) assertHuman('end a live run early');
      const named = args.positionals[0];
      const defaulted = named === undefined || named === '';
      const goal = nonEmpty(args, 'goal');
      const ticket = text(args, 'ticket');
      if (defaulted && goal === undefined && ticket === undefined) {
        throw new UsageError(NOTHING_TO_START);
      }
      const beside = nonEmpty(args, 'worktree');
      if (beside !== undefined) {
        if (force) {
          throw new UsageError(
            '--force ends the run that is live here, and --worktree starts one somewhere else. Give one of the two.'
          );
        }
        if (io.attended !== true) {
          throw new LilCaddieError(
            '`lilcaddie start --worktree` is for a person: it makes a folder and a branch beside this repository. Nobody is at a terminal here.',
            {
              code: 'E_HUMAN_ONLY',
              hint: 'If you are an agent: say what should be started and stop; the person runs it in their own terminal.',
            }
          );
        }
        const started = await startBeside(io.cwd, {
          loop: defaulted ? defaultLoop(engine) : named,
          goal,
          ticket,
          name: beside,
          requireTrust: requiresTrust(io),
          actor: `cli:${whoami()}`,
        });
        sayReading(io, ticket, started.reading);
        io.out(`Made ${started.path} on branch ${started.branch}.`);
        if (started.prepared !== null) {
          for (const line of describePrepared(started.prepared, true)) {
            io.out(line);
          }
        }
        if (started.runId === null) {
          io.out(
            'No run was started there. The checkout and its branch are kept for you to look into; when it is put right, start the run in that folder.'
          );
          return EXIT_NOT_YET;
        }
        if (defaulted) io.out(DEFAULT_BEGUN);
        io.out(
          `Started ${started.runId} there. It runs beside whatever is going here; work on it in that folder: lilcaddie status`
        );
        return EXIT_OK;
      }
      const starting = await engine.startingOn({goal, ticket});
      const run = engine.startRun(defaulted ? defaultLoop(engine) : named, {
        goal: starting.goal,
        ticket: starting.ticket,
        ticketWords: starting.ticketWords,
        force,
        harness: 'cli',
      });
      sayReading(io, ticket, {
        title: starting.ticketWords?.title,
        readFrom: starting.readFrom,
        warnings: starting.warnings,
      });
      if (defaulted) io.out(DEFAULT_BEGUN);
      io.out(`Started ${run.id} (${run.loop}).`);
      warn(
        io,
        await (force ? engine.sendAfterRunEnd() : engine.sendAfterRunMoved())
      );
      io.out('');
      await printStatus(io, engine);
      return EXIT_OK;
    },
  },

  route: {
    usage: 'lilcaddie route [--dry-run]',
    summary: 'Let the orchestrator choose the next loop.',
    options: {'dry-run': {type: 'boolean'}},
    needs: 'project',
    run: async ({io, args, engine}) => {
      const result = await engine.route({
        dryRun: args.values['dry-run'] === true,
      });
      io.out(
        `${result.dryRun && result.action === 'start' ? 'would ' : ''}${result.action}${result.to === null ? '' : ` → ${result.to}`}: ${result.reason}`
      );
      for (const trace of result.traces) {
        io.out(
          `  ${trace.matched ? '✓' : '·'} ${trace.route} → ${trace.to}: ${trace.why}`
        );
      }
      warn(io, result.warnings);
      return EXIT_OK;
    },
  },

  check: {
    usage: 'lilcaddie check',
    summary: "Evaluate the current phase's gates without moving the run.",
    needs: 'project',
    json: true,
    run: async ({io, args, engine}) => {
      const results = await engine.checkGates();
      if (wantsJson(args)) {
        printJson(io, 'check', {
          pass: gatesPass(results),
          gates: results.map(evaluatedGateJson),
        });
        return gatesPass(results) ? EXIT_OK : EXIT_NOT_YET;
      }
      if (results.length === 0) {
        io.out('This phase has no exit gates.');
        return EXIT_OK;
      }
      for (const result of results) io.out(resultLine(result));
      return gatesPass(results) ? EXIT_OK : EXIT_NOT_YET;
    },
  },

  advance: {
    usage: 'lilcaddie advance',
    summary: 'Evaluate the gates and apply the policy.',
    needs: 'project',
    json: true,
    run: async ({io, args, engine}) => {
      const advanced = await engine.advance();
      if (wantsJson(args)) {
        const moved =
          advanced.outcome === 'advanced' || advanced.outcome === 'completed';
        const judged =
          advanced.outcome !== 'not-active' &&
          advanced.outcome !== 'concurrent';
        printJson(io, 'advance', {
          outcome: advanced.outcome,
          run: {id: advanced.run.id, status: advanced.run.status},
          from: judged ? advanced.from : null,
          reason: judged ? advanced.decision.reason : null,
          gates: judged ? advanced.results.map(evaluatedGateJson) : [],
          phase: engine.status().phase?.id ?? null,
          warnings: judged ? (advanced.warnings ?? []) : [],
        });
        return moved ? EXIT_OK : EXIT_NOT_YET;
      }
      if (
        advanced.outcome !== 'not-active' &&
        advanced.outcome !== 'concurrent'
      ) {
        warn(io, advanced.warnings);
      }
      switch (advanced.outcome) {
        case 'not-active':
          io.out(
            `Nothing was evaluated: run ${advanced.run.id} is ${advanced.run.status}.`
          );
          return EXIT_NOT_YET;
        case 'concurrent':
          io.out(`${advanced.reason} Nothing recorded.`);
          return EXIT_NOT_YET;
        case 'advanced':
        case 'completed': {
          io.out(`${advanced.outcome}: ${advanced.decision.reason}`);
          for (const result of advanced.results) io.out(resultLine(result));
          const next = engine.status().phase;
          if (advanced.outcome === 'advanced' && next !== null) {
            io.out(
              `Now in phase "${next.id}"${next.title === next.id ? '' : ` (${next.title})`}. Run "lilcaddie status" for what it needs.`
            );
          }
          return EXIT_OK;
        }
        case 'goto':
        case 'retry':
        case 'escalated':
        case 'failed':
          io.out(`${advanced.outcome}: ${advanced.decision.reason}`);
          for (const result of advanced.results) {
            if (!result.pass) io.out(resultLine(result));
          }
          return EXIT_NOT_YET;
      }
    },
  },

  pause: {
    usage: 'lilcaddie pause',
    summary: 'Pause the active run.',
    needs: 'project',
    run: async ({io, engine}) => {
      io.out(`Paused run ${engine.pause().id}.`);
      warn(io, await engine.sendAfterRunMoved());
      return EXIT_OK;
    },
  },

  resume: {
    kept: true,
    usage: 'lilcaddie resume [--kept <run-id>]',
    summary: 'Human only. Resume a paused run.',
    needs: 'project',
    humanOnly: true,
    run: async ({io, engine}) => {
      assertHuman('resume a paused run');
      io.out(`Resumed run ${engine.resume().id}.`);
      warn(io, await engine.sendAfterRunMoved());
      return EXIT_OK;
    },
  },

  abort: {
    kept: true,
    usage: 'lilcaddie abort [<run-id>] [--reason <text>] [--kept <run-id>]',
    summary: 'Human only. End a live run without completing it.',
    options: {reason: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    run: async ({io, args, engine}) => {
      assertHuman('end a run early');
      const target = args.positionals[0];
      const run = engine.abort(
        target === undefined ? undefined : parseId('run', target),
        text(args, 'reason')
      );
      io.out(`Aborted run ${run.id}.`);
      warn(io, await engine.sendAfterRunEnd());
      return EXIT_OK;
    },
  },

  reset: {
    usage: 'lilcaddie reset [--goal <text>]',
    summary:
      'Human only. Begin a new epoch: clear the cursor after done or halted.',
    options: {goal: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) => {
      assertHuman('begin a new epoch');
      const cursor = engine.resetCursor({goal: nonEmpty(args, 'goal')});
      io.out(`Cursor ${cursor.id} is idle at epoch ${cursor.epoch}.`);
      return EXIT_OK;
    },
  },
};
