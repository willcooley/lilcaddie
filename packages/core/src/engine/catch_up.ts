import {parseId, type RunId} from '@lilcaddie/shared';

import type {RunRow} from '../store/schema.js';
import type {Engine} from './engine.js';

export const BRIEF_ACTIVITY = 'brief';
const MAX_ENDED = 8;
const MAX_RUN_EVENTS = 200;

const STILL_GOING = ['active', 'paused', 'escalated'] as const;

const ENDINGS = ['run.completed', 'run.failed', 'run.aborted'] as const;

export interface NeedsYou {
  readonly what: string;
  readonly command: string;
}

export interface BriefRun {
  readonly id: RunId;
  readonly loop: string;
  readonly status: string;
  readonly phase: string;
  readonly goal: string | null;
}

export interface Brief {
  readonly needsYou: readonly NeedsYou[];
  readonly running: BriefRun | null;
  readonly ended: readonly BriefRun[];
  readonly endedMore: number;
  readonly ready: number;
  readonly since: string | null;
}

function briefRun(run: RunRow): BriefRun {
  return {
    id: run.id,
    loop: run.loop,
    status: run.status,
    phase: run.phase,
    goal: run.goal,
  };
}

export function catchUp(engine: Engine): Brief {
  const view = engine.status();
  const [last] = engine.activity({name: BRIEF_ACTIVITY, limit: 1});
  const needsYou: NeedsYou[] = [];
  for (const decision of view.pendingDecisions) {
    needsYou.push({
      what: `A question the agent will not settle alone: ${decision.question} It would choose "${decision.chosen}".`,
      command: `lilcaddie approve ${decision.id}`,
    });
  }
  if (view.run?.status === 'escalated') {
    needsYou.push({
      what: `The run of ${view.run.loop} has stopped and is waiting for you${view.run.reason === null ? '' : `: ${view.run.reason}`}`,
      command: `lilcaddie approve ${view.run.id}`,
    });
  }
  if (view.run?.status === 'paused') {
    needsYou.push({
      what: `The run of ${view.run.loop} is paused.`,
      command: 'lilcaddie resume',
    });
  }
  const work = engine.listWork({show: 'live'});
  for (const item of work.filter(found => found.status === 'proposed')) {
    needsYou.push({
      what: `An agent proposed work: ${item.goal}`,
      command: `lilcaddie work accept ${item.id}`,
    });
  }

  const events = engine.queryLedger({
    kind: 'run.*',
    after: last?.eventSeq ?? 0,
    limit: MAX_RUN_EVENTS,
  }).events;
  const endedIds = [
    ...new Set(
      events
        .filter(event => ENDINGS.some(kind => kind === event.kind))
        .map(event => event.runId)
        .filter(id => id !== null)
    ),
  ].reverse();
  const ended = endedIds
    .slice(0, MAX_ENDED)
    .map(id => briefRun(engine.getRun(parseId('run', id))));

  const {run} = view;
  let live: BriefRun | null = null;
  if (run !== null && STILL_GOING.some(status => status === run.status)) {
    live = briefRun(run);
  }
  return {
    needsYou,
    running: live,
    ended,
    endedMore: Math.max(0, endedIds.length - MAX_ENDED),
    ready: work.filter(item => item.ready).length,
    since: last?.createdAt ?? null,
  };
}
