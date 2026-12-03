import {
  MAX_REPORT_HOURS,
  MAX_WOULD_REFUSALS_LISTED,
  WOULD_REFUSE_HOURS,
  loadProject,
  type GuardMode,
} from '@lilcaddie/core';
import {assertNever, oneLine} from '@lilcaddie/shared';

import {EXIT_OK, text, type Command, type Parsed} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';

function hoursAsked(args: Parsed): number | undefined {
  const raw = text(args, 'hours');
  if (raw === undefined) return undefined;
  return /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
}

function modeLine(mode: GuardMode): string {
  switch (mode) {
    case 'enforce':
      return 'The guard refuses: guard.mode is "enforce".';
    case 'monitor':
      return 'The guard refuses nothing: guard.mode is "monitor". To have it refuse again, set "guard": {"mode": "enforce"} in .lilcaddie/config.json, or take the setting out.';
    default:
      return assertNever(mode, 'guard mode');
  }
}

export const GUARD_COMMANDS: Readonly<Record<string, Command>> = {
  guard: {
    usage: 'lilcaddie guard [--hours <n>]',
    summary: `Say whether the guard on an agent’s actions refuses or only records (guard.mode), and list what it would have refused in monitor mode over the last ${WOULD_REFUSE_HOURS} hours (or --hours, up to ${MAX_REPORT_HOURS}), newest first.`,
    options: {hours: {type: 'string'}},
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const hours = hoursAsked(args) ?? WOULD_REFUSE_HOURS;
      const {refusals, more} = engine.wouldRefusals({hours});
      const mode = loadProject(io.cwd).guardMode;
      if (wantsJson(args)) {
        printJson(io, 'guard', {
          mode,
          hours,
          more,
          wouldRefuse: refusals.map(refusal => ({
            at: refusal.createdAt,
            harness: refusal.harness,
            tool: refusal.tool,
            session: refusal.session,
            runId: refusal.runId,
            phase: refusal.phase,
            cut: refusal.cut,
            reason: agentText(refusal.reason),
          })),
        });
        return EXIT_OK;
      }
      io.out(modeLine(mode));
      if (refusals.length === 0) {
        io.out(`No would-be refusal was kept in the last ${hours} hours.`);
        return EXIT_OK;
      }
      io.out(
        `${refusals.length} would-be refusal(s) in the last ${hours} hours, newest first:`
      );
      for (const refusal of refusals) {
        io.out(
          `  ${refusal.createdAt}  ${oneLine(refusal.harness)}  ${oneLine(refusal.tool ?? 'a tool it did not name')}  ${oneLine(refusal.reason)}${refusal.cut ? ' [cut]' : ''}`
        );
      }
      if (more) {
        io.out(
          `There are more: only the newest ${MAX_WOULD_REFUSALS_LISTED} are listed. Ask for fewer hours.`
        );
      }
      return EXIT_OK;
    },
  },
};
