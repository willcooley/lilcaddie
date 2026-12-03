import {
  PROMPT_ACTIVITY,
  catchUp,
  findProjectRoot,
  loadProject,
  promptRecordSchema,
  type Engine,
} from '@lilcaddie/core';
import {
  detectHarnesses,
  hasLilCaddieHooks,
  hookConfig,
} from '@lilcaddie/harness';
import {nowIso, oneLine, userHome} from '@lilcaddie/shared';

import {EXIT_OK, type Command} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';

const PROMPTS_SCANNED = 100;
const RECENT_MS = 30 * 60_000;

function withoutHooks(root: string): string[] {
  const home = userHome();
  return detectHarnesses(root)
    .filter(found => found.because.endsWith('is in this repository'))
    .map(found => found.harness)
    .filter(harness => hookConfig(harness, 'lilcaddie') !== null)
    .filter(harness => {
      try {
        return (
          !hasLilCaddieHooks(home, harness) && !hasLilCaddieHooks(root, harness)
        );
      } catch {
        return true;
      }
    });
}

function sessionsAtWork(engine: Engine): number {
  const now = Date.parse(nowIso());
  const sessions = new Set<string>();
  for (const row of engine.activity({
    name: PROMPT_ACTIVITY,
    limit: PROMPTS_SCANNED,
  })) {
    if (now - Date.parse(row.createdAt) > RECENT_MS) break;
    let json: unknown;
    try {
      json = JSON.parse(row.args);
    } catch {
      continue;
    }
    const prompt = promptRecordSchema.safeParse(json);
    if (prompt.success && prompt.data.session !== null) {
      sessions.add(prompt.data.session);
    }
  }
  return sessions.size;
}

export const BRIEF_COMMANDS: Readonly<Record<string, Command>> = {
  brief: {
    usage: 'lilcaddie brief',
    summary:
      'Catch up in a few lines: what needs you, what is working, what ended since the last brief. Made to be read on a phone.',
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const brief = catchUp(engine);
      const unhooked = withoutHooks(findProjectRoot(io.cwd));
      const sessions = sessionsAtWork(engine);
      const guardMode = loadProject(io.cwd).guardMode;
      const wouldRefuse = engine.wouldRefusalsSince(brief.since);
      if (wantsJson(args)) {
        printJson(io, 'brief', {
          since: brief.since,
          needsYou: brief.needsYou.map(item => ({
            what: agentText(item.what),
            command: item.command,
          })),
          running:
            brief.running === null
              ? null
              : {
                  ...brief.running,
                  goal:
                    brief.running.goal === null
                      ? null
                      : agentText(brief.running.goal),
                },
          ended: brief.ended.map(run => ({
            ...run,
            goal: run.goal === null ? null : agentText(run.goal),
          })),
          endedMore: brief.endedMore,
          ready: brief.ready,
          harnessesWithoutHooks: unhooked,
          sessionsAtWork: sessions,
          guard: {mode: guardMode, wouldRefuse},
        });
        return EXIT_OK;
      }

      if (brief.needsYou.length === 0) {
        io.out('Nothing needs you.');
      } else {
        io.out(`${brief.needsYou.length} thing(s) need you:`);
        for (const item of brief.needsYou) {
          io.out(`  ${oneLine(item.what)}`);
          io.out(`    at a terminal on the machine: ${item.command}`);
        }
      }
      io.out(
        brief.running === null
          ? 'Nothing is running.'
          : `Running: ${oneLine(brief.running.goal ?? brief.running.loop)} (${brief.running.loop}, in ${brief.running.phase}, ${brief.running.status}).`
      );
      if (brief.ended.length > 0) {
        io.out(
          brief.since === null
            ? 'Ended so far:'
            : `Ended since the last brief (${brief.since}):`
        );
        for (const run of brief.ended) {
          io.out(`  ${run.status}: ${oneLine(run.goal ?? run.loop)}`);
        }
        if (brief.endedMore > 0) io.out(`  and ${brief.endedMore} more.`);
      } else if (brief.since !== null) {
        io.out('No run has ended since the last brief.');
      }
      if (brief.ready > 0) {
        io.out(
          `${brief.ready} piece(s) of work in the queue are ready to take.`
        );
      }
      if (unhooked.length > 0) {
        io.out(
          `Not held to its gates: lilcaddie's hooks are not installed for ${unhooked.join(', ')}, so nothing sends an agent back when it stops early. A person installs them: lilcaddie hooks install ${unhooked[0] ?? '<harness>'}`
        );
      }
      if (guardMode === 'monitor') {
        io.out(
          `The guard refuses nothing: guard.mode is "monitor". ${wouldRefuse} would-be refusal(s) ${brief.since === null ? 'so far' : 'since the last brief'}. See them with: lilcaddie guard`
        );
      }
      if (sessions > 1) {
        io.out(
          `${sessions} sessions have typed into this checkout in the last half hour. They share its files and can overwrite each other. Give each piece of work a checkout of its own: lilcaddie work start <work-id>. To have a second writer refused, set "checkout": {"oneWriter": true} in .lilcaddie/config.json.`
        );
      }
      return EXIT_OK;
    },
  },
};
