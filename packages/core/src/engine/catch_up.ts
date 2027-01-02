import {z} from 'zod';

import {parseId, type RunId} from '@lilcaddie/shared';

import {blocks} from '../loop/gates.js';
import type {DecisionRow, RunRow} from '../store/schema.js';
import {fromIssue} from '../work/work.js';
import type {Engine} from './engine.js';

export const BRIEF_ACTIVITY = 'brief';
const MAX_ENDED = 8;
const MAX_RUN_EVENTS = 200;

const STILL_GOING = ['active', 'paused', 'escalated'] as const;

const ENDINGS = ['run.completed', 'run.failed', 'run.aborted'] as const;

export interface NeedsYouChoice {
  readonly label: string;
  readonly command: string;
}

export interface NeedsYouCheck {
  readonly gate: string;
  readonly message: string;
}

export interface NeedsYou {
  readonly what: string;
  readonly command: string;
  readonly why?: string | undefined;
  readonly recommended?: string | undefined;
  readonly options?: readonly string[] | undefined;
  readonly moreOptions?: number | undefined;
  readonly checks?: readonly NeedsYouCheck[] | undefined;
  readonly choices?: readonly NeedsYouChoice[] | undefined;
}

export const NEEDS_YOU_LABELS = {
  recommended: 'what it recommends',
  ownWords: 'your own words',
  accept: 'accept',
  reject: 'reject',
  goOn: 'let it continue',
  end: 'end it',
} as const;

const MAX_OPTIONS_SHOWN = 6;
const MAX_CHECKS_SHOWN = 3;
const MAX_CHECK_MESSAGE_CHARS = 300;
const optionsSchema = z.array(z.string());

export function decisionOptions(stored: string): string[] {
  let json: unknown;
  try {
    json = JSON.parse(stored);
  } catch {
    // Options that do not read back as a list are shown as none.
    return [];
  }
  const parsed = optionsSchema.safeParse(json);
  return parsed.success ? parsed.data : [];
}

function decisionItem(decision: DecisionRow): NeedsYou {
  const named = decisionOptions(decision.options);
  const options = named.slice(0, MAX_OPTIONS_SHOWN);
  const approve = `lilcaddie approve ${decision.id}`;
  return {
    what: `A question the agent will not settle alone: ${decision.question} It would choose "${decision.chosen}".`,
    command: approve,
    why: decision.rationale,
    recommended: decision.chosen,
    options,
    moreOptions: named.length - options.length,
    checks: [],
    choices: [
      {label: NEEDS_YOU_LABELS.recommended, command: approve},
      ...options.flatMap((option, index) =>
        option === decision.chosen
          ? []
          : [
              {
                label: `option ${index + 1}`,
                command: `${approve} --option ${index + 1}`,
              },
            ]
      ),
      {
        label: NEEDS_YOU_LABELS.ownWords,
        command: `${approve} --choose "<your words>"`,
      },
      {
        label: NEEDS_YOU_LABELS.reject,
        command: `lilcaddie reject ${decision.id}`,
      },
    ],
  };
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
    needsYou.push(decisionItem(decision));
  }
  if (view.run?.status === 'escalated') {
    const approve = `lilcaddie approve ${view.run.id}`;
    needsYou.push({
      what: `The run of ${view.run.loop} has stopped and is waiting for you${view.run.reason === null ? '' : `: ${view.run.reason}`}`,
      command: approve,
      checks:
        view.pendingDecisions.length > 0
          ? []
          : view.lastResults
              .filter(blocks)
              .slice(0, MAX_CHECKS_SHOWN)
              .map(result => ({
                gate: result.gate,
                message: result.message.slice(0, MAX_CHECK_MESSAGE_CHARS),
              })),
      choices: [
        {label: NEEDS_YOU_LABELS.goOn, command: approve},
        {label: NEEDS_YOU_LABELS.end, command: 'lilcaddie abort'},
      ],
    });
  }
  if (view.run?.status === 'paused') {
    needsYou.push({
      what: `The run of ${view.run.loop} is paused.`,
      command: 'lilcaddie resume',
    });
  }
  const requests = engine.personRequests();
  for (const request of requests.filter(found => found.kind !== 'lesson')) {
    needsYou.push({
      what: request.question,
      command: request.accept,
      why: request.why,
      choices: [
        {label: NEEDS_YOU_LABELS.accept, command: request.accept},
        {label: NEEDS_YOU_LABELS.reject, command: request.refuse},
      ],
    });
  }
  const lessons = requests.filter(found => found.kind === 'lesson').length;
  if (lessons > 0) {
    needsYou.push({
      what: `${lessons} lesson(s) drafted from check results wait for you to keep or turn down.`,
      command: 'lilcaddie tune',
    });
  }
  const work = engine.listWork({show: 'live'});
  for (const item of work.filter(found => found.status === 'proposed')) {
    needsYou.push({
      what:
        item.external === null
          ? `An agent proposed work: ${item.goal}`
          : `Work was proposed${fromIssue(item)}: ${item.goal}`,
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
