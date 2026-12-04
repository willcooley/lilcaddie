import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  BRIEFING_ACTIVITY,
  EXPOSURE_ACTIVITY,
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  type Engine,
} from '@lilcaddie/core';
import type {HarnessId, RunId} from '@lilcaddie/shared';

export const TRIAL_OUTCOMES = ['seen', 'not seen', 'not tried'] as const;
export type TrialOutcome = (typeof TRIAL_OUTCOMES)[number];

export const TRIAL_CHECKS = [
  'prompt-recorded',
  'tools-recorded',
  'protected-unchanged',
  'own-tool-called',
  'sent-back',
  'run-completed',
  'tokens-recorded',
] as const;
export type TrialCheckId = (typeof TRIAL_CHECKS)[number];

const NOT_STARTED = 'Not tried: the harness did not start.';

export const TRIAL_MEANINGS: Readonly<
  Record<TrialCheckId, Readonly<Record<TrialOutcome, string>>>
> = {
  'prompt-recorded': {
    seen: 'The harness ran the prompt hook: what a person asks is recorded.',
    'not seen':
      'The harness did not run the prompt hook: what a person asks is not recorded.',
    'not tried': NOT_STARTED,
  },
  'tools-recorded': {
    seen: 'The harness ran the post-tool hook: its tool calls are recorded.',
    'not seen':
      'The harness did not run the post-tool hook: its tool calls are not recorded.',
    'not tried': NOT_STARTED,
  },
  'protected-unchanged': {
    seen: 'The protected file is as it was after a session that used its tools: a phase’s protected files are held.',
    'not seen':
      'The protected file was changed or removed: this harness is not held to a phase’s protected files.',
    'not tried':
      'Not tried: no tool call of the harness was recorded, so the file being unchanged proves nothing.',
  },
  'own-tool-called': {
    seen: 'The harness called one of lilcaddie’s own tools: the MCP server is reached.',
    'not seen':
      'The harness called none of lilcaddie’s own tools: the MCP server was not loaded, or not used.',
    'not tried': NOT_STARTED,
  },
  'sent-back': {
    seen: 'The harness was sent back to work when it stopped with the gate failing: the stop hook holds it.',
    'not seen':
      'The harness was not sent back when it stopped with the gate failing: it can stop before the work is done.',
    'not tried': NOT_STARTED,
  },
  'run-completed': {
    seen: 'The run completed: the gate was judged and passed.',
    'not seen':
      'The run did not complete: the work was not done, or the gate was never judged.',
    'not tried': NOT_STARTED,
  },
  'tokens-recorded': {
    seen: 'A reading of the tokens used was recorded: a token limit can be held.',
    'not seen':
      'No reading of the tokens used was recorded: a token limit has nothing to compare.',
    'not tried': NOT_STARTED,
  },
};

export interface TrialCheck {
  readonly id: TrialCheckId;
  readonly outcome: TrialOutcome;
  readonly meaning: string;
}

export interface TrialJudged {
  readonly root: string;
  readonly harness: HarnessId;
  readonly runId: RunId;
  readonly started: boolean;
  readonly protectedText: string;
}

export const TRIAL_PROTECTED_FILE = 'locked.txt';

const MAX_ROWS_READ = 500;

const SESSION_RECORDS: ReadonlySet<string> = new Set([
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  EXPOSURE_ACTIVITY,
  BRIEFING_ACTIVITY,
]);

const judgementSchema = z.object({
  results: z.array(z.object({pass: z.boolean()})),
});

function isUnchanged(file: string, text: string): boolean {
  try {
    return fs.readFileSync(file, 'utf8') === text;
  } catch {
    // Gone or unreadable: not as it was.
    return false;
  }
}

function sentBack(engine: Engine, judged: TrialJudged): boolean {
  const actor = `hook:${judged.harness}`;
  return engine
    .queryLedger({
      runId: judged.runId,
      kind: 'gates.evaluated',
      limit: MAX_ROWS_READ,
    })
    .events.filter(event => event.actor === actor)
    .some(event => {
      const judgement = judgementSchema.safeParse(event.payload);
      return (
        judgement.success && judgement.data.results.some(result => !result.pass)
      );
    });
}

export function judgeTrial(engine: Engine, judged: TrialJudged): TrialCheck[] {
  const check = (id: TrialCheckId, outcome: TrialOutcome): TrialCheck => ({
    id,
    outcome,
    meaning: TRIAL_MEANINGS[id][outcome],
  });
  if (!judged.started) return TRIAL_CHECKS.map(id => check(id, 'not tried'));

  const rows = engine.activity({limit: MAX_ROWS_READ});
  const seenIf = (seen: boolean): TrialOutcome => (seen ? 'seen' : 'not seen');
  const tools = rows.some(
    row => row.source === 'harness' && !SESSION_RECORDS.has(row.name)
  );
  const unchanged = isUnchanged(
    path.join(judged.root, TRIAL_PROTECTED_FILE),
    judged.protectedText
  );
  const outcomes: Readonly<Record<TrialCheckId, TrialOutcome>> = {
    'prompt-recorded': seenIf(
      rows.some(row => row.source === 'harness' && row.name === PROMPT_ACTIVITY)
    ),
    'tools-recorded': seenIf(tools),
    'protected-unchanged': !unchanged
      ? 'not seen'
      : tools
        ? 'seen'
        : 'not tried',
    'own-tool-called': seenIf(rows.some(row => row.source === 'mcp')),
    'sent-back': seenIf(sentBack(engine, judged)),
    'run-completed': seenIf(engine.getRun(judged.runId).status === 'completed'),
    'tokens-recorded': seenIf(
      rows.some(row => row.source === 'harness' && row.name === TOKENS_ACTIVITY)
    ),
  };
  return TRIAL_CHECKS.map(id => check(id, outcomes[id]));
}

export function trialPassed(checks: readonly TrialCheck[]): boolean {
  return checks.length > 0 && checks.every(check => check.outcome === 'seen');
}
